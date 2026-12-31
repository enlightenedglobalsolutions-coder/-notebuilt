// test_quiet_update.mjs — real-browser gate for th_nb_quiet_update: a new
// version never interrupts anyone, and still arrives.
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the
// harness of test_look2_details.mjs, with the REAL service worker running.
// Usage: node test_quiet_update.mjs <dir with the NEW index.html> [old git ref, default 0d2f23a]
//   CHROME=/path/to/chrome overrides the Mac default. SHOW=1 also prints what
//   each mutant, and the build before this one, was caught by.
//
// Every scenario gets a phone of its own: a browser context nothing has ever
// been saved in. The server here gives out one of two versions, and can hold
// back the copy of the page the worker saves. So a new version lands exactly
// when a scenario says, in the middle of a word, and not when timing decides.
// A scenario returns what is wrong with a build; an empty list is a pass. The
// build before this one and the mutants go through the same scenarios.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
const OLD_REF = process.argv[3] || '0d2f23a';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8798, DBG = 9368;
const ORIGIN = `http://${HOST}:${HTTP}`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 900) : ''); }
}

// ---------- the builds ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const NEW = readFileSync(join(SRC, 'index.html'), 'utf8'), WORKER = readFileSync(join(SRC, 'service-worker.js'), 'utf8');
if (!NEW.includes('NB_QUIET_UPDATE')) { console.error('ABORT: the build under test has no refresh rule'); process.exit(2); }
let OLD;
try { OLD = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
catch (e) { console.error(`ABORT: cannot read ${OLD_REF}:index.html from git`); process.exit(2); }
if (OLD.includes('NB_QUIET_UPDATE')) { console.error(`ABORT: ${OLD_REF} already has the refresh rule; give the ref before it`); process.exit(2); }
const stampOf = (s, re, what) => { const m = s.match(re); if (!m) { console.error(`ABORT: no version stamp in ${what}`); process.exit(2); } return m[1]; };
const PAGE_STAMP = /window\.EGS_VERSION = '([^']+)'/, WORKER_STAMP = /const CACHE_VERSION = '([^']+)'/;
const V = { A: '2099.01.01-0001', B: '2099.01.01-0002' };
const mutant = (name, from, to) => {
  if (NEW.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  return NEW.replace(from, () => to);
};

// ---------- the server: one of two versions, and a hold on the worker's copy ----------
const site = { page: NEW, v: 'A', hold: false, held: [] };
const release = () => { site.hold = false; for (const go of site.held.splice(0)) go(); };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, ORIGIN).pathname); if (path === '/') path = '/index.html';
  const give = (code, body) => { res.writeHead(code, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); res.end(body); };
  const answer = () => {
    if (path === '/index.html') return give(200, site.page.replaceAll(stampOf(site.page, PAGE_STAMP, 'index.html'), V[site.v]));
    if (path === '/service-worker.js') return give(200, WORKER.replaceAll(stampOf(WORKER, WORKER_STAMP, 'service-worker.js'), V[site.v]));
    const f = join(SRC, normalize(path).replace(/^([/\\]|\.\.)+/, ''));
    try { give(200, readFileSync(f)); } catch (e) { give(404, 'not here'); }
  };
  // The page a person opens comes at once; the copy the worker saves can wait.
  if (site.hold && path === '/index.html' && req.headers['sec-fetch-dest'] !== 'document') site.held.push(answer); else answer();
});
await new Promise((res, rej) => { server.on('error', rej); server.listen(HTTP, HOST, res); }).catch(e => { console.error(`ABORT: port ${HTTP}: ${e.message}`); process.exit(2); });

