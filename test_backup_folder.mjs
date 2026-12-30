// test_backup_folder.mjs — real-browser gate for th_nb_backup_folder (backups
// that add only what's new: a backup folder on Android, backup files on iPhone).
// Headless Chrome over raw CDP (Node's built-in WebSocket), no deps — the same
// harness as test_plans_mode.mjs.
// Usage: node test_backup_folder.mjs <dir with the NEW index.html> [old git ref, default b77885e]
//   CHROME=/path/to/chrome overrides the Mac default.
//
// The browser's own private file system (navigator.storage.getDirectory())
// stands in for the folder a person picks: same FileSystemDirectoryHandle API,
// no picker to click. Photos are fixed byte strings, so the OLD build and the
// NEW one export the same data and the one-file Export can be compared byte
// for byte (minus its timestamp).
// Serves, on ONE origin:
//   /index.html      the build under test
//   /old.html        the build before it, read out of git
//   /m-<name>.html   mutants: each puts one guarded mistake back. The gate must
//                    catch every one, or it is not a gate.
// 127.0.0.1 EVERYWHERE, never "localhost" — the Aug 13 trap.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
const OLD_REF = process.argv[3] || 'b77885e';
const REPO = dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1', HTTP = 8776, DBG = 9346;
const ORIGIN = `http://${HOST}:${HTTP}`, NEW = `${ORIGIN}/index.html`, OLD = `${ORIGIN}/old.html`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0; const failures = [];
function ok(cond, name, detail) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; failures.push(name); console.log('  FAIL', name, detail !== undefined ? '→ ' + JSON.stringify(detail).slice(0, 400) : ''); }
}

// ---------- the builds and the mutants ----------
if (!SRC || !existsSync(join(SRC, 'index.html'))) { console.error('ABORT: give the folder holding the new index.html'); process.exit(2); }
const html = readFileSync(join(SRC, 'index.html'), 'utf8');
if (!html.includes('async function nbFolderBackup(){')) { console.error('ABORT: the build under test has no backup folder'); process.exit(2); }
const oldHtml = execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:index.html`], { encoding: 'utf8', maxBuffer: 64 << 20 });
if (oldHtml.includes('nbFolderBackup')) { console.error(`ABORT: ${OLD_REF} already has the backup folder`); process.exit(2); }
const serveDir = mkdtempSync(join(tmpdir(), 'nb-bk-srv-'));
writeFileSync(join(serveDir, 'index.html'), html);
writeFileSync(join(serveDir, 'old.html'), oldHtml);
const MUTANTS = {};
const mutate = (name, from, to, why) => {
  if (html.split(from).length !== 2) { console.error(`ABORT: mutant ${name} anchor is not unique`); process.exit(2); }
  writeFileSync(join(serveDir, `m-${name}.html`), html.replace(from, to)); MUTANTS[name] = why;
};
mutate('nograce', '.slice(0,NB_BK_KEEP-1).map(l=>l.name));', '.slice(0,0).map(l=>l.name));', 'a deleted photo leaves at once, so the previous backup breaks');
mutate('nodedupe', '(have.has(e.file) ? held : todo).push(p);', 'todo.push(p);', 'every backup writes every photo again');
mutate('swallow', '        await nbBkWrite(await month(m), name, nbBkLocked(p) ? p.ct : p.blob);',
  '        try{ await nbBkWrite(await month(m), name, nbBkLocked(p) ? p.ct : p.blob); }catch(err){}', 'a failed photo write is ignored and the backup claims to be whole');
mutate('nocheck', '      if(!f || f.size!==p.size) missing++;', '      if(false) missing++;', 'restore starts without checking the photos are there');
mutate('nospot', '        if(!ok) todo.push(held[j]);', '        if(false) todo.push(held[j]);', 'a photo file gone missing is never written again');
mutate('oneshot', '        if(where.has(key)) e.part=where.get(key);', '        if(false) e.part=where.get(key);', 'every iPhone backup carries every photo');
mutate('noparts', '  if(need.size){', '  if(false){', 'an iPhone restore starts with a part missing');
mutate('exportdrift', '               categories: categories,\n', '', 'the one-file Export changes');
mutate('onefilemsg', "    if(d.app==='notebuilt-folder' || d.app==='notebuilt-pack') throw new Error('that file is one part of a backup. Use Restore from backup folder instead');\n", '',
  'the one-file Restore says nothing useful about a backup part');

// ---------- processes ----------
try { await fetch(`http://${HOST}:${DBG}/json/version`); console.error(`ABORT: something already listens on ${HOST}:${DBG}`); process.exit(2); } catch (e) {}
const server = spawn('python3', ['-m', 'http.server', String(HTTP), '--bind', HOST, '--directory', serveDir], { stdio: 'ignore' });
const profile = mkdtempSync(join(tmpdir(), 'nb-bk-'));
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

