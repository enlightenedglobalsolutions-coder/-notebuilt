// test_back_help.mjs — real-browser gate for th_nb_back_help (NB_BACK_HELP):
// the phone's back closes an open help explanation, and only that.
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the
// harness of test_back_hash.mjs, with test_report_sent.mjs's 30 s limit on
// every DevTools call.
// Usage: node test_back_help.mjs <dir with the NEW index.html> [old git ref, default 26efef1]
//   CHROME=/path/to/chrome overrides the Mac default.
//
// The phone's back is a browser-initiated history traversal
// (Page.navigateToHistoryEntry), not page JS. Every i, Got it and outside tap
// is a real tap at the element's spot on screen.
//
// Serves, on ONE origin:
//   /index.html      the build under test
//   /old.html        the build before the fix, from git: must fail
//   /m-<name>.html   mutants: each must fail at least one scenario
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
const OLD_REF = process.argv[3] || '26efef1';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8791, DBG = 9361;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 400) : ''); }
}

// ---------- the build, the old build and the mutants ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
if (!html.includes('NB_BACK_HELP')) { console.error('ABORT: the build under test has no NB_BACK_HELP'); process.exit(2); }
let oldHtml;
try { oldHtml = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
catch (e) { console.error(`ABORT: cannot read ${OLD_REF}:index.html from git`); process.exit(2); }
if (oldHtml.includes('NB_BACK_HELP')) { console.error(`ABORT: ${OLD_REF} already has the fix; give the pre-fix ref`); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-backhelp-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
writeFileSync(join(serveDir, 'old.html'), oldHtml);
const MUTANTS = {};
const mutate = (name, from, to, why) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, to)); MUTANTS[name] = why;
};
mutate('nochain', "  document.querySelectorAll('.help-scrim').forEach(()=>c.push('help'));   /* NB_BACK_HELP */\n", '',
  'help left out of the chain');
mutate('nohistory', "if(el.parentNode){ el.parentNode.removeChild(el); navReconcile(); }", "if(el.parentNode){ el.parentNode.removeChild(el); }",
  'help closing (Got it, outside) without updating the history');

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-backhelp-'));
const root = typeof process.getuid === 'function' && process.getuid() === 0;
const chrome = spawn(CHROME, ['--headless=new', ...(root ? ['--no-sandbox'] : []), `--remote-debugging-port=${DBG}`, `--remote-debugging-address=${HOST}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', 'about:blank'], { stdio: 'ignore' });
function cleanup() {
  try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {}
  for (const d of [profile, serveDir]) { try { rmSync(d, { recursive: true, force: true }); } catch (e) {} }
}
process.on('exit', cleanup);
let wsUrl;
for (let i = 0; i < 100 && !wsUrl; i++) {
  try { wsUrl = (await (await fetch(`http://${HOST}:${DBG}/json/version`)).json()).webSocketDebuggerUrl; } catch (e) { await sleep(100); }
}
for (let i = 0; i < 50; i++) { try { await fetch(NEW); break; } catch (e) { await sleep(100); } }

// ---------- CDP ----------
const ws = new WebSocket(wsUrl);
await new Promise(r => ws.addEventListener('open', r));
let mid = 0; const pend = new Map(); const handlers = new Set();
ws.addEventListener('message', e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else handlers.forEach(h => h(m));
});
// Every DevTools call has 30 s to answer (as test_report_sent.mjs). A call that
// runs out is NOT a failed check and never a caught mutant: it stops the whole
// run with exit 3, naming the call and the scenario.
const CDP_LIMIT_MS = 30000;
class CdpTimeout extends Error {}
let CURRENT = 'start-up';
const send = (method, params = {}, sessionId) => {
  const id = ++mid; ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((res, rej) => {
    const t = setTimeout(() => { pend.delete(id); rej(new CdpTimeout(`DevTools call ${method} did not answer in ${CDP_LIMIT_MS / 1000} s, during ${CURRENT}`)); }, CDP_LIMIT_MS);
    pend.set(id, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
  });
};
const keepHang = e => { if (e instanceof CdpTimeout) throw e; };

const OPEN = new Set();
async function openPage(url, { w = 390, h = 844, ready = 'typeof navState==="function"' } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const p = { targetId, sessionId, dialogs: [], errors: [] };
  OPEN.add(p);
  p.send = (m, pa) => send(m, pa, sessionId);
  const hd = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') { p.dialogs.push(m.params.message); p.send('Page.handleJavaScriptDialog', { accept: false }).catch(keepHang); }
    if (m.method === 'Runtime.exceptionThrown') p.errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
  };
  handlers.add(hd); p.detach = () => handlers.delete(hd);
  await p.send('Page.enable'); await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  p.ev = async expr => {
    const r = await p.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await p.send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && ${ready}`)) break; } catch (e) { keepHang(e); } await sleep(100); }
  await sleep(150);
  p.tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(60); };
  p.center = sel => p.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); if(!b.width||!b.height) return null; return {x:b.left+b.width/2, y:b.top+b.height/2};})()`);
  p.tapSel = async sel => {
    const moved = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; const b=e.getBoundingClientRect();
      if(b.top>=0 && b.bottom<=innerHeight) return false; e.scrollIntoView({block:'center'}); return true; })()`);
    if (moved) await sleep(150);
    const c = await p.center(sel); if (!c) throw new Error('nothing to tap at ' + sel);
    // The tap must land on the thing itself, not on a layer over it.
    const hit = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}), h=document.elementFromPoint(${c.x},${c.y}); return !!h && (h===e || e.contains(h)); })()`);
    if (!hit) throw new Error('something covers ' + sel);
    await p.tap(c.x, c.y); return c;
  };
  p.type = async text => { await p.send('Input.insertText', { text }); await sleep(60); };
  return p;
}
async function closePage(p) { OPEN.delete(p); p.detach(); try { await send('Target.closeTarget', { targetId: p.targetId }); } catch (e) { keepHang(e); } await sleep(150); }
const waitFor = async (p, expr, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { try { if (await p.ev(expr)) return true; } catch (e) { keepHang(e); } await sleep(100); } return false; };

