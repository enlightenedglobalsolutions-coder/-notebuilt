#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — asks the worker whether a crew report went, and marks it sent only on yes.
Run from the same folder as index.html:
    python3 fix_nb_report_sent.py

th_nb_report_sent. crewShareText() returned true as soon as the share sheet
closed without Cancel, or as soon as the text was copied, and crewSendReport()
then marked the report sent and said "Report sent". Nothing shows the text
went, so a worker could think the boss had a report that never left the phone
(the same kind of problem as the October 18 send button).

Edwin's decision, Dec 28: ask. After the share sheet closes, or after the text
is copied, a sheet asks "Did your report go?" with "I've sent it" and "Not yet".
Only "I've sent it" marks the report (lastSentAt, the send record, the toast).
"Not yet", tapping outside or the phone's back leave it unsent. Cancel in the
share sheet asks nothing, as before.

The question survives the trip to the texting app: with a protected project
unlocked, leaving the app runs vaultRelock(), which closes any open sheet
(reproduced Dec 29). A question closed while the page is hidden stays pending
and is drawn again when the page is visible, until it is answered or closed.

In parts, the question replaces the parts sheet; every way out of it resolves
crewShareText() and the existing draw() brings the parts sheet back with its
ticks. A part is ticked only on "I've sent it".

The no-share, no-clipboard sheet already asked; it now uses the same keys and
button words ("I've sent it" / "Not yet") and the same pending question, so it
survives the trip too. crewShareText(text) with no boss name still works (the
question says "your boss"). EGSCrew is not touched; the guard below proves it.