async function openPage(url, { ready = 'typeof navState==="function"' } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const p = { targetId, sessionId, errors: [], dialogs: [], answer: true };
  p.send = (m, pa) => send(m, pa, sessionId);
  const hd = m => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Page.javascriptDialogOpening') { p.dialogs.push(m.params.message); p.send('Page.handleJavaScriptDialog', { accept: p.answer }); }
    if (m.method === 'Runtime.exceptionThrown') p.errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n')[0]);
  };
  handlers.add(hd); p.detach = () => handlers.delete(hd);
  await p.send('Page.enable'); await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  p.ev = async expr => {
    const r = await p.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await p.send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { try { if (await p.ev(`document.readyState==='complete' && ${ready}`)) break; } catch (e) {} await sleep(100); }
  await sleep(150);
  return p;
}
async function closePage(p) { p.detach(); await send('Target.closeTarget', { targetId: p.targetId }); await sleep(150); }

// ---------- a phone with two jobs, walkthrough done, reminder snoozed ----------
const SEED = {
  'notebuilt.houses': [
    { id: 'hA', name: 'Alder Job', category: 'construction', address: '', status: 'active', jobType: '', specs: [], photos: [], cover: null, notes: '', createdAt: 1790000000000, updatedAt: 1790000000000, schemaVersion: 2 },
    { id: 'hB', name: 'Birch Job', category: 'construction', address: '', status: 'active', jobType: '', specs: [], photos: [], cover: null, notes: '', createdAt: 1790000000000, updatedAt: 1790000000001, schemaVersion: 2 }],
  'notebuilt.tasks': [{ id: 'tA', text: 'Hang doors', status: 'todo', houseId: 'hA', createdAt: 1790000000000, updatedAt: 1790000000000, doneAt: null, dueDate: null }],
  'notebuilt.notes': [],
  'notebuilt.settings': { pinHash: null, pinSalt: null, sortHouses: 'updated', units: 'imperial', schemaVersion: 2, camIntroSeen: true, lastBackupAt: 1790000000000 },
  'notebuilt.guideNoticeSeen': '1',
  'notebuilt.backupNudgeSnoozeUntil': '4102444800000'
};
// Photos: fixed bytes. p5 is a sealed (locked) record: ciphertext + iv.
const PHOTOS = [['p1', 'hA', 5200, 11, '2026-11-03'], ['p2', 'hA', 7300, 12, '2026-12-01'], ['p3', 'hA', 6100, 13, '2026-12-05'], ['p4', 'hB', 4900, 14, '2026-12-09']];
async function boot(url, { photos = true } = {}) {
  let p = await openPage(NEW, { ready: 'true' });
  await p.ev(`(async()=>{ localStorage.clear();
    for (const n of ['notebuilt','notebuilt-crew','notebuilt-backup']) await new Promise(r=>{ const q=indexedDB.deleteDatabase(n); q.onsuccess=q.onerror=q.onblocked=()=>r(); });
    try{ const r=await navigator.storage.getDirectory(); await r.removeEntry('nb-backup',{recursive:true}); }catch(e){}
    const s=${JSON.stringify(SEED)}; for(const [k,v] of Object.entries(s)) localStorage.setItem(k, typeof v==='string'?v:JSON.stringify(v));
    localStorage.setItem('notebuilt.tour', JSON.stringify({v:1, seen: (typeof NB_WHATS_NEW!=='undefined'?NB_WHATS_NEW.map(x=>x.id):[])}));
    return true; })()`);
  await closePage(p);
  p = await openPage(url);
  await p.ev(HELPERS);
  if (photos) await p.ev(`(async()=>{ for(const [id,h,n,s,d] of ${JSON.stringify(PHOTOS)}) await __b.addPhoto(id,h,n,s,Date.parse(d));
    await __b.addLocked('p5','hB',3300,15,Date.parse('2026-12-10')); return true; })()`);
  await p.ev(`__b.writes(); true`);
  return p;
}

