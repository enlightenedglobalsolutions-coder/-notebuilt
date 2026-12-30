// test_controls.mjs — the gate for CONTROLS.md (th_nb_controls).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the same
// harness as test_onboarding.mjs.
// Usage: node test_controls.mjs <dir with index.html and CONTROLS.md>
//   CHROME=/path/to/chrome overrides the Mac default.
//   DUMP=1 prints every control found, screen by screen, with its label.
//
// It opens every screen, sheet and full-screen layer with the sample job and a
// protected project in place, and collects every control a person can tap:
// buttons, links, pickers, tick boxes, file pickers, and anything else that
// answers a tap. Each control has a KEY, worked out the same way every time:
//   its id                          #h-save
//   else its first data- attribute  data-clear-done   (data-go and data-nav
//                                   carry their value: data-go="support")
//   else, for a link, where it goes a buy.polar.sh, or its words: a "Donate via PayPal"
//   else its classes                .egs-tour-btn.primary
// CONTROLS.md names each row's key in backticks in its first column. The gate
// fails when the app has a key the file doesn't list, or the file lists a key
// the walk never found. A few controls can't be reached in headless Chrome
// (STATIC_ONLY below); for those, the key must still be in index.html.
//
// Two mutants must fail: a button added to the page, and a row taken out of
// the file. A gate that can't fail is not a gate.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SRC = process.argv[2];
const DUMP = !!process.env.DUMP;
const HOST = '127.0.0.1', HTTP = 8780, DBG = 9350;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 1500) : ''); }
}

// Controls the walk can't reach in headless Chrome. Each must still be in
// index.html, and in CONTROLS.md.
const STATIC_ONLY = {
  'data-cam-torch': 'the flash button shows only for a lens with a lamp; Chrome\'s fake camera has none',
  '#egs-upd-btn': 'the "new version is ready" bar shows only when a newer service worker is waiting',
};

// ---------- the file and the build ----------
if (!SRC || !existsSync(join(SRC, 'index.html')) || !existsSync(join(SRC, 'CONTROLS.md'))) {
  console.error('ABORT: give the folder holding index.html and CONTROLS.md'); process.exit(2);
}
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
const md = readFileSync(join(SRC, 'CONTROLS.md'), 'utf8');

// Every key in a table row's first cell. Rows without a key (gestures) are
// for people, not for the gate.
function keysIn(text) {
  const keys = new Map();
  for (const line of text.split('\n')) {
    if (!line.startsWith('|') || /^\|\s*-/.test(line) || /^\|\s*Control\s*\|/.test(line)) continue;
    const first = line.split('|')[1] || '';
    for (const m of first.matchAll(/`([^`]+)`/g)) keys.set(m[1], (keys.get(m[1]) || 0) + 1);
  }
  return keys;
}

const serveDir = mkdtempSync(join(tmpdir(), 'nb-controls-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
if (existsSync(join(SRC, 'sample'))) cpSync(join(SRC, 'sample'), join(serveDir, 'sample'), { recursive: true });
// Mutant 1: a button added to the page, on the Settings screen.
const ANCHOR = '<div class="sec-head"><span class="label">Units</span><span class="rule"></span></div>';
if (html.split(ANCHOR).length !== 2) { console.error('ABORT: mutant anchor is not unique'); process.exit(2); }
writeFileSync(join(serveDir, 'm-newbutton.html'), html.replace(ANCHOR, () => '<button class="btn sm" data-reset-everything>Reset</button>' + ANCHOR));

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-controls-'));
const root = typeof process.getuid === 'function' && process.getuid() === 0;
const chrome = spawn(CHROME, ['--headless=new', ...(root ? ['--no-sandbox'] : []), `--remote-debugging-port=${DBG}`, `--remote-debugging-address=${HOST}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream=device-count=2', 'about:blank'], { stdio: 'ignore' });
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

// Marks every element that is given a click listener, before the page's first
// script runs. .onclick and the tags that are tappable by nature are read off
// the element itself.
const HOOK = `(()=>{ const add=EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener=function(t,f,o){ if(t==='click' && this instanceof Element) this.__nbClick=true; return add.call(this,t,f,o); }; })()`;
async function openPage(url, { w = 390, h = 844 } = {}) {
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
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  p.ev = async expr => {
    const r = await p.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await p.send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && typeof navState==="function"`)) break; } catch (e) {} await sleep(100); }
  await sleep(250);
  // A real tap at the element's centre.
  p.tap = async sel => {
    const c = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+Math.min(b.height/2,20)}; })()`);
    if (!c) throw new Error('nothing to tap at ' + sel);
    await sleep(80);
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: c.x, y: c.y, button: 'left', clickCount: 1 });
    await sleep(250);
  };
  return p;
}
async function closePage(p) { p.detach(); await send('Target.closeTarget', { targetId: p.targetId }); await sleep(120); }
const waitFor = async (p, expr, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { try { if (await p.ev(expr)) return true; } catch (e) {} await sleep(100); } return false; };

