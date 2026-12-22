#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — Plans: a third capture size for blueprints and drawings
Run from the Notebuilt repo folder (index.html):
    python3 fix_nb_plans_mode.py

Thread th_nb_plans_mode. Decided by Edwin: Plans saves at 3,000 px on the
longest side (2026-12-13); keep pen colours, and the plan as laid out is
good (2026-12-22).

WHY
---
Standard (1,000 px) can't read the dimensions on a photo of a whole sheet.
Max can, but it costs the full camera size on the phone and in every backup.
Plans keeps one cleaned copy at 3,000 px instead.

WHAT A PLANS PHOTO GETS (all on the phone, nothing sent anywhere)
- the paper evened out to white: shadows and warm light divided out, using
  a map of the paper worked out on a 256 px copy
- ink measured as darkening below that paper, so faint marks are
  strengthened instead of clipped to white; black stays black
- pen colours kept: coloured ink darkens the three channels unevenly, black
  ink evenly, so faint pen is deepened along its own colour; the colour
  fringes a lens leaves along black lines fail the same test and stay grey
- a table or floor that touches the frame edge blanked to white; nothing
  that doesn't reach the edge can be blanked
- 3,000 px on the longest side at most, never enlarged; JPEG 0.75
Tuned on a real photo of one of Edwin's plans (2026-12-22): a plain
black-and-white pass erased his faint pink checklist note. This code was run
in real Chrome on that photo and matches the preview he approved to about
one level in 255 on average. One pass over the pixels; besides the canvas,
the only full-size buffer is its pixel data.

WHAT CHANGES (index.html only)
- PHOTO_PRESETS gains plans. The camera chips and Settings > Capture size
  both list every preset, so Plans appears in both without other edits.
- preparePhotoBlob(): Plans goes through plansClean(). If the clean-up
  itself fails (memory on an old phone, an odd file), the photo is still
  saved at Plans size with a toast saying so — never lost.
- PLANS_MODE block: plansClean() and its helpers, after preparePhotoBlob().
- Camera: Plans asks the sensor for full resolution, as Max does. The review
  screen says the copy is cleaned when kept, and if the sensor declines, the
  note names Plans, not Max.
- Copy: the camera hint, the Settings capture-size line, the Photos help.
- Unchanged: Standard and Max behave exactly as before. The stored setting
  gains one new value, 'plans'; an older build reads it as Standard
  (photoPresetKey() falls back), so nothing breaks either way.

GATE
----
node test_plans_mode.mjs <folder holding the new index.html>
Real headless Chrome over raw CDP, no deps (same harness as
test_onboarding.mjs). A drawn plan sheet (warm paper, shadow, black lines
with colour fringes, faint pink and green pen, faint pencil, purple pen, a
brown hatched box inside the sheet, a table strip at the edge) goes through
the pipeline, the import path and the camera (Chrome's fake camera fed a
plan). Nine mutants each put one guarded mistake back; every one must be
caught.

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