// ---------- in-page helpers ----------
const HELPERS = String.raw`window.__b=(()=>{
  const hex=b=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,'0')).join('');
  const sha=async buf=>hex(await crypto.subtle.digest('SHA-256', buf));
  const bytes=(n,seed)=>{ const a=new Uint8Array(n); let s=seed>>>0; for(let i=0;i<n;i++){ s=(s*1664525+1013904223)>>>0; a[i]=s>>>24; }
    a[0]=0xFF; a[1]=0xD8; a[n-2]=0xFF; a[n-1]=0xD9; return a; };
  const link=(id,houseId)=>{ const h=houseById(houseId); h.photos=(h.photos||[]).concat(id); persist.houses(); };
  async function addPhoto(id,houseId,n,seed,at){ await photoPut({id, blob:new Blob([bytes(n,seed)],{type:'image/jpeg'}), houseId, createdAt:at}); link(id,houseId); }
  async function addLocked(id,houseId,n,seed,at){ await photoPut({id, enc:1, iv:'AAECAwQFBgcICQoL', ct:bytes(n,seed).buffer, type:'image/jpeg', houseId, createdAt:at}); link(id,houseId); }
  async function delPhoto(id){ await photoDel(id); for(const h of houses){ h.photos=(h.photos||[]).filter(x=>x!==id); if(h.cover===id) h.cover=null; } persist.houses(); }
  async function folder(){ const r=await navigator.storage.getDirectory(); return r.getDirectoryHandle('nb-backup',{create:true}); }
  async function walk(d,pre){ const out=[]; for await (const [n,h] of d.entries()){ const p=pre?pre+'/'+n:n;
    if(h.kind==='file') out.push({path:p, file:await h.getFile()}); else out.push(...await walk(h,p)); } return out; }
  async function list(){ return (await walk(await folder(),'')).map(x=>x.path).sort(); }
  async function rm(path){ const parts=path.split('/'); let d=await folder(); for(const s of parts.slice(0,-1)) d=await d.getDirectoryHandle(s); await d.removeEntry(parts[parts.length-1]); }
  async function state(){ const ph={};
    for(const r of await photoAll()) ph[r.id]=r.ct ? 'L:'+r.enc+':'+r.iv+':'+(await sha(r.ct)) : 'P:'+(await sha(await r.blob.arrayBuffer()));
    return JSON.stringify({ houses:houses.map(h=>h.id+':'+(h.photos||[]).join(',')).sort(), tasks:tasks.map(t=>t.id).sort(), photos:ph }); }
  async function useFolder(){ const d=await folder(); await nbBkSet('folder',d); await nbBkSet('folderName','nb-backup'); return true; }
  let w=[]; const cw=FileSystemFileHandle.prototype.createWritable;
  FileSystemFileHandle.prototype.createWritable=function(...a){ w.push(this.name);
    if(window.__failOn && this.name.indexOf(window.__failOn)===0) return Promise.reject(new Error('test: the disk filled up'));
    return cw.apply(this,a); };
  const packs=[];
  function catchPacks(){ nbSaveFile=async(blob,name)=>{ packs.push({name, text:await blob.text()}); }; return true; }
  async function restore(entries){ await nbBkRestoreEntries(entries, ()=>{}); await new Promise(r=>setTimeout(r,300)); return true; }
  async function restoreFolder(){ return restore(await walk(await folder(),'')); }
  async function restorePacks(idx){ return restore(idx.map(i=>({ path:packs[i].name, file:new File([packs[i].text], packs[i].name) }))); }
  async function exportText(){ const cap=[]; const old=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){ cap.push(this.href); };
    try{ await exportData(); } finally{ HTMLAnchorElement.prototype.click=old; }
    return (await fetch(cap[0])).text(); }
  return { sha, bytes, addPhoto, addLocked, delPhoto, folder, walk, list, rm, state, useFolder, catchPacks, packs, restore, restoreFolder, restorePacks, exportText,
           writes:()=>{ const x=w; w=[]; return x; } };
})(); true`;

