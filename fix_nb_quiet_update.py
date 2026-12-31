#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — a new version never interrupts anyone (th_nb_quiet_update)
Run from the same folder as index.html:
    python3 fix_nb_quiet_update.py

Reproduced Dec 30 in real Chrome, on the live build. The page reloaded itself
the moment a service worker took charge of it, whatever the person was doing:
  - on everyone's FIRST visit, once the offline copy was saved: 1 s after
    opening on a good signal, 4 s on a weak one, 10 s on a very weak one;
  - on every later visit after a deploy: 2 s on a good signal, 5 s on a weak one.
A half-typed to-do or project was lost. So was a crew list nobody had tapped Add
on yet, because its link has already left the address by then.

The rule (NB_QUIET_UPDATE), agreed with Edwin Dec 30:
  1. A first visit never refreshes. There is nothing newer to refresh to.
  2. A new version refreshes the app by itself only while nobody has touched it
     since it opened. A tap, a key, typing by voice and a screen reader's tap all
     count. So does arriving by a crew link.
  3. After that it waits: "A new version is ready" stays up until Refresh is
     tapped. If it never is, the new version is there the next time the app is
     closed and reopened.
  4. An unlocked vault or a photo being taken still holds an update back, asked
     for or not (VAULT_SW_GATE), as before.

What follows from the message staying up:
  - It sat above everything (z 99999) and would have covered the project picker in
    New to-do, the trades in New project and Save in Edit project. It now sits
    with the other two messages (z 40), under sheets, help and full-screen layers.
  - One message shows at a time, and none during the walkthrough.
  - Refresh also works when another window has already switched to the new version.

One older test changes: test_look2_details.mjs said the message keeps its spot on
top of the PIN screen and the full-screen layers. It is under them now.

Gates: node test_quiet_update.mjs .   and   node test_sw_offline_browser.cjs
(every registration-block change must pass that one), then the whole suite.

service-worker.js is not touched. Backs up first, exact-match anchors asserted
==1, EVERY inline script block syntax-checked, an undo proof on every file, atomic.
"""
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, "/Volumes/AI Storage/EGS/platform")
try:
    from fixscript import backup, apply_edits, EditError, check_html
except ImportError as e:
    print(f"❌ cannot import platform/fixscript.py ({e}) — refusing to edit unguarded.")
    sys.exit(1)

INDEX, NOTES, CONTROLS, LOOK2 = Path("index.html"), Path("CLAUDE.md"), Path("CONTROLS.md"), Path("test_look2_details.mjs")
WORKER = Path("service-worker.js")
ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv
TODAY = time.strftime("%Y-%m-%d")


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


INDEX_EDITS = [
    # ---- the registration block ------------------------------------------
    (r"""/* EGS standard PWA registration — update banner + version stamp.
   VAULT_SW_GATE (notebuilt only): a finished update normally activates the
   instant it's installed. Here, if the vault is busy (unlocked, or a photo
   capture is mid-flight — see swUpdateBlocked() above) the waiting worker is
   held instead: the banner still shows, but no SKIP_WAITING message is sent
   until vaultRelock() or captureEnd() confirms it's safe. Locked-and-idle —
   the normal state — is unaffected: it applies the instant it's ready, same
   as every other EGS app. */
""",
     r"""/* EGS standard PWA registration — update banner + version stamp.
   NB_QUIET_UPDATE (notebuilt only): a refresh throws away whatever is half
   typed, so the app refreshes itself only while nobody has touched it since it
   opened. From the first tap or key on, a new version waits for Refresh, or for
   the next time the app is opened. A first visit never refreshes: a worker
   taking charge there means the offline copy is saved, not that there is
   anything newer.
   VAULT_SW_GATE (notebuilt only): while the vault is busy (unlocked, or a photo
   capture is mid-flight — see swUpdateBlocked() above) the waiting worker is
   held as well, asked for or not: the banner still shows, but no SKIP_WAITING
   message is sent until vaultRelock() or captureEnd() confirms it's safe. */
