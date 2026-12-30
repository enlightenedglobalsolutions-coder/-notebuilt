#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — the new look, stage 2 of 7: the shared details
Run from the Notebuilt repo folder:
    python3 fix_nb_look2_details.py

Thread th_nb_look2_details, under th_nb_new_look. Drawn on Edwin's canvas,
"Notebuilt new look"; trial pictures 2026-12-28, his answers 2026-12-30.

WHAT CHANGES
------------
index.html
- Dividers: a tape measure in place of the 1 px line, everywhere .sec-head is
  drawn. A mark every 8 px, a brass one every 64, standing on the label's own
  baseline. No row grows and nothing under one moves.
- Icons: the five tab icons as the canvas draws them. Settings goes from a gear
  to two sliders; the only gear left is the one that edits categories.
- The tab bar: 72 px (56 before), solid, with a mark over the open tab. The 72
  is 64 and 8 of clear space, or more where the phone keeps a gesture bar.
- The add button: a round brass one, 16 px above the bar. Where it used to sit
  it always covered a corner of the last card, however far you scrolled.
  Day isn't on the canvas; it gets the same brass with a dark rim, because brass
  on paper is only 2:1.
- Messages at the bottom (back up, add to home screen, a new version) sit above
  the bar. They used to cover it: no tab could be tapped until one was closed.
  The add button, Send report, the toast and the end of the page step up over
  them by one number, --lift.
- Paper grain on the ground in Night and Day, none on Blueprint, with a switch
  in Settings, Appearance. On unless this phone turned it off. Two tiles, 2 KB
  each, built into the page. Day's specks are black at 6%, not the canvas's
  10%, which took small text to 4.2:1.
- The seal from the app icon, N and all, beside the top line of the five tab
  screens. On phones under 380 px the weekday is cut to three letters so the
  date and the seal both fit.
audit_contrast.py
- 151 gated pairings (was 123): the tab bar as a ground of its own, the plus on
  every shade of the button's metal, and every text role on the grain's own
  specks, read out of the two tiles.
CONTROLS.md
- A row for the grain switch.
CLAUDE.md
- A section on the shared details, and three lines that stopped being true.
test_look1_themes.mjs
- Its ground check now wants the grid on Blueprint AND the grain on Night and
  Day, where it only wanted a grid or nothing.
- Section 7 leaves out, by name, what this stage changes on purpose. Those are
  held to exact values by test_look2_details.mjs instead.
- Section 10's count.
test_onboarding.mjs
- Two checks said the backup reminder covers Settings. It doesn't any more: one
  now says so, and the pointer that waits while its target is covered is tested
  with a cover of its own.

NOT IN THIS STAGE
-----------------
To Do's cards and count line, covers, stamps, the project page, notes and the
camera (stages 3 to 7), and the canvas's larger titles, which come in with
their screens.

GATE
----
node test_look2_details.mjs <folder holding the new index.html>
Then the whole suite, and: python3 audit_contrast.py

Backs up first, exact-match anchors asserted ==1, every edit undone again in
memory to prove nothing else changed, every inline script block and the audit
syntax-checked, every file restored from backup on any failure.
"""
import base64
import hashlib
import shutil
import subprocess
import sys
import time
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
AUDIT = Path("audit_contrast.py")
NOTES = Path("CLAUDE.md")
CONTROLS = Path("CONTROLS.md")
LOOK1 = Path("test_look1_themes.mjs")
ONBOARD = Path("test_onboarding.mjs")
# Refuse to write when the syntax check cannot actually run (no node).
ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


# ---- the paper grain ------------------------------------------------------
# Two indexed PNGs, 160 x 160, one colour and see-through. The specks are the
# canvas's own, split by colour: its white ones at night, its black ones by
# day, where the white ones don't show. Checked against the hash of the files
# that were tested before anything is written.
GRAIN_NIGHT_SHA = "bf02c94b77c0426af3b6c31a94db5c93318f0f5e312ddf90828683860af02f00"
GRAIN_DAY_SHA = "cfd8a9d278dca52035faf15e676aba86ba6e278dac9777270f2b6b2231b54f63"
GRAIN_NIGHT = (
    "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"
)
GRAIN_DAY = (
    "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"
)

GRAIN_BLOCK = """<!-- NB_LOOK2 — the paper grain: two 160 px tiles of specks, one colour each,
     built into the page like the faces above. Nothing is fetched. White at 3.5%
     for Night, black at 6% for Day. They are here and not among the tokens so
     the tokens stay readable; audit_contrast.py reads the colours out of the
     tiles and holds every text role to 4.5:1 on a speck, so a tile has to stay
     an indexed PNG. The recipe is in fix_nb_look2_details.py. -->