const backupNow = p => p.ev(`nbFolderBackup().then(()=>true)`);
const dataFiles = l => l.filter(x => /^notebuilt-folder-\d{8}-\d{9}\.json$/.test(x));
const photoFiles = l => l.filter(x => x.startsWith('photos/'));
const has = (l, id) => l.some(x => x.startsWith('photos/') && x.split('/').pop().startsWith(id + '-'));

// ---------- the checks, as functions so the mutants can reuse them ----------
async function folderCycle(p) {
  const r = {};
  await p.ev(`__b.useFolder()`);
  r.before = await p.ev(`__b.state()`);
  await backupNow(p);
  r.w1 = await p.ev(`__b.writes()`); r.l1 = await p.ev(`__b.list()`);
  r.d1 = await p.ev(`(async()=>{ const f=(await __b.walk(await __b.folder(),'')).find(x=>/^notebuilt-folder-/.test(x.path)); return f ? f.file.text() : null; })()`);
  r.same1 = await p.ev(`(async()=>{ const out={}; const files=await __b.walk(await __b.folder(),'');
    for(const r of await photoAll()){ const f=files.find(x=>x.path.startsWith('photos/') && x.path.split('/').pop().startsWith(r.id+'-'));
      out[r.id]= f ? (await __b.sha(await f.file.arrayBuffer()))===(await __b.sha(r.ct ? r.ct : await r.blob.arrayBuffer())) : false; }
    return out; })()`);
  r.lastBackupAt = await p.ev(`settings.lastBackupAt`);
  // add two, delete one, back up again
  await p.ev(`(async()=>{ await __b.addPhoto('p6','hA',8100,16,Date.parse('2026-12-20')); await __b.addPhoto('p7','hB',2700,17,Date.parse('2026-12-21')); await __b.delPhoto('p2'); return true; })()`);
  await sleep(1100);
  await backupNow(p);
  r.w2 = await p.ev(`__b.writes()`); r.l2 = await p.ev(`__b.list()`);
  await sleep(1100);
  await backupNow(p);
  r.w3 = await p.ev(`__b.writes()`); r.l3 = await p.ev(`__b.list()`);
  return r;
}
async function changedPhoto(p) {
  const r = {};
  r.old3 = (await p.ev(`__b.list()`)).find(x => x.startsWith('photos/') && x.split('/').pop().startsWith('p3-'));
  await p.ev(`(async()=>{ const rec=(await photoAll()).find(x=>x.id==='p3'); rec.blob=new Blob([__b.bytes(9900,99)],{type:'image/jpeg'}); await photoPut(rec); return true; })()`);
  await sleep(1100); await backupNow(p);
  r.w4 = await p.ev(`__b.writes()`); r.l4 = await p.ev(`__b.list()`);
  await sleep(1100); await backupNow(p);
  r.l5 = await p.ev(`__b.list()`);
  return r;
}
async function spotCheck(p) {
  const l = await p.ev(`__b.list()`);
  const f1 = l.find(x => x.startsWith('photos/') && x.split('/').pop().startsWith('p1-'));
  await p.ev(`__b.rm(${JSON.stringify(f1)}).then(()=>true)`);
  await sleep(1100); await backupNow(p);
  return { gone: f1, w: await p.ev(`__b.writes()`), back: (await p.ev(`__b.list()`)).includes(f1) };
}
async function interrupted(p) {
  const r = {};
  r.lists0 = dataFiles(await p.ev(`__b.list()`));
  await p.ev(`(async()=>{ await __b.addPhoto('p8','hA',3100,18,Date.parse('2026-12-22')); await __b.addPhoto('p9','hA',3900,19,Date.parse('2026-12-22')); window.__failOn='p9-'; return true; })()`);
  p.dialogs.length = 0;
  await sleep(1100); await backupNow(p);
  await p.ev(`window.__failOn=null; __b.writes(); true`);
  r.alert = p.dialogs.slice();
  r.lists1 = dataFiles(await p.ev(`__b.list()`));
  return r;
}
async function restoreRoundTrip(p) {
  const r = {};
  r.want = await p.ev(`__b.state()`);
  await p.ev(`(async()=>{ await __b.addPhoto('pX','hB',1234,77,Date.now()); houses.push({id:'hZ',name:'Not in the backup',category:'construction',address:'',status:'active',jobType:'',specs:[],photos:[],cover:null,notes:'',createdAt:1,updatedAt:1,schemaVersion:2}); persist.houses(); return true; })()`);
  p.dialogs.length = 0;
  await p.ev(`__b.restoreFolder()`);
  r.dialogs = p.dialogs.slice();
  r.got = await p.ev(`__b.state()`);
  return r;
}
async function missingFile(p) {
  // both kept lists need p6; take its file away — nothing may be touched
  const l = await p.ev(`__b.list()`);
  const f6 = l.find(x => x.startsWith('photos/') && x.split('/').pop().startsWith('p6-'));
  await p.ev(`__b.rm(${JSON.stringify(f6)}).then(()=>true)`);
  await p.ev(`(async()=>{ houses.push({id:'hS',name:'Sentinel',category:'construction',address:'',status:'active',jobType:'',specs:[],photos:[],cover:null,notes:'',createdAt:1,updatedAt:1,schemaVersion:2}); persist.houses(); return true; })()`);
  const before = await p.ev(`__b.state()`);
  p.dialogs.length = 0;
  await p.ev(`__b.restoreFolder()`);
  return { before, after: await p.ev(`__b.state()`), dialogs: p.dialogs.slice() };
}
async function partsCycle(p) {
  const r = {};
  await p.ev(`__b.catchPacks()`);
  r.before = await p.ev(`__b.state()`);
  await p.ev(`nbPackBackup(false).then(()=>true)`);
  await p.ev(`(async()=>{ await __b.addPhoto('p6','hA',8100,16,Date.parse('2026-12-20')); await __b.delPhoto('p2'); return true; })()`);
  await sleep(50);
  await p.ev(`nbPackBackup(false).then(()=>true)`);
  r.want = await p.ev(`__b.state()`);
  r.parts = await p.ev(`__b.packs.map(x=>{ const d=JSON.parse(x.text); return { name:x.name, app:d.app, set:d.set, part:d.part, bytes:Object.keys(d.bytes).sort(), photos:Object.keys(d.data.photos).sort() }; })`);
  r.ledger = await p.ev(`JSON.parse(localStorage.getItem('notebuilt.backupLedger'))`);
  // only the second part: refused, nothing touched
  await p.ev(`(async()=>{ houses.push({id:'hS',name:'Sentinel',category:'construction',address:'',status:'active',jobType:'',specs:[],photos:[],cover:null,notes:'',createdAt:1,updatedAt:1,schemaVersion:2}); persist.houses(); return true; })()`);
  const before2 = await p.ev(`__b.state()`);
  p.dialogs.length = 0;
  await p.ev(`__b.restorePacks([1])`);
  r.partialDialogs = p.dialogs.slice();
  r.partialUntouched = (await p.ev(`__b.state()`)) === before2;
  // both parts: back to how it was at the second backup
  p.dialogs.length = 0;
  await p.ev(`__b.restorePacks([0,1])`);
  r.full = await p.ev(`__b.state()`);
  return r;
}
async function freshSet(p) {
  p.dialogs.length = 0;
  await p.ev(`nbPackBackup(true).then(()=>true)`);
  const r = { dialogs: p.dialogs.slice() };
  r.parts = await p.ev(`__b.packs.map(x=>{ const d=JSON.parse(x.text); return { set:d.set, part:d.part, bytes:Object.keys(d.bytes).length }; })`);
  r.want = await p.ev(`__b.state()`);
  p.dialogs.length = 0;
  await p.ev(`__b.restorePacks([0,1,2])`);
  r.got = await p.ev(`__b.state()`);
  return r;
}
async function oneFileRefusesPart(p) {
  const before = await p.ev(`__b.state()`);
  p.dialogs.length = 0;
  await p.ev(`(async()=>{ const f=(await __b.walk(await __b.folder(),'')).find(x=>/^notebuilt-folder-/.test(x.path));
    await importData({ target:{ files:[f.file], value:'' } }); return true; })()`);
  return { dialogs: p.dialogs.slice(), untouched: (await p.ev(`__b.state()`)) === before };
}

