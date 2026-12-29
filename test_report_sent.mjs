// test_report_sent.mjs — real-browser gate for th_nb_report_sent
// (a crew report counts as sent only when the worker says it went).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the same
// harness as test_clear_done_protected.mjs.
// Usage: node test_report_sent.mjs <dir with the NEW index.html> [old git ref, default 993c35a]
//   CHROME=/path/to/chrome overrides the Mac default.
//
// Each scenario starts clean: a crew list from Mike arrives by its real #crew=
// link and is added with a real tap. Some put a project behind a real vault and
// leave it UNLOCKED, because leaving the app then runs vaultRelock(), which
// closes every sheet (reproduced Dec 29).
//
// "Leaving for the texting app" is real: a foreground tab is opened over the
// app, so Chrome itself makes the page hidden and fires visibilitychange; coming
// back activates the app's tab again. Nothing fakes visibilityState.
//
// The phone's share sheet and clipboard are stand-ins (headless Chrome has no
// share sheet). Every answer to the question is a real tap; the phone's back is
// history.back(), the app's only back path (NB_BACK_HASH).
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
const OLD_REF = process.argv[3] || '993c35a';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8783, DBG = 9353;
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
if (!html.includes('NB_REPORT_SENT')) { console.error('ABORT: the build under test has no NB_REPORT_SENT'); process.exit(2); }
let oldHtml;
try { oldHtml = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
catch (e) { console.error(`ABORT: cannot read ${OLD_REF}:index.html from git`); process.exit(2); }
if (oldHtml.includes('NB_REPORT_SENT')) { console.error(`ABORT: ${OLD_REF} already has the fix; give the pre-fix ref`); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-reportsent-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
writeFileSync(join(serveDir, 'old.html'), oldHtml);
const MUTANTS = {};
const mutate = (name, from, to, why) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, to)); MUTANTS[name] = why;
};
mutate('oldway', '  if(gone) return await crewAsk(', '  if(gone) return true;\n  if(0) return await crewAsk(',
  'the old behaviour: a share or a copy counts as sent');
mutate('notyetmarks', "$mr.querySelector('[data-crew-sent-cancel]').onclick=()=>answer(false);", "$mr.querySelector('[data-crew-sent-cancel]').onclick=()=>answer(true);",
  '"Not yet" marks it sent');
mutate('lostonreturn', "  if(document.visibilityState==='visible' && _crewAsk && !_crewAsk.node) crewAskDraw();", '',
  'the question is not drawn again on return');
mutate('hiddenisno', "  if(document.visibilityState==='hidden') return;\n  _crewAsk=null; a.resolve(false);", '  _crewAsk=null; a.resolve(false);',
  'a sheet closed by leaving the app counts as "Not yet", so the question is lost');

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-reportsent-'));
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
// Every DevTools call has 30 s to answer. Chrome has dropped a reply to a tab
// call (open / switch / close) twice on Dec 29, and with no limit the run hung
// silently for an hour. A call that runs out is NOT a failed check and never a
// caught mutant: it stops the whole run, naming the call and the scenario.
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
// The catches below that ignore a failed call must never ignore a hang.
const keepHang = e => { if (e instanceof CdpTimeout) throw e; };