<style id="nb-grain">
:root{
--grain-night:url(data:image/png;base64,""" + GRAIN_NIGHT + """);
--grain-day:url(data:image/png;base64,""" + GRAIN_DAY + """);
}
</style>
"""

# ---- the edits ------------------------------------------------------------
# Exact strings, never regex. Each anchor must match EXACTLY once.
DAY_TOKENS = r"""--nav-bg:#FBF9F3; --nav-ink:var(--paper-dim); --grain:var(--grain-day);
INDENT--tape-line:rgba(30,34,42,.25); --tape-tick:rgba(30,34,42,.32);
INDENT--add-art:linear-gradient(160deg,#F2D388 0%,#D7A94B 45%,#B4852F 100%);
INDENT--add-shadow:inset 0 0 0 1.5px #855E11,inset 0 2.5px 0 rgba(255,246,220,.75),0 8px 18px rgba(58,48,30,.34);
"""

INDEX_EDITS = [
    # ---- before the first frame
    (r"""  document.documentElement.setAttribute('data-theme',m);
  var k=m!=='system'?m:""",
     r"""  document.documentElement.setAttribute('data-theme',m);
  /* NB_LOOK2 — paper grain, the same way: on, unless this phone turned it off. */
  try{if(localStorage.getItem('notebuilt.grain')==='off')document.documentElement.setAttribute('data-grain','off');}catch(e){}
  var k=m!=='system'?m:""",
     "the first frame knows the grain switch"),

    # ---- tokens: Night
    (r"""    --nav-bg:rgba(20,24,29,.92);
""",
     r"""    --nav-bg:#101318;     /* the tab bar: a ground of its own, solid */
    --nav-ink:var(--paper-faint); /* a tab that isn't open */
""",
     "Night's tab bar"),

    (r"""    /* NB_LOOK — what is drawn ON the ground: nothing at night or by day,
       Blueprint's grid. One hook, read by every full-screen ground. */
    --ground-art:none; --ground-size:auto;
""",
     r"""    /* NB_LOOK — what is drawn ON the ground: paper grain at night and by day
       (NB_LOOK2), Blueprint's grid. One hook, read by every full-screen
       ground. A theme with grain picks its tile with --grain and leaves
       --ground-art alone: audit_contrast.py reads the specks through --grain,
       and one rule switches them all off (data-grain, below the themes). */
    --grain:var(--grain-night);
    --ground-art:var(--grain); --ground-size:160px 160px;
    /* NB_LOOK2 — the tape-measure divider: its edge, and the mark every 8 px.
       The one every 64 px is --brass. */
    --tape-line:rgba(236,230,216,.22); --tape-tick:rgba(236,230,216,.32);
    /* NB_LOOK2 — the add button's metal, and the light on it. */
    --add-art:linear-gradient(160deg,#F2D388 0%,#D7A94B 45%,#B4852F 100%);
    --add-shadow:inset 0 1px 0 rgba(255,246,220,.8),inset 0 -2px 0 rgba(80,52,8,.35),0 10px 22px rgba(0,0,0,.5);
    /* NB_LOOK2 — the tab bar's whole height: 64 px, and under that 8 px clear
       or as much as the phone keeps for its gesture bar. Whatever stands on
       the bar is placed from this. --lift is how far those step up while a
       message sits there; nbLift() sets it and nothing else does. */
    --bar:calc(64px + max(8px,var(--safe-b))); --lift:0px;
""",
     "Night's grain, tape, metal and the bar's height"),

    # ---- tokens: Day, both copies
    (r"""      --nav-bg:rgba(251,249,243,.92);
""",
     "      " + DAY_TOKENS.replace("INDENT", "      "),
     "Day on a light phone"),

    ("\n" + r"""    --nav-bg:rgba(251,249,243,.92);
""",
     "\n    " + DAY_TOKENS.replace("INDENT", "    "),
     "Day picked by name"),

    # ---- tokens: Blueprint
    (r"""    --nav-bg:rgba(13,51,89,.96);
""",
     r"""    --nav-bg:#0D3359; --nav-ink:var(--paper-dim); --grain:none;
    --tape-line:rgba(255,255,255,.45); --tape-tick:rgba(255,255,255,.5);
    --add-art:none; --add-shadow:inset 0 1px 0 rgba(255,250,225,.9),0 8px 18px rgba(4,20,40,.45);
""",
     "Blueprint's tab bar, tape and button"),

    (r"""    --radius:14px; --radius-sm:10px; --r-btn:12px; --r-tile:8px; --r-pill:999px;
    color:var(--paper);
  }
""",
     r"""    --radius:14px; --radius-sm:10px; --r-btn:12px; --r-tile:8px; --r-pill:999px;
    --nav-bg:#101318;
    color:var(--paper);
  }

  /* NB_LOOK2 — Settings, Paper grain, off. Blueprint's grid is not grain. */
  :root[data-grain="off"]:not([data-theme="blueprint"]){--ground-art:none}
""",
     "the dark layers' bar colour, and the grain switch"),

    # ---- the end of the page, and the seal
    (r"""    padding:calc(var(--safe-t) + 4px) 0 calc(var(--tap) + var(--safe-b) + 78px);
""",
     r"""    padding:calc(var(--safe-t) + 4px) 0 calc(var(--bar) + 68px + var(--lift));
""",
     "the end of the page clears the bar"),

    (r"""    text-transform:uppercase;color:var(--brass);display:block;margin-bottom:1px;
  }
""",
     r"""    text-transform:uppercase;color:var(--brass);display:block;margin-bottom:1px;
  }
  /* NB_LOOK2 — the seal beside a tab screen's top line (nbTop()). 20 px of
     seal in a 17 px line: the margins take back the difference, so no header
     grew. The longest date and the seal don't both fit on a phone under
     380 px, so there the weekday is cut to three letters; under 330 the seal
     gives way instead. */
  .nb-top{display:flex;align-items:center;gap:7px;color:var(--brass)}
  .nb-seal{flex:none;width:20px;height:20px;margin:-2.5px 0 -1.5px}
  .nb-day-s{display:none}
  @media (max-width:379px){.nb-day{display:none}.nb-day-s{display:inline}}
  @media (max-width:329px){.nb-seal{display:none}}
""",
     "the seal beside the top line"),

    # ---- the tape
    (r"""  /* ---- Section heading w/ blueprint rule ---- */
""",
     r"""  /* ---- Section heading, ruled with a tape measure ----
     NB_LOOK2 — the edge of the tape, a mark every 8 px and a brass one every
     64: eighths, if the brass is an inch. The row is laid out on its baseline,
     so the tape stands on the same line as the label and its brass is as tall
     as the capitals. 9 px is less than the label's own line, so no row grew. */
""",
     "comment: the tape"),

    (r"""  .sec-head .rule{flex:1;height:1px;background:var(--line)}
""",
     r"""  .sec-head .rule{flex:1;height:9px;background:
    repeating-linear-gradient(90deg,var(--brass) 0 1px,transparent 1px 64px) left bottom/100% 9px no-repeat,
    linear-gradient(var(--tape-line),var(--tape-line)) left bottom/100% 1px no-repeat,
    repeating-linear-gradient(90deg,var(--tape-tick) 0 1px,transparent 1px 8px) left bottom/100% 4px no-repeat}
""",
     "the tape divider"),

    # ---- what stands on the bar
    (r"""    bottom:calc(var(--tap) + var(--safe-b) + 18px);box-shadow:var(--shadow-pop)}
""",
     r"""    bottom:calc(var(--bar) + 8px + var(--lift));box-shadow:var(--shadow-pop)}