Also edits CONTROLS.md (Send report, part N of M, I've sent it, Not yet).

Gate: node test_report_sent.mjs .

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
CONTROLS = Path("CONTROLS.md")

ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv

CREW_BEGIN = "/* EGS-SHARED:crew-task BEGIN */"
CREW_END = "/* EGS-SHARED:crew-task END */"


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


def crew_block(s):
    a, b = s.find(CREW_BEGIN), s.find(CREW_END)
    if a < 0 or b < a or s.count(CREW_BEGIN) != 1 or s.count(CREW_END) != 1:
        fail("the EGSCrew component markers are not where they should be.")
    return s[a:b + len(CREW_END)]


def main():
    if not TARGET.exists() or not CONTROLS.exists():
        fail("index.html or CONTROLS.md not found. Run this from the app's repo folder.")

    text = TARGET.read_text(encoding="utf-8")
    ctext = CONTROLS.read_text(encoding="utf-8")
    if "NB_REPORT_SENT" in text:
        fail("already applied (NB_REPORT_SENT is present).")
    crew_before = crew_block(text)
    edits = []

    # ---- 1. crewShareText: ask after a share or a copy -------------------
    old = """/* Share, then clipboard, then the text on screen — there is always a way to
   get it out. Resolves true once it has left (shared or copied), false if the
   person backed out. `onManual` is called when they confirm a hand copy. */
async function crewShareText(text){
  if(navigator.share){
    try{ await navigator.share({ text }); return true; }
    catch(err){ if(err && err.name==='AbortError') return false; }
  }
  try{ await navigator.clipboard.writeText(text); toast('Copied — paste it into a text to your boss'); return true; }
  catch(e){}
  return await new Promise(resolve=>{
    sheet('<h2>Send this to your boss</h2>'
      +'<div class="muted" style="font-size:13px;margin-bottom:10px">Copy it and paste it into a text:</div>'
      +'<div class="card mono" style="font-size:12.5px;word-break:break-all;line-height:1.6;white-space:pre-wrap">'+esc(text)+'</div>'
      +'<button class="btn primary block" data-copy="'+esc(text)+'" style="margin-top:10px">Copy</button>'
      +'<button class="btn block" data-crew-sent-manual style="margin-top:8px">I’ve sent it</button>'
      +'<button class="btn block" data-crew-sent-cancel style="margin-top:8px">Not now</button>','crewreport');
    bindCopyButtons($mr);
    $mr.querySelector('[data-crew-sent-manual]').onclick=()=>{ closeSheet(); resolve(true); };
    $mr.querySelector('[data-crew-sent-cancel]').onclick=()=>{ closeSheet(); resolve(false); };
  });
}"""
    new = """/* Share, then clipboard, then the text on screen — there is always a way to
   get it out.
   NB_REPORT_SENT (th_nb_report_sent, decided by Edwin Dec 28) — the phone
   can't see whether a text went. A share sheet that closes without Cancel, or
   a copy, proves nothing, so after either one the worker is asked, and this
   resolves true ONLY on "I've sent it". "Not yet", tapping outside or the
   phone's back resolve false. Cancel in the share sheet asks nothing and
   resolves false. The no-share, no-clipboard sheet asks the same way, with the
   same keys and words. `boss` names who it goes to; without it, "your boss". */
/* The one open question. A question closed while the page is HIDDEN was not
   answered: with a protected project unlocked, leaving for the texting app
   runs vaultRelock(), which closes every sheet. So it stays pending and is
   drawn again when the page is visible. Closed with the page in sight, it is
   the worker's "not yet". If the app is closed first it is simply lost, and
   the report stays unsent — sending again is harmless, every report is whole. */
let _crewAsk=null;
function crewAskDraw(){
  const a=_crewAsk; if(!a) return;
  sheet(a.html,'crewreport');
  a.node=$mr.firstElementChild;
  bindCopyButtons($mr);
  const answer=v=>{ if(_crewAsk!==a) return; _crewAsk=null; closeSheet(); a.resolve(v); };
  $mr.querySelector('[data-crew-sent-manual]').onclick=()=>answer(true);
  $mr.querySelector('[data-crew-sent-cancel]').onclick=()=>answer(false);
}
function crewAskClosed(){
  const a=_crewAsk; if(!a || !a.node || $mr.contains(a.node)) return;
  a.node=null;
  if(document.visibilityState==='hidden') return;
  _crewAsk=null; a.resolve(false);
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible' && _crewAsk && !_crewAsk.node) crewAskDraw();
});
/* Watched from the first question on, never at load: this code runs before
   $mr is declared, and touching it here would stop the app booting. */
let _crewAskWatch=null;
function crewAsk(html){
  if(!_crewAskWatch){ _crewAskWatch=new MutationObserver(crewAskClosed); _crewAskWatch.observe($mr,{childList:true}); }
  return new Promise(resolve=>{
    const prev=_crewAsk; _crewAsk=null; if(prev) prev.resolve(false);
    _crewAsk={html, resolve, node:null};
    crewAskDraw();
  });
}
async function crewShareText(text, boss){
  let gone=false;
  if(navigator.share){
    try{ await navigator.share({ text }); gone=true; }
    catch(err){ if(err && err.name==='AbortError') return false; }
  }
  if(!gone){
    try{ await navigator.clipboard.writeText(text); toast('Copied — paste it into a text to your boss'); gone=true; }
    catch(e){}
  }
  if(gone) return await crewAsk('<h2>Did your report go?</h2>'
      +'<div class="muted" style="font-size:14px;line-height:1.6;margin-bottom:14px" data-crew-ask>I can’t see whether your text went. Once it’s on its way to '+esc(boss||'your boss')+', tap I’ve sent it.</div>'
      +'<button class="btn primary block" data-crew-sent-manual>I’ve sent it</button>'
      +'<button class="btn block" data-crew-sent-cancel style="margin-top:8px">Not yet</button>');
  return await crewAsk('<h2>Send this to your boss</h2>'
      +'<div class="muted" style="font-size:13px;margin-bottom:10px">Copy it and paste it into a text:</div>'
      +'<div class="card mono" style="font-size:12.5px;word-break:break-all;line-height:1.6;white-space:pre-wrap">'+esc(text)+'</div>'
      +'<button class="btn primary block" data-copy="'+esc(text)+'" style="margin-top:10px">Copy</button>'
      +'<button class="btn block" data-crew-sent-manual style="margin-top:8px">I’ve sent it</button>'
      +'<button class="btn block" data-crew-sent-cancel style="margin-top:8px">Not yet</button>');
}"""
    edits.append((old, new, "crewShareText"))

    # ---- 2. the boss's name goes into the question -----------------------
    edits.append(("    if(await crewShareText(line+'\\n'+sp.parts[0].link)){",
                  "    if(await crewShareText(line+'\\n'+sp.parts[0].link, L.boss.name)){",
                  "single-report share"))
    edits.append(("      if(!(await crewShareText(line+' (part '+n+' of '+N+')\\n'+p.link))){ draw(); return; }",
                  "      if(!(await crewShareText(line+' (part '+n+' of '+N+')\\n'+p.link, L.boss.name))){ draw(); return; }",
                  "part share"))

    try:
        working = apply_edits(text, edits)
    except EditError as e:
        fail(str(e))

    # ---- 3. CONTROLS.md, same commit ------------------------------------
    cedits = [
        ("| **Send report** `data-crew-report` | sends your progress to the boss | Builds the report and opens the phone's share sheet. It counts as sent as soon as the share sheet closes without Cancel, or, where there's no share sheet, as soon as it's copied | Does not check that a text really went to the boss | Send it again |",
         "| **Send report** `data-crew-report` | sends your progress to the boss | Builds the report and opens the phone's share sheet, or copies it where there's no share sheet. Then asks **Did your report go?**, and counts it as sent only on **I've sent it**. Cancel in the share sheet asks nothing | Does not check that a text really went to the boss; a share or a copy alone marks nothing | Send it again |",
         "CONTROLS Send report"),
        ("| **I've sent it** `data-crew-sent-manual` | says you sent it | Marks the report sent | Does not send anything itself | Send it again |",
         "| **I've sent it** `data-crew-sent-manual` | says you sent it | On **Did your report go?** or **Send this to your boss**: marks the report sent, or, in parts, ticks that part and goes back to the parts | Does not send anything itself | Send it again |",
         "CONTROLS I've sent it"),
        ("| **Not now** (send this to your boss) `data-crew-sent-cancel` | closes it | Closes the sheet | Does not mark the report sent | **Send report** |",
         "| **Not yet** (did your report go? / send this to your boss) `data-crew-sent-cancel` | closes it | Closes the question and leaves the report unsent; in parts, goes back to the parts with their ticks. Tapping outside or the phone's back does the same. Leaving the app doesn't: the question is there when you come back | Does not mark the report sent | **Send report** |",
         "CONTROLS Not yet"),
        ("| **Send report, part N of M** `data-crew-part` | sends that part | Opens the share sheet for that part and ticks it once shared | Does not send the other parts | Tap it again |",
         "| **Send report, part N of M** `data-crew-part` | sends that part | Opens the share sheet for that part, then asks **Did your report go?**; ticks it only on **I've sent it** | Does not send the other parts. Starting **Send report** again starts the parts over | Tap it again |",
         "CONTROLS part N of M"),
    ]
    try:
        cworking = apply_edits(ctext, cedits)
    except EditError as e:
        fail(str(e))

    # ---- guards ---------------------------------------------------------
    if crew_block(working) != crew_before:
        fail("the EGSCrew component changed — it must not.")
    if working.count("crewShareText(") != 3:
        fail(f"expected crewShareText( 3 times (1 definition, 2 calls), found {working.count('crewShareText(')}.")
    if working.count(", L.boss.name)") != 2:
        fail("the boss's name is not passed at both share calls.")
    if working.count("data-crew-sent-manual") != 3 or working.count("data-crew-sent-cancel") != 3:
        fail("the two question keys should appear in both sheets and in crewAskDraw() — 3 times each.")
    if ">Not now</button>','crewreport'" in working or "data-crew-sent-cancel style=\"margin-top:8px\">Not now" in working:
        fail("a crew sheet still says Not now.")
    if working.count(">Not yet</button>") != 2 or working.count(">I’ve sent it</button>") != 2:
        fail("the button words are not the same in both question sheets.")
    # Nothing in the new block may touch $mr at load: it sits above `const $mr`
    # (found by the gate on the first build — the app did not boot).
    blk = working[working.find("let _crewAsk=null;"):working.find("async function crewShareText(text, boss){")]
    top = [ln for ln in blk.splitlines() if ln.startswith("new ") or ln.startswith("}).observe(")]
    if top or "_crewAskWatch.observe($mr" not in blk:
        fail("the question's code would touch $mr at load.")
    if "Did your report go?" not in working or "I can’t see whether your text went. Once it’s on its way to " not in working:
        fail("the question's wording did not land.")
    # The marking itself must still sit behind crewShareText() resolving true.
    for must in ("      await crewMarkReport(key, {lastSentAt:whole.sentAt, send:{id:sp.sendId, parts:1, ticked:[1]}});\n      toast('Report sent');",
                 "_crewBuiltAt[key]=whole.sentAt;",
                 "  try{ if($mr && $mr.innerHTML) closeSheet(); }catch(e){}"):
        if working.count(must) != 1:
            fail(f"an invariant moved: {must[:60]!r}")
    if "data-crew-sent-cancel` | closes it" in cworking and "**Not now** (send this to your boss)" in cworking:
        fail("CONTROLS.md still has the Not now row.")

    # ---- backup, then write --------------------------------------------
    backup_path = backup(TARGET)
    print(f"\U0001f5c4  Backup saved to {backup_path}")
    cbackup_path = backup(CONTROLS)
    print(f"\U0001f5c4  Backup saved to {cbackup_path}")

    TARGET.write_text(working, encoding="utf-8")
    print(f"✏️  Applied {len(edits)} edit(s) to {TARGET}")

    # ---- syntax check: EVERY inline block, or restore -------------------
    ok, report = check_html(working)
    print(report)
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            shutil.copy2(backup_path, TARGET)
            fail("restored from backup — nothing was changed.")

    CONTROLS.write_text(cworking, encoding="utf-8")
    print(f"✏️  Applied {len(cedits)} edit(s) to {CONTROLS}")

    print("\n✅ A crew report counts as sent only when the worker says it went; the question survives leaving the app.")


if __name__ == "__main__":
    main()