// Wait until the app's own traversal queue is empty.
async function settle(p, extra = 150) {
  await sleep(80);
  for (let i = 0; i < 60; i++) { let r; try { r = await p.ev(`typeof _navExpect==='undefined' || (_navExpect===0 && _navQ.length===0)`); } catch (e) { keepHang(e); r = true; } if (r) break; await sleep(50); }
  await sleep(extra);
}
// The phone's back: a browser-initiated traversal to the previous entry.
async function systemBack(p) {
  const h = await p.send('Page.getNavigationHistory');
  if (h.currentIndex === 0) return false;
  await p.send('Page.navigateToHistoryEntry', { entryId: h.entries[h.currentIndex - 1].id });
  await sleep(150); await settle(p); return true;
}
async function appEntries(p) { const h = await p.send('Page.getNavigationHistory'); return h.entries.slice(0, h.currentIndex + 1).filter(e => e.url.startsWith(ORIGIN)).length; }
const where = p => p.ev(`({v:view.name,p:view.param,o:(history.state||{}).o||null,g:!!(history.state||{}).g})`);
const helps = p => p.ev(`document.querySelectorAll('.help-scrim').length`);
const sheetOpen = p => p.ev(`!!document.getElementById('modal-root').innerHTML`);
// History must describe what is on screen (as test_back_hash.mjs), with the
// on-screen layers counted from the DOM — not from the app's own chain, which
// is the thing under test.
const consistent = p => p.ev(`(()=>{const s=history.state; if(!s||!s.nb) return 'no nb state';
  const C=[]; if(!$viewer.classList.contains('hidden')) C.push('viewer'); if(!$annotate.classList.contains('hidden')) C.push('annotate');
  if($mr.innerHTML) C.push('sheet'); document.querySelectorAll('.help-scrim').forEach(()=>C.push('help'));
  if(!$vault.classList.contains('hidden')) C.push('vault'); if(cam.open) C.push('camera');
  if(s.g) return C.length?'guard with layers':'ok';
  if(s.v!==view.name||s.p!==view.param) return 'v/p mismatch '+s.v+'/'+s.p+' vs '+view.name+'/'+view.param;
  if(s.d-_navBase!==C.length) return 'depth '+(s.d-_navBase)+' vs layers '+C.join(',');
  if(C.length && s.o!==C[C.length-1]) return 'top layer '+s.o+' vs '+C[C.length-1];
  return 'ok'; })()`);
