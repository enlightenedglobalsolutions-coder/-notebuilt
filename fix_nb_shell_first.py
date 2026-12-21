#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — opens from its saved copy at once, and an update never throws
the good copy away
Run from the Notebuilt repo folder (index.html and service-worker.js):
    python3 fix_nb_shell_first.py

Thread th_nb_offline_copy. Decided 2026-12-06 by Edwin ("do option 1"):
open the copy saved on the phone at once, every time, and check for a new
version in the background.

WHAT WENT WRONG (live 2026.10.25-1103, reproduced in real Chrome 2026-12-06)
---------------------------------------------------------------------------
On a plane, airplane mode on, Notebuilt sat on its logo and never opened.
Most likely cause: airplane mode leaves Wi-Fi on on Edwin's Samsung, and
in-flight Wi-Fi connects without internet — the dead-end network.
Network-first made every launch wait on it:
  - saved copy present: 3.5 s on the logo (SW_DEADLINE), which looks frozen
  - saved copy missing: `.then((r) => r || net)` waited on the network with
    no deadline at all — a logo forever.
And the copy can go missing: install did cache.addAll(SHELL).catch(() => {}).
addAll is all-or-nothing, so one dropped file during an update saved
NOTHING, the catch said nothing, and activate then deleted the last good
copy. Same when the phone's storage is full at update time. The network-
first path and stale-while-revalidate also saved any response, 404s included.

WHAT CHANGES
------------
service-worker.js — SHELL_FIRST, marked at each site:
  - launches ('/' and '/index.html') answer from the saved copy at once and
    check for a newer page in the background (304 when unchanged, unchanged
    ETag never rewritten, bounded at 20 s)
  - install saves index.html fresh (cache:'reload') or FAILS, so the current
    worker keeps its copy; manifest/icons are saved one at a time, best effort
  - activate deletes old copies only once this version's page is saved
  - nothing saved + no network: a plain "needs the internet once" page after
    at most 8 s instead of a logo forever; its background request is let go
    first so "Try again" isn't queued behind it
  - only ok responses are saved; cache writes run inside the event's lifetime
  - VAULT_SW_GATE untouched; sw_logic.js untouched (still byte-identical to
    the platform/ skeleton — notebuilt runs ahead of it on SHELL_FIRST only)
index.html — the update hand-off in the registration block:
  - watchInstall(): a worker ALREADY installing when register() resolves is
    watched too. The page now opens before the browser's own update check
    finishes, so its 'updatefound' can fire first and never again — the new
    version then waited until the app was closed. Caught by the gate.
  - reg.update() once on open, so a deploy is found this session rather than
    whenever the browser decides (flaky in 1 of 3 gate runs without it).

GATE
----
test_sw_offline_browser.cjs drives real Chrome (14 checks: airplane mode,
plane Wi-Fi, crew link offline, clean / interrupted / storage-full updates,
a page change without a stamp, nothing saved, Try again). On the result of
this script: 14/14, six runs in a row. On the live 2026.10.25-1103 files:
7 of 14 fail — the gate can fail.

Backs up first, exact-match anchors asserted ==1, EVERY inline script block
of index.html syntax-checked plus node --check on the worker, both files
restored from backup on any failure.
"""
import re
import shutil
import subprocess
import sys
from pathlib import Path

# The shared guards. One source of truth — if they cannot be imported, that is
# a hard stop, not a reason to continue without a backup or a syntax check.
sys.path.insert(0, "/Volumes/AI Storage/EGS/platform")
try:
    from fixscript import backup, apply_edits, EditError, check_html
except ImportError as e:
    print(f"❌ cannot import platform/fixscript.py ({e}) — refusing to edit unguarded.")
    sys.exit(1)

SW = Path("service-worker.js")
INDEX = Path("index.html")

# Refuse to write when a syntax check cannot actually run (no node).
ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


def node_check(path):
    """node --check on one .js file -> (ok, report)."""
    try:
        r = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True, timeout=60)
    except FileNotFoundError:
        return False, f"⚠️  node not found — {path} NOT syntax-checked"
    if r.returncode != 0:
        return False, f"❌ node --check {path} failed:\n{r.stderr}"
    return True, f"✅ node --check passed on {path}"


# ---- the edits ------------------------------------------------------------
# Exact strings (raw literals: the worker's notice text holds a \' that must
# survive as written), never regex. Each anchor must match EXACTLY once.
# The CACHE_VERSION line sits between anchors on purpose: whatever egs-deploy.sh
# last stamped there is left exactly as it is.
SW_EDITS = [
    # ---- service-worker.js: header names both notebuilt-only changes ----
    (r"""/* ============================================================================
   EGS STANDARD SERVICE WORKER — identical across every EGS app, EXCEPT the
   install handler below: notebuilt is the one EGS app with a vault key that
   lives only in page memory, so it's the one app where an instant activation
   (skipWaiting -> clients.claim -> reload) can silently drop that key mid-use.
   Every other app still self-activates on install; here activation waits for
   an explicit SKIP_WAITING message that index.html only sends once the vault
   is locked and no capture is in flight. See VAULT_SW_GATE in index.html.

   You change ONE line per app: APP_NAME. egs-deploy.sh stamps CACHE_VERSION
   on every deploy. The caching DECISIONS live in sw_logic.js (unit-tested);
   this worker imports and runs that exact code, so what's tested is what ships.

   Why updates "just work": HTML is served NETWORK-FIRST. Online, the browser
   always fetches the freshly deployed index.html; the cache is only the
   offline fallback. No re-download, no manual cache clearing, ever.
   ========================================================================== */