// ---------- Chrome ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const profile = mkdtempSync(join(tmpdir(), 'nb-quiet-'));
const root = typeof process.getuid === 'function' && process.getuid() === 0;
const chrome = spawn(CHROME, ['--headless=new', ...(root ? ['--no-sandbox'] : []), `--remote-debugging-port=${DBG}`, `--remote-debugging-address=${HOST}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank'], { stdio: 'ignore' });
function cleanup() { try { chrome.kill(); } catch (e) {} try { server.close(); server.closeAllConnections(); } catch (e) {} try { rmSync(profile, { recursive: true, force: true }); } catch (e) {} }
process.on('exit', cleanup);
let wsUrl;
for (let i = 0; i < 100 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://${HOST}:${DBG}/json/version`)).json()).webSocketDebuggerUrl; } catch (e) { await sleep(100); } }
const ws = new WebSocket(wsUrl);
await new Promise(r => ws.addEventListener('open', r));
let mid = 0; const pend = new Map(); const handlers = new Set();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else handlers.forEach(h => h(m));
});
// A call Chrome never answers stops the run: exit 3, naming the call. It is
// never a failed check or a caught mutant.
const CDP_LIMIT_MS = 30000;
let CURRENT = 'start-up';
const send = (method, params = {}, sessionId) => {
  const id = ++mid; ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((res, rej) => {
    const t = setTimeout(() => {
      console.error(`\nABORT (no verdict): DevTools call ${method} did not answer in ${CDP_LIMIT_MS / 1000} s, during ${CURRENT}`);
      console.log(`\n${pass} passed, ${fail} failed before the stop — the run did not finish`);
      process.exit(3);
    }, CDP_LIMIT_MS);
    pend.set(id, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
  });
};

// ---------- a phone, and the app open on it ----------
const PHONES = new Set();
async function phone(page) { site.page = page; site.v = 'A'; release(); const { browserContextId } = await send('Target.createBrowserContext'); PHONES.add(browserContextId); return browserContextId; }
async function open(ctx, path = '/', { url = null, w = 390, h = 844 } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId: ctx });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const p = { targetId, loads: 0, errors: [], send: (m, pa) => send(m, pa, sessionId) };
  const hd = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.loadEventFired') p.loads++;
    if (m.method === 'Page.javascriptDialogOpening') p.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    if (m.method === 'Runtime.exceptionThrown') p.errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
  };
  handlers.add(hd); p.close = async () => { handlers.delete(hd); await send('Target.closeTarget', { targetId }); await sleep(250); };
  p.ev = async expr => {
    const r = await p.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  p.until = async (expr, ms = 10000) => { for (let i = 0; i < ms / 60; i++) { try { if (await p.ev(expr)) return true; } catch (e) {} await sleep(60); } return false; };
  p.front = () => p.send('Page.bringToFront');
  await p.send('Page.enable'); await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  p.loads = 0;
  await p.send('Page.navigate', { url: url || ORIGIN + path });
  await p.until(`document.readyState==='complete' && typeof navState==='function' && window.EGS_VERSION`); await sleep(120);
  // A real tap, and only where a finger would really land on the thing itself.
  p.tap = async sel => {
    if (/^\.egs-(tour|point) /.test(sel)) await sleep(400);              // its words change a frame before it moves into place
    const c = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; let b=e.getBoundingClientRect(); if(b.top<0||b.bottom>innerHeight){ e.scrollIntoView({block:'center'}); b=e.getBoundingClientRect(); }
      const x=b.left+b.width/2, y=b.top+b.height/2, h=document.elementFromPoint(x,y); return {x,y,hit:!!h&&(h===e||e.contains(h))}; })()`);
    if (!c) throw new Error('nothing to tap at ' + sel); if (!c.hit) throw new Error('something covers ' + sel);
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: c.x, y: c.y, button: 'left', clickCount: 1 });
    await sleep(120);
  };
  p.type = async text => { for (const ch of text) { await p.send('Input.insertText', { text: ch }); await sleep(12); } };
  return p;
}
const T0 = 1790000000000, day = 86400000;
const USER = {
  'notebuilt.houses': [{ id: 'hA', name: 'Alder Job', category: 'construction', address: '', status: 'active', jobType: 'trim', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2 }],
  'notebuilt.tasks': [{ id: 't1', text: 'Hang doors', status: 'todo', houseId: 'hA', createdAt: T0, updatedAt: T0, doneAt: null, dueDate: null }],
  'notebuilt.notes': [], 'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2, camIntroSeen: true },
  'notebuilt.guideNoticeSeen': '1', 'notebuilt.installPromptDismissed': '1', 'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 7 * day),
  'notebuilt.tour': { v: 1, firstRun: false, done: true, check: 'off', seen: ['2026-10-projects-on-todo', '2026-10-getting-started'] },
};
// Someone who already uses Notebuilt: version A saved on the phone, work in it,
// the app closed. Then version B goes out.
async function user(page, seed = {}, { out = true } = {}) {
  const c = await phone(page), p = await open(c);
  if (!(await p.until(`!!navigator.serviceWorker.controller`))) throw new Error('version A was never saved on the phone');
  await sleep(500); await p.until(`document.readyState==='complete' && typeof navState==='function'`);
  await p.ev(`(()=>{ localStorage.clear(); const s=${JSON.stringify({ ...USER, ...seed })}; for(const [k,v] of Object.entries(s)) if(v!==null) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v)); return true; })()`);
  await p.close(); if (out) site.v = 'B';
  return c;
}
const MSG = `!!document.getElementById('egs-update')`, VER = `window.EGS_VERSION`;
// The new version is saved on the phone: '' when the app says so and leaves the
// page alone, or what it did instead. It is alone once the new worker has sat
// waiting for a second and a half; one that isn't waiting is about to take charge.
const WAITS = `navigator.serviceWorker.getRegistration().then(r=>!!r&&!!r.waiting)`;
const landed = async p => {
  let still = 0; for (let i = 0; i < 140 && p.loads === 1 && still < 17; i++) { still = await p.ev(`${MSG} && ${WAITS}`).catch(() => false) ? still + 1 : 0; await sleep(90); }
  return p.loads !== 1 ? 'it reloaded by itself' : still < 17 ? ((await p.ev(MSG)) ? 'the new version did not wait its turn' : 'it never said a new version is ready') : '';
};
// The offline copy is saved on a first visit: nothing is waiting there, so give
// a reload the time to come.
const reloads = async (p, ms = 2200) => { for (let i = 0; i < ms / 90 && p.loads === 1; i++) await sleep(90); return p.loads !== 1; };
const saved = async p => { await p.until(`!!navigator.serviceWorker.controller`); await reloads(p); };
const TEXT = 'Order hinges and casing for Alder', HALF = TEXT.slice(0, 15), REST = TEXT.slice(15);
const box = (p, sel) => p.ev(`(()=>{ const e=document.querySelector('${sel}'); return e?e.value:null; })()`);
// Is the message what a finger would land on, there in the middle of it?
const ONTOP = `(()=>{ const m=document.getElementById('egs-update'); if(!m||!m.getClientRects().length) return false; const b=m.getBoundingClientRect(), h=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2); return !!h&&m.contains(h); })()`;
async function scen(name, page, fn) {
  CURRENT = name;
  try { return await fn(page); }
  catch (e) { return ['threw: ' + e.message.split('\n')[0]]; }
  finally { release(); for (const c of [...PHONES]) { PHONES.delete(c); await send('Target.disposeBrowserContext', { browserContextId: c }).catch(() => {}); } }
}

// A crew link made by the app's own component, the way Pro makes one.
const crewLink = await (async () => {
  CURRENT = 'making a crew link'; const c = await phone(NEW), p = await open(c);
  const link = await p.ev(`(async()=>{ const t=Math.floor(Date.now()/1000)-3600, d=new Date(), day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'), joe=EGSCrew.newId();
    const list={ f:'egs-crew', v:EGSCrew.VERSION, k:'list', listId:EGSCrew.newId(), issuedAt:t, boss:{id:EGSCrew.newId(),name:'Mike'}, job:{id:EGSCrew.newId(),name:'Oak St reno'}, day, mode:'private', workers:[{id:joe,name:'Joe'}],
      tasks:[1,2,3].map(i=>({id:String(i),worker:joe,text:'Hang door '+i,order:i,editedAt:t,gone:null})) };
    const s=await EGSCrew.split(EGSCrew.sliceFor(list,joe,{},t+60)); return s.ok?s.parts[0].link:null; })()`);
  await send('Target.disposeBrowserContext', { browserContextId: c }); PHONES.delete(c);
  if (!link) { console.error('ABORT: could not make a crew link'); process.exit(2); }
  return ORIGIN + '/index.html#' + link.split('#')[1];
})();

// ======================================================================
// the scenarios: each returns a list of what is wrong
// ======================================================================
const firstTyping = async page => {                                       // a phone that has never had Notebuilt
  const bad = [], c = await phone(page); site.hold = true; const p = await open(c);
  await p.tap('.egs-tour .egs-tour-link'); await p.tap('#fab'); await p.tap('#t-text'); await p.type(HALF);
  release(); await saved(p);
  if (p.loads !== 1) return [`the page reloaded itself with "${HALF}" typed; the box now holds ${JSON.stringify(await box(p, '#t-text'))}`];
  await p.type(REST); if (await box(p, '#t-text') !== TEXT) bad.push('the text changed: ' + await box(p, '#t-text'));
  if (await p.ev(MSG)) bad.push('it says a new version is ready on a first visit');
  await p.tap('#t-save'); if (!(await p.ev(`tasks.some(t=>t.text===${JSON.stringify(TEXT)})`))) bad.push('the to-do was not saved');
  return [...bad, ...p.errors];
};
const firstLooking = async page => {
  const c = await phone(page), p = await open(c); await saved(p); await sleep(300);
  return [...(p.loads === 1 ? [] : [`the welcome card was loaded ${p.loads} times`]), ...((await p.ev(`!!document.querySelector('.egs-tour')`)) ? [] : ['no welcome card']), ...p.errors];
};
const crewAdd = async p => {
  if (p.loads !== 1) return [`the page reloaded itself; ${await p.ev(`!!document.querySelector('[data-crew-add]')`) ? 'Add is still there' : 'the list is gone, and its link has left the address: ' + await p.ev('location.hash')}`];
  await p.tap('[data-crew-add]'); return (await p.until(`crewRecs.length===1 && view.name==='crewlist'`, 4000)) ? [] : ['Add did not add the list'];
};
const firstCrew = async page => {
  const c = await phone(page); site.hold = true; const p = await open(c, null, { url: crewLink });
  if (!(await p.until(`!!document.querySelector('[data-crew-add]')`))) return ['the crew list never showed'];
  release(); await saved(p); return [...await crewAdd(p), ...p.errors];
};
const updateCrew = async page => {                                        // nothing on the screen has been touched
  const c = await user(page); site.hold = true; const p = await open(c, null, { url: crewLink });
  if (!(await p.until(`!!document.querySelector('[data-crew-add]')`))) return ['the crew list never showed'];
  release(); const how = await landed(p); return [...await crewAdd(p), ...(how ? [how] : []), ...p.errors];
};
const BOXES = { 'a to-do': ['/', '#t-text'], 'a new project': ['/#/houses', '#h-name'], 'a note': ['/#/notes', '#note-body'] };
const updateTyping = what => async page => {
  const [path, sel] = BOXES[what], bad = [], c = await user(page); site.hold = true; const p = await open(c, path);
  await p.tap('#fab'); await p.until(`!!document.querySelector('${sel}')`, 3000); await p.tap(sel); await p.type(HALF);
  release(); const how = await landed(p);
  if (p.loads !== 1) return [`the page reloaded itself with "${HALF}" typed; the box now holds ${JSON.stringify(await box(p, sel))}`]; if (how) return [how];
  await p.type(REST); if (await box(p, sel) !== TEXT) bad.push('the text changed: ' + await box(p, sel));
  if (await p.ev(VER) !== V.A) bad.push('it changed version under them');
  if (what === 'a to-do') {
    if (await p.ev(ONTOP)) bad.push('the message is on top of the sheet');
    await p.tap('#t-save'); await sleep(200); if (!(await p.ev(ONTOP))) bad.push('the message can\'t be seen once the sheet is closed');
    await p.close(); await sleep(1500); const q = await open(c); await sleep(1200);
    if (await q.ev(VER) !== V.B) bad.push('closed and reopened, and still on the old version'); if (q.loads !== 1) bad.push(`reopening loaded the page ${q.loads} times`);
    if (await q.ev(MSG)) bad.push('the message came back on the new version'); if (!(await q.ev(`tasks.some(t=>t.text===${JSON.stringify(TEXT)})`))) bad.push('the to-do is gone');
    bad.push(...q.errors);
  }
  return [...bad, ...p.errors];
};
const untouched = async page => {
  const c = await user(page); const p = await open(c), got = await p.until(`${VER}===${JSON.stringify(V.B)}`, 9000); await sleep(700);
  return [...(got ? [] : ['the new version never came by itself']), ...(p.loads === 2 ? [] : [`${p.loads} loads`]), ...((await p.ev(MSG)) ? ['the message stayed'] : []), ...p.errors];
};
const refreshButton = async page => {
  const c = await user(page); site.hold = true; const p = await open(c); await p.tap('#nav [data-nav="houses"]'); release(); const how = await landed(p); if (how) return [how]; await p.tap('#egs-upd-btn');
  return [...((await p.until(`${VER}===${JSON.stringify(V.B)}`, 6000)) ? [] : ['Refresh did not bring the new version: ' + await p.ev(`document.getElementById('egs-upd-btn').textContent`)]), ...p.errors];
};
const VAULT_UP = `(async()=>{ const salt=b64FromBytes(crypto.getRandomValues(new Uint8Array(16))); _vaultKey=await vaultDeriveKey('correct horse battery', salt); const verifier=await vaultSealText(VAULT_VERIFIER_TEXT);
  settings.vault={ salt, verifier, migration:null }; persist.settings(); await vaultEnsureEnvelopeKeys(); return vaultUnlocked(); })()`;
const vaultAsked = async page => {
  const bad = [], c = await user(page); site.hold = true; const p = await open(c); await p.tap('#nav [data-nav="houses"]'); if (!(await p.ev(VAULT_UP))) return ['the vault did not open'];
  release(); const how = await landed(p); if (how) return [how]; await p.tap('#egs-upd-btn'); await sleep(900);
  if (p.loads !== 1) return ['it refreshed with the vault open']; const says = await p.ev(`document.getElementById('egs-upd-btn').textContent`); if (says !== 'Will apply once the vault locks') bad.push('it says ' + says);
  await p.ev(`vaultRelock(true); true`).catch(() => {}); if (!(await p.until(`${VER}===${JSON.stringify(V.B)}`, 6000))) bad.push('locked, and it still did not apply');
  return [...bad, ...p.errors];
};
const vaultNotAsked = async page => {
  const c = await user(page); site.hold = true; const p = await open(c); await p.tap('#nav [data-nav="houses"]'); if (!(await p.ev(VAULT_UP))) return ['the vault did not open'];
  release(); const how = await landed(p); if (how) return [how]; await p.ev(`vaultRelock(true); true`); for (let i = 0; i < 25 && await p.ev(WAITS).catch(() => false); i++) await sleep(90);
  return [...(!(await reloads(p, 300)) ? [] : ['locking the vault refreshed the app by itself']), ...((await p.ev(WAITS)) ? [] : ['locking the vault let the new version take charge']), ...p.errors];
};
const twoWindows = async page => {
  const bad = [], c = await user(page, {}, { out: false }), p = await open(c); await p.tap('#fab'); await p.tap('#t-text'); await p.type(HALF);
  site.v = 'B'; const q = await open(c); if (!(await q.until(`${VER}===${JSON.stringify(V.B)}`, 9000))) bad.push('the other window, untouched, never got the new version');
  await p.front(); await sleep(300);
  if (await reloads(p)) return ['the other window\'s switch reloaded this one with text half typed'];
  await p.type(REST); if (await box(p, '#t-text') !== TEXT) bad.push('the text changed: ' + await box(p, '#t-text')); await p.tap('#t-save');
  if (!(await p.until(MSG, 3000))) return [...bad, 'this window never said a new version is ready']; await sleep(150); await p.tap('#egs-upd-btn');
  if (!(await p.until(`${VER}===${JSON.stringify(V.B)}`, 6000))) bad.push('Refresh does nothing once the other window has switched');
  return [...bad, ...p.errors, ...q.errors];
};
const lateWindow = async page => {                                        // one window is holding a new version when another opens
  const bad = [], c = await user(page); site.hold = true; const p = await open(c); await p.tap('#fab'); await p.tap('#t-text'); await p.type(HALF); release();
  const how = await landed(p); if (how) return [how]; const q = await open(c); if (!(await q.until(`${VER}===${JSON.stringify(V.B)}`, 6000))) bad.push('the window just opened stayed on the old version');
  await p.front(); await sleep(300); if (await reloads(p)) bad.push('opening it reloaded the window in use'); else if (await box(p, '#t-text') !== HALF) bad.push('the text changed: ' + await box(p, '#t-text'));
  return [...bad, ...p.errors, ...q.errors];
};
const comingBack = async page => {
  const c = await user(page, {}, { out: false }), p = await open(c); await p.tap('#fab'); await p.tap('#t-text'); await p.type(HALF);
  const other = await open(c, '/icons/icon-192.png', { url: ORIGIN + '/icons/icon-192.png' }).catch(() => null);
  const hid = await p.until(`document.visibilityState==='hidden'`, 3000); site.v = 'B'; if (other) await other.close(); await p.front();
  if (!hid) return ['the app was never out of sight, so this proves nothing']; const how = await landed(p);
  if (p.loads !== 1) return ['coming back to the app reloaded it with text half typed']; if (how) return [how]; await p.type(REST);
  return [...(await box(p, '#t-text') === TEXT ? [] : ['the text changed: ' + await box(p, '#t-text')]), ...p.errors];
};
const TOUCHES = {
  'a tap': p => p.tap('#app h1'),
  'a key': async p => { for (const type of ['rawKeyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); },
  'typing by voice': async p => { await p.ev(`go('search'); true`); await p.until(`!!document.querySelector('#app input')`, 3000); await p.ev(`document.querySelector('#app input').focus(); true`); await p.send('Input.insertText', { text: 'hinges' }); },
  'a screen reader\'s tap': p => p.ev(`document.querySelector('#nav [data-nav="notes"]').click(); true`),
};
const touch = kind => async page => {
  const c = await user(page); site.hold = true; const p = await open(c); await TOUCHES[kind](p); release(); const how = await landed(p);
  return [...(how ? [how] : []), ...p.errors];
};
// Everything that opens over the page: the message is under it, covers none of
// its buttons, and is back once it has closed.
const OVER = {
  'New to-do': [`openTaskSheet()`, `closeSheet()`], 'New project': [`openHouseSheet()`, `closeSheet()`], 'Edit project': [`openHouseSheet(houseById('hA'))`, `closeSheet()`],
  'help': [`nbHelpSheet('theme')`, `document.querySelector('.help-scrim [data-help-close]').click()`], 'the walkthrough': [`nbTourStart('settings')`, `EGSTour.stop()`],
  ...Object.fromEntries(['viewer', 'annotate', 'vault', 'camera', 'lock'].map(id => ['#' + id, [`document.getElementById('${id}').classList.remove('hidden')`, `document.getElementById('${id}').classList.add('hidden')`]])),
};
const underAll = async page => {
  const bad = []; for (const [w, h] of [[390, 844], [360, 740]]) {
    const c = await user(page); site.hold = true; const p = await open(c, '/', { w, h }); await p.tap('#app h1'); release(); const how = await landed(p); if (how) return [how];
    if (!(await p.ev(ONTOP))) bad.push(`${w} px: the message can't be seen on To Do`);
    for (const [what, [show, shut]] of Object.entries(OVER)) {
      await p.ev(`(async()=>{ await ${show}; return true; })()`); await sleep(450); if (await p.ev(ONTOP)) bad.push(`${w} px: on top of ${what}`);
      await p.ev(`(()=>{ ${shut}; return true; })()`); await sleep(200); if (!(await p.ev(ONTOP))) bad.push(`${w} px: not back after ${what}`);
    }
    if (p.loads !== 1) bad.push(`${w} px: it refreshed`); bad.push(...p.errors); await p.close();
  }
  return bad;
};
const SEEN = `['install-banner','backup-banner','egs-update'].filter(id=>{ const e=document.getElementById(id); return !!e&&e.getClientRects().length>0; }).join()`;
const oneAtATime = async page => {
  const bad = [], c = await user(page, { 'notebuilt.backupNudgeSnoozeUntil': null }); site.hold = true; const p = await open(c); await p.tap('#app h1');
  if (!(await p.until(`!!document.getElementById('backup-banner')`, 4000))) return ['the backup reminder never showed']; release(); const how = await landed(p); if (how) return [how];
  let s = await p.ev(SEEN); if (s !== 'backup-banner') bad.push('with the reminder up first: ' + s); await p.tap('#backup-x'); await sleep(150);
  s = await p.ev(SEEN); if (s !== 'egs-update') bad.push('the reminder closed: ' + (s || 'nothing')); const up = await p.ev(`document.documentElement.style.getPropertyValue('--lift')`); if (!/^\d+px$/.test(up)) bad.push('the add button did not step up');
  await p.ev(`localStorage.removeItem('notebuilt.backupNudgeSnoozeUntil'); localStorage.removeItem('notebuilt.installPromptDismissed'); installPromptShown=false; deferredInstallPrompt={prompt(){},userChoice:Promise.resolve()}; maybeShowInstallPrompt(); maybeShowDataSafetyNudge().then(()=>true)`); await sleep(200);
  s = await p.ev(SEEN); if (s !== 'egs-update') bad.push('with the new version up first: ' + s); return [...bad, ...p.errors];
};