""",
     "Send report stands on the bar"),

    (r"""  /* ---- FAB ---- */
  .fab{
    position:fixed;right:18px;z-index:30;
    bottom:calc(var(--tap) + var(--safe-b) + 92px);
    width:58px;height:58px;border-radius:18px;background:var(--brass-fill);color:var(--on-brass);
    display:grid;place-items:center;box-shadow:var(--shadow-pop);
  }
  .fab:active{transform:translateY(1px)}
  .fab svg{width:26px;height:26px}
""",
     r"""  /* ---- FAB ----
     NB_LOOK2 — round brass, 16 px above the bar and in line with the cards'
     right edge. That is low enough for the last card of a list to scroll
     clear of it; higher up, it always covered a corner of one. The metal is a
     picture over the plate colour, so the plate rule still governs what is
     written on it. Day's dark rim is in --add-shadow: brass on paper is 2:1. */
  .fab{
    position:fixed;right:16px;z-index:30;
    bottom:calc(var(--bar) + 16px + var(--lift));
    width:60px;height:60px;border-radius:50%;
    background-color:var(--brass-fill);background-image:var(--add-art);color:var(--on-brass);
    display:grid;place-items:center;box-shadow:var(--add-shadow);transition:bottom .18s ease-out;
  }
  .fab:active{transform:translateY(1px)}
  .fab svg{width:26px;height:26px;stroke-width:2.6}
""",
     "the add button"),

    (r"""  /* ---- Bottom nav ---- */
  .nav{
    position:fixed;left:0;right:0;bottom:0;z-index:25;
    background:var(--nav-bg);backdrop-filter:blur(12px);
    border-top:1px solid var(--line-soft);
    padding-bottom:var(--safe-b);
    display:flex;
  }
  .nav button{
    flex:1;min-height:var(--tap);padding:9px 0 7px;
    display:flex;flex-direction:column;align-items:center;gap:3px;
    color:var(--paper-faint);font-size:10.5px;letter-spacing:.04em;
  }
  .nav button.active{color:var(--brass)}
  .nav button svg{width:23px;height:23px}
""",
     r"""  /* ---- Bottom nav ----
     NB_LOOK2 — --bar tall. The open tab is told twice, by its brass and by the
     mark on the bar's top edge, so it doesn't rest on colour alone. The mark
     is the reading brass, not the plate: the plate is 2:1 on Day's bar. */
  .nav{
    position:fixed;left:0;right:0;bottom:0;z-index:25;height:var(--bar);
    background:var(--nav-bg);
    border-top:1px solid var(--line-soft);
    padding-bottom:max(8px,var(--safe-b));
    display:flex;
  }
  .nav button{
    position:relative;flex:1;min-width:0;padding:0;
    display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
    color:var(--nav-ink);font-size:11px;font-weight:500;line-height:1.2;
  }
  .nav button.active{color:var(--brass)}
  .nav button.active::before{content:'';position:absolute;top:0;left:50%;width:26px;height:3px;
    margin-left:-13px;border-radius:0 0 3px 3px;background:var(--brass)}
  .nav button svg{width:22px;height:22px}
""",
     "the tab bar"),

    # ---- the messages
    (r"""  #install-banner{
    position:fixed;left:12px;right:12px;bottom:calc(var(--safe-b) + 14px);z-index:40;
""",
     r"""  /* NB_LOOK2 — a message at the bottom sits ON the tab bar, never over it: it
     used to stop every tab until it was closed. nbLift() steps the rest up. */
  #install-banner{
    position:fixed;left:12px;right:12px;bottom:calc(var(--bar) + 10px);z-index:40;
""",
     "Add to home screen sits on the bar"),

    (r"""  #backup-banner{
    position:fixed;left:12px;right:12px;bottom:calc(var(--safe-b) + 14px);z-index:40;
""",
     r"""  #backup-banner{
    position:fixed;left:12px;right:12px;bottom:calc(var(--bar) + 10px);z-index:40;
""",
     "Back up your projects sits on the bar"),

    (r"""  #backup-banner .txt b{color:var(--paper);display:block;font-family:var(--serif);font-size:15px;margin-bottom:2px}