PLANS_BLOCK = r"""/* ============================================================
   PLANS_MODE — a third capture size, for blueprints and drawings
   ------------------------------------------------------------
   Decided by Edwin: 3,000 px on the longest side (2026-12-13), keep pen
   colours (2026-12-22). Tuned on a real photo of one of his plans, where a
   plain black-and-white pass erased his faint pink checklist note.
   What happens to a Plans photo, all on this phone:
   - the paper is evened out to white (shadows and warm light divided out),
     using a map of the paper worked out on a small copy
   - ink is measured as darkening below that paper, so faint marks are
     strengthened instead of clipped to white; black stays black
   - coloured ink is told from black ink by how unevenly it darkens the three
     channels; faint pen is deepened along its own colour, strong pen is left
     alone. The colour fringes a lens leaves along black lines fail the same
     test (beside black, all three channels are dark), so they stay grey —
     a 3x3 median on top changed 0.011% of the pixels of Edwin's photo, so
     there isn't one
   - a table or floor that touches the frame edge is blanked to white;
     nothing that doesn't reach the edge can be blanked
   Only the cleaned copy is stored. Never enlarged.
   ============================================================ */
const PLANS_SMALL=256, PLANS_PAPER_NOISE=8, PLANS_FULL_BLACK=195, PLANS_LIFT=0.72;

function plansLoad(src){
  return new Promise((res,rej)=>{
    const img=new Image(); const url=URL.createObjectURL(src);
    img.onload=()=>{ URL.revokeObjectURL(url); res(img); };
    img.onerror=()=>{ URL.revokeObjectURL(url); rej(new Error('bad image')); };
    img.src=url;
  });
}
function plansSmooth(x,a,b){ let t=(x-a)/(b-a); t=t<0?0:(t>1?1:t); return t*t*(3-2*t); }

/* Sliding max over a (2r+1) square, edges ignored — a dilate. */
function plansMax(a,w,h,r){
  const t=new Float32Array(a.length), o=new Float32Array(a.length);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    let m=-Infinity; const x0=Math.max(0,x-r), x1=Math.min(w-1,x+r);
    for(let k=x0;k<=x1;k++){ const v=a[y*w+k]; if(v>m) m=v; } t[y*w+x]=m; }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    let m=-Infinity; const y0=Math.max(0,y-r), y1=Math.min(h-1,y+r);
    for(let k=y0;k<=y1;k++){ const v=t[k*w+x]; if(v>m) m=v; } o[y*w+x]=m; }
  return o;
}
/* Box average over a (2r+1) square, mirrored at the edges. */
function plansBox(a,w,h,r){
  const m=(i,n)=>{ if(n===1) return 0; while(i<0||i>=n){ i=i<0?-i:2*(n-1)-i; } return i; };
  const t=new Float32Array(a.length), o=new Float32Array(a.length), n=2*r+1;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let s=0; for(let k=-r;k<=r;k++) s+=a[y*w+m(x+k,w)]; t[y*w+x]=s/n; }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let s=0; for(let k=-r;k<=r;k++) s+=t[m(y+k,h)*w+x]; o[y*w+x]=s/n; }
  return o;
}
/* 3x3 erode or dilate of a 0/1 map, edges ignored. */
function plansMorph(a,w,h,grow){
  const o=new Uint8Array(a.length);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    let v=grow?0:1;
    for(let j=Math.max(0,y-1);j<=Math.min(h-1,y+1);j++) for(let i=Math.max(0,x-1);i<=Math.min(w-1,x+1);i++){
      const q=a[j*w+i]; if(grow){ if(q){ v=1; } } else if(!q){ v=0; } }
    o[y*w+x]=v; }
  return o;
}
/* What isn't paper: a colour cast unlike the sheet's (never brightness alone,
   so a shadow on the sheet is still sheet), or very dark — and only where it
   reaches the frame edge. Returns a feathered 0..1 map on the small grid. */
function plansNotPaper(R,G,B,w,h){
  const n=w*h, L=new Float32Array(n), cr=new Float32Array(n), cg=new Float32Array(n), cb=new Float32Array(n);
  for(let i=0;i<n;i++){ const r=R[i],g=G[i],b=B[i]; L[i]=0.299*r+0.587*g+0.114*b; const t=Math.max(r+g+b,1); cr[i]=r/t; cg[i]=g/t; cb[i]=b/t; }
  const pr=[],pg=[],pb=[],pl=[];
  const ya=h>=4?h>>2:0, yb=h>=4?(3*h)>>2:h, xa=w>=4?w>>2:0, xb=w>=4?(3*w)>>2:w;
  for(let y=ya;y<yb;y++) for(let x=xa;x<xb;x++){ const i=y*w+x; pr.push(cr[i]); pg.push(cg[i]); pb.push(cb[i]); pl.push(L[i]); }
  const med=a=>{ a.sort((p,q)=>p-q); return a.length?a[a.length>>1]:0; };
  const mr=med(pr), mg=med(pg), mb=med(pb), ml=med(pl);
  let cand=new Uint8Array(n);
  for(let i=0;i<n;i++){
    const d=Math.sqrt((cr[i]-mr)*(cr[i]-mr)+(cg[i]-mg)*(cg[i]-mg)+(cb[i]-mb)*(cb[i]-mb));
    cand[i]=(d>0.09 || (d>0.05 && L[i]<0.85*ml) || L[i]<0.35*ml)?1:0;
  }
  cand=plansMorph(plansMorph(cand,w,h,false),w,h,true);          /* open: specks go */
  const keep=new Uint8Array(n), stack=[];
  const seed=i=>{ if(cand[i] && !keep[i]){ keep[i]=1; stack.push(i); } };
  for(let x=0;x<w;x++){ seed(x); seed((h-1)*w+x); }
  for(let y=0;y<h;y++){ seed(y*w); seed(y*w+w-1); }
  while(stack.length){ const i=stack.pop(), x=i%w, y=(i/w)|0;
    if(x>0) seed(i-1); if(x<w-1) seed(i+1); if(y>0) seed(i-w); if(y<h-1) seed(i+w); }
  const grown=plansMorph(keep,w,h,true);
  const k=[1,4,6,4,1], cl=(i,m)=>i<0?0:(i>=m?m-1:i);
  const t=new Float32Array(n), o=new Float32Array(n);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let s=0; for(let j=-2;j<=2;j++) s+=k[j+2]*grown[y*w+cl(x+j,w)]; t[y*w+x]=s/16; }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ let s=0; for(let j=-2;j<=2;j++) s+=k[j+2]*t[cl(y+j,h)*w+x]; o[y*w+x]=s/16; }
  return o;
}
/* Bilinear positions for stretching a small map across a full row. */
function plansAxis(full,small){
  const i0=new Int32Array(full), i1=new Int32Array(full), f=new Float32Array(full);
  for(let x=0;x<full;x++){
    const p=(x+0.5)*small/full-0.5; let a=Math.floor(p); const t=p-a; let b=a+1;
    a=a<0?0:(a>small-1?small-1:a); b=b<0?0:(b>small-1?small-1:b);
    i0[x]=a; i1[x]=b; f[x]=t; }
  return {i0,i1,f};
}

async function plansClean(src, maxEdge, quality){
  const img=await plansLoad(src);
  let w=img.naturalWidth, h=img.naturalHeight;
  if(!w || !h) throw new Error('bad image');
  if(w>maxEdge || h>maxEdge){ const s=maxEdge/Math.max(w,h); w=Math.round(w*s); h=Math.round(h*s); }
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,0,0,w,h);

  /* ---- the paper map, on a small copy (two steps, so it truly averages) ---- */
  const s=Math.min(1,PLANS_SMALL/Math.max(w,h));
  const sw=Math.max(1,Math.round(w*s)), sh=Math.max(1,Math.round(h*s));
  let from=c;
  if(Math.max(w,h)>4*PLANS_SMALL){
    const s2=Math.min(1,(4*PLANS_SMALL)/Math.max(w,h));
    const mid=document.createElement('canvas'); mid.width=Math.max(1,Math.round(w*s2)); mid.height=Math.max(1,Math.round(h*s2));
    const mc=mid.getContext('2d'); mc.imageSmoothingQuality='high'; mc.drawImage(c,0,0,mid.width,mid.height); from=mid;
  }
  const sm=document.createElement('canvas'); sm.width=sw; sm.height=sh;
  const sc=sm.getContext('2d',{willReadFrequently:true}); sc.imageSmoothingQuality='high'; sc.drawImage(from,0,0,sw,sh);
  const sd=sc.getImageData(0,0,sw,sh).data, sn=sw*sh;
  const R=new Float32Array(sn), G=new Float32Array(sn), B=new Float32Array(sn);
  for(let i=0;i<sn;i++){ R[i]=sd[i*4]; G[i]=sd[i*4+1]; B[i]=sd[i*4+2]; }
  const blank=plansNotPaper(R,G,B,sw,sh);
  const bR=plansBox(plansMax(R,sw,sh,4),sw,sh,4), bG=plansBox(plansMax(G,sw,sh,4),sw,sh,4), bB=plansBox(plansMax(B,sw,sh,4),sw,sh,4);

  /* ---- one pass: divide the paper out, then grey for black ink, deepened
     colour for pen, white where it isn't paper ---- */
  const GREY=new Uint8Array(256), K=new Float32Array(256);
  for(let v=0;v<256;v++){
    const t=(v-PLANS_PAPER_NOISE)/(PLANS_FULL_BLACK-PLANS_PAPER_NOISE);
    GREY[v]=t<=0?255:(t>=1?0:Math.round(255-255*Math.pow(t,PLANS_LIFT)));
    K[v]=Math.min(3.5,Math.max(1,70/Math.max(v,1)));
  }
  const im=ctx.getImageData(0,0,w,h), d=im.data;
  const ax=plansAxis(w,sw), ay=plansAxis(h,sh);
  const rR=new Float32Array(sw), rG=new Float32Array(sw), rB=new Float32Array(sw), rK=new Float32Array(sw);
  for(let y=0;y<h;y++){
    const a=ay.i0[y]*sw, b=ay.i1[y]*sw, t=ay.f[y];
    for(let x=0;x<sw;x++){ rR[x]=bR[a+x]+(bR[b+x]-bR[a+x])*t; rG[x]=bG[a+x]+(bG[b+x]-bG[a+x])*t;
                           rB[x]=bB[a+x]+(bB[b+x]-bB[a+x])*t; rK[x]=blank[a+x]+(blank[b+x]-blank[a+x])*t; }
    for(let x=0;x<w;x++){
      const p=ax.i0[x], q=ax.i1[x], u=ax.f[x], i=(y*w+x)*4;
      const pr=rR[p]+(rR[q]-rR[p])*u, pg=rG[p]+(rG[q]-rG[p])*u, pb=rB[p]+(rB[q]-rB[p])*u;
      const fr=Math.min(255,Math.round(d[i]*255/(pr>1?pr:1))), fg=Math.min(255,Math.round(d[i+1]*255/(pg>1?pg:1))), fb=Math.min(255,Math.round(d[i+2]*255/(pb>1?pb:1)));
      const ar=255-fr, ag=255-fg, ab=255-fb;
      const D=0.299*ar+0.587*ag+0.114*ab, Di=(D+0.5)|0;
      const g=GREY[Di]; let or=g, og=g, ob=g;
      const cm=Math.max(ar,ag,ab)-Math.min(ar,ag,ab);
      if(D>=6 && cm>5){
        const wc=plansSmooth(cm/(D>1?D:1),0.15,0.30)*plansSmooth(D,6,14)*plansSmooth(cm,5,9);
        if(wc>0){ const k=K[Di];
          or=g+((255-Math.min(255,ar*k))-g)*wc; og=g+((255-Math.min(255,ag*k))-g)*wc; ob=g+((255-Math.min(255,ab*k))-g)*wc; }
      }
      const m=rK[p]+(rK[q]-rK[p])*u;
      if(m>0){ or+=(255-or)*m; og+=(255-og)*m; ob+=(255-ob)*m; }
      d[i]=or; d[i+1]=og; d[i+2]=ob;
    }
  }
  ctx.putImageData(im,0,0);
  return await new Promise((res,rej)=>c.toBlob(bl=>bl?res(bl):rej(new Error('encode failed')),'image/jpeg',quality));
}"""