// ---------- what a person can tap, and its key ----------
const COLLECT = `(()=>{
  const VALUED=new Set(['data-go','data-nav']);
  const SKIP=new Set(['data-tour','data-cover','data-sorted-thumb']);
  const shown=e=>{ const t=(e.tagName==='INPUT' && e.type==='file') ? (e.closest('label')||e) : e;
    const b=t.getBoundingClientRect(); if(b.width<1||b.height<1) return false;
    for(let x=t;x;x=x.parentElement){ const cs=getComputedStyle(x); if(cs.display==='none'||cs.visibility==='hidden') return false; }
    return true; };
  const tappable=e=>{ if(e.closest('[aria-hidden="true"]')) return false; const t=e.tagName;
    if(t==='BUTTON'||t==='SELECT'||(t==='A'&&e.hasAttribute('href'))) return true;
    if(t==='INPUT') return ['checkbox','radio','range','file'].includes(e.type);
    return e.onclick!=null || !!e.__nbClick; };
  const key=e=>{
    if(e.id) return '#'+e.id;
    for(const a of e.attributes){ if(!a.name.startsWith('data-')||SKIP.has(a.name)) continue;
      return VALUED.has(a.name)&&a.value ? a.name+'="'+a.value+'"' : a.name; }
    if(e.tagName==='A'){ const h=e.getAttribute('href')||''; return /^https?:/.test(h) ? 'a '+new URL(h).host : 'a "'+e.textContent.trim()+'"'; }
    const c=[...e.classList].sort().join('.'); if(c) return '.'+c;
    return e.tagName.toLowerCase()+' "'+e.textContent.trim().slice(0,30)+'"'; };
  const label=e=>((e.getAttribute('aria-label')||'')+' '+(e.tagName==='INPUT'?(e.closest('label')||{}).textContent||'':e.textContent)).replace(/\\s+/g,' ').trim().slice(0,50);
  return [...document.querySelectorAll('body *')].filter(e=>tappable(e)&&shown(e)).map(e=>({k:key(e), l:label(e)}));
})()`;

const found = new Map();         // key -> { where:Set, label }
async function collect(p, where) {
  const got = await p.ev(COLLECT);
  for (const { k, l } of got) {
    if (!found.has(k)) found.set(k, { where: new Set(), label: l });
    found.get(k).where.add(where);
  }
  if (DUMP) console.log(`  [${where}] ` + [...new Set(got.map(g => g.k + (g.l ? ' (' + g.l + ')' : '')))].join(' | '));
  return got.map(g => g.k);
}

// ---------- the data ----------
const T0 = 1790000000000;
const house = (id, name, x = {}) => ({ id, name, category: 'construction', address: '', status: 'active', jobType: 'trim', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2, ...x });
const task = (id, text, status, houseId = null) => ({ id, text, status, houseId, createdAt: T0, updatedAt: T0, doneAt: status === 'done' ? T0 : null, dueDate: null });
const SEED = {
  'notebuilt.houses': [
    house('hA', 'Alder Job', { address: '12 Alder Cres', notes: 'Gate code on file', specs: [{ id: 's1', category: 'Paint', room: 'Hall', label: 'Walls', value: 'OC-17', note: 'Two coats' }] }),
    house('hB', 'Birch Job', { status: 'quoting', category: 'personal' }),
    house('hC', 'Cedar Job', { status: 'done', category: 'gone' }),
    house('hLock', 'Vault Job')],
  'notebuilt.tasks': [task('t1', 'Hang doors', 'todo', 'hA'), task('t2', 'Case the openings', 'doing', 'hA'), task('t3', 'Sand the sill', 'done', 'hB'), task('t4', 'Order hinges', 'todo'), task('tL', 'Gate code', 'todo', 'hLock')],
  'notebuilt.notes': [
    { id: 'n1', title: 'Tile', body: 'Client choosing tile', houseId: 'hA', important: true, createdAt: T0, updatedAt: T0 },
    { id: 'n2', title: 'Supplier', body: 'Ten lengths of casing', houseId: null, important: false, createdAt: T0, updatedAt: T0 }],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2 },
  'notebuilt.tour': { v: 1, firstRun: false, done: true, check: 'on', seen: ['2026-10-projects-on-todo', '2026-10-getting-started'] },
  'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 7 * 86400000),
  'notebuilt.installPromptDismissed': '1',
};
const wipe = p => p.ev(`(async()=>{ localStorage.clear();
  for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
  return true; })()`);