// Tap the dimmed area of the help layer, above its card.
async function tapOutsideHelp(p) {
  const pt = await p.ev(`(()=>{ const l=[...document.querySelectorAll('.help-scrim')].pop(); if(!l) return null;
    const c=l.querySelector('.sheet').getBoundingClientRect(); const y=Math.max(8, c.top/2);
    return document.elementFromPoint(innerWidth/2, y)===l ? {x:innerWidth/2, y} : null; })()`);
  if (!pt) throw new Error('no open space above the help card');
  await p.tap(pt.x, pt.y);
}

// ---------- the data ----------
const T0 = 1790000000000;
const house = (id, name) => ({ id, name, category: 'construction', address: '1 Test St', status: 'active', jobType: '', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2 });
const SEED = {
  'notebuilt.houses': [house('hA', 'Alpha'), house('hB', 'Bravo')],
  'notebuilt.tasks': [],
  'notebuilt.notes': [],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2, camIntroSeen: true },
  'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 7 * 86400000),
  'notebuilt.guideNoticeSeen': '1'
};
const wipe = p => p.ev(`(async()=>{ localStorage.clear();
  for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
  return true; })()`);
const stopTour = p => p.ev(`(()=>{ try{ if(window.EGSTour) EGSTour.stop(); }catch(e){} return true; })()`);

// A clean phone, Beginner mode (the i marks show). With crew: a list from Mike
// arrives by its real #crew= link and is added with a real tap.
async function setup(url, { crew = false } = {}) {
  let p = await openPage(NEW, { ready: 'true' });
  await wipe(p);
  await p.ev(`(()=>{ const s=${JSON.stringify(SEED)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v)); return true; })()`);
  await closePage(p);
  p = await openPage(url);
  await stopTour(p);
  if (crew) {
    const hash = await p.ev(`(async()=>{ const T=Math.floor(Date.now()/1000)-3600;
      const d=new Date(), day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      const JOE=EGSCrew.newId();
      const L={ f:'egs-crew', v:EGSCrew.VERSION, k:'list', listId:EGSCrew.newId(), issuedAt:T, boss:{id:EGSCrew.newId(),name:'Mike'},
        job:{id:EGSCrew.newId(),name:'Oak St reno'}, day, mode:'private', workers:[{id:JOE,name:'Joe'}],
        tasks:[1,2,3].map(i=>({id:i.toString(36), worker:JOE, text:'Task '+i+': hang door, unit 20'+i, order:i, editedAt:T, gone:null})) };
      const sp=await EGSCrew.split(EGSCrew.sliceFor(L,JOE,{},T+60)); if(!sp.ok || sp.parts.length!==1) return null;
      return '#'+sp.parts[0].link.split('#')[1]; })()`);
    await closePage(p);
    if (!hash) throw new Error('setup: could not build the list link');
    p = await openPage(url + hash);
    if (!(await waitFor(p, `!!document.querySelector('#modal-root [data-crew-add]')`))) throw new Error('setup: the crew list did not arrive');
    await stopTour(p);
    await p.tapSel('#modal-root [data-crew-add]');
    await waitFor(p, `view.name==='crewlist'`);
    p.key = await p.ev(`view.param`);
    await p.ev(`(()=>{ if($mr.innerHTML) closeSheet(); return true; })()`);
    await settle(p);
  }
  if (!(await p.ev(`document.documentElement.getAttribute('data-guide')==='on'`))) throw new Error('setup: Beginner mode is off, so no i marks show');
  await sleep(2300);   // any toast from setup clears
  await p.ev(`document.getElementById('toast').textContent=''; true`);
  return p;
}
// The real way to a project: Projects tab, then the project's row.
async function toProject(p, id) {
  await p.tapSel(`#nav [data-nav="houses"]`); await settle(p);
  await p.tapSel(`#app [data-house="${id}"]`); await settle(p);
}

