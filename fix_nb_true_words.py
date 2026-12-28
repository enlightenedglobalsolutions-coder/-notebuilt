#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Notebuilt — true wording, working payment options and the real price (th_nb_true_words)
Run from the same folder as index.html:
    python3 fix_nb_true_words.py

Why. Writing CONTROLS.md (th_nb_controls, 1d8d9ed) put every control's label
beside what it really does, and a set of them didn't match:

  - Support & Backup offered Credit Card, PayPal and Wise, whose links are
    still the placeholders STRIPE_PAYMENT_LINK etc., and a Bitcoin tab that
    showed the literal text YOUR_BTC_ADDRESS. The Pricing card ended with
    "[Edit this line with your actual price once it's set.]".
  - "Add to today" / "Added to Today" — there is no today list.
  - "Remove photo" on a button that deletes the photo from the phone.
  - "Lock this project now" on a button that locks every protected project.
  - "You can switch per screen too." — the calculator's switch changes the
    one setting; it isn't per screen.
  - "Five first steps" — the checklist has six.
  - The camera intro said photos are taken in the app "for a protected
    project" (it's every project since CAM_MULTISHOT) and that they are
    "encrypted and saved within milliseconds" (ordinary photos aren't
    encrypted).
  - The cover picture and the category emoji do something when tapped but
    said nothing to a screen reader.

What changes. Only words, labels and which payment options show. The
Bitcoin address is Edwin's, confirmed Dec 28, the same one Stagger shows.
A payment tab shows only when its value is filled in (paySet(), after
Stagger's), filtered in renderSupport() so the shared EGS code —
paymentDetailHtml() and egsSupportCoreHtml() — stays word for word. The
price sentence is built from UNLOCK and drops out when EXTERNAL_PURCHASE is
false. CONTROLS.md is updated in the same run. Gate: test_true_words.mjs.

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
CONTROLS = Path("CONTROLS.md")
ALLOW_UNVERIFIED = "--allow-unverified" in sys.argv

BTC = "bc1qdznclm0fmtvneegrfm8vefqgqmawnrw7wtn5es"


def fail(msg):
    print(f"❌ {msg}")
    sys.exit(1)


def bech32_ok(addr):
    """BIP-173 checksum for a segwit v0 address (bc1q…)."""
    CH = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
    a = addr.lower()
    if a != addr or not a.startswith("bc1"):
        return False
    hrp, data = a[:2], a[3:]
    if any(c not in CH for c in data) or len(data) < 6:
        return False
    vals = [CH.index(c) for c in data]
    G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]
    chk = 1
    for v in [ord(x) >> 5 for x in hrp] + [0] + [ord(x) & 31 for x in hrp] + vals:
        b = chk >> 25
        chk = ((chk & 0x1ffffff) << 5) ^ v
        for i in range(5):
            chk ^= G[i] if (b >> i) & 1 else 0
    return chk == 1


