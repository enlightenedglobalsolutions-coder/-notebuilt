// test_look2_details.mjs — real-browser gate for th_nb_look2_details (the new
// look, stage 2 of 7: tape dividers, the tab bar, the brass add button, the
// messages at the bottom, paper grain and the seal).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the
// harness of test_look1_themes.mjs, with test_report_sent.mjs's 30 s limit on
// every DevTools call.
// Usage: node test_look2_details.mjs <dir with the NEW index.html> [old git ref, default 685939a]
//   CHROME=/path/to/chrome overrides the Mac default. SHOW=1 also prints what
//   each mutant was caught by.
//
// Serves, on ONE origin so they share storage the way an installed phone does
// across an update:
//   /index.html      the build under test
//   /old.html        the live build before this stage, read out of git: where
//                    everything this stage doesn't touch must still be
//   /m-<name>.html   mutants: each puts one guarded mistake back
// Every scenario takes a url and returns what is wrong with that build, so the
// mutants go through the same checks as the build. An empty list is a pass.
// What a person sees is read off the painted screen where the stylesheet alone
// can't prove it: the tape's marks, the mark over the open tab, Day's rim.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, copyFileSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
const OLD_REF = process.argv[3] || '685939a';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8796, DBG = 9366;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`, OLD = `${ORIGIN}/old.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 1100) : ''); }
}

// ---------- the builds ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
if (!html.includes('NB_LOOK2')) { console.error('ABORT: the build under test has no stage 2'); process.exit(2); }
let oldHtml;
try { oldHtml = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
catch (e) { console.error(`ABORT: cannot read ${OLD_REF}:index.html from git`); process.exit(2); }
if (oldHtml.includes('NB_LOOK2')) { console.error(`ABORT: ${OLD_REF} already has stage 2; give the ref before it`); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-look2-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
writeFileSync(join(serveDir, 'old.html'), oldHtml);
if (existsSync(join(SRC, 'sample'))) cpSync(join(SRC, 'sample'), join(serveDir, 'sample'), { recursive: true });
const mutate = (name, from, to) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, () => to));
};
// Day's tile at the strength the canvas drew it: black at 10%.
const crc32 = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
const DAY_TILE = html.match(/--grain-day:url\(data:image\/png;base64,([A-Za-z0-9+/=]+)\)/)[1];
const heavy = (() => { const b = Buffer.from(DAY_TILE, 'base64'), i = b.indexOf('tRNS'), n = b.readUInt32BE(i - 4);
  b[i + 4 + n - 1] = 26; b.writeUInt32BE(crc32(b.subarray(i, i + 4 + n)), i + 4 + n); return b.toString('base64'); })();
mutate('thinrule', '.sec-head .rule{flex:1;height:9px;', '.sec-head .rule{flex:1;height:1px;');
mutate('centred', 'display:flex;align-items:baseline;gap:10px;margin:18px 0 10px;', 'display:flex;align-items:center;gap:10px;margin:18px 0 10px;');
mutate('platemark', 'margin-left:-13px;border-radius:0 0 3px 3px;background:var(--brass)}', 'margin-left:-13px;border-radius:0 0 3px 3px;background:var(--brass-fill)}');
mutate('unsaid', `\${active===n?' aria-current="page"':''}`, '');
mutate('gesture', 'padding-bottom:max(8px,var(--safe-b));\n    display:flex;', 'padding-bottom:8px;\n    display:flex;');
mutate('highbutton', 'bottom:calc(var(--bar) + 16px + var(--lift));', 'bottom:calc(var(--bar) + 66px + var(--lift));');
mutate('norim', '\n      --add-shadow:inset 0 0 0 1.5px #855E11,', '\n      --add-shadow:');
mutate('overbar', '  #backup-banner{\n    position:fixed;left:12px;right:12px;bottom:calc(var(--bar) + 10px);', '  #backup-banner{\n    position:fixed;left:12px;right:12px;bottom:calc(var(--safe-b) + 14px);');
mutate('nolift', "if(tall) root.setProperty('--lift',(tall+10)+'px'); else root.removeProperty('--lift');", 'void root;');
mutate('unwatched', 'if(_nbSizes && !_nbSized.has(m)){ _nbSized.add(m); _nbSizes.observe(m); }', '');
mutate('updatelow', '  #egs-update{bottom:calc(var(--bar) + 10px)!important}\n', '');
mutate('updatekeys', '  #egs-update{z-index:40!important}\n', '');
mutate('gridgone', ':root[data-grain="off"]:not([data-theme="blueprint"]){--ground-art:none}', ':root[data-grain="off"]{--ground-art:none}');
mutate('firstframe', "  try{if(localStorage.getItem('notebuilt.grain')==='off')document.documentElement.setAttribute('data-grain','off');}catch(e){}\n", '');
mutate('bootwrite', "const NB_GRAIN_KEY='notebuilt.grain';", "const NB_GRAIN_KEY='notebuilt.grain'; try{ localStorage.setItem('notebuilt.grain','on'); }catch(e){}");
mutate('heavy', DAY_TILE, heavy);
mutate('longday', '  @media (max-width:379px){.nb-day{display:none}.nb-day-s{display:inline}}\n', '');
mutate('tallseal', 'width:20px;height:20px;margin:-2.5px 0 -1.5px}', 'width:20px;height:20px}');

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-look2-'));
const root = typeof process.getuid === 'function' && process.getuid() === 0;
const chrome = spawn(CHROME, ['--headless=new', ...(root ? ['--no-sandbox'] : []), `--remote-debugging-port=${DBG}`, `--remote-debugging-address=${HOST}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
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
// A call that runs out is NOT a failed check and never a caught mutant: it
// stops the whole run with exit 3, naming the call and where it was.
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
process.on('unhandledRejection', e => { console.error('STOPPED: ' + (e && e.message)); cleanup(); process.exit(e instanceof CdpTimeout ? 3 : 1); });

// Before the page's first script: note, in order, when <body> arrives and when
// data-grain is set, so "the first frame is right" is a fact and not a hope.
const WATCH = `(()=>{ window.__log=[]; new MutationObserver(l=>l.forEach(m=>{
    if(m.type==='attributes') window.__log.push('grain:'+document.documentElement.getAttribute('data-grain'));
    else for(const n of m.addedNodes) if(n.nodeName==='BODY') window.__log.push('body'); }))
  .observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-grain']}); })()`;
// "Today" on a day of our choosing. Date.now() stays real: timers use it.
const onDay = ([y, m, d]) => `(()=>{ const R=Date; window.Date=class extends R{ constructor(...a){ if(a.length) super(...a); else super(${y},${m - 1},${d},9,30,0); } }; })()`;
const OPEN = new Set();
async function openPage(url, { w = 390, h = 844, phone = 'dark', day = [2026, 5, 4], inset = 0 } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const p = { targetId, sessionId, w, h, errors: [], requests: [] }; OPEN.add(p);
  p.send = (m, pa) => send(m, pa, sessionId);
  const hd = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') p.send('Page.handleJavaScriptDialog', { accept: true }).catch(keepHang);
    if (m.method === 'Runtime.exceptionThrown') p.errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
    if (m.method === 'Network.requestWillBeSent') p.requests.push(m.params.request.url);
  };
  handlers.add(hd); p.detach = () => handlers.delete(hd);
  await p.send('Page.enable'); await p.send('Runtime.enable'); await p.send('Network.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: onDay(day) });
  await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 3, mobile: true });
  if (inset) await p.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: inset, bottomMax: inset } });
  p.phone = v => p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] });
  await p.phone(phone);
  p.ev = async expr => {
    const r = await p.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await p.send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && typeof navState==="function"`)) break; } catch (e) { keepHang(e); } await sleep(100); }
  await p.ev(`document.fonts.ready.then(()=>true)`); await sleep(120);
  p.tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(80); };
  // A real tap, and only if the thing itself is what a finger would land on.
  p.tapSel = async sel => {
    const c = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; let b=e.getBoundingClientRect();
      if(b.top<0||b.bottom>innerHeight-90){ if(!e.closest('#nav,#fab')) e.scrollIntoView({block:'center'}); b=e.getBoundingClientRect(); }
      const x=b.left+b.width/2, y=b.top+b.height/2, h=document.elementFromPoint(x,y); return {x,y,hit:!!h&&(h===e||e.contains(h))}; })()`);
    if (!c) throw new Error('nothing to tap at ' + sel); if (!c.hit) throw new Error('something covers ' + sel);
    await p.tap(c.x, c.y);
  };
  // A piece of the painted screen, handed to a function that runs in the page:
  // at(x,y) is the colour at a point in CSS px from the piece's top left.
  p.paint = async (sel, fn) => {
    const clip = await p.ev(`(()=>{ document.getAnimations().forEach(a=>{ try{ a.finish(); }catch(e){} }); const b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return {x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height,scale:1}; })()`);
    const { data } = await p.send('Page.captureScreenshot', { format: 'png', clip });
    return p.ev(`(async()=>{ const im=new Image(); im.src='data:image/png;base64,${data}'; await im.decode(); const c=document.createElement('canvas'); c.width=im.width; c.height=im.height; const x=c.getContext('2d'); x.drawImage(im,0,0);
      const D=x.getImageData(0,0,c.width,c.height).data, S=im.width/${clip.width}, W=${clip.width}, H=${clip.height};
      const at=(px,py)=>{ const i=(Math.min(c.height-1,Math.max(0,Math.floor(py*S)))*c.width+Math.min(c.width-1,Math.max(0,Math.floor(px*S))))*4; return [D[i],D[i+1],D[i+2]]; };
      ${COLOUR} return (${fn})(at,W,H); })()`);
  };
  return p;
}
async function closePage(p) { OPEN.delete(p); p.detach(); try { await send('Target.closeTarget', { targetId: p.targetId }); } catch (e) { keepHang(e); } await sleep(100); }
const waitFor = async (p, expr, ms = 6000) => { for (let i = 0; i < ms / 50; i++) { try { if (await p.ev(expr)) return true; } catch (e) { keepHang(e); } await sleep(50); } return false; };

