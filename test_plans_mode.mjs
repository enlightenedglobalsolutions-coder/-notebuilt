// test_plans_mode.mjs — real-browser gate for th_nb_plans_mode (Plans: a third
// capture size for blueprints and drawings).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the same
// harness as test_onboarding.mjs.
// Usage: node test_plans_mode.mjs <dir with the NEW index.html>
//   CHROME=/path/to/chrome overrides the Mac default.
//
// The plan the pipeline is judged on is DRAWN here, not photographed, so the
// public repo never carries a real client's plan: warm paper with light falling
// off to one side and a shadow, black lines with the red/blue colour fringes a
// phone lens leaves, dimension text, faint pink and faint green pen (the case a
// real photo of Edwin's plans exposed on 2026-12-22), faint pencil, strong
// purple pen, a brown hatched box INSIDE the sheet, and a table touching the
// edge of the frame.
// The camera is Chrome's fake camera fed a drawn plan on a table (a Y4M file
// written here), so the shutter → review → Keep path runs for real.
//
// Serves, on ONE origin:
//   /index.html      the build under test
//   /m-<name>.html   mutants: each puts one guarded mistake back. The gate must
//                    catch every one, or it is not a gate.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SRC = process.argv[2];
const HOST = '127.0.0.1', HTTP = 8774, DBG = 9344;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail) : ''); }
}

// ---------- the build and its mutants ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
if (!html.includes('async function plansClean(src, maxEdge, quality){')) { console.error('ABORT: the build under test has no Plans mode'); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-plans-srv-'));
const feedDir = mkdtempSync(join(tmpdir(), 'nb-plans-feed-'));
writeFileSync(join(serveDir, 'index.html'), html);
const MUTANTS = {};
const mutate = (name, from, to, why) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, to)); MUTANTS[name] = why;
};
mutate('noclean', "  if(presetKey==='plans'){", "  if(false){", 'Plans photos stored without the clean-up');
mutate('nocolour', '      if(D>=6 && cm>5){', '      if(false){', 'pen colours dropped (all grey)');
mutate('clipwhite', 'PLANS_PAPER_NOISE=8,', 'PLANS_PAPER_NOISE=40,', 'faint marks clipped to white');
mutate('noblank', '      if(m>0){ or+=(255-or)*m;', '      if(false){ or+=(255-or)*m;', 'table at the frame edge not blanked');
mutate('interior', '  const grown=plansMorph(keep,w,h,true);', '  const grown=plansMorph(cand,w,h,true);', 'blanking reaches inside the sheet');
mutate('enlarge', '  if(w>maxEdge || h>maxEdge){ const s=maxEdge/Math.max(w,h);', '  if(true){ const s=maxEdge/Math.max(w,h);', 'small photos enlarged to 3,000 px');
mutate('nosensor', "const wantedMax=(cam.presetKey==='max' || cam.presetKey==='plans');", "const wantedMax=(cam.presetKey==='max');", 'Plans shot at viewfinder size');
mutate('nofallback', "    catch(e){ toast('Plans clean-up failed \\u2014 saved as a normal photo'); return downscale(src, p.maxEdge, 0.85); }", '    catch(e){ throw e; }', 'a failed clean-up loses the photo');
mutate('nopenrule', 'const wc=plansSmooth(cm/(D>1?D:1),0.15,0.30)*plansSmooth(D,6,14)*plansSmooth(cm,5,9);', 'const wc=1;', 'every tinted pixel treated as pen');