def index_edits():
    E = []
    add = lambda o, n, l: E.append((o, n, l))

    # ---- payment config -------------------------------------------------
    add("""/* CHUNK16_SUPPORT_PAGE
   Fill in your real BTC / Stripe / PayPal / Wise values below.
   Interac is already your real EGS details. */
const PAYMENT_CONFIG = {
  interacEmail: 'egspay.pay@gmail.com',
  interacMemo: 'Notebuilt Donation',
  btc: 'YOUR_BTC_ADDRESS',""",
        """/* CHUNK16_SUPPORT_PAGE
   Fill in your real Stripe / PayPal / Wise values below. A way to pay shows
   on Support & Backup only once its value here is real (NB_TRUE_WORDS,
   paySet() beside renderSupport()). Interac and Bitcoin are Edwin's real
   details; the Bitcoin address is the one Stagger shows, confirmed Dec 28. */
const PAYMENT_CONFIG = {
  interacEmail: 'egspay.pay@gmail.com',
  interacMemo: 'Notebuilt Donation',
  btc: '""" + BTC + """',""",
        "PAYMENT_CONFIG.btc")

    # ---- the pricing card: no bracketed note; the price from UNLOCK ------
    add(""" Pay once and it's yours, priced like a real tool because it's built to save you real time on the job. [Edit this line with your actual price once it's set.]"
};""",
        """ Pay once and it's yours, priced like a real tool because it's built to save you real time on the job."
};""",
        "the bracketed price note")

    add("""function renderSupport(){
  const tabs=PAYMENT_TABS.map(""",
        """/* NB_TRUE_WORDS — a way to pay shows only once it is really filled in, so
   nobody is offered a tab that leads to a placeholder. Filtered here, in the
   app's own block, so paymentDetailHtml() and egsSupportCoreHtml() stay word
   for word with the rest of EGS. paySet() follows Stagger's. */
const PAY_PLACEHOLDERS = ['YOUR_BTC_ADDRESS','STRIPE_PAYMENT_LINK','PAYPAL_DONATE_LINK','WISE_PAYMENT_LINK'];
const PAY_TAB_FIELD = { interac:'interacEmail', btc:'btc', card:'stripe', paypal:'paypal', wise:'wise' };
function paySet(v){ return typeof v==='string' && v.trim()!=='' && PAY_PLACEHOLDERS.indexOf(v)<0; }
function payTabsLive(){ return PAYMENT_TABS.filter(t=>paySet(PAYMENT_CONFIG[PAY_TAB_FIELD[t.id]])); }
/* The price, read from UNLOCK so the card can't drift from the unlock sheet.
   A build that may not point at an outside checkout leaves it out. */
function nbPriceLine(){
  if(!UNLOCK.EXTERNAL_PURCHASE) return '';
  return ' Free with up to '+UNLOCK.FREE_PROJECTS+' projects. '+esc(UNLOCK.PRICE)+' once unlocks as many as you need.';
}
function renderSupport(){
  const live=payTabsLive();
  if(!live.some(t=>t.id===supportTab)) supportTab=live.length?live[0].id:'';
  const tabs=live.map(""",
        "renderSupport tab filter")

    add("""<div class="card muted" style="font-size:13.5px;line-height:1.6">${APP_MONETIZATION.blurb}</div>""",
        """<div class="card muted" style="font-size:13.5px;line-height:1.6">${APP_MONETIZATION.blurb}${nbPriceLine()}</div>""",
        "pricing card price line")

    # ---- words ------------------------------------------------------------
    add("""<button class="btn primary block" id="t-save">Add to today</button>""",
        """<button class="btn primary block" id="t-save">Add to-do</button>""",
        "New to-do button")
    add("""persist.tasks(); closeSheet(); render(); toast('Added to Today'); };""",
        """persist.tasks(); closeSheet(); render(); toast('To-do added'); };""",
        "New to-do toast")
    add("""data-del-photo="${pid}" aria-label="Remove photo">""",
        """data-del-photo="${pid}" aria-label="Delete photo">""",
        "photo tile ×")
    add("""data-vault-lock-now aria-label="Lock this project now">""",
        """data-vault-lock-now aria-label="Lock all protected projects">""",
        "lock icon label")
    add("""if(vLockNow) vLockNow.onclick=()=>{ vaultRelock(); toast('Locked'); };""",
        """if(vLockNow) vLockNow.onclick=()=>{ vaultRelock(); toast('Protected projects locked'); };""",
        "lock icon toast")
    add("""Default for the calculator and measurement fields. You can switch per screen too.</div>""",
        """Default for the calculator and measurement fields. Switching it in the calculator changes it here too.</div>""",
        "Settings, Measurements")
    add("""checkSub:'Five first steps, shown on To Do until they’re done.'""",
        """checkSub:'First steps, shown on To Do until they’re done.'""",
        "Settings, Checklist")
    add("""+` Each backup adds only new photos, and photos you delete come out of it two backups later.`""",
        """+` Each backup adds only new photos, and photos you delete come out of it two backups later. Changing the folder backs up into the new one right away.`""",
        "backup folder card")
    add("""    +'For a protected project the photo is taken inside the app rather than by handing you '
    +'to the phone\\'s camera app. That hand-off is where photos have been getting lost: '
    +'Android can reclaim Notebuilt while the camera app is in front, and the picture never '
    +'comes back. Taking it here means it is encrypted and saved within milliseconds, and '
    +'there is no moment where it can go missing.<br><br>'""",
        """    +'Photos are taken inside the app rather than by handing you '
    +'to the phone\\'s camera app. That hand-off is where photos have been getting lost: '
    +'Android can reclaim Notebuilt while the camera app is in front, and the picture never '
    +'comes back. Taking it here means it is saved within milliseconds, and encrypted if the '
    +'project is protected. There is no moment where it can go missing.<br><br>'""",
        "camera intro")
    add("""<div class="house-cover" data-edit-cover="${h.id}" style=""",
        """<div class="house-cover" data-edit-cover="${h.id}" role="button" aria-label="Choose and crop the cover photo" style=""",
        "cover picture label")
    add("""<span class="cat-badge" data-open-cat-picker="${esc(h.id)}" style="cursor:pointer" """,
        """<span class="cat-badge" data-open-cat-picker="${esc(h.id)}" role="button" aria-label="Move to another category" style="cursor:pointer" """,
        "category emoji label")
    return E


