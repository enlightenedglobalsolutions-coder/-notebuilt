#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — backups that add only what's new (Android folder, iPhone files)
Run from the Notebuilt repo folder (index.html):
    python3 fix_nb_backup_folder.py

Thread th_nb_backup_folder. Decided by Edwin 2026-12-22: one true backup
of the photos, each backup adding only new ones; a photo deleted in
Notebuilt comes out of the backup too; Android and iPhone both; the
one-file Export/Restore stays as it is.

WHY
---
Every Export writes every photo again, so each backup is as big as the
whole app and they pile up on the phone. Now a backup adds only what's new.

WHAT CHANGES (index.html only)
- Android (Chrome 132+; desktop Chrome too): "Backup folder" on the Support
  & Backup page. Pick a folder once; Back up now writes only new photos as
  ordinary files (photos/<year-month>/<id>-<bytes>.<ext>; a locked photo is
  a .locked file holding its ciphertext exactly as stored), then the data
  file LAST (notebuilt-folder-<stamp>.json), read back before anything is
  removed. The two newest data files are kept; a photo file goes once
  neither names it, so a deleted photo leaves two backups later and the
  backup before the newest always restores complete. Changed photos get a
  new name, so a file a kept list points at is never overwritten. Photo
  folders are never listed (Chrome on Android stalls on big folders); each
  backup spot-checks about 50 files by name and rewrites any gone missing.
  The folder handle lives in its own database, notebuilt-backup v1 — the
  notebuilt database is never opened at another version.
