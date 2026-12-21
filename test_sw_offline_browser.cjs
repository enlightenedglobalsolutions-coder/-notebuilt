#!/usr/bin/env node
/* ============================================================================
   Notebuilt — real-browser offline gate for the service worker
   (th_nb_offline_copy, SHELL_FIRST). Run from the Notebuilt repo folder:

       node test_sw_offline_browser.cjs

   EGS rule since 2026-08-13: a service-worker change ships only after a
   real-browser cold-launch gate. Node can't see browser-only failures (the
   Illegal invocation passed 30 node assertions). This is that gate for the
   launch path. It serves THIS folder through a stand-in for GitHub Pages
   (test_sw_offline_server.py, 127.0.0.1 only) and drives real Google Chrome
   through airplane mode, plane Wi-Fi, interrupted and clean updates.

   Needs python3, Google Chrome and Playwright. If require('playwright')
   fails, install it OUTSIDE this public repo and point at it:
       npm i --prefix ~/.egs-gate playwright
       PLAYWRIGHT_PATH=~/.egs-gate/node_modules/playwright node test_sw_offline_browser.cjs
   CHROME_PATH=<binary> picks a specific Chrome instead of the installed one.

   Every check runs in a fresh browser profile. Before each cold launch the
   browser's own HTTP cache is emptied: on the phone, an offline launch comes
   long after GitHub Pages' 10-minute max-age has run out, so only the service
   worker's saved copy can help — which is exactly what this measures.
   Launches run at 4x CPU slowdown (a mid-range phone).
   Exit code 0 = every check passed.
   ========================================================================== */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');

let pw;
try { pw = require(process.env.PLAYWRIGHT_PATH || 'playwright'); }
catch (e) {
  console.error('❌ Playwright not found. Install it outside the repo:\n'
    + '   npm i --prefix ~/.egs-gate playwright\n'
    + '   PLAYWRIGHT_PATH=~/.egs-gate/node_modules/playwright node ' + path.basename(__filename));
  process.exit(2);
}

const SERVE = path.resolve(process.argv[2] || process.cwd());
const SERVER = path.join(__dirname, 'test_sw_offline_server.py');
const PORT = +(process.env.GATE_PORT || 8791);
const ORIGIN = 'http://127.0.0.1:' + PORT;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-sw-gate-'));
const CONTROL = path.join(TMP, 'control.json'), LOG = path.join(TMP, 'server.log');
const V1 = '2099.01.01-0001', V2 = '2099.01.01-0002';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let server = null, browser = null;

for (const f of ['index.html', 'service-worker.js', 'sw_logic.js', 'manifest.webmanifest', 'test_sw_offline_server.py']) {
  const where = f === 'test_sw_offline_server.py' ? __dirname : SERVE;
  if (!fs.existsSync(path.join(where, f))) { console.error('❌ ' + f + ' not found in ' + where + ' — run this from the Notebuilt repo folder.'); process.exit(2); }
}

function net(c) { fs.writeFileSync(CONTROL + '.tmp', JSON.stringify(c)); fs.renameSync(CONTROL + '.tmp', CONTROL); }
function check(name, pass, detail) {
  results.push({ name, pass: !!pass, detail });
  console.log((pass ? '✅ ' : '❌ ') + name + (detail ? '\n     ' + detail : ''));
}
function said(r) {
  return (r.opened ? 'opened' : r.notice ? 'showed the plain message' : 'did NOT open') + ' after ' + r.seconds + ' s'
    + (r.build ? ' (' + r.build + ')' : '') + (r.error ? ' — ' + r.error : '');
}

async function startServer() {
  net({ mode: 'up' });
  server = spawn('python3', ['-I', SERVER, SERVE, String(PORT), CONTROL, LOG], { stdio: 'inherit' });
  for (let i = 0; i < 60; i++) {
    const up = await new Promise((res) => http.get(ORIGIN + '/manifest.webmanifest', (r) => { r.resume(); res(r.statusCode === 200); }).on('error', () => res(false)));
    if (up) return;
    await sleep(100);
  }
  throw new Error('test server did not start on ' + ORIGIN);
}

async function launchBrowser() {
  if (process.env.CHROME_PATH) return pw.chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
  try { return await pw.chromium.launch({ headless: true, channel: 'chrome' }); }
  catch (e) { console.log("ℹ️  Google Chrome not found by Playwright; using Playwright's own Chromium."); return pw.chromium.launch({ headless: true }); }
}