// ---------- scenarios ----------
// Each returns [[cond, label, detail], ...]. A throw is a failed check.
const SCEN = [];
const scen = (name, run) => SCEN.push({ name, run });

scen('over a plain screen: one back closes only the help, the second goes back a screen', async url => {
  const c = [], p = await setup(url);
  await toProject(p, 'hA');
  c.push([(await where(p)).v === 'house', 'on project Alpha', await where(p)]);
  const n0 = await appEntries(p), y0 = await p.ev(`(window.scrollTo(0,0), scrollY)`);
  await p.tapSel('#app [data-help="photos"]'); await settle(p);
  c.push([await helps(p) === 1, 'the i opened the help', await helps(p)]);
  c.push([await consistent(p) === 'ok' && (await where(p)).o === 'help', 'help owns a history entry', [await consistent(p), await where(p)]]);
  const html0 = await p.ev(`$app.innerHTML`);
  await systemBack(p);
  const w = await where(p);
  c.push([await helps(p) === 0, 'back closed the help', await helps(p)]);
  c.push([w.v === 'house' && w.p === 'hA', 'back did not leave the project', w]);
  c.push([await p.ev(`$app.innerHTML`) === html0 && !(await sheetOpen(p)), 'the screen under the help is untouched']);
  c.push([await appEntries(p) === n0 && await consistent(p) === 'ok', 'history back where it was before the help', [await appEntries(p), n0, await consistent(p)]]);
  await systemBack(p);
  c.push([(await where(p)).v === 'houses' && await consistent(p) === 'ok', 'second back goes to Projects, as before', await where(p)]);
  await closePage(p); return c;
});

scen('over a tab: one back closes the help, the second arms the exit', async url => {
  const c = [], p = await setup(url);
  await p.tapSel(`#nav [data-nav="todo"]`); await settle(p);
  await p.tapSel('#app [data-help="todos"]'); await settle(p);
  c.push([await helps(p) === 1, 'the i opened the help on To Do']);
  await systemBack(p);
  const w = await where(p);
  c.push([await helps(p) === 0 && w.v === 'todo' && !w.g, 'back closed only the help, still on To Do (not the exit guard)', w]);
  c.push([!(await p.ev(`/back again to exit/.test(document.getElementById('toast').textContent)`)), 'no exit toast from closing help']);
  await systemBack(p);
  c.push([(await where(p)).g && await p.ev(`/back again to exit/.test(document.getElementById('toast').textContent)`), 'second back: "Press back again to exit", as before', await where(p)]);
  await closePage(p); return c;
});

scen('over a sheet: one back closes only the help, the sheet and what was typed stay', async url => {
  const c = [], p = await setup(url);
  await p.tapSel(`#nav [data-nav="houses"]`); await settle(p);
  await p.ev(`openManageCategories(); true`); await settle(p);
  await p.tapSel('#cat-new-label'); await p.type('Roofing jobs');
  await p.ev(`window.__in=document.getElementById('cat-new-label'); true`);
  const n0 = await appEntries(p);
  c.push([(await where(p)).o === 'sheet', 'the Categories sheet owns an entry', await where(p)]);
  await p.tapSel('#modal-root .help-corner'); await settle(p);
  c.push([await helps(p) === 1 && (await where(p)).o === 'help', 'the i opened the help over the sheet', await where(p)]);
  await systemBack(p);
  c.push([await helps(p) === 0, 'back closed the help', await helps(p)]);
  c.push([await sheetOpen(p) && await p.ev(`document.getElementById('cat-new-label')===window.__in && window.__in.isConnected && window.__in.value==='Roofing jobs'`), 'the sheet is still open, same field, typed text intact', await p.ev(`(document.getElementById('cat-new-label')||{}).value`)]);
  c.push([(await where(p)).v === 'houses' && await appEntries(p) === n0 && await consistent(p) === 'ok' && (await where(p)).o === 'sheet', 'history back to the sheet\'s entry', [await where(p), await appEntries(p), n0, await consistent(p)]]);
  await systemBack(p);
  c.push([!(await sheetOpen(p)) && (await where(p)).v === 'houses' && await consistent(p) === 'ok', 'second back closes the sheet and stays on Projects, as before', await where(p)]);
  await closePage(p); return c;
});