// Every page a scenario opens. A scenario that throws (on the old build, "nothing to tap")
// must not leave its page open: a live page holds the databases, and the next
// scenario's wipe waits on it forever. runScen() closes whatever is left.
const OPEN = new Set();
async function openPage(url, { w = 390, h = 844, ready = 'typeof navState==="function"' } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const p = { targetId, sessionId, dialogs: [], errors: [], answer: true };
  OPEN.add(p);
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
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && ${ready}`)) break; } catch (e) { keepHang(e); } await sleep(100); }
  await sleep(150);
  p.tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(60); };
  p.center = sel => p.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left+b.width/2, y:b.top+Math.min(b.height/2,20)};})()`);
  p.tapSel = async sel => {
    const moved = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; const b=e.getBoundingClientRect();
      if(b.top>=0 && b.bottom<=innerHeight) return false; e.scrollIntoView({block:'center'}); return true; })()`);
    if (moved) await sleep(150);
    const c = await p.center(sel); if (!c) throw new Error('nothing to tap at ' + sel); await p.tap(c.x, c.y); return c; };
  return p;
}
async function closePage(p) { OPEN.delete(p); p.detach(); try { await send('Target.closeTarget', { targetId: p.targetId }); } catch (e) { keepHang(e); } await sleep(150); }
const waitFor = async (p, expr, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { try { if (await p.ev(expr)) return true; } catch (e) { keepHang(e); } await sleep(100); } return false; };

// ---------- the data ----------
const T0 = 1790000000000;
const house = (id, name) => ({ id, name, category: 'construction', address: '', status: 'active', jobType: '', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2 });
const SEED = {
  'notebuilt.houses': [house('hLock', 'Vault Job')],
  'notebuilt.tasks': [{ id: 'tLock', text: 'Gate code 4417', status: 'todo', houseId: 'hLock', createdAt: T0, updatedAt: T0, doneAt: null, dueDate: null }],
  'notebuilt.notes': [],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2 },
  'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 7 * 86400000),
  'notebuilt.guideNoticeSeen': '1'
};
const wipe = p => p.ev(`(async()=>{ localStorage.clear();
  for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
  return true; })()`);
const stopTour = p => p.ev(`(()=>{ try{ if(window.EGSTour) EGSTour.stop(); }catch(e){} return true; })()`);

// A clean phone with Mike's list on it, added through its real link.
// parts: ten 280-character notes, so the report goes in parts.
// vault: Vault Job behind a real vault, left UNLOCKED.
async function setup(url, { parts = false, vault = false } = {}) {
  let p = await openPage(NEW, { ready: 'true' });
  await wipe(p);
  await p.ev(`(()=>{ const s=${JSON.stringify(SEED)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v)); return true; })()`);
  await closePage(p);
  p = await openPage(url);
  const hash = await p.ev(`(async()=>{ const T=Math.floor(Date.now()/1000)-3600;
    const d=new Date(), day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const JOE=EGSCrew.newId();
    const L={ f:'egs-crew', v:EGSCrew.VERSION, k:'list', listId:EGSCrew.newId(), issuedAt:T, boss:{id:EGSCrew.newId(),name:'Mike'},
      job:{id:EGSCrew.newId(),name:'Oak St reno'}, day, mode:'private', workers:[{id:JOE,name:'Joe'}],
      tasks:Array.from({length:10},(_,i)=>({id:(i+1).toString(36), worker:JOE, text:'Task '+(i+1)+': hang door, unit 20'+i, order:i+1, editedAt:T, gone:null})) };
    const sp=await EGSCrew.split(EGSCrew.sliceFor(L,JOE,{},T+60)); if(!sp.ok || sp.parts.length!==1) return null;
    return '#'+sp.parts[0].link.split('#')[1]; })()`);
  await closePage(p);
  if (!hash) throw new Error('setup: could not build the list link');
  p = await openPage(url + hash);
  if (!(await waitFor(p, `!!document.querySelector('#modal-root [data-crew-add]')`)))
    throw new Error('setup: the list did not arrive — ' + JSON.stringify(await p.ev(`({hash:location.hash, sheet:document.getElementById('modal-root').innerText.slice(0,200), href:location.href, title:document.title, body:document.body.innerText.slice(0,200)})`)) + ' errors ' + JSON.stringify(p.errors) + ' link ' + hash.slice(0, 40));
  await stopTour(p);
  await p.tapSel('#modal-root [data-crew-add]');
  await waitFor(p, `view.name==='crewlist'`);
  p.key = await p.ev(`view.param`);
  if (parts) {
    await p.ev(`(async()=>{ const rec=crewByKey(${JSON.stringify(p.key)}); let st=rec.state;
      const W='framing crew east wall electrician inspector plumber lumber drop delivery permit'.split(' ');
      const note=i=>{ let s='Waiting on '; while(s.length<280) s+=W[(s.length*5+i.charCodeAt(0))%W.length]+(Math.random()*1e6|0)+' '; return s.slice(0,280); };
      for(const t of EGSCrew.liveTasksFor(rec.list,rec.workerId)) st=EGSCrew.setStatus(st,t.id,'waiting',note(t.id),Date.now()/1000);
      await crewSave(Object.assign({},rec,{state:st})); return true; })()`);
  }
  if (vault) {
    await p.ev(`(async()=>{ const salt=b64FromBytes(crypto.getRandomValues(new Uint8Array(16)));
      _vaultKey=await vaultDeriveKey('correct horse battery', salt); const verifier=await vaultSealText(VAULT_VERIFIER_TEXT);
      settings.vault={ salt, verifier, migration:null }; persist.settings(); await vaultEnsureEnvelopeKeys(); return true; })()`);
    await p.ev(`vaultProtectOn('hLock').then(()=>true)`);
    await waitFor(p, `houseById('hLock').protected===true && !settings.vault.migration && !document.getElementById('vault-busy')`, 15000);
    p.protectedUnlocked = await p.ev(`houseById('hLock').protected===true && vaultUnlocked()`);
  }
  await p.ev(`(()=>{ closeSheet(); go('crewlist',${JSON.stringify(p.key)}); return true; })()`);
  await waitFor(p, `!!document.querySelector('#app [data-crew-report]')`);
  await sleep(2300);   // any toast from setup clears
  await p.ev(`document.getElementById('toast').textContent=''; window.__shared=[]; window.__clip=null; true`);
  p.dialogs.length = 0;
  return p;
}

// The phone's share sheet and clipboard, stood in for.
const SHARE_OK = `(()=>{ navigator.share=async d=>{ __shared.push(d.text); }; return true; })()`;
const SHARE_CANCEL = `(()=>{ navigator.share=async d=>{ __shared.push(d.text); throw new DOMException('Share canceled','AbortError'); }; return true; })()`;
// A share sheet that stays up while the worker is in the texting app: it resolves only once the app is in sight again.
const SHARE_AWAY = `(()=>{ navigator.share=d=>new Promise(r=>{ __shared.push(d.text);
  const f=()=>{ if(document.visibilityState==='visible'){ document.removeEventListener('visibilitychange',f); setTimeout(r,50); } };
  document.addEventListener('visibilitychange',f); }); return true; })()`;
const COPY_ONLY = `(()=>{ Object.defineProperty(navigator,'share',{value:undefined,configurable:true}); navigator.clipboard.writeText=async t=>{ __clip=t; }; return true; })()`;
const NEITHER = `(()=>{ Object.defineProperty(navigator,'share',{value:undefined,configurable:true}); navigator.clipboard.writeText=()=>Promise.reject(new Error('no')); return true; })()`;

const report = p => p.ev(`crewAll().then(a=>JSON.stringify((a.find(r=>r.key===${JSON.stringify(p.key)})||{}).report||null))`).then(JSON.parse);
const unsent = r => !!r && r.lastSentAt === 0 && r.send === null;
const sheetH2 = p => p.ev(`(document.querySelector('#modal-root h2')||{}).textContent||''`);
const sheetTxt = p => p.ev(`document.getElementById('modal-root').innerText`);
const asking = async p => (await sheetH2(p)) === 'Did your report go?';
const toastTxt = p => p.ev(`document.getElementById('toast').textContent`);
const ticksTxt = p => p.ev(`(document.querySelector('#modal-root [data-crew-ticks]')||{}).textContent||''`);
const partTicked = (p, n) => p.ev(`(()=>{ const b=document.querySelector('#modal-root [data-crew-part="${n}"]'); return !!b && !b.classList.contains('primary') && !!b.querySelector('svg'); })()`);

// Tap outside the sheet: the scrim above it. Refuse to tap if that point is not the scrim.
async function tapOutside(p) {
  const at = await p.ev(`(()=>{ const s=document.querySelector('#modal-root .sheet'); if(!s) return null; const y=Math.max(8, s.getBoundingClientRect().top/2);
    const e=document.elementFromPoint(195,y); return (e && e.hasAttribute('data-scrim')) ? y : null; })()`);
  if (at == null) throw new Error('no scrim to tap above the sheet');
  await p.tap(195, at);
}
// The phone's back.
const back = p => p.ev(`history.back(); true`);
// Leave for the texting app, then come back. Returns what was true while away.
async function leaveAndReturn(p) {
  const { targetId: other } = await send('Target.createTarget', { url: 'about:blank', newWindow: false });
  const hidden = await waitFor(p, `document.visibilityState==='hidden'`, 4000);
  await sleep(300);
  const away = { hidden, relocked: await p.ev(`!vaultUnlocked()`), sheetGone: await p.ev(`document.getElementById('modal-root').innerHTML===''`) };
  await send('Target.activateTarget', { targetId: p.targetId });
  away.visible = await waitFor(p, `document.visibilityState==='visible'`, 4000);
  try { await send('Target.closeTarget', { targetId: other }); } catch (e) { keepHang(e); }
  await sleep(400);
  return away;
}
const openReport = async p => { await p.tapSel('#app [data-crew-report]'); };

// ---------- scenarios ----------
// Each returns [[cond, label, detail], ...]. The build under test must pass every
// check; the old build and each mutant must fail at least one.
const SCEN = [];
const scen = (name, run) => SCEN.push({ name, run });

scen('a share alone marks nothing; "I’ve sent it" marks it', async url => {
  const c = []; const p = await setup(url);
  await p.ev(SHARE_OK); await openReport(p);
  await waitFor(p, `__shared.length===1`); await sleep(500);
  let r = await report(p);
  c.push([__(r && unsent(r)), 'after the share sheet closes, the report is still unsent', r]);
  c.push([(await toastTxt(p)) !== 'Report sent', 'no "Report sent" toast yet', await toastTxt(p)]);
  c.push([await asking(p), 'the sheet "Did your report go?" is up', await sheetH2(p)]);
  const t = await sheetTxt(p);
  c.push([t.includes('I can’t see whether your text went. Once it’s on its way to Mike, tap I’ve sent it.'), 'it names Mike, in Edwin’s words', t]);
  c.push([await p.ev(`(()=>{ const a=document.querySelector('#modal-root [data-crew-sent-manual]'), b=document.querySelector('#modal-root [data-crew-sent-cancel]');
    return !!a && !!b && a.textContent.trim()==='I’ve sent it' && b.textContent.trim()==='Not yet'; })()`), 'its buttons are "I’ve sent it" and "Not yet", on the same keys as the copy sheet']);
  await p.tapSel('#modal-root [data-crew-sent-manual]');
  await waitFor(p, `crewAll().then(a=>a[0].report.lastSentAt>0)`);
  r = await report(p);
  c.push([!!r && r.lastSentAt > 0 && r.send && r.send.parts === 1 && r.send.ticked.join() === '1', '"I’ve sent it" marks it: lastSentAt and the send record', r]);
  c.push([(await toastTxt(p)) === 'Report sent', 'the toast says "Report sent"', await toastTxt(p)]);
  c.push([await p.ev(`document.getElementById('modal-root').innerHTML===''`), 'the sheet is closed']);
  const app = await p.ev(`document.getElementById('app').innerText`);
  c.push([/Last full report sent/.test(app) && !/not sent/.test(app), 'the list says the report went, nothing unsent', app.slice(0, 200)]);
  // _crewBuiltAt still holds: an edit after the report counts as not sent.
  await p.tapSel('#app [data-crew-punch="5"]'); await sleep(400);
  c.push([/1 change not sent/.test(await p.ev(`document.getElementById('app').innerText`)), 'an edit after the report counts as "1 change not sent"']);
  c.push([p.errors.length === 0, 'no page errors', p.errors]);
  await closePage(p); return c;
});

scen('"Not yet", tapping outside, the phone’s back: each leaves it unsent', async url => {
  const c = []; const p = await setup(url);
  await p.ev(SHARE_OK);
  for (const [how, act] of [['Not yet', () => p.tapSel('#modal-root [data-crew-sent-cancel]')], ['tapping outside', () => tapOutside(p)], ['the phone’s back', () => back(p)]]) {
    await p.ev(`document.getElementById('toast').textContent=''; true`);
    await openReport(p);
    const up = await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 4000);
    c.push([up, `${how}: the question is up`]);
    if (!up) continue;
    await act(); await sleep(700);
    const r = await report(p);
    c.push([unsent(r), `${how}: the report stays unsent`, r]);
    c.push([await p.ev(`document.getElementById('modal-root').innerHTML===''`), `${how}: the sheet is closed`]);
    c.push([(await toastTxt(p)) !== 'Report sent', `${how}: no "Report sent"`, await toastTxt(p)]);
    c.push([await p.ev(`view.name==='crewlist'`), `${how}: still on the crew list`]);
  }
  c.push([p.errors.length === 0, 'no page errors', p.errors]);
  await closePage(p); return c;
});

scen('Cancel in the share sheet asks nothing and marks nothing', async url => {
  const c = []; const p = await setup(url);
  await p.ev(SHARE_CANCEL); await openReport(p);
  await waitFor(p, `__shared.length===1`); await sleep(600);
  c.push([await p.ev(`document.getElementById('modal-root').innerHTML===''`), 'no question after Cancel', await sheetTxt(p)]);
  c.push([unsent(await report(p)), 'the report stays unsent', await report(p)]);
  await closePage(p); return c;
});

scen('a copy alone marks nothing; the question survives leaving with a protected project unlocked', async url => {
  const c = []; const p = await setup(url, { vault: true });
  c.push([p.protectedUnlocked === true, 'set up: Vault Job protected and the vault unlocked']);
  await p.ev(COPY_ONLY); await openReport(p);
  await waitFor(p, `__clip!==null`); await sleep(500);
  c.push([(await p.ev(`__clip`) || '').includes('#report='), 'the report is on the clipboard']);
  c.push([unsent(await report(p)), 'a copy alone marks nothing', await report(p)]);
  c.push([await asking(p), 'the question is up after the copy', await sheetH2(p)]);
  const away = await leaveAndReturn(p);
  c.push([away.hidden && away.visible, 'the page really went hidden and came back', away]);
  c.push([away.relocked && away.sheetGone, 'while away, vaultRelock() ran and closed the sheet (the Dec 29 bug)', away]);
  c.push([await asking(p), 'back in the app, "Did your report go?" is up again', await sheetH2(p)]);
  c.push([unsent(await report(p)), 'still unsent', await report(p)]);
  // Away and back again, now with the vault already locked.
  const away2 = await leaveAndReturn(p);
  c.push([away2.hidden && away2.visible && await asking(p), 'a second trip away and back: still asked', away2]);
  await p.tapSel('#modal-root [data-crew-sent-manual]');
  await waitFor(p, `crewAll().then(a=>a[0].report.lastSentAt>0)`);
  const r = await report(p);
  c.push([!!r && r.lastSentAt > 0 && r.send && r.send.ticked.join() === '1', '"I’ve sent it" after coming back marks it', r]);
  c.push([(await toastTxt(p)) === 'Report sent', '"Report sent"', await toastTxt(p)]);
  c.push([p.errors.length === 0, 'no page errors', p.errors]);
  await closePage(p); return c;
});

scen('no share sheet, no clipboard: the copy sheet asks with the same keys and words', async url => {
  const c = []; const p = await setup(url, { vault: true });
  await p.ev(NEITHER); await openReport(p);
  await waitFor(p, `!!document.querySelector('#modal-root [data-crew-sent-manual]')`);
  c.push([(await sheetH2(p)) === 'Send this to your boss', 'the copy sheet is up', await sheetH2(p)]);
  c.push([await p.ev(`(()=>{ const a=document.querySelector('#modal-root [data-crew-sent-manual]'), b=document.querySelector('#modal-root [data-crew-sent-cancel]');
    return !!a && !!b && a.textContent.trim()==='I’ve sent it' && b.textContent.trim()==='Not yet'; })()`), 'its buttons are "I’ve sent it" and "Not yet"']);
  const away = await leaveAndReturn(p);
  c.push([away.sheetGone && (await sheetH2(p)) === 'Send this to your boss', 'it survives leaving the app too', away]);
  await p.tapSel('#modal-root [data-crew-sent-cancel]'); await sleep(500);
  c.push([unsent(await report(p)), '"Not yet" leaves it unsent', await report(p)]);
  await openReport(p);
  await waitFor(p, `!!document.querySelector('#modal-root [data-crew-sent-manual]')`);
  await p.tapSel('#modal-root [data-crew-sent-manual]');
  await waitFor(p, `crewAll().then(a=>a[0].report.lastSentAt>0)`);
  c.push([(await report(p)).lastSentAt > 0, '"I’ve sent it" marks it', await report(p)]);
  await closePage(p); return c;
});

scen('in parts: ticked only on "I’ve sent it"; every way out returns to the parts with their ticks', async url => {
  const c = []; const p = await setup(url, { parts: true, vault: true });
  await p.ev(SHARE_OK); await openReport(p);
  await waitFor(p, `!!document.querySelector('#modal-root [data-crew-part]')`);
  const N = await p.ev(`document.querySelectorAll('#modal-root [data-crew-part]').length`);
  c.push([N >= 2, `the report goes in ${N} parts`]);
  const backToParts = async (how, wantTicked) => {
    const ok1 = await waitFor(p, `!!document.querySelector('#modal-root [data-crew-part]')`, 3000);
    const t = await ticksTxt(p);
    const ticks = []; for (let i = 1; i <= N; i++) if (await partTicked(p, i)) ticks.push(i);
    c.push([ok1 && t === `${wantTicked.length} of ${N} sent` && ticks.join() === wantTicked.join(), `${how}: back on the parts sheet, ${wantTicked.length ? 'part ' + wantTicked.join(', ') + ' ticked' : 'nothing ticked'}`, { t, ticks }]);
  };
  // Part 1, Not yet.
  await p.tapSel('#modal-root [data-crew-part="1"]');
  await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 3000);
  let r = await report(p);
  c.push([!!r && (r.send === null || r.send.ticked.length === 0) && r.lastSentAt === 0, 'part 1 shared: nothing ticked yet', r]);
  await p.tapSel('#modal-root [data-crew-sent-cancel]');
  await backToParts('"Not yet"', []);
  // Part 1, I've sent it.
  await p.tapSel('#modal-root [data-crew-part="1"]');
  await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 3000);
  await p.tapSel('#modal-root [data-crew-sent-manual]');
  await backToParts('"I’ve sent it" on part 1', [1]);
  r = await report(p);
  c.push([!!r && r.send && r.send.ticked.join() === '1' && r.lastSentAt === 0, 'part 1 ticked on this phone; the report not yet counted as sent', r]);
  // Part 2: tapping outside, then back.
  for (const [how, act] of [['tapping outside', () => tapOutside(p)], ['the phone’s back', () => back(p)]]) {
    await p.tapSel('#modal-root [data-crew-part="2"]');
    await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 3000);
    await act(); await sleep(500);
    await backToParts(how, [1]);
  }
  // Part 2 while away: the share sheet stays up while the worker is in the texting app.
  await p.ev(SHARE_AWAY);
  await p.tapSel('#modal-root [data-crew-part="2"]'); await sleep(200);
  const away = await leaveAndReturn(p);
  c.push([away.relocked, 'leaving ran vaultRelock()', away]);
  const asked = await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 3000);
  c.push([asked, 'back in the app, part 2 is asked about']);
  // Leave again with the question up, come back: still there.
  await p.ev(SHARE_OK);
  const away2 = await leaveAndReturn(p);
  c.push([away2.hidden && away2.visible && await asking(p), 'leaving with the question up and coming back: still asked', away2]);
  if (await asking(p)) await p.tapSel('#modal-root [data-crew-sent-manual]');
  await backToParts('"I’ve sent it" on part 2 after the trip', [1, 2]);
  // The rest.
  for (let i = 3; i <= N; i++) {
    await p.tapSel(`#modal-root [data-crew-part="${i}"]`);
    await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 3000);
    await p.tapSel('#modal-root [data-crew-sent-manual]'); await sleep(400);
  }
  await waitFor(p, `crewAll().then(a=>a[0].report.lastSentAt>0)`, 4000);
  r = await report(p);
  c.push([!!r && r.lastSentAt > 0 && r.send && r.send.ticked.length === N, 'every part ticked: the report counts as sent', r]);
  c.push([await p.ev(`document.getElementById('modal-root').innerHTML===''`) && new RegExp(`Report sent — all ${N} parts`).test(await toastTxt(p)), `"Report sent — all ${N} parts", sheet closed`, await toastTxt(p)]);
  c.push([p.errors.length === 0, 'no page errors', p.errors]);
  await closePage(p); return c;
});

