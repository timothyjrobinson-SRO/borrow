/* Lets the app open without a connection.
 *
 * The app's own files: the newest version is always tried first, and the saved one is used only when there is no
 * connection. So a published change shows up the next time the app is opened, with nothing to bump here.
 * If you add or rename a file that index.html uses, update FILES.
 *
 * Requests to the script (script.google.com) are never touched or saved here. */
const APP = 'gear-app', OUTSIDE = 'gear-outside';
const FILES = ['./', 'css/styles.css', 'js/appearance.js', 'js/config.js', 'js/connection.js', 'js/install.js', 'js/analytics.js', 'js/feedback.js', 'js/app.js',
  'manifest.webmanifest', 'images/home-hero.webp', 'images/home-misty-lake.webp', 'images/home-riverside-camp.webp', 'images/home-sunset-camp.webp', 'images/home-portage-gear.webp', 'images/home-camp-kitchen.webp', 'images/home-beach-camp.webp', 'icons/logo.png', 'icons/favicon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon-maskable-512.png'];
const OUTSIDE_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('gear-') && ![APP, OUTSIDE, 'gear-photos'].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === self.location.origin) e.respondWith(own(e.request, url));
  else if (OUTSIDE_HOSTS.includes(url.host)) e.respondWith(outside(e.request));
});

/** This site's files: newest first, saved copy when offline. */
async function own(req, url) {
  const cache = await caches.open(APP);
  // The main page is one file, whatever ?invite= or ?feedback= says. Save it without those.
  const isHome = new URL('./', self.location).pathname === url.pathname || url.pathname.endsWith('/index.html');
  const key = isHome ? new URL('./', self.location).href : url.origin + url.pathname;
  try {
    const res = await fetch(isHome ? key : req, { cache: 'no-cache' });
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw err;
  }
}

/** Fonts and the screenshot tool: the saved copy at once, refreshed in the background. */
async function outside(req) {
  const cache = await caches.open(OUTSIDE), hit = await cache.match(req.url);
  const fresh = fetch(req).then(res => { if (res.ok || res.type === 'opaque') cache.put(req.url, res.clone()); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}