// ---------- the camera feed: a drawn plan on a table, as Y4M ----------
// 1280x960. Warm paper, light falling off to the right, black walls, a brown
// table strip on the right edge.
const FEED = join(feedDir, 'plan-feed.y4m');
{
  const W = 1280, H = 960, Y = new Uint8Array(W * H), U = new Uint8Array(W * H / 4), V = new Uint8Array(W * H / 4);
  const yuv = (r, g, b) => [0.299 * r + 0.587 * g + 0.114 * b, 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, 128 + 0.5 * r - 0.418688 * g - 0.081312 * b];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const shade = 1 - 0.28 * (x / W); let r = 232 * shade, g = 224 * shade, b = 206 * shade;
    const line = (Math.abs(x - 200) < 3 && y > 150 && y < 810) || (Math.abs(x - 1000) < 3 && y > 150 && y < 810)
      || (Math.abs(y - 150) < 3 && x > 200 && x < 1000) || (Math.abs(y - 810) < 3 && x > 200 && x < 1000) || (Math.abs(y - 480) < 2 && x > 200 && x < 1000);
    if (line) { r = 25; g = 25; b = 28; }
    if (x >= W - 110) { r = 110; g = 80; b = 45; if (((x * 7 + y * 13) % 23) < 4) { r *= 0.6; g *= 0.6; b *= 0.6; } }
    const [yy, uu, vv] = yuv(r, g, b); Y[y * W + x] = Math.round(yy);
    if (!(x & 1) && !(y & 1)) { U[(y >> 1) * (W >> 1) + (x >> 1)] = Math.round(uu); V[(y >> 1) * (W >> 1) + (x >> 1)] = Math.round(vv); }
  }
  const fr = Buffer.from('FRAME\n');
  writeFileSync(FEED, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`), fr, Y, U, V, fr, Y, U, V]));
}

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-plans-'));
const root = typeof process.getuid === 'function' && process.getuid() === 0;
const chrome = spawn(CHROME, ['--headless=new', ...(root ? ['--no-sandbox'] : []), `--remote-debugging-port=${DBG}`, `--remote-debugging-address=${HOST}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${FEED}`, 'about:blank'], { stdio: 'ignore' });
function cleanup() {
  try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {}
  for (const d of [profile, serveDir, feedDir]) { try { rmSync(d, { recursive: true, force: true }); } catch (e) {} }
}
process.on('exit', cleanup);
let wsUrl;
for (let i = 0; i < 100 && !wsUrl; i++) {
  try { wsUrl = (await (await fetch(`http://${HOST}:${DBG}/json/version`)).json()).webSocketDebuggerUrl; } catch (e) { await sleep(100); }
}
if (!wsUrl) { console.error(`ABORT: Chrome did not start (${CHROME})`); process.exit(2); }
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
// Longer here than in the other tests: one call puts a 4000 x 3000 px sheet
// through the whole of Plans.
const CDP_LIMIT_MS = 120000;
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
  const p = { targetId, sessionId, errors: [] };
  p.send = (m, pa) => send(m, pa, sessionId);
  const hd = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') p.send('Page.handleJavaScriptDialog', { accept: true });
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
  p.tapSel = async sel => {
    const moved = await p.ev(`(()=>{ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; const b=e.getBoundingClientRect();
      if(b.top>=0 && b.bottom<=innerHeight) return false; e.scrollIntoView({block:'center'}); return true; })()`);
    if (moved) await sleep(150);
    const c = await p.center(sel); if (!c) throw new Error('nothing to tap at ' + sel); await p.tap(c.x, c.y); return c; };
  return p;
}
async function closePage(p) { p.detach(); await send('Target.closeTarget', { targetId: p.targetId }); await sleep(150); }
const waitFor = async (p, expr, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { try { if (await p.ev(expr)) return true; } catch (e) {} await sleep(100); } return false; };