async function boot(seed, url = NEW, opts = {}) {
  let p = await openPage(NEW, opts);
  await wipe(p);
  await p.ev(`(()=>{ const s=${JSON.stringify(seed)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v)); return true; })()`);
  await closePage(p);
  return openPage(url, opts);
}
const at = async (p, name, param = null) => { await p.ev(`(()=>{ closeSheet(); go(${JSON.stringify(name)}, ${JSON.stringify(param)}); scrollTo(0,0); return true; })()`); await sleep(250); };
const sheetOpen = async (p, expr, ms = 300) => { await p.ev(`(async()=>{ closeSheet(); await (${expr}); return true; })()`); await sleep(ms); };
const VAULT_UP = `(async()=>{ const salt=b64FromBytes(crypto.getRandomValues(new Uint8Array(16)));
  _vaultKey=await vaultDeriveKey('correct horse battery', salt); const verifier=await vaultSealText(VAULT_VERIFIER_TEXT);
  settings.vault={ salt, verifier, migration:null }; persist.settings(); await vaultEnsureEnvelopeKeys(); return true; })()`;

// ======================================================================
console.log('\n[1] a new phone: the welcome, the walkthrough, the empty To Do');
let p = await boot({});
await waitFor(p, `!!document.querySelector('.egs-tour .egs-tour-card')`, 6000);
await collect(p, 'welcome card');
await p.tap('.egs-tour .egs-tour-btn.primary');                    // Show me around: loads the sample job
await waitFor(p, `!!nbSampleProject() && (nbSampleProject().photos||[]).length===4`, 15000);
await sleep(600);
await collect(p, 'walkthrough: open the sample job');
await p.ev(`go('settings'); true`); await sleep(700);                 // away from the target: Show me appears
await collect(p, 'walkthrough: away from its target');
for (let i = 0; i < 12 && await p.ev(`EGSTour.active()`); i++) {
  const acts = await p.ev(`[...document.querySelectorAll('.egs-tour .egs-tour-actions button')].filter(b=>b.offsetParent).map(b=>b.className).join(',')`);
  await collect(p, 'walkthrough step ' + (i + 2));
  if (/egs-tour-btn primary/.test(acts)) await p.tap('.egs-tour .egs-tour-btn.primary');
  else if (/egs-tour-link/.test(acts)) await p.tap('.egs-tour .egs-tour-link');
  else await p.tap('.egs-tour .egs-tour-x');
  await sleep(500);
}
await closePage(p);
p = await boot({});
await waitFor(p, `!!document.querySelector('.egs-tour .egs-tour-card')`, 6000);
await p.tap('.egs-tour .egs-tour-link');                             // Skip — I'll look around myself
await sleep(400);
await collect(p, 'empty To Do');
await closePage(p);