// ---------- colour, in the page ----------
const COLOUR = `const f=v=>{ v/=255; return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4); }, L=c=>.2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);
  const R=(a,b)=>{ const x=L(a), y=L(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };
  const P=c=>{ if(c[0]==='#'){ const n=parseInt(c.slice(1),16); return [n>>16&255,n>>8&255,n&255,1]; } const m=(c.match(/[\\d.]+/g)||[0,0,0,0]).map(Number); return m.length>3?m:[m[0],m[1],m[2],1]; };
  const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1), near=(a,b,t)=>Math.max(...[0,1,2].map(i=>Math.abs(a[i]-b[i])))<=(t||10);
  const tok=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();`;

// ---------- the data ----------
const T0 = 1790000000000;
const house = (id, name, x = {}) => ({ id, name, category: 'construction', address: '', status: 'active', jobType: 'trim', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2, ...x });
const task = (id, text, status, houseId = null) => ({ id, text, status, houseId, createdAt: T0, updatedAt: T0, doneAt: status === 'done' ? T0 : null, dueDate: null });
const note = (id, title, x = {}) => ({ id, title, body: 'Ten lengths of casing', houseId: null, important: false, createdAt: T0, updatedAt: T0, ...x });
const SEED = {
  'notebuilt.houses': [house('hA', 'Alder Job', { address: '12 Alder Cres', notes: 'Gate code on file', specs: [{ id: 's1', category: 'Paint', room: 'Hall', label: 'Walls', value: 'OC-17', note: 'Two coats' }] }),
    house('hB', 'Birch Job', { status: 'quoting', category: 'personal' }), ...['Cedar', 'Dogwood', 'Elm', 'Fir'].map((n, i) => house('hC' + i, n + ' Job'))],
  'notebuilt.tasks': [task('t1', 'Hang doors', 'todo', 'hA'), task('t2', 'Case the openings', 'doing', 'hA'), ...[...Array(9)].map((_, i) => task('t3' + i, 'Order hinges, box ' + (i + 1), 'todo')), task('t4', 'Sand the sill', 'done', 'hB'), task('t5', 'Prime the closet', 'done', 'hB')],
  'notebuilt.notes': [note('n1', 'Tile', { houseId: 'hA', important: true }), ...[...Array(11)].map((_, i) => note('n2' + i, 'Supplier ' + (i + 1)))],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2, camIntroSeen: true },
  'notebuilt.guideNoticeSeen': '1', 'notebuilt.installPromptDismissed': '1',
  'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 7 * 86400000),
  'notebuilt.tour': { v: 1, firstRun: false, done: true, check: 'off', seen: ['2026-10-projects-on-todo', '2026-10-getting-started'] },
};
async function boot(url, { theme = null, grain = null, seed = SEED, prep = null, ...opts } = {}) {
  let p = await openPage(NEW, opts);
  await p.ev(`(async()=>{ localStorage.clear();
    for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
    const s=${JSON.stringify(seed)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v));
    ${theme === null ? '' : `localStorage.setItem('notebuilt.theme', ${JSON.stringify(theme)});`} ${grain === null ? '' : `localStorage.setItem('notebuilt.grain', ${JSON.stringify(grain)});`} return true; })()`);
  if (prep) await p.ev(prep);
  await closePage(p);
  return openPage(url, opts);
}
const go = async (p, name, param = null) => { await p.ev(`(()=>{ go(${JSON.stringify(name)}, ${JSON.stringify(param)}); scrollTo(0,0); return true; })()`); await sleep(90); };
const toEnd = async p => { await p.ev(`scrollTo(0, document.documentElement.scrollHeight); true`); await sleep(120); };
const TABS = ['todo', 'houses', 'calc', 'notes', 'settings'];
const INNER = [['house', 'hA'], ['housenotes', 'hA'], ['note', 'n1'], ['search'], ['privacy'], ['support'], ['crew']];
const VIEWS = [...TABS.map(t => [t]), ...INNER];
const THEMES = ['dark', 'light', 'blueprint'], SAY = { dark: 'Night', light: 'Day', blueprint: 'Blueprint' };
// Runs a scenario with its pages closed behind it, whatever happens in it.
async function scen(what, fn) {
  CURRENT = what;
  try { return await fn(); }
  catch (e) { keepHang(e); return ['threw: ' + e.message]; }
  finally { for (const p of [...OPEN]) await closePage(p); }
}