def controls_edits():
    E = []
    add = lambda o, n, l: E.append((o, n, l))
    add("""| The cover picture `data-edit-cover` | nothing, or opens the photo | Opens Choose a photo to crop, then the crop | Does not change the cover until **Use as cover**. With no photos it only says so | Close the sheet |""",
        """| The cover picture `data-edit-cover` | nothing, or opens the photo. A screen reader says "Choose and crop the cover photo"; how it looks waits for Stage 5 of the new look | Opens Choose a photo to crop, then the crop | Does not change the cover until **Use as cover**. With no photos it only says so | Close the sheet |""",
        "row: cover")
    add("""| The category emoji `data-open-cat-picker` | nothing | Opens Move to category | Does not move it until you pick one | Close the sheet |""",
        """| The category emoji `data-open-cat-picker` | nothing. A screen reader says "Move to another category"; how it looks waits for Stage 5 of the new look | Opens Move to category | Does not move it until you pick one | Close the sheet |""",
        "row: category emoji")
    add("""| **×** on a photo `data-del-photo` | takes it off the project |""",
        """| **×** on a photo (Delete photo) `data-del-photo` | deletes the photo |""",
        "row: photo ×")
    add("""| Opens New to-do with this project chosen | Does not save until **Add to today** | Close the sheet |""",
        """| Opens New to-do with this project chosen | Does not save until **Add to-do** | Close the sheet |""",
        "row: + Add to-do")
    add("""| **Lock** icon (unlocked project) `data-vault-lock-now` | locks this project | Locks the vault: **every** protected project locks, not just this one |""",
        """| **Lock** icon (unlocked project, "Lock all protected projects") `data-vault-lock-now` | locks all protected projects | Locks the vault: **every** protected project locks, not just this one, and says "Protected projects locked" |""",
        "row: lock icon")
    add("""| **Interac**, **Bitcoin**, **Credit Card**, **PayPal**, **Wise** `data-pay-tab` | shows how to pay | Shows that way to contribute below | Does not pay or charge anything | Tap another |
| **Open secure checkout** (Credit Card) `a "Open secure checkout"` | opens a card checkout | Opens the link set in the code. **Today it's a placeholder, so it opens a page that doesn't exist** | Does not charge anything | Back |
| **Donate via PayPal** `a "Donate via PayPal"` | opens PayPal | Opens the link set in the code. **Today it's a placeholder, so it opens a page that doesn't exist** | Does not charge anything | Back |
| **Send via Wise** `a "Send via Wise"` | opens Wise | Opens the link set in the code. **Today it's a placeholder, so it opens a page that doesn't exist** | Does not charge anything | Back |""",
        """| **Interac**, **Bitcoin** `data-pay-tab` | shows how to pay | Shows that way to contribute below. Only ways that are really set up show: today Interac (the email to send to) and Bitcoin (Edwin's address, with **Copy address**). Credit Card, PayPal and Wise stay hidden until real links go into `PAYMENT_CONFIG`; each then needs its row here again (Open secure checkout, Donate via PayPal, Send via Wise) | Does not pay or charge anything | Tap another |""",
        "rows: payment tabs")
    add("""| **Add to today** (new) / **Save** (edit) `#t-save` | adds it for today | Saves the to-do on the To Do list (or the project's) | Does not give it a date; there is no "today" list | Edit it, or delete it |""",
        """| **Add to-do** (new) / **Save** (edit) `#t-save` | adds the to-do | Saves the to-do on the To Do list (or the project's). A new one says "To-do added" | Does not give it a date | Edit it, or delete it |""",
        "row: #t-save")
    return E