// ======================================================================
console.log('\n[2] a phone in use: every screen');
p = await boot(SEED);
await p.ev(`nbSampleLoad().then(()=>true)`);
await waitFor(p, `(nbSampleProject()||{photos:[]}).photos.length===4`, 15000);
await p.ev(`render(); true`); await sleep(300);
const SID = await p.ev(`nbSampleProject().id`);
await collect(p, 'To Do');
await p.tap('#app [data-guide-notice-x]');
await at(p, 'houses'); await collect(p, 'Projects');
await at(p, 'house', 'hA'); await collect(p, 'a project');
await at(p, 'house', SID); await collect(p, 'the sample job');
await at(p, 'housenotes', 'hA'); await collect(p, 'site notes');
await at(p, 'calc');
for (const m of ['tape', 'md', 'bf', 'area', 'sq']) { await p.ev(`CALC.mode='${m}'; render(); true`); await sleep(120); await collect(p, 'Calc ' + m); }
await at(p, 'notes'); await collect(p, 'Notes');
await at(p, 'note', 'n1'); await collect(p, 'a note');
await at(p, 'note', 'new'); await collect(p, 'a new note');
await at(p, 'search');
await p.ev(`(()=>{ const q=document.getElementById('q'); q.value='a'; q.oninput(); return true; })()`); await sleep(200);
await collect(p, 'Search');
await at(p, 'settings'); await collect(p, 'Settings');
await at(p, 'privacy'); await collect(p, 'Privacy');
await at(p, 'support'); await sleep(400);
// Only the ways to pay that are set up show (th_nb_true_words), so tap every
// tab that's on screen rather than a fixed five — and there must be some.
const payTabs = await p.ev(`[...document.querySelectorAll('#app [data-pay-tab]')].map(b=>b.dataset.payTab)`);
ok(payTabs.length > 0, 'Support & Backup shows at least one way to pay', payTabs);
for (const t of payTabs) { await p.tap(`#app [data-pay-tab="${t}"]`); await collect(p, 'Support & Backup, ' + t); }
// The folder backup with a folder already chosen, then the file kind iPhones get.
await p.ev(`_nbBk.folder='Notebuilt backups'; _nbBk.last={at:Date.now(),photos:4}; render(); true`); await sleep(200);
await collect(p, 'Support, folder chosen');
await p.ev(`window.nbBkCanFolder=()=>false; window.nbBkLedger=()=>({parts:[{n:1,at:Date.now()}],total:1,waste:0}); render(); true`); await sleep(200);
await collect(p, 'Support, backup files');

console.log('\n[3] every sheet');
const SHEETS = [
  ['New to-do', `openTaskSheet('hA')`], ['Edit to-do', `openEditTask('t1')`], ['Sort projects', `openSortSheet()`],
  ['Share a project', `openShareSheet('hA')`], ['New project', `openHouseSheet()`], ['Edit project', `openHouseSheet(houseById('hA'))`],
  ['Edit the sample job', `openHouseSheet(nbSampleProject())`],
  ['Move to category', `openCategoryPicker('hA')`], ['Categories', `openManageCategories()`], ['Add spec', `openSpecSheet('hA')`],
  ['Set a PIN', `setupPin()`], ['Recovery code', `recoveryCodeSheet('ABCD-EFGH-JKLM-NPQR', false)`],
  ['Unlock unlimited projects', `unlockPitch(false)`], ['Enter your key', `unlockKeySheet('', false)`], ['Unlocked', `unlockThanks(false, {})`],
  ['Unlock protected projects', `vaultUnlockSheet({})`], ['Help', `nbHelpSheet('theme')`],
  ['Choose a photo to crop', `openCoverPicker(nbSampleProject().id)`],
];
for (const [name, open] of SHEETS) { await sheetOpen(p, open); await collect(p, name + ' sheet'); await p.ev(`document.querySelectorAll('.help-scrim').forEach(e=>e.remove()); true`); }
await sheetOpen(p, `openCoverPicker(nbSampleProject().id)`);
await p.tap('#modal-root [data-sorted-pick]'); await sleep(800);
await collect(p, 'Crop cover sheet');
await p.ev(`closeSheet(); true`);
// The recovery-code offer: a PIN, no vault, no code, never offered before.
await p.ev(`(async()=>{ settings.pinSalt=randSalt(); settings.pinHash=await sha('1234'+settings.pinSalt); settings.recoveryOfferedAt=null; settings.recovery=null; closeSheet(); maybeOfferRecoveryCode(); return true; })()`); await sleep(300);
await collect(p, 'A way back into the app sheet');
await at(p, 'settings'); await collect(p, 'Settings, app lock on');
// Sharing when the phone can neither share nor copy: the copy-this sheet.
await p.ev(`(()=>{ Object.defineProperty(navigator,'share',{value:undefined,configurable:true}); navigator.clipboard.writeText=()=>Promise.reject(new Error('no')); return true; })()`);
await p.ev(`doShareApp().then(()=>true)`); await sleep(300);
await collect(p, 'Share Notebuilt sheet');
await p.ev(`closeSheet(); true`);

