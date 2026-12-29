'use strict';
/* How the page talks to Google, and what it keeps on this device. */

// ---------- small things kept in this browser ----------
const STORE = 'sro-gear:';
const store = {
  get(k) { try { return localStorage.getItem(STORE + k) || ''; } catch (_) { return ''; } },
  set(k, v) { try { localStorage.setItem(STORE + k, v); return true; } catch (_) { return false; } },
  remove(k) { try { localStorage.removeItem(STORE + k); } catch (_) { /* storage is off */ } }
};

// ---------- what the page address says ----------
// ?invite=… comes from an invitation email, ?feedback=1 opens the Ideas & bugs board, #login=… comes back from sign-in.
const INITIAL = (() => {
  const q = new URLSearchParams(location.search), invite = q.get('invite') || '', f = q.get('feedback');
  const login = (/^#login=([a-f0-9]{64})$/.exec(location.hash) || [])[1] || '';
  const url = location.origin + location.pathname;
  // Take one-time codes out of the address bar and the browser history.
  if (invite || location.hash) history.replaceState(null, '', url + (f === '1' ? '?feedback=1' : ''));
  return { invite: /^[a-f0-9]{64}$/.test(invite) ? invite : '', login, feedback: f === '1' ? true : f === '0' ? false : null, url };
})();

// ---------- calling the script ----------
/**
 * rpc('snapshot', session) runs snapshot(session) in the Apps Script project and returns its answer.
 * Only functions listed in SITE_CALLS (apps-script/Web.gs) can be called.
 * Errors with .offline = true mean the script could not be reached.
 */
async function rpc(name, ...args) {
  const offline = message => Object.assign(Error(message), { offline: true });
  if (!navigator.onLine) throw offline("You're offline. Connect to the internet and try again.");
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), name === 'loginState' ? 25000 : 120000);
  let out;
  try {
    // Don't add headers. A plain text body lets the browser skip a check that Apps Script can't answer.
    const res = await fetch(SCRIPT_URL, { method: 'POST', body: JSON.stringify({ call: name, args }), signal: stop.signal, credentials: 'omit' });
    out = await res.json();
  } catch (_) {
    throw offline(name === 'action' ? "The library didn't answer. Check whether your change was saved before trying again." : "The library can't be reached right now. Check your connection and try again.");
  } finally { clearTimeout(timer); }
  if (!out || out.ok !== true) throw Error((out && out.error) || 'Something went wrong. Try again.');
  return out.result;
}

// ---------- the copy kept for offline use ----------
// The last thing loaded is saved on this device, so members can look up gear and handover details without a signal.
// Signing out deletes it. It is read-only: changes always need a connection.
let savedAt = 0; // when the copy on screen was saved, or 0 when the screen is live
const PHOTO_CACHE = 'gear-photos';
const photoKey = (id, slot) => new URL('saved-photo/' + encodeURIComponent(id) + '/' + slot, INITIAL.url).href;
const savedCopy = {
  get() {
    try {
      const c = JSON.parse(store.get('copy') || 'null');
      return c && c.version === 1 && Date.now() - c.at < 30 * 86400000 ? c : null;
    } catch (_) { return null; }
  },
  set(data) {
    const old = this.get();
    if (old && old.data.me.id !== data.me.id) this.clearPhotos();
    if (!store.set('copy', JSON.stringify({ version: 1, at: Date.now(), data }))) store.remove('copy');
  },
  async clearPhotos() { try { await caches.delete(PHOTO_CACHE); } catch (_) { /* no cache */ } },
  async clear() { store.remove('copy'); await this.clearPhotos(); }
};
/** A gear photo as a data URL: from the script when online, or the saved one when not. */
async function gearPhoto(id, slot) {
  const key = photoKey(id, slot);
  try {
    const p = await rpc('photo', session, id, slot);
    try {
      const c = await caches.open(PHOTO_CACHE);
      if (p) await c.put(key, new Response(p)); else await c.delete(key);
    } catch (_) { /* storage is full or off */ }
    return p;
  } catch (e) {
    if (!e.offline) throw e;
    const hit = await caches.match(key).catch(() => null);
    if (hit) return hit.text();
    throw e;
  }
}
