#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — the new look, stage 1 of 7: three themes and the lettering
Run from the Notebuilt repo folder (index.html, audit_contrast.py, CLAUDE.md):
    python3 fix_nb_look1_themes.py

Thread th_nb_look1_themes, under th_nb_new_look. Decided by Edwin: a third
theme, Blueprint, beside Day and Night (2026-12-13); seven stages, in this
order, one ship each (2026-12-25).

WHAT CHANGES
------------
index.html
- Blueprint: white line work on drafting blue #12406F, one yellow #F6D35B,
  square corners, a ruled grid on the ground. The ground, text and yellow are
  the canvas's. Faint text, hints, the status colours and the lines are not
  drawn there, so they were picked against audit_contrast.py: night's faint
  text and status colours sit at 3.3 to 3.5:1 on this blue.
- Picked by hand only. Auto still means Day or Night, whichever the phone is on.
- THE TRAP: the daylight media block stood down for "dark" alone, so on a phone
  set to light it also matched under a saved "blueprint". Its guard names both
  now. With two names in it the selector outranks a plain theme block, so a
  theme left out of the guard gets day's colours on a light phone, and looks
  right on every other one. The audit refuses a file like that, and a mutant
  shows the gate sees it.
- Lettering: Zilla Slab Bold for headings, JetBrains Mono for labels and
  figures, built into the page (two subset files, about 42 KB as text).
  Nothing is fetched. Body text stays the phone's own on purpose: on most
  Android phones that is already Roboto.
- The theme picker moves to a row of its own in Settings. Four names left 66 px
  for the text beside them on a 390 px phone and 0 px on a 320 px one.
- Corner shapes become tokens (--r-btn, --r-tile, --r-pill). Night and Day keep
  the values those rules always had; only Blueprint squares them.
- Copy: the Theme help and the line under Theme in Settings name Blueprint.
- An older build reads a saved "blueprint" as Auto, so nothing breaks if a
  phone falls back to its last saved copy.
audit_contrast.py
- Covers Blueprint: 123 gated pairings (was 87). The text roles are also held
  to 4.5:1 on a grid line, because section labels and the date sit on the bare
  ground. It refuses a Blueprint block that forgets a token day sets, a named
  theme missing from the daylight guard, and a pinned layer that forgets one.
CLAUDE.md
- A section on themes and lettering.
LICENSE-fonts.txt (new)
- The SIL Open Font License both faces are under.

NOT IN THIS STAGE
-----------------
Night and Day keep every colour, size and corner they had. No screen's layout
moves apart from the theme row. Tape dividers, line icons, the round add
button and paper grain are stage 2.

FONT RECIPE (rebuilds byte for byte)
------------------------------------
Sources: github.com/google/fonts, ofl/zillaslab/ZillaSlab-Bold.ttf and
ofl/jetbrainsmono/JetBrainsMono[wght].ttf. JetBrains Mono is cut to the 500 to
600 range with fontTools.varLib.instancer. Then, for each:
  pyftsubset <file> --flavor=woff2 --no-hinting --no-recalc-timestamp
    --name-IDs=0,1,2,3,4,5,6,13,14
    --layout-features=kern,ccmp,locl,mark,mkmk   (JetBrains Mono: ccmp,locl,mark)
    --unicodes=U+0020-007E,U+00A0-017F,U+0218-021B,U+02C6,U+02DA,U+02DC,U+2010-2015,U+2018-201E,U+2020-2022,
      U+2026,U+2030,U+2032,U+2033,U+2039,U+203A,U+2044,U+20AC,U+2122,
      U+2190-2193,U+2212,U+2215,U+2248,U+2260,U+2264,U+2265
Latin-1 and Latin Extended-A, so names like Wiśniewski and Bélanger are drawn
whole. JetBrains Mono's code ligatures are left out: what someone types is
what they see. The eighths (⅜) are left to the phone's font, because neither
face has all four.

GATE
----
node test_look1_themes.mjs <folder holding the new index.html>
Real headless Chrome over raw CDP, no deps. Every theme on a light and a dark
phone, cold loads, the light-phone trap, Auto, the picker at 320 px, the faces
Chrome really drew with, no request leaving the page, every screen in every
theme at four widths, contrast measured on the painted screens, Night and Day
unchanged against the live build, the layers that stay dark, the live build
reading a saved "blueprint", and mutants for every guarded mistake.
Then the whole suite, and: python3 audit_contrast.py