console.log('\n[4] photos: the viewer, sending, markup');
await at(p, 'house', SID);
await p.ev(`openViewer(nbSampleProject().id, nbSampleProject().photos[0]); true`); await sleep(500);
await collect(p, 'photo viewer');
await p.ev(`openPhotoSendSheet(); true`); await sleep(250); await collect(p, 'Send this photo sheet'); await p.ev(`closeSheet(); true`);
await p.ev(`openAnnotate().then(()=>true)`); await sleep(500);
await collect(p, 'markup');
await p.ev(`closeAnnotate(); closeViewer(); true`);

console.log('\n[5] the camera');
await p.ev(`settings.camIntroSeen=false; true`);
await p.ev(`openCamera(nbSampleProject().id).then(()=>true)`); await sleep(300);
await collect(p, 'camera, first time');
await p.tap('#camera [data-cam-allow]');
await waitFor(p, `!!document.querySelector('#camera [data-cam-shoot]')`, 8000); await sleep(400);
await collect(p, 'camera, viewfinder');
await p.tap('#camera [data-cam-shoot]');
await waitFor(p, `!!document.querySelector('#camera [data-cam-keep-done]')`, 8000);
await collect(p, 'camera, keep this one?');
await p.ev(`camClose(); true`);
await p.ev(`(()=>{ navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('no','NotAllowedError')); return true; })()`);
await p.ev(`openCamera(nbSampleProject().id).then(()=>true)`); await sleep(400);
await collect(p, 'camera, did not open');
await p.ev(`camClose(); true`);

console.log('\n[6] crew lists');
const link = await p.ev(`(async()=>{
  const T=Math.floor(Date.now()/1000)-3600, d=new Date(), day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const JOE=EGSCrew.newId();
  const L={ f:'egs-crew', v:EGSCrew.VERSION, k:'list', listId:EGSCrew.newId(), issuedAt:T, boss:{id:EGSCrew.newId(),name:'Mike'}, job:{id:EGSCrew.newId(),name:'Oak St reno'}, day, mode:'private',
    workers:[{id:JOE,name:'Joe'}], tasks:[1,2,3].map(i=>({id:i.toString(36), worker:JOE, text:'Hang door, unit 20'+i, order:i, editedAt:T, gone:null})) };
  const sp=await EGSCrew.split(EGSCrew.sliceFor(L,JOE,{},T)); return sp.parts[0].link; })()`);
await closePage(p);
p = await boot(SEED, link.replace('https://notebuilt.ca/', `${ORIGIN}/index.html`));   // no PIN in the way
await waitFor(p, `!!document.querySelector('#modal-root [data-crew-add]')`, 8000);
await collect(p, 'Crew list arriving sheet');
await p.tap('#modal-root [data-crew-add]');
await waitFor(p, `view.name==='crewlist'`, 6000); await sleep(300);
const KEY = await p.ev(`view.param`);
await collect(p, 'a crew list');
await p.tap('#app [data-crew-task]'); await collect(p, 'Task sheet');
await p.ev(`closeSheet(); true`);
await at(p, 'crew'); await collect(p, 'Crew lists');
await at(p, 'crewlist', 'not-here'); await collect(p, 'a crew list not on this phone');
await at(p, 'todo'); await collect(p, 'To Do, with a crew list');
await sheetOpen(p, `crewRefuse('test')`); await collect(p, 'Couldn’t open this list sheet');
await sheetOpen(p, `crewReportRefused(${JSON.stringify(KEY)}, {code:'task_too_long', taskId:'1', reason:'Too long'})`); await collect(p, 'This report can’t go out yet sheet');
await p.ev(`(()=>{ Object.defineProperty(navigator,'share',{value:undefined,configurable:true}); navigator.clipboard.writeText=()=>Promise.reject(new Error('no')); return true; })()`);
await p.ev(`(()=>{ closeSheet(); void crewShareText('Joe · Oak St reno'); return true; })()`); await sleep(300);
await collect(p, 'Send this to your boss sheet');
await p.ev(`closeSheet(); true`);
// th_nb_report_sent: after a copy (or a share), the worker is asked whether it went.
await p.ev(`(()=>{ navigator.clipboard.writeText=()=>Promise.resolve(); void crewShareText('Joe · Oak St reno'); return true; })()`); await sleep(300);
const askKeys = await collect(p, 'Did your report go? sheet');
ok(await p.ev(`(document.querySelector('#modal-root h2')||{}).textContent==='Did your report go?'`) && askKeys.some(k => k.includes('data-crew-sent-manual')) && askKeys.some(k => k.includes('data-crew-sent-cancel')),
  'the Did your report go? sheet opens, on the copy sheet\'s two keys', askKeys);