""",
     r"""  #backup-banner .txt b{color:var(--paper);display:block;font-family:var(--serif);font-size:15px;margin-bottom:2px}
  /* NB_LOOK2 — "A new version is ready" is drawn by the shared service-worker
     block with an inline style of its own, so it is moved from here and that
     block stays as it is. The lock screen and the other full-screen layers
     have no tab bar: over those it keeps the spot it always had. */
  #egs-update{bottom:calc(var(--bar) + 10px)!important}
  :is(#lock,#viewer,#annotate,#vault,#camera):not(.hidden) ~ #egs-update{bottom:12px!important}
""",
     "A new version is ready sits on the bar"),

    (r"""    bottom:calc(var(--tap) + var(--safe-b) + 96px);
    background:var(--brass-fill);color:var(--on-brass);font-weight:600;font-size:14px;
""",
     r"""    bottom:calc(var(--bar) + 88px + var(--lift));
    background:var(--brass-fill);color:var(--on-brass);font-weight:600;font-size:14px;
""",
     "the toast clears the add button"),

    (r"""  /* The install and backup banners sit over the bottom nav, which is exactly
     where two walkthrough steps point. They stand aside while one runs and
     come straight back after (egs-tour-on is the engine's flag on <html>). */
""",
     r"""  /* The install and backup banners sit just above the tab bar, where the
     walkthrough's cards go when a step points at a tab. They stand aside while
     one runs and come straight back after (egs-tour-on is the engine's flag on
     <html>). */
""",
     "comment: banners and the walkthrough"),

    # ---- the tiles
    (r"""</style>
</head>
""",
     "</style>\n" + GRAIN_BLOCK + "</head>\n",
     "the two grain tiles"),

    # ---- icons
    (r"""/* ---------- tiny SVG icon set ---------- */
const I = {
  today:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9h17M8 3v3M16 3v3"/></svg>',
  calc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h0M12 11h0M16 11h0M8 15h0M12 15h0M16 15v4M8 19h4"/></svg>',
  house:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v9.5h12V10"/></svg>',
  note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h9l4 4V20.5H6z"/><path d="M14.5 3.5V8h4.5M9 13h6M9 16.5h6"/></svg>',
""",
     r"""/* ---------- tiny SVG icon set ---------- */
/* NB_LOOK2 — the five the tab bar draws (today, house, calc, note, sliders) are
   the canvas's, line for line. */
const I = {
  today:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="16" rx="2"/><path d="M8 2.5v4M16 2.5v4M3.5 9.5h17M9 14.5l2 2 4-4"/></svg>',
  calc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2.5" width="14" height="19" rx="2"/><rect x="8" y="5.5" width="8" height="4" rx=".5"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01"/></svg>',
  house:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 10.5L12 3.5l8.5 7V20a.5.5 0 0 1-.5.5h-5v-6h-6v6H4a.5.5 0 0 1-.5-.5z"/></svg>',
  note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2.5h8.5l4 4v15H6z"/><path d="M14.5 2.5v4h4M9 11h6.5M9 14.5h6.5M9 18h4"/></svg>',
""",
     "four tab icons"),

    (r"""  gear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v2.6M12 18.9v2.6M21.5 12h-2.6M5.1 12H2.5M18.7 5.3l-1.9 1.9M7.2 16.8l-1.9 1.9M18.7 18.7l-1.9-1.9M7.2 7.2 5.3 5.3"/></svg>',
""",
     r"""  sliders:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
""",
     "Settings: two sliders"),

    (r"""/* ---------- storage: localStorage JSON ---------- */
""",
     r"""/* NB_LOOK2 — the seal: the icon's ring, square and corner pins with its N,
   planks and all, in one colour and cut down to be read at 20 px. The N is
   MARK's own geometry at 86%. The gap round the diagonal is the ground showing
   through, so it still looks laid over the posts. It is for the eye only. */
const NB_SEAL = '<svg class="nb-seal" viewBox="0 0 64 64" fill="none" aria-hidden="true">'
 +'<g stroke="currentColor"><circle cx="32" cy="32" r="28" stroke-width="3"/><rect x="12.2" y="12.2" width="39.6" height="39.6" stroke-width="2"/></g>'
 +'<g fill="currentColor"><circle cx="12.2" cy="12.2" r="2.6"/><circle cx="51.8" cy="12.2" r="2.6"/><circle cx="51.8" cy="51.8" r="2.6"/><circle cx="12.2" cy="51.8" r="2.6"/>'
 +'<path d="M20.6 17.3H29V19.9H27.5V44.1H29V46.7H20.6V44.1H22.1V19.9H20.6zM35 17.3H43.4V19.9H41.9V44.1H43.4V46.7H35V44.1H36.5V19.9H35z"/>'
 +'<path d="M25.6 15.5L43.2 45.4L38.5 48.3L20.8 18.5z" stroke="var(--ink)" stroke-width="2.6" paint-order="stroke"/></g></svg>';
/* A tab screen's top line. Only the five tab screens carry the seal: a page
   inside one has Back in that spot. `words` is HTML, already escaped. */
function nbTop(words){ return '<div class="nb-top">'+NB_SEAL+'<span class="eyebrow">'+words+'</span></div>'; }

/* ---------- storage: localStorage JSON ---------- */
""",
     "the seal"),

    # ---- the switch
    (r"""  nbApplyTheme();
}
/* Following a live OS switch is the stylesheet's job""",
     r"""  nbApplyTheme();
}
/* NB_LOOK2 — paper grain: on, unless this phone turned it off. Its own key, for
   the reason the theme has one: it describes the phone, not the data. The
   <head> script puts data-grain on <html> before the first frame and the
   stylesheet does the rest, so what is on the screen IS the setting, and it is
   read from there. Only a tap writes it. */
const NB_GRAIN_KEY='notebuilt.grain';
function nbGrainOn(){ return document.documentElement.getAttribute('data-grain')!=='off'; }
function nbSetGrain(on){
  if(on) document.documentElement.removeAttribute('data-grain'); else document.documentElement.setAttribute('data-grain','off');
  try{ localStorage.setItem(NB_GRAIN_KEY,on?'on':'off'); }catch(e){}
}
function nbGrainRowHtml(){
  const on=nbGrainOn();
  return '<div class="card row"><div class="grow"><div>Paper grain</div><div class="muted" style="font-size:13px">'
    +(nbThemeShown()==='blueprint' ? 'For Day and Night. Blueprint has its grid instead.' : 'A fine speckle on the page, in Day and Night.')+'</div></div>'
    +'<div class="unit-toggle" role="group" aria-label="Paper grain">'+[['on','On'],['off','Off']].map(([v,l])=>
      `<button class="${on===(v==='on')?'on':''}" aria-pressed="${on===(v==='on')}" data-grain-set="${v}">${l}</button>`).join('')+'</div></div>';
}
/* Following a live OS switch is the stylesheet's job""",
     "the grain switch"),

    (r"""${esc(nbThemeSub())}</div>${nbThemePickHtml()}</div>
""",
     r"""${esc(nbThemeSub())}</div>${nbThemePickHtml()}</div>
    ${nbGrainRowHtml()}
""",
     "Settings: the grain row"),

    (r"""render(); toast('Theme: '+NB_THEME_LABEL[nbThemeMode()]); });
""",
     r"""render(); toast('Theme: '+NB_THEME_LABEL[nbThemeMode()]); });
  $app.querySelectorAll('[data-grain-set]').forEach(b=>b.onclick=()=>{ nbSetGrain(b.dataset.grainSet==='on'); render(); toast('Paper grain: '+(nbGrainOn()?'On':'Off')); });
""",
     "a tap on the grain switch"),

    (r"""the phone in the truck and the tablet on the bench can each be set to suit where they are used.',
""",
     r"""the phone in the truck and the tablet on the bench can each be set to suit where they are used.\n\nPaper grain is the fine speckle on the page in Day and Night. Turn it off for a plain page. It is kept per device too.',
""",
     "Theme help: the grain"),

    # ---- what a message does to the rest
    (r"""/* The install and backup banners are fixed over the bottom of the screen,
   and wrap to different heights. Send report must never be under one: when a
   banner is showing, the button sits just above its top edge. */
function crewLiftSend(){
  const app=document.getElementById('app'); if(!app) return;
  const btn=app.querySelector('.crew-send');
  const ban=['install-banner','backup-banner'].map(id=>document.getElementById(id)).find(Boolean);
  /* The page grows by as much as the button rose, so the last task can
     still be scrolled clear of it. Any other screen gets its padding back. */
  if(!btn || !ban){ if(btn) btn.style.bottom=''; app.style.paddingBottom=''; return; }
  const lift=Math.round(innerHeight - ban.getBoundingClientRect().top + 10);
  btn.style.bottom=lift+'px';
  app.style.paddingBottom=(lift+btn.offsetHeight+16)+'px';
}
new MutationObserver(crewLiftSend).observe(document.body,{childList:true});
window.addEventListener('resize',crewLiftSend);
""",
     r"""/* NB_LOOK2 — what stands on the tab bar. A message at the bottom (add to home
   screen, back up, a new version) sits on the bar and wraps to a different
   height on every phone. While one is up, the add button, Send report, the
   toast and the end of the page step up over it, all by one number the
   stylesheet reads: --lift. Nothing here touches those elements, so a redraw
   can't lose it. The size is watched as well as the page: the walkthrough
   hides two of these without removing them, and the update message changes its
   words. */
const NB_MESSAGES='#install-banner,#backup-banner,#egs-update';
const _nbSized=new WeakSet(), _nbSizes=window.ResizeObserver?new ResizeObserver(()=>nbLift()):null;
function nbLift(){
  let tall=0;
  document.querySelectorAll(NB_MESSAGES).forEach(m=>{
    tall=Math.max(tall,m.offsetHeight);
    if(_nbSizes && !_nbSized.has(m)){ _nbSized.add(m); _nbSizes.observe(m); }
  });
  const root=document.documentElement.style;
  if(tall) root.setProperty('--lift',(tall+10)+'px'); else root.removeProperty('--lift');
}
new MutationObserver(nbLift).observe(document.body,{childList:true});
window.addEventListener('resize',nbLift);
""",
     "nbLift: one number for all of it"),

    (r"""  $app.querySelectorAll('[data-crew-report]').forEach(b=>b.onclick=()=>crewSendReport(b.dataset.crewReport));
  crewLiftSend();
""",
     r"""  $app.querySelectorAll('[data-crew-report]').forEach(b=>b.onclick=()=>crewSendReport(b.dataset.crewReport));
""",
     "no second call needed"),

    # ---- the bar and the headers
    (r"""['notes','Notes',I.note],['settings','Settings',I.gear]];
""",
     r"""['notes','Notes',I.note],['settings','Settings',I.sliders]];
