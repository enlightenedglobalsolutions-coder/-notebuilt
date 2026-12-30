// test_look1_themes.mjs — real-browser gate for th_nb_look1_themes (the new
// look, stage 1 of 7: three themes and the lettering).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the same
// harness as test_onboarding.mjs.
// Usage: node test_look1_themes.mjs <dir with the NEW index.html> [old git ref, default 0336a41]
//   CHROME=/path/to/chrome overrides the Mac default.
//
// Serves, on ONE origin so they share storage the way an installed phone does
// across an update:
//   /index.html      the build under test
//   /old.html        the live build before this stage, read out of git: what
//                    Night and Day must still look like, and the downgrade check
//   /m-<name>.html   mutants: each puts one guarded mistake back. The gate must
//                    catch every one, or it is not a gate.
// Contrast is measured on the painted screens here, element by element.
// audit_contrast.py measures the tokens; this catches a rule that used the
// wrong one.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
const OLD_REF = process.argv[3] || '0336a41';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8776, DBG = 9346;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`, OLD = `${ORIGIN}/old.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 900) : ''); }
}

// ---------- the builds ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
if (!html.includes("const NB_THEMES=['light','dark','blueprint'];")) { console.error('ABORT: the build under test has no Blueprint'); process.exit(2); }
const oldHtml = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 });
if (oldHtml.includes('NB_LOOK')) { console.error(`ABORT: ${OLD_REF} already has the new look`); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-look1-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
writeFileSync(join(serveDir, 'old.html'), oldHtml);
const mutate = (name, from, to) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, () => to));
};
mutate('guard', ':root:not([data-theme="dark"]):not([data-theme="blueprint"]){', ':root:not([data-theme="dark"]):not([data-theme="draft"]){');
mutate('firstframe', "if(s==='light'||s==='dark'||s==='blueprint')m=s;", "if(s==='light'||s==='dark')m=s;");
mutate('bar', "<script>window.NB_THEME_BAR={dark:'#15181D',light:'#F6F3EC',blueprint:'#12406F'};", "<script>window.NB_THEME_BAR={dark:'#15181D',light:'#F6F3EC'};");
mutate('auto', "return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark';", "return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches)?'light':'blueprint';");
mutate('bootwrite', "const NB_THEMES=['light','dark','blueprint'];", "const NB_THEMES=['light','dark','blueprint']; try{ localStorage.setItem('notebuilt.theme', document.documentElement.getAttribute('data-theme')); }catch(e){}");
mutate('oldrow', '<div class="card" data-help="theme"><div>Theme</div><div class="muted" style="font-size:13px">${esc(nbThemeSub())}</div>${nbThemePickHtml()}</div>',
  '<div class="card row" data-help="theme"><div class="grow"><div>Theme</div><div class="muted" style="font-size:13px">${esc(nbThemeSub())}</div></div>${nbThemePickHtml().replace(" theme-pick","")}</div>');
mutate('facename', '@font-face{font-family:"Zilla Slab"', '@font-face{font-family:"Zilla Slap"');
mutate('fetched', '<style id="nb-fonts">', '<link rel="stylesheet" href="https://fonts.invalid/zilla-slab.css"><style id="nb-fonts">');
mutate('forgot', '--doing:#8FC7FF; --done:#A6D88C; --danger:#FFA89C;', '--doing:#8FC7FF; --done:#A6D88C;');
mutate('unpinned', '--paper:#ECE6D8; --paper-dim:#A7A294; --paper-faint:#949186; --placeholder:#7C7A74;\n    --brass:#D7A94B; --brass-fill:#D7A94B; --on-brass:#231A07;\n    --doing:#7194B9; --done:#7E9D63; --danger:#D07A64;\n    --radius:14px;', '--paper:#ECE6D8; --paper-dim:#A7A294; --paper-faint:#949186; --placeholder:#7C7A74;\n    --on-brass:#231A07;\n    --doing:#7194B9; --done:#7E9D63; --danger:#D07A64;\n    --radius:14px;');
mutate('nightmoved', '--r-btn:12px; --r-tile:8px; --r-pill:999px;\n    /* NB_LOOK — what is drawn ON the ground', '--r-btn:6px; --r-tile:8px; --r-pill:999px;\n    /* NB_LOOK — what is drawn ON the ground');
mutate('onebar', "  if(meta) meta.setAttribute('content', bar[nbThemeShown()]);", "  if(meta) meta.setAttribute('content', bar.dark);");
mutate('greyboxes', '    --radius:6px; --radius-sm:5px; --r-btn:6px; --r-tile:4px; --r-pill:6px;\n', '    --radius:6px; --radius-sm:5px; --r-btn:6px; --r-tile:4px; --r-pill:6px;\n    color-scheme:dark;\n');
mutate('longtitle', '    font-size:25px;letter-spacing:.2px;margin:0;flex:1;', '    font-size:36px;letter-spacing:.2px;margin:0;flex:1;');

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-look1-'));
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

// Watches the page from before its first script: every value data-theme ever
// takes, and every layout shift. A flash of the wrong theme is a second value.
const WATCH = `(()=>{ window.__themes=[]; window.__shift=0;
  new MutationObserver(l=>l.forEach(m=>{ if(m.target===document.documentElement) window.__themes.push(m.target.getAttribute('data-theme')); })).observe(document,{subtree:true,attributes:true,attributeFilter:['data-theme']});
  try{ new PerformanceObserver(l=>{ for(const e of l.getEntries()) if(!e.hadRecentInput) window.__shift+=e.value; }).observe({type:'layout-shift',buffered:true}); }catch(e){} })()`;
