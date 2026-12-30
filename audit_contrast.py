#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — the contrast audit, as a program instead of a paragraph.

Run from the same folder as index.html:
    python3 audit_contrast.py            # audit, exit 1 on any failure
    python3 audit_contrast.py --verbose  # print every pairing, passes included

WHY THIS EXISTS
---------------
Session 1 measured the palette by hand and wrote the numbers into a comment.
A comment cannot be re-run. The moment the ground colour changes — which is
exactly what happened when the day ground moved to PaidUp's #F6F3EC — every
one of those hand-measured numbers is stale, and nothing in the repo says so.

So the measurement lives here, reads the tokens out of index.html, and fails
loudly. The palette is now checkable by anyone who can run one command.

WHAT IT CHECKS
--------------
Not a hand-picked list of pairings — the full matrix. Every text-role token
against every ground-role token, in every theme context, because a rule that
puts --paper-faint on --ink-3 can be added at any time and the audit must
already have covered it. That is a superset of what the app actually draws,
which is the point: it cannot go stale by someone adding a rule.

  text roles    --paper --paper-dim --paper-faint --brass --doing --done --danger
  grounds       --ink --ink-2 --ink-3
  bar           4.5:1 (WCAG AA, normal text)

Two pairings are checked on their own terms:

  --on-brass on --brass-fill   4.5:1 — the plate rule. The gold plate is the
                               same colour in both themes, so this is one
                               measurement, but it is the one that breaks if
                               anyone ever writes --paper onto a brass fill.

  text roles on --grid         4.5:1, in any theme that rules a grid on its
                               ground. Section labels, the date and the
                               version stamp sit on the bare ground, so its
                               lines run behind them. NB_LOOK

  text roles on a speck        4.5:1, and --line-strong 3:1, on the darkest or
                               lightest speck of the paper grain, for the same
                               reason. The specks' colours are read out of the
                               tiles in <style id="nb-grain">. NB_LOOK2

  the tab bar                  4.5:1 — --nav-ink and --brass on --nav-bg, which
                               is a ground of its own. NB_LOOK2

  --on-brass on --add-art      4.5:1 — the plus, on every shade of the add
                               button's metal. NB_LOOK2

  --line-strong on grounds     3:1 — an outline that IS the control (the
                               empty to-do punch, an unfilled PIN dot, the
                               dashed add-photo tile) is information, and
                               non-text UI components take the 3:1 bar.
                               --line stays decorative and is reported, not
                               gated.

  --placeholder                a BAND, not a floor: >=3:1 on every ground, so
                               the hint is findable in sun, AND <4.5:1 on the
                               input ground (--ink-2), so it is always dimmer
                               than any text. The ceiling is the point — a
                               placeholder at text contrast reads as a typed
                               value (th_nb_calc_placeholder: an empty FT box
                               read as 0). Raising it to "fix" legibility
                               reopens that thread, so the audit refuses.

CONTEXTS
--------
  night     :root
  day       :root[data-theme="light"]
  blueprint :root[data-theme="blueprint"]
  pinned    #viewer,#annotate,#camera,#vault-busy — the four layers that are
            dark BY NATURE. Audited as their own context because their whole
            job is to hold night values while the page around them is light;
            if one drifts, daylight paints dark text on near-black there and
            nowhere else, which is precisely the bug no page-level audit sees.

The day block is defined twice in the stylesheet on purpose (a guarded media
query, then an equal-specificity [data-theme] block). This reads the
[data-theme="light"] one and asserts the media block is character-identical,
so the audit cannot pass a file where the two have silently diverged.

Three more things that go wrong without a single bad pairing, so they are
refused outright (NB_LOOK):
  * a theme picked by name that is missing from the media query's guard: day
    lands on top of it on a phone set to light, and nowhere else
  * a token the day block sets and the Blueprint block forgets: it would
    quietly stay night's
  * a colour Blueprint sets and the pinned layers don't pin: the camera and
    the photo viewer would pick up blue

And two for the grain (NB_LOOK2):
  * a daylight block that sets --ground-art itself: the specks are read
    through --grain, so a tile put straight on the page would go unchecked
  * a tile whose colours can't be read (not an indexed PNG)