Backs up first, exact-match anchors asserted ==1, every edit undone again in
memory to prove nothing else changed, every inline script block and the audit
syntax-checked, every file restored from backup on any failure.
"""
import base64
import hashlib
import shutil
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
LICENCE = Path("LICENSE-fonts.txt")
# Refuse to write when the syntax check cannot actually run (no node).
ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


# ---- the faces ------------------------------------------------------------
# woff2, base64. Checked against the hash of the file that was tested before
# anything is written: a copy-paste that dropped a character stops here.
ZILLA_SHA = "df4d6cf9f561774ae5cbd7908d8adb78431680184576304120fc372fa80afef8"
MONO_SHA = "a7fa12c485e10dece84aba10813eda2bea28809e608a1d209bee495c3bbbd66d"
ZILLA = (
    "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"
)
MONO = (
    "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"
    "eGNMMu+8WjVppre6131FbFiAHrkVwAMQAAA="
)

FONT_BLOCK = r"""<!-- NB_LOOK — the two faces Notebuilt's headings and labels are drawn in, built
     into the page. Nothing is fetched: they work offline, and nobody else is
     told the app was opened.
     Zilla Slab Bold, Copyright 2017 The Mozilla Foundation. JetBrains Mono 500
     to 600, Copyright 2020 The JetBrains Mono Project Authors. Both under the
     SIL Open Font License 1.1, in LICENSE-fonts.txt and in the files themselves.
     Cut down to Latin letters and signs. JetBrains Mono's code ligatures are
     left out, so what someone types is what they see.
     A style block of its own, after the stylesheet, so the tokens stay
     readable and audit_contrast.py still finds them in the first one. The
     recipe is in fix_nb_look1_themes.py. -->
<style id="nb-fonts">
@font-face{font-family:"Zilla Slab";font-style:normal;font-weight:700;font-display:block;src:url(data:font/woff2;base64,""" + ZILLA + r""") format("woff2")}
@font-face{font-family:"JetBrains Mono";font-style:normal;font-weight:500 600;font-display:block;src:url(data:font/woff2;base64,""" + MONO + r""") format("woff2")}
</style>"""

BLUEPRINT_BLOCK = r"""  /* ---- Blueprint: a drawing set unrolled on the bench ----
     NB_LOOK — decided by Edwin, 2026-12-13: a third theme beside Day and
     Night, picked by name. Auto never lands on it.

     White line work on drafting blue, and one yellow for what matters.
     Raised surfaces go DEEPER than the ground here, so "raised = further
     from the ground colour" still holds and no rule below had to change. The
     ground, the text and the yellow are the canvas's. --paper-faint,
     --placeholder, --doing, --done, --danger and the lines are not drawn
     there and were picked here, against audit_contrast.py: night's faint
     text and status colours sit at 3.3 to 3.5:1 on this blue.

     This block names EVERY token the day block names. One left out would
     quietly stay night's; the audit refuses the file instead.

     --grid is a solid colour and not see-through white, for two reasons: two
     lines crossing don't add up to a brighter dot, and the audit can read
     it. Section labels, the date and the version stamp sit on the bare
     ground, so these lines run behind them, and the text roles are held to
     4.5:1 on a line as well as between them. */
  :root[data-theme="blueprint"]{
    --ink:#12406F; --ink-2:#0F3861; --ink-3:#0D335A;
    --line:#8CA3BA; --line-soft:#64819E; --line-strong:#B6C2CD;
    --paper:#F4F8FF; --paper-dim:#BFD3EA; --paper-faint:#A9C2DE; --placeholder:#7998BC;
    --brass:#F6D35B; --brass-fill:#F6D35B; --on-brass:#1A2B40;
    --doing:#8FC7FF; --done:#A6D88C; --danger:#FFA89C;
    --done-wash:rgba(166,216,140,.14);
    --nav-bg:rgba(13,51,89,.96);
    --scrim:rgba(4,20,40,.62);
    --shadow-pop:0 8px 18px rgba(4,20,40,.45);
    --shadow-card:0 8px 18px rgba(4,20,40,.4);
    --grid:#254F7B; --grid-fine:#1D4975;
    --ground-art:linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px),linear-gradient(var(--grid-fine) 1px,transparent 1px),linear-gradient(90deg,var(--grid-fine) 1px,transparent 1px);
    --ground-size:80px 80px,80px 80px,16px 16px,16px 16px;
    --radius:6px; --radius-sm:5px; --r-btn:6px; --r-tile:4px; --r-pill:6px;
    /* No color-scheme, as Night and Day have none: asked for dark, the phone
       draws its tick boxes grey, 2.5:1 on this blue. Left alone they are
       white, 9:1. */
  }

  /* ---- Surfaces that are dark BY NATURE, in every theme ----"""

THEME_JS_OLD = r"""const NB_THEME_KEY='notebuilt.theme';
function nbThemeMode(){
  try{ const m=localStorage.getItem(NB_THEME_KEY); return (m==='light'||m==='dark')?m:'system'; }
  catch(e){ return 'system'; }
}
const NB_THEME_LABEL={light:'Day',dark:'Night',system:'Auto'};
/* What the phone would show right now, which is only the same as the mode
   when the mode is not 'system'. Absent matchMedia, night — the identity. */