// ---------- a phone that already has a job, walkthrough done ----------
const SEED = {
  'notebuilt.houses': [{ id: 'hA', name: 'Alder Job', category: 'construction', address: '', status: 'active', jobType: '', specs: [], photos: [], cover: null, notes: '', createdAt: 1790000000000, updatedAt: 1790000000000, schemaVersion: 2 }],
  'notebuilt.tasks': [], 'notebuilt.notes': [],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2, camIntroSeen: true, lastBackupAt: Date.now() },
  'notebuilt.guideNoticeSeen': '1',
  // The backup reminder sits over the bottom bar until it is dismissed (by
  // design); a phone that just backed up and snoozed it doesn't show it.
  'notebuilt.backupNudgeSnoozeUntil': String(Date.now() + 365 * 864e5)
};
async function boot(url) {
  let p = await openPage(NEW, { ready: 'true' });
  await p.ev(`(async()=>{ localStorage.clear();
    for (const n of ['notebuilt','notebuilt-crew']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
    const s=${JSON.stringify(SEED)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v));
    localStorage.setItem('notebuilt.tour', JSON.stringify({v:1, seen: (typeof NB_WHATS_NEW!=='undefined'?NB_WHATS_NEW.map(x=>x.id):[])}));
    return true; })()`);
  await closePage(p);
  p = await openPage(url);
  await p.ev(HELPERS);
  return p;
}

