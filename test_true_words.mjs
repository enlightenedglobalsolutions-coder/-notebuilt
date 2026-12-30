// test_true_words.mjs — real-browser gate for th_nb_true_words
// (true wording, working payment options and the real price).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the same
// harness as test_clear_done_protected.mjs.
// Usage: node test_true_words.mjs <dir with the NEW index.html> [old git ref, default 1d8d9ed]
//   CHROME=/path/to/chrome overrides the Mac default.
//
// What it proves, on the painted page:
//   [1] Support & Backup shows exactly two ways to pay, Interac and Bitcoin.
//   [2] The Bitcoin address is Edwin's, passes its own BIP-173 checksum, is
//       what the page shows, and is what Copy address copies (a real tap).
//   [3] The Pricing card's price follows UNLOCK, and leaves when
//       EXTERNAL_PURCHASE is false.
//   [4] No placeholder text on any screen: every view, sheet and layer the
//       changed words live on, every payment tab.
//   [5] Each new wording is there and each old one is gone, read off the
//       screen, the toasts included.
//   [6] The build before the fix, and three mutants, fail: one character of
//       the address changed, the payment filter taken out, the bracketed note
//       put back.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
const OLD_REF = process.argv[3] || '1d8d9ed';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8781, DBG = 9351;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Edwin's address, confirmed Dec 28 — the one Stagger (paneling-planner) shows.
const ADDR = 'bc1qdznclm0fmtvneegrfm8vefqgqmawnrw7wtn5es';
const PLACEHOLDERS = ['YOUR_BTC_ADDRESS', 'STRIPE_PAYMENT_LINK', 'PAYPAL_DONATE_LINK', 'WISE_PAYMENT_LINK', 'Edit this line', '[Edit'];
const PRICE_LINE = (n, p) => `Free with up to ${n} projects. ${p} once unlocks as many as you need.`;

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}

// BIP-173 (bech32) checksum, for a segwit v0 address.
function bech32Ok(addr) {
  const CH = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  if (typeof addr !== 'string' || addr !== addr.toLowerCase() || !addr.startsWith('bc1q')) return false;
  const hrp = 'bc', data = addr.slice(3);
  if (data.length < 6 || [...data].some(c => !CH.includes(c))) return false;
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of [...[...hrp].map(c => c.charCodeAt(0) >> 5), 0, ...[...hrp].map(c => c.charCodeAt(0) & 31), ...[...data].map(c => CH.indexOf(c))]) {
    const b = chk >>> 25; chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >> i) & 1) chk ^= G[i];
  }
  return chk === 1;
}

// ---------- the build, the old build and the mutants ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
if (!html.includes('NB_TRUE_WORDS')) { console.error('ABORT: the build under test has no NB_TRUE_WORDS'); process.exit(2); }
let oldHtml;
try { oldHtml = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
catch (e) { console.error(`ABORT: cannot read ${OLD_REF}:index.html from git`); process.exit(2); }
if (oldHtml.includes('NB_TRUE_WORDS')) { console.error(`ABORT: ${OLD_REF} already has the fix; give the pre-fix ref`); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-truewords-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
writeFileSync(join(serveDir, 'old.html'), oldHtml);
const MUTANTS = {};
const mutate = (name, from, to, why) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, to)); MUTANTS[name] = why;
};
const oneOff = ADDR.slice(0, 20) + (ADDR[20] === 'q' ? 'p' : 'q') + ADDR.slice(21);
mutate('address', `btc: '${ADDR}'`, `btc: '${oneOff}'`, 'one character of the address changed');
mutate('filter', 'const live=payTabsLive();', 'const live=PAYMENT_TABS;', 'the payment filter taken out');
mutate('note', "real time on the job.\"\n};", "real time on the job. [Edit this line with your actual price once it's set.]\"\n};", 'the bracketed note put back');