function nbThemeIsDark(){
  const m=nbThemeMode();
  if(m!=='system') return m==='dark';
  return !(window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches);
}"""

THEME_JS_NEW = r"""const NB_THEME_KEY='notebuilt.theme';
/* NB_LOOK — the themes picked by name. Anything else, a name from a newer
   Notebuilt included, reads as Auto. The <head> script holds the same three. */
const NB_THEMES=['light','dark','blueprint'];
function nbThemeMode(){
  try{ const m=localStorage.getItem(NB_THEME_KEY); return NB_THEMES.includes(m)?m:'system'; }
  catch(e){ return 'system'; }
}
const NB_THEME_LABEL={light:'Day',dark:'Night',blueprint:'Blueprint',system:'Auto'};
/* The theme on the screen right now, which is only the same as the mode when
   the mode is not 'system'. Auto is Day or Night, never Blueprint. Absent
   matchMedia, night — the identity. */
function nbThemeShown(){
  const m=nbThemeMode();
  if(m!=='system') return m;
  return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark';
}
/* NB_LOOK — Settings: the line under Theme, and the picker on its own row. */
function nbThemeSub(){
  const m=nbThemeMode();
  if(m==='system') return 'Following your phone — '+(nbThemeShown()==='light'?'day':'night')+' right now.';
  return {light:'Always daylight, even when your phone is set to night.',
          dark:'Always night, even when your phone is set to day.',
          blueprint:'Always Blueprint, whatever your phone is set to.'}[m];
}
function nbThemePickHtml(){
  const on=nbThemeMode();
  return '<div class="unit-toggle theme-pick" role="group" aria-label="Theme">'+[...NB_THEMES,'system'].map(m=>
    `<button class="${on===m?'on':''}" aria-pressed="${on===m}" data-theme-set="${m}">${NB_THEME_LABEL[m]}</button>`).join('')+'</div>';
}"""

# ---- the edits ------------------------------------------------------------
# Exact strings, never regex. Each anchor must match EXACTLY once.
INDEX_EDITS = [
    # ---- before the first frame
    (r"""<script>window.NB_THEME_BAR={dark:'#15181D',light:'#F6F3EC'};""",
     r"""<script>window.NB_THEME_BAR={dark:'#15181D',light:'#F6F3EC',blueprint:'#12406F'};""",
     "status bar colour for Blueprint"),

    (r"""if(s==='light'||s==='dark')m=s;}catch(e){}""",
     r"""if(s==='light'||s==='dark'||s==='blueprint')m=s;}catch(e){}""",
     "the first frame knows Blueprint"),

    (r"""  var dark=(m==='dark')||(m==='system'&&!(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches));
""",
     r"""  var k=m!=='system'?m:((window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark');
""",
     "the first frame picks one of three"),

    (r"""  if(t)t.setAttribute('content',dark?window.NB_THEME_BAR.dark:window.NB_THEME_BAR.light);})();</script>""",
     r"""  if(t)t.setAttribute('content',window.NB_THEME_BAR[k]);})();</script>""",
     "the first frame's status bar"),

    # ---- tokens
    (r"""     clears 4.5:1 in BOTH themes. --paper-faint, --doing and --danger were""",
     r"""     clears 4.5:1 in EVERY theme. --paper-faint, --doing and --danger were""",
     "comment: every theme"),

    (r"""    --radius:14px;
    --radius-sm:10px;
    --tap:46px;
""",
     r"""    --radius:14px;
    --radius-sm:10px;
    /* NB_LOOK — the other corners, named by what they round. Blueprint squares
       them; Night and Day keep the values these rules always had. */
    --r-btn:12px; --r-tile:8px; --r-pill:999px;
    /* NB_LOOK — what is drawn ON the ground: nothing at night or by day,
       Blueprint's grid. One hook, read by every full-screen ground. */
    --ground-art:none; --ground-size:auto;
    --tap:46px;
""",
     "corner and ground tokens"),

    (r"""    --serif:ui-serif,Georgia,"Times New Roman",serif;
""",
     r"""    /* NB_LOOK — the built-in faces first (nb-fonts, below this stylesheet),
       then the phone's own, which draw if a face ever fails to load. Body
       text is the phone's own on purpose. */
    --serif:"Zilla Slab",ui-serif,Georgia,"Times New Roman",serif;
