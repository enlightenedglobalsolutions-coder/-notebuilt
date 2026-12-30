// test_clear_done_protected.mjs — real-browser gate for th_nb_clear_done_protected
// (Clear done on To Do removes only the finished to-dos To Do shows).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the same
// harness as test_onboarding.mjs.
// Usage: node test_clear_done_protected.mjs <dir with the NEW index.html> [old git ref, default 0336a41]
//   CHROME=/path/to/chrome overrides the Mac default.
//
// The data: an open project with one finished and one open to-do, an unfiled
// finished to-do, and a PROTECTED project (a real vault, a real encrypt-in-place)
// with two finished to-dos and one open one. To Do shows 2 done; the protected
// two are not on it. Taps are real input events; the confirm is read as the
// browser shows it.
//
// Serves, on ONE origin:
//   /index.html      the build under test
//   /old.html        the build the bug was found on, read out of git: the gate
//                    must fail it the way the Dec 25 report says
//   /m-<name>.html   mutants: each puts one part of the old filter back. The
//                    gate must catch every one, or it is not a gate.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
const OLD_REF = process.argv[3] || '0336a41';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8778, DBG = 9348;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}

// ---------- the build, the old build and the mutants ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
if (!html.includes('NB_CLEAR_DONE_SCOPE')) { console.error('ABORT: the build under test has no NB_CLEAR_DONE_SCOPE'); process.exit(2); }
let oldHtml;
try { oldHtml = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
catch (e) { console.error(`ABORT: cannot read ${OLD_REF}:index.html from git`); process.exit(2); }
if (oldHtml.includes('NB_CLEAR_DONE_SCOPE')) { console.error(`ABORT: ${OLD_REF} already has the fix; give the pre-fix ref`); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-cleardone-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
writeFileSync(join(serveDir, 'old.html'), oldHtml);
const MUTANTS = {};
const mutate = (name, from, to, why) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, to)); MUTANTS[name] = why;
};
const SCOPED = "var shownDone=t=>t.status==='done' && !isProtected(t.houseId);";
mutate('oldfilter', SCOPED, "var shownDone=t=>t.status==='done';", 'the old filter: every done to-do in the app');
mutate('oldcount', 'var doneTasks=tasks.filter(shownDone);', "var doneTasks=tasks.filter(t=>t.status==='done');", 'the confirm counts every done to-do');
mutate('oldremove', 'tasks=tasks.filter(t=>!shownDone(t));', "tasks=tasks.filter(t=>t.status!=='done');", 'the clear removes every done to-do');

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-cleardone-'));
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
// A call Chrome never answers stops the run: exit 3, naming the call. It is never
// a failed check or a caught mutant. The timer ends the run itself, because a
// catch further down would swallow an error and carry on.
const CDP_LIMIT_MS = 30000;
const send = (method, params = {}, sessionId) => {
  const id = ++mid; ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((res, rej) => {
    const t = setTimeout(() => {
      const at = String(params.expression || params.url || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      console.error(`\nABORT (no verdict): DevTools call ${method} did not answer in ${CDP_LIMIT_MS / 1000} s${at ? ': ' + at : ''}`);
      console.log(`\n${pass} passed, ${fail} failed before the stop — the run did not finish`);
      process.exit(3);
    }, CDP_LIMIT_MS);
    pend.set(id, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
  });
};

async function openPage(url, { w = 390, h = 844, ready = 'typeof navState==="function"' } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const p = { targetId, sessionId, dialogs: [], errors: [], answer: true };
  p.send = (m, pa) => send(m, pa, sessionId);
  const hd = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') { p.dialogs.push(m.params.message); p.send('Page.handleJavaScriptDialog', { accept: p.answer }); }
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
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && ${ready}`)) break; } catch (e) {} await sleep(100); }
  await sleep(150);
  p.tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(60); };
  p.center = sel => p.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left+b.width/2, y:b.top+Math.min(b.height/2,20)};})()`);
  // A person scrolls a button into view before tapping it; so does this.
  p.tapSel = async sel => {
    const moved = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; const b=e.getBoundingClientRect();
      if(b.top>=0 && b.bottom<=innerHeight) return false; e.scrollIntoView({block:'center'}); return true; })()`);
    if (moved) await sleep(150);
    const c = await p.center(sel); if (!c) throw new Error('nothing to tap at ' + sel); await p.tap(c.x, c.y); return c; };
  return p;
}
async function closePage(p) { p.detach(); await send('Target.closeTarget', { targetId: p.targetId }); await sleep(150); }
const waitFor = async (p, expr, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { try { if (await p.ev(expr)) return true; } catch (e) {} await sleep(100); } return false; };

// ---------- the data ----------
const T0 = 1790000000000;
const house = (id, name) => ({ id, name, category: 'construction', address: '', status: 'active', jobType: '', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2 });
const task = (id, text, status, houseId) => ({ id, text, status, houseId, createdAt: T0, updatedAt: T0, doneAt: status === 'done' ? T0 : null, dueDate: null });
const SEED = {
  'notebuilt.houses': [house('hOpen', 'Alder Job'), house('hLock', 'Vault Job')],
  'notebuilt.tasks': [
    task('tOpenDone', 'Hang doors', 'done', 'hOpen'),
    task('tOpenTodo', 'Trim windows', 'todo', 'hOpen'),
    task('tLooseDone', 'Buy screws', 'done', null),
    task('tLockDone1', 'Gate code 4417', 'done', 'hLock'),
    task('tLockDone2', 'Alarm 9921', 'done', 'hLock'),
    task('tLockTodo', 'Safe combo', 'todo', 'hLock')],
  'notebuilt.notes': [],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2 },
  // The backup nudge snoozed, as "Not now" does, so it doesn't sit over the nav bar.
  'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 7 * 86400000),
  'notebuilt.guideNoticeSeen': '1'
};
const PROTECTED = ['tLockDone1', 'tLockDone2', 'tLockTodo'];
const SHOWN_DONE = ['tOpenDone', 'tLooseDone'];

const wipe = p => p.ev(`(async()=>{ localStorage.clear();
  for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
  return true; })()`);

// Seed, open the build at `url`, put Vault Job behind a real vault, then leave
// it locked or unlocked, on To Do.
async function setup(url, { locked }) {
  let p = await openPage(NEW, { ready: 'true' });
  await wipe(p);
  await p.ev(`(()=>{ const s=${JSON.stringify(SEED)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v)); return true; })()`);
  await closePage(p);
  p = await openPage(url);
  await p.ev(`(()=>{ try{ if(window.EGSTour) EGSTour.stop(); }catch(e){} return true; })()`);
  await p.ev(`(async()=>{ const salt=b64FromBytes(crypto.getRandomValues(new Uint8Array(16)));
    _vaultKey=await vaultDeriveKey('correct horse battery', salt); const verifier=await vaultSealText(VAULT_VERIFIER_TEXT);
    settings.vault={ salt, verifier, migration:null }; persist.settings(); await vaultEnsureEnvelopeKeys(); return true; })()`);
  p.answer = true;
  await p.ev(`vaultProtectOn('hLock').then(()=>true)`);
  await waitFor(p, `houseById('hLock').protected===true && !settings.vault.migration && !document.getElementById('vault-busy')`, 15000);
  p.sealed = await p.ev(`${JSON.stringify(PROTECTED)}.every(id=>isEnc((tasks.find(t=>t.id===id)||{}).text))`);
  if (locked) await p.ev(`vaultRelock(true); true`);
  await p.ev(`(()=>{ try{ if(window.EGSTour) EGSTour.stop(); }catch(e){} return true; })()`);
  await sleep(2200);   // the "Protected" toast clears
  p.navHit = await p.ev(`(()=>{ const t=document.querySelector('#nav [data-nav="todo"]'); if(!t) return 'no nav button'; const b=t.getBoundingClientRect();
    const e=document.elementFromPoint(b.left+b.width/2, b.top+b.height/2); return (e && (e===t||t.contains(e))) ? true : (e? e.outerHTML.slice(0,120) : 'nothing'); })()`);
  await p.tapSel('#nav [data-nav="todo"]');
  if (!(await waitFor(p, `!!document.querySelector('#app [data-clear-done]')`, 4000)))
    console.log("  (setup: no Clear done on screen —", p.navHit, JSON.stringify(await p.ev(`({view:JSON.stringify(navState&&navState()), tasks:tasks.map(t=>t.id+':'+t.status), dialogs:${JSON.stringify(p.dialogs)}, text:document.getElementById('app').innerText.slice(0,300), errors:${JSON.stringify(p.errors)}})`)), ')');
  await sleep(200);
  p.dialogs.length = 0;
  return p;
}
const shownDoneRows = p => p.ev(`document.querySelectorAll('#app .card.task.is-done').length`);
// What survived, read back from storage — what a reload would load.
const storedIds = p => p.ev(`JSON.parse(localStorage.getItem('notebuilt.tasks')||'[]').map(t=>t.id).sort()`);
const countIn = msg => { const m = /Clear (\d+) completed/.exec(msg || ''); return m ? +m[1] : null; };

// One run of Clear done; returns what the gate judges.
async function clearRun(url, { locked, answer = true }) {
  const p = await setup(url, { locked });
  const r = { sealed: p.sealed, rows: await shownDoneRows(p), locked: await p.ev(`!vaultUnlocked()`) };
  p.answer = answer;
  await p.tapSel('#app [data-clear-done]');
  await sleep(500);
  r.dialogs = p.dialogs.slice();
  r.count = countIn(r.dialogs[0]);
  r.stored = await storedIds(p);
  r.memory = await p.ev(`tasks.map(t=>t.id).sort()`);
  r.rowsAfter = await shownDoneRows(p);
  r.toast = await p.ev(`document.getElementById('toast').textContent`);
  r.stillSealed = await p.ev(`${JSON.stringify(PROTECTED)}.filter(id=>tasks.find(t=>t.id===id)).every(id=>isEnc(tasks.find(t=>t.id===id).text))`);
  r.errors = p.errors.slice();
  r.p = p;
  return r;
}
const keptAll = (ids, want) => want.every(id => ids.includes(id));
const goneAll = (ids, want) => want.every(id => !ids.includes(id));
// The verdict the brief asks for, in one place, so the mutants and the old build
// are judged by exactly what the build under test passes.
const verdict = r => r.count === r.rows && keptAll(r.stored, PROTECTED) && goneAll(r.stored, SHOWN_DONE);

// ---------- [1] locked ----------
console.log('\n[1] a LOCKED protected project keeps its finished to-dos');
let r = await clearRun(NEW, { locked: true });
ok(r.sealed && r.locked, 'set up: Vault Job protected (its to-dos sealed) and the vault locked', { sealed: r.sealed, locked: r.locked });
ok(r.rows === 2, 'To Do shows 2 done (the protected ones are not on it)', r.rows);
ok(r.dialogs.length === 1 && r.count === 2 && /Clear 2 completed to-dos\?/.test(r.dialogs[0]), 'the confirm says "Clear 2 completed to-dos?", the number on screen', r.dialogs);
ok(goneAll(r.stored, SHOWN_DONE), 'the two shown done to-dos are gone from storage', r.stored);
ok(keptAll(r.stored, PROTECTED), 'all three of Vault Job’s to-dos are still in storage, both finished ones included', r.stored);
ok(r.stored.includes('tOpenTodo'), 'an open to-do in an open project is untouched', r.stored);
ok(JSON.stringify(r.stored) === JSON.stringify(r.memory), 'memory and storage agree', { stored: r.stored, memory: r.memory });
ok(r.stillSealed, 'what Vault Job kept is still sealed');
ok(r.rowsAfter === 0 && !(await r.p.ev(`!!document.querySelector('#app [data-clear-done]')`)), 'the Done section is gone from To Do', r.rowsAfter);
ok(r.toast === 'Cleared 2 done', 'the toast says "Cleared 2 done"', r.toast);
ok(r.errors.length === 0, 'no page errors', r.errors);
await closePage(r.p);

// ---------- [2] unlocked ----------
console.log('\n[2] UNLOCKED: still only what To Do shows');
r = await clearRun(NEW, { locked: false });
ok(!r.locked && r.rows === 2, 'set up: vault unlocked, To Do still shows 2 done', { locked: r.locked, rows: r.rows });
ok(r.count === 2, 'the confirm says 2', r.dialogs);
ok(keptAll(r.stored, PROTECTED) && goneAll(r.stored, SHOWN_DONE), 'Vault Job keeps its three; the shown two are gone', r.stored);
// [3] inside the project, a finished to-do is still deletable one at a time.
console.log('\n[3] inside the protected project, one at a time still works');
await r.p.ev(`go('house','hLock'); true`); await sleep(400);
const inProject = await r.p.ev(`document.querySelectorAll('#app [data-edit-task="tLockDone1"], #app [data-edit-task="tLockDone2"]').length`);
ok(inProject === 2, 'Vault Job (unlocked) shows both finished to-dos', inProject);
r.p.dialogs.length = 0; r.p.answer = true;
await r.p.tapSel('#app [data-edit-task="tLockDone1"]');
await waitFor(r.p, `!!document.getElementById('t-del')`, 3000);
await r.p.tapSel('#t-del'); await sleep(400);
let ids = await storedIds(r.p);
ok(r.p.dialogs.length === 1 && /Delete this to-do\?/.test(r.p.dialogs[0]) && !ids.includes('tLockDone1') && ids.includes('tLockDone2') && ids.includes('tLockTodo'),
  'Edit to-do → Delete removes just that one', { dialogs: r.p.dialogs, ids });
await closePage(r.p);

// ---------- [4] cancel ----------
console.log('\n[4] Cancel on the confirm removes nothing');
r = await clearRun(NEW, { locked: true, answer: false });
ok(r.dialogs.length === 1 && r.stored.length === 6, 'all six to-dos are still there', r.stored);
await closePage(r.p);

// ---------- [5] the old build and the mutants ----------
console.log(`\n[5] the build the bug was found on (${OLD_REF}) fails the gate`);
r = await clearRun(`${ORIGIN}/old.html`, { locked: true });
ok(r.rows === 2 && r.count === 4 && !verdict(r), `old build: To Do shows 2, the confirm says 4, and Vault Job loses ${PROTECTED.filter(id => !r.stored.includes(id)).length} (so the gate catches the Dec 25 bug)`, { rows: r.rows, count: r.count, stored: r.stored });
await closePage(r.p);
for (const [name, why] of Object.entries(MUTANTS)) {
  r = await clearRun(`${ORIGIN}/m-${name}.html`, { locked: true });
  ok(!verdict(r), `mutant ${name} (${why}) fails the gate`, { rows: r.rows, count: r.count, stored: r.stored });
  await closePage(r.p);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED:\n  ' + failures.join('\n  ')); process.exit(1); }
process.exit(0);
