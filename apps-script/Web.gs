/** The connection to the website at SITE_ADDRESS (GitHub Pages). Added in v1.9.
 *
 * The site sends { call: 'snapshot', args: [session] } and gets { ok: true, result } or { ok: false, error }.
 * The address of this script is public, so every function in SITE_CALLS must check the session itself
 * (plannerSync, called by the planner's script, checks a signature instead: see Planner.gs).
 */
const SITE_ADDRESS = 'https://borrow.splitrockoutdoors.ca/';

/** The only functions the site can call. beginSiteLogin and finishSiteLogin are the only ones that work without a session. */
const SITE_CALLS = {
  beginSiteLogin: beginSiteLogin_, finishSiteLogin: finishSiteLogin_,
  loginState: (...a) => loginState(...a), register: (...a) => register(...a), signOut: (...a) => signOut(...a),
  snapshot: (...a) => snapshot(...a), action: (...a) => action(...a), photo: (...a) => photo(...a), profilePhoto: (...a) => profilePhoto(...a), analytics: (...a) => analytics(...a),
  beginDrivePicker: (...a) => beginDrivePicker(...a), drivePickerStatus: (...a) => drivePickerStatus(...a), clearDrivePicker: (...a) => clearDrivePicker(...a),
  getMapsPickerConfig: (...a) => getMapsPickerConfig(...a), getMapsDisplayConfig: (...a) => getMapsDisplayConfig(...a), fbApi: (...a) => fbApi(...a),
  // Called by the planner's script, not the page. Has no session: plannerSync_ checks a signature instead (Planner.gs).
  plannerSync: (...a) => plannerSync_(...a)
};

function doPost(e) {
  let out;
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    assert_(b && Object.prototype.hasOwnProperty.call(SITE_CALLS, b.call) && Array.isArray(b.args || []), 'Unknown request.');
    const result = SITE_CALLS[b.call](...(b.args || []));
    out = { ok: true, result: result === undefined ? null : result };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- the switch to the new site ----------
/** On when the script property USE_NEW_SITE is "yes". Emails then link to the site, and the old address points people there. */
function newSiteOn_() { return prop_('USE_NEW_SITE').trim().toLowerCase() === 'yes'; }
function siteUrl_() { return newSiteOn_() ? SITE_ADDRESS : prop_('WEB_APP_URL'); }

// ---------- sign-in from the site ----------
/** Gives the site a Google sign-in address, and a key that only that browser knows. */
function beginSiteLogin_(invite) {
  assert_(prop_('OAUTH_CLIENT_ID') && prop_('OAUTH_CLIENT_SECRET') && prop_('WEB_APP_URL'), 'OAuth is not configured.');
  const state = 'site_' + secret_(), key = secret_(), verifier = secret_() + secret_().slice(0, 16);
  storeAuth_('oauth:', state, { verifier, siteKeyHash: hash_(key), invite: /^[a-f0-9]{64}$/.test(String(invite)) ? String(invite) : '' });
  const p = { client_id: prop_('OAUTH_CLIENT_ID'), redirect_uri: prop_('WEB_APP_URL'), response_type: 'code', scope: 'openid email profile',
    state, code_challenge: hash_(verifier), code_challenge_method: 'S256', prompt: 'select_account' };
  return { key, url: 'https:\/\/accounts.google.com/o/oauth2/v2/auth?' + Object.entries(p).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&') };
}

/** Google sends people here after signing in. Shows a button back to the site with a one-time code. */
function finishSitePage_(p) {
  let link = SITE_ADDRESS, title = "You're signed in", text = 'One more step: continue to the Gear Lending Library.', label = 'Continue';
  try {
    const o = fetchAuth_('oauth:', String(p.state || '')), r = finishOAuth_(p), code = secret_();
    storeAuth_('siteLogin:', code, { session: r.session, invite: r.invite || '', siteKeyHash: o.siteKeyHash });
    link += '#login=' + code;
  } catch (err) {
    console.error(err.message);
    title = "Sign-in didn't work"; text = 'Go back to the Gear Lending Library and try again.'; label = 'Go back';
  }
  return sitePage_(title, text, label, link);
}

/** Swaps the one-time code for a session, but only for the browser that started the sign-in. */
function finishSiteLogin_(code, key) {
  const r = lock_(() => fetchAuth_('siteLogin:', code, true));
  if (typeof key !== 'string' || hash_(key) !== r.siteKeyHash) { signOut(r.session); throw Error('Please start sign-in again.'); }
  return { session: r.session, invite: r.invite };
}

/** What the old address shows once the switch is on. Old invitation links still work. */
function movedPage_(p) {
  const invite = /^[a-f0-9]{64}$/.test(String(p.invite || '')) ? '?invite=' + p.invite : p.feedback === '1' ? '?feedback=1' : '';
  return sitePage_('The Gear Lending Library has moved', 'It now has its own address, and you can install it on your phone.', 'Open the library', SITE_ADDRESS + invite);
}

/** A small page with one button. Google only lets a page like this send people elsewhere when they press something. */
function sitePage_(title, text, label, link) {
  const h = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return HtmlService.createHtmlOutput('<!doctype html><html lang="en"><head><link href="https://fonts.googleapis.com/css2?family=Lexend:wght@600&family=Open+Sans:wght@400;600&display=swap" rel="stylesheet"><style>body{margin:0;padding:48px 24px;background:#fff;color:#1c1c24;font:15px/1.5 "Open Sans",system-ui,sans-serif;text-align:center}h1{font:600 22px/1.3 Lexend,"Open Sans",system-ui,sans-serif;letter-spacing:-.01em;margin:0 0 8px}p{margin:0 0 24px;color:#6c6c7a}a{display:inline-block;min-width:160px;padding:13px 24px;border-radius:999px;background:#EA2088;color:#fff;font-weight:600;text-decoration:none}a:hover{background:#c4116e}a:focus-visible{outline:2px solid #EA2088;outline-offset:2px}</style></head><body><h1>' + h(title) + '</h1><p>' + h(text) + '</p><a target="_top" href="' + h(link) + '">' + h(label) + '</a></body></html>')
    .setTitle('SRO Gear Lending Library').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
