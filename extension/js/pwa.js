// THE PHONE APP (owner, 30 Nov 2026): registers the service worker (extension/sw.js) and keeps the app up to date.
// - A new version (new sw.js, or any board file changed on the PC) is found by itself: when the app opens, when it
//   comes back to the front, and every minute. It is taken at once and the page reloads ONCE, never while the owner
//   types or has a card / the chat open with text in it (then it waits until he is done).
// - When the PC cannot be reached, a small note says so (the board then shows the last saved copy).
// Not used inside the Chrome extension.

const note = () => document.getElementById('offline-note');

function busy() {
  const el = document.activeElement;
  const typing = el && el.matches?.('input, textarea, [contenteditable]') && String(el.value ?? el.textContent ?? '').trim();
  return Boolean(typing);
}

export function initPwa({ inExtension = false } = {}) {
  if (inExtension || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  const reload = () => {
    if (reloading) return;
    if (busy()) { setTimeout(reload, 5000); return; } // never lose what he is typing
    reloading = true;
    location.reload();
  };
  // A first install takes control without a reload; a NEW version reloads once.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) reload(); });
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type !== 'board-network') return;
    const el = note();
    if (el) el.hidden = Boolean(event.data.online);
  });
  window.addEventListener('online', () => { const el = note(); if (el) el.hidden = true; });
  navigator.serviceWorker.register('sw.js', { scope: './' }).then((reg) => {
    const check = () => reg.update().catch(() => { /* the PC is not reachable now */ });
    setInterval(check, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  }).catch((err) => console.error('The app helper (service worker) did not start:', err));
}