scen('over the crew Task sheet: the typed note is still there', async url => {
  const c = [], p = await setup(url, { crew: true });
  c.push([(await where(p)).v === 'crewlist', 'on the crew list', await where(p)]);
  await p.tapSel('#app [data-crew-task="2"]'); await settle(p);
  c.push([await p.ev(`!!document.getElementById('crew-note')`), 'the Task sheet opened']);
  await p.tapSel('#modal-root [data-crew-st="waiting"]');
  await p.tapSel('#crew-note'); await p.type('Waiting on the hinge delivery, east door');
  await p.ev(`window.__note=document.getElementById('crew-note'); true`);
  const st0 = await p.ev(`JSON.stringify(crewByKey(${JSON.stringify(p.key)}).state)`);
  const n0 = await appEntries(p);
  await p.tapSel('#modal-root .help-corner'); await settle(p);
  c.push([await helps(p) === 1 && (await where(p)).o === 'help', 'the i opened the help over the Task sheet', await where(p)]);
  await systemBack(p);
  c.push([await helps(p) === 0, 'back closed the help', await helps(p)]);
  c.push([await p.ev(`document.getElementById('crew-note')===window.__note && window.__note.isConnected && window.__note.value==='Waiting on the hinge delivery, east door'`), 'the Task sheet is still open and the note is still there', await p.ev(`(document.getElementById('crew-note')||{}).value`)]);
  c.push([await p.ev(`document.querySelector('#modal-root [data-crew-st="waiting"]').getAttribute('aria-checked')==='true'`), 'the status picked stays picked']);
  c.push([(await where(p)).v === 'crewlist' && await appEntries(p) === n0 && await consistent(p) === 'ok', 'history back to the sheet\'s entry', [await where(p), await appEntries(p), n0, await consistent(p)]]);
  c.push([await p.ev(`JSON.stringify(crewByKey(${JSON.stringify(p.key)}).state)`) === st0, 'nothing saved behind the worker\'s back']);
  await p.tapSel('#modal-root [data-crew-save]'); await settle(p, 300);
  c.push([await p.ev(`(crewByKey(${JSON.stringify(p.key)}).state['2']||{}).note`) === 'Waiting on the hinge delivery, east door', 'Save then keeps the note', await p.ev(`crewByKey(${JSON.stringify(p.key)}).state`)]);
  c.push([!(await sheetOpen(p)) && (await where(p)).v === 'crewlist' && await consistent(p) === 'ok', 'Save closed the sheet, history consistent', await consistent(p)]);
  // A second back with a sheet does what it did before: closes the sheet.
  await p.tapSel('#app [data-crew-task="3"]'); await settle(p);
  await p.tapSel('#modal-root .help-corner'); await settle(p);
  await systemBack(p); await systemBack(p);
  c.push([await helps(p) === 0 && !(await sheetOpen(p)) && (await where(p)).v === 'crewlist' && await consistent(p) === 'ok', 'help, back, back: help then sheet closed, still on the list', [await where(p), await consistent(p)]]);
  await closePage(p); return c;
});