async function fresh(fn) {                       // a brand-new profile: nothing installed, nothing saved
  const ctx = await browser.newContext();
  try { await fn(ctx); } finally { await ctx.close(); }
}

async function install(ctx) {                    // the first online open: worker installed, page saved
  const page = await ctx.newPage();
  await page.goto(ORIGIN + '/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 });
  await sleep(1500);
  return page;
}

async function emptyHttpCache(ctx) {
  const tmp = await ctx.newPage();
  await (await ctx.newCDPSession(tmp)).send('Network.clearBrowserCache');
  await tmp.close();
}

async function coldLaunch(ctx, urlPath, waitMs) {
  for (const p of ctx.pages()) await p.close();     // swiped closed
  await emptyHttpCache(ctx);
  const page = await ctx.newPage();
  await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t0 = Date.now(), wait = waitMs || 15000;
  const r = { opened: false, notice: false, build: null, seconds: null, error: null, page };
  try {
    await page.goto(ORIGIN + (urlPath || '/index.html'), { waitUntil: 'domcontentloaded', timeout: wait });
    await page.waitForFunction(() => {
      if (document.getElementById('nb-offline')) return true;
      const app = document.getElementById('app'), lock = document.getElementById('lock');
      return !!((app && app.childElementCount > 0) || (lock && !lock.classList.contains('hidden')));
    }, null, { timeout: wait });
    r.seconds = +((Date.now() - t0) / 1000).toFixed(1);
    const s = await page.evaluate(() => ({
      notice: !!document.getElementById('nb-offline'),
      build: (document.querySelector('meta[name="gate-build"]') || {}).content || null,
      title: document.title }));
    r.notice = s.notice; r.opened = !s.notice && s.title === 'Notebuilt'; r.build = s.build;
  } catch (e) {
    r.seconds = +((Date.now() - t0) / 1000).toFixed(1);
    r.error = e.message.split('\n')[0];
  }
  return r;
}

async function waitForBuild(ctx, want, ms) {     // survives the controllerchange reload
  const t0 = Date.now(); let last = null;
  while (Date.now() - t0 < ms) {
    for (const p of ctx.pages()) {
      try { last = await p.evaluate(() => (document.querySelector('meta[name="gate-build"]') || {}).content || null); } catch (e) {}
      if (last === want) return last;
    }
    await sleep(300);
  }
  return last;
}

async function savedCopies(ctx) {                // read from inside the worker: works even when the page failed
  for (const w of ctx.serviceWorkers().slice().reverse()) {
    try {
      return await w.evaluate(async () => {
        const out = {};
        for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map((q) => new URL(q.url).pathname);
        return out;
      });
    } catch (e) { /* that worker is gone; try the next */ }
  }
  return {};
}

async function deploy(page, c) {                 // a new version goes live; the page's update check finds it
  net(c);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).catch(() => {}));
  await sleep(5000);
}