// ======================================================================
const clean = async (name, fn) => { const bad = await scen(name, NEW, fn); ok(bad.length === 0, name, bad); };
console.log('\n[1] a phone that has never had Notebuilt');
await clean('typing a to-do while the offline copy is saved: one load, every letter kept, and it saves', firstTyping);
await clean('just looking at the welcome card: one load', firstLooking);
await clean('opened from a crew link: the list is still there to add', firstCrew);

console.log('\n[2] a new version goes out while someone is using the app');
for (const what of Object.keys(BOXES)) await clean(`typing ${what}: nothing is lost${what === 'a to-do' ? ', the message waits under the sheet, and closing and reopening brings the new version' : ''}`, updateTyping(what));
await clean('opened from a crew link and not touched: the list is still there to add', updateCrew);
await clean('coming back to the app with a to-do half typed: nothing is lost', comingBack);
await clean('two windows: the untouched one switches, the one in use is left alone, and its Refresh still works', twoWindows);
await clean('a window opened while the new version is waiting: it switches, and the one in use is left alone', lateWindow);
for (const kind of Object.keys(TOUCHES)) await clean(`${kind} is enough to hold it`, touch(kind));

console.log('\n[3] and the new version still arrives');
await clean('nobody has touched the app: it refreshes by itself, once, and the message goes', untouched);
await clean('touched: Refresh brings it', refreshButton);
await clean('vault open: Refresh waits, says so, and applies when the vault locks', vaultAsked);
await clean('vault open and Refresh not tapped: locking it refreshes nothing', vaultNotAsked);

