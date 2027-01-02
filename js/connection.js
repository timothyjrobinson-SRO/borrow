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
const photoKey = (id, slot, member, version) => new URL('saved-photo/' + [member,id,slot,version].map(encodeURIComponent).join('/'), INITIAL.url).href;
const photoRequests = new Map();
function photoRevision(id,slot){return data?.gear?.find(g=>g.id===id)?.photoVersions?.[slot]||'';}
function photoContext(id,slot){
 const member=data?.me?.id||'',version=photoRevision(id,slot),token=session;
 return {member,version,token,key:photoKey(id,slot,member,version||'legacy'),current:()=>session===token&&data?.me?.id===member&&data.gear.some(g=>g.id===id&&(g.photoSlots||[0]).includes(slot))&&photoRevision(id,slot)===version};
}
const savedCopy = {
  get() {
    try {
      const c = JSON.parse(store.get('copy') || 'null');
      return c && c.version === 1 && Date.now() - c.at < 30 * 86400000 ? c : null;
    } catch (_) { return null; }
  },
  set(data) {
    if (!store.set('copy', JSON.stringify({ version: 1, at: Date.now(), data }))) store.remove('copy');
  },
  async prunePhotos(snapshot) {
    const keys=new Set(snapshot.gear.flatMap(g=>(g.photoSlots||(g.photo?[0]:[])).map(i=>photoKey(g.id,i,snapshot.me.id,g.photoVersions?.[i]||'legacy'))));
    try {const c=await caches.open(PHOTO_CACHE);await Promise.all((await c.keys()).filter(r=>!keys.has(r.url)).map(r=>c.delete(r)));}catch(_){}
  },
  async clearPhotos() { photoRequests.clear();try { await caches.delete(PHOTO_CACHE); } catch (_) { /* no cache */ } },
  async clear() { store.remove('copy'); await this.clearPhotos(); }
};
/** Reuse only a versioned photo currently visible to this member. Older backends
 * have no version token, so they always fetch online and use their cache offline. */
async function gearPhoto(id, slot) {
  const ctx=photoContext(id,slot);
  if(!ctx.current())return '';
  const pending=ctx.token+'|'+ctx.key;
  if(photoRequests.has(pending))return photoRequests.get(pending);
  const task=(async()=>{
    if(ctx.version||!navigator.onLine){
      try{const c=await caches.open(PHOTO_CACHE),hit=await c.match(ctx.key);if(hit&&ctx.current())return await hit.text();}catch(_){}
    }
    if(!ctx.current())return '';
    try {
      const p=await rpc('photo',ctx.token,id,slot);
      if(!ctx.current())return '';
      try {const c=await caches.open(PHOTO_CACHE);if(ctx.current()){if(p){await c.put(ctx.key,new Response(p));if(!ctx.current())await c.delete(ctx.key);}else await c.delete(ctx.key);}}catch(_){}
      return ctx.current()?p:'';
    } catch(e){
      if(!e.offline||!ctx.current())throw e;
      try{const c=await caches.open(PHOTO_CACHE),hit=await c.match(ctx.key);if(hit&&ctx.current())return await hit.text();}catch(_){}
      throw e;
    }
  })();
  photoRequests.set(pending,task);
  try{return await task;}finally{if(photoRequests.get(pending)===task)photoRequests.delete(pending);}
}