""",
     r"""/* ============================================================================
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

""",
     'service-worker.js: header names both notebuilt-only changes'),
    # ---- service-worker.js: offline copy + install that can't save nothing ----
    (r"""// Offline shell. For single-file apps this is basically index.html + icons.
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL).catch(() => {}))   // tolerate a missing asset
    // VAULT_SW_GATE: no self.skipWaiting() here. With no prior controller
    // (first install ever) the browser activates this worker on its own —
    // nothing changes for a fresh install. With a prior controller (an
    // update), this worker now WAITS until the page tells it to go, via the
    // 'message' listener below. That page-side gate is what makes it safe
    // for this one app to defer activation without touching the network-first
    // fetch path (unchanged below) or breaking every other EGS app's
    // instant-activate behavior.
  );
});

""",
     r"""// SHELL_FIRST — the offline copy. For a single-file app the page IS the app:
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

""",
     "service-worker.js: offline copy + install that can't save nothing"),
    # ---- service-worker.js: activate keeps the old copy until the new page is saved ----
    (r"""self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        EGS_SW.staleCaches(keys, APP_NAME, CACHE_VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())                // control open pages immediately
  );
});

""",
     r"""self.addEventListener('activate', (e) => {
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

""",
     'service-worker.js: activate keeps the old copy until the new page is saved'),
    # ---- service-worker.js: launch from the saved copy, check in the background ----
    (r"""self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                    // never cache writes (backend-safe)

  const strategy = EGS_SW.strategyFor(req.mode, req.headers.get('accept'));

  if (strategy === 'network-first') {
    // SW_DEADLINE — fresh HTML when online; cached HTML when offline OR when
    // the network hangs without answering. The cache write is attached to the
    // NETWORK promise, not to the race, so a response that arrives after the
    // deadline still lands in the cache for the next launch.
    const net = fetch(req)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; });
    net.catch(() => {});                               // a late failure is not an unhandled rejection
    e.respondWith(
      EGS_SW.raceTimeout(net, EGS_SW.NET_TIMEOUT_MS, () =>
        caches.match(req)
          .then((r) => r || caches.match('./index.html'))
          .then((r) => r || net))                      // nothing cached at all: the network is all there is
    );
    return;
  }

  // stale-while-revalidate: instant from cache, refreshed in the background.
  e.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
        .catch(() => cached);
      return cached || network;
    })
  );
});
""",
     r"""self.addEventListener('fetch', (e) => {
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
""",
     'service-worker.js: launch from the saved copy, check in the background'),
]

INDEX_EDITS = [
    # ---- index.html: watchInstall() helper ----
    (r"""  function applyWaiting(){ if(reg && reg.waiting) reg.waiting.postMessage('SKIP_WAITING'); }
""",
     r"""  function applyWaiting(){ if(reg && reg.waiting) reg.waiting.postMessage('SKIP_WAITING'); }
  function watchInstall(nw){
    if(!nw) return;
    nw.addEventListener('statechange', function(){
      if(nw.state==='installed' && navigator.serviceWorker.controller){
        egsUpdateBanner();
        if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting();
      }
    });
  }
""",
     'index.html: watchInstall() helper'),
    # ---- index.html: catch an update already installing + ask for one on open ----
    (r"""      if(reg.waiting){ egsUpdateBanner(); if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting(); }
      reg.addEventListener('updatefound', function(){
        var nw=reg.installing; if(!nw) return;
        nw.addEventListener('statechange', function(){
          if(nw.state==='installed' && navigator.serviceWorker.controller){
            egsUpdateBanner();
            if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting();
          }
        });
      });
""",
     r"""      if(reg.waiting){ egsUpdateBanner(); if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting(); }
      /* SHELL_FIRST — the page now opens from the saved copy before the
         browser's own update check is done, so a new worker can already be
         INSTALLING by the time this runs. Its 'updatefound' has fired and
         won't fire again: without this it waits until the app is closed.
         Caught by the real-browser gate, 2026-12-06. */
      else if(reg.installing) watchInstall(reg.installing);
      reg.addEventListener('updatefound', function(){ watchInstall(reg.installing); });
      /* SHELL_FIRST — opening no longer fetches the page first, so ask for a
         newer worker right away rather than waiting on the browser's own
         check (its timing is the browser's choice) or the 20-minute poll. */
      reg.update().catch(function(){});