async function openPage(url, { w = 390, h = 844, phone = 'dark' } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const p = { targetId, sessionId, dialogs: [], errors: [], requests: [], answer: true };
  p.send = (m, pa) => send(m, pa, sessionId);
  const hd = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') { p.dialogs.push(m.params.message); p.send('Page.handleJavaScriptDialog', { accept: p.answer }); }
    if (m.method === 'Runtime.exceptionThrown') p.errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
    if (m.method === 'Network.requestWillBeSent') p.requests.push(m.params.request.url);
  };
  handlers.add(hd); p.detach = () => handlers.delete(hd);
  await p.send('Page.enable'); await p.send('Runtime.enable'); await p.send('Network.enable'); await p.send('DOM.enable'); await p.send('CSS.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  p.phone = v => p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] });
  await p.phone(phone);
  p.size = (w, h = 844) => p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  p.ev = async expr => {
    const r = await p.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await p.send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && typeof navState==="function"`)) break; } catch (e) {} await sleep(100); }
  await p.ev(`document.fonts.ready.then(()=>true)`); await sleep(150);
  p.tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(60); };
  p.tapSel = async sel => {
    const c = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}; })()`);
    if (!c) throw new Error('nothing to tap at ' + sel); await sleep(80); await p.tap(c.x, c.y);
  };
  return p;
}
async function closePage(p) { p.detach(); await send('Target.closeTarget', { targetId: p.targetId }); await sleep(120); }