""",
     "the block's own description"),
    (r"""  var reg=null, pendingUpdate=false;
  function applyWaiting(){ if(reg && reg.waiting) reg.waiting.postMessage('SKIP_WAITING'); }
""",
     r"""  var reg=null, pendingUpdate=false;
  /* NB_QUIET_UPDATE — arriving by a crew link counts as a touch: the link is
     taken out of the address further down, and until Add is tapped the list
     lives nowhere else. 'input' is typing by voice or autofill, 'click' is a
     screen reader's tap: neither has to come with the other two. */
  var firstVisit=!navigator.serviceWorker.controller, asked=false,
      touched=location.hash.indexOf('#crew=')===0;
  ['pointerdown','keydown','input','click'].forEach(function(t){
    window.addEventListener(t, function(){ touched=true; }, {capture:true, passive:true});
  });
  function held(){ return swUpdateBlocked() || (touched && !asked); }
  /* Asked for, with nothing waiting: another window has already switched, so
     this one only has to load again. */
  function applyWaiting(){ if(reg && reg.waiting) reg.waiting.postMessage('SKIP_WAITING'); else if(asked) location.reload(); }
""",
     "who may refresh the app, and when"),
    (r"""        egsUpdateBanner();
        if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting();
""",
     r"""        egsUpdateBanner();
        if(held()) pendingUpdate=true; else applyWaiting();
""",
     "a new version that has just been saved"),
    (r"""    if(!pendingUpdate || swUpdateBlocked()) return;
""",
     r"""    if(!pendingUpdate || held()) return;
""",
     "locking the vault doesn't refresh by itself"),
    (r"""      if(reg.waiting){ egsUpdateBanner(); if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting(); }
""",
     r"""      if(reg.waiting){ egsUpdateBanner(); if(held()) pendingUpdate=true; else applyWaiting(); }
""",
     "a new version left waiting from before"),
    (r"""      if(refreshing) return; refreshing=true; location.reload();
""",
     r"""      if(firstVisit && !asked){ firstVisit=false; return; }   /* NB_QUIET_UPDATE — the offline copy is saved; nothing newer to show */
      if(refreshing || held()) return;                        /* another window may have switched while this one is in use */
      refreshing=true; location.reload();
""",
     "a worker taking charge"),
    (r"""         automatic path uses instead, so a vault unlocked mid-job waits for
         its own lock rather than the tap forcing one. */
""",
     r"""         automatic path uses instead, so a vault unlocked mid-job waits for
         its own lock rather than the tap forcing one. */
      asked=true;                                             /* NB_QUIET_UPDATE */