""",
     'index.html: catch an update already installing + ask for one on open'),
]


def main():
    for p in (SW, INDEX):
        if not p.exists():
            fail(f"{p} not found. Run this from the Notebuilt repo folder.")
    sw_text = SW.read_text(encoding="utf-8")
    ix_text = INDEX.read_text(encoding="utf-8")
    if "const APP_NAME      = 'notebuilt';" not in sw_text:
        fail("this service-worker.js isn't Notebuilt's — wrong folder?")
    if "SHELL_FIRST" in sw_text or "function watchInstall(nw){" in ix_text:
        fail("SHELL_FIRST is already in place — nothing to do.")

    try:
        sw_new = apply_edits(sw_text, SW_EDITS)
        ix_new = apply_edits(ix_text, INDEX_EDITS)
    except EditError as e:
        fail(str(e))

    # ---- guards ----------------------------------------------------------
    # What the edit is FOR is there, what it replaces is gone, and what it
    # must not disturb is byte-true.
    for s in ("const SHELL_PAGE   = './index.html';", "function openShell(e) {", "function refreshShell(ctl) {",
              "function offlineNotice() {", "    if (saved) {", "      ctl.abort();", "function saveCopy(e, key, res) {"):
        if sw_new.count(s) != 1:
            fail(f"service-worker.js: expected exactly one {s!r}")
    for gone in ("c.addAll(SHELL)", ".then((r) => r || net))", "const SHELL = ["):
        if gone in sw_new:
            fail(f"service-worker.js: the old code is still there: {gone!r}")
    for keep in ("importScripts('./sw_logic.js');   // provides self.EGS_SW",
                 "const APP_NAME      = 'notebuilt';   // <-- the ONE line you change per app",
                 "const CACHE = EGS_SW.cacheName(APP_NAME, CACHE_VERSION);",
                 "  if (e.data === 'SKIP_WAITING') self.skipWaiting();   // sent only when index.html has confirmed it's safe"):
        if sw_new.count(keep) != 1:
            fail(f"service-worker.js: a line that must not move moved: {keep!r}")
    stamp = re.search(r"^const CACHE_VERSION = '[^']*';.*$", sw_text, re.M)
    if not stamp or sw_new.count(stamp.group(0)) != 1:
        fail("service-worker.js: the deployed CACHE_VERSION line did not survive as it was.")
    if sw_new.count("self.skipWaiting()") != sw_text.count("self.skipWaiting()"):
        fail("service-worker.js: VAULT_SW_GATE changed — skipWaiting must still come only from the page's message.")

    if ix_new.count("function watchInstall(nw){") != 1 or ix_new.count("else if(reg.installing) watchInstall(reg.installing);") != 1:
        fail("index.html: the update hand-off did not land exactly once.")
    if ix_new.count("reg.update().catch(function(){});") != ix_text.count("reg.update().catch(function(){});") + 1:
        fail("index.html: expected exactly one new on-open update check.")
    gate = "if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting();"
    if ix_new.count(gate) != ix_text.count(gate):
        fail("index.html: VAULT_SW_GATE's hold-or-apply line count changed.")
    # The registration block runs from its header comment to the install-prompt
    # chunk after it. That chunk's marker also appears earlier (in the CSS), so
    # the end is searched for AFTER the start — the first draft of this guard
    # didn't, and failed closed on the real file.
    a, z = "/* EGS standard PWA registration", "/* CHUNK18_INSTALL_PROMPT */"
    ia, ib = ix_text.index(a), ix_new.index(a)
    if ix_text[:ia] != ix_new[:ib] or ix_text[ix_text.index(z, ia):] != ix_new[ix_new.index(z, ib):]:
        fail("index.html: something outside the registration block changed.")

    # ---- backup, then write ---------------------------------------------
    sw_bak = backup(SW)
    ix_bak = backup(INDEX)
    print(f"\U0001f5c4  Backups saved to {sw_bak} and {ix_bak}")
    SW.write_text(sw_new, encoding="utf-8")
    INDEX.write_text(ix_new, encoding="utf-8")
    print(f"✏️  Applied {len(SW_EDITS)} edit(s) to {SW} and {len(INDEX_EDITS)} to {INDEX}")

    # ---- syntax checks, or restore both ---------------------------------
    ok_ix, report_ix = check_html(ix_new)
    ok_sw, report_sw = node_check(SW)
    print(report_ix)
    print(report_sw)
    if not (ok_ix and ok_sw):
        if "node not found" in (report_ix + report_sw) and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            shutil.copy2(sw_bak, SW)
            shutil.copy2(ix_bak, INDEX)
            fail("restored both files from backup — nothing was changed.")

    print("\n✅ Notebuilt opens from its saved copy at once; an update keeps the good copy until the new one is saved.")
    print("   Next: node test_sw_offline_browser.cjs (real Chrome) — every check must pass before deploying.")


if __name__ == "__main__":
    main()