await p.ev(`closeSheet(); true`);
await p.ev(`(()=>{ const real=EGSCrew.split; EGSCrew.split=async w=>{ const r=await real(w); return r.ok ? Object.assign({}, r, {parts:[Object.assign({},r.parts[0],{part:1}), Object.assign({},r.parts[0],{part:2})]}) : r; }; return true; })()`);
await p.ev(`(()=>{ void crewSendReport(${JSON.stringify(KEY)}); return true; })()`); await sleep(500);
await collect(p, 'Send report, in parts sheet');
await closePage(p);

console.log('\n[7] protected projects and the vault');
p = await boot(SEED);
await p.ev(VAULT_UP);
await p.ev(`vaultProtectOn('hLock').then(()=>true)`);
await waitFor(p, `houseById('hLock').protected===true && !settings.vault.migration && !document.getElementById('vault-busy')`, 15000);
await at(p, 'house', 'hLock'); await collect(p, 'a protected project, unlocked');
await at(p, 'settings'); await collect(p, 'Settings, vault unlocked');
await p.ev(`vaultRelock(true); true`);
await at(p, 'house', 'hLock'); await collect(p, 'a protected project, locked');
await at(p, 'houses'); await collect(p, 'Projects, with a protected one');
await p.ev(`(()=>{ void backupAskPass({title:'Unlock the backup', body:'x', block:settings.vault}); return true; })()`); await sleep(300);
await collect(p, 'restore: the backup’s passphrase');
await p.ev(`vaultCloseOverlay(); true`);
await closePage(p);
p = await boot(SEED);
await p.ev(`(()=>{ void vaultRunCeremony(); return true; })()`); await sleep(300);
await collect(p, 'vault step 1');
await p.tap('#vault [data-v-next]'); await collect(p, 'vault step 2');
await p.ev(`(()=>{ document.getElementById('v-p1').value='correct horse battery'; document.getElementById('v-p2').value='correct horse battery'; return true; })()`);
await p.tap('#vault [data-v-next]'); await collect(p, 'vault step 3');
await p.tap('#vault #v-ack'); await p.tap('#vault [data-v-next]');
await waitFor(p, `vaultExists() && !document.getElementById('vault-busy')`, 15000);
await p.ev(`(()=>{ void vaultVerificationGate(); return true; })()`); await sleep(300);
await collect(p, 'vault step 4');
await p.ev(`vaultCloseOverlay(); true`);
await closePage(p);

console.log('\n[8] the app lock, and getting back in');
const PIN = `(async()=>{ settings.pinSalt=randSalt(); settings.pinHash=await sha('1234'+settings.pinSalt); persist.settings(); return true; })()`;
for (const [name, extra] of [['nothing to get back in with', ''], ['a recovery code', `recoverySet().then(()=>true)`], ['a vault', VAULT_UP]]) {
  p = await boot(SEED);
  await p.ev(PIN);
  if (extra) await p.ev(extra);
  await closePage(p);
  p = await openPage(NEW); await waitFor(p, `!document.getElementById('lock').classList.contains('hidden')`);
  await collect(p, 'PIN screen');
  await p.tap('#lock [data-forgot]'); await collect(p, 'Forgot PIN, ' + name);
  await closePage(p);
}
p = await boot(SEED);
await p.ev(`(()=>{ newPinAfterRecovery(false); return true; })()`); await sleep(200); await collect(p, 'Set a new PIN');
await p.ev(`(()=>{ showRecoveryCode('ABCD-EFGH-JKLM-NPQR', true, ()=>{}); return true; })()`); await sleep(200); await collect(p, 'a new recovery code');
await closePage(p);