""",
     "Refresh is asking for it"),

    # ---- the message can stay up for a whole session now -------------------
    (r"""     block with an inline style of its own, so it is moved from here and that
     block stays as it is. The lock screen and the other full-screen layers
     have no tab bar: over those it keeps the spot it always had. */
  #egs-update{bottom:calc(var(--bar) + 10px)!important}
  :is(#lock,#viewer,#annotate,#vault,#camera):not(.hidden) ~ #egs-update{bottom:12px!important}
""",
     r"""     block with an inline style of its own, so it is moved from here.
     NB_QUIET_UPDATE — it can stay up for a whole session now, so it sits with
     the other two: under sheets, help and the full-screen layers, where it
     would cover Save, the shutter or a PIN key. One message at a time, and
     none during the walkthrough. */
  #egs-update{bottom:calc(var(--bar) + 10px)!important}
  #egs-update{z-index:40!important}
  :is(#install-banner,#backup-banner) ~ #egs-update,.egs-tour-on #egs-update{display:none!important}
""",
     "where the message sits"),
    (r"""  if(document.getElementById('backup-banner')) return;
""",
     r"""  if(document.getElementById('backup-banner')||document.getElementById('egs-update')) return;
""",
     "add to home screen gives way to a new version"),
    (r"""  if(document.getElementById('backup-banner')||document.getElementById('install-banner')) return;
""",
     r"""  if(document.getElementById('backup-banner')||document.getElementById('install-banner')||document.getElementById('egs-update')) return;
""",
     "the backup reminder gives way to a new version"),
]

CONTROLS_EDITS = [
    (r"""| **Refresh** (A new version is ready) `#egs-upd-btn` | updates the app | Switches to the new version now. While protected projects are unlocked or a photo is being taken, it waits and says "Will apply once the vault locks" | Does not lock the vault for you | — |
""",
     r"""| **Refresh** (A new version is ready) `#egs-upd-btn` | updates the app | Switches to the new version now. While protected projects are unlocked or a photo is being taken, it waits and says "Will apply once the vault locks". Left alone, the new version is there the next time you close and reopen the app | Does not save anything half typed. Does not lock the vault for you | — |
""",
     "what Refresh does, and what happens without it"),
]

NOTES_EDITS = [
    (r"""The page sends `SKIP_WAITING` only once the vault is locked and no capture is in flight. Both files carry the marker.
""",
     r"""The page sends `SKIP_WAITING` only once the vault is locked, no capture is in flight, and nobody has touched the app or Refresh was tapped (`NB_QUIET_UPDATE`, below). Both files carry the marker.
""",
     "the page's side of the hand-off"),
    (r"""It used to default to `HEAD` and abort.
- **`test_calc_placeholder.mjs` runs without the service worker.** It serves the repo itself, and the worker's first visit ends in a reload that could land in the middle of the checks.
""",
     r"""It used to default to `HEAD` and abort.
- **`test_calc_placeholder.mjs` runs without the service worker.** It serves the repo itself, and the worker's first visit ends in a reload that could land in the middle of the checks.

## A new version never interrupts anyone (th_nb_quiet_update, """ + TODAY + r""")

Built by `fix_nb_quiet_update.py`; gate `node test_quiet_update.mjs .` (42 checks, about 4 minutes: a real service worker, two versions, typing in progress; the build before it, `0d2f23a`, and 15 mutants must fail), and `node test_sw_offline_browser.cjs` as for every registration-block change.

- **What was wrong.** The page reloaded itself the moment a worker took charge: on everyone's first visit once the offline copy was saved, and on each later visit after a deploy, 1 to 10 s after opening. Whatever was half typed went with it. So did a crew list nobody had tapped Add on yet, because its link has left the address by then.
- **Rule (`NB_QUIET_UPDATE`, in the registration block).** The app refreshes itself only while nobody has touched it since it opened. A tap, a key, `input` alone (voice, autofill) or `click` alone (a screen reader) sets `touched`; arriving by a crew link starts it set. After that a new version waits for Refresh (`asked`), or for the next time the app is opened. A first visit never refreshes. `held()` decides, and `swUpdateBlocked()` still holds an update while the vault is unlocked or a photo is being taken, asked for or not.
- **The message can stay up all session**, so it sits at z 40 with the other two, under sheets, help and the full-screen layers. One message at a time, none during the walkthrough.
- As with SHELL_FIRST, Notebuilt runs ahead of the fleet here until a fleet thread folds it into `../../platform/`.
""",
     "the notes"),
]

LOOK2_EDITS = [
    (r"""mutate('updatekeys', '  :is(#lock,#viewer,#annotate,#vault,#camera):not(.hidden) ~ #egs-update{bottom:12px!important}\n', '');
""",
     r"""mutate('updatekeys', '  #egs-update{z-index:40!important}\n', '');
""",
     "the mutant that puts the message over the PIN keys"),
    (r"""// No tab bar on a full-screen layer: there the update message keeps its place,
// and the PIN keys stay clear of it.
""",
     r"""// The update message can stay up all session (th_nb_quiet_update), so it sits
// under the PIN screen and the full-screen layers and covers no key or button.
""",
     "what the check is about"),
    (r"""  const bad = [], at12 = `(()=>{ ${UP} const u=up('#egs-update'); return Math.abs(u.lo-12)<.6?[]:['the message is '+u.lo+' px up']; })()`;
""",
     r"""  const bad = [], under = `(()=>{ const m=document.getElementById('egs-update'), b=m.getBoundingClientRect(), h=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2); return !b.height?['the message is gone']:h&&m.contains(h)?['the message is on top']:[]; })()`;
""",
     "under the layers, not on top of them"),
    (r"""    bad.push(...(await p.ev(at12)).map(x => `${w} px, PIN screen: ${x}`)); await closePage(p);
""",
     r"""    bad.push(...(await p.ev(under)).map(x => `${w} px, PIN screen: ${x}`)); await closePage(p);
""",
     "the PIN screen"),
    (r"""await sleep(40); bad.push(...(await p.ev(at12)).map(x => `over #${id}: ${x}`));""",
     r"""await sleep(40); bad.push(...(await p.ev(under)).map(x => `over #${id}: ${x}`));""",
     "the full-screen layers"),
    (r"""await none('over the PIN screen and the full-screen layers the update message keeps its place, and no PIN key is covered', '', () => overLayers(NEW));
""",
     r"""await none('the update message sits under the PIN screen and the full-screen layers, and no PIN key is covered', '', () => overLayers(NEW));
""",
     "the check's name"),
]

REQUIRED_ONCE = (
    "      touched=location.hash.indexOf('#crew=')===0;\n",
    "  function held(){ return swUpdateBlocked() || (touched && !asked); }\n",
    "      if(refreshing || held()) return; ",
    "  #egs-update{z-index:40!important}\n",
)
GONE = (
    "if(swUpdateBlocked()) pendingUpdate=true; else applyWaiting();",
    "if(refreshing) return; refreshing=true; location.reload();",
    "~ #egs-update{bottom:12px!important}",
)


def undo_proof(name, before, after, edits):
    """Every edit undone again, in reverse: what's left must be the file as it
    was, byte for byte. Proves nothing outside the edits moved."""
    back = after
    for old, rep, label in reversed(edits):
        if back.count(rep) != 1:
            fail(f"{name}: {label}: the new text isn't unique, can't prove the rest is untouched.")
        back = back.replace(rep, old)
    if back != before:
        fail(f"{name}: something outside the {len(edits)} edits changed.")


def node_check(path, text):
    """An .mjs test must still parse. Returns (ok, what node said)."""
    probe = path.with_name(path.stem + ".check.mjs")
    probe.write_text(text, encoding="utf-8")
    try:
        r = subprocess.run(["node", "--check", str(probe)], capture_output=True, text=True)
        return r.returncode == 0, r.stderr.strip()[:400]
    finally:
        probe.unlink()


def main():
    files = [(INDEX, INDEX_EDITS), (NOTES, NOTES_EDITS), (CONTROLS, CONTROLS_EDITS), (LOOK2, LOOK2_EDITS)]
    for p in [p for p, _ in files] + [WORKER]:
        if not p.exists():
            fail(f"{p} not found. Run this from the Notebuilt repo folder, on the live build.")
    was = {p: p.read_text(encoding="utf-8") for p, _ in files}
    text, worker = was[INDEX], WORKER.read_bytes()
    if "const NB_THEME_KEY='notebuilt.theme';" not in text or "VAULT_SW_GATE" not in text:
        fail("this index.html isn't Notebuilt's — wrong folder?")
    if "NB_QUIET_UPDATE" in text:
        fail("the new refresh rule is already in place — nothing to do.")
    if "NB_LOOK2" not in text:
        fail("this index.html is older than 2026.12.30-1340 — pull the live build first.")

    now = {}
    for p, edits in files:
        try:
            now[p] = apply_edits(was[p], edits)
        except EditError as e:
            fail(f"{p}: {e}")
    new = now[INDEX]

    # ---- guards ----------------------------------------------------------
    for s in REQUIRED_ONCE:
        if new.count(s) != 1:
            fail(f"expected exactly one {s.strip()[:80]!r}, found {new.count(s)}")
    for s in GONE:
        if s in new:
            fail(f"still there, and must not be: {s!r}")
    # Every way the page can refresh itself, counted: the worker taking charge,
    # Refresh with another window ahead, and a crew link opened in an open app.
    a, b = new.index("/* EGS standard PWA registration"), new.index("/* CHUNK18_INSTALL_PROMPT */\nlet deferredInstallPrompt")
    if new[a:b].count("location.reload()") != 3:                       # two in code, one in the Refresh comment
        fail(f"the registration block should mention location.reload() three times, found {new[a:b].count('location.reload()')}")
    if new.count("location.reload()") - new[a:b].count("location.reload()") != text.count("location.reload()") - 2:
        fail("a reload was added outside the registration block.")
    if new[a:b].count("touched=true") != 1 or new[a:b].count("asked=true") != 1:
        fail("touched and asked must each be set in one place.")
    for s in ("https://", "http://", 'onclick="', "localStorage.setItem("):
        if new.count(s) != text.count(s):
            fail(f"{s!r} appears {new.count(s)} times, was {text.count(s)} — nothing here talks to anyone or saves anything.")
    for x, y in (("/* EGS-SHARED:crew-task BEGIN */", "/* EGS-SHARED:crew-task END */"),
                 ("/* EGS-SHARED:guided-tour BEGIN */", "/* EGS-SHARED:guided-tour END */")):
        if text[text.index(x):text.index(y)] != new[new.index(x):new.index(y)]:
            fail(f"the shared block at {x!r} changed — it must not.")
    for p, edits in files:
        undo_proof(str(p), was[p], now[p], edits)
    # GitHub Pages runs .md files through Jekyll, where these start a template.
    for p in (NOTES, CONTROLS):
        for s in ("{%", "{{", "/Volumes/", "/Users/"):
            if now[p].count(s) != was[p].count(s):
                fail(f"{p} would gain {s!r}, which a public page must not.")
    if shutil.which("node"):
        fine, said = node_check(LOOK2, now[LOOK2])
        if not fine:
            fail(f"{LOOK2} would not run: {said}")
    grew = len(new.encode("utf-8")) - len(text.encode("utf-8"))
    if not GROW_LO < grew < GROW_HI:
        fail(f"index.html would grow by {grew} bytes — expected about {(GROW_LO + GROW_HI) // 2:,}.")

    # ---- backup, then write ---------------------------------------------
    baks = [(p, backup(p)) for p, _ in files]
    print("\U0001f5c4  Backups saved to " + ", ".join(str(b) for _, b in baks))
    for p, _ in files:
        p.write_text(now[p], encoding="utf-8")
    print("✏️  Applied " + ", ".join(f"{len(e)} edit{'s' if len(e) != 1 else ''} to {p}" for p, e in files)
          + f" (index.html +{grew:,} bytes)")

    # ---- syntax check, or restore ---------------------------------------
    ok, report = check_html(new)
    print(report)
    if WORKER.read_bytes() != worker:
        ok, report = False, "service-worker.js changed while this ran"
        print(report)
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            for p, b in baks:
                shutil.copy2(b, p)
            fail("restored every file from backup — nothing was changed.")

    print("\n✅ The new refresh rule is in. service-worker.js is untouched.")
    print("   Next: node test_quiet_update.mjs .   and   node test_sw_offline_browser.cjs, then the whole suite.")


GROW_LO, GROW_HI = 1400, 1720


if __name__ == "__main__":
    main()