// ---------- the source itself ----------
console.log('\n[0] the address in the file');
const cfg = /btc:\s*'([^']*)'/.exec(html);
ok(cfg && cfg[1] === ADDR, 'PAYMENT_CONFIG.btc is Edwin\'s address, character for character', cfg && cfg[1]);
ok(bech32Ok(ADDR), 'the address passes its BIP-173 checksum');
ok(!bech32Ok(oneOff) && !bech32Ok(ADDR.slice(0, -1) + 't'), 'the checksum check can fail (one character off fails it)');
try {
  const st = execFileSync('git', ['-C', join(REPO, '..', 'Stagger'), 'show', 'origin/main:index.html'], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
  const sm = /btc:\s*'([^']*)'/.exec(st);
  ok(sm && sm[1] === cfg[1], 'it matches Stagger\'s published address character for character', sm && sm[1]);
} catch (e) { console.log('  (Stagger repo not beside this one — its address not compared)'); }

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-truewords-'));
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
// Copy address uses the real clipboard: let this origin use it.
try { await send('Browser.grantPermissions', { origin: ORIGIN, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }); } catch (e) {}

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
  await p.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  p.ev = async expr => {
    const r = await p.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await p.send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && ${ready}`)) break; } catch (e) {} await sleep(100); }
  await sleep(150);
  p.tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(60); };
  p.tapSel = async sel => {
    await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(e) e.scrollIntoView({block:'center'}); return true; })()`);
    await sleep(120);
    const c = await p.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const b=e.getBoundingClientRect(); return {x:b.left+b.width/2, y:b.top+Math.min(b.height/2,20)};})()`);
    if (!c) throw new Error('nothing to tap at ' + sel);
    await p.tap(c.x, c.y); return c;
  };
  return p;
}
async function closePage(p) { p.detach(); await send('Target.closeTarget', { targetId: p.targetId }); await sleep(150); }
const waitFor = async (p, expr, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { try { if (await p.ev(expr)) return true; } catch (e) {} await sleep(100); } return false; };

// ---------- the data ----------
const T0 = 1790000000000;
const house = (id, name, extra = {}) => ({ id, name, category: 'construction', address: '', status: 'active', jobType: '', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2, ...extra });
const SEED = {
  'notebuilt.houses': [house('hOpen', 'Alder Job', { photos: ['ph1'] }), house('hLock', 'Vault Job')],
  'notebuilt.tasks': [],
  'notebuilt.notes': [{ id: 'n1', title: 'Gate code', body: 'Ask Sam at the site trailer', houseId: 'hOpen', important: false, createdAt: T0, updatedAt: T0 }],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2 },
  'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 7 * 86400000),
  'notebuilt.guideNoticeSeen': '1'
};
const wipe = p => p.ev(`(async()=>{ localStorage.clear();
  for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
  return true; })()`);
const stopTour = p => p.ev(`(()=>{ try{ if(window.EGSTour) EGSTour.stop(); }catch(e){} return true; })()`);
async function boot(url) {
  let p = await openPage(NEW, { ready: 'true' });
  await wipe(p);
  await p.ev(`(()=>{ const s=${JSON.stringify(SEED)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v)); return true; })()`);
  await closePage(p);
  p = await openPage(url);
  await stopTour(p);
  return p;
}
// What a person sees: the rendered DOM with scripts and styles cut out —
// text and attributes both, so an href to a placeholder counts too.
const SEEN = `(()=>{ const c=document.body.cloneNode(true); c.querySelectorAll('script,style').forEach(e=>e.remove()); return c.innerHTML; })()`;
const TEXT = sel => `(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); return e? e.innerText : null; })()`;
const toastText = p => p.ev(`document.getElementById('toast').textContent`);
const placeholdersIn = s => PLACEHOLDERS.filter(x => s.includes(x));
const go = (p, ...a) => p.ev(`(()=>{ go(${a.map(x => JSON.stringify(x)).join(',')}); return true; })()`).then(() => sleep(300));

// Every screen render() draws, by name. Read out of render() itself, so a
// screen added later and left out of the walk below fails the gate.
const SCREENS = ['todo', 'houses', 'house', 'housenotes', 'notes', 'note', 'settings', 'search', 'calc', 'privacy', 'support', 'crew', 'crewlist'];
{
  const rb = html.slice(html.indexOf('function render(){')).split('\n').slice(0, 20).join('\n');
  const m = /const r=\(\{([\s\S]*?)\}\)\[view\.name\]/.exec(rb);
  const inRender = m ? [...m[1].matchAll(/(\w+)\s*:\s*render\w+/g)].map(x => x[1]) : [];
  if (!inRender.includes('todo')) inRender.unshift('todo');   // the default, renderToday
  if (JSON.stringify([...inRender].sort()) !== JSON.stringify([...SCREENS].sort())) {
    console.error('ABORT: render() draws', inRender, 'but the walk names', SCREENS); process.exit(2);
  }
}
// A crew list arrives the way a worker gets one: a real #crew= link, built
// with the app's own EGSCrew (sliceFor → split, as Pro does), then Add.
async function loadCrewList(p) {
  const hash = await p.ev(`(async()=>{
    const T0=Math.floor(Date.now()/1000)-3600, d=new Date();
    const TODAY=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const JOE=EGSCrew.newId();
    const list={ f:'egs-crew', v:EGSCrew.VERSION, k:'list', listId:EGSCrew.newId(), issuedAt:T0,
      boss:{id:EGSCrew.newId(),name:'Mike'}, job:{id:EGSCrew.newId(),name:'Oak St reno'}, day:TODAY, mode:'private',
      workers:[{id:JOE,name:'Joe'}],
      tasks:[1,2,3].map(i=>({id:i.toString(36), worker:JOE, text:'Task '+i+': hang door, unit 20'+i, order:i, editedAt:T0, gone:null})) };
    const sp=await EGSCrew.split(EGSCrew.sliceFor(list,JOE,{},T0+60));
    return sp.ok ? '#'+sp.parts[0].link.split('#')[1] : null; })()`);
  if (!hash) return null;
  await p.send('Page.navigate', { url: NEW + hash });
  await waitFor(p, `!!document.querySelector('#modal-root [data-crew-add]')`, 8000);
  await stopTour(p);
  await p.tapSel('#modal-root [data-crew-add]');
  await waitFor(p, `typeof view!=='undefined' && view.name==='crewlist'`, 6000);
  return p.ev(`view.param`);
}

// The three questions the mutants are judged by, asked of any build.
async function judgeSupport(url) {
  const p = await boot(url);
  await go(p, 'support');
  const r = {};
  r.tabs = await p.ev(`[...document.querySelectorAll('#app [data-pay-tab]')].map(b=>b.dataset.payTab)`);
  r.tabLabels = await p.ev(`[...document.querySelectorAll('#app [data-pay-tab]')].map(b=>b.textContent.trim())`);
  r.seen = { support: await p.ev(SEEN) };
  for (const t of r.tabs) { await p.tapSel(`#app [data-pay-tab="${t}"]`); await sleep(150); r.seen['tab ' + t] = await p.ev(SEEN); }
  r.pricing = await p.ev(`(()=>{ const h=[...document.querySelectorAll('#app .sec-head')].find(e=>/Pricing/.test(e.textContent)); return h && h.nextElementSibling ? h.nextElementSibling.innerText : null; })()`);
  if (r.tabs.includes('btc')) {
    await p.tapSel('#app [data-pay-tab="btc"]'); await sleep(150);
    r.shown = await p.ev(`(()=>{ const d=document.querySelector('#pay-detail .mono'); return d? d.textContent.trim() : null; })()`);
    await p.ev(`(()=>{ window.__copied=null; const o=navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText=t=>{ window.__copied=t; return o(t); }; return true; })()`);
    await p.tapSel('#pay-detail [data-copy]'); await sleep(300);
    r.copyLabel = await p.ev(TEXT('#pay-detail [data-copy]'));
    r.copied = await p.ev(`window.__copied`);
    r.clip = await p.ev(`navigator.clipboard.readText().catch(e=>'(read refused: '+e.name+')')`);
    r.copyToast = await toastText(p);
  }
  r.errors = p.errors.slice();
  r.p = p;
  return r;
}
const supportVerdict = r => ({
  filter: JSON.stringify(r.tabs) === '["interac","btc"]',
  address: r.shown === ADDR && r.copied === ADDR && bech32Ok(r.shown),
  note: !!r.pricing && placeholdersIn(r.pricing).length === 0 && Object.values(r.seen).every(s => placeholdersIn(s).length === 0),
});