// ======================================================================
// the scenarios: each returns a list of what is wrong
// ======================================================================
const UP = `const up=s=>{ const e=typeof s==='string'?document.querySelector(s):s; if(!e||!e.getClientRects().length) return null; const b=e.getBoundingClientRect(); return {lo:innerHeight-b.bottom, hi:innerHeight-b.top, l:b.left, r:b.right, w:b.width, h:b.height}; };
  const hits=e=>{ const b=e.getBoundingClientRect(), h=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2); return !!h&&(h===e||e.contains(h)); };
  const cross=(a,b)=>!!a&&!!b&&a.l<b.r-.5&&b.l<a.r-.5&&a.lo<b.hi-.5&&b.lo<a.hi-.5;`;

const tape = async (url, theme) => {
  const bad = [], p = await boot(url, { theme });
  for (const v of VIEWS) {
    await go(p, ...v);
    bad.push(...(await p.ev(`(()=>{ const out=[]; for(const r of document.querySelectorAll('#app .sec-head .rule')){
        const lab=r.parentElement.querySelector('.label'), t=document.createElement('span'); t.style.cssText='display:inline-block;width:0;height:0'; lab.appendChild(t); const base=t.getBoundingClientRect().bottom; t.remove();
        const b=r.getBoundingClientRect(), c=getComputedStyle(r); if(Math.abs(b.height-9)>.1) out.push('height '+b.height); if(Math.abs(b.bottom-base)>.6) out.push('stands '+(b.bottom-base).toFixed(1)+' px off the label\\'s line');
        if(c.backgroundSize!=='100% 9px, 100% 1px, 100% 4px') out.push('layers '+c.backgroundSize); if(r.childNodes.length) out.push('not empty'); }
      return [...new Set(out)]; })()`)).map(x => v[0] + ': ' + x));
  }
  await go(p, 'todo'); await p.ev(`document.querySelectorAll('#app .sec-head .rule')[2].id='t-rule'; true`);
  bad.push(...await p.paint('#t-rule', `(at,W,H)=>{ const out=[], brass=P(tok('--brass')), marks=[], ticks=[];
    for(let x=0;x<W-1;x++){ if(near(at(x+.5,1.5),brass,14)) marks.push(x); if(R(at(x+.5,H-2.5),at(x+4.5,H-2.5))>1.25&&x%8===0) ticks.push(x); }
    const want=[]; for(let x=0;x<W-1;x+=64) want.push(x); if(marks.join()!==want.join()) out.push('brass marks at '+marks+', wanted '+want);
    if(ticks.length!==Math.floor((W-2)/8)+1) out.push(ticks.length+' marks along '+W+' px'); return out; }`));
  return bad;
};

// The canvas's own five, line for line.
const CANVAS_ICONS = {
  todo: '<rect x="3.5" y="4.5" width="17" height="16" rx="2"></rect><path d="M8 2.5v4M16 2.5v4M3.5 9.5h17M9 14.5l2 2 4-4"></path>',
  houses: '<path d="M3.5 10.5L12 3.5l8.5 7V20a.5.5 0 0 1-.5.5h-5v-6h-6v6H4a.5.5 0 0 1-.5-.5z"></path>',
  calc: '<rect x="5" y="2.5" width="14" height="19" rx="2"></rect><rect x="8" y="5.5" width="8" height="4" rx=".5"></rect><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"></path>',
  notes: '<path d="M6 2.5h8.5l4 4v15H6z"></path><path d="M14.5 2.5v4h4M9 11h6.5M9 14.5h6.5M9 18h4"></path>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"></path><circle cx="16" cy="7" r="2"></circle><circle cx="10" cy="17" r="2"></circle>',
};
const bar = async (url, theme, { inset = 0, w = 390 } = {}) => {
  const bad = [], p = await boot(url, { theme, inset, w }), tall = 64 + Math.max(8, inset);
  const seen = await p.ev(`(()=>{ const r={}; for(const b of document.querySelectorAll('#nav [data-nav]')) r[b.dataset.nav]=b.querySelector('svg').innerHTML; return r; })()`);
  for (const t of TABS) if (seen[t] !== CANVAS_ICONS[t]) bad.push(`${t}: not the canvas's icon`);
  for (const t of [...TABS.slice(1), 'todo']) {
    await p.tapSel(`#nav [data-nav="${t}"]`); await sleep(90);
    bad.push(...(await p.ev(`(()=>{ ${UP} ${COLOUR} const out=[], n=up('#nav'), bs=[...document.querySelectorAll('#nav [data-nav]')], cs=getComputedStyle(document.querySelector('#nav'));
      if(view.name!==${JSON.stringify(t)}) out.push('a tap did not open it'); if(Math.abs(n.h-${tall})>.1||n.lo!==0||n.w!==innerWidth) out.push('bar '+JSON.stringify(n));
      if(P(cs.backgroundColor)[3]!==1) out.push('see-through'); if(bs.length!==5) out.push(bs.length+' tabs');
      for(const b of bs){ const u=up(b), l=up(b.querySelector('span')), on=b.dataset.nav===${JSON.stringify(t)}, c=getComputedStyle(b), m=getComputedStyle(b,'::before');
        if(u.w<44||u.h<44) out.push(b.dataset.nav+' too small to tap'); if(l.lo<${inset}) out.push(b.dataset.nav+' label is in the gesture area');
        if((b.getAttribute('aria-current')==='page')!==on) out.push(b.dataset.nav+' aria-current'); if((m.content!=='none')!==on) out.push(b.dataset.nav+' mark');
        if(c.fontSize!=='11px'||c.fontWeight!=='500') out.push('label '+c.fontSize+' '+c.fontWeight);
        if(R(P(c.color),P(cs.backgroundColor))<4.5) out.push(b.dataset.nav+' label '+R(P(c.color),P(cs.backgroundColor)).toFixed(2)); }
      return out; })()`)).map(x => t + ': ' + x));
  }
  await p.ev(`document.querySelector('#nav .active').id='t-tab'; true`);
  bad.push(...await p.paint('#t-tab', `(at,W,H)=>{ const g=at(3,H/2), run=[]; for(let x=0;x<W;x+=.5) if(R(at(x,1),g)>=3) run.push(x);
    const out=[]; if(!run.length) return ['the mark is under 3:1 on the bar']; const l=run[0], r=run[run.length-1]+.5;
    if(Math.abs(r-l-26)>1.1||Math.abs((l+r)/2-W/2)>.8) out.push('mark from '+l+' to '+r+' of '+W); if(R(at(W/2,2.5),g)<3||R(at(W/2,4),g)>1.3) out.push('mark is not 3 px deep'); return out; }`));
  return bad;
};

