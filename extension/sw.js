// THE PHONE APP's service worker (owner, 30 Nov 2026). Served at /app/sw.js, scope /app/.
// NETWORK FIRST for everything: the board always shows live data from the PC. A saved copy is used ONLY when the PC
// cannot be reached; then the page shows "Offline: the PC cannot be reached".
// Updates: a new sw.js (a new VERSION here, or any changed board file: the server adds their hash at the end) is
// taken at once and the page reloads once (extension/js/pwa.js). Guide: knowledge/PHONE-APP.md.
const VERSION = '2026-11-30-1';
const CACHE = `board-${VERSION}`;
// Board data worth showing when offline (the last board seen). Other API calls are never answered from the cache.
const KEEP_API = /^\/api\/(jobs|boards|team|notifications|chat)$/;

const savedAt = new Map();
let wasOffline = false;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

/** Tell every open board page whether the PC answers. */
async function say(online) {
  for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'board-network', online });
}

const OFFLINE_PAGE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<title>Board</title><body style="font:16px/1.5 system-ui,sans-serif;padding:24px">'
  + '<h1 style="font-size:20px">Offline: the PC cannot be reached</h1>'
  + '<p>The board lives on the PC. Check that the PC is on and the board tool is running, then pull down or reopen the app.</p>'
  + '<p><button onclick="location.reload()" style="font:inherit;padding:8px 14px">Try again</button></p></body>';

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // changes always go to the PC directly
  const isApp = url.pathname.startsWith('/app/');
  const keep = isApp || KEEP_API.test(url.pathname);
  event.respondWith((async () => {
    try {
      // Plain fetch: a page load cannot take extra options, and the board server already says "no-store".
      const res = await fetch(req);
      // App files: every time. Board data: at most once a minute (the board asks every 2.5 s; /api/jobs is big).
      const due = isApp || Date.now() - (savedAt.get(url.pathname) ?? 0) > 60000;
      if (keep && res.ok && due) {
        savedAt.set(url.pathname, Date.now());
        const copy = res.clone();
        event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
      }
      if (wasOffline) { wasOffline = false; event.waitUntil(say(true)); }
      return res;
    } catch (err) {
      const saved = keep ? await caches.match(req, { ignoreSearch: isApp }) : null;
      wasOffline = true;
      event.waitUntil(say(false));
      if (saved) return saved;
      if (req.mode === 'navigate') return new Response(OFFLINE_PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      throw err;
    }
  })());
});