// The back from the question must leave history sane: back again closes the parts sheet, not the screen.
scen('after the phone’s back on the question, back again closes the parts sheet and stays on the list', async url => {
  const c = []; const p = await setup(url, { parts: true });
  await p.ev(SHARE_OK); await openReport(p);
  await waitFor(p, `!!document.querySelector('#modal-root [data-crew-part]')`);
  await p.tapSel('#modal-root [data-crew-part="1"]');
  await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 3000);
  await back(p); await sleep(600);
  c.push([await p.ev(`!!document.querySelector('#modal-root [data-crew-part]')`), 'back on the question → the parts sheet']);
  await back(p); await sleep(600);
  c.push([await p.ev(`document.getElementById('modal-root').innerHTML==='' && view.name==='crewlist'`), 'back again → the parts sheet closes, still on the crew list',
    await p.ev(`({sheet:document.getElementById('modal-root').innerText.slice(0,80), view:view.name})`)]);
  await closePage(p); return c;
});

scen('crewShareText(text) with no boss name still asks, naming "your boss"', async url => {
  const c = []; const p = await setup(url);
  await p.ev(SHARE_OK);
  await p.ev(`(()=>{ window.__res='pending'; crewShareText('Joe · Oak St reno').then(v=>{ __res=v; }); return true; })()`);
  await waitFor(p, `(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`, 3000);
  c.push([(await sheetTxt(p)).includes('Once it’s on its way to your boss, tap I’ve sent it.'), 'it says "your boss"', await sheetTxt(p)]);
  c.push([(await p.ev(`__res`)) === 'pending', 'nothing resolved before an answer']);
  await p.tapSel('#modal-root [data-crew-sent-manual]'); await sleep(300);
  c.push([(await p.ev(`__res`)) === true, '"I’ve sent it" resolves true']);
  await closePage(p); return c;
});
// Helper used above: keeps a check's condition a plain boolean.
function __(v) { return !!v; }