const addButton = async (url, theme, { inset = 0, widths = [320, 360, 390, 412] } = {}) => {
  const bad = [], tall = 64 + Math.max(8, inset);
  for (const w of widths) {
    const p = await boot(url, { theme, w, h: w < 390 ? 740 : 844, inset });
    for (const [v, opens] of [['todo', `!!document.getElementById('t-text')`], ['houses', `!!document.querySelector('#modal-root .sheet')`], ['notes', `view.name==='note'&&view.param==='new'`]]) {
      await go(p, v); await toEnd(p);
      bad.push(...(await p.ev(`(()=>{ ${UP} const out=[], f=up('#fab'), n=up('#nav'); if(!f) return ['no button'];
        if(Math.abs(f.w-60)>.1||Math.abs(f.h-60)>.1||getComputedStyle(document.querySelector('#fab')).borderRadius!=='50%') out.push('not a 60 px circle'); if(Math.abs(innerWidth-f.r-16)>.1) out.push((innerWidth-f.r)+' px from the edge');
        if(Math.abs(f.lo-n.hi-16)>.6||Math.abs(n.h-${tall})>.1) out.push((f.lo-n.hi)+' px above a '+n.h+' px bar');
        if(document.documentElement.scrollHeight<=innerHeight+40) out.push('the list is too short to prove anything');
        for(const e of document.querySelectorAll('#app .card,#app button')) if(cross(f,up(e))) out.push('covers '+(e.innerText.trim().slice(0,16)||e.className)); return out; })()`)).map(x => `${w} px, ${v}: ${x}`));
      if (w === widths[0]) { await p.tapSel('#fab'); if (!(await waitFor(p, opens, 1500))) bad.push(`${v}: a tap opened nothing`); await p.ev(`closeSheet(); true`); }
    }
    if (w === widths[0]) for (const v of VIEWS.filter(v => !['todo', 'houses', 'notes'].includes(v[0]))) { await go(p, ...v); if (await p.ev(`!document.getElementById('fab').classList.contains('hidden')`)) bad.push(`${v[0]}: the button shows here`); }
    if (w === widths[widths.length - 1]) {
      await go(p, 'notes'); await p.ev(`document.querySelectorAll('#app .card').forEach(e=>e.remove()); true`);      // bare ground behind it
      bad.push(...await p.paint('#fab', `(at,W,H)=>{ const out=[], g=P(tok('--ink')), edge=Math.max(R(at(1,H/2),g),R(at(1.4,H/2),g)); if(edge<3) out.push('its edge is '+edge.toFixed(2)+':1 on the page');
        const plus=at(W/2,H/2), metal=[[18,18],[42,18],[18,42],[42,42]].map(q=>R(plus,at(q[0],q[1]))); if(Math.min(...metal)<4.5) out.push('the plus is '+Math.min(...metal).toFixed(2)+':1'); return out; }`));
    }
    await closePage(p);
  }
  return bad;
};