// =====================================================================
console.log(`Backup folder gate — ${CHROME}`);
let p = await boot(NEW);

console.log('\n[1] first backup into the folder');
const F = await folderCycle(p);
const pf1 = photoFiles(F.l1);
ok(dataFiles(F.l1).length === 1, 'one data file', F.l1);
ok(pf1.length === 5 && pf1.filter(x => x.endsWith('.locked')).length === 1, 'five photo files, the locked one as .locked', pf1);
ok(pf1.every(x => /^photos\/\d{4}-\d{2}\/[A-Za-z0-9-]+-\d+\.(jpg|locked)$/.test(x)) && pf1.some(x => x.startsWith('photos/2026-11/')) && pf1.some(x => x.startsWith('photos/2026-12/')), 'filed by month, named <id>-<bytes>', pf1);
ok(Object.values(F.same1).length === 5 && Object.values(F.same1).every(Boolean), 'every file is byte-identical to the stored photo (the locked one is its ciphertext)', F.same1);
const D1 = JSON.parse(F.d1 || '{}');
ok(D1.app === 'notebuilt-folder' && D1.layout === 1 && D1.version === 3 && !/"b64"/.test(F.d1) && Object.values(D1.photos || {}).every(e => e.file && e.size > 0), 'the data file names every photo and holds no photo bytes', { app: D1.app, layout: D1.layout });
ok(D1.contents && D1.contents.photos === 5 && D1.contents.projects === 2 && D1.contents.tasks === 1, 'its contents block counts what it holds', D1.contents);
ok(F.w1.length === 6, 'six writes: five photos, then the data file', F.w1);
ok(F.w1[F.w1.length - 1].startsWith('notebuilt-folder-'), 'the data file is written last', F.w1);
ok(F.lastBackupAt > 1790000000000, 'the backup reminder knows a backup happened', F.lastBackupAt);