console.log('\n[9] the banners');
p = await boot({ ...SEED, 'notebuilt.backupNudgeSnoozeUntil': '0', 'notebuilt.installPromptDismissed': null });
await p.ev(`(()=>{ document.querySelectorAll('#backup-banner,#install-banner').forEach(e=>e.remove()); showDataSafetyBanner(true,false); return true; })()`); await sleep(200);
await collect(p, 'back up banner');
await p.ev(`(()=>{ document.querySelectorAll('#backup-banner,#install-banner').forEach(e=>e.remove()); installPromptShown=false; showInstallBanner('android'); return true; })()`); await sleep(200);
await collect(p, 'add to home screen banner, Android');
await p.ev(`(()=>{ document.querySelectorAll('#backup-banner,#install-banner').forEach(e=>e.remove()); installPromptShown=false; showInstallBanner('ios'); return true; })()`); await sleep(200);
await collect(p, 'add to home screen banner, iPhone');
// The walkthrough's pointer card, from the checklist.
await p.ev(`(()=>{ document.querySelectorAll('#install-banner').forEach(e=>e.remove()); go('todo'); return true; })()`); await sleep(200);
await p.tap('#app [data-egs-check="note"]'); await sleep(600);
await collect(p, 'a checklist pointer');
ok(p.errors.length === 0, 'no uncaught error on the last page', p.errors);
await closePage(p);

// ======================================================================
console.log('\n[10] CONTROLS.md and the app agree');
function compare(appKeys, mdText) {
  const listed = keysIn(mdText);
  const missing = [...appKeys.keys()].filter(k => !listed.has(k));
  const ghost = [...listed.keys()].filter(k => !appKeys.has(k) && !(k in STATIC_ONLY));
  return { listed, missing, ghost };
}
const c = compare(found, md);
ok(found.size > 150, `the walk found ${found.size} different controls`);
ok(c.missing.length === 0, `every control in the app has a row in CONTROLS.md`, c.missing.map(k => k + ' (' + [...found.get(k).where][0] + ': ' + found.get(k).label + ')'));
ok(c.ghost.length === 0, `every control CONTROLS.md lists is in the app`, c.ghost);
const dup = [...c.listed].filter(([, n]) => n > 1).map(([k]) => k);
ok(dup.length === 0, 'no control has two rows', dup);
const stat = Object.keys(STATIC_ONLY).filter(k => !found.has(k)).map(k => ({ k, inPage: html.includes(k.startsWith('#') ? 'id="' + k.slice(1) + '"' : k), inFile: c.listed.has(k) }));
ok(stat.every(s => s.inPage && s.inFile), `the ${stat.length} the walk can't reach are in index.html and in CONTROLS.md`, stat);
const walked = /^Walked on a phone: .+$/m.test(md);
ok(walked, 'CONTROLS.md has its "Walked on a phone" line');

console.log('\n[11] mutants: the gate must fail');
p = await boot(SEED, `${ORIGIN}/m-newbutton.html`);
await at(p, 'settings');
const mutantKeys = new Map(found);
for (const k of await p.ev(COLLECT).then(a => a.map(x => x.k))) if (!mutantKeys.has(k)) mutantKeys.set(k, { where: new Set(['mutant']), label: '' });
await closePage(p);
const m1 = compare(mutantKeys, md);
ok(m1.missing.includes('data-reset-everything'), 'caught: a button added to the page with no row', m1.missing);
const rows = md.split('\n'), cut = rows.findIndex(l => l.startsWith('|') && /`data-clear-done`/.test(l.split('|')[1] || ''));
const m2 = cut < 0 ? null : compare(found, rows.filter((_, i) => i !== cut).join('\n'));
ok(!!m2 && m2.missing.includes('data-clear-done'), 'caught: the Clear done row taken out of the file', m2 && m2.missing);
const m3 = compare(found, md + '\n| **Reset everything** `data-reset-everything` | x | x | x | x |\n');
ok(m3.ghost.includes('data-reset-everything'), 'caught: a row for a control the app doesn\'t have', m3.ghost);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) console.log('FAILED:\n  ' + failures.join('\n  '));
ws.close(); cleanup(); process.exit(fail ? 1 : 0);