// The update message is drawn by a function nobody outside can call, so it is
// built here from that function's own two lines, read out of the build.
const UPD = { css: html.match(/b\.id='egs-update';\s*b\.style\.cssText='([^']+)'/)[1], inner: html.match(/b\.innerHTML='(<span style="flex:1">A new version is ready\.[^']+)'/)[1] };
const UPDATE = `(()=>{ const b=document.createElement('div'); b.id='egs-update'; b.style.cssText=${JSON.stringify(UPD.css)}; b.innerHTML=${JSON.stringify(UPD.inner)}; document.body.appendChild(b); })()`;
const MESSAGES = {
  'add to home screen, Android': [`installPromptShown=false; showInstallBanner('android')`, '#install-banner'], 'add to home screen, iPhone': [`installPromptShown=false; showInstallBanner('ios')`, '#install-banner'],
  'back up, never': [`showDataSafetyBanner(true,false)`, '#backup-banner'], 'back up, never and not protected': [`showDataSafetyBanner(true,true)`, '#backup-banner'],
  'back up, a while': [`showDataSafetyBanner(false,false)`, '#backup-banner'], 'back up, a while and not protected': [`showDataSafetyBanner(false,true)`, '#backup-banner'],
  'a new version': [UPDATE, '#egs-update'],
};
const CLEAR = `document.querySelectorAll('#install-banner,#backup-banner,#egs-update').forEach(e=>e.remove())`;
const settled = p => p.ev(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{ document.getAnimations().forEach(a=>{ try{ a.finish(); }catch(e){} }); r(true); })))`);
const messages = async (url, { widths = [320, 360, 390, 412], which = Object.keys(MESSAGES), inset = 0 } = {}) => {
  const bad = [];
  for (const w of widths) {
    const p = await boot(url, { theme: 'dark', w, h: w < 390 ? 740 : 844, inset });
    const rest = JSON.stringify(await p.ev(`(()=>{ ${UP} return [up('#fab'),getComputedStyle(document.getElementById('app')).paddingBottom]; })()`));
    for (const m of which) {
      const [show, sel] = MESSAGES[m];
      await p.ev(`(()=>{ ${CLEAR}; scrollTo(0,0); ${show}; return true; })()`); await sleep(60); await settled(p);
      const look = async () => (await p.ev(`(()=>{ ${UP} toast('Saved to the project'); const t=document.getElementById('toast'); t.style.transition='none'; const out=[], b=up(${JSON.stringify(sel)}), f=up('#fab'), n=up('#nav'), o=up(t);
        const tabs=[...document.querySelectorAll('#nav [data-nav]')].filter(hits).length; if(tabs!==5) out.push(tabs+' of 5 tabs can be tapped');
        if(Math.abs(b.lo-n.hi-10)>1) out.push('it sits '+(b.lo-n.hi).toFixed(1)+' px above the bar'); if(cross(b,f)) out.push('it covers the add button'); if(Math.abs(f.lo-b.hi-16)>1.1) out.push('the add button is '+(f.lo-b.hi).toFixed(1)+' px above it');
        if(cross(o,b)||cross(o,f)) out.push('the toast lands on something'); if(!hits(document.getElementById('fab'))) out.push('the add button can\\'t be tapped'); return out; })()`));
      bad.push(...(await look()).map(x => `${w} px, ${m}: ${x}`));
      await toEnd(p);
      bad.push(...(await p.ev(`(()=>{ ${UP} const c=up([...document.querySelectorAll('#app .card')].pop()), f=up('#fab'); return c.lo>=f.hi-.5?[]:['the last card stops '+(f.hi-c.lo).toFixed(1)+' px short of clear']; })()`)).map(x => `${w} px, ${m}: ${x}`));
      if (sel === '#egs-update') {        // its button changes its words while the vault is open: the rest must follow
        await p.ev(`document.getElementById('egs-upd-btn').textContent='Will apply once the vault locks'; scrollTo(0,0); true`); await sleep(60); await settled(p);
        bad.push(...(await look()).map(x => `${w} px, ${m}, waiting on the vault: ${x}`));
      }
    }
    if (which.length > 2) {
      await p.ev(`(()=>{ ${CLEAR}; scrollTo(0,0); showDataSafetyBanner(true,true); ${UPDATE}; return true; })()`); await sleep(60); await settled(p);
      if (await p.ev(`(()=>{ ${UP} const f=up('#fab'); return ['#backup-banner','#egs-update'].some(s=>cross(up(s),f)); })()`)) bad.push(`${w} px: two at once cover the add button`);
      await p.ev(`(()=>{ ${CLEAR}; showDataSafetyBanner(true,true); return true; })()`); await sleep(60); await p.tapSel('#backup-x'); await sleep(60); await settled(p);
      if (JSON.stringify(await p.ev(`(()=>{ ${UP} return [up('#fab'),getComputedStyle(document.getElementById('app')).paddingBottom]; })()`)) !== rest || await p.ev(`document.documentElement.style.length!==0`)) bad.push(`${w} px: closed, but not everything went back`);
      await p.ev(`(()=>{ showDataSafetyBanner(true,true); return true; })()`); await sleep(60);
      await p.ev(`document.documentElement.classList.add('egs-tour-on'); true`); await sleep(80); await settled(p);
      if (JSON.stringify(await p.ev(`(()=>{ ${UP} return [up('#fab'),getComputedStyle(document.getElementById('app')).paddingBottom]; })()`)) !== rest) bad.push(`${w} px: the walkthrough stood it aside, but the add button stayed up`);
    }
    await closePage(p);
  }
  return bad;
};
// The update message can stay up all session (th_nb_quiet_update), so it sits
// under the PIN screen and the full-screen layers and covers no key or button.
const PIN = `(async()=>{ const s=JSON.parse(localStorage.getItem('notebuilt.settings')); s.pinSalt=randSalt(); s.pinHash=await sha('1234'+s.pinSalt); localStorage.setItem('notebuilt.settings',JSON.stringify(s)); return true; })()`;
const overLayers = async url => {
  const bad = [], under = `(()=>{ const m=document.getElementById('egs-update'), b=m.getBoundingClientRect(), h=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2); return !b.height?['the message is gone']:h&&m.contains(h)?['the message is on top']:[]; })()`;
  for (const [w, h] of [[360, 740], [390, 844]]) {
    let p = await boot(url, { theme: 'dark', w, h, prep: PIN }); await waitFor(p, `!document.getElementById('lock').classList.contains('hidden')`);
    await p.ev(`${UPDATE}; true`); await sleep(80);
    bad.push(...(await p.ev(`(()=>{ ${UP} const k=[...document.querySelectorAll('#lock .keypad [data-k]')]; const c=k.filter(b=>!hits(b)).length; return k.length<11?['no keypad']:c?[c+' PIN keys are covered']:[]; })()`)).map(x => `${w} px, PIN screen: ${x}`));
    bad.push(...(await p.ev(under)).map(x => `${w} px, PIN screen: ${x}`)); await closePage(p);
  }
  const p = await boot(url, { theme: 'dark' }); await p.ev(`${UPDATE}; true`);
  for (const id of ['viewer', 'annotate', 'vault', 'camera']) { await p.ev(`document.getElementById('${id}').classList.remove('hidden'); true`); await sleep(40); bad.push(...(await p.ev(under)).map(x => `over #${id}: ${x}`)); await p.ev(`document.getElementById('${id}').classList.add('hidden'); true`); }
  return bad;
};

const ART = `(e=>{ const i=getComputedStyle(e).backgroundImage, n=getComputedStyle(document.documentElement); const u=t=>n.getPropertyValue(t).trim().replace(/^url\\("?|"?\\)$/g,''); const v=i.replace(/^url\\("?|"?\\)$/g,'');
  return i==='none'?'none':i.startsWith('linear-gradient')?'grid':v===u('--grain-night')?'night':v===u('--grain-day')?'day':'something else'; })`;