(async () => {
  await startServer();
  browser = await launchBrowser();
  console.log('Notebuilt offline gate — serving ' + SERVE + '\n');

  await fresh(async (ctx) => {
    net({ version: V1, htmlTag: 'build-1', mode: 'up' });
    const page = await install(ctx);
    await page.evaluate(() => fetch('/no-such-file.png').catch(() => {}));     // a 404 through the worker
    await sleep(800);
    const saved = Object.values(await savedCopies(ctx)).flat();
    check('a 404 is never saved as if it were a file', !saved.includes('/no-such-file.png'), 'saved: ' + saved.join(' '));

    net({ version: V1, htmlTag: 'build-1', mode: 'down' });
    let r = await coldLaunch(ctx);
    check('airplane mode, Wi-Fi off: opens in under 1.5 s', r.opened && r.seconds < 1.5, said(r));

    net({ version: V1, htmlTag: 'build-1', mode: 'hang' });
    r = await coldLaunch(ctx);
    check('airplane mode, Wi-Fi on with no internet (plane): opens in under 1.5 s', r.opened && r.seconds < 1.5, said(r));

    net({ version: V1, htmlTag: 'build-1', mode: 'down' });
    r = await coldLaunch(ctx, '/#crew=gate-check');
    check('a crew link opened offline still opens the app', r.opened, said(r));
  });

  await fresh(async (ctx) => {
    net({ version: V1, htmlTag: 'build-1', mode: 'up' });
    await install(ctx);
    net({ version: V2, htmlTag: 'build-2', mode: 'up' });                    // deploy, then an ordinary online launch
    await coldLaunch(ctx);
    const b = await waitForBuild(ctx, 'build-2', 20000);
    check('a deploy reaches the open app by itself, no cache clearing', b === 'build-2', 'page shows ' + b);
    const keys = Object.keys(await savedCopies(ctx));
    check("after the update only the new version's copy is kept", keys.length === 1 && keys[0].endsWith(V2), 'caches: ' + keys.join(' '));
    net({ version: V2, htmlTag: 'build-2', mode: 'down' });
    const r = await coldLaunch(ctx);
    check('after a clean update, airplane mode opens the new version', r.opened && r.build === 'build-2', said(r));
  });

  await fresh(async (ctx) => {
    net({ version: V1, htmlTag: 'build-1', mode: 'up' });
    await install(ctx);
    net({ version: V1, htmlTag: 'build-1b', mode: 'up' });                   // page changed, worker NOT re-stamped
    await coldLaunch(ctx);
    await sleep(2500);
    const r = await coldLaunch(ctx);
    check('a page change that skipped the stamp shows by the next launch', r.build === 'build-1b', said(r));
  });

  await fresh(async (ctx) => {
    net({ version: V1, htmlTag: 'build-1', mode: 'up' });
    const page = await install(ctx);
    await emptyHttpCache(ctx);
    await deploy(page, { version: V2, htmlTag: 'build-2', mode: 'up', drop: ['/index.html'], downAfterDrop: true });
    const r = await coldLaunch(ctx);                                          // the signal never came back
    check('signal lost while an update downloads: airplane mode still opens (previous version)', r.opened && r.build === 'build-1', said(r));
  });

  await fresh(async (ctx) => {
    net({ version: V1, htmlTag: 'build-1', mode: 'up' });
    const page = await install(ctx);
    await emptyHttpCache(ctx);
    await (await ctx.newCDPSession(page)).send('Storage.overrideQuotaForOrigin', { origin: ORIGIN, quotaSize: 150000 });
    await deploy(page, { version: V2, htmlTag: 'build-2', mode: 'up' });
    net({ version: V2, htmlTag: 'build-2', mode: 'down' });
    const r = await coldLaunch(ctx);
    check('phone storage full when an update arrives: airplane mode still opens', r.opened, said(r));
  });

  await fresh(async (ctx) => {
    net({ version: V1, htmlTag: 'build-1', mode: 'up' });
    const page = await install(ctx);
    await emptyHttpCache(ctx);
    await deploy(page, { version: V2, htmlTag: 'build-2', mode: 'up', drop: ['/icons/icon-512.png'] });
    net({ version: V2, htmlTag: 'build-2', mode: 'down' });
    const r = await coldLaunch(ctx);
    check('one icon missing during an update still saves the new version', r.opened && r.build === 'build-2', said(r));
  });

  await fresh(async (ctx) => {
    net({ version: V1, htmlTag: 'build-1', mode: 'up' });
    const page = await install(ctx);
    await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });   // the saved copy is lost
    net({ version: V1, htmlTag: 'build-1', mode: 'down' });
    let r = await coldLaunch(ctx);
    check('no saved copy, airplane mode: a plain message right away, not an error page', r.notice && r.seconds < 1.5, said(r));
    net({ version: V1, htmlTag: 'build-1', mode: 'hang' });
    r = await coldLaunch(ctx, '/index.html', 20000);
    check('no saved copy, Wi-Fi with no internet: a plain message within 10 s, not an endless logo', r.notice && r.seconds < 10, said(r));
    let back = false;
    if (r.notice) {
      net({ version: V1, htmlTag: 'build-1', mode: 'up' });
      await r.page.click('#again');
      try {
        await r.page.waitForFunction(() => { const a = document.getElementById('app'); return !!(a && a.childElementCount > 0); }, null, { timeout: 15000 });
        back = true;
      } catch (e) {}
    }
    check('back online, "Try again" opens the app', back);
  });

  const failed = results.filter((x) => !x.pass).length;
  console.log('\n' + (failed ? '❌ ' + failed + ' of ' + results.length + ' checks FAILED' : '✅ all ' + results.length + ' checks passed'));
  await browser.close();
  server.kill('SIGKILL');
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})().catch(async (e) => {
  console.error('❌ gate error:', e);
  try { if (browser) await browser.close(); } catch (x) {}
  if (server) server.kill('SIGKILL');
  process.exit(2);
});