// ---------- in-page helpers: draw a plan, read a photo, measure it ----------
// Rects are in DESIGN space (a 4000 x 3000 sheet) unless marked px.
const HELPERS = String.raw`window.__t=(()=>{
  const rng=seed=>{ let s=seed>>>0; return ()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; };
  const BOX={ paperL:[700,620,1000,800], paperR:[3300,1750,3600,1950], wallTop:[800,497,2800,503],
              hatch:[2020,920,2480,1230], table:[3830,100,3980,2900],
              fringe:[[590,700,597,2000],[603,700,610,2000]] };
  async function sheet(W,H){
    const c=document.createElement('canvas'); c.width=W; c.height=H;
    const x=c.getContext('2d'); x.scale(W/4000,H/3000);
    x.fillStyle='rgb(232,224,206)'; x.fillRect(0,0,4000,3000);
    // Black ink as a phone sees it indoors: dark grey with a slight cool cast
    // (Edwin's photo: printed lines at about 57 against paper at 186), then
    // the lens fringe, a hairline of colour just outside each edge.
    const BLACK='rgb(62,58,70)';
    // The fringes go UNDER the black, so they show only beside a line, never on it.
    const ink=(draw,lw)=>{ x.lineWidth=lw+1.4;
      x.save(); x.translate(0.7,0); x.strokeStyle='rgba(200,40,40,0.5)'; draw(); x.restore();
      x.save(); x.translate(-0.7,0); x.strokeStyle='rgba(40,60,200,0.5)'; draw(); x.restore();
      x.lineWidth=lw; x.strokeStyle=BLACK; draw(); };
    ink(()=>{ x.beginPath(); x.rect(600,500,2400,1700); x.stroke(); },10);
    ink(()=>{ x.beginPath(); x.moveTo(1800,500); x.lineTo(1800,2200); x.moveTo(600,1300); x.lineTo(1800,1300); x.stroke(); },8);
    ink(()=>{ x.beginPath(); for(let i=0;i<6;i++){ x.moveTo(700+i*200,2320); x.lineTo(700+i*200,2380); } x.moveTo(700,2350); x.lineTo(1700,2350); x.stroke(); },4);
    x.fillStyle=BLACK; x.font='bold 44px sans-serif';
    for(const [t,px,py] of [["10'-4\" x 11'-9\"",900,1000],["2'-6\"",760,2330],["4'-3\"",1160,2330],["11'-1\" x 11'-9\"",2200,1700]]) x.fillText(t,px,py);
    x.save(); x.beginPath(); x.rect(2000,900,500,350); x.clip(); x.strokeStyle='rgb(140,70,20)'; x.lineWidth=9;
    for(let k=-400;k<900;k+=15){ x.beginPath(); x.moveTo(2000+k,900); x.lineTo(2350+k,1250); x.stroke(); } x.restore();
    const pen=(txt,col,px,py,size)=>{ x.font='bold '+size+'px sans-serif'; x.fillStyle=col; x.fillText(txt,px,py);
      return [px, py-size*0.8, px+x.measureText(txt).width, py+size*0.15]; };
    BOX.pink  =pen('+ HALL plugs + BATH','rgb(225,205,195)',700,2560,90);
    BOX.green =pen('Rinnai','rgb(207,213,187)',700,2760,90);
    BOX.pencil=pen('jamb 81 1/4','rgb(206,199,183)',2200,2560,80);
    BOX.purple=pen('Lights + CO2','rgb(120,50,130)',2200,2760,80);
    const r=rng(7); x.fillStyle='rgb(110,80,45)'; x.fillRect(3800,0,200,3000);
    for(let i=0;i<500;i++){ x.fillStyle='rgba(50,30,15,0.5)'; x.fillRect(3800+r()*200, r()*3000, 3+r()*10, 3+r()*10); }
    x.globalCompositeOperation='multiply';
    const g=x.createLinearGradient(0,0,4000,0); g.addColorStop(0,'rgb(255,255,255)'); g.addColorStop(1,'rgb(184,184,184)');
    x.fillStyle=g; x.fillRect(0,0,4000,3000);
    const rg=x.createRadialGradient(2700,800,50,2700,800,700); rg.addColorStop(0,'rgb(215,215,215)'); rg.addColorStop(1,'rgb(255,255,255)');
    x.fillStyle=rg; x.fillRect(0,0,4000,3000);
    x.globalCompositeOperation='source-over'; x.setTransform(1,0,0,1,0,0);
    const im=x.getImageData(0,0,W,H), d=im.data, rn=rng(11);
    for(let i=0;i<d.length;i+=4){ const n=(rn()-0.5)*10; d[i]+=n; d[i+1]+=n; d[i+2]+=n; }
    x.putImageData(im,0,0);
    return await new Promise(res=>c.toBlob(res,'image/jpeg',0.92));
  }
  async function read(blob){
    const bm=await createImageBitmap(blob); const c=document.createElement('canvas'); c.width=bm.width; c.height=bm.height;
    const x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(bm,0,0);
    return { w:bm.width, h:bm.height, type:blob.type, size:blob.size, d:x.getImageData(0,0,bm.width,bm.height).data };
  }
  function px(img,rect,isPx){
    const s=isPx?1:img.w/4000, out=[];
    const x0=Math.max(0,Math.round(rect[0]*s)), y0=Math.max(0,Math.round(rect[1]*s)), x1=Math.min(img.w,Math.round(rect[2]*s)), y1=Math.min(img.h,Math.round(rect[3]*s));
    for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){ const i=(y*img.w+x)*4, r=img.d[i], g=img.d[i+1], b=img.d[i+2];
      out.push({r,g,b,l:0.299*r+0.587*g+0.114*b,c:Math.max(r,g,b)-Math.min(r,g,b)}); }
    return out;
  }
  const mean=(a,f)=>a.length?a.reduce((s,v)=>s+f(v),0)/a.length:NaN;
  function stats(img,rect,isPx){ const a=px(img,rect,isPx); return { lum:mean(a,v=>v.l), chroma:mean(a,v=>v.c), n:a.length }; }
  function darkest(img,rect,frac){ const all=px(img,rect).sort((p,q)=>p.l-q.l), a=all.slice(0,Math.max(1,Math.round(all.length*frac)));
    return { lum:mean(a,v=>v.l), rg:mean(a,v=>v.r-v.g), gr:mean(a,v=>v.g-v.r), bg:mean(a,v=>v.b-v.g), chroma:mean(a,v=>v.c) }; }
  function share(img,rect,test,isPx){ const a=px(img,rect,isPx); return a.length?a.filter(test).length/a.length:NaN; }
  return { sheet, read, BOX, stats, darkest, share };
})(); true`;