# ---- the edits ------------------------------------------------------------
# Exact strings, never regex. Each anchor must match EXACTLY once.
INDEX_EDITS = [
    (r"""  max:     { label:'Max',      maxEdge:Infinity, quality:0.92,
             hint:'The most the device will give. Much larger files.' }
};""",
     r"""  max:     { label:'Max',      maxEdge:Infinity, quality:0.92,
             hint:'The most the device will give. Much larger files.' },
  /* PLANS_MODE — cleaned on the phone by plansClean(); see there. */
  plans:   { label:'Plans',    maxEdge:3000,     quality:0.75,
             hint:'For blueprints. Black and white, pen colours kept.' }
};""",
     "PHOTO_PRESETS gains plans"),

    (r"""async function preparePhotoBlob(src, presetKey, alreadyJpeg){
  const p = PHOTO_PRESETS[presetKey] || PHOTO_PRESETS.standard;
  if(p.maxEdge===Infinity && alreadyJpeg) return src;
  return downscale(src, p.maxEdge, p.quality);
}
const _objUrls=new Map();""",
     r"""async function preparePhotoBlob(src, presetKey, alreadyJpeg){
  const p = PHOTO_PRESETS[presetKey] || PHOTO_PRESETS.standard;
  /* PLANS_MODE — if the clean-up itself fails (memory on an old phone, an
     odd file), the photo is still saved at Plans size rather than lost. */
  if(presetKey==='plans'){
    try{ return await plansClean(src, p.maxEdge, p.quality); }
    catch(e){ toast('Plans clean-up failed \u2014 saved as a normal photo'); return downscale(src, p.maxEdge, 0.85); }
  }
  if(p.maxEdge===Infinity && alreadyJpeg) return src;
  return downscale(src, p.maxEdge, p.quality);
}
""" + PLANS_BLOCK + r"""
const _objUrls=new Map();""",
     "preparePhotoBlob routes Plans; the PLANS_MODE block"),

    (r"""${esc(PHOTO_PRESETS[photoPresetKey()].hint)} You can switch to Max for a single shot from the viewfinder.</div>""",
     r"""${esc(PHOTO_PRESETS[photoPresetKey()].hint)} You can switch to Max or Plans for a single shot from the viewfinder.</div>""",
     "Settings capture-size line"),

    (r"""You can push a single shot to Max from the viewfinder without changing the setting.',""",
     r"""You can push a single shot to Max from the viewfinder without changing the setting.\n\nPlans is for blueprints and drawings: a black-and-white copy sharp enough to read the dimensions, with your pen colours kept, in much less room than Max.',""",
     "Photos help"),

    (r"""+(multi?'Pick a lens · ':'')+'Tap Max for full resolution</div>'""",
     r"""+(multi?'Pick a lens · ':'')+'Tap Max for full resolution, Plans for blueprints</div>'""",
     "camera hint"),

    (r"""    +esc(cam.shot.w+' × '+cam.shot.h+' · '+PHOTO_PRESETS[cam.presetKey].label)""",
     r"""    +esc(cam.shot.w+' × '+cam.shot.h+' · '+PHOTO_PRESETS[cam.presetKey].label+(cam.presetKey==='plans'?' · cleaned up when you keep it':''))""",
     "review line says Plans cleans on keep"),

    (r"""        ? '<div class="cam-warn" style="margin-bottom:10px">Max was not available for this shot, so it was taken at viewfinder resolution. Max is still selected for the next one.</div>'""",
     r"""        ? '<div class="cam-warn" style="margin-bottom:10px">'+(cam.presetKey==='plans'
            ? 'Full resolution was not available for this shot, so it was taken at viewfinder resolution. Plans is still selected for the next one.'
            : 'Max was not available for this shot, so it was taken at viewfinder resolution. Max is still selected for the next one.')+'</div>'""",
     "sensor-declined note names Plans"),

    (r"""  const wantedMax=(cam.presetKey==='max');""",
     r"""  const wantedMax=(cam.presetKey==='max' || cam.presetKey==='plans');   /* PLANS_MODE — the sensor, not the viewfinder */""",
     "Plans asks the sensor"),
]

