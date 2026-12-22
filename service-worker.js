/* ============================================================================
   EGS STANDARD SERVICE WORKER — identical across every EGS app, EXCEPT two
   notebuilt-only changes, each marked where it lives:

   VAULT_SW_GATE (install) — notebuilt is the one EGS app with a vault key that
   lives only in page memory, so it's the one app where an instant activation
   (skipWaiting -> clients.claim -> reload) can silently drop that key mid-use.
   Every other app still self-activates on install; here activation waits for
   an explicit SKIP_WAITING message that index.html only sends once the vault
   is locked and no capture is in flight. See VAULT_SW_GATE in index.html.

   SHELL_FIRST (install, activate, fetch) — opening the app answers with the
   copy saved on the phone AT ONCE and checks for a newer page in the
   background. Network-first made every launch wait on the network: up to
   3.5 s on a network that never answers (plane Wi-Fi with airplane mode on
   looked frozen, Dec 2026), and forever when the saved copy was missing.
   Every other app still asks the network first; notebuilt runs ahead of the
   platform/ skeleton here until the fleet thread folds SHELL_FIRST in.

   You change ONE line per app: APP_NAME. egs-deploy.sh stamps CACHE_VERSION
   on every deploy. The caching DECISIONS live in sw_logic.js (unit-tested);
   this worker imports and runs that exact code, so what's tested is what ships.

   Why updates still "just work": every deploy stamps a new CACHE_VERSION, so
   the next online launch finds a new worker, which saves the new page, takes
   over (VAULT_SW_GATE permitting) and reloads the open page into it. The
   background check also refreshes the saved page, so even a change that
   skipped the stamp shows on the launch after. No cache clearing, ever.
   ========================================================================== */

importScripts('./sw_logic.js');   // provides self.EGS_SW

const APP_NAME      = 'notebuilt';   // <-- the ONE line you change per app
const CACHE_VERSION = '2026.12.22-1329';             // <-- egs-deploy.sh stamps this each deploy
const CACHE = EGS_SW.cacheName(APP_NAME, CACHE_VERSION);

// SHELL_FIRST — the offline copy. For a single-file app the page IS the app:
// without it nothing opens offline, so it's the one file an update may not go
// without. The rest only dresses the install (manifest, icons) and is saved
// one file at a time, so one missing icon can never cost the page its copy.
// The old list went through cache.addAll(), which is all-or-nothing, behind a
// .catch(() => {}): one dropped file during an update saved NOTHING, said
// nothing, and activate then deleted the last good copy. Reproduced in real
// Chrome 2026-12-06 — after that the app would not open offline.
const SHELL_PAGE   = './index.html';
const SHELL_EXTRAS = ['./manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

// With nothing saved (a lost copy, or the very first open), how long a launch
// waits for the network before it shows a plain explanation instead of a logo
// that never goes away.
const NO_COPY_WAIT_MS = 8000;
// The background check gives up after this, so a network that never answers
// can't hold the worker open.
const REFRESH_LIMIT_MS = 20000;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // cache:'reload' goes straight to the network, past GitHub Pages' 10-minute
    // browser cache, so the saved page is this deploy's and not the last one.
    // A failed fetch or a full disk throws here, and that FAILS the install on
    // purpose: the current worker stays in charge with its copy untouched, and
    // the browser tries the update again at its next check.
    const page = await fetch(new Request(SHELL_PAGE, { cache: 'reload' }));
    if (!page.ok) throw new Error('offline copy: ' + SHELL_PAGE + ' answered ' + page.status);
    await c.put(SHELL_PAGE, await storable(page));
    await Promise.all(SHELL_EXTRAS.map((u) =>
      fetch(new Request(u, { cache: 'reload' }))
        .then((r) => (r.ok ? c.put(u, r) : null))
        .catch(() => null)));                          // nice to have — never worth failing an update over
  })());
  // VAULT_SW_GATE: no self.skipWaiting() here. With no prior controller
  // (first install ever) the browser activates this worker on its own —
  // nothing changes for a fresh install. With a prior controller (an
  // update), this worker now WAITS until the page tells it to go, via the
  // 'message' listener below. That page-side gate is what makes it safe
  // for this one app to defer activation without touching the fetch path
  // or breaking every other EGS app's instant-activate behavior.
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();   // sent only when index.html has confirmed it's safe
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // SHELL_FIRST — old copies go only once this version's page is really
    // saved. Install already refuses to finish without it; this is a second
    // lock on the same door, so no later change to install can bring back
    // "deleted the good copy, kept an empty one".
    const saved = await (await caches.open(CACHE)).match(SHELL_PAGE);
    if (saved) {
      const keys = await caches.keys();
      await Promise.all(EGS_SW.staleCaches(keys, APP_NAME, CACHE_VERSION).map((k) => caches.delete(k)));
    }
    await self.clients.claim();                        // control open pages immediately
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                    // never cache writes (backend-safe)

  const strategy = EGS_SW.strategyFor(req.mode, req.headers.get('accept'));

  if (strategy === 'network-first') {
    // SHELL_FIRST — opening the app: the scope root (crew links land there)
    // and index.html. Saved copy now, newer page checked in the background.
    if (req.mode === 'navigate' && isShellPath(req.url)) {
      e.respondWith(openShell(e));
      return;
    }
    // Any other page keeps the standard network-first path (SW_DEADLINE),
    // minus its one hole: with nothing saved and a network that never
    // answers, it used to wait forever.
    const net = fetch(req).then((res) => { saveCopy(e, req, res); return res; });
    keepAlive(e, net);
    e.respondWith(
      EGS_SW.raceTimeout(net, EGS_SW.NET_TIMEOUT_MS, () =>
        caches.match(req)
          .then((r) => r || caches.match(SHELL_PAGE))
          .then((r) => r || EGS_SW.raceTimeout(net, NO_COPY_WAIT_MS - EGS_SW.NET_TIMEOUT_MS, offlineNotice)))
    );
    return;
  }

  // stale-while-revalidate: instant from cache, refreshed in the background.
  const network = fetch(req).then((res) => { saveCopy(e, req, res); return res; });
  keepAlive(e, network);
  e.respondWith(
    caches.match(req).then((cached) => cached || network.catch(() => Response.error()))
  );
});

