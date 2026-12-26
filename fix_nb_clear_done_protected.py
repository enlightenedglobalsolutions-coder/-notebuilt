#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — Clear done removes only the finished to-dos that To Do shows.
Run from the same folder as index.html:
    python3 fix_nb_clear_done_protected.py

th_nb_clear_done_protected. Found 2026-12-25 on the live build
(2026.12.22-1329, commit 0336a41) and reproduced in real Chrome: To Do showed
1 done to-do, the confirm said "Clear 3 completed to-dos?", and all 3 went,
2 of them out of a locked protected project.

Cause: renderToday() leaves protected to-dos off the list (isProtected —
VAULT_RENDER), but the data-clear-done handler in bind() counted and removed
every task whose status is done.

Fix: count and remove only tasks that are done AND not protected, by the same
isProtected() test renderToday() uses, so the number in the confirm is the
number on screen. Locked or unlocked, a protected project's finished to-dos
stay; they can still be deleted one at a time from inside that project
(Edit to-do → Delete).

Gate: node test_clear_done_protected.mjs .

Backs up first, exact-match anchors asserted ==1, EVERY inline script block
syntax-checked, atomic. Copied from platform/fix-script-template.py.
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

TARGET = Path("index.html")

ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv

RENDER_FILTER = "const list=tasks.filter(t=>!isProtected(t.houseId)).sort("


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


def main():
    if not TARGET.exists():
        fail(f"{TARGET} not found. Run this from the app's repo folder.")

    text = TARGET.read_text(encoding="utf-8")
    if "NB_CLEAR_DONE_SCOPE" in text:
        fail("already applied (NB_CLEAR_DONE_SCOPE is present).")
    edits = []

    old = """  /* Clear all done to-dos (in the To Do screen) */
  var clearDone=$app.querySelector('[data-clear-done]');
  if(clearDone) clearDone.onclick=()=>{
    var doneTasks=tasks.filter(t=>t.status==='done');
    if(!doneTasks.length) return;
    if(!confirm('Clear '+doneTasks.length+' completed to-do'+(doneTasks.length>1?'s':'')+'? This can\\u2019t be undone.')) return;
    tasks=tasks.filter(t=>t.status!=='done'); persist.tasks(); render(); toast('Cleared '+doneTasks.length+' done');
  };"""
    new = """  /* Clear the done to-dos the To Do screen shows.
     NB_CLEAR_DONE_SCOPE — only those: renderToday() leaves protected to-dos off
     the list (VAULT_RENDER), so the same isProtected() test keeps them here,
     locked or not, and the count in the confirm is the count on screen. Until
     2026-12-25 this took every done to-do in the app, out of locked projects
     too. A protected project's finished to-dos are deleted one at a time from
     inside it (Edit to-do -> Delete). */
  var clearDone=$app.querySelector('[data-clear-done]');
  if(clearDone) clearDone.onclick=()=>{
    var shownDone=t=>t.status==='done' && !isProtected(t.houseId);
    var doneTasks=tasks.filter(shownDone);
    if(!doneTasks.length) return;
    if(!confirm('Clear '+doneTasks.length+' completed to-do'+(doneTasks.length>1?'s':'')+'? This can\\u2019t be undone.')) return;
    tasks=tasks.filter(t=>!shownDone(t)); persist.tasks(); render(); toast('Cleared '+doneTasks.length+' done');
  };"""
    edits.append((old, new, "the data-clear-done handler in bind()"))

    try:
        working = apply_edits(text, edits)
    except EditError as e:
        fail(str(e))

    # ---- guards ---------------------------------------------------------
    if working.count("var shownDone=t=>t.status==='done' && !isProtected(t.houseId);") != 1:
        fail("the scoped filter did not land.")
    if "tasks.filter(t=>t.status!=='done')" in working:
        fail("the old remove-every-done filter is still in the file.")
    if "tasks.filter(t=>t.status==='done')" in working:
        fail("the old count-every-done filter is still in the file.")
    if working.count(RENDER_FILTER) != 1:
        fail("renderToday()'s protected filter moved; the two must use the same test.")
    if working.count("function isProtected(houseId){ const h=houseById(houseId); return !!(h && h.protected); }") != 1:
        fail("isProtected() changed.")

    # ---- backup, then write --------------------------------------------
    backup_path = backup(TARGET)
    print(f"\U0001f5c4  Backup saved to {backup_path}")

    TARGET.write_text(working, encoding="utf-8")
    print(f"✏️  Applied {len(edits)} edit(s) to {TARGET} ({len(working.encode()) - len(text.encode()):+,} bytes)")

    # ---- syntax check: EVERY inline block, or restore -------------------
    ok, report = check_html(working)
    print(report)
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            shutil.copy2(backup_path, TARGET)
            fail("restored from backup — nothing was changed.")

    print("\n✅ Clear done now removes only the finished to-dos To Do shows; protected projects keep theirs.")


if __name__ == "__main__":
    main()