console.log('\n[4] the message can stay up, so it covers nothing');
await clean(`under ${Object.keys(OVER).length} things that open over the page, and back after each, at 390 and 360 px`, underAll);
await clean('one message at a time, whichever came first', oneAtATime);

console.log(`\n[5] ${OLD_REF}, the build before: every loss must show`);
// Caught means it went wrong in the way it was broken, not just in some way.
const caught = async (page, why, fn, how) => { const bad = await scen('caught: ' + why, page, fn); ok(bad.length > 0 && how.test(bad[0]), `caught: ${why}`, bad); if (process.env.SHOW) console.log('        ' + bad[0]); };
await caught(OLD, 'the first visit reloads under someone typing', firstTyping, /^the page reloaded itself with /);
await caught(OLD, 'the first visit loads the welcome card twice', firstLooking, /was loaded 2 times$/);
await caught(OLD, 'a crew list is lost on a phone\'s first visit', firstCrew, /the list is gone/);
await caught(OLD, 'a crew list is lost when a new version lands', updateCrew, /the list is gone/);
await caught(OLD, 'a new version reloads under someone typing a to-do', updateTyping('a to-do'), /^the page reloaded itself with /);
await caught(OLD, 'coming back to the app reloads it', comingBack, /^coming back to the app reloaded it/);
await caught(OLD, 'another window\'s switch reloads this one', twoWindows, /switch reloaded this one/);