// ---------- helpers ----------
const T0 = 1790000000000;
const house = (id, name, x = {}) => ({ id, name, category: 'construction', address: '', status: 'active', jobType: 'trim', specs: [], photos: [], cover: null, notes: '', createdAt: T0, updatedAt: T0, schemaVersion: 2, ...x });
const task = (id, text, status, houseId = null) => ({ id, text, status, houseId, createdAt: T0, updatedAt: T0, doneAt: status === 'done' ? T0 : null, dueDate: null });
const SEED = {
  'notebuilt.houses': [
    house('hA', 'Alder Job', { address: '12 Alder Cres', notes: 'Gate code on file', specs: [{ id: 's1', category: 'Paint', room: 'Hall', label: 'Walls', value: 'OC-17, eggshell', note: 'Two coats' }] }),
    house('hB', 'Birch Job', { status: 'quoting', jobType: 'drywall', category: 'personal' }),
    house('hC', 'Cedar Job', { status: 'done', jobType: 'general', category: 'gone' })],
  'notebuilt.tasks': [task('t1', 'Hang doors', 'todo', 'hA'), task('t2', 'Case the openings', 'doing', 'hA'), task('t3', 'Sand the sill', 'done', 'hB'), task('t4', 'Order hinges', 'todo')],
  'notebuilt.notes': [
    { id: 'n1', title: 'Wiśniewski & Bélanger, 5 ½', body: 'Client choosing tile', houseId: 'hA', important: true, createdAt: T0, updatedAt: T0 },
    { id: 'n2', title: 'Supplier', body: 'Ten lengths of casing', houseId: null, important: false, createdAt: T0, updatedAt: T0 }],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2 },
  'notebuilt.guideNoticeSeen': '1',
  'notebuilt.tour': { v: 1, firstRun: false, done: true, check: 'on', seen: ['2026-10-projects-on-todo', '2026-10-getting-started'] },
};
async function boot(url, theme, opts = {}, seed = SEED) {
  let p = await openPage(NEW, opts);
  await p.ev(`(async()=>{ localStorage.clear();
    for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
    const s=${JSON.stringify(seed)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v));
    ${theme === null ? '' : `localStorage.setItem('notebuilt.theme', ${JSON.stringify(theme)});`} return true; })()`);
  await closePage(p);
  return openPage(url, opts);
}
const INK = { light: '#F6F3EC', dark: '#15181D', blueprint: '#12406F' };
const rgb = h => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255})`; };
const seen = p => p.ev(`(()=>{ const r=document.documentElement, b=getComputedStyle(document.body);
  return { attr:r.getAttribute('data-theme'), ground:b.backgroundColor, art:b.backgroundImage.startsWith('linear-gradient')?'grid':b.backgroundImage.startsWith('url("data:image/png')?'grain':b.backgroundImage, bar:document.querySelector('meta[name="theme-color"]').getAttribute('content'),
           saved:localStorage.getItem('notebuilt.theme'), set:window.__themes, shift:window.__shift }; })()`);
// Stage 2 put paper grain on Night and Day, so each theme has to show its own.
const isTheme = (s, t) => s.ground === rgb(INK[t]) && s.bar === INK[t] && s.art === (t === 'blueprint' ? 'grid' : 'grain');
const go = async (p, name, param = null) => { await p.ev(`(()=>{ go(${JSON.stringify(name)}, ${JSON.stringify(param)}); scrollTo(0,0); return true; })()`); await sleep(90); };
const VIEWS = [['todo'], ['houses'], ['house', 'hA'], ['housenotes', 'hA'], ['calc'], ['notes'], ['note', 'n1'], ['settings'], ['search'], ['privacy'], ['support'], ['crew']];
const THEMES = ['light', 'dark', 'blueprint'];
const setTheme = async (p, t) => { await p.ev(`(()=>{ nbSetTheme(${JSON.stringify(t)}); render(); return true; })()`); await sleep(60); };

// Every piece of visible text (and every icon) against what is really behind
// it: backgrounds composited up the tree, see-through ones included. Text on a
// photo is skipped: a photo is not chrome. Where the page's own ground shows,
// Blueprint's grid line is tried as well as the ground.
const WALK = `(sel=>{ const P=c=>{ const m=(c.match(/[\\d.]+/g)||[0,0,0,0]).map(Number); return m.length>3?m:[m[0],m[1],m[2],1]; };
  const f=v=>{ v/=255; return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4); }, L=c=>.2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);
  const R=(a,b)=>{ const x=L(a), y=L(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };
  const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
  const root=getComputedStyle(document.documentElement), hex=h=>{ const n=parseInt(h.trim().slice(1),16); return [n>>16&255,n>>8&255,n&255,1]; };
  const ground=P(getComputedStyle(document.body).backgroundColor), line=root.getPropertyValue('--grid').trim();
  const behind=el=>{ const st=[]; let g=true;
    for(let e=el;e&&e!==document.body&&e!==document.documentElement;e=e.parentElement){ const cs=getComputedStyle(e);
      if(/url\\(/.test(cs.backgroundImage)) return null;
      const c=P(cs.backgroundColor); if(c[3]>0){ st.push(c); if(c[3]>=1){ g=cs.backgroundImage!=='none'; break; } } }
    const base=st.length && st[st.length-1][3]>=1 ? st.pop() : ground, outs=[base]; if(g && line) outs.push(hex(line));
    return outs.map(b=>st.slice().reverse().reduce((u,c)=>over(c,u),b)); };
  const shown=e=>{ const b=e.getBoundingClientRect(); if(b.width<1||b.height<1) return false; for(let x=e;x;x=x.parentElement){ const cs=getComputedStyle(x); if(cs.visibility==='hidden'||cs.display==='none'||+cs.opacity<.5||x.disabled) return false; } return true; };
  const bad=[]; let n=0; const seen=new Set();
  for(const r of document.querySelectorAll(sel)){
    const w=document.createTreeWalker(r,NodeFilter.SHOW_TEXT);
    while(w.nextNode()){ const e=w.currentNode.parentElement, t=w.currentNode.nodeValue.trim(); if(!/[\\p{L}\\p{N}]/u.test(t)||seen.has(w.currentNode)||!shown(e)) continue; seen.add(w.currentNode);
      if(e.closest('option,script,style,.photo-grid .ph,.sorted-cell')) continue; const bg=behind(e); if(!bg) continue; n++;
      const c=P(getComputedStyle(e).color), v=Math.min(...bg.map(b=>R(over(c,b),b))); if(v<4.5) bad.push({t:t.slice(0,28),cls:e.className||e.tagName,v:+v.toFixed(2)}); }
    for(const s of r.querySelectorAll('svg')){ if(seen.has(s)||!shown(s)||s.closest('.empty,.house-cover,.photo-grid .ph,.sorted-cell,.mark,.nb-hero-mark')) continue; seen.add(s);
      const bg=behind(s); if(!bg) continue; n++; const c=P(getComputedStyle(s).color), v=Math.min(...bg.map(b=>R(over(c,b),b))); if(v<3) bad.push({t:'icon',cls:(s.parentElement.className||s.parentElement.tagName),v:+v.toFixed(2)}); }
    for(const i of r.querySelectorAll('input[placeholder],textarea[placeholder]')){ if(seen.has(i)||!shown(i)||!i.placeholder) continue; seen.add(i); const bg=behind(i); if(!bg) continue; n++;
      const own=P(getComputedStyle(i).backgroundColor), on=own[3]>0?over(own,bg[0]):bg[0], v=R(P(getComputedStyle(i,'::placeholder').color),on); if(v<3||v>=4.5) bad.push({t:'hint '+i.placeholder.slice(0,20),cls:i.className,v:+v.toFixed(2)}); }
  } return {n,bad}; })`;
const walk = (p, sel) => p.ev(`${WALK}(${JSON.stringify(sel)})`);

// ======================================================================
console.log('\n[1] a cold open: the right theme from the first frame, on a light phone and a dark one');
for (const phone of ['light', 'dark']) for (const saved of [null, 'light', 'dark', 'blueprint', 'sepia']) {
  const want = ['light', 'dark', 'blueprint'].includes(saved) ? saved : phone;
  const p = await boot(NEW, saved, { phone }); const s = await seen(p);
  ok(isTheme(s, want), `${saved || 'nothing saved'} on a ${phone} phone opens as ${want}: ground, grid and status bar`, s);
  ok(s.set.length === 1 && s.saved === saved, `${saved || 'nothing saved'} on a ${phone} phone: set once, no flash, and nothing written`, s);
  if (saved === 'blueprint') ok(p.errors.length === 0, `no uncaught error (${phone} phone)`, p.errors);
  await closePage(p);
}

console.log('\n[2] the phone switches while Notebuilt is open');
let p = await boot(NEW, null, { phone: 'dark' });
await p.phone('light'); await sleep(150); ok(isTheme(await seen(p), 'light'), 'Auto follows to Day', await seen(p));
await p.phone('dark'); await sleep(150); ok(isTheme(await seen(p), 'dark'), 'and back to Night', await seen(p));
await setTheme(p, 'blueprint');
for (const v of ['light', 'dark', 'light']) { await p.phone(v); await sleep(120); ok(isTheme(await seen(p), 'blueprint'), `Blueprint stays Blueprint when the phone goes ${v}`, await seen(p)); }
const NAMES = JSON.stringify([...new Set(html.slice(html.indexOf('<style>'), html.indexOf('</style>')).match(/--[a-z0-9-]+(?=\s*:)/g))]);
const tokens = p => p.ev(`(()=>{ const c=getComputedStyle(document.documentElement); return JSON.stringify(${NAMES}.map(n=>[n,c.getPropertyValue(n).trim()])); })()`);
for (const t of THEMES) { await setTheme(p, t); await p.phone('light'); await sleep(80); const a = await tokens(p); await p.phone('dark'); await sleep(80); const b = await tokens(p);
  ok(a === b && a.length > 900, `${t}: every value the stylesheet names is the same on a light phone and a dark one`, JSON.parse(a).filter((x, i) => x[1] !== JSON.parse(b)[i][1])); }
await closePage(p);

console.log('\n[3] the picker in Settings, tapped');
const LINE = { light: /^Always daylight/, dark: /^Always night/, blueprint: /^Always Blueprint, whatever your phone is set to\.$/, system: /^Following your phone — (day|night) right now\.$/ };
for (const w of [390, 320]) {
  p = await boot(NEW, null, { w, phone: 'light' }); await go(p, 'settings');
  const row = await p.ev(`(()=>{ const c=document.querySelector('.theme-pick').closest('.card'), R=e=>{ const b=e.getBoundingClientRect(); return {l:b.left,r:b.right,w:b.width,h:b.height}; };
    return { names:[...c.querySelectorAll('[data-theme-set]')].map(b=>b.textContent), b:[...c.querySelectorAll('[data-theme-set]')].map(R), card:R(c), line:R(c.querySelector('.muted')), sw:document.documentElement.scrollWidth,
             cut:[...c.querySelectorAll('[data-theme-set]')].filter(b=>b.scrollWidth>b.clientWidth).length }; })()`);
  ok(JSON.stringify(row.names) === '["Day","Night","Blueprint","Auto"]', `${w} px: Day, Night, Blueprint, Auto`, row.names);
  ok(row.b.every(b => b.h >= 44 && b.l >= row.card.l && b.r <= row.card.r) && row.cut === 0 && row.sw <= w, `${w} px: each one thumb-high, none cut off, nothing over the edge`, row);
  ok(row.line.w >= 200, `${w} px: the line above has the whole card (${Math.round(row.line.w)} px)`, row.line);
  for (const m of ['blueprint', 'dark', 'light', 'system']) {
    await p.tapSel(`[data-theme-set="${m}"]`); await sleep(120); const s = await seen(p);
    const ui = await p.ev(`(()=>{ const c=document.querySelector('.theme-pick').closest('.card'); return { line:c.querySelector('.muted').textContent, on:[...c.querySelectorAll('.on')].map(b=>b.dataset.themeSet), pressed:[...c.querySelectorAll('[aria-pressed="true"]')].map(b=>b.dataset.themeSet), toast:document.getElementById('toast').textContent }; })()`);
    ok(s.saved === m && isTheme(s, m === 'system' ? 'light' : m), `${w} px: tap ${m}: saved, drawn, status bar`, s);
    ok(LINE[m].test(ui.line) && ui.on.join() === m && ui.pressed.join() === m && ui.toast === 'Theme: ' + { light: 'Day', dark: 'Night', blueprint: 'Blueprint', system: 'Auto' }[m], `${w} px: tap ${m}: the line, the lit button and the toast agree`, ui);
  }
  await closePage(p);
}
p = await boot(NEW, 'blueprint'); await p.ev(`nbHelpSheet('theme'); true`); await sleep(120);
ok(/Blueprint is white lines on blue, like a drawing set\. Auto switches between Day and Night with your phone, and never picks Blueprint\./.test(await p.ev(`document.querySelector('.help-scrim').innerText`)), 'the Theme help says what Blueprint and Auto are');
await closePage(p);

console.log('\n[4] the lettering is the built-in faces, and nothing is fetched');
const drawn = async (p, sel) => {
  const { root } = await p.send('DOM.getDocument', { depth: 0 }); const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
  return nodeId ? (await p.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map(f => ({ name: f.familyName, own: f.isCustomFont, n: f.glyphCount })) : null;
};
const only = (f, name) => !!f && f.length > 0 && f.every(x => x.own && x.name.startsWith(name));
p = await boot(NEW, 'blueprint');
for (const [view, sel, name, what] of [
  [['todo'], '.topbar h1', 'Zilla Slab', 'screen title'], [['todo'], '.topbar .eyebrow', 'JetBrains Mono', 'the date above it'], [['todo'], '.sec-head .label', 'JetBrains Mono', 'section label'],
  [['todo'], '.ver-stamp', 'JetBrains Mono', 'version stamp'], [['houses'], '.hc-name', 'Zilla Slab', 'project name'], [['calc'], '.unit-toggle button', 'JetBrains Mono', 'ft/in switch']]) {
  await go(p, ...view); const f = await drawn(p, '#app ' + sel); ok(only(f, name), `${what}: every letter drawn in ${name}`, f);
}
await go(p, 'notes'); await p.ev(`document.querySelector('#app [data-note="n1"] .grow > div').id='t-name'; true`);
let f = await drawn(p, '#t-name'); ok(!!f && f.some(x => x.own && x.name.startsWith('Zilla Slab')) && f.filter(x => !x.own).length === 0, 'a name with ś, é and ½ in it is drawn whole, in one face', f);
await go(p, 'todo'); f = await drawn(p, '#app .ttext'); ok(!!f && f.every(x => !x.own), 'to-do text is the phone\'s own font', f);
const lig = await p.ev(`(()=>{ const px=t=>{ const c=document.createElement('canvas'); c.width=400; c.height=60; const x=c.getContext('2d'); x.font='500 40px "JetBrains Mono"'; x.fillStyle='#000'; t(x); return x.getImageData(0,0,400,60).data; };
  const s='-> != 3/8 -- ==', w=(()=>{ const x=document.createElement('canvas').getContext('2d'); x.font='500 40px "JetBrains Mono"'; return x.measureText('0').width; })();
  const a=px(x=>x.fillText(s,0,45)), b=px(x=>[...s].forEach((c,i)=>x.fillText(c,i*w,45))); let d=0; for(let i=3;i<a.length;i+=4) if(Math.abs(a[i]-b[i])>40) d++; return { d, w }; })()`);
ok(lig.d === 0 && Math.abs(lig.w - 24) < .1, 'no code ligatures: "->" and "--" are drawn as typed', lig);
for (const v of VIEWS) await go(p, ...v);
const out = p.requests.filter(u => !u.startsWith(ORIGIN + '/') && !u.startsWith('data:') && !u.startsWith('blob:'));
ok(out.length === 0 && p.requests.length > 0, `every screen opened, no request left the page (${p.requests.filter(u => u.startsWith(ORIGIN)).length} to its own site)`, out);
ok(p.errors.length === 0, 'and no uncaught error', p.errors);
await closePage(p);
const lic = existsSync(join(SRC, 'LICENSE-fonts.txt')) ? readFileSync(join(SRC, 'LICENSE-fonts.txt'), 'utf8') : '';
ok(/Zilla Slab Bold/.test(lic) && /JetBrains Mono/.test(lic) && /SIL OPEN FONT LICENSE Version 1\.1/.test(lic), 'the licence both faces need is beside the page');
p = await boot(NEW, 'dark'); const sNew = (await seen(p)).shift; await closePage(p);
p = await boot(OLD, 'dark'); const sOld = (await seen(p)).shift; await closePage(p);
ok(sNew <= sOld + 0.001, `the built-in faces don't jump the page on a cold open (shift ${sNew.toFixed(4)}, was ${sOld.toFixed(4)})`);