// ---------- run ----------
// A throw is a failed check, never a skipped one; the pages close either way.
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
console.log(`\n[old] the build before the fix (${OLD_REF}) fails the gate`);
{
  const failed = [];
  for (const s of SCEN) {
    console.log(`  … old: ${s.name}`);
    const checks = await runScen(s, `${ORIGIN}/old.html`);
    if (checks.some(x => !x[0])) failed.push(s.name);
  }
  ok(failed.includes('a share alone marks nothing; "I’ve sent it" marks it') && failed.includes('a copy alone marks nothing; the question survives leaving with a protected project unlocked'),
    `old build fails: ${failed.length} of ${SCEN.length} scenarios, a share alone and a copy alone among them`, failed);
}

for (const [name, why] of Object.entries(MUTANTS)) {
  console.log(`\n[mutant] ${name}: ${why}`);
  const failed = [];
  for (const s of SCEN) {
    console.log(`  … ${name}: ${s.name}`);
    const checks = await runScen(s, `${ORIGIN}/m-${name}.html`);
    if (checks.some(x => !x[0])) failed.push(s.name);
  }
  ok(failed.length > 0, `mutant ${name} fails the gate`, failed);
  if (failed.length) console.log('    caught by:', failed.join(' | '));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED:', failures.join(' | ')); process.exit(1); }
process.exit(0);
