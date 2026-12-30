#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — the phone's back closes an open help explanation first (th_nb_back_help)
Run from the same folder as index.html:
    python3 fix_nb_back_help.py

Reproduced Dec 29 in real Chrome: tap an i mark, then press the phone's back.
The help stayed on screen and whatever was under it closed. Over the crew Task
sheet, the note the worker had typed was lost; over a plain screen, the app
went back a screen behind the help. It predates th_nb_report_sent.

Cause: nbHelpSheet() appends its own layer to document.body, and
navOpenChain() did not list it, so NB_BACK_HASH did not know it was open. Back
popped the entry of the layer below it.

Fix (NB_BACK_HELP): help is a layer of its own in the chain, above the sheet
(z 80; help is 81) and below the vault (110) and the camera (115). Opening it,
and closing it by Got it or a tap outside, calls navReconcile() like every
other layer, and navCloseTo() closes it first. One press of back closes only
the help. Nothing else about back changes.

Gate: node test_back_help.mjs .   (and test_back_hash.mjs, unchanged)

Backs up first, exact-match anchors asserted ==1, EVERY inline script block
syntax-checked, atomic.
"""
import shutil
import sys
from pathlib import Path

sys.path.insert(0, "/Volumes/AI Storage/EGS/platform")
try:
    from fixscript import backup, apply_edits, EditError, check_html
except ImportError as e:
    print(f"❌ cannot import platform/fixscript.py ({e}) — refusing to edit unguarded.")
    sys.exit(1)

TARGET = Path("index.html")
ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


def main():
    if not TARGET.exists():
        fail(f"{TARGET} not found. Run this from the app's repo folder.")

    text = TARGET.read_text(encoding="utf-8")
    if "NB_BACK_HELP" in text:
        fail("NB_BACK_HELP is already in index.html — this fix has run.")
    edits = []

    # 1. nbHelpSheet: tell the history when it opens and when Got it / a tap
    #    outside closes it. nbHelpClose() is what back calls.
    old = """  document.body.appendChild(el);
  const close=()=>{ if(el.parentNode) el.parentNode.removeChild(el); };
  el.addEventListener('click',ev=>{ if(ev.target===el) close(); });
  el.querySelector('[data-help-close]').onclick=close;
}
"""
    new = """  document.body.appendChild(el);
  /* NB_BACK_HELP — a layer of its own to the back code (navOpenChain), so
     opening and closing it update the history like every other layer. A
     close by Got it or a tap outside consumes its entry; the phone's back
     closes it through nbHelpClose() and touches nothing under it. */
  const close=()=>{ if(el.parentNode){ el.parentNode.removeChild(el); navReconcile(); } };
  el.addEventListener('click',ev=>{ if(ev.target===el) close(); });
  el.querySelector('[data-help-close]').onclick=close;
  navReconcile();
}
/* NB_BACK_HELP — the phone's back: remove the top help layer only. Quiet —
   navOnPop reconciles once it has closed what it means to. */
function nbHelpClose(){
  const all=document.querySelectorAll('.help-scrim'), el=all[all.length-1];
  if(el && el.parentNode) el.parentNode.removeChild(el);
}
"""
    edits.append((old, new, "nbHelpSheet close"))

    # 2. navOpenChain: help sits between the sheet and the vault.
    old = """/* Open overlays, bottom to top in z-order: viewer 60, annotate 70, sheet 80,
   vault 110, camera 115. */
function navOpenChain(){
  const c=[];
  if(!$viewer.classList.contains('hidden')) c.push('viewer');
  if(!$annotate.classList.contains('hidden')) c.push('annotate');
  if($mr.innerHTML) c.push('sheet');
  if(!$vault.classList.contains('hidden')) c.push('vault');
"""
    new = """/* Open overlays, bottom to top in z-order: viewer 60, annotate 70, sheet 80,
   help 81, vault 110, camera 115. */
function navOpenChain(){
  const c=[];
  if(!$viewer.classList.contains('hidden')) c.push('viewer');
  if(!$annotate.classList.contains('hidden')) c.push('annotate');
  if($mr.innerHTML) c.push('sheet');
  document.querySelectorAll('.help-scrim').forEach(()=>c.push('help'));   /* NB_BACK_HELP */
  if(!$vault.classList.contains('hidden')) c.push('vault');
"""
    edits.append((old, new, "navOpenChain"))

    # 3. navCloseTo: back closes help first.
    old = """    else if(k==='sheet') closeSheet();
  }
  return true;
}
"""
    new = """    else if(k==='sheet') closeSheet();
    else if(k==='help') nbHelpClose();              /* NB_BACK_HELP */
  }
  return true;
}
"""
    edits.append((old, new, "navCloseTo"))

    try:
        working = apply_edits(text, edits)
    except EditError as e:
        fail(str(e))

    # ---- guards ---------------------------------------------------------
    if working.count("NB_BACK_HELP") != 4:
        fail(f"expected 4 NB_BACK_HELP markers, found {working.count('NB_BACK_HELP')}.")
    if working.count("function nbHelpClose(") != 1 or working.count("nbHelpClose();") != 1:
        fail("nbHelpClose is not defined once and called once.")
    # The chain order is the z-order: sheet, then help, then vault.
    i_s = working.index("if($mr.innerHTML) c.push('sheet');")
    i_h = working.index("c.push('help')")
    i_v = working.index("c.push('vault');")
    if not (i_s < i_h < i_v):
        fail("help is not between the sheet and the vault in navOpenChain.")
    # The help layer's own z-index must still sit between them.
    if working.count("el.style.zIndex='81';") != 1:
        fail("the help layer's z-index moved — the chain order would be wrong.")
    # Nothing else about back: the resolver and reconcile are byte-for-byte.
    for fn in ("function navOnPop(e){", "function navReconcile(){", "function navArmExit(){"):
        a = text[text.index(fn):text.index("\n}\n", text.index(fn))]
        b = working[working.index(fn):working.index("\n}\n", working.index(fn))]
        if a != b:
            fail(f"{fn} changed — it must not.")

    backup_path = backup(TARGET)
    print(f"\U0001f5c4  Backup saved to {backup_path}")

    TARGET.write_text(working, encoding="utf-8")
    print(f"✏️  Applied {len(edits)} edit(s) to {TARGET}")

    ok, report = check_html(working)
    print(report)
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            shutil.copy2(backup_path, TARGET)
            fail("restored from backup — nothing was changed.")

    print("\n✅ Help is its own layer to the back code: one press of back closes only the help.")


if __name__ == "__main__":
    main()