""",
     "the Settings tab"),

    (r"""`<button data-nav="${n}" class="${active===n?'active':''}">${ic}<span>${l}</span></button>`""",
     r"""`<button data-nav="${n}" class="${active===n?'active':''}"${active===n?' aria-current="page"':''}>${ic}<span>${l}</span></button>`""",
     "the open tab is said, not only shown"),

    (r"""  /* Landing header: share, then search. Two icon buttons is the ceiling here —
     the eyebrow date is the widest thing in this bar at phone width. */
  const head=`<div class="topbar"><div class="grow"><span class="eyebrow">${esc(d.toLocaleDateString(undefined,{weekday:'long'}))} · ${esc(d.toLocaleDateString(undefined,{month:'long',day:'numeric'}))}</span><h1>To Do ${nbHelpMark('todos')}</h1></div>
""",
     r"""  /* Landing header: share, then search. Two icon buttons is the ceiling here —
     the eyebrow date is the widest thing in this bar at phone width.
     NB_LOOK2 — both lengths of the weekday are written; the stylesheet shows
     the one that fits beside the seal. Some places end the short one in a dot. */
  const wk=w=>esc(d.toLocaleDateString(undefined,{weekday:w}).replace(/\.$/,''));
  const head=`<div class="topbar"><div class="grow">${nbTop(`<span class="nb-day">${wk('long')}</span><span class="nb-day-s">${wk('short')}</span> · ${esc(d.toLocaleDateString(undefined,{month:'long',day:'numeric'}))}`)}<h1>To Do ${nbHelpMark('todos')}</h1></div>
""",
     "To Do's header"),

    (r"""  const head=`<div class="topbar"><div class="grow"><span class="eyebrow">${esc(APP_NAME)}</span><h1>Projects ${nbHelpMark('projects')}</h1></div>
""",
     r"""  const head=`<div class="topbar"><div class="grow">${nbTop(esc(APP_NAME))}<h1>Projects ${nbHelpMark('projects')}</h1></div>
""",
     "Projects' header"),

    (r"""  const head=`<div class="topbar"><div class="grow"><span class="eyebrow">Notebook</span><h1>Notes ${nbHelpMark('notes')}</h1></div>
""",
     r"""  const head=`<div class="topbar"><div class="grow">${nbTop('Notebook')}<h1>Notes ${nbHelpMark('notes')}</h1></div>
""",
     "Notes' header"),

    (r"""  return '<div class="topbar"><div class="grow"><span class="eyebrow">'+esc(APP_NAME)+'</span><h1>Calculator</h1></div>'+unitTog+'</div>'
""",
     r"""  return '<div class="topbar"><div class="grow">'+nbTop(esc(APP_NAME))+'<h1>Calculator</h1></div>'+unitTog+'</div>'
""",
     "Calculator's header"),

    (r"""  return `<div class="topbar"><div class="grow"><span class="eyebrow">${esc(APP_NAME)}</span><h1>Settings</h1></div></div>
""",
     r"""  return `<div class="topbar"><div class="grow">${nbTop(esc(APP_NAME))}<h1>Settings</h1></div></div>