const ground = p => p.ev(`${ART}(document.body)`);
const grain = async (url, { quick = false } = {}) => {
  const bad = [], want = { dark: 'night', light: 'day', blueprint: 'grid' };
  const expect = async (o, saw, what) => { const p = await boot(url, o), g = await ground(p);
    if (g !== saw) bad.push(`${what}: ${g} on the page, wanted ${saw}`);
    if (!quick) { for (const id of ['lock', 'vault']) { const a = await p.ev(`(()=>{ const e=document.getElementById('${id}'); e.classList.remove('hidden'); const r=${ART}(e); e.classList.add('hidden'); return r; })()`); if (a !== saw) bad.push(`${what}: ${a} on #${id}`); } }
    const kept = await p.ev(`localStorage.getItem('notebuilt.grain')`); if (kept !== (o.grain ?? null)) bad.push(`${what}: startup wrote ${kept}`);
    if (o.grain === 'off') { const log = await p.ev('window.__log'); if (log.indexOf('grain:off') < 0 || log.indexOf('grain:off') > log.indexOf('body')) bad.push(`${what}: not known before the first frame`); }
    if (p.errors.length) bad.push(`${what}: ${p.errors[0]}`); await closePage(p); };
  for (const phone of ['light', 'dark']) {
    for (const theme of THEMES) { if (!quick) await expect({ theme, phone }, want[theme], `${SAY[theme]} on a ${phone} phone`); await expect({ theme, phone, grain: 'off' }, theme === 'blueprint' ? 'grid' : 'none', `${SAY[theme]} on a ${phone} phone, switched off`); }
    if (!quick) await expect({ phone }, want[phone], `Auto on a ${phone} phone`); await expect({ phone, grain: 'off' }, 'none', `Auto on a ${phone} phone, switched off`);
  }
  if (quick) return bad;
  await expect({ theme: 'dark', grain: 'sepia' }, 'night', 'a value from somewhere else');
  // The switch itself, tapped.
  for (const w of [390, 320]) {
    const p = await boot(url, { theme: 'light', w }); await go(p, 'settings');
    const row = () => p.ev(`(()=>{ const c=document.querySelector('[data-grain-set]').closest('.card'), r=c.getBoundingClientRect(); return { line:c.querySelector('.muted').textContent, on:[...c.querySelectorAll('.on')].map(b=>b.dataset.grainSet).join(), pressed:[...c.querySelectorAll('[aria-pressed="true"]')].map(b=>b.dataset.grainSet).join(),
      group:(c.querySelector('[role="group"]')||document.body).getAttribute('aria-label'), toast:document.getElementById('toast').textContent, kept:localStorage.getItem('notebuilt.grain'), over:document.documentElement.scrollWidth>innerWidth||[...c.querySelectorAll('*')].some(e=>e.getBoundingClientRect().right>r.right+.5), text:c.querySelector('.muted').getBoundingClientRect().width }; })()`);
    let r = await row(); if (r.on !== 'on' || r.pressed !== 'on' || r.group !== 'Paper grain' || r.over || r.text < 110 || r.line !== 'A fine speckle on the page, in Day and Night.') bad.push(`${w} px, the row: ${JSON.stringify(r)}`);
    await p.tapSel('[data-grain-set="off"]'); r = await row(); if (r.on !== 'off' || r.pressed !== 'off' || r.kept !== 'off' || r.toast !== 'Paper grain: Off' || await ground(p) !== 'none') bad.push(`${w} px, tapped off: ${JSON.stringify(r)}`);
    await p.ev(`nbSetTheme('dark'); render(); true`); if (await ground(p) !== 'none') bad.push(`${w} px: a change of theme brought it back`);
    await p.ev(`nbSetTheme('blueprint'); render(); true`); r = await row(); if (await ground(p) !== 'grid' || r.line !== 'For Day and Night. Blueprint has its grid instead.' || r.on !== 'off') bad.push(`${w} px, Blueprint: ${JSON.stringify(r)}`);
    await p.ev(`nbSetTheme('dark'); render(); true`); await p.tapSel('[data-grain-set="on"]'); r = await row(); if (r.on !== 'on' || r.kept !== 'on' || r.toast !== 'Paper grain: On' || await ground(p) !== 'night') bad.push(`${w} px, tapped on: ${JSON.stringify(r)}`);
    const out = p.requests.filter(u => !u.startsWith(ORIGIN + '/') && !u.startsWith('data:') && !u.startsWith('blob:')); if (out.length) bad.push('a request left the page: ' + out[0]);
    if (/notebuilt\.grain|"grain"/.test(JSON.stringify(await p.ev(`nbBackupDump(async()=>null).then(d=>JSON.stringify(d))`)))) bad.push('the grain switch went into the backup');
    await closePage(p);
  }
  return bad;
};

const seal = async (url, { widths = [412, 390, 380, 379, 360, 330, 329, 320] } = {}) => {
  const bad = [], WED = [2026, 9, 30];      // the longest date there is in English
  for (const w of widths) {
    const p = await boot(url, { theme: 'dark', w, day: WED });
    for (const v of TABS) { await go(p, v);
      bad.push(...(await p.ev(`(()=>{ const out=[], s=[...document.querySelectorAll('#app .nb-seal')], e=document.querySelector('#app .topbar .eyebrow').getBoundingClientRect(), h=document.querySelector('#app .topbar h1').getBoundingClientRect(); const shown=s.filter(x=>x.getClientRects().length);
        if(s.length!==1) out.push(s.length+' seals'); if((shown.length===1)!==(innerWidth>=330)) out.push(shown.length+' showing');
        if(shown[0]){ const b=shown[0].getBoundingClientRect(); if(Math.abs(b.width-20)>.1||Math.abs(b.height-20)>.1) out.push('seal '+b.width+' x '+b.height); if(Math.abs(b.left-h.left)>.6) out.push('not in line with the title'); if(Math.abs((b.top+b.bottom)/2-(e.top+e.bottom)/2)>1) out.push('not level with the words'); if(e.left-b.right<5) out.push('touches the words'); if(shown[0].getAttribute('aria-hidden')!=='true') out.push('read out loud'); }
        if(e.height>17) out.push('the top line wraps'); const next=[...document.querySelectorAll('#app .topbar > :not(.grow)')].map(x=>x.getBoundingClientRect().left); if(next.length&&e.right>Math.min(...next)+.5) out.push('runs under a button'); return out; })()`)).map(x => `${w} px, ${v}: ${x}`)); }
    await go(p, 'todo'); const says = await p.ev(`document.querySelector('#app .topbar .eyebrow').innerText`), full = w >= 380;
    if (says.toUpperCase() !== (full ? 'WEDNESDAY · SEPTEMBER 30' : 'WED · SEPTEMBER 30')) bad.push(`${w} px: the date reads ${says}`);
    if (w === widths[0]) for (const v of INNER) { await go(p, ...v); if (await p.ev(`document.querySelectorAll('#app .nb-seal').length`)) bad.push(`${v[0]}: a seal beside Back`); }
    await closePage(p);
  }
  return bad;
};
// The N is the icon's: every corner of it is MARK's, at 86% about the centre.
const sealIsTheIcon = () => {
  const nums = s => (s.match(/-?\d*\.?\d+/g) || []).map(Number), grab = (from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from)));
  const mark = [...grab("const MARK = '<svg", "'</svg>';").matchAll(/<path d="([^"]+)" (?:fill="#F5CC74"|\/>)?/g)].map(m => m[1]);
  const posts = [...grab("const MARK = '<svg", "'</svg>';").matchAll(/<path d="(M(?:18\.75|35\.5) 14\.88[^"]+)"/g)].flatMap(m => nums(m[1])), plank = nums(mark.find(d => d.startsWith('M24.61')));
  const mine = [...grab("const NB_SEAL = '<svg", '</svg>').matchAll(/<path d="([^"]+)"/g)].map(m => nums(m[1]));
  const at86 = v => 32 + (v - 32) * .86, off = (a, b) => a.length !== b.length ? 99 : Math.max(...a.map((v, i) => Math.abs(at86(v) - b[i])));
  return { posts: off(posts, mine[0] || []), plank: off(plank, mine[1] || []), n: posts.length + plank.length };
};