def main():
    if not TARGET.exists() or not CONTROLS.exists():
        fail("index.html or CONTROLS.md not found. Run this from the app's repo folder.")
    if not bech32_ok(BTC):
        fail("the Bitcoin address fails its own checksum — refusing to write it.")

    text = TARGET.read_text(encoding="utf-8")
    ctext = CONTROLS.read_text(encoding="utf-8")
    try:
        working = apply_edits(text, index_edits())
        cworking = apply_edits(ctext, controls_edits())
    except EditError as e:
        fail(str(e))

    # ---- guards ---------------------------------------------------------
    gone = ["btc: 'YOUR_BTC_ADDRESS'","[Edit this line", "Add to today", "Added to Today",
            'aria-label="Remove photo"', "Lock this project now", "toast('Locked')",
            "switch per screen", "Five first steps", "For a protected project the photo",
            "encrypted and saved within milliseconds"]
    for g in gone:
        if g in working:
            fail(f"old text still in index.html: {g!r}")
    if working.count(f"btc: '{BTC}'") != 1:
        fail("PAYMENT_CONFIG.btc is not the confirmed address.")
    # The shared EGS support code must be byte-identical.
    def block(src, start, end):
        i = src.index(start); j = src.index(end, i); return src[i:j]
    for start, end in [("function paymentDetailHtml(tab){", "function bindCopyButtons"),
                       ("function egsSupportCoreHtml(tabs){", "function openEditTask")]:
        if block(text, start, end) != block(working, start, end):
            fail(f"shared EGS code changed: {start}")
    # The placeholders still sit in PAYMENT_CONFIG for the three unset tabs,
    # and paySet must name every one of them.
    for ph in ["STRIPE_PAYMENT_LINK", "PAYPAL_DONATE_LINK", "WISE_PAYMENT_LINK"]:
        if f"'{ph}'" not in working.split("const PAY_PLACEHOLDERS")[1].split("\n")[0]:
            fail(f"PAY_PLACEHOLDERS misses {ph}")
    for g in ["Add to today", '`a "Open secure checkout"`', '`a "Donate via PayPal"`', '`a "Send via Wise"`', "**Credit Card**"]:
        if g in cworking:
            fail(f"CONTROLS.md still says {g!r}")

    # ---- backup, then write --------------------------------------------
    b1 = backup(TARGET); print(f"\U0001f5c4  Backup saved to {b1}")
    b2 = backup(CONTROLS); print(f"\U0001f5c4  Backup saved to {b2}")
    TARGET.write_text(working, encoding="utf-8")
    CONTROLS.write_text(cworking, encoding="utf-8")
    print(f"✏️  Applied {len(index_edits())} edit(s) to {TARGET}, {len(controls_edits())} to {CONTROLS}")

    ok, report = check_html(working)
    print(report)
    if not ok:
        if "node not found" in report and ALLOW_UNVERIFIED:
            print("⚠️  --allow-unverified given — the edit stands WITHOUT a syntax check.")
        else:
            shutil.copy2(b1, TARGET); shutil.copy2(b2, CONTROLS)
            fail("restored from backup — nothing was changed.")

    print("\n✅ Only Interac and Bitcoin show, the price follows UNLOCK, and every label says what its control does.")


if __name__ == "__main__":
    main()