// SHELL_FIRST — the launch. With a saved copy (the normal case) the answer
// never waits on the network, whatever the network is doing. With none, the
// network gets NO_COPY_WAIT_MS and then the page explains itself.
function openShell(e) {
  const ctl = new AbortController();
  const fresh = refreshShell(ctl);
  keepAlive(e, fresh);
  return caches.open(CACHE)
    .then((c) => c.match(SHELL_PAGE))
    .then((r) => r || caches.match(SHELL_PAGE))      // any saved copy beats none
    .then((r) => r || EGS_SW.raceTimeout(fresh, NO_COPY_WAIT_MS, () => {
      // Let go of the stuck request first. The browser runs one request per
      // address at a time, so a "Try again" would otherwise queue behind it
      // until REFRESH_LIMIT_MS (caught by the real-browser gate).
      ctl.abort();
      return offlineNotice();
    }));
}

// The background check. no-cache asks GitHub Pages "has it changed?" — a
// cheap 304 when it hasn't, and an unchanged page (same ETag) isn't rewritten.
// A changed page replaces the saved one for the NEXT launch. setTimeout is
// called bare, never as a method of another object (SW_TIMER_RECEIVER in
// sw_logic.js: the wrong receiver throws "Illegal invocation" in browsers).
function refreshShell(ctl) {
  const timer = setTimeout(() => ctl.abort(), REFRESH_LIMIT_MS);
  return fetch(new Request(SHELL_PAGE, { cache: 'no-cache', signal: ctl.signal }))
    .then(async (res) => {
      if (res.ok) {
        try {
          const c = await caches.open(CACHE);
          const had = await c.match(SHELL_PAGE);
          const tag = res.headers.get('etag');
          if (!(had && tag && had.headers.get('etag') === tag)) await c.put(SHELL_PAGE, await storable(res.clone()));
        } catch (err) { /* a full disk must not cost this launch its page */ }
      }
      return res;
    })
    .finally(() => clearTimeout(timer));
}

// The app's own addresses: the scope root and index.html under it.
function isShellPath(url) {
  const p = new URL(url).pathname, root = new URL(self.registration.scope).pathname;
  return p === root || p === root + 'index.html';
}

// Only a real page or file is worth keeping: a 404 or a server error saved
// here would be served back later as if it were the app. The write runs
// inside the event's lifetime so the worker isn't stopped halfway through it.
function saveCopy(e, key, res) {
  if (!res.ok) return;
  const copy = res.clone();
  keepAlive(e, caches.open(CACHE).then((c) => c.put(key, copy)));
}

function keepAlive(e, p) {
  const quiet = p.catch(() => {});
  try { e.waitUntil(quiet); } catch (err) { /* the event already ended; the work still runs while the worker is up */ }
  return quiet;
}

// A redirected response can't answer a navigation — Chrome turns it into a
// network error — so a redirected page is saved as a plain copy of its body.
async function storable(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

// What a launch shows when there's no saved copy and no network: words, not
// a logo that never goes away. Never saved, so it can't be served again once
// the real page is back.
function offlineNotice() {
  return new Response(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="theme-color" content="#15181D"><title>Notebuilt</title><style>' +
    'body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:28px;box-sizing:border-box;' +
    'background:#15181D;color:#E9E2D2;font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;text-align:center}' +
    'h1{font-size:20px;margin:0 0 10px}p{margin:0 0 22px;opacity:.85}' +
    'button{background:#C9A227;color:#15181D;border:0;border-radius:10px;padding:12px 22px;font:600 16px -apple-system,Segoe UI,Roboto,sans-serif}' +
    '</style></head><body><main id="nb-offline"><h1>Notebuilt needs the internet once</h1>' +
    '<p>This phone doesn\'t have its offline copy of Notebuilt yet. Connect to the internet and open it once. After that it opens anywhere, signal or not.</p>' +
    '<button id="again" type="button">Try again</button></main><script>' +
    'document.getElementById("again").onclick=function(){location.reload()};' +
    'addEventListener("online",function(){location.reload()});' +
    '</script></body></html>',
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