// Text on the bare ground, on the grain's own specks: read off the tile the
// page is really drawing, not off the stylesheet.
const onSpecks = async (url, theme) => {
  const p = await boot(url, { theme, prep: PIN }), bad = [];
  const WALK = `(async sel=>{ ${COLOUR} const root=document.querySelector(sel), g=P(getComputedStyle(root).backgroundColor), im=new Image(); im.src=getComputedStyle(root).backgroundImage.replace(/^url\\("?|"?\\)$/g,''); await im.decode();
    const c=document.createElement('canvas'); c.width=im.width; c.height=im.height; const x=c.getContext('2d'); x.drawImage(im,0,0); const d=x.getImageData(0,0,c.width,c.height).data, seen=new Set(); let n=0; for(let i=0;i<d.length;i+=4) if(d[i+3]){ seen.add([d[i],d[i+1],d[i+2],d[i+3]/255].join()); n++; }
    const grounds=[...seen].map(s=>over(s.split(',').map(Number),g)); const out=[], texts=[]; const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(w.nextNode()){ const e=w.currentNode.parentElement, t=w.currentNode.nodeValue.trim(); if(!t||!e.getClientRects().length||e.closest('script,style,option')) continue; let bare=true; for(let q=e;q&&q!==root;q=q.parentElement){ const s=getComputedStyle(q); if(P(s.backgroundColor)[3]>0||s.position==='fixed'||s.visibility==='hidden'){ bare=false; break; } } if(!bare) continue;
      const v=Math.min(...grounds.map(b=>R(P(getComputedStyle(e).color),b))); texts.push(t); if(v<4.5) out.push(t.slice(0,18)+' '+v.toFixed(2)); }
    return { out, texts:texts.length, specks:seen.size, cover:n/(c.width*c.height) }; })`;
  let r = await p.ev(`${WALK}('#lock')`); if (r.texts < 3 || r.specks !== 1 || r.cover < .05) bad.push('PIN screen: ' + JSON.stringify(r)); bad.push(...r.out.map(x => 'PIN screen: ' + x));
  await closePage(p); const q = await boot(url, { theme }); let n = 0;
  for (const v of VIEWS) { await go(q, ...v); r = await q.ev(`${WALK}('body')`); n += r.texts; bad.push(...r.out.map(x => v[0] + ': ' + x)); }
  if (n < 40) bad.push(`only ${n} pieces of text on the bare ground`);
  return bad;
};

// Everything this stage doesn't touch is where it was, to half a pixel.
const PLACES = `JSON.stringify([...document.querySelectorAll('#app *')].filter(e=>!e.closest('svg,.sec-head .rule,.nb-top,.eyebrow')&&!(e.closest('.card')&&e.closest('.card').querySelector('[data-grain-set]'))).map(e=>{ const b=e.getBoundingClientRect(); return [e.tagName+'.'+e.className, b.left, b.top+scrollY, b.width, b.height]; }))`;
const stayedPut = async (w, theme) => {
  const bad = [], get = async url => { const p = await boot(url, { theme, w }), all = {}; for (const v of VIEWS) { await go(p, ...v); all[v[0]] = JSON.parse(await p.ev(PLACES)); if (v[0] === 'settings' && url === NEW) all.grew = await p.ev(`(()=>{ const c=document.querySelector('[data-grain-set]').closest('.card'); return c.getBoundingClientRect().bottom-c.previousElementSibling.getBoundingClientRect().bottom; })()`); } await closePage(p); return all; };
  const a = await get(OLD), b = await get(NEW); let n = 0;
  for (const v of VIEWS.map(v => v[0])) {
    if (a[v].length !== b[v].length) { bad.push(`${v}: ${a[v].length} elements, now ${b[v].length}`); continue; }
    a[v].forEach((x, i) => { n++; const y = b[v][i], dy = y[2] - x[2], wrap = x[0].startsWith('DIV.wrap');
      const fine = x[0] === y[0] && Math.abs(y[1] - x[1]) < .5 && Math.abs(y[3] - x[3]) < .5 && (Math.abs(y[4] - x[4]) < .5 || (v === 'settings' && wrap && Math.abs(y[4] - x[4] - b.grew) < .5)) && (Math.abs(dy) < .5 || (v === 'settings' && Math.abs(dy - b.grew) < .5));
      if (!fine) bad.push(`${v}: ${x.join(' ')} → ${y.slice(1).join(' ')}`); });
  }
  return { bad, n };
};

// ======================================================================
const none = async (name, what, fn) => { const bad = await scen(what || name, fn); ok(bad.length === 0, name, bad); };
console.log('\n[1] the tape: 9 px, on the label\'s own line, a mark every 8 px and a brass one every 64');
for (const t of THEMES) await none(`${SAY[t]}: every divider on ${VIEWS.length} screens, and the marks as painted`, '', () => tape(NEW, t));