console.log('\n[5] every screen, every theme, four widths: nothing over the edge, titles on one line');
const FIT = `(()=>{ const h=document.querySelector('#app .topbar h1'), T=h&&document.createRange(); let title=null;
  if(h){ T.selectNodeContents(h); const b=T.getBoundingClientRect(), lh=parseFloat(getComputedStyle(h).lineHeight); const tr=h.classList.contains('truncate')||h.closest('.truncate');
    const right=Math.min(...[...document.querySelectorAll('#app .topbar > :not(.grow)')].map(e=>e.getBoundingClientRect()).filter(r=>r.left>h.getBoundingClientRect().left).map(r=>r.left), innerWidth);
    title={ lines:Math.round(h.getBoundingClientRect().height/lh), over:tr?0:Math.max(0,Math.round(b.right-right)) }; }
  return { sw:document.documentElement.scrollWidth, title }; })()`;
for (const theme of THEMES) for (const w of [320, 360, 390, 412]) {
  p = await boot(NEW, theme, { w }); const bad = [];
  for (const v of VIEWS) { await go(p, ...v); const r = await p.ev(FIT); if (r.sw > w || (r.title && (r.title.lines > 1 || r.title.over > 0))) bad.push({ v: v[0], ...r }); }
  ok(bad.length === 0, `${theme} at ${w} px: ${VIEWS.length} screens fit`, bad); await closePage(p);
}
// The standing rule for the i marks: turning them off moves nothing. The
// letters are new, so it is measured again.
for (const w of [320, 390]) {
  p = await boot(NEW, 'dark', { w }); const moved = [];
  for (const v of VIEWS) {
    await go(p, ...v); const at = `JSON.stringify([...document.querySelectorAll('#app h1, #app .sec-head .label, #app .card, #app .btn')].map(e=>{ const b=e.getBoundingClientRect(); return [Math.round(b.left*2),Math.round(b.top*2),Math.round(b.height*2)]; }))`;
    const on = await p.ev(at); await p.ev(`document.documentElement.setAttribute('data-guide','off'); true`); const off = await p.ev(at); await p.ev(`document.documentElement.setAttribute('data-guide','on'); true`);
    if (on !== off) moved.push(v[0]);
  }
  ok(moved.length === 0, `${w} px: hiding the i marks moves nothing on any screen`, moved); await closePage(p);
}