console.log('\n[2] add two photos, delete one, back up again');
ok(F.w2.length === 3 && F.w2.some(x => x.startsWith('p6-')) && F.w2.some(x => x.startsWith('p7-')), 'only the two new photos are written (plus the data file)', F.w2);
ok(dataFiles(F.l2).length === 2, 'two data files kept', dataFiles(F.l2));
ok(has(F.l2, 'p2'), 'the deleted photo is still there: the previous backup needs it', photoFiles(F.l2));

console.log('\n[3] back up again with nothing new');
ok(F.w3.length === 1, 'nothing but the data file is written', F.w3);
ok(dataFiles(F.l3).length === 2, 'still two data files: the oldest went', dataFiles(F.l3));
ok(!has(F.l3, 'p2'), 'the deleted photo is gone now that no kept backup needs it', photoFiles(F.l3));

console.log('\n[4] a photo that changes (rotated, drawn on) gets a new file');
const C = await changedPhoto(p);
const new3 = C.l4.filter(x => x.startsWith('photos/') && x.split('/').pop().startsWith('p3-'));
ok(C.w4.length === 2 && C.w4[0].startsWith('p3-9900.'), 'the changed photo is written under a new name', C.w4);
ok(new3.length === 2 && new3.includes(C.old3), 'its old file stays while the previous backup needs it', new3);
ok(!C.l5.includes(C.old3) && C.l5.some(x => x.split('/').pop().startsWith('p3-9900.')), 'and goes a backup later', C.l5.filter(x => x.includes('p3-')));

console.log('\n[5] a photo file deleted behind the app\'s back is written again');
const S = await spotCheck(p);
ok(S.back && S.w.some(x => x.startsWith('p1-')), 'the spot-check finds it and the next backup puts it back', S);

