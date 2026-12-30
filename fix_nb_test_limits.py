#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — a stuck test stops by itself (th_nb_test_limits)
Run from the same folder as index.html:
    python3 fix_nb_test_limits.py

Tests only. index.html and service-worker.js are never opened for writing, so
this is a plain commit: no version stamp, no deploy, no phone check.

1. A TIME LIMIT IN THE ELEVEN OLDER TESTS. They waited forever on a DevTools
   call that Chrome never answered: on Dec 30 a run of test_onboarding.mjs sat
   at [19] for 75 minutes. Each call now has the 30 s that test_report_sent.mjs
   and the tests after it already give (CDP_LIMIT_MS). A call that runs out
   prints "ABORT (no verdict)" with the call's name and exits 3. It is never a
   failed check and never a caught mutant. The timer ends the run itself,
   because these tests have catches that would swallow an error and carry on.
   test_plans_mode.mjs gets 120 s: one of its calls puts a 4000 x 3000 px sheet
   through the whole of Plans, 5 s in the test workspace and 18 s when starved.
2. test_onboarding.mjs WAITS 0.4 s before it taps the walkthrough's card or
   pointer. Their words change one frame before they move into place (27 px in
   section [20]), so a tap aimed in between missed: 5 of 60 tries on 685939a on
   an overloaded machine, 0 of 60 with the wait.
3. test_crew_worker.mjs COMPARES WITH b4175c0, the last build without crew
   tasks. It defaulted to HEAD, which has had them since October, and aborted.
4. test_calc_placeholder.mjs LEAVES THE SERVICE WORKER OUT. It serves the repo
   itself, so the worker installed, claimed the page and reloaded it, sometimes
   after the checks had begun: 24 of 24 overlapping runs broke on a starved
   machine. test_sw_offline_browser.cjs is the worker's own test.

Proven on every run: each of the eleven is run from a scratch copy that gives
Chrome 1 ms. It must stop itself with exit 3, name the call and leave its ports
free. If one doesn't, every file is put back.