console.log('\n[6] contrast on the painted screens: text 4.5:1, icons 3:1, hints 3 to 4.5:1');
const SHEETS = [['a new project', `openHouseSheet()`], ['edit a project', `openHouseSheet(houseById('hA'))`], ['a to-do', `openTaskSheet('hA')`], ['a spec', `openSpecSheet('hA')`], ['categories', `openManageCategories()`],
  ['sort', `openSortSheet()`], ['share', `openShareSheet('hA')`], ['a PIN', `setupPin()`], ['the unlock pitch', `unlockPitch(false)`]];
const paint = async p => { const bad = []; let n = 0;
  for (const v of VIEWS) { await go(p, ...v); const r = await walk(p, '#app, #nav, #fab'); n += r.n; r.bad.forEach(b => bad.push({ on: v[0], ...b })); }
  for (const [name, open] of SHEETS) { await p.ev(`(()=>{ ${open}; return true; })()`); await sleep(110); const r = await walk(p, '#modal-root .sheet'); n += r.n; r.bad.forEach(b => bad.push({ on: name, ...b })); await p.ev(`closeSheet(); true`); }
  await p.ev(`nbHelpSheet('theme'); showDataSafetyBanner(true,false); toast('Saved'); true`); await sleep(260);
  const r = await walk(p, '.help-scrim .sheet, #backup-banner, #toast'); n += r.n; r.bad.forEach(b => bad.push({ on: 'help, banner, toast', ...b }));
  return { n, bad }; };