console.log('\n[6] a backup that fails halfway leaves the last one whole');
const IT = await interrupted(p);
ok(IT.alert.some(m => /did not finish/.test(m) && /still whole/.test(m)), 'it says it did not finish', IT.alert);
ok(JSON.stringify(IT.lists1) === JSON.stringify(IT.lists0), 'no new data file was written', [IT.lists0, IT.lists1]);
await p.ev(`(async()=>{ await __b.delPhoto('p8'); await __b.delPhoto('p9'); return true; })()`);
await sleep(1100); await backupNow(p); await p.ev(`__b.writes(); true`);

console.log('\n[7] restore from the folder');
const RT = await restoreRoundTrip(p);
ok(RT.dialogs.some(m => /This backup contains/.test(m) && /6 photos/.test(m)), 'the usual "this backup contains" confirm comes first', RT.dialogs);
ok(RT.got === RT.want, 'everything comes back exactly: projects, to-dos, plain photos and the locked one byte-identical', { want: RT.want.slice(0, 300), got: RT.got.slice(0, 300) });
ok(p.errors.length === 0, 'no uncaught errors so far', p.errors);

console.log('\n[8] a photo missing from the folder: restore refuses, nothing touched');
const MF = await missingFile(p);
ok(MF.dialogs.some(m => /missing 1 photo/.test(m) && /Nothing on this device was touched/.test(m)), 'it says which and how many', MF.dialogs);
ok(MF.after === MF.before, 'and this phone is exactly as it was', null);

console.log('\n[9] the one-file Restore turns away a part of a backup');
const OF = await oneFileRefusesPart(p);
ok(OF.dialogs.some(m => /one part of a backup\. Use Restore from backup folder instead/.test(m)), 'with a plain message', OF.dialogs);
ok(OF.untouched, 'and touches nothing');

console.log('\n[10] the page: Backup folder where Chrome can write to one');
await p.ev(`go('support'); true`); await sleep(300);
const page = await p.ev(`document.getElementById('app').innerText`);
ok(/BACKUP FOLDER/i.test(page) && /Backing up to nb-backup/.test(page) && /Back up now/.test(page) && /Change folder/.test(page), 'folder, last backup and its buttons', page.slice(0, 500));
ok(/Restore from backup folder/.test(page) && /Export/.test(page) && /Restore\b/.test(page), 'restore from the folder, and the one-file Export and Restore are still there');
const help = await p.ev(`HELP_COPY.backup`);
ok(/Backup folder \(Android\)/.test(help) && /Backup files \(iPhone\)/.test(help), 'the Backup help explains both');
ok(p.errors.length === 0, 'no uncaught errors on the page', p.errors);
await closePage(p);

console.log('\n[11] iPhone: backup files');
p = await boot(NEW);
await p.ev(`window.showDirectoryPicker=undefined; true`);
const PC = await partsCycle(p);
ok(PC.parts.length === 2 && PC.parts.every(x => x.app === 'notebuilt-pack' && /^notebuilt-part-[A-Z0-9]{4}-0[12]-\d{4}-\d{2}-\d{2}\.json$/.test(x.name)), 'two files, named by set and part', PC.parts.map(x => x.name));
ok(PC.parts[0].bytes.length === 5, 'the first holds every photo', PC.parts[0].bytes);
ok(JSON.stringify(PC.parts[1].bytes) === '["p6"]', 'the second holds only the new photo', PC.parts[1].bytes);
ok(!PC.parts[1].photos.includes('p2') && PC.parts[1].photos.includes('p6'), 'the newest data drops the deleted photo', PC.parts[1].photos);
ok(PC.partialDialogs.some(m => /part 1 of this backup is missing/.test(m)) && PC.partialUntouched, 'one part missing: refused, nothing touched', PC.partialDialogs);
ok(PC.full === PC.want, 'both parts: everything back as it was, deleted photo gone', null);
const FR = await freshSet(p);
ok(FR.parts.length === 3 && FR.parts[2].set !== FR.parts[0].set && FR.parts[2].part === 1 && FR.parts[2].bytes === 5, 'a fresh full backup starts a new set with every photo', FR.parts);
ok(FR.dialogs.some(m => m.includes('notebuilt-part-' + FR.parts[0].set) && /no longer needed/.test(m)), 'and names the older files that can go', FR.dialogs);
ok(FR.got === FR.want, 'restore picks the newest set when both are in the folder');
await p.ev(`go('support'); true`); await sleep(300);
const ipage = await p.ev(`document.getElementById('app').innerText`);
ok(/BACKUP FILES/i.test(ipage) && /Back up now/.test(ipage) && /Fresh full backup/.test(ipage) && /Or pick the backup files/.test(ipage) && !/Change folder/.test(ipage) && !/BACKUP FOLDER/.test(ipage), 'the page offers backup files instead of a folder', ipage.slice(0, 500));
ok(p.errors.length === 0, 'no uncaught errors', p.errors);
await closePage(p);