// ======================================================================
console.log('\n[1] only the ways to pay that are set up show');
let r = await judgeSupport(NEW);
let v = supportVerdict(r);
ok(v.filter, 'Support & Backup shows exactly Interac and Bitcoin', r.tabs);
ok(r.tabLabels.every(l => !/Credit Card|PayPal|Wise/.test(l)), 'no Credit Card, PayPal or Wise tab', r.tabLabels);

console.log('\n[2] the Bitcoin address');
ok(r.shown === ADDR, 'the Bitcoin tab shows the address, character for character', r.shown);
ok(bech32Ok(r.shown), 'what it shows passes the checksum');
ok(r.copyLabel === 'Copy address', 'the button says Copy address', r.copyLabel);
ok(r.copied === ADDR, 'tapping Copy address copies exactly that address', r.copied);
ok(r.clip === ADDR, 'and the clipboard reads it back', r.clip);
ok(r.copyToast === 'Copied', 'the toast says Copied', r.copyToast);

console.log('\n[3] the price follows UNLOCK');
ok(r.pricing && r.pricing.includes(PRICE_LINE(3, '$29 CAD')), 'the Pricing card says "Free with up to 3 projects. $29 CAD once unlocks as many as you need."', r.pricing);
ok(r.pricing && !/\[|Edit this line/.test(r.pricing), 'no bracketed note on the Pricing card', r.pricing);
await r.p.ev(`(()=>{ UNLOCK.FREE_PROJECTS=5; UNLOCK.PRICE='$41 CAD'; render(); return true; })()`); await sleep(200);
let priced = await r.p.ev(`document.getElementById('app').innerText`);
ok(priced.includes(PRICE_LINE(5, '$41 CAD')) && !priced.includes('$29 CAD'), 'change UNLOCK to 5 projects and $41 CAD and the card says so', priced.match(/Free with[^\n]*/)?.[0]);
await r.p.ev(`(()=>{ UNLOCK.EXTERNAL_PURCHASE=false; render(); return true; })()`); await sleep(200);
priced = await r.p.ev(`(()=>{ const h=[...document.querySelectorAll('#app .sec-head')].find(e=>/Pricing/.test(e.textContent)); return h.nextElementSibling.innerText; })()`);
ok(!/Free with up to|once unlocks/.test(priced) && /one-time purchase/.test(priced), 'with EXTERNAL_PURCHASE false the price sentence leaves and the rest stays', priced);

console.log('\n[4] the backup folder card');
await r.p.ev(`(()=>{ UNLOCK.EXTERNAL_PURCHASE=true; _nbBk.loaded=true; _nbBk.folder=null; render(); return true; })()`); await sleep(200);
const SENT = 'Changing the folder backs up into the new one right away.';
const canFolder = await r.p.ev(`nbBkCanFolder()`);
ok(canFolder, 'this Chrome has the folder picker, so the Android card draws');
ok(!(await r.p.ev(`document.getElementById('app').innerText`)).includes(SENT), 'before a folder is chosen, the card doesn\'t say it');
await r.p.ev(`(()=>{ _nbBk.folder='Notebuilt backups'; _nbBk.last=null; render(); return true; })()`); await sleep(200);
const folderCard = await r.p.ev(`document.getElementById('app').innerText`);
ok(folderCard.includes(SENT), 'once a folder is chosen it says "' + SENT + '"', folderCard.match(/Backing up to[^\n]*/)?.[0]);
ok(r.errors.length === 0, 'no page errors on Support & Backup', r.errors);
await closePage(r.p);

console.log('\n[5] the words, screen by screen');
let p = await boot(NEW);
// Every screen render() draws, visited by name. Each records where the app
// really landed (view.name), whether it drew anything, and what it showed.
const screens = {};
const PARAMS = { house: 'hOpen', housenotes: 'hOpen', note: 'n1' };
async function visit(pg, name, param) {
  await go(pg, name, ...(param != null ? [param] : []));
  screens[name] = { at: await pg.ev(`view.name`), drawn: await pg.ev(`document.getElementById('app').innerText.trim().length`), html: await pg.ev(SEEN) };
}
for (const name of SCREENS.filter(n => n !== 'crew' && n !== 'crewlist')) await visit(p, name, PARAMS[name]);
const layers = {};   // sheets and full-screen layers the changed words live on
// Settings
await go(p, 'settings');
let txt = await p.ev(`document.getElementById('app').innerText`);
ok(txt.includes('Switching it in the calculator changes it here too.') && !txt.includes('You can switch per screen too.'), 'Settings, Measurements: the new line, not the old', txt.match(/Default for the calculator[^\n]*/)?.[0]);
ok(txt.includes('First steps, shown on To Do') && !txt.includes('Five first steps'), 'Settings, Checklist: "First steps, shown on…", not "Five first steps"', txt.match(/[A-Za-z]* ?first steps[^\n]*/i)?.[0]);
// New to-do
await go(p, 'todo');
await p.ev(`(()=>{ openTaskSheet(); return true; })()`); await sleep(300);
layers['New to-do sheet'] = await p.ev(SEEN);
ok((await p.ev(TEXT('#t-save'))) === 'Add to-do', 'New to-do: the button says "Add to-do"', await p.ev(TEXT('#t-save')));
await p.ev(`(()=>{ document.getElementById('t-text').value='Check the stair rail'; return true; })()`);
await p.tapSel('#t-save'); await sleep(250);
let tt = await toastText(p);
ok(tt === 'To-do added', 'its toast says "To-do added"', tt);
ok(await p.ev(`tasks.some(t=>t.text==='Check the stair rail')`), 'and the to-do was added');
// Project page
await go(p, 'house', 'hOpen');
const attrs = sel => p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); return e? {role:e.getAttribute('role'), label:e.getAttribute('aria-label')} : null; })()`);
let a = await attrs('#app [data-del-photo]');
ok(a && a.label === 'Delete photo', 'the × on a photo is labelled "Delete photo"', a);
a = await attrs('#app [data-edit-cover]');
ok(a && a.role === 'button' && a.label === 'Choose and crop the cover photo', 'the cover picture: role="button", "Choose and crop the cover photo"', a);
a = await attrs('#app [data-open-cat-picker]');
ok(a && a.role === 'button' && a.label === 'Move to another category', 'the category emoji: role="button", "Move to another category"', a);
// Camera's first-time screen
await p.ev(`(()=>{ settings.camIntroSeen=false; return true; })()`);
await p.tapSel('#app [data-open-camera]');
await waitFor(p, `!!document.querySelector('#camera [data-cam-allow]')`, 4000);
const cam = await p.ev(`document.getElementById('camera').innerText`);
layers['Camera, first time'] = await p.ev(SEEN);
ok(cam.includes("Photos are taken inside the app rather than by handing you to the phone's camera app."), 'Camera intro opens "Photos are taken inside the app rather than by handing you to the phone\'s camera app."', cam.slice(0, 200));
ok(cam.includes('Taking it here means it is saved within milliseconds, and encrypted if the project is protected. There is no moment where it can go missing.'), 'and says "saved within milliseconds, and encrypted if the project is protected…"');
ok(!cam.includes('For a protected project the photo') && !cam.includes('encrypted and saved within milliseconds'), 'the old two sentences are gone');
await p.tapSel('#camera [data-cam-close]'); await sleep(300);
// A protected project, unlocked: the lock icon.
p.answer = true;
await p.ev(`(async()=>{ const salt=b64FromBytes(crypto.getRandomValues(new Uint8Array(16)));
  _vaultKey=await vaultDeriveKey('correct horse battery', salt); const verifier=await vaultSealText(VAULT_VERIFIER_TEXT);
  settings.vault={ salt, verifier, migration:null }; persist.settings(); await vaultEnsureEnvelopeKeys(); return true; })()`);
await p.ev(`vaultProtectOn('hLock').then(()=>true)`);
await waitFor(p, `houseById('hLock').protected===true && !settings.vault.migration && !document.getElementById('vault-busy')`, 15000);
await stopTour(p); await sleep(2100);
await go(p, 'house', 'hLock'); layers['protected project, unlocked'] = await p.ev(SEEN);
a = await attrs('#app [data-vault-lock-now]');
ok(a && a.label === 'Lock all protected projects', 'the lock icon is labelled "Lock all protected projects"', a);
await p.tapSel('#app [data-vault-lock-now]'); await sleep(250);
tt = await toastText(p);
ok(tt === 'Protected projects locked', 'its toast says "Protected projects locked"', tt);
ok(await p.ev(`!vaultUnlocked()`), 'and the vault is locked');
ok(p.errors.length === 0, 'no page errors on the walk', p.errors);
await closePage(p);
// The crew screens, with a real crew list on the phone.
p = await boot(NEW);
await visit(p, 'crew');
const crewKey = await loadCrewList(p);
ok(!!crewKey, 'a crew list arrived by link and was added', crewKey);
if (crewKey) await visit(p, 'crewlist', crewKey);
const crewText = await p.ev(`document.getElementById('app').innerText`);
ok(/Task 1: hang door/.test(crewText), 'the crew list screen shows its tasks', crewText.slice(0, 160));
ok(p.errors.length === 0, 'no page errors on the crew screens', p.errors);
await closePage(p);

console.log('\n[6] no placeholder text on any screen');
for (const name of SCREENS) {
  const sc = screens[name];
  ok(!!sc && sc.at === name && sc.drawn > 0 && placeholdersIn(sc.html).length === 0,
    `${name}: visited, drawn, no placeholder`, sc ? { at: sc.at, drawn: sc.drawn, placeholders: placeholdersIn(sc.html) } : 'not visited');
}
const allSeen = Object.fromEntries(Object.entries(screens).map(([k, v]) => [k, v.html]));
for (const [k, s] of Object.entries(layers)) allSeen[k] = s;
r = await judgeSupport(NEW);
for (const [k, s] of Object.entries(r.seen)) allSeen['Support & Backup, ' + k] = s;
await closePage(r.p);
const extra = Object.keys(allSeen).filter(k => !SCREENS.includes(k));
const hits = extra.map(k => [k, placeholdersIn(allSeen[k])]).filter(([, h]) => h.length);
ok(hits.length === 0, `no placeholder on the sheets, layers and payment tabs either: ${extra.join(', ')}`, hits);
// And the old words appear on none of them.
const OLD = ['Add to today', 'Added to Today', 'Remove photo', 'Lock this project now', 'switch per screen', 'Five first steps', 'encrypted and saved within'];
const oldHits = Object.entries(allSeen).map(([k, s]) => [k, OLD.filter(o => s.includes(o))]).filter(([, h]) => h.length);
ok(oldHits.length === 0, 'none of them carries an old wording', oldHits);

console.log(`\n[7] the build before the fix (${OLD_REF}) and the mutants fail`);
r = await judgeSupport(`${ORIGIN}/old.html`); v = supportVerdict(r);
ok(!v.filter && !v.address && !v.note, 'the old build fails all three: five tabs, no address, a placeholder showing', { tabs: r.tabs, shown: r.shown });
await closePage(r.p);
const expectFail = { address: 'address', filter: 'filter', note: 'note' };
for (const [name, why] of Object.entries(MUTANTS)) {
  r = await judgeSupport(`${ORIGIN}/m-${name}.html`); v = supportVerdict(r);
  ok(!v[expectFail[name]], `mutant ${name} (${why}) fails the gate`, { tabs: r.tabs, shown: r.shown, copied: r.copied, pricing: r.pricing });
  await closePage(r.p);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED:\n  ' + failures.join('\n  ')); process.exit(1); }
process.exit(0);