""",
     "Settings' header"),
]

AUDIT_EDITS = [
    (r"""  --line-strong on grounds     3:1 — an outline that IS the control (the
""",
     r"""  text roles on a speck        4.5:1, and --line-strong 3:1, on the darkest or
                               lightest speck of the paper grain, for the same
                               reason. The specks' colours are read out of the
                               tiles in <style id="nb-grain">. NB_LOOK2

  the tab bar                  4.5:1 — --nav-ink and --brass on --nav-bg, which
                               is a ground of its own. NB_LOOK2

  --on-brass on --add-art      4.5:1 — the plus, on every shade of the add
                               button's metal. NB_LOOK2

  --line-strong on grounds     3:1 — an outline that IS the control (the
""",
     "docstring: the shared details"),

    (r"""  * a colour Blueprint sets and the pinned layers don't pin: the camera and
    the photo viewer would pick up blue
""",
     r"""  * a colour Blueprint sets and the pinned layers don't pin: the camera and
    the photo viewer would pick up blue

And two for the grain (NB_LOOK2):
  * a daylight block that sets --ground-art itself: the specks are read
    through --grain, so a tile put straight on the page would go unchecked
  * a tile whose colours can't be read (not an indexed PNG)
""",
     "docstring: the grain's refusals"),

    (r"""import re
import sys
from pathlib import Path
""",
     r"""import base64
import re
import struct
import sys
from pathlib import Path
""",
     "imports"),

    (r"""def _block_after(css, anchor):
""",
     r"""def specks(html, name):
    # NB_LOOK2 — the see-through colours in a grain tile: [(r, g, b, alpha 0-1)]
    m = re.search(r"--" + name + r":url\(data:image/png;base64,([A-Za-z0-9+/=]+)\)", html)
    if not m:
        raise SystemExit(f"audit: no --{name} tile in the page")
    raw, i, plte, trns = base64.b64decode(m.group(1)), 8, b"", b""
    while i < len(raw):
        n, kind = struct.unpack(">I4s", raw[i:i + 8])
        body = raw[i + 8:i + 8 + n]
        plte, trns = (body if kind == b"PLTE" else plte), (body if kind == b"tRNS" else trns)
        i += 12 + n
    found = [(*plte[3 * k:3 * k + 3], trns[k] / 255 if k < len(trns) else 1.0) for k in range(len(plte) // 3)]
    found = [c for c in found if c[3] > 0]
    if not found:
        raise SystemExit(f"audit: --{name} isn't an indexed PNG, so its colours can't be read")
    return found


def speck_on(ground, c):
    g = [int(ground.lstrip("#")[k:k + 2], 16) for k in (0, 2, 4)]
    return "#" + "".join(f"{round(c[k] * c[3] + g[k] * (1 - c[3])):02X}" for k in range(3))


def alias(block, name):
    # the token another token stands for: --nav-ink:var(--paper-dim)
    m = re.search(name + r"\s*:\s*var\((--[a-z0-9-]+)\)", block)
    return m.group(1) if m else None


def _block_after(css, anchor):
""",
     "reading a tile, and a token that stands for another"),

    (r"""    day = dict(night)
    day.update(tokens_in(day_explicit))
""",
     r"""    # NB_LOOK2 — specks are only measured on a tile that comes through --grain.
    for block in (day_explicit, day_media):
        if "--ground-art" in names_in(block):
            raise SystemExit("audit: a daylight block sets --ground-art itself, so its specks would "
                             "go unchecked. Pick a tile with --grain instead")

    day = dict(night)
    day.update(tokens_in(day_explicit))
""",
     "a daylight tile comes through --grain"),

    (r"""    return {"night": night, "day": day, "blueprint": blueprint, "pinned": pinned}
""",
     r"""    # NB_LOOK2 — what each theme draws on its ground, its bar and its button.
    # Not the pinned layers: they are full-screen and draw none of the three.
    root = _block_after(css, ":root{")
    for t, block in ((night, root), (day, day_explicit), (blueprint, blueprint_block)):
        tile = alias(block, "--grain")
        t["specks"] = specks(html, tile.lstrip("-")) if tile else []
        t["nav-ink"] = t[alias(block, "--nav-ink")]
        t["metal"] = re.findall(r"#[0-9A-Fa-f]{6}", re.search(r"--add-art:([^;]*);", block).group(1))

    return {"night": night, "day": day, "blueprint": blueprint, "pinned": pinned}
""",
     "each theme's specks, bar and metal"),

    (r"""        # the plate rule
""",
     r"""        # NB_LOOK2 — the paper grain, the tab bar and the add button's metal
        extra = [(role, t[role], speck_on(t["--ink"], c), "a speck", AA_TEXT if role in TEXT_ROLES else AA_UI)
                 for c in t.get("specks", []) for role in TEXT_ROLES + ["--line-strong"]]
        if "nav-ink" in t:
            extra += [("--nav-ink", t["nav-ink"], t["--nav-bg"], "--nav-bg", AA_TEXT),
                      ("--brass", t["--brass"], t["--nav-bg"], "--nav-bg", AA_TEXT)]
        extra += [("--on-brass", t["--on-brass"], m, "the metal", AA_TEXT) for m in t.get("metal", [])]
        t["extra"] = len(extra)
        for role, fg, bg, where, need in extra:
            r = contrast(fg, bg)
            ok = r >= need
            if not ok:
                failures.append(f"{name}: {role} ({fg}) on {where} ({bg}) = {r:.2f}:1, needs {need}")
            if verbose or not ok:
                lines.append(f"    {'ok  ' if ok else 'FAIL'}  {role:<14} on {where:<8} {r:5.2f}:1")

        # the plate rule
""",
     "the shared details' gate"),

    (r"""    checked += sum(len(TEXT_ROLES) for t in contexts.values() if "--grid" in t)
""",
     r"""    checked += sum(len(TEXT_ROLES) for t in contexts.values() if "--grid" in t)
    checked += sum(t["extra"] for t in contexts.values())     # specks, bar, metal
""",
     "count them"),
]

CONTROLS_EDITS = [
    (r"""| **Beginner** / **Expert** `data-guide-set` |""",
     r"""| **On** / **Off** (Paper grain) `data-grain-set` | adds or removes a texture | Puts a fine speckle on the page in Day and Night, or takes it away. Kept on this phone | Does not change your data or other phones. Shows nothing in Blueprint, which has its grid instead | Tap the other |
| **Beginner** / **Expert** `data-guide-set` |""",
     "CONTROLS.md: the grain switch"),
]

TODAY = time.strftime("%Y-%m-%d")     # for CLAUDE.md's heading, as its other sections have it
NOTES_ANCHOR = r"""- **Fonts** are two subset files in `<style id="nb-fonts">`, after the main stylesheet: Zilla Slab 700 and JetBrains Mono 500 to 600. No request ever leaves the page for them. Body text is the phone's own. Licence in `LICENSE-fonts.txt`; the recipe is in the fix-script.
"""
NOTES_EDITS = [
    (r"""- **Send report** is fixed above the nav; `crewLiftSend()` raises it above the install/backup banners and pads the page to match.
""",
     r"""- **Send report** stands on the tab bar and steps up over a message there with everything else (`--lift`, see the shared details below).
""",
     "CLAUDE.md: Send report"),

    (r"""`python3 audit_contrast.py` (123 gated pairings). `NB_LOOK` marks""",
     r"""`python3 audit_contrast.py` (151 gated pairings since stage 2). `NB_LOOK` marks""",
     "CLAUDE.md: the audit's count"),

    (r"""read by `body`, `#lock` and `#vault`. Night and Day: none. Blueprint: the grid,""",
     r"""read by `body`, `#lock` and `#vault`. Night and Day: paper grain (stage 2). Blueprint: the grid,""",
     "CLAUDE.md: what is on the ground"),

    (NOTES_ANCHOR,
     NOTES_ANCHOR + r"""
## Shared details — the new look, stage 2 of 7 (th_nb_look2_details, shipped """ + TODAY + r""")

Built by `fix_nb_look2_details.py`; gate `node test_look2_details.mjs .` and `python3 audit_contrast.py`. `NB_LOOK2` marks its blocks.

- **Everything on the bar is placed from `--bar`** (64 px, then 8 or the phone's own gesture area): the end of the page, the add button, Send report, the toast and the three bottom messages. Never write a distance from the bottom of the screen for something that stands on the bar.
- **`--lift`** is how far those step up while a message is there (install, backup, a new version). `nbLift()` is its only writer. A new message goes into `NB_MESSAGES`. The update message comes from the shared service-worker block with an inline style, so its place is set in the stylesheet with `!important`; over a full-screen layer it stays at the bottom, clear of the PIN keys.
- **Paper grain.** Two indexed PNG tiles in `<style id="nb-grain">`. A theme picks one with `--grain` and leaves `--ground-art` alone: the audit reads the specks through `--grain`, refuses a daylight block that sets `--ground-art`, and holds text to 4.5:1 on a speck. Saved per phone in `notebuilt.grain`, not in the backup; the `<head>` script reads it for the first frame.
- **The tape** is `.sec-head .rule`, an empty span. It stands on the row's baseline, so keep `.sec-head` on `align-items:baseline`.
- **The seal** (`NB_SEAL`, drawn by `nbTop()`) is on the five tab screens only. To Do writes the weekday twice, long and short, and the stylesheet shows the one that fits.
- **The add button** is brass by `--add-art` over `--brass-fill`. Day's rim is in `--add-shadow`: brass on paper is 2:1, the rim 5:1.
""",
     "CLAUDE.md: the shared details"),
]

LOOK1_EDITS = [
    (r"""  return { attr:r.getAttribute('data-theme'), ground:b.backgroundColor, grid:b.backgroundImage!=='none', bar:""",
     r"""  return { attr:r.getAttribute('data-theme'), ground:b.backgroundColor, art:b.backgroundImage.startsWith('linear-gradient')?'grid':b.backgroundImage.startsWith('url("data:image/png')?'grain':b.backgroundImage, bar:""",
     "what is drawn on the ground, by name"),

    (r"""const isTheme = (s, t) => s.ground === rgb(INK[t]) && s.bar === INK[t] && s.grid === (t === 'blueprint');
""",
     r"""// Stage 2 put paper grain on Night and Day, so each theme has to show its own.
const isTheme = (s, t) => s.ground === rgb(INK[t]) && s.bar === INK[t] && s.art === (t === 'blueprint' ? 'grid' : 'grain');
""",
     "the ground check"),

    (r"""console.log('\n[7] Night and Day are exactly what they were, letter shapes and the theme row aside');
""",
     r"""console.log('\n[7] Night and Day are exactly what they were, letter shapes, the theme row and stage 2\'s own details aside');
// Stage 2 (th_nb_look2_details) changed these on purpose, so they are left out
// of both builds by name: the divider, the tab bar, the add button, the seal's
// line with its two weekdays, and the grain switch's row. test_look2_details.mjs
// holds each of them to exact values. Everything else is still compared.
const STAGE2 = '.sec-head .rule,#nav *,#fab,.nb-top,.nb-day,.nb-day-s';
""",
     "section 7: what stage 2 changed, by name"),

    (r"""querySelector('[data-theme-set]'))&&!e.closest(${JSON.stringify(PAY_UNSET)})).map(""",
     r"""querySelector('[data-theme-set],[data-grain-set]'))&&!e.closest(${JSON.stringify(PAY_UNSET)})&&!e.matches(${JSON.stringify(STAGE2)})).map(""",
     "section 7: leave them out"),

    (r"""  ok(c.d.length === 0 && c.n > 1000, `${theme}: ${c.n} elements, same colour, corner, border, spacing and size as ${OLD_REF}`, c.d.slice(0, 4)); }
""",
     r"""  ok(c.d.length === 0 && c.n > 850, `${theme}: ${c.n} elements, same colour, corner, border, spacing and size as ${OLD_REF}`, c.d.slice(0, 4)); }
""",
     "section 7: how many are left"),

    (r"""let a = auditOn(); ok(a.code === 0 && /all 123 gated pairings pass/.test(a.out), 'this build: 123 gated pairings pass', a);
""",
     r"""let a = auditOn(); ok(a.code === 0 && /all 151 gated pairings pass/.test(a.out), 'this build: 151 gated pairings pass', a);
""",
     "section 10: the audit's count"),
]

ONBOARD_EDITS = [
    (r"""ok(await p.ev(`!!document.getElementById('backup-banner')`) && !(await pointerTitle(p)), 'while the backup banner covers Settings, the pointer waits out of sight');
await p.tapSel('#backup-x');
ok(await waitFor(p, `(()=>{ const r=document.querySelector('.egs-point'); return !!r && r.style.display!=='none'; })()`), 'banner dismissed: the pointer shows');
""",
     r"""// Stage 2 of the new look sits the banner on the tab bar, so it no longer hides
// a tab. The pointer's waiting is tested with a cover of its own.
ok(await p.ev(`!!document.getElementById('backup-banner')`) && await hitIs(p, '#nav [data-nav="settings"]') && !!(await pointerTitle(p)), 'the backup banner leaves Settings clear, so the pointer shows with it up');
await p.ev(`(()=>{ const c=document.createElement('div'); c.id='t-cover'; c.style.cssText='position:fixed;left:0;right:0;bottom:0;height:120px;z-index:45'; document.body.appendChild(c); return true; })()`); await sleep(500);
ok(!(await pointerTitle(p)), 'while something covers Settings, the pointer waits out of sight');
await p.ev(`document.getElementById('t-cover').remove(); true`);
ok(await waitFor(p, `(()=>{ const r=document.querySelector('.egs-point'); return !!r && r.style.display!=='none'; })()`), 'uncovered: the pointer shows');
await p.ev(`document.querySelector('#backup-x').click(); true`);
""",
     "the pointer and the backup banner"),
]

REQUIRED_ONCE = (
    "<style id=\"nb-grain\">",
    "    --ground-art:var(--grain); --ground-size:160px 160px;",
    ":root[data-grain=\"off\"]:not([data-theme=\"blueprint\"]){--ground-art:none}",
    "    --bar:calc(64px + max(8px,var(--safe-b))); --lift:0px;",
    "const NB_SEAL = '<svg class=\"nb-seal\"",
    "function nbTop(words){",
    "function nbLift(){",
    "function nbSetGrain(on){",
    "    ${nbGrainRowHtml()}",
    "  sliders:'<svg",
    "  #egs-update{bottom:calc(var(--bar) + 10px)!important}",
)
GONE = (
    "crewLiftSend", "I.gear", "  gear:'<svg",
    "var(--safe-b) + 92px", "var(--safe-b) + 78px", "var(--safe-b) + 96px", "var(--safe-b) + 18px)",
    "bottom:calc(var(--safe-b) + 14px)",
    "backdrop-filter:blur(12px)",
)
# The tab bar's old height is out of every rule that stood on it: what is left
# of --tap is what it is for, a control a thumb can hit.
TAP_BOTTOMS = "bottom:calc(var(--tap)"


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
    files = [
        (INDEX, INDEX_EDITS), (AUDIT, AUDIT_EDITS), (NOTES, NOTES_EDITS), (CONTROLS, CONTROLS_EDITS),
        (LOOK1, LOOK1_EDITS), (ONBOARD, ONBOARD_EDITS),
    ]
    for p, _ in files:
        if not p.exists():
            fail(f"{p} not found. Run this from the Notebuilt repo folder, on the live build.")
    was = {p: p.read_text(encoding="utf-8") for p, _ in files}
    text = was[INDEX]
    if "const NB_THEME_KEY='notebuilt.theme';" not in text or "VAULT_CAMERA" not in text:
        fail("this index.html isn't Notebuilt's — wrong folder?")
    if "NB_LOOK2" in text or "nb-grain" in text:
        fail("stage 2 of the new look is already in place — nothing to do.")
    if "NB_BACK_HELP" not in text:
        fail("this index.html is older than 2026.12.30-0958 — pull the live build first.")
    for which, b64, want in (("night", GRAIN_NIGHT, GRAIN_NIGHT_SHA), ("day", GRAIN_DAY, GRAIN_DAY_SHA)):
        if hashlib.sha256(base64.b64decode(b64, validate=True)).hexdigest() != want:
            fail(f"the {which} grain in this script isn't the file that was tested — download the script again.")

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
            fail(f"expected exactly one {s[:80]!r}, found {new.count(s)}")
    for s in GONE:
        if s in new:
            fail(f"still there, and must not be: {s!r}")
    if TAP_BOTTOMS in new:
        fail("something still measures its distance from the bottom with the old bar's height.")
    # One writer each: startup never writes the grain, and --lift has one hand on it.
    if new.count("nbSetGrain(") != 2 or new.count("NB_GRAIN_KEY") != 2:
        fail("the grain must be written in one place, and only from a tap.")
    if new.count("setProperty('--lift'") != 1:
        fail("--lift must have one writer, nbLift().")
    if new.count("${nbTop(") + new.count("'+nbTop(") != 5:
        fail("the seal belongs on the five tab screens and nowhere else.")
    # The shared blocks are other apps' too: byte for byte as they were.
    for a, b in (("/* EGS-SHARED:crew-task BEGIN */", "/* EGS-SHARED:crew-task END */"),
                 ("/* EGS-SHARED:guided-tour BEGIN */", "/* EGS-SHARED:guided-tour END */"),
                 ("/* EGS standard PWA registration", "/* CHUNK18_INSTALL_PROMPT */\nlet deferredInstallPrompt")):
        if text[text.index(a):text.index(b)] != new[new.index(a):new.index(b)]:
            fail(f"the shared block at {a!r} changed — it must not.")
    # The privacy scan reads https:// as "the app talks to it".
    if new.count("https://") != text.count("https://") or new.count("http://") != text.count("http://"):
        fail("a web address was added — nothing in this stage talks to anyone.")
    if new.count('onclick="') != text.count('onclick="'):
        fail("an inline handler was added.")
    for p, edits in files:
        undo_proof(str(p), was[p], now[p], edits)
    # GitHub Pages runs .md files through Jekyll, where these start a template.
    for p in (NOTES, CONTROLS):
        for s in ("{%", "{{", "/Volumes/", "/Users/"):
            if now[p].count(s) != was[p].count(s):
                fail(f"{p} would gain {s!r}, which a public page must not.")
    try:
        compile(now[AUDIT], str(AUDIT), "exec")
    except SyntaxError as e:
        fail(f"audit_contrast.py would not run: {e}")
    if shutil.which("node"):
        for p in (LOOK1, ONBOARD):
            fine, said = node_check(p, now[p])
            if not fine:
                fail(f"{p} would not run: {said}")
    grew = len(new.encode("utf-8")) - len(text.encode("utf-8"))
    if not 14600 < grew < 15100:
        fail(f"index.html would grow by {grew} bytes — expected about 15 KB.")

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
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            for p, b in baks:
                shutil.copy2(b, p)
            fail("restored every file from backup — nothing was changed.")

    print("\n✅ Stage 2 is in: the tape, the tab bar, the brass button, the paper grain and the seal.")
    print("   Next: python3 audit_contrast.py, then node test_look2_details.mjs .   (real Chrome), then the whole suite.")


if __name__ == "__main__":
    main()