console.log('\n[6] mutants: every guarded mistake must be caught');
await caught(mutant('first', '      if(firstVisit && !asked){ firstVisit=false; return; }', '      '), 'a first visit that refreshes', firstLooking, /was loaded 2 times$/);
await caught(mutant('touch', "window.addEventListener(t, function(){ touched=true; }", "window.addEventListener(t, function(){}"), 'a touch that isn\'t noticed', updateTyping('a new project'), /^the page reloaded itself with /);
await caught(mutant('voice', "'keydown','input','click'", "'keydown','click'"), 'typing by voice not counted', touch('typing by voice'), /^it reloaded by itself$/);
await caught(mutant('reader', "'input','click'", "'input'"), 'a screen reader\'s tap not counted', touch('a screen reader\'s tap'), /^it reloaded by itself$/);
await caught(mutant('link', "touched=location.hash.indexOf('#crew=')===0;", 'touched=false;'), 'a crew link not counted', updateCrew, /the list is gone/);
await caught(mutant('window', 'if(refreshing || held()) return; ', 'if(refreshing) return; '), 'another window deciding for this one', twoWindows, /switch reloaded this one/);
await caught(mutant('stuck', " else if(asked) location.reload(); }", ' }'), 'Refresh stuck once another window has switched', twoWindows, /^Refresh does nothing/);
await caught(mutant('never', 'return swUpdateBlocked() || (touched && !asked);', 'return swUpdateBlocked() || !asked;'), 'a new version that never comes by itself', untouched, /^the new version never came by itself$/);
await caught(mutant('eager', '        egsUpdateBanner();\n        if(held()) pendingUpdate=true;', '        egsUpdateBanner();\n        if(swUpdateBlocked()) pendingUpdate=true;'), 'a new version taking charge under someone\'s hands', updateTyping('a new project'), /^the new version did not wait its turn$/);
await caught(mutant('relock', 'if(!pendingUpdate || held()) return;', 'if(!pendingUpdate || swUpdateBlocked()) return;'), 'locking the vault refreshing the app', vaultNotAsked, /^locking the vault /);
await caught(mutant('asked', '      asked=true; ', '      '), 'Refresh not counting as asking', refreshButton, /^Refresh did not bring the new version/);
await caught(mutant('ontop', '  #egs-update{z-index:40!important}\n', ''), 'the message back on top of everything', underAll, /: on top of /);
await caught(mutant('tour', ',.egs-tour-on #egs-update{', '{'), 'the message lifting the add button during the walkthrough', async page => {
  const c = await user(page); site.hold = true; const p = await open(c); await p.tap('#app h1'); release(); const how = await landed(p); if (how) return [how]; await p.ev(`document.documentElement.classList.add('egs-tour-on'); true`); await sleep(250); return (await p.ev(SEEN)) ? ['the message is still there: ' + await p.ev(SEEN)] : []; }, /^the message is still there/);
await caught(mutant('two', ':is(#install-banner,#backup-banner) ~ #egs-update,', ''), 'two messages on one spot', oneAtATime, /^with the reminder up first: backup-banner,egs-update$/);
await caught(mutant('second', "||document.getElementById('install-banner')||document.getElementById('egs-update')) return;", "||document.getElementById('install-banner')) return;"), 'the backup reminder landing on the message', oneAtATime, /^with the new version up first: backup-banner,egs-update$/);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) console.log('FAILED:\n  ' + failures.join('\n  '));
ws.close(); cleanup(); process.exit(fail ? 1 : 0);