REQUIRED_ONCE = (
    "  plans:   { label:'Plans',    maxEdge:3000,     quality:0.75,",
    "  if(presetKey==='plans'){",
    "async function plansClean(src, maxEdge, quality){",
    "function plansNotPaper(R,G,B,w,h){",
    "const PLANS_SMALL=256, PLANS_PAPER_NOISE=8, PLANS_FULL_BLACK=195, PLANS_LIFT=0.72;",
    "  const wantedMax=(cam.presetKey==='max' || cam.presetKey==='plans');",
    "Tap Max for full resolution, Plans for blueprints",
    "You can switch to Max or Plans for a single shot from the viewfinder.",
    "Plans is for blueprints and drawings:",
    "Plans is still selected for the next one.",
    "' · cleaned up when you keep it'",
    "Max was not available for this shot, so it was taken at viewfinder resolution. Max is still selected for the next one.",
)


def main():
    if not INDEX.exists():
        fail(f"{INDEX} not found. Run this from the Notebuilt repo folder.")
    text = INDEX.read_text(encoding="utf-8")
    if "VAULT_CAMERA" not in text or "const PHOTO_PRESETS = {" not in text:
        fail("this index.html isn't Notebuilt's (no VAULT_CAMERA / PHOTO_PRESETS) — wrong folder?")
    if "PLANS_MODE" in text or "plansClean" in text:
        fail("Plans is already in place — nothing to do.")

    try:
        new = apply_edits(text, INDEX_EDITS)
    except EditError as e:
        fail(str(e))

    # ---- guards ----------------------------------------------------------
    for s in REQUIRED_ONCE:
        if new.count(s) != 1:
            fail(f"expected exactly one {s!r}, found {new.count(s)}")
    if "const wantedMax=(cam.presetKey==='max');" in new:
        fail("the Max-only sensor line is still there.")
    if new.count("downscale(") != text.count("downscale(") + 1:
        fail("expected exactly one new downscale() call — the Plans fallback.")
    if new.count("preparePhotoBlob(") != text.count("preparePhotoBlob("):
        fail("a preparePhotoBlob() call site was added or lost.")
    expected_markers = sum(n.count("PLANS_MODE") for _, n, _ in INDEX_EDITS)
    if new.count("PLANS_MODE") != expected_markers:
        fail("PLANS_MODE markers don't add up.")
    # Undo every edit again, in reverse: what's left must be the file as it
    # was, byte for byte. Proves nothing outside the edits moved.
    back = new
    for old, rep, label in reversed(INDEX_EDITS):
        if back.count(rep) != 1:
            fail(f"{label}: the new text isn't unique, can't prove the rest is untouched.")
        back = back.replace(rep, old)
    if back != text:
        fail("something outside the eight edits changed.")
    grew = len(new.encode("utf-8")) - len(text.encode("utf-8"))
    if not 9000 < grew < 16000:
        fail(f"index.html would grow by {grew} bytes — expected about 10.5 KB.")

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

    print("\n✅ Plans is in: a third capture size that saves a cleaned, 3,000 px black-and-white copy with pen colours kept.")
    print("   Next: node test_plans_mode.mjs .   (real Chrome) — every check must pass before deploying.")


if __name__ == "__main__":
    main()