// ---------- the checks (each returns named results, so mutants reuse them) ----------
const r1 = v => Math.round(v * 10) / 10;
async function pipeline(p) {
  return p.ev(`(async()=>{ const T=__t, B=T.BOX;
    const out=await plansClean(await T.sheet(4000,3000), 3000, 0.75), im=await T.read(out);
    let save=null; if(window.__save){ const u=new Uint8Array(await out.arrayBuffer()); let s=''; for(let i=0;i<u.length;i+=32768) s+=String.fromCharCode.apply(null,u.subarray(i,i+32768)); save=btoa(s); }
    const L=T.stats(im,B.paperL).lum, R=T.stats(im,B.paperR).lum;
    const fr=[...B.fringe].map(f=>T.share(im,f,v=>v.c>40));
    return { w:im.w, h:im.h, type:im.type, size:im.size, paperL:L, paperR:R,
      wall:T.stats(im,B.wallTop).lum, pink:T.darkest(im,B.pink,0.08), green:T.darkest(im,B.green,0.08),
      pencil:T.darkest(im,B.pencil,0.08), purple:T.darkest(im,B.purple,0.10),
      table:T.stats(im,B.table).lum, hatch:T.share(im,B.hatch,v=>v.l<230), fringe:Math.max(...fr), save };
  })()`);
}
const judge = {
  size: r => r.w === 3000 && r.h === 2250 && r.type === 'image/jpeg',
  small: r => r.size < 1.6e6,
  paper: r => r.paperL >= 245 && r.paperR >= 245 && Math.abs(r.paperL - r.paperR) <= 6,
  wall: r => r.wall <= 40,
  pinkSeen: r => r.pink.lum <= 228, pinkColour: r => r.pink.rg >= 12,
  greenSeen: r => r.green.lum <= 228, greenColour: r => r.green.gr >= 8,
  pencilSeen: r => r.pencil.lum <= 228, pencilGrey: r => r.pencil.chroma <= 20,
  purple: r => r.purple.chroma >= 40 && r.purple.bg >= 10,
  table: r => r.table >= 248,
  hatch: r => r.hatch >= 0.25,
  fringe: r => r.fringe <= 0.03,
};
async function notEnlarged(p) {
  return p.ev(`(async()=>{ const im=await __t.read(await plansClean(await __t.sheet(1200,900), 3000, 0.75)); return [im.w, im.h]; })()`);
}
async function routes(p) {
  return p.ev(`(async()=>{ const T=__t, src=await T.sheet(4000,3000);
    const pl=await T.read(await preparePhotoBlob(src,'plans',true));
    const st=await T.read(await preparePhotoBlob(src,'standard',false));
    const mx=await preparePhotoBlob(src,'max',true);
    return { plans:[pl.w,pl.h,pl.type], plansPaper:T.stats(pl,T.BOX.paperR).lum, standard:[st.w,st.h], maxSame: mx===src }; })()`);
}
async function fallback(p) {
  return p.ev(`(async()=>{ const keep=plansClean; plansClean=async()=>{ throw new Error('test: out of memory'); };
    try{ const b=await preparePhotoBlob(await __t.sheet(4000,3000),'plans',true); const im=await __t.read(b);
         return { ok:true, w:im.w, h:im.h, type:im.type, toast:document.getElementById('toast').textContent }; }
    catch(e){ return { ok:false, err:String(e) }; }
    finally{ plansClean=keep; } })()`);
}
async function camera(p) {
  const res = {};
  await p.ev(`settings.photoPreset='standard'; persist.settings(); true`);
  await p.ev(`openCamera('hA').then(()=>true)`);
  res.live = await waitFor(p, `!!document.querySelector('[data-cam-preset="plans"]') && !!document.querySelector('[data-cam-shoot]')`, 12000);
  if (!res.live) return res;
  res.chips = await p.ev(`[...document.querySelectorAll('[data-cam-preset]')].map(b=>b.textContent)`);
  res.hint = await p.ev(`document.getElementById('camera').textContent`);   // textContent: the hint is uppercased by CSS
  await p.tapSel('[data-cam-preset="plans"]');
  res.picked = await p.ev(`cam.presetKey`);
  res.pickedHint = await p.ev(`document.getElementById('camera').textContent`);
  await p.ev(`(()=>{ window.__tp=0; if(typeof ImageCapture!=='undefined'){ const o=ImageCapture.prototype.takePhoto;
    ImageCapture.prototype.takePhoto=function(...a){ window.__tp++; return o.apply(this,a); }; } return true; })()`);
  res.hasIC = await p.ev(`!!cam.imageCapture`);
  const before = await p.ev(`(houseById('hA').photos||[]).length`);
  await sleep(400);
  await p.tapSel('[data-cam-shoot]');
  res.review = await waitFor(p, `!!document.querySelector('[data-cam-keep-done]')`, 12000);
  if (!res.review) return res;
  res.reviewText = await p.ev(`document.getElementById('camera').textContent`);
  res.takePhoto = await p.ev(`window.__tp`);
  await p.tapSel('[data-cam-keep-done]');
  res.saved = await waitFor(p, `(houseById('hA').photos||[]).length===${before + 1} && document.getElementById('camera').classList.contains('hidden')`, 15000);
  if (!res.saved) return res;
  res.photo = await p.ev(`(async()=>{ const T=__t, id=houseById('hA').photos.slice(-1)[0], im=await T.read(await photoBlobFor(id));
    return { w:im.w, h:im.h, type:im.type, paper:T.stats(im,[300,250,600,450],true).lum, shade:T.stats(im,[850,600,980,780],true).lum,
             line:T.stats(im,[198,300,202,700],true).lum, table:T.stats(im,[1185,50,1275,900],true).lum }; })()`);
  return res;
}