scen('Got it and a tap outside leave no extra press of back behind', async url => {
  const c = [], p = await setup(url);
  await toProject(p, 'hA');
  const n0 = await appEntries(p);
  await p.tapSel('#app [data-help="photos"]'); await settle(p);
  await p.tapSel('.help-scrim [data-help-close]'); await settle(p);
  c.push([await helps(p) === 0, 'Got it closed the help']);
  c.push([await appEntries(p) === n0 && await consistent(p) === 'ok', 'Got it: no entry left behind', [await appEntries(p), n0, await consistent(p)]]);
  await p.tapSel('#app [data-help="photos"]'); await settle(p);
  await tapOutsideHelp(p); await settle(p);
  c.push([await helps(p) === 0, 'a tap outside closed the help']);
  c.push([await appEntries(p) === n0 && await consistent(p) === 'ok', 'tap outside: no entry left behind', [await appEntries(p), n0, await consistent(p)]]);
  await systemBack(p);
  c.push([(await where(p)).v === 'houses', 'then ONE back leaves the project', await where(p)]);
  // Over a sheet: Got it leaves the sheet and its entry, and one back closes the sheet.
  await p.tapSel(`#app [data-house="hA"]`); await settle(p);
  await p.ev(`openShareSheet('hA'); true`); await settle(p);
  await p.tapSel('#sh-addr');
  const n1 = await appEntries(p);
  await p.tapSel('#modal-root .help-corner'); await settle(p);
  await p.tapSel('.help-scrim [data-help-close]'); await settle(p);
  c.push([await sheetOpen(p) && await p.ev(`document.getElementById('sh-addr').checked`), 'Got it over a sheet: the sheet and its tick stay']);
  c.push([await appEntries(p) === n1 && await consistent(p) === 'ok', 'Got it over a sheet: no entry left behind', [await appEntries(p), n1, await consistent(p)]]);
  await p.tapSel('#modal-root .help-corner'); await settle(p);
  await tapOutsideHelp(p); await settle(p);
  c.push([await sheetOpen(p) && await helps(p) === 0 && await appEntries(p) === n1 && await consistent(p) === 'ok', 'tap outside over a sheet: sheet stays, no entry left behind', [await appEntries(p), n1, await consistent(p)]]);
  await systemBack(p);
  c.push([!(await sheetOpen(p)) && (await where(p)).v === 'house' && await consistent(p) === 'ok', 'then ONE back closes the sheet, still on the project', await where(p)]);
  c.push([p.errors.length === 0, 'no page errors', p.errors]);
  await closePage(p); return c;
});

// ---------- run ----------
async function runScen(s, url) {
  CURRENT = `"${s.name}" on ${url.split('/').pop()}`;
  try {
    try { return await s.run(url); }
    catch (e) { keepHang(e); return [[false, 'the scenario ran to the end', String(e)]]; }
    finally { for (const p of [...OPEN]) await closePage(p); }
  } catch (e) {
    if (!(e instanceof CdpTimeout)) throw e;
    console.error(`\nABORT (no verdict): ${e.message}`);
    console.log(`\n${pass} passed, ${fail} failed before the stop — the run did not finish`);
    process.exit(3);
  }
}
const ONLY = process.env.ONLY;
for (const s of SCEN) {
  if (ONLY && !s.name.includes(ONLY)) continue;
  console.log(`\n[build] ${s.name}`);
  const checks = await runScen(s, NEW);
  for (const [cond, label, detail] of checks) ok(cond, label, detail);
}
if (ONLY) { console.log(`\n${pass} passed, ${fail} failed (ONLY=${ONLY}, no old build or mutants)`); process.exit(fail ? 1 : 0); }

const mustFail = async (tag, file) => {
  const failed = [];
  for (const s of SCEN) {
    console.log(`  … ${tag}: ${s.name}`);
    const checks = await runScen(s, `${ORIGIN}/${file}`);
    if (checks.some(x => !x[0])) failed.push(s.name);
  }
  return failed;
};
console.log(`\n[old] the build before the fix (${OLD_REF}) fails the gate`);
{
  const failed = await mustFail('old', 'old.html');
  ok(failed.some(n => n.startsWith('over a plain screen')) && failed.some(n => n.startsWith('over the crew Task sheet')),
    `old build fails: ${failed.length} of ${SCEN.length} scenarios, the plain screen and the crew Task sheet among them`, failed);
}
for (const [name, why] of Object.entries(MUTANTS)) {
  console.log(`\n[mutant] ${name}: ${why}`);
  const failed = await mustFail(name, `m-${name}.html`);
  ok(failed.length > 0, `mutant ${name} fails the gate`, failed);
  if (failed.length) console.log('    caught by:', failed.join(' | '));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1); }
process.exit(0);
