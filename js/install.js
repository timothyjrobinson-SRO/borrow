'use strict';
/* The "Install the app" button, and the part that lets the app open without a connection (sw.js). */

// Chrome, Edge and Android offer installing once, early, so it is caught here and kept for the button.
let installOffer = null;
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Newer iPads say they are Macs, so check for touch as well.
const isApple = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installOffer = e; });
window.addEventListener('appinstalled', () => { installOffer = null; document.querySelectorAll('.install-row').forEach(x => x.remove()); });

/** The button, for the sign-in page and the Dashboard. Empty when the app is already installed. */
function installRow() {
  return isInstalled() ? '' : '<div class="install-row"><button class="btn" type="button" data-install>Install the app</button></div>';
}

const SHARE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m0 0L8 7m4-4 4 4M7 11H5v10h14V11h-2"/></svg>';
const ADD_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>';

document.addEventListener('click', async e => {
  if (!e.target.closest('[data-install]')) return;
  if (installOffer) {
    const offer = installOffer;
    installOffer = null; // it only works once
    await offer.prompt();
    return;
  }
  openDrawer('Install the app', isApple()
    ? '<ol class="install-steps"><li>Tap the Share button ' + SHARE_ICON + ' in your browser.</li><li>Scroll down and tap <strong>Add to Home Screen</strong> ' + ADD_ICON + '.</li><li>Tap <strong>Add</strong>.</li></ol><p class="muted">Then open the library from its new icon and sign in once there.</p>'
    : '<p>Open your browser\'s menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. On some computers it is an icon at the right end of the address bar.</p><p class="muted">If you don\'t see it, the app may already be installed, or your browser may not support it. Chrome and Edge do.</p>');
});

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* works online without it */ }));