for (const theme of THEMES) { p = await boot(NEW, theme); const r = await paint(p); ok(r.bad.length === 0 && r.n > 300, `${theme}: ${r.n} pieces of text and icons on ${VIEWS.length} screens and ${SHEETS.length + 1} sheets`, r.bad); await closePage(p); }
// The phone draws tick boxes itself, so no stylesheet says what colour they
// come out. These are read off the painted screen: the strongest colour in the
// box, a sliver aside, against the ground around it.
const tickBoxes = async (p, sel) => { const out = [];
  for (let i = 0, n = await p.ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`); i < n; i++) {
    const clip = await p.ev(`(()=>{ document.getAnimations().forEach(a=>{ try{ a.finish(); }catch(e){} }); const e=document.querySelectorAll(${JSON.stringify(sel)})[${i}]; e.scrollIntoView({block:'center'}); const b=e.getBoundingClientRect(); return {x:b.left+scrollX-5,y:b.top+scrollY-5,width:b.width+10,height:b.height+10,scale:1}; })()`);
    const { data } = await p.send('Page.captureScreenshot', { format: 'png', clip });
    out.push(await p.ev(`(async()=>{ const im=new Image(); im.src='data:image/png;base64,${data}'; await im.decode(); const c=document.createElement('canvas'), W=c.width=im.width, H=c.height=im.height, x=c.getContext('2d'); x.drawImage(im,0,0); const d=x.getImageData(0,0,W,H).data;
      const all={}, edge={}; for(let i=0;i<d.length;i+=4){ const k=d[i]+','+d[i+1]+','+d[i+2], X=(i/4)%W, Y=(i/4-X)/W; all[k]=(all[k]||0)+1; if(X<4||Y<4||X>=W-4||Y>=H-4) edge[k]=(edge[k]||0)+1; }
      const L=k=>{ const [r,g,b]=k.split(',').map(v=>{ v/=255; return v<=.03928?v/12.92:((v+.055)/1.055)**2.4; }); return .2126*r+.7152*g+.0722*b; };
      const g=L(Object.entries(edge).sort((a,b)=>b[1]-a[1])[0][0]); let best=1; for(const [k,n] of Object.entries(all)) if(n>=40){ const l=L(k); best=Math.max(best,(Math.max(l,g)+.05)/(Math.min(l,g)+.05)); } return best; })()`));
  }
  return out; };
const everyTick = async p => { await go(p, 'note', 'n2'); const v = await tickBoxes(p, '#note-important'); await go(p, 'note', 'n1'); v.push(...await tickBoxes(p, '#note-important'));
  await go(p, 'house', 'hA'); await p.ev(`openShareSheet('hA'); true`); await sleep(120); v.push(...await tickBoxes(p, '#modal-root .sheet input[type="checkbox"]')); await p.ev(`closeSheet(); true`); return v; };
for (const theme of THEMES) { p = await boot(NEW, theme); const v = await everyTick(p); ok(v.length === 6 && v.every(c => c >= 3), `${theme}: the tick boxes the phone draws, off and on (${v.length}, the weakest ${Math.min(...v).toFixed(1)}:1)`, v); await closePage(p); }
p = await boot(NEW, 'blueprint', {}, { ...SEED, 'notebuilt.settings': { ...SEED['notebuilt.settings'], pinHash: 'x', pinSalt: 'y' } });
let r = await walk(p, '#lock'); ok(r.n >= 13 && r.bad.length === 0, `blueprint: the PIN screen (${r.n})`, r.bad);
ok(await p.ev(`getComputedStyle(document.getElementById('lock')).backgroundImage!=='none'`), 'blueprint: the PIN screen has the grid'); await closePage(p);
p = await boot(NEW, 'blueprint'); await p.ev(`(()=>{ void vaultProtectOn('hB'); return true; })()`); await sleep(300);
r = await walk(p, '#vault'); ok(r.n >= 4 && r.bad.length === 0 && await p.ev(`getComputedStyle($vault).backgroundImage!=='none'`), `blueprint: the vault's warning screen, on the grid (${r.n})`, r.bad);
await p.ev(`$vault.querySelector('[data-v-next]').click(); true`); await sleep(150);
r = await walk(p, '#vault'); ok(r.n >= 5 && r.bad.length === 0, `blueprint: choosing the passphrase (${r.n})`, r.bad); await closePage(p);
p = await boot(NEW, 'blueprint', {}, {}); for (let i = 0; i < 40 && !(await p.ev(`!!document.querySelector('.egs-tour .egs-tour-card')`)); i++) await sleep(100);
r = await walk(p, '.egs-tour .egs-tour-card'); ok(r.n >= 5 && r.bad.length === 0, `blueprint: a new user's welcome card (${r.n})`, r.bad);
await p.ev(`EGSTour.stop(); render(); true`); await sleep(120); r = await walk(p, '#app'); ok(r.n >= 6 && r.bad.length === 0, `blueprint: the empty-app card (${r.n})`, r.bad); await closePage(p);

console.log('\n[7] Night and Day are exactly what they were, letter shapes, the theme row and stage 2\'s own details aside');
// Stage 2 (th_nb_look2_details) changed these on purpose, so they are left out
// of both builds by name: the divider, the tab bar, the add button, the seal's
// line with its two weekdays, and the grain switch's row. test_look2_details.mjs
// holds each of them to exact values. Everything else is still compared.
const STAGE2 = '.sec-head .rule,#nav *,#fab,.nb-top,.nb-day,.nb-day-s';
// th_nb_true_words hides the Credit Card, PayPal and Wise tabs until real links
// go in. Those three, by name, are left out of both builds; everything else on
// Support stays compared, and so do they once they show again in both.
const PAY_UNSET = '[data-pay-tab="card"],[data-pay-tab="paypal"],[data-pay-tab="wise"]';
const LOOKS = `(document.getAnimations().forEach(a=>{ try{ a.finish(); }catch(e){} }), 0) || JSON.stringify([...document.querySelectorAll('#app *, #nav *, #fab, #modal-root *')].filter(e=>!e.closest('svg')&&!(e.closest('.card')&&e.closest('.card').querySelector('[data-theme-set],[data-grain-set]'))&&!e.closest(${JSON.stringify(PAY_UNSET)})&&!e.matches(${JSON.stringify(STAGE2)})).map(e=>{ const c=getComputedStyle(e);
  return [e.tagName+'.'+e.className, c.color, c.backgroundColor, c.backgroundImage.startsWith('url')?'url':c.backgroundImage, c.borderTopColor, c.borderTopWidth, c.borderTopStyle, c.borderRadius, c.padding, c.margin, c.boxShadow, c.fontSize, c.lineHeight, c.letterSpacing, c.opacity].join('|'); }))`;
async function looks(url, theme) {
  const p = await boot(url, theme), all = {};
  for (const v of VIEWS) { await go(p, ...v); all[v[0]] = JSON.parse(await p.ev(LOOKS)); }
  for (const [name, open] of SHEETS) { await p.ev(`(()=>{ ${open}; return true; })()`); await sleep(110); all[name] = JSON.parse(await p.ev(LOOKS)); await p.ev(`closeSheet(); true`); }
  await closePage(p); return all;
}
const sameLooks = (a, b) => { const d = []; let n = 0; for (const k of Object.keys(a)) { if (a[k].length !== b[k].length) { d.push({ on: k, was: a[k].length, now: b[k].length }); continue; } a[k].forEach((x, i) => { n++; if (x !== b[k][i]) d.push({ on: k, was: x, now: b[k][i] }); }); } return { n, d }; };
const oldLooks = {};
for (const theme of ['dark', 'light']) { oldLooks[theme] = await looks(OLD, theme); const c = sameLooks(oldLooks[theme], await looks(NEW, theme));
  ok(c.d.length === 0 && c.n > 850, `${theme}: ${c.n} elements, same colour, corner, border, spacing and size as ${OLD_REF}`, c.d.slice(0, 4)); }

console.log('\n[8] Blueprint squares its corners; the camera, viewer, drawing and vault veil stay night\'s');
const corners = p => p.ev(`(()=>{ go('house','hA'); const r=s=>getComputedStyle(document.querySelector(s)).borderTopLeftRadius; return { button:r('#app .btn'), icon:r('#app .icon-btn'), card:r('#app .card'), punch:r('#app .punch'), chip:r('#app .chip'), tile:r('#app .photo-add') }; })()`);
const SQUARE = { button: '6px', icon: '6px', card: '6px', punch: '4px', chip: '6px', tile: '4px' };
p = await boot(NEW, 'blueprint'); r = await corners(p); ok(JSON.stringify(r) === JSON.stringify(SQUARE), 'buttons, cards, chips and tiles', r);
const PINNED = ['--ink', '--ink-2', '--ink-3', '--line', '--line-soft', '--line-strong', '--paper', '--paper-dim', '--paper-faint', '--placeholder', '--brass', '--brass-fill', '--on-brass', '--doing', '--done', '--danger', '--radius', '--radius-sm', '--r-btn', '--r-tile', '--r-pill'];
const pinned = p => p.ev(`JSON.stringify(['viewer','annotate','camera'].map(i=>document.getElementById(i)).concat((()=>{ const e=document.createElement('div'); e.id='vault-busy'; e.className='hidden'; document.body.appendChild(e); return e; })()).map(e=>{ const c=getComputedStyle(e); return [e.id].concat(${JSON.stringify(PINNED)}.map(t=>c.getPropertyValue(t).trim())); }))`);
const inBlue = await pinned(p); await closePage(p);
p = await boot(NEW, 'dark'); const inNight = await pinned(p); await closePage(p);
ok(inBlue === inNight && inNight.includes('#ECE6D8'), 'the four dark layers carry night\'s 21 values under Blueprint', { inBlue, inNight });

console.log('\n[9] the build before this one, on a phone that chose Blueprint');
p = await boot(OLD, 'blueprint', { phone: 'dark' }); let s = await seen(p);
ok(s.ground === rgb(INK.dark) && s.bar === INK.dark && s.saved === 'blueprint' && p.errors.length === 0, 'opens as Auto, no error, the choice left alone', { s, e: p.errors }); await closePage(p);
p = await openPage(NEW); s = await seen(p); ok(isTheme(s, 'blueprint'), 'and the new build picks Blueprint straight back up', s); await closePage(p);

console.log('\n[10] audit_contrast.py covers Blueprint, and refuses what it says it refuses');
const auditOn = (from, to) => {
  if (from && html.split(from).length !== 2) return 'anchor not unique: ' + from;
  const d = mkdtempSync(join(tmpdir(), 'nb-look1-audit-'));
  try { copyFileSync(join(SRC, 'audit_contrast.py'), join(d, 'audit_contrast.py')); writeFileSync(join(d, 'index.html'), from ? html.replace(from, () => to) : html);
    const r = spawnSync('python3', ['audit_contrast.py'], { cwd: d, encoding: 'utf8' }); return { code: r.status, out: (r.stdout + r.stderr).trim().split('\n').pop() }; }
  finally { rmSync(d, { recursive: true, force: true }); }
};
let a = auditOn(); ok(a.code === 0 && /all 151 gated pairings pass/.test(a.out), 'this build: 151 gated pairings pass', a);
for (const [what, from, to, says] of [
  ['a named theme missing from the daylight guard', ':root:not([data-theme="dark"]):not([data-theme="blueprint"]){', ':root:not([data-theme="dark"]){', /isn't guarded against blueprint/],
  ['a token Blueprint forgot', '    --done-wash:rgba(166,216,140,.14);\n', '', /forgets --done-wash/],
  ['a colour the dark layers don\'t pin', '--line-soft:#2A2F39; --line-strong:#67758B;\n    --paper:#ECE6D8;', '--line-strong:#67758B;\n    --paper:#ECE6D8;', /don't pin --line-soft/],
  ['night\'s faint text on Blueprint', '--paper-faint:#A9C2DE;', '--paper-faint:#949186;', /--paper-faint/],
  ['a grid line too bright to read across', '--grid:#254F7B;', '--grid:#3A628C;', /on --grid/]]) {
  a = auditOn(from, to); ok(a.code === 1 && says.test(a.out), `refused: ${what}`, a);
}

console.log('\n[11] mutants: every guarded mistake must be caught');
const caught = async (name, why, good) => { let g, b; try { g = await good(NEW); } catch (e) { g = 'threw ' + e.message; } try { b = await good(`${ORIGIN}/m-${name}.html`); } catch (e) { b = false; } ok(g === true && b === false, `caught: ${why}`, { good: g, mutant: b }); };
const cold = (theme, phone, want) => async url => { const p = await boot(url, theme, { phone }); const s = await seen(p); await closePage(p); return isTheme(s, want) && s.saved === theme; };
await caught('guard', 'Blueprint missing from the daylight guard: day laid over it on a light phone', cold('blueprint', 'light', 'blueprint'));
await caught('firstframe', 'the first frame not knowing Blueprint', cold('blueprint', 'dark', 'blueprint'));
await caught('bar', 'no status bar colour for Blueprint', cold('blueprint', 'dark', 'blueprint'));
await caught('bootwrite', 'startup saving a theme nobody picked', cold(null, 'dark', 'dark'));
await caught('auto', 'Auto landing on Blueprint', async url => { const p = await boot(url, null, { phone: 'light' }); await p.phone('dark'); await sleep(150); const s = await seen(p); await closePage(p); return isTheme(s, 'dark'); });
await caught('onebar', 'a tap leaving the old status bar colour', async url => { const p = await boot(url, 'dark'); await go(p, 'settings'); await p.tapSel('[data-theme-set="blueprint"]'); await sleep(120); const s = await seen(p); await closePage(p); return isTheme(s, 'blueprint'); });
await caught('oldrow', 'the picker back beside its text', async url => { const p = await boot(url, 'dark', { w: 320 }); await go(p, 'settings'); const w = await p.ev(`document.querySelector('[data-theme-set]').closest('.card').querySelector('.muted').getBoundingClientRect().width`); await closePage(p); return w >= 200; });
await caught('facename', 'a heading face that never loads', async url => { const p = await boot(url, 'dark'); const f = await drawn(p, '#app .topbar h1'); await closePage(p); return only(f, 'Zilla Slab'); });
await caught('fetched', 'a font fetched from the web', async url => { const p = await boot(url, 'dark'); const n = p.requests.filter(u => !u.startsWith(ORIGIN + '/') && !u.startsWith('data:') && !u.startsWith('blob:')).length; await closePage(p); return n === 0; });
await caught('forgot', 'a colour Blueprint forgot to set', async url => { const p = await boot(url, 'blueprint'); await go(p, 'note', 'n1'); const r = await walk(p, '#app'); await closePage(p); return r.bad.length === 0; });
await caught('unpinned', 'yellow leaking into the camera and viewer', async url => { const p = await boot(url, 'blueprint'); const v = await pinned(p); await closePage(p); return v === inNight; });
await caught('nightmoved', 'Night\'s corners changed', async url => { const p = await boot(url, 'dark'); await go(p, 'todo'); const v = JSON.parse(await p.ev(LOOKS)); await closePage(p); return sameLooks({ todo: oldLooks.dark.todo }, { todo: v }).d.length === 0; });
await caught('greyboxes', 'tick boxes drawn grey on the blue', async url => { const p = await boot(url, 'blueprint'); const v = await everyTick(p); await closePage(p); return v.length === 6 && v.every(c => c >= 3); });
await caught('longtitle', 'a title too big for a small phone', async url => { const p = await boot(url, 'dark', { w: 320 }); await go(p, 'calc'); const r = await p.ev(FIT); await closePage(p); return r.sw <= 320 && r.title.lines === 1 && r.title.over === 0; });

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) console.log('FAILED:\n  ' + failures.join('\n  '));
ws.close(); cleanup(); process.exit(fail ? 1 : 0);