console.log('\n[12] the one-file Export is unchanged (byte for byte, minus its time)');
const exportOf = async url => { const q = await boot(url); const t = await q.ev(`__b.exportText()`); await closePage(q); const d = JSON.parse(t); delete d.exportedAt; return JSON.stringify(d); };
const eOld = await exportOf(OLD), eNew = await exportOf(NEW);
ok(eOld === eNew && eNew.length > 1000, `identical to ${OLD_REF}'s Export`, { old: eOld.length, new: eNew.length });
const rt = await boot(NEW);
const want = await rt.ev(`__b.state()`);
await rt.ev(`(async()=>{ const t=await __b.exportText(); await __b.addPhoto('pX','hB',1111,5,Date.now()); await importData({ target:{ files:[new File([t],'b.json')], value:'' } }); await new Promise(r=>setTimeout(r,300)); return true; })()`);
ok((await rt.ev(`__b.state()`)) === want, 'and its Restore still brings everything back');
await closePage(rt);

// ---------- mutants: each must be caught ----------
console.log('\n[13] mutants — every one must be caught');
const caught = async (name, fn, setup) => {
  const m = await boot(`${ORIGIN}/m-${name}.html`);
  if (setup) await m.ev(setup);
  let hit = false, why = '';
  try { const r = await fn(m); hit = r.hit; why = r.why; } catch (e) { hit = true; why = 'threw: ' + String(e.message).slice(0, 80); }
  await closePage(m);
  ok(hit, `mutant ${name} (${MUTANTS[name]}) is caught`, why);
};
await caught('nograce', async m => { const r = await folderCycle(m); return { hit: !has(r.l2, 'p2'), why: photoFiles(r.l2) }; });
await caught('nodedupe', async m => { const r = await folderCycle(m); return { hit: r.w2.length !== 3, why: r.w2 }; });
await caught('swallow', async m => { await folderCycle(m); const r = await interrupted(m); return { hit: JSON.stringify(r.lists1) !== JSON.stringify(r.lists0), why: r.lists1 }; });
await caught('nocheck', async m => { await folderCycle(m); const r = await missingFile(m); return { hit: r.after !== r.before, why: r.dialogs }; });
await caught('nospot', async m => { await folderCycle(m); const r = await spotCheck(m); return { hit: !r.back, why: r }; });
await caught('oneshot', async m => { const r = await partsCycle(m); return { hit: JSON.stringify(r.parts[1].bytes) !== '["p6"]', why: r.parts[1].bytes }; }, `window.showDirectoryPicker=undefined; true`);
await caught('noparts', async m => { const r = await partsCycle(m); return { hit: !r.partialUntouched, why: r.partialDialogs }; }, `window.showDirectoryPicker=undefined; true`);
await caught('exportdrift', async m => { const t = await m.ev(`__b.exportText()`); const d = JSON.parse(t); delete d.exportedAt; return { hit: JSON.stringify(d) !== eOld, why: 'export differs' }; });
await caught('onefilemsg', async m => { await folderCycle(m); const r = await oneFileRefusesPart(m); return { hit: !r.dialogs.some(x => /one part of a backup/.test(x)), why: r.dialogs }; });

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILED:\n  - ' + failures.join('\n  - ')); process.exit(1); }
process.exit(0);