Backs up first, exact-match anchors asserted ==1, every test syntax-checked, an
undo proof on every file, atomic.
"""
import hashlib
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, "/Volumes/AI Storage/EGS/platform")
try:
    from fixscript import backup, apply_edits, EditError
except ImportError as e:
    print(f"❌ cannot import platform/fixscript.py ({e}) — refusing to edit unguarded.")
    sys.exit(1)

NAMES = ["back_hash", "backup_folder", "calc_placeholder", "clear_done_protected", "controls", "crew_worker",
         "houses_schema", "look1_themes", "onboarding", "plans_mode", "true_words"]
TESTS = [Path(f"test_{n}.mjs") for n in NAMES]
NOTES = Path("CLAUDE.md")
APP = [Path("index.html"), Path("service-worker.js")]

# The same line, byte for byte, in all eleven.
SEND_OLD = ("const send = (method, params = {}, sessionId) => { const id = ++mid; "
            "ws.send(JSON.stringify({ id, method, params, sessionId })); "
            "return new Promise((res, rej) => pend.set(id, { res, rej })); };\n")
SEND_NEW = """// A call Chrome never answers stops the run: exit 3, naming the call. It is never
// a failed check or a caught mutant. The timer ends the run itself, because a
// catch further down would swallow an error and carry on.
const CDP_LIMIT_MS = 30000;
const send = (method, params = {}, sessionId) => {
  const id = ++mid; ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((res, rej) => {
    const t = setTimeout(() => {
      const at = String(params.expression || params.url || '').replace(/\\s+/g, ' ').trim().slice(0, 140);
      console.error(`\\nABORT (no verdict): DevTools call ${method} did not answer in ${CDP_LIMIT_MS / 1000} s${at ? ': ' + at : ''}`);
      console.log(`\\n${pass} passed, ${fail} failed before the stop — the run did not finish`);
      process.exit(3);
    }, CDP_LIMIT_MS);
    pend.set(id, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
  });
};
"""

LIMIT = "const CDP_LIMIT_MS = 30000;\n"
EXTRA = {
    "test_plans_mode.mjs": [(
        LIMIT,
        "// Longer here than in the other tests: one call puts a 4000 x 3000 px sheet\n"
        "// through the whole of Plans.\n"
        "const CDP_LIMIT_MS = 120000;\n",
        "a longer limit for the full-size sheet")],
    "test_calc_placeholder.mjs": [(
        "await ps('Page.enable'); await ps('Runtime.enable');\n",
        "await ps('Page.enable'); await ps('Runtime.enable');\n"
        "// This test serves the repo itself. With its service worker, the first visit ends\n"
        "// in a reload, and on a busy machine that landed in the middle of the checks.\n"
        "await ps('Page.addScriptToEvaluateOnNewDocument', { source: 'delete Navigator.prototype.serviceWorker' });\n",
        "no service worker, so no reload")],
    "test_onboarding.mjs": [(
        "  p.tapSel = async sel => {\n",
        "  p.tapSel = async sel => {\n"
        "    // The walkthrough's words change a frame before its card or pointer moves into\n"
        "    // place, so a tap aimed in between misses. A person can't be that fast.\n"
        "    if (/^\\.egs-(tour|point) /.test(sel)) await sleep(400);\n",
        "the walkthrough's card settles before a tap")],
    "test_crew_worker.mjs": [
        ("[old git ref, default HEAD]", "[old git ref, default b4175c0]", "the old build, in the usage line"),
        ("const OLD_REF = process.argv[3] || 'HEAD';\n",
         "const OLD_REF = process.argv[3] || 'b4175c0';      // the last build without crew tasks\n",
         "the old build crew_worker compares with")],
}

NOTES_OLD = "Removing the node by hand leaves a back press that does nothing.\n"
NOTES_NEW = NOTES_OLD + """
## A stuck test stops by itself (th_nb_test_limits, %s)

Built by `fix_nb_test_limits.py`. Tests only: no app file changed, so it was a plain commit with no version stamp.

- **Every DevTools call in every `test_*.mjs` has 30 s** (`CDP_LIMIT_MS`; 120 s in `test_plans_mode.mjs`, which processes a full-size sheet in one call), and a new test needs the same. A call that runs out prints `ABORT (no verdict)` with the call's name and exits 3. That says nothing about the build: run that test again. The eleven older tests end the run from the timer itself, because their catches would swallow an error.
- **`test_onboarding.mjs` waits 0.4 s before it taps the walkthrough's card or pointer.** Their words change a frame before they move into place, so an earlier tap could miss (section [20], found shipping th_nb_look2_details).
- **`test_crew_worker.mjs` compares with `b4175c0`**, the last build without crew tasks, unless it is given another ref. It used to default to `HEAD` and abort.
- **`test_calc_placeholder.mjs` runs without the service worker.** It serves the repo itself, and the worker's first visit ends in a reload that could land in the middle of the checks.
""" % time.strftime("%Y-%m-%d")


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


def sha(paths):
    return hashlib.sha256(b"".join(p.read_bytes() for p in paths)).hexdigest()


def parses(name, text):
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / name
        f.write_text(text, encoding="utf-8")
        r = subprocess.run(["node", "--check", str(f)], capture_output=True, text=True)
    return "" if r.returncode == 0 else (r.stderr.strip() or "node --check failed")[:400]


def listening(port):
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


def stops_itself(path, text):
    """Runs the test with 1 ms for Chrome. Returns what is wrong, or ''."""
    ports = [int(x) for x in re.findall(r"\b(?:HTTP2?|DBG) = (\d+)", text)]
    if len(ports) < 2:
        return "its ports can't be read"
    busy = [p for p in ports if listening(p)]
    if busy:
        return f"port {busy[0]} is already in use. Is another test still running?"
    scratch = Path(f".nb-limit-{path.name}")
    try:
        scratch.write_text(re.sub(r"const CDP_LIMIT_MS = \d+;", "const CDP_LIMIT_MS = 1;", text), encoding="utf-8")
        r = subprocess.run(["node", scratch.name, "."], capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        return "it did not stop"
    finally:
        scratch.unlink(missing_ok=True)
    if r.returncode != 3 or "ABORT (no verdict): DevTools call " not in r.stderr or "the run did not finish" not in r.stdout:
        return f"exit {r.returncode}: {(r.stderr.strip() or r.stdout.strip())[-300:]}"
    for _ in range(60):
        left = [p for p in ports if listening(p)]
        if not left:
            return ""
        time.sleep(0.25)
    return f"it left something running on port {left[0]}"


def main():
    for p in TESTS + [NOTES] + APP:
        if not p.exists():
            fail(f"{p} not found. Run this from the app's repo folder.")
    if not shutil.which("node"):
        fail("node not found — these tests can't be checked without it.")
    was = {p: p.read_text(encoding="utf-8") for p in TESTS + [NOTES]}
    done = [p.name for p in TESTS if "CDP_LIMIT_MS" in was[p]]
    if done:
        fail(f"{done[0]} already has a time limit — this fix has run.")
    # The rule covers the folder, not a list: a test this script doesn't know about must not slip by.
    for p in sorted(Path(".").glob("test_*.mjs")):
        if p not in was and "Runtime.evaluate" in p.read_text(encoding="utf-8") and "CDP_LIMIT_MS" not in p.read_text(encoding="utf-8"):
            fail(f"{p} has no time limit either, and this script doesn't know it. Nothing was changed.")
    app = sha(APP)

    now, count = {}, {}
    for p in TESTS + [NOTES]:
        edits = [(NOTES_OLD, NOTES_NEW, "the notes")] if p == NOTES else \
                [(SEND_OLD, SEND_NEW, "the time limit")] + EXTRA.get(p.name, [])
        try:
            now[p] = apply_edits(was[p], edits)
        except EditError as e:
            fail(f"{p}: {e} — not the file this was written for. Nothing was changed.")
        count[p] = len(edits)
        back = now[p]
        for old, new, label in reversed(edits):
            if back.count(new) != 1:
                fail(f"{p}: '{label}' can't be undone cleanly. Nothing was changed.")
            back = back.replace(new, old)
        if back != was[p]:
            fail(f"{p}: something outside the edits changed. Nothing was written.")
        if p != NOTES:
            bad = parses(p.name, now[p])
            if bad:
                fail(f"{p} doesn't parse: {bad}")
    if re.search(r"\{%|\{\{|/Volumes/|/Users/", NOTES_NEW):
        fail("the notes hold a template mark or a path from this machine. Nothing was changed.")

    kept = [backup(p) for p in now]
    problem = ""
    try:
        for p, text in now.items():
            p.write_text(text, encoding="utf-8")
        print(f"Applied {sum(count.values())} edits to {len(TESTS)} tests and CLAUDE.md. Every test parses.")
        print("Giving each test's first call 1 ms, to see that the test stops itself:")
        for p in TESTS:
            bad = stops_itself(p, now[p])
            print(f"  {'FAIL' if bad else 'stops'}  {p}{'  → ' + bad if bad else ''}")
            if bad:
                problem = f"{p}: {bad}"
                break
        if not problem and sha(APP) != app:
            problem = "index.html or service-worker.js changed while this ran"
    except BaseException as e:
        problem = problem or f"{type(e).__name__}: {e}"
    if problem:
        for p, text in was.items():
            p.write_text(text, encoding="utf-8")
        fail(f"{problem}\n   Every file is back as it was.")
    print(f"✅ all {len(TESTS)} stop themselves and leave nothing running. index.html and service-worker.js are untouched.")
    print(f"   Backups, not for the commit: {', '.join(b.name for b in map(Path, kept))[:220]} …")
    print("   Next: run the eleven tests as they are. Every count stays what it was on bf3dafd.")


if __name__ == "__main__":
    main()