// =====================================================================
console.log(`Plans mode gate — ${CHROME}`);
let p = await boot(NEW);
// NB_PLANS_SAVE=<file.jpg> keeps the cleaned drawing from [1], to look at by eye.
if (process.env.NB_PLANS_SAVE) await p.ev(`window.__save=true`);

console.log('\n[1] the pipeline on a drawn plan (4000 x 3000 in, Plans out)');
const R = await pipeline(p);
if (R.save) { writeFileSync(process.env.NB_PLANS_SAVE, Buffer.from(R.save, 'base64')); console.log('    saved', process.env.NB_PLANS_SAVE); }
console.log('   ', JSON.stringify({ w: R.w, h: R.h, kb: Math.round(R.size / 1024), paperL: r1(R.paperL), paperR: r1(R.paperR), wall: r1(R.wall),
  pink: [r1(R.pink.lum), r1(R.pink.rg)], green: [r1(R.green.lum), r1(R.green.gr)], pencil: [r1(R.pencil.lum), r1(R.pencil.chroma)],
  purple: r1(R.purple.chroma), table: r1(R.table), hatch: r1(R.hatch * 100) + '%', fringe: r1(R.fringe * 100) + '%' }));
ok(judge.size(R), '3,000 px on the longest side, JPEG', [R.w, R.h, R.type]);
ok(judge.small(R), 'well under Max size (< 1.6 MB)', R.size);
ok(judge.paper(R), 'paper is white on both the lit and the shadowed side', [R.paperL, R.paperR]);
ok(judge.wall(R), 'photographed black (dark grey) comes out black', R.wall);
ok(judge.pinkSeen(R) && judge.pinkColour(R), 'faint pink pen is visible AND still pink', R.pink);
ok(judge.greenSeen(R) && judge.greenColour(R), 'faint green pen is visible AND still green', R.green);
ok(judge.pencilSeen(R) && judge.pencilGrey(R), 'faint pencil is visible and stays grey', R.pencil);
ok(judge.purple(R), 'strong purple pen stays purple', R.purple);
ok(judge.table(R), 'the table at the frame edge is blanked', R.table);
ok(judge.hatch(R), 'the hatched box INSIDE the sheet is kept', R.hatch);
ok(judge.fringe(R), 'no colour fringes along black lines', R.fringe);