""",
     "headings in Zilla Slab"),

    (r"""    --mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
""",
     r"""    --mono:"JetBrains Mono",ui-monospace,"SF Mono",Menlo,Consolas,monospace;
""",
     "labels in JetBrains Mono"),

    (r"""     ORDER MATTERS BELOW. The media block is guarded so an explicit choice
     of night wins over a daylight phone, and the [data-theme="light"] block
     is written AFTER it because the two have identical specificity — source
     order is the only thing separating them. Moving either one breaks a
     mode without breaking anything a quick look would catch. */
""",
     r"""     THE GUARD MATTERS BELOW. The media block must stand down for every theme
     picked by name except day. One left out gets day's colours laid over it
     on a phone set to light, and looks right on every other phone. With two
     names in it this selector outranks a plain theme block, so where a
     block sits won't save one the guard forgot. The audit refuses a file
     with a named theme missing from it. */
""",
     "comment: the guard"),

    (r"""    :root:not([data-theme="dark"]){
""",
     r"""    :root:not([data-theme="dark"]):not([data-theme="blueprint"]){
""",
     "daylight stands down for Blueprint"),

    (r"""  /* ---- Surfaces that are dark BY NATURE, in either theme ----""",
     BLUEPRINT_BLOCK,
     "the Blueprint block"),

    (r"""    --doing:#7194B9; --done:#7E9D63; --danger:#D07A64;
    color:var(--paper);
""",
     r"""    --doing:#7194B9; --done:#7E9D63; --danger:#D07A64;
    --radius:14px; --radius-sm:10px; --r-btn:12px; --r-tile:8px; --r-pill:999px;
    color:var(--paper);
""",
     "the dark-by-nature layers keep night's corners"),

    # ---- the ground
    (r"""  body{
    background:var(--ink);
""",
     r"""  body{
    background-color:var(--ink);background-image:var(--ground-art);background-size:var(--ground-size);
""",
     "page ground"),

    (r"""    position:fixed;inset:0;z-index:100;background:var(--ink);
""",
     r"""    position:fixed;inset:0;z-index:100;
    background-color:var(--ink);background-image:var(--ground-art);background-size:var(--ground-size);
""",
     "lock screen ground"),

    (r"""    position:fixed;inset:0;z-index:110;background:var(--ink);
""",
     r"""    position:fixed;inset:0;z-index:110;
    background-color:var(--ink);background-image:var(--ground-art);background-size:var(--ground-size);
""",
     "vault screen ground"),

    # ---- lettering, as drawn: labels at 600
    (r"""    font-family:var(--mono);font-size:11px;letter-spacing:.18em;
    text-transform:uppercase;color:var(--brass);display:block;margin-bottom:1px;
""",
     r"""    font-family:var(--mono);font-weight:600;font-size:11px;letter-spacing:.18em;
    text-transform:uppercase;color:var(--brass);display:block;margin-bottom:1px;
""",
     "eyebrow weight"),

    (r"""    font-family:var(--mono);font-size:11px;letter-spacing:.16em;
    text-transform:uppercase;color:var(--paper-dim);white-space:nowrap;
""",
     r"""    font-family:var(--mono);font-weight:600;font-size:11px;letter-spacing:.16em;
    text-transform:uppercase;color:var(--paper-dim);white-space:nowrap;
""",
     "section label weight"),

    # ---- corners, by token
    (r"""    width:var(--tap);height:var(--tap);border-radius:12px;
""",
     r"""    width:var(--tap);height:var(--tap);border-radius:var(--r-btn);
""",
     "icon button corners"),

    (r"""    text-transform:uppercase;padding:4px 9px;border-radius:999px;
""",
     r"""    text-transform:uppercase;padding:4px 9px;border-radius:var(--r-pill);
""",
     "chip corners"),

    (r"""    padding:6px 12px;border-radius:999px;border:1px solid var(--line-soft);
""",
     r"""    padding:6px 12px;border-radius:var(--r-pill);border:1px solid var(--line-soft);
""",
     "category chip corners"),

    (r"""    flex:none;width:30px;height:30px;border-radius:8px;margin-top:1px;
""",
     r"""    flex:none;width:30px;height:30px;border-radius:var(--r-tile);margin-top:1px;
""",
     "to-do punch corners"),

    (r"""    aspect-ratio:1;border-radius:8px;background:var(--ink-2);
""",
     r"""    aspect-ratio:1;border-radius:var(--r-tile);background:var(--ink-2);
""",
     "photo corners"),

    (r"""    aspect-ratio:1;border:1.5px dashed var(--line-strong);border-radius:8px;
""",
     r"""    aspect-ratio:1;border:1.5px dashed var(--line-strong);border-radius:var(--r-tile);
""",
     "add-photo corners"),

    (r"""    min-height:var(--tap);padding:0 18px;border-radius:12px;font-weight:600;
""",
     r"""    min-height:var(--tap);padding:0 18px;border-radius:var(--r-btn);font-weight:600;
""",
     "button corners"),

    (r"""    background:var(--ink-2);border:1px solid var(--line-soft);border-radius:12px;
""",
     r"""    background:var(--ink-2);border:1px solid var(--line-soft);border-radius:var(--r-btn);
""",
     "recovery code corners"),

    (r"""    padding:11px 18px;border-radius:12px;box-shadow:var(--shadow-card);
""",
     r"""    padding:11px 18px;border-radius:var(--r-btn);box-shadow:var(--shadow-card);
""",
     "toast corners"),

    (r"""    border-radius:999px;padding:4px 9px;white-space:nowrap;
""",
     r"""    border-radius:var(--r-pill);padding:4px 9px;white-space:nowrap;
""",
     "Protected chip corners"),

    (r"""  .unit-toggle{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;margin-left:auto}
""",
     r"""  .unit-toggle{display:inline-flex;border:1px solid var(--line);border-radius:var(--r-tile);overflow:hidden;margin-left:auto}
""",
     "toggle corners"),

    (r"""  .unit-toggle button.on{background:var(--brass-fill);color:var(--on-brass)}
""",
     r"""  .unit-toggle button.on{background:var(--brass-fill);color:var(--on-brass)}
  /* NB_LOOK — four theme names don't fit beside the text (0 px left for it on
     a 320 px phone), so the picker has a row of its own, thumb-high. */
  .theme-pick{display:flex;margin:12px 0 0}
  .theme-pick button{flex:1 1 auto;min-height:44px;padding:5px 4px}
  .theme-pick button+button{border-left:1px solid var(--line-soft)}
""",
     "the theme row"),

    (r"""    padding:0 14px;border-radius:999px;background:var(--ink-3);border:1px solid var(--line-soft);
""",
     r"""    padding:0 14px;border-radius:var(--r-pill);background:var(--ink-3);border:1px solid var(--line-soft);
""",
     "project chip corners"),

    (r"""line-height:1.35;padding:1px 7px;border-radius:999px;
""",
     r"""line-height:1.35;padding:1px 7px;border-radius:var(--r-pill);
""",
     "project count corners"),

    (r"""  .nb-hero-body{color:var(--paper-dim);font-size:14px;line-height:1.6;margin:12px 0 16px}
</style>
""",
     r"""  .nb-hero-body{color:var(--paper-dim);font-size:14px;line-height:1.6;margin:12px 0 16px}
  /* NB_LOOK — the walkthrough engine rounds its own buttons and boxes, and its
     stylesheet is the shared copy, so Blueprint squares them from here. */
  :root[data-theme="blueprint"] :is(.egs-tour-btn,.egs-check-hide,.egs-check-box){border-radius:5px}
</style>
""" + FONT_BLOCK + "\n",
     "walkthrough corners, and the two faces"),

    # ---- the switch
    (r"""   EGS-STD:themes — day, night, and follow-the-phone
""",
     r"""   EGS-STD:themes — day, night, Blueprint, and follow-the-phone
""",
     "comment: the switch"),

    (THEME_JS_OLD, THEME_JS_NEW, "the switch knows three themes"),

    (r"""  const bar=window.NB_THEME_BAR||{dark:'#15181D',light:'#F6F3EC'};
""",
     r"""  const bar=window.NB_THEME_BAR||{dark:'#15181D',light:'#F6F3EC',blueprint:'#12406F'};
""",
     "status bar fallback"),

    (r"""  if(meta) meta.setAttribute('content', nbThemeIsDark()?bar.dark:bar.light);
""",
     r"""  if(meta) meta.setAttribute('content', bar[nbThemeShown()]);
""",
     "status bar follows the theme on screen"),

    (r"""  if(mode!=='light'&&mode!=='dark') mode='system';
""",
     r"""  if(!NB_THEMES.includes(mode)) mode='system';
""",
     "only a real theme is saved"),

    # ---- copy
    (r"""Night is the notebook you know. Auto follows whatever your phone is set to, and changes with it. This one is kept per device""",
     r"""Night is the notebook you know. Blueprint is white lines on blue, like a drawing set. Auto switches between Day and Night with your phone, and never picks Blueprint. This one is kept per device""",
     "Theme help"),

    (r"""    <div class="card row" data-help="theme"><div class="grow"><div>Theme</div><div class="muted" style="font-size:13px">${
      nbThemeMode()==='system'
        ? 'Following your phone \u2014 '+(nbThemeIsDark()?'night':'day')+' right now.'
        : (nbThemeMode()==='light' ? 'Always daylight, even when your phone is set to night.'
                                   : 'Always night, even when your phone is set to day.')}</div></div>
      <div class="unit-toggle">${['light','dark','system'].map(m=>
        `<button class="${nbThemeMode()===m?'on':''}" data-theme-set="${m}">${NB_THEME_LABEL[m]}</button>`).join('')}</div></div>
""",
     r"""    <div class="card" data-help="theme"><div>Theme</div><div class="muted" style="font-size:13px">${esc(nbThemeSub())}</div>${nbThemePickHtml()}</div>
""",
     "Settings: the theme row"),
]

AUDIT_EDITS = [
    (r"""  --line-strong on grounds     3:1 — an outline that IS the control (the
""",
     r"""  text roles on --grid         4.5:1, in any theme that rules a grid on its
                               ground. Section labels, the date and the
                               version stamp sit on the bare ground, so its
                               lines run behind them. NB_LOOK

  --line-strong on grounds     3:1 — an outline that IS the control (the
""",
     "docstring: the grid"),

    (r"""  day       :root[data-theme="light"]
  pinned    #viewer,#annotate,#camera,#vault-busy — the four layers that are
""",
     r"""  day       :root[data-theme="light"]
  blueprint :root[data-theme="blueprint"]
  pinned    #viewer,#annotate,#camera,#vault-busy — the four layers that are
""",
     "docstring: the contexts"),

    (r"""so the audit cannot pass a file where the two have silently diverged.
""",
     r"""so the audit cannot pass a file where the two have silently diverged.

Three more things that go wrong without a single bad pairing, so they are
refused outright (NB_LOOK):
  * a theme picked by name that is missing from the media query's guard: day
    lands on top of it on a phone set to light, and nowhere else
  * a token the day block sets and the Blueprint block forgets: it would
    quietly stay night's
  * a colour Blueprint sets and the pinned layers don't pin: the camera and
    the photo viewer would pick up blue
""",
     "docstring: the refusals"),

    (r"""def tokens_in(block):
    return dict(TOKEN_RE.findall(block))
""",
     r"""def tokens_in(block):
    return dict(TOKEN_RE.findall(block))


def names_in(block):
    # every property the block sets, colours and the rest
    return set(re.findall(r"(--[a-z0-9-]+)\s*:", block))
""",
     "names_in()"),

    (r"""    day_media = _block_after(css, ':root:not([data-theme="dark"])')
""",
     r"""    day_media = _block_after(css, ':root:not([data-theme="dark"])')
    blueprint_block = _block_after(css, ':root[data-theme="blueprint"]')
""",
     "read the Blueprint block"),

    (r"""    day = dict(night)
    day.update(tokens_in(day_explicit))
""",
     r"""    # NB_LOOK — the three refusals the docstring describes.
    guard = css[css.index(':root:not([data-theme="dark"])'):]
    guard = guard[:guard.index("{")]
    for name in sorted(set(re.findall(r':root\[data-theme="([a-z]+)"\]\s*\{', css)) - {"light"}):
        if f':not([data-theme="{name}"])' not in guard:
            raise SystemExit(f"audit: the daylight media block isn't guarded against "
                             f"{name}: day would land on top of it on a phone set to light")
    forgot = names_in(day_explicit) - names_in(blueprint_block)
    if forgot:
        raise SystemExit("audit: the Blueprint block forgets " + ", ".join(sorted(forgot))
                         + ", which would quietly stay night's")
    loose = (set(tokens_in(blueprint_block)) - names_in(pinned_block)
             - {t for t in tokens_in(blueprint_block) if t.startswith("--grid")})
    if loose:
        raise SystemExit("audit: the layers that stay dark don't pin " + ", ".join(sorted(loose))
                         + ", so Blueprint would show through in the camera and the viewer")

    day = dict(night)
    day.update(tokens_in(day_explicit))
    blueprint = dict(night)
    blueprint.update(tokens_in(blueprint_block))
""",
     "the refusals and the Blueprint context"),

    (r"""    return {"night": night, "day": day, "pinned": pinned}
""",
     r"""    return {"night": night, "day": day, "blueprint": blueprint, "pinned": pinned}
""",
     "four contexts"),

    (r"""        # the plate rule
""",
     r"""        # NB_LOOK — a ruled ground: the same bar where a line runs behind text
        if "--grid" in t:
            for role in TEXT_ROLES:
                r = contrast(t[role], t["--grid"])
                ok = r >= AA_TEXT
                if not ok:
                    failures.append(f"{name}: {role} ({t[role]}) on --grid "
                                    f"({t['--grid']}) = {r:.2f}:1, needs {AA_TEXT}")
                if verbose or not ok:
                    lines.append(f"    {'ok  ' if ok else 'FAIL'}  "
                                 f"{role:<14} on --grid   {r:5.2f}:1")

        # the plate rule
""",
     "the grid gate"),

    (r"""                               + len(GROUNDS) + 1)     # hint floor, hint ceiling
""",
     r"""                               + len(GROUNDS) + 1)     # hint floor, hint ceiling
    checked += sum(len(TEXT_ROLES) for t in contexts.values() if "--grid" in t)
""",
     "count the grid gate"),
]

TODAY = time.strftime("%Y-%m-%d")     # for CLAUDE.md's heading, as its other sections have it
NOTES_ANCHOR = r"""- **Gotcha.** Android folders have no all-or-nothing writes or renames. That is why data files get new names and are never overwritten, and a photo file is never rewritten under a name a kept list uses."""
NOTES_EDITS = [
    (NOTES_ANCHOR,
     NOTES_ANCHOR + r"""

## Themes and lettering — the new look, stage 1 of 7 (th_nb_look1_themes, shipped """ + TODAY + r""")

Built by `fix_nb_look1_themes.py`; gate `node test_look1_themes.mjs .` and `python3 audit_contrast.py` (123 gated pairings). `NB_LOOK` marks the blocks the new look adds.

- **Three themes picked by name, plus Auto.** `NB_THEMES` is `light`, `dark`, `blueprint`; Auto is Day or Night and never Blueprint. The `<head>` script holds the same three so the first frame is right. Saved per phone in `notebuilt.theme`; an older build reads `blueprint` as Auto.
- **Adding a named theme means the guard too.** The daylight media block is `:root:not([data-theme="dark"]):not([data-theme="blueprint"])`. With two names in it that selector outranks a plain theme block, so a theme left out gets day's colours on a phone set to light and looks right everywhere else. The audit refuses the file.
- **A theme block names every token the day block names.** The audit refuses one that forgets a token, and refuses a pinned layer (`#viewer,#annotate,#camera,#vault-busy`) that doesn't pin a colour Blueprint sets.
- **What is drawn on the ground** is `--ground-art` / `--ground-size`, read by `body`, `#lock` and `#vault`. Night and Day: none. Blueprint: the grid, in solid `--grid` colours so the audit can hold text to 4.5:1 on a line.
- **Corners** are `--radius`, `--radius-sm`, `--r-btn`, `--r-tile`, `--r-pill`. Don't hard-code a radius on anything Blueprint should square.
- **No `color-scheme` on a theme.** Asked for dark, the phone draws its own tick boxes grey, 2.5:1 on Blueprint's ground. Left alone they are white. The gate reads them off the painted screen.
- **Fonts** are two subset files in `<style id="nb-fonts">`, after the main stylesheet: Zilla Slab 700 and JetBrains Mono 500 to 600. No request ever leaves the page for them. Body text is the phone's own. Licence in `LICENSE-fonts.txt`; the recipe is in the fix-script.""",
     "CLAUDE.md: themes and lettering"),
]