- iPhone (Safari can't write into a folder): "Backup files". Each backup
  is one file (notebuilt-part-<set>-<nn>-<date>.json): all the data plus
  only photos not in an earlier part of the set. A fresh full backup starts
  a new set and names the old files that can go; the page offers it once
  more than 30% of the set is deleted or changed photos, or at 20 parts.
- Restore from backup folder (both): picks the folder (or, on iPhone, the
  files), checks every photo is there at the right size BEFORE touching
  anything, then runs nbRestore(): the one-file Restore's own path — same
  hostile-value check, crew check, manifest confirm, vault gate, re-seal.
- Refactors, behaviour unchanged: exportData() builds its file through
  nbBackupDump() (the dump, defined once); importData() hands over to
  nbRestore() after reading the file. The one-file Restore turns away a
  backup part with a plain message instead of failing halfway.
- Copy: the Backup help gains the folder and the files.

GATE
----
node test_backup_folder.mjs <folder holding the new index.html>
Real headless Chrome over raw CDP, no deps. The browser's own private file
system stands in for the picked folder. Backup, add, delete, back up again,
restore round trips (plain and locked photos byte-identical), a missing
file, a part of a set missing, the one-file Export byte-identical to the
build before this one, and mutants for every guarded mistake.

Backs up first, exact-match anchors asserted ==1, every edit undone again in
memory to prove nothing else changed, every inline script block
syntax-checked, restored from backup on any failure.
"""
import shutil
import sys
from pathlib import Path

# The shared guards. One source of truth — if they cannot be imported, that is
# a hard stop, not a reason to continue without a backup or a syntax check.
sys.path.insert(0, "/Volumes/AI Storage/EGS/platform")
try:
    from fixscript import backup, apply_edits, EditError, check_html
except ImportError as e:
    print(f"❌ cannot import platform/fixscript.py ({e}) — refusing to edit unguarded.")
    sys.exit(1)

INDEX = Path("index.html")
# Refuse to write when the syntax check cannot actually run (no node).
ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


BACKUP_BLOCK = r"""/* ============================================================
   FOLDER_BACKUP — backups that add only what's new
   ------------------------------------------------------------
   Decided by Edwin, 2026-12-22: one true backup of the photos, each backup
   adding only new ones; a photo deleted in Notebuilt comes out of the
   backup too; Android and iPhone both; the one-file Export/Restore stays.

   ANDROID (and desktop Chrome): a folder picked once. Photos are ordinary
   files, photos/<year-month>/<id>-<bytes>.<ext>; a locked photo is a
   .locked file holding its ciphertext exactly as stored, never a readable
   copy. The data file (notebuilt-folder-<stamp>.json: everything but photo
   bytes) is written LAST and read back, so an interrupted backup leaves
   the previous one whole. The two newest data files are kept, and a photo
   file goes once neither of them needs it: a deleted photo leaves the
   folder two backups later, so the backup before the newest always
   restores complete. A changed photo gets a new name (its size is in it),
   so a file a kept data file points at is never overwritten. Photo folders
   are never listed, only opened by name: Chrome on Android stalls listing
   big folders.

   IPHONE (Safari cannot write into a folder): each backup is ONE file, all
   the data plus only the photos not already in an earlier file of the same
   set (notebuilt-part-<set>-<nn>-<date>.json). What each part holds is kept
   in NB_BK_LEDGER. A deleted photo stays inside files already saved —
   nothing here can rewrite them — and is skipped at restore. A fresh full
   backup starts a new set, after which the older set's files can go.

   RESTORE (both): pick the backup folder (or, on iPhone, the files). Every
   photo is checked present and the right size BEFORE anything on this
   phone is touched; then nbRestore() — the one-file Restore's own path,
   same checks, same vault gate, same confirm — does the rest.
   ============================================================ */
const NB_BK_DB='notebuilt-backup';            /* its own database: never bump 'notebuilt' */
const NB_BK_LEDGER='notebuilt.backupLedger';   /* iPhone: what each part of the set holds */
const NB_BK_KEEP=2;                            /* data files kept in the folder */
const NB_BK_DATA_RE=/^notebuilt-folder-\d{8}-\d{9}\.json$/;
const NB_BK_FILE_RE=/^(\d{4}-\d{2}|undated)\/[A-Za-z0-9-]+\.(jpg|png|webp|locked)$/;

function nbBkDb(){ return new Promise((res,rej)=>{ const q=indexedDB.open(NB_BK_DB,1);
  q.onupgradeneeded=()=>q.result.createObjectStore('kv'); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); }
async function nbBkGet(k){ const d=await nbBkDb(); return new Promise((res,rej)=>{
  const r=d.transaction('kv','readonly').objectStore('kv').get(k); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
async function nbBkSet(k,v){ const d=await nbBkDb(); return new Promise((res,rej)=>{
  const t=d.transaction('kv','readwrite'); t.objectStore('kv').put(v,k); t.oncomplete=res; t.onerror=()=>rej(t.error); }); }

function nbBkCanFolder(){ return typeof window.showDirectoryPicker==='function'; }
function nbBkLocked(p){ return isEncPhoto(p) || isEnvPhoto(p); }
function nbBkExt(p){ if(nbBkLocked(p)) return 'locked';
  const t=(p.blob && p.blob.type) || 'image/jpeg'; return t==='image/png' ? 'png' : (t==='image/webp' ? 'webp' : 'jpg'); }
function nbBkSize(p){ return nbBkLocked(p) ? p.ct.byteLength : (p.blob ? p.blob.size : 0); }
function nbBkMonth(ts){ const d=new Date(ts||0); return (!ts || isNaN(d)) ? 'undated' : d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); }
function nbBkStamp(){ const d=new Date(), z=(n,w)=>String(n).padStart(w||2,'0');
  return d.getFullYear()+z(d.getMonth()+1)+z(d.getDate())+'-'+z(d.getHours())+z(d.getMinutes())+z(d.getSeconds())+z(d.getMilliseconds(),3); }
function nbBkOkFile(f){ return typeof f==='string' && NB_BK_FILE_RE.test(f); }
function nbBkPlural(n,w){ return n+' '+w+(n===1?'':'s'); }

/* A photo's entry without its bytes: the one-file backup's fields, in its
   order, plus the type of a plain photo and the size of the stored bytes. */
function nbBkEntry(p){
  let e;
  if(isEncPhoto(p)) e={ enc:1, iv:p.iv, type:p.type||'image/jpeg', houseId:p.houseId, createdAt:p.createdAt };
  else if(isEnvPhoto(p)) e={ env:1, ek:p.ek, iv:p.iv, type:p.type||'image/jpeg', houseId:p.houseId, createdAt:p.createdAt };
  else e={ houseId:p.houseId, createdAt:p.createdAt, type:(p.blob && p.blob.type) || 'image/jpeg' };
  if(p.cropped) e.cropped=true;
  e.size=nbBkSize(p);
  return e;
}
async function nbBkBytes(p){ return nbBkLocked(p) ? new Uint8Array(p.ct) : new Uint8Array(await p.blob.arrayBuffer()); }

/* One backup at a time; the progress card always goes. */
let _nbBkBusy=false;
async function nbBkRun(fn){
  if(_nbBkBusy) return; _nbBkBusy=true;
  try{ return await fn(); } finally{ _nbBkBusy=false; vaultBusyDone(); }
}

/* ---------- the folder (Android) ---------- */
let _nbBk={ loaded:false, folder:null, last:null };
async function nbBkLoadInfo(){
  try{ _nbBk.folder=(await nbBkGet('folderName'))||null; _nbBk.last=(await nbBkGet('lastFolderBackup'))||null; }catch(e){}
  _nbBk.loaded=true;
}
async function nbBkFolder(){
  let dir=null; try{ dir=await nbBkGet('folder'); }catch(e){}
  if(!dir) return null;
  try{
    let st=await dir.queryPermission({mode:'readwrite'});
    if(st!=='granted') st=await dir.requestPermission({mode:'readwrite'});
    return st==='granted' ? dir : false;
  }catch(e){ return false; }
}
async function nbBkChooseFolder(){
  if(!nbBkCanFolder()) return;
  let dir;
  try{ dir=await window.showDirectoryPicker({ id:'notebuilt-backup', mode:'readwrite' }); }
  catch(e){ return; }                                   /* cancelled */
  await nbBkSet('folder',dir); await nbBkSet('folderName',dir.name); await nbBkSet('lastFolderBackup',null);
  _nbBk.folder=dir.name; _nbBk.last=null; render();
  return nbFolderBackup();
}
async function nbBkWrite(dirH, name, data){
  const fh=await dirH.getFileHandle(name,{create:true}); const w=await fh.createWritable();
  await w.write(data); await w.close();
}
/* The data files in the folder, newest first. The folder's top level only
   ever holds these and the photos folder, so listing it is cheap. */
async function nbBkDataFiles(dir){
  const out=[];
  for await (const [name,h] of dir.entries()) if(h.kind==='file' && NB_BK_DATA_RE.test(name)) out.push(name);
  return out.sort().reverse();
}
async function nbBkReadData(file){
  try{ const d=JSON.parse(await file.text());
       return (d && d.app==='notebuilt-folder' && d.photos && typeof d.photos==='object') ? d : null; }
  catch(e){ return null; }
}

async function nbFolderBackup(){
  return nbBkRun(async()=>{
    const dir=await nbBkFolder();
    if(dir===null){ toast('Choose a backup folder first'); return; }
    if(dir===false){ toast('Notebuilt needs your OK to use the backup folder'); return; }
    try{
      await vaultBusy('Backing up','reading the backup folder',0);
      const names=await nbBkDataFiles(dir), lists=[];
      for(const n of names){ const d=await nbBkReadData(await (await dir.getFileHandle(n)).getFile()); if(d) lists.push({name:n,d}); }
      /* what the folder already holds: every file a readable data file names */
      const have=new Set();
      for(const l of lists) for(const e of Object.values(l.d.photos)) if(e && nbBkOkFile(e.file)) have.add(e.file);
      const photos=await photoAll(), photoData={}, todo=[], held=[];
      for(const p of photos){
        const e=nbBkEntry(p); e.file=nbBkMonth(p.createdAt)+'/'+p.id+'-'+e.size+'.'+nbBkExt(p);
        photoData[p.id]=e;
        (have.has(e.file) ? held : todo).push(p);
      }
      const pdir=await dir.getDirectoryHandle('photos',{create:true}), months=new Map();
      const month=async m=>{ if(!months.has(m)) months.set(m, await pdir.getDirectoryHandle(m,{create:true})); return months.get(m); };
      /* Spot-check about 50 of the files the folder should already hold, a
         different slice each time, so one that went missing behind the app's
         back is written again instead of the backup quietly staying broken. */
      let turn=0; try{ turn=(await nbBkGet('checkTurn'))||0; }catch(err){}
      const slices=Math.max(1, Math.ceil(held.length/50));
      for(let j=turn%slices; j<held.length; j+=slices){
        const e=photoData[held[j].id], [m,f]=e.file.split('/');
        let ok=false;
        try{ ok=(await (await (await month(m)).getFileHandle(f)).getFile()).size===e.size; }catch(err){}
        if(!ok) todo.push(held[j]);
      }
      try{ await nbBkSet('checkTurn', turn+1); }catch(err){}
      let i=0;
      for(const p of todo){
        const [m,name]=photoData[p.id].file.split('/');
        await month(m);
        await vaultBusy('Backing up','photo '+(++i)+' of '+todo.length, Math.round(i*90/todo.length));
        await nbBkWrite(await month(m), name, nbBkLocked(p) ? p.ct : p.blob);
      }
      /* the data file, LAST, and read back before anything is removed */
      await vaultBusy('Backing up','saving the list of what is in it',93);
      const data=Object.assign(await nbBackupDump(photoData), { app:'notebuilt-folder', layout:1 });
      let name='notebuilt-folder-'+nbBkStamp()+'.json';
      while(names.includes(name)){ await new Promise(r=>setTimeout(r,5)); name='notebuilt-folder-'+nbBkStamp()+'.json'; }
      await nbBkWrite(dir, name, JSON.stringify(data));
      if(!(await nbBkReadData(await (await dir.getFileHandle(name)).getFile()))) throw new Error('the new backup list could not be read back');
      /* keep the newest two lists; a photo file goes once neither names it */
      await vaultBusy('Backing up','tidying up',97);
      const kept=[name].concat(lists.filter(l=>l.name!==name).slice(0,NB_BK_KEEP-1).map(l=>l.name));
      const keep=new Set(Object.values(photoData).map(e=>e.file));
      for(const l of lists) if(kept.includes(l.name)) for(const e of Object.values(l.d.photos)) if(e && nbBkOkFile(e.file)) keep.add(e.file);
      const gone=new Set(); let removed=0;
      for(const l of lists) for(const e of Object.values(l.d.photos)){
        if(!e || !nbBkOkFile(e.file) || keep.has(e.file) || gone.has(e.file)) continue;
        gone.add(e.file);
        const [m,f]=e.file.split('/');
        try{ await (await pdir.getDirectoryHandle(m)).removeEntry(f); removed++; }catch(err){}
      }
      for(const n of names) if(!kept.includes(n)){ try{ await dir.removeEntry(n); }catch(err){} }
      settings.lastBackupAt=now(); persist.settings();
      _nbBk.last={ at:now(), photos:photos.length, written:todo.length, removed };
      await nbBkSet('lastFolderBackup', _nbBk.last);
      vaultBusyDone(); render();
      toast((todo.length||removed)
        ? 'Backed up \u2014 '+nbBkPlural(todo.length,'new photo')+(removed?', '+removed+' removed':'')
        : 'Backed up \u2014 no new photos');
    }catch(err){
      vaultBusyDone();
      alert('The backup did not finish: '+((err && err.message) || err)
        +(err && err.name==='NotFoundError' ? '\n\nThe backup folder may have been moved or deleted. Choose it again.' : '')
        +'\n\nThe last backup in the folder is still whole.');
    }
  });
}

/* ---------- backup files (iPhone) ---------- */
function nbBkLedger(){
  try{ const v=JSON.parse(localStorage.getItem(NB_BK_LEDGER)||'null');
       return (v && v.v===1 && typeof v.set==='string' && Array.isArray(v.parts)) ? v : null; }
  catch(e){ return null; }
}
function nbBkLedgerSave(l){ try{ localStorage.setItem(NB_BK_LEDGER, JSON.stringify(l)); }catch(e){} }
function nbBkNewSet(){
  const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r=crypto.getRandomValues(new Uint8Array(4));
  let s=''; for(const b of r) s+=a[b%a.length]; return s;
}
/* One place a backup file leaves the app, so it can be watched in a test. */
async function nbSaveFile(blob, name){
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
}
async function nbPackBackup(fresh){
  return nbBkRun(async()=>{
    try{
      await vaultBusy('Backing up','gathering photos',0);
      const photos=await photoAll(), old=nbBkLedger();
      const L=(!fresh && old) ? old : { v:1, set:nbBkNewSet(), parts:[] };
      const where=new Map();                        /* "<id>-<bytes>.<ext>" -> part */
      for(const pt of L.parts) for(const k of (pt.files||[])) where.set(k, pt.n);
      const n=(L.parts.length ? L.parts[L.parts.length-1].n : 0)+1;
      const photoData={}, bytes={}, files=[], current=new Set();
      let i=0;
      for(const p of photos){
        const e=nbBkEntry(p), key=p.id+'-'+e.size+'.'+nbBkExt(p);
        current.add(key);
        if(where.has(key)) e.part=where.get(key);
        else { e.part=n; bytes[p.id]=b64FromBytes(await nbBkBytes(p)); files.push(key); }
        photoData[p.id]=e;
        await vaultBusy('Backing up','photo '+(++i)+' of '+photos.length, Math.round(i*90/Math.max(1,photos.length)));
      }
      const data=await nbBackupDump(photoData);
      const pack={ app:'notebuilt-pack', layout:1, set:L.set, part:n, exportedAt:data.exportedAt, data, bytes };
      const fname='notebuilt-part-'+L.set+'-'+String(n).padStart(2,'0')+'-'+todayKey()+'.json';
      await nbSaveFile(new Blob([JSON.stringify(pack)],{type:'application/json'}), fname);
      L.parts.push({ n, at:data.exportedAt, file:fname, files });
      /* what the set holds that is no longer in the app (deleted or changed photos) */
      let total=0, waste=0;
      for(const pt of L.parts) for(const k of pt.files){
        const b=parseInt((k.match(/-(\d+)\.[a-z]+$/)||[])[1]||'0',10); total+=b; if(!current.has(k)) waste+=b; }
      L.total=total; L.waste=waste;
      nbBkLedgerSave(L);
      settings.lastBackupAt=now(); persist.settings();
      vaultBusyDone(); render();
      if(fresh && old && old.set!==L.set)
        alert('Fresh full backup saved as '+fname+'.\n\nThe older backup files, the ones whose names start with notebuilt-part-'
          +old.set+', are no longer needed. You can delete them in the Files app.');
      else toast(n===1 ? 'Full backup saved \u2014 keep it with the others' : 'Backup saved \u2014 '+nbBkPlural(files.length,'new photo'));
    }catch(err){ vaultBusyDone(); alert('The backup did not finish: '+((err && err.message) || err)); }
  });
}

/* ---------- restore, from a folder or from backup files ---------- */
async function nbBkRestorePicked(e){
  const files=e.target.files ? Array.from(e.target.files) : [];
  const reset=()=>{ try{ e.target.value=''; }catch(err){} };
  if(!files.length){ reset(); return; }
  /* webkitRelativePath is "<picked folder>/<path inside it>"; a plain pick has none */
  const entries=files.map(f=>({ file:f, path:f.webkitRelativePath ? f.webkitRelativePath.split('/').slice(1).join('/') : f.name }));
  return nbBkRestoreEntries(entries, reset);
}
async function nbBkRestoreEntries(entries, reset){
  const byPath=new Map(entries.map(x=>[x.path, x.file]));
  const lists=entries.map(x=>x.path).filter(p=>NB_BK_DATA_RE.test(p)).sort().reverse();
  if(lists.length) return nbBkRestoreFolder(lists, byPath, reset);
  const parts=entries.filter(x=>/^notebuilt-part-[A-Z0-9]+-\d+-[0-9-]+\.json$/.test(x.path.split('/').pop()));
  if(parts.length) return nbBkRestoreParts(parts, reset);
  reset();
  alert('Could not restore: there is no Notebuilt backup there.\n\nPick the folder your backups are in. Nothing on this device was touched.');
}
async function nbBkRestoreFolder(lists, byPath, reset){
  let newest=null;
  for(const name of lists){
    const d=await nbBkReadData(byPath.get(name));
    if(!d) continue;
    let missing=0;
    for(const p of Object.values(d.photos)){
      const f=(p && nbBkOkFile(p.file)) ? byPath.get('photos/'+p.file) : null;
      if(!f || f.size!==p.size) missing++;
    }
    if(missing){ if(!newest) newest={ missing }; continue; }
    if(newest && !confirm('The newest backup in this folder is missing '+nbBkPlural(newest.missing,'photo')
        +'. The one before it is complete \u2014 restore that one instead?')){ reset(); return; }
    /* Locked photos come along inline, so the vault's re-seal works on them
       exactly as it does for a one-file backup. Plain photos are read one at
       a time while restoring, never all held at once. */
    for(const p of Object.values(d.photos))
      if(p.enc===1 || p.env===1) p.b64=b64FromBytes(new Uint8Array(await byPath.get('photos/'+p.file).arrayBuffer()));
    d.app='notebuilt';
    return nbRestore(d, reset, async(id,p)=>new Uint8Array(await byPath.get('photos/'+p.file).arrayBuffer()));
  }
  reset();
  alert('Could not restore: '+(newest ? 'the backup in this folder is missing '+nbBkPlural(newest.missing,'photo')+'.'
                                       : 'the backup list in this folder could not be read.')
    +'\n\nNothing on this device was touched.');
}
async function nbBkRestoreParts(entries, reset){
  const parts=[];
  for(const x of entries){
    let d=null; try{ d=JSON.parse(await x.file.text()); }catch(err){}
    if(d && d.app==='notebuilt-pack' && typeof d.set==='string' && Number.isInteger(d.part)
       && d.data && d.data.photos && typeof d.data.photos==='object' && d.bytes && typeof d.bytes==='object') parts.push(d);
  }
  if(!parts.length){ reset(); alert('Could not restore: none of those files is a Notebuilt backup.\n\nNothing on this device was touched.'); return; }
  /* the newest file decides which set, and its data is what comes back */
  parts.sort((a,b)=>(b.exportedAt||0)-(a.exportedAt||0) || b.part-a.part);
  const top=parts[0], byPart=new Map(parts.filter(p=>p.set===top.set).map(p=>[p.part,p]));
  const d=top.data, need=new Set();
  for(const [id,p] of Object.entries(d.photos)){
    const src=p ? byPart.get(p.part) : null;
    if(!src || typeof src.bytes[id]!=='string'){ need.add(p ? p.part : '?'); continue; }
    p.b64=src.bytes[id];
  }
  if(need.size){
    reset();
    alert('Could not restore: '+(need.size===1?'part ':'parts ')+Array.from(need).sort((a,b)=>a-b).join(', ')
      +' of this backup '+(need.size===1?'is':'are')+' missing.\n\nPick all the files whose names start with notebuilt-part-'
      +top.set+'. Nothing on this device was touched.');
    return;
  }
  d.app='notebuilt';
  return nbRestore(d, reset, null);
}

/* ---------- the Support & Backup page ---------- */
function nbBackupCardsHtml(){
  if(!_nbBk.loaded){ _nbBk.loaded=true; nbBkLoadInfo().then(()=>{ if(view.name==='support') render(); }); }
  const lab=t=>`<div class="sec-head"><span class="label">${t}</span><span class="rule"></span></div>`;
  const note=t=>`<div class="card muted" style="font-size:13.5px;line-height:1.6">${t}</div>`;
  const restore=`<label class="btn block" style="margin:10px 0 ${nbBkCanFolder()?'22':'8'}px;display:flex;align-items:center;justify-content:center;gap:8px">${I.upload} Restore from backup folder<input type="file" hidden webkitdirectory data-bk-restore-dir></label>`;
  if(nbBkCanFolder()){
    const f=_nbBk.folder, l=_nbBk.last;
    return lab('Backup folder')
      + note(f ? `Backing up to <b style="color:var(--paper)">${esc(f)}</b>. `
                 +(l ? `Last backup ${esc(relDate(l.at))}, ${esc(nbBkPlural(l.photos,'photo'))} in it.` : 'Nothing in it yet.')
                 +` Each backup adds only new photos, and photos you delete come out of it two backups later.`
               : 'Pick a folder once. Each backup then adds only the photos that are new, as ordinary photo files, and photos you delete come out of it too.')
      + `<div class="row" style="gap:10px;margin:10px 0 0">`
      + (f ? `<button class="btn primary" style="flex:1" data-bk-now>${I.download} Back up now</button><button class="btn" style="flex:1" data-bk-choose>Change folder</button>`
           : `<button class="btn primary" style="flex:1" data-bk-choose>${I.download} Choose backup folder</button>`)
      + `</div>` + restore;
  }
  const L=nbBkLedger(), lastPart=L && L.parts.length ? L.parts[L.parts.length-1] : null;
  const heavy=L && ((L.total && L.waste>0.3*L.total) || L.parts.length>=20);
  return lab('Backup files')
    + note('Each backup saves your projects and notes plus only the photos added since the last one. Keep the files together in one folder in Files.'
           +(lastPart ? ` Last backup: part ${lastPart.n}, ${esc(relDate(lastPart.at))}.` : ''))
    + (heavy ? note(`Older backup files hold ${Math.round(L.waste/1048576)} MB of photos you have since deleted or changed. A fresh full backup starts a new set, and then the older files can go.`) : '')
    + `<div class="row" style="gap:10px;margin:10px 0 0"><button class="btn primary" style="flex:1" data-bk-pack>${I.download} Back up now</button>`
    + (L ? `<button class="btn" style="flex:1" data-bk-fresh>Fresh full backup</button>` : '') + `</div>`
    + restore
    + `<label class="btn block" style="margin:0 0 22px;display:flex;align-items:center;justify-content:center;gap:8px">${I.upload} Or pick the backup files<input type="file" hidden multiple accept="application/json,.json" data-bk-restore-files></label>`;
}
function nbBackupBind(){
  const q=s=>$app.querySelector(s);
  const ch=q('[data-bk-choose]'); if(ch) ch.onclick=()=>nbBkChooseFolder();
  const bn=q('[data-bk-now]'); if(bn) bn.onclick=()=>nbFolderBackup();
  const pk=q('[data-bk-pack]'); if(pk) pk.onclick=()=>nbPackBackup(false);
  const fr=q('[data-bk-fresh]'); if(fr) fr.onclick=()=>nbPackBackup(true);
  const rd=q('[data-bk-restore-dir]'); if(rd) rd.onchange=nbBkRestorePicked;
  const rf=q('[data-bk-restore-files]'); if(rf) rf.onchange=nbBkRestorePicked;
}"""

# ---- the edits ------------------------------------------------------------
# Exact strings, never regex, cut from the live file. Each must match ONCE.
INDEX_EDITS = [
    (r"""  /* CHUNK13_RENAME_BACKUP */
  /* The salt and verifier have to travel with the data, or a restored protected
     project could never be opened again by anyone. The passphrase itself is not
     in here and cannot be — nothing derived from it is stored anywhere. */
  /* BACKUP_V3 — categories and the whole settings object travel too. Until
     version 3 they did not, so every restore quietly landed on defaults with
     none of your custom categories, and the file said nothing about it. The
     contents block is that missing sentence: what this file holds, in its own
     words, readable without running anything. */
  /* SCHEMA — `version:3` here is the EXPORT FORMAT of this file and nothing
     else. The settings shape number rides inside `settings` below, and
     each project carries its own `schemaVersion` inside `houses`. This one
     tells a reader what the FILE holds, those tell a load what shape the
     data is in. They are never compared. */
  /* CREW — every crew list rides in the backup (spec §6 rule 8), judged on
     the way out as it is on the way in. One from a newer build travels as
     it sits. If they cannot be read, the file carries NO crew section —
     never an empty one, which a restore would take for "there are none". */
  let crewDump=null;
  try{
    const out=[];
    for(const r of await crewAll()){ const j=crewJudge(r); if(j.ok) out.push(j.rec); }
    crewDump=out;
  }catch(e){ console.warn('Notebuilt: crew lists could not be read for the backup',e); }
  const dump={ app:'notebuilt', version:3, exportedAt:now(), houses, tasks, notes, photos:photoData,
               vault: settings.vault || null,
               categories: categories,
               settings: settings,
               crew: crewDump,
               contents:{ projects:houses.length, tasks:tasks.length, notes:notes.length,
                          photos:Object.keys(photoData).length,
                          categories:(categories||[]).length,
                          settings:true, vault:!!settings.vault, crewLists:crewDump?crewDump.length:null } };
""",
     r"""  const dump=await nbBackupDump(photoData);
""",
     'exportData builds through nbBackupDump()'),

    (r"""async function exportData(){
""",
     r"""/* FOLDER_BACKUP — one definition of what a backup holds. The one-file Export,
   the backup folder and the iPhone backup files all build their data here,
   so they can never drift apart. The caller decides the photo entries: with
   the bytes inline (Export) or without them (the folder and the files). */
async function nbBackupDump(photoData){
  /* CHUNK13_RENAME_BACKUP */
  /* The salt and verifier have to travel with the data, or a restored protected
     project could never be opened again by anyone. The passphrase itself is not
     in here and cannot be — nothing derived from it is stored anywhere. */
  /* BACKUP_V3 — categories and the whole settings object travel too. Until
     version 3 they did not, so every restore quietly landed on defaults with
     none of your custom categories, and the file said nothing about it. The
     contents block is that missing sentence: what this file holds, in its own
     words, readable without running anything. */
  /* SCHEMA — `version:3` here is the EXPORT FORMAT of this file and nothing
     else. The settings shape number rides inside `settings` below, and
     each project carries its own `schemaVersion` inside `houses`. This one
     tells a reader what the FILE holds, those tell a load what shape the
     data is in. They are never compared. */
  /* CREW — every crew list rides in the backup (spec §6 rule 8), judged on
     the way out as it is on the way in. One from a newer build travels as
     it sits. If they cannot be read, the file carries NO crew section —
     never an empty one, which a restore would take for "there are none". */
  let crewDump=null;
  try{
    const out=[];
    for(const r of await crewAll()){ const j=crewJudge(r); if(j.ok) out.push(j.rec); }
    crewDump=out;
  }catch(e){ console.warn('Notebuilt: crew lists could not be read for the backup',e); }
  const dump={ app:'notebuilt', version:3, exportedAt:now(), houses, tasks, notes, photos:photoData,
               vault: settings.vault || null,
               categories: categories,
               settings: settings,
               crew: crewDump,
               contents:{ projects:houses.length, tasks:tasks.length, notes:notes.length,
                          photos:Object.keys(photoData).length,
                          categories:(categories||[]).length,
                          settings:true, vault:!!settings.vault, crewLists:crewDump?crewDump.length:null } };
  return dump;
}
async function exportData(){
""",
     'nbBackupDump() — the dump, defined once'),

    (r"""  }catch(err){ reset(); alert('Could not restore: '+err.message); return; }

  /* IMPORT_SAFE — refuse a hostile value before the manifest is even shown,""",
     r"""  }catch(err){ reset(); alert('Could not restore: '+err.message); return; }
  return nbRestore(d, reset, null);
}
/* FOLDER_BACKUP — everything a restore does once it has the backup's data,
   shared by the one-file Restore and the backup folder / backup files.
   readPhoto(id, entry) supplies a photo's bytes when the data carries none
   inline; the one-file Restore passes null and nothing changes for it. */
async function nbRestore(d, reset, readPhoto){

  /* IMPORT_SAFE — refuse a hostile value before the manifest is even shown,""",
     'importData hands over to nbRestore()'),

    (r"""    if(d.app!=='notebuilt' && d.app!=='punchlist') throw new Error('Not a Notebuilt backup');""",
     r"""    /* FOLDER_BACKUP — a backup folder's list or an iPhone backup part carries no photos of its own */
    if(d.app==='notebuilt-folder' || d.app==='notebuilt-pack') throw new Error('that file is one part of a backup. Use Restore from backup folder instead');
    if(d.app!=='notebuilt' && d.app!=='punchlist') throw new Error('Not a Notebuilt backup');""",
     'the one-file Restore turns away a part of a backup'),

    (r"""      if(p.enc===1) rec={id, enc:1, iv:p.iv, ct:bytesFromB64(p.b64).buffer,
                         type:p.type||'image/jpeg', houseId:p.houseId, createdAt:p.createdAt};
      else if(p.env===1) rec={id, env:1, ek:p.ek, iv:p.iv, ct:bytesFromB64(p.b64).buffer,
                         type:p.type||'image/jpeg', houseId:p.houseId, createdAt:p.createdAt};
      else rec={id, blob:b64ToBlob(p.b64), houseId:p.houseId, createdAt:p.createdAt};""",
     r"""      /* FOLDER_BACKUP — the bytes are inline (b64) as always, or read from the backup folder */
      if(p.enc===1) rec={id, enc:1, iv:p.iv, ct:(await nbRestoreBytes(id,p,readPhoto)).buffer,
                         type:p.type||'image/jpeg', houseId:p.houseId, createdAt:p.createdAt};
      else if(p.env===1) rec={id, env:1, ek:p.ek, iv:p.iv, ct:(await nbRestoreBytes(id,p,readPhoto)).buffer,
                         type:p.type||'image/jpeg', houseId:p.houseId, createdAt:p.createdAt};
      else rec={id, blob:(p.b64!=null ? b64ToBlob(p.b64) : new Blob([await nbRestoreBytes(id,p,readPhoto)],{type:p.type||'image/jpeg'})),
                houseId:p.houseId, createdAt:p.createdAt};""",
     'restore reads photo bytes inline or from the folder'),

    (r"""    <div class="muted" style="font-size:12.5px;line-height:1.6;margin:0 0 22px">Restoring replaces everything currently in the app. Protected projects come back <b style="color:var(--paper)">locked</b> &mdash; you'll need the passphrase they were made with, and nothing in the file can stand in for it.</div>
""",
     r"""    <div class="muted" style="font-size:12.5px;line-height:1.6;margin:0 0 22px">Restoring replaces everything currently in the app. Protected projects come back <b style="color:var(--paper)">locked</b> &mdash; you'll need the passphrase they were made with, and nothing in the file can stand in for it.</div>
    ${nbBackupCardsHtml()}
""",
     'Support page shows the backup folder / backup files'),

    (r"""  const imp=$app.querySelector('[data-import]'); if(imp) imp.onchange=importData;
""",
     r"""  const imp=$app.querySelector('[data-import]'); if(imp) imp.onchange=importData;
  nbBackupBind();                                  /* FOLDER_BACKUP */
""",
     'the new buttons are bound'),

    (r"""Dismiss it and it goes quiet.',""",
     r"""Dismiss it and it goes quiet.\n\nBackup folder (Android): pick a folder once. Back up now then copies only the photos that are new, as ordinary photo files, plus a list of everything else. A photo you delete comes out of the folder two backups later, so the backup before the newest always comes back complete. Photos from protected projects go in still locked.\n\nBackup files (iPhone): an iPhone won’t let an app write into a folder, so each backup is one file with your projects and notes plus only the photos added since the last one. Keep them together in one folder in Files. A deleted photo stays inside files you have already saved and is skipped when you restore; a fresh full backup starts over, and then the older files can go.\n\nRestore from backup folder reads either kind back, and checks every photo is there before it touches anything on this phone.',""",
     'Backup help explains the folder and the files'),

    (r"""/* BACKUP_V3 — what the file says it holds. A version 3 file carries its own""",
     r"""""" + BACKUP_BLOCK + r"""

/* FOLDER_BACKUP — a restored photo's bytes: inline as before, or from the folder. */
async function nbRestoreBytes(id,p,readPhoto){
  if(p.b64!=null) return bytesFromB64(p.b64);
  const b=await readPhoto(id,p); return (b instanceof Uint8Array) ? b : new Uint8Array(b);
}
/* BACKUP_V3 — what the file says it holds. A version 3 file carries its own""",
     'the FOLDER_BACKUP block'),

]

REQUIRED_ONCE = (
    "async function nbBackupDump(photoData){",
    "  const dump=await nbBackupDump(photoData);",
    "const dump={ app:'notebuilt', version:3,",
    "async function importData(e){",
    "  }catch(err){ reset(); alert('Could not restore: '+err.message); return; }\n  return nbRestore(d, reset, null);\n}",
    "async function nbRestore(d, reset, readPhoto){",
    "async function nbRestoreBytes(id,p,readPhoto){",
    "const NB_BK_DB='notebuilt-backup';",
    "async function nbFolderBackup(){",
    "async function nbPackBackup(fresh){",
    "async function nbBkRestoreEntries(entries, reset){",
    "    ${nbBackupCardsHtml()}",
    "  nbBackupBind();",
    "Use Restore from backup folder instead",
    "Restore from backup folder reads either kind back",
)


def main():
    if not INDEX.exists():
        fail(f"{INDEX} not found. Run this from the Notebuilt repo folder.")
    text = INDEX.read_text(encoding="utf-8")
    if "async function exportData(){" not in text or "VAULT_CAMERA" not in text:
        fail("this index.html isn't Notebuilt's — wrong folder?")
    if "FOLDER_BACKUP" in text or "nbBackupDump" in text:
        fail("the backup folder is already in place — nothing to do.")

    try:
        new = apply_edits(text, INDEX_EDITS)
    except EditError as e:
        fail(str(e))

    # ---- guards ----------------------------------------------------------
    for s in REQUIRED_ONCE:
        if new.count(s) != 1:
            fail(f"expected exactly one {s!r}, found {new.count(s)}")
    if new.count("bytesFromB64(p.b64).buffer") != text.count("bytesFromB64(p.b64).buffer") - 2:
        fail("the restore loop's two inline reads were not both replaced.")
    for keep in ("indexedDB.open('notebuilt'", "settings.lastBackupAt=now(); persist.settings();\n}"):
        if new.count(keep) != text.count(keep):
            fail(f"a line that must not change changed: {keep!r}")
    expected = sum(n.count("FOLDER_BACKUP") for _, n, _ in INDEX_EDITS)
    if new.count("FOLDER_BACKUP") != expected:
        fail("FOLDER_BACKUP markers don't add up.")
    # Undo every edit again, in reverse: what's left must be the file as it
    # was, byte for byte. Proves nothing outside the edits moved.
    back = new
    for old, rep, label in reversed(INDEX_EDITS):
        if back.count(rep) != 1:
            fail(f"{label}: the new text isn't unique, can't prove the rest is untouched.")
        back = back.replace(rep, old)
    if back != text:
        fail(f"something outside the {len(INDEX_EDITS)} edits changed.")
    grew = len(new.encode("utf-8")) - len(text.encode("utf-8"))
    if not 22735 < grew < 25735:
        fail(f"index.html would grow by {grew} bytes — expected about 24 KB.")

    # ---- backup, then write ---------------------------------------------
    bak = backup(INDEX)
    print(f"\U0001f5c4  Backup saved to {bak}")
    INDEX.write_text(new, encoding="utf-8")
    print(f"✏️  Applied {len(INDEX_EDITS)} edits to {INDEX} (+{grew:,} bytes)")

    # ---- syntax check, or restore ---------------------------------------
    ok, report = check_html(new)
    print(report)
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            shutil.copy2(bak, INDEX)
            fail("restored index.html from backup — nothing was changed.")

    print("\n✅ Backups now add only what's new: a backup folder on Android, backup files on iPhone. The one-file Export stays.")
    print("   Next: node test_backup_folder.mjs .   (real Chrome) — every check must pass before deploying.")


if __name__ == "__main__":
    main()