console.log('\n[2] the tab bar: 72 px, the canvas\'s icons, one mark over the open tab, every tab tapped');
for (const t of THEMES) await none(`${SAY[t]}: the bar, its labels and the mark as painted`, '', () => bar(NEW, t));
await none('on a phone with a 34 px gesture area it is 98 px, and no label is in that area', '', () => bar(NEW, 'light', { inset: 34 }));
await none('and it holds at 320 px', '', () => bar(NEW, 'dark', { w: 320 }));
ok(!/I\.gear|gear:'<svg/.test(html), 'the gear is out of the icon set');

console.log('\n[3] the add button: a 60 px brass circle, 16 px above the bar, clear of the last card');
for (const t of THEMES) await none(`${SAY[t]}: on To Do, Projects and Notes only, four widths, its edge and its plus as painted`, '', () => addButton(NEW, t, t === 'dark' ? {} : { widths: [360, 390] }));
await none('and above a 34 px gesture area', '', () => addButton(NEW, 'dark', { inset: 34, widths: [390] }));

console.log('\n[4] a message at the bottom covers nothing: the tabs, the add button and the last card stay in reach');
await none(`${Object.keys(MESSAGES).length} messages at four widths, two at once, closed, and stood aside`, '', () => messages(NEW));
await none('and above a 34 px gesture area', '', () => messages(NEW, { widths: [390], which: ['back up, never', 'a new version'], inset: 34 }));
await none('the update message sits under the PIN screen and the full-screen layers, and no PIN key is covered', '', () => overLayers(NEW));

console.log('\n[5] paper grain: Night and Day have their own, Blueprint keeps its grid, and off means off');
await none('every theme on a light and a dark phone, on and off, from the first frame; the switch tapped at 390 and 320 px', '', () => grain(NEW));
ok(await scen('theme help', async () => { const p = await boot(NEW, { theme: 'dark' }); await p.ev(`nbHelpSheet('theme'); true`); await sleep(100); return p.ev(`/Paper grain is the fine speckle on the page in Day and Night\\. Turn it off for a plain page\\. It is kept per device too\\./.test(document.querySelector('.help-scrim').innerText)`); }) === true, 'the Theme help says what it is');
for (const t of ['dark', 'light']) await none(`${SAY[t]}: every word on the bare page is 4.5:1 on a speck, the PIN screen included`, '', () => onSpecks(NEW, t));

console.log('\n[6] the seal: the icon\'s own N, on the five tab screens, and the date still on one line');
const geo = sealIsTheIcon(); ok(geo.n > 30 && geo.posts <= .06 && geo.plank <= .06, `the N is the icon's, corner for corner (${geo.n} numbers, furthest off ${Math.max(geo.posts, geo.plank).toFixed(2)} of 64)`, geo);
await none('eight widths on the longest date: 20 px, level, in line with the title, and never pushing the date to a second line', '', () => seal(NEW));

console.log('\n[7] nothing else moved');
for (const [w, t] of [[390, 'dark'], [360, 'light'], [390, 'blueprint']]) { const r = await scen(`places ${w} ${t}`, () => stayedPut(w, t)); ok(!!r.bad && r.bad.length === 0 && r.n > 600, `${SAY[t]} at ${w} px: ${r.n} elements where ${OLD_REF} had them, the grain row aside`, r.bad || r); }
ok((await scen('old build', async () => { const p = await boot(OLD, { theme: 'dark', grain: 'off' }); return [...p.errors, ...(await p.ev(`localStorage.getItem('notebuilt.grain')`) === 'off' ? [] : ['the choice was lost'])]; })).length === 0, 'the build before this one opens with the switch off, and leaves it alone');

console.log('\n[8] audit_contrast.py holds the specks, the bar and the metal, and refuses what it says it refuses');
const auditOn = (from, to) => {
  if (from && html.split(from).length !== 2) return { code: -1, out: 'anchor not unique: ' + from };
  const d = mkdtempSync(join(tmpdir(), 'nb-look2-audit-'));
  try { copyFileSync(join(SRC, 'audit_contrast.py'), join(d, 'audit_contrast.py')); writeFileSync(join(d, 'index.html'), from ? html.replace(from, () => to) : html);
    const r = spawnSync('python3', ['audit_contrast.py'], { cwd: d, encoding: 'utf8' }); return { code: r.status, out: (r.stdout + r.stderr).trim() }; }
  finally { rmSync(d, { recursive: true, force: true }); }
};
let a = auditOn(); ok(a.code === 0 && /all 151 gated pairings pass/.test(a.out), 'this build: 151 gated pairings pass', a.out.slice(-200));
for (const [what, from, to, says] of [
  ['Day\'s specks at the canvas\'s 10%', DAY_TILE, heavy, /day: --paper-faint .* on a speck .* 4\.1\d:1/],
 ['a daylight block that puts its tile straight on the page', '\n      --nav-bg:#FBF9F3; --nav-ink:var(--paper-dim); --grain:var(--grain-day);', '\n      --nav-bg:#FBF9F3; --nav-ink:var(--paper-dim); --grain:var(--grain-day); --ground-art:var(--grain-day);', /its specks would go unchecked/],
  ['a tile whose colours can\'t be read', DAY_TILE, 'iVBORw0KGgo=', /isn't an indexed PNG/],
  ['a tab label too faint for the bar', '--nav-bg:#101318;     /*', '--nav-bg:#3A3F47;     /*', /--nav-ink .* on --nav-bg/],
  ['metal too dark for the plus', '--add-art:linear-gradient(160deg,#F2D388 0%,#D7A94B 45%,#B4852F 100%);\n    --add-shadow:inset 0 1px 0', '--add-art:linear-gradient(160deg,#F2D388 0%,#D7A94B 45%,#8A6420 100%);\n    --add-shadow:inset 0 1px 0', /--on-brass .* on the metal/]]) {
  a = auditOn(from, to); ok(a.code === 1 && says.test(a.out), `refused: ${what}`, a.out.slice(-260));
}

console.log('\n[9] mutants: every guarded mistake must be caught');
const caught = async (name, why, fn) => { const bad = await scen('mutant ' + name, () => fn(`${ORIGIN}/m-${name}.html`)); ok(bad.length > 0 && !/^threw/.test(bad[0]), `caught: ${why}`, bad.slice(0, 2)); if (process.env.SHOW) console.log('        ' + bad[0]); };
await caught('thinrule', 'the 1 px line back', u => tape(u, 'dark'));
await caught('centred', 'the tape floating off the label\'s line', u => tape(u, 'dark'));
await caught('platemark', 'the mark in plate brass, 2:1 on Day\'s bar', u => bar(u, 'light'));
await caught('unsaid', 'the open tab shown but not said', u => bar(u, 'dark'));
await caught('gesture', 'labels in the phone\'s gesture area', u => bar(u, 'dark', { inset: 34 }));
await caught('highbutton', 'the add button back where it always covered the last card', u => addButton(u, 'dark', { widths: [390] }));
await caught('norim', 'no rim on Day\'s add button, on a phone set to light', async u => { const p = await boot(u, { phone: 'light' }); await go(p, 'notes'); await p.ev(`document.querySelectorAll('#app .card').forEach(e=>e.remove()); true`); return p.paint('#fab', `(at,W,H)=>{ const e=R(at(1,H/2),P(tok('--ink'))); return e<3?['its edge is '+e.toFixed(2)+':1']:[]; }`); });
await caught('overbar', 'the backup reminder back over the tabs', u => messages(u, { widths: [390], which: ['back up, never'] }));
await caught('nolift', 'the add button under a message', u => messages(u, { widths: [390], which: ['back up, never'] }));
await caught('unwatched', 'the update message growing and nothing following', u => messages(u, { widths: [320], which: ['a new version'] }));
await caught('updatelow', 'the update message back over the tabs', u => messages(u, { widths: [390], which: ['a new version'] }));
await caught('updatekeys', 'the update message lifted over the PIN keys', overLayers);
await caught('gridgone', 'the grain switch taking Blueprint\'s grid with it', u => grain(u, { quick: true }));
await caught('firstframe', 'the first frame not knowing the grain is off', u => grain(u, { quick: true }));
await caught('bootwrite', 'startup saving a choice nobody made', async u => { const p = await boot(u, { theme: 'dark' }); return (await p.ev(`localStorage.getItem('notebuilt.grain')`)) === null ? [] : ['startup wrote it']; });
await caught('heavy', 'Day\'s specks at the canvas\'s strength', u => onSpecks(u, 'light'));
await caught('longday', 'the whole weekday beside the seal on a 360 px phone', u => seal(u, { widths: [360] }));
await caught('tallseal', 'a seal that makes the header taller', async u => { const h = async x => { const p = await boot(x, { theme: 'dark' }); return p.ev(`document.querySelector('#app .topbar').getBoundingClientRect().height`); }; const a = await h(OLD), b = await h(u); return Math.abs(a - b) < .5 ? [] : [`header ${a} px, now ${b}`]; });

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) console.log('FAILED:\n  ' + failures.join('\n  '));
ws.close(); cleanup(); process.exit(fail ? 1 : 0);