LICENCE_TEXT = r"""Notebuilt's headings and labels are drawn in two typefaces built into
index.html. Both are cut down to Latin letters and signs.

Zilla Slab Bold
Copyright 2017, The Mozilla Foundation

JetBrains Mono, weights 500 to 600
Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
"""

REQUIRED_ONCE = (
    "<script>window.NB_THEME_BAR={dark:'#15181D',light:'#F6F3EC',blueprint:'#12406F'};",
    "    :root:not([data-theme=\"dark\"]):not([data-theme=\"blueprint\"]){",
    "  :root[data-theme=\"blueprint\"]{",
    "const NB_THEMES=['light','dark','blueprint'];",
    "function nbThemeShown(){",
    "function nbThemePickHtml(){",
    "${nbThemePickHtml()}",
    "<style id=\"nb-fonts\">",
    "@font-face{font-family:\"Zilla Slab\"",
    "@font-face{font-family:\"JetBrains Mono\"",
    "Blueprint is white lines on blue, like a drawing set.",
)
GONE = (
    "nbThemeIsDark",
    "window.NB_THEME_BAR.dark",
    "    :root:not([data-theme=\"dark\"]){",
    "${['light','dark','system'].map(m=>",
    "fonts.googleapis.com", "fonts.gstatic.com",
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


def main():
    for p in (INDEX, AUDIT, NOTES):
        if not p.exists():
            fail(f"{p} not found. Run this from the Notebuilt repo folder.")
    text = INDEX.read_text(encoding="utf-8")
    audit = AUDIT.read_text(encoding="utf-8")
    notes = NOTES.read_text(encoding="utf-8")
    if "const NB_THEME_KEY='notebuilt.theme';" not in text or "VAULT_CAMERA" not in text:
        fail("this index.html isn't Notebuilt's — wrong folder?")
    if "NB_LOOK" in text or "nb-fonts" in text:
        fail("stage 1 of the new look is already in place — nothing to do.")
    if "FOLDER_BACKUP" not in text:
        fail("this index.html is older than 2026.12.22-1329 — pull the live build first.")
    if LICENCE.exists() and LICENCE.read_text(encoding="utf-8") != LICENCE_TEXT:
        fail(f"{LICENCE} already exists and says something else — look at it first.")
    for face, b64, want in (("Zilla Slab", ZILLA, ZILLA_SHA), ("JetBrains Mono", MONO, MONO_SHA)):
        if hashlib.sha256(base64.b64decode(b64, validate=True)).hexdigest() != want:
            fail(f"the {face} data in this script isn't the file that was tested — download the script again.")

    try:
        new = apply_edits(text, INDEX_EDITS)
        new_audit = apply_edits(audit, AUDIT_EDITS)
        new_notes = apply_edits(notes, NOTES_EDITS)
    except EditError as e:
        fail(str(e))

    # ---- guards ----------------------------------------------------------
    for s in REQUIRED_ONCE:
        if new.count(s) != 1:
            fail(f"expected exactly one {s[:80]!r}, found {new.count(s)}")
    for s in GONE:
        if s in new:
            fail(f"still there, and must not be: {s!r}")
    # The one writer of the saved theme: its definition and its one call site.
    if new.count("nbSetTheme(") != 2:
        fail("nbSetTheme() must appear exactly twice: startup never writes the theme.")
    # The privacy scan reads https:// as "the app talks to it".
    if new.count("https://") != text.count("https://") or new.count("http://") != text.count("http://"):
        fail("a web address was added — nothing in this stage talks to anyone.")
    if new.count('onclick="') != text.count('onclick="'):
        fail("an inline handler was added.")
    undo_proof("index.html", text, new, INDEX_EDITS)
    undo_proof("audit_contrast.py", audit, new_audit, AUDIT_EDITS)
    undo_proof("CLAUDE.md", notes, new_notes, NOTES_EDITS)
    # GitHub Pages runs .md files through Jekyll, where these start a template.
    for s in ("{%", "{{", "/Volumes/", "/Users/"):
        if new_notes.count(s) != notes.count(s):
            fail(f"CLAUDE.md would gain {s!r}, which a public page must not.")
    try:
        compile(new_audit, str(AUDIT), "exec")
    except SyntaxError as e:
        fail(f"audit_contrast.py would not run: {e}")
    grew = len(new.encode("utf-8")) - len(text.encode("utf-8"))
    if not 47004 < grew < 47804:
        fail(f"index.html would grow by {grew} bytes — expected about 47 KB.")

    # ---- backup, then write ---------------------------------------------
    had_licence = LICENCE.exists()
    baks = [(p, backup(p)) for p in (INDEX, AUDIT, NOTES)]
    print("\U0001f5c4  Backups saved to " + ", ".join(str(b) for _, b in baks))
    INDEX.write_text(new, encoding="utf-8")
    AUDIT.write_text(new_audit, encoding="utf-8")
    NOTES.write_text(new_notes, encoding="utf-8")
    LICENCE.write_text(LICENCE_TEXT, encoding="utf-8")
    print(f"✏️  Applied {len(INDEX_EDITS)} edits to {INDEX} (+{grew:,} bytes), {len(AUDIT_EDITS)} to {AUDIT}, "
          f"{len(NOTES_EDITS)} to {NOTES}; wrote {LICENCE}")

    # ---- syntax check, or restore ---------------------------------------
    ok, report = check_html(new)
    print(report)
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            for p, b in baks:
                shutil.copy2(b, p)
            if not had_licence:
                LICENCE.unlink()
            fail("restored every file from backup — nothing was changed.")

    print("\n✅ Stage 1 is in: Day, Night and Blueprint, with the new lettering built into the page.")
    print("   Next: python3 audit_contrast.py, then node test_look1_themes.mjs .   (real Chrome) — every check must pass before deploying.")


if __name__ == "__main__":
    main()