console.log('\n[2] never enlarged');
const NE = await notEnlarged(p);
ok(NE[0] === 1200 && NE[1] === 900, 'a 1200 x 900 photo stays 1200 x 900', NE);

console.log('\n[3] preparePhotoBlob routes: Plans cleans; Standard and Max unchanged');
const RT = await routes(p);
ok(RT.plans[0] === 3000 && RT.plans[1] === 2250 && RT.plans[2] === 'image/jpeg' && RT.plansPaper >= 245, 'Plans goes through the clean-up', RT);
ok(RT.standard[0] === 1000 && RT.standard[1] === 750, 'Standard is still 1,000 px', RT.standard);
ok(RT.maxSame === true, 'Max still passes the sensor file through untouched', RT.maxSame);

console.log('\n[4] a clean-up that fails still saves the photo');
const FB = await fallback(p);
ok(FB.ok && Math.max(FB.w, FB.h) === 3000 && FB.type === 'image/jpeg', 'saved at Plans size as a normal photo', FB);
ok(FB.ok && /Plans clean-up failed/.test(FB.toast), 'and the toast says so', FB.toast);

console.log('\n[5] Settings: Capture size lists Plans, and the choice sticks');
await waitFor(p, `!document.getElementById('toast').classList.contains('show')`, 4000);   // the toast sits over the nav
await p.tapSel('#nav [data-nav="settings"]');
ok(await waitFor(p, `view.name==='settings'`), 'the Settings tab opens', await p.ev(`view.name`));
ok(await waitFor(p, `document.querySelectorAll('[data-photo-preset]').length===3`), 'three capture sizes in Settings');
const labels = await p.ev(`[...document.querySelectorAll('[data-photo-preset]')].map(b=>b.textContent)`);
ok(JSON.stringify(labels) === JSON.stringify(['Standard', 'Max', 'Plans']), 'Standard, Max, Plans — in that order', labels);
await p.tapSel('[data-photo-preset="plans"]');
const stored = await p.ev(`JSON.parse(localStorage.getItem('notebuilt.settings')).photoPreset`);
ok(stored === 'plans', 'tapping Plans saves the setting', stored);
const settingsText = await p.ev(`document.getElementById('app').innerText`);
ok(settingsText.includes('For blueprints. Black and white, pen colours kept. You can switch to Max or Plans for a single shot from the viewfinder.'), 'the capture-size line explains Plans');

console.log('\n[6] a photo brought in from the gallery with Plans set is stored cleaned');
const IM = await p.ev(`(async()=>{ const f=new File([await __t.sheet(4000,3000)],'plan.jpg',{type:'image/jpeg'});
  const n=(houseById('hA').photos||[]).length; await handlePhoto({target:{files:[f], value:''}},'hA');
  const ids=houseById('hA').photos||[]; if(ids.length!==n+1) return {added:false};
  const im=await __t.read(await photoBlobFor(ids[ids.length-1]));
  return { added:true, w:im.w, h:im.h, paper:__t.stats(im,__t.BOX.paperR).lum, table:__t.stats(im,__t.BOX.table).lum }; })()`);
ok(IM.added && IM.w === 3000 && IM.h === 2250 && IM.paper >= 245 && IM.table >= 248, 'the stored copy is the cleaned 3,000 px one', IM);