"""
import base64
import re
import struct
import sys
from pathlib import Path

TARGET = Path(__file__).with_name("index.html")

TEXT_ROLES = ["--paper", "--paper-dim", "--paper-faint",
              "--brass", "--doing", "--done", "--danger"]
GROUNDS = ["--ink", "--ink-2", "--ink-3"]

AA_TEXT = 4.5      # WCAG AA, normal text
AA_UI = 3.0        # WCAG AA, non-text UI component
HINT_GROUND = "--ink-2"   # what .input draws on — the placeholder's ceiling is measured here


# ---------- colour maths ----------

def _srgb_to_linear(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(hexstr):
    h = hexstr.lstrip("#")
    if len(h) == 3:
        h = "".join(ch * 2 for ch in h)
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return (0.2126 * _srgb_to_linear(r)
            + 0.7152 * _srgb_to_linear(g)
            + 0.0722 * _srgb_to_linear(b))


def contrast(fg, bg):
    a, b = luminance(fg), luminance(bg)
    hi, lo = max(a, b), min(a, b)
    return (hi + 0.05) / (lo + 0.05)


# ---------- reading the tokens out of the stylesheet ----------

TOKEN_RE = re.compile(r"(--[a-z0-9-]+)\s*:\s*(#[0-9A-Fa-f]{3,8})")


def specks(html, name):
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
    """The text of the first {...} block whose selector text ends at `anchor`."""
    i = css.find(anchor)
    if i < 0:
        raise SystemExit(f"audit: could not find `{anchor}` in the stylesheet")
    start = css.index("{", i) + 1
    depth, j = 1, start
    while depth and j < len(css):
        if css[j] == "{":
            depth += 1
        elif css[j] == "}":
            depth -= 1
        j += 1
    return css[start:j - 1]


def tokens_in(block):
    return dict(TOKEN_RE.findall(block))


def names_in(block):
    # every property the block sets, colours and the rest
    return set(re.findall(r"(--[a-z0-9-]+)\s*:", block))


def read_contexts(html):
    css = html[html.index("<style>"):html.index("</style>")]

    night = tokens_in(_block_after(css, ":root{"))
    day_explicit = _block_after(css, ':root[data-theme="light"]')
    day_media = _block_after(css, ':root:not([data-theme="dark"])')
    blueprint_block = _block_after(css, ':root[data-theme="blueprint"]')
    pinned_block = _block_after(css, "#viewer,#annotate,#camera,#vault-busy")

    # The two day blocks must agree, or one mode silently drifts from the
    # other and only a live OS switch would ever show it.
    if tokens_in(day_explicit) != tokens_in(day_media):
        a, b = tokens_in(day_explicit), tokens_in(day_media)
        diff = {k: (a.get(k), b.get(k)) for k in set(a) | set(b)
                if a.get(k) != b.get(k)}
        raise SystemExit("audit: the two daylight blocks have diverged: "
                         + repr(diff))

    # NB_LOOK — the three refusals the docstring describes.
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

    # NB_LOOK2 — specks are only measured on a tile that comes through --grain.
    for block in (day_explicit, day_media):
        if "--ground-art" in names_in(block):
            raise SystemExit("audit: a daylight block sets --ground-art itself, so its specks would "
                             "go unchecked. Pick a tile with --grain instead")

    day = dict(night)
    day.update(tokens_in(day_explicit))
    blueprint = dict(night)
    blueprint.update(tokens_in(blueprint_block))
    pinned = dict(night)
    pinned.update(tokens_in(pinned_block))

    # NB_LOOK2 — what each theme draws on its ground, its bar and its button.
    # Not the pinned layers: they are full-screen and draw none of the three.
    root = _block_after(css, ":root{")
    for t, block in ((night, root), (day, day_explicit), (blueprint, blueprint_block)):
        tile = alias(block, "--grain")
        t["specks"] = specks(html, tile.lstrip("-")) if tile else []
        t["nav-ink"] = t[alias(block, "--nav-ink")]
        t["metal"] = re.findall(r"#[0-9A-Fa-f]{6}", re.search(r"--add-art:([^;]*);", block).group(1))

    return {"night": night, "day": day, "blueprint": blueprint, "pinned": pinned}


# ---------- the audit ----------

def audit(contexts, verbose=False):
    failures, lines = [], []

    for name, t in contexts.items():
        lines.append(f"\n  {name.upper()}  (ground {t['--ink']})")
        for ground in GROUNDS:
            for role in TEXT_ROLES:
                if role not in t or ground not in t:
                    failures.append(f"{name}: {role} or {ground} is undefined")
                    continue
                r = contrast(t[role], t[ground])
                ok = r >= AA_TEXT
                if not ok:
                    failures.append(
                        f"{name}: {role} ({t[role]}) on {ground} ({t[ground]}) "
                        f"= {r:.2f}:1, needs {AA_TEXT}")
                if verbose or not ok:
                    lines.append(f"    {'ok  ' if ok else 'FAIL'}  "
                                 f"{role:<14} on {ground:<8} {r:5.2f}:1")

        # NB_LOOK — a ruled ground: the same bar where a line runs behind text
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

        # NB_LOOK2 — the paper grain, the tab bar and the add button's metal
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
        r = contrast(t["--on-brass"], t["--brass-fill"])
        ok = r >= AA_TEXT
        if not ok:
            failures.append(f"{name}: --on-brass on --brass-fill = {r:.2f}:1")
        if verbose or not ok:
            lines.append(f"    {'ok  ' if ok else 'FAIL'}  "
                         f"{'--on-brass':<14} on --brass-fill {r:5.2f}:1")

        # an outline that IS the control
        for ground in GROUNDS:
            r = contrast(t["--line-strong"], t[ground])
            ok = r >= AA_UI
            if not ok:
                failures.append(
                    f"{name}: --line-strong ({t['--line-strong']}) on {ground} "
                    f"({t[ground]}) = {r:.2f}:1, needs {AA_UI}")
            if verbose or not ok:
                lines.append(f"    {'ok  ' if ok else 'FAIL'}  "
                             f"{'--line-strong':<14} on {ground:<8} {r:5.2f}:1"
                             f"   (UI bar {AA_UI})")

        # a hint in an empty box: the 3:1 floor on every ground, and a
        # ceiling under text contrast on the input ground
        if "--placeholder" not in t:
            failures.append(f"{name}: --placeholder is undefined")
        else:
            for ground in GROUNDS:
                r = contrast(t["--placeholder"], t[ground])
                ok = r >= AA_UI
                if not ok:
                    failures.append(
                        f"{name}: --placeholder ({t['--placeholder']}) on {ground} "
                        f"({t[ground]}) = {r:.2f}:1, needs {AA_UI}")
                if verbose or not ok:
                    lines.append(f"    {'ok  ' if ok else 'FAIL'}  "
                                 f"{'--placeholder':<14} on {ground:<8} {r:5.2f}:1"
                                 f"   (hint floor {AA_UI})")
            r = contrast(t["--placeholder"], t[HINT_GROUND])
            ok = r < AA_TEXT
            if not ok:
                failures.append(
                    f"{name}: --placeholder ({t['--placeholder']}) on {HINT_GROUND} "
                    f"= {r:.2f}:1 — at text contrast a hint reads as a typed value; "
                    f"must stay under {AA_TEXT}")
            if verbose or not ok:
                lines.append(f"    {'ok  ' if ok else 'FAIL'}  "
                             f"{'--placeholder':<14} on {HINT_GROUND:<8} {r:5.2f}:1"
                             f"   (hint ceiling <{AA_TEXT})")

        # decorative — reported so a drift is visible, never gated
        if verbose:
            for ground in GROUNDS:
                r = contrast(t["--line"], t[ground])
                lines.append(f"    --    {'--line':<14} on {ground:<8} "
                             f"{r:5.2f}:1   (decorative, not gated)")

    return failures, lines


def main(argv):
    verbose = "--verbose" in argv or "-v" in argv
    html = TARGET.read_text(encoding="utf-8")
    contexts = read_contexts(html)
    failures, lines = audit(contexts, verbose=verbose)

    checked = len(contexts) * (len(TEXT_ROLES) * len(GROUNDS)
                               + 1 + len(GROUNDS)      # plate, outline
                               + len(GROUNDS) + 1)     # hint floor, hint ceiling
    checked += sum(len(TEXT_ROLES) for t in contexts.values() if "--grid" in t)
    checked += sum(t["extra"] for t in contexts.values())     # specks, bar, metal
    print(f"Notebuilt contrast audit — {checked} gated pairings across "
          f"{len(contexts)} contexts")
    print("".join(l + "\n" for l in lines), end="")

    if failures:
        print(f"\n❌ {len(failures)} FAILED")
        for f in failures:
            print("   ! " + f)
        return 1
    print(f"\n✅ all {checked} gated pairings pass "
          f"(text {AA_TEXT}:1, UI {AA_UI}:1, hint {AA_UI}–<{AA_TEXT}:1)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