console.log('\n[7] the camera: pick Plans, shoot, keep');
const CM = await camera(p);
ok(CM.live, 'the viewfinder opens on the fake camera');
ok(JSON.stringify(CM.chips) === JSON.stringify(['Standard', 'Max', 'Plans']), 'Standard, Max, Plans chips', CM.chips);
ok(/Tap Max for full resolution, Plans for blueprints/.test(CM.hint || ''), 'the viewfinder hint mentions Plans');
ok(CM.picked === 'plans' && /For blueprints\. Black and white, pen colours kept\./.test(CM.pickedHint || ''), 'tapping the Plans chip picks it and shows its hint', CM.picked);
ok(CM.review && /Plans · cleaned up when you keep it/.test(CM.reviewText || ''), 'the review screen says the copy is cleaned on keep', CM.reviewText);
ok(CM.hasIC && CM.takePhoto >= 1, 'Plans asks the sensor (takePhoto), not the viewfinder', { hasIC: CM.hasIC, takePhoto: CM.takePhoto });
ok(CM.saved, 'Keep & done stores the photo and closes the camera');
const ph = CM.photo || {};
ok(Math.max(ph.w || 0, ph.h || 0) <= 3000 && ph.type === 'image/jpeg', 'stored as a JPEG, 3,000 px at most', [ph.w, ph.h, ph.type]);
ok(ph.paper >= 240 && ph.shade >= 240 && ph.line <= 90 && ph.table >= 245, 'stored cleaned: white paper both sides, dark lines, table blanked', ph);

console.log('\n[8] the words');
const help = await p.ev(`HELP_COPY.photos`);
ok(help.includes('Plans is for blueprints and drawings: a black-and-white copy sharp enough to read the dimensions, with your pen colours kept, in much less room than Max.'), 'the Photos help explains Plans');

console.log('\n[9] speed on a phone-like CPU (4x slower), 4000 x 3000 in');
await p.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const ms = await p.ev(`(async()=>{ const s=await __t.sheet(4000,3000); const t0=performance.now(); await plansClean(s,3000,0.75); return performance.now()-t0; })()`);
await p.send('Emulation.setCPUThrottlingRate', { rate: 1 });
console.log(`    plansClean took ${Math.round(ms)} ms`);
ok(ms < 30000, 'finishes in well under 30 s even throttled', Math.round(ms));
ok(p.errors.length === 0, 'no uncaught errors on the page', p.errors);
await closePage(p);

// ---------- mutants: each must be caught ----------
console.log('\n[10] mutants — every one must be caught');
const caught = async (name, fn) => {
  const m = await boot(`${ORIGIN}/m-${name}.html`);
  let hit = false, why = '';
  try { const r = await fn(m); hit = r.hit; why = r.why; } catch (e) { hit = true; why = 'threw: ' + String(e.message).slice(0, 80); }
  await closePage(m);
  ok(hit, `mutant ${name} (${MUTANTS[name]}) is caught`, why);
};
await caught('noclean', async m => { const r = await routes(m); return { hit: !(r.plans[0] === 3000 && r.plansPaper >= 245), why: r.plans }; });
await caught('nocolour', async m => { const r = await pipeline(m); return { hit: !judge.pinkColour(r) || !judge.greenColour(r), why: [r.pink.rg, r.green.gr] }; });
await caught('clipwhite', async m => { const r = await pipeline(m); return { hit: !judge.pencilSeen(r), why: r.pencil.lum }; });
await caught('noblank', async m => { const r = await pipeline(m); return { hit: !judge.table(r), why: r.table }; });
await caught('interior', async m => { const r = await pipeline(m); return { hit: !judge.hatch(r), why: r.hatch }; });
await caught('enlarge', async m => { const r = await notEnlarged(m); return { hit: !(r[0] === 1200 && r[1] === 900), why: r }; });
await caught('nosensor', async m => { const r = await camera(m); return { hit: !(r.hasIC && r.takePhoto >= 1), why: { hasIC: r.hasIC, takePhoto: r.takePhoto } }; });
await caught('nofallback', async m => { const r = await fallback(m); return { hit: !r.ok, why: r.err || r }; });
await caught('nopenrule', async m => { const r = await pipeline(m); return { hit: !judge.wall(r) || !judge.fringe(r), why: [r.wall, r.fringe] }; });

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED:\n  - ' + failures.join('\n  - ')); process.exit(1); }
process.exit(0);
