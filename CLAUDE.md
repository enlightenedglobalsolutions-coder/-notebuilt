# notebuilt — Claude Code notes

> **Canonical standards:** `../../EGS-STANDARDS.md` — read §1–§2 before building. A request conflicting with Tier 1 = stop and say so.

Read `../../EGS-STANDARDS.md` §1 (Tier 1) and §2 (the every-app checklist) before
building anything here. That file is the source of truth; this one stays lean.

- Ship via `../../egs-deploy.sh` from this repo — `--quick` routine, `--full` before anything real.
- Working procedure (deploy, fix-scripts, the bare-push exception): `../../CLAUDE.md`.
- Why a decision was made: `../../docs/EGS-DECISIONS.md`.
- App state, versions, launch status: `../../EGS-PORTFOLIO.md`.

App-specific notes go below this line — not copies of the standards.

## Crew tasks — worker side (th_nbp_stage4, shipped 2026-10-15)

Spec: `../../docs/specs/notebuilt-pro-phase1-spec.md` §8. Built by `fix_crew1_core.py` … `fix_crew6_send_clear.py`, in order; gate `test_crew_worker.mjs <dir>`.

- **Component.** `../../platform/crew_task.js` sits byte-identical in `index.html` between its BEGIN/END lines, in its own `<script>` ahead of the app's. Edit it in the platform, never here. `../../platform/check_crew_copies.sh` proves the copy (it is NOT wired into `egs-deploy.sh` yet — run it by hand).
- **Storage — its own IndexedDB database, `notebuilt-crew` v1, store `crew`, keyPath `key` (= listId + workerId).** NOT the `notebuilt` photos database at v2, which is what the spec said: proven 2026-10-15 that bumping `notebuilt` locks every older cached build out of its photos (VersionError) and an open older copy blocks the upgrade. Never open `notebuilt` at any version but 1.
- **Record:** `{key, schemaVersion:1, listId, workerId, list, state:{taskId:{status,note,changedAt}}, receivedAt, report:{lastSentAt, send:null|{id,parts,ticked}}}`. Per-record schemaVersion (the Oct 14 rule); above `CREW_SCHEMA` = from a newer build, kept untouched, never shown or merged.
- **One judge:** `crewJudge()` / `crewJudgeAll()` — at load and on restore. The list goes back through `EGSCrew.validate`; the statuses go through it as a report. A record that fails at load is left on disk and kept off screen.
- **Arrival:** `crewTakeHash()` takes `#crew=` before `navBoot()` and replaces the entry with `#/crew`; the raw payload goes to `EGSCrew.decode()` (never pre-filter — a newer codec must say "update", not "damaged"). `crewOnShell()` is called at every `showShell(true)` (no PIN, PIN accepted, new PIN after recovery) — a guard in fix_crew2 asserts the counts match.
- **Views:** `crew` and `crewlist/<key>` under the To Do tab. Crew data never touches `houses`, so the project cap neither blocks nor counts it.
- **"Changes not sent"** counts tasks with `changedAt > report.lastSentAt`; `crewNow()` keeps any edit after a report build at least 1s past it.
- **Send report** stands on the tab bar and steps up over a message there with everything else (`--lift`, see the shared details below).
- **Backup:** `crew` section + `contents.crewLists`. Restore judges it whole before the confirm; present → replaces the store in one transaction; absent → crew lists stay. An export that can't read crew lists writes NO section (never an empty one).

## Service worker — two sanctioned forks from the platform skeleton (th_nb_offline_copy, shipped 2026-12-21)

`service-worker.js` matches the skeleton in `../../platform/` except at two marked places. `sw_logic.js` is still byte-identical to the skeleton. Never "fix" either fork back to the standard.

- **VAULT_SW_GATE** (install): no `skipWaiting()` on install. The page sends `SKIP_WAITING` only once the vault is locked, no capture is in flight, and nobody has touched the app or Refresh was tapped (`NB_QUIET_UPDATE`, below). Both files carry the marker.
- **SHELL_FIRST** (install, activate, fetch, plus the update hand-off in `index.html`), decided 2026-12-06 by Edwin: open from the saved copy first. Opening the app (scope root and `index.html`) answers from the saved copy at once and checks for a newer page in the background. Install saves `index.html` fresh or fails, so the old copy stays. Activate deletes old caches only once the new page is saved. Only ok responses are saved. With no saved copy and no network, a plain "needs the internet once" page shows after at most 8 s. On the `index.html` side, `watchInstall()` catches a worker that is already installing, and `reg.update()` runs once on open. Notebuilt runs ahead of the fleet here until a fleet thread folds it into `../../platform/`.
- **Gate — every service-worker or registration-block change must pass it before shipping:** `node test_sw_offline_browser.cjs`. It drives real Chrome against `test_sw_offline_server.py`, a stand-in for GitHub Pages bound to 127.0.0.1. All 14 checks must pass. Playwright lives outside the repo: `npm i --prefix ~/.egs-gate playwright` then `PLAYWRIGHT_PATH=~/.egs-gate/node_modules/playwright`. The fix that built it is `fix_nb_shell_first.py`. On the pre-fix files the gate fails 8 of 14 (Chrome 159, 2026-12-21), so it can fail.

## Plans — a third capture size for blueprints (th_nb_plans_mode, shipped 2026-12-22)

Built by `fix_nb_plans_mode.py`; gate `node test_plans_mode.mjs .` (44 checks, 9 mutants; Chrome's fake camera is fed a drawn plan, so the real shutter → Keep path runs).

- **What.** `PHOTO_PRESETS.plans`: 3,000 px, JPEG 0.75. `preparePhotoBlob()` sends Plans through `plansClean()` (the `PLANS_MODE` block after it): the paper is mapped on a 256 px copy and divided out, ink is lifted by its darkening below the paper, pen colour is kept by the uneven-darkening test, and anything touching the frame edge that isn't paper is blanked. One pass, on the phone.
- **Only the cleaned copy is stored.** If `plansClean()` throws, the photo is saved at Plans size as a normal photo with a toast. It's never lost.
- **Camera.** Plans asks the sensor (`takePhoto`), as Max does. The review screen shows the raw frame and says it's cleaned on keep.
- **Setting.** `settings.photoPreset` can now be `'plans'`. Older builds read it as Standard through `photoPresetKey()`.
- **Tuning.** `PLANS_PAPER_NOISE`, `PLANS_FULL_BLACK`, `PLANS_LIFT` and the 0.15–0.30 pen ratio were set on a real photo of Edwin's plans, where a plain black-and-white pass erased faint pink pen. Re-check faint pen and pencil before changing any of them.

## Backups that add only what's new (th_nb_backup_folder, shipped 2026-12-22)

Built by `fix_nb_backup_folder.py`; gate `node test_backup_folder.mjs .` (54 checks, 9 mutants; the browser's private file system stands in for the picked folder; the one-file Export is compared byte for byte with b77885e's).

- **One dump.** `nbBackupDump(photoData)` builds every backup's data, the one-file Export included. `importData()` reads the file, then `nbRestore(d, reset, readPhoto)` does the rest; the folder and the iPhone files feed it photo bytes read from files.
- **Android folder** (`showDirectoryPicker`, Chrome 132+): `photos/<yyyy-mm>/<id>-<bytes>.<ext>` (`.locked` = the stored ciphertext), then `notebuilt-folder-<stamp>.json`, written last and read back. Two data files are kept; a photo file goes once neither names it. Photo folders are never listed (Chrome on Android stalls on big folders); about 50 files are spot-checked per backup. The folder handle lives in the `notebuilt-backup` v1 database — never open `notebuilt` at another version.
- **iPhone files:** `notebuilt-part-<set>-<nn>-<date>.json`, all the data plus photos new to the set; the ledger is `notebuilt.backupLedger`. A fresh full backup starts a new set.
- **Restore** (folder or files): every photo is checked present and the right size before anything is touched, then `nbRestore()` runs its usual checks, confirm and vault gate. The one-file Restore refuses `notebuilt-folder` and `notebuilt-pack` files.
- **Gotcha.** Android folders have no all-or-nothing writes or renames. That is why data files get new names and are never overwritten, and a photo file is never rewritten under a name a kept list uses.

## Themes and lettering — the new look, stage 1 of 7 (th_nb_look1_themes, shipped 2026-12-27)

Built by `fix_nb_look1_themes.py`; gate `node test_look1_themes.mjs .` and `python3 audit_contrast.py` (151 gated pairings since stage 2). `NB_LOOK` marks the blocks the new look adds.

- **Three themes picked by name, plus Auto.** `NB_THEMES` is `light`, `dark`, `blueprint`; Auto is Day or Night and never Blueprint. The `<head>` script holds the same three so the first frame is right. Saved per phone in `notebuilt.theme`; an older build reads `blueprint` as Auto.
- **Adding a named theme means the guard too.** The daylight media block is `:root:not([data-theme="dark"]):not([data-theme="blueprint"])`. With two names in it that selector outranks a plain theme block, so a theme left out gets day's colours on a phone set to light and looks right everywhere else. The audit refuses the file.
- **A theme block names every token the day block names.** The audit refuses one that forgets a token, and refuses a pinned layer (`#viewer,#annotate,#camera,#vault-busy`) that doesn't pin a colour Blueprint sets.
- **What is drawn on the ground** is `--ground-art` / `--ground-size`, read by `body`, `#lock` and `#vault`. Night and Day: paper grain (stage 2). Blueprint: the grid, in solid `--grid` colours so the audit can hold text to 4.5:1 on a line.
- **Corners** are `--radius`, `--radius-sm`, `--r-btn`, `--r-tile`, `--r-pill`. Don't hard-code a radius on anything Blueprint should square.
- **No `color-scheme` on a theme.** Asked for dark, the phone draws its own tick boxes grey, 2.5:1 on Blueprint's ground. Left alone they are white. The gate reads them off the painted screen.
- **Fonts** are two subset files in `<style id="nb-fonts">`, after the main stylesheet: Zilla Slab 700 and JetBrains Mono 500 to 600. No request ever leaves the page for them. Body text is the phone's own. Licence in `LICENSE-fonts.txt`; the recipe is in the fix-script.

## Shared details — the new look, stage 2 of 7 (th_nb_look2_details, shipped 2026-12-30)

Built by `fix_nb_look2_details.py`; gate `node test_look2_details.mjs .` and `python3 audit_contrast.py`. `NB_LOOK2` marks its blocks.

- **Everything on the bar is placed from `--bar`** (64 px, then 8 or the phone's own gesture area): the end of the page, the add button, Send report, the toast and the three bottom messages. Never write a distance from the bottom of the screen for something that stands on the bar.
- **`--lift`** is how far those step up while a message is there (install, backup, a new version). `nbLift()` is its only writer. A new message goes into `NB_MESSAGES`. The update message comes from the shared service-worker block with an inline style, so its place is set in the stylesheet with `!important`; over a full-screen layer it stays at the bottom, clear of the PIN keys.
- **Paper grain.** Two indexed PNG tiles in `<style id="nb-grain">`. A theme picks one with `--grain` and leaves `--ground-art` alone: the audit reads the specks through `--grain`, refuses a daylight block that sets `--ground-art`, and holds text to 4.5:1 on a speck. Saved per phone in `notebuilt.grain`, not in the backup; the `<head>` script reads it for the first frame.
- **The tape** is `.sec-head .rule`, an empty span. It stands on the row's baseline, so keep `.sec-head` on `align-items:baseline`.
- **The seal** (`NB_SEAL`, drawn by `nbTop()`) is on the five tab screens only. To Do writes the weekday twice, long and short, and the stylesheet shows the one that fits.
- **The add button** is brass by `--add-art` over `--brass-fill`. Day's rim is in `--add-shadow`: brass on paper is 2:1, the rim 5:1.

## Clear done leaves protected to-dos alone (th_nb_clear_done_protected, shipped 2026-12-26)

Built by `fix_nb_clear_done_protected.py`; gate `node test_clear_done_protected.mjs .` (21 checks; a real vault, locked and unlocked; the pre-fix build `0336a41` and 3 mutants must fail).

- **Rule.** Clear done on To Do counts and removes only what To Do shows: done and not `isProtected()`, the same test `renderToday()` uses (`NB_CLEAR_DONE_SCOPE`). The number in the confirm is the number on screen.
- **Protected to-dos** are never bulk-cleared, locked or not. They're deleted one at a time inside their project (Edit to-do → Delete).
- **Any redraw of the To Do list** (th_nb_new_look Stage 3) keeps the list filter and the Clear done filter on the same test, and re-runs this gate.

## Controls register (th_nb_controls, 2026-12-28)

`CONTROLS.md` states what every tab, button, picker and tappable row does, in the five columns of `../../EGS-STANDARDS.md` §2 row 17. Gate: `node test_controls.mjs .` (about a minute; real Chrome walks every screen, sheet and layer with the sample job and a protected project).

- **Same commit.** Any change that adds, removes, renames or changes what a tab or button does updates `CONTROLS.md` in that commit, and re-runs the gate. The new-look stages are checked against it.
- **The key.** Each row names its control in backticks: the id, else the first `data-` attribute (`data-go` and `data-nav` with their value), else where a link goes. A new control needs its own id or `data-` attribute, or the gate can't tell it apart.
- **What fails it.** A control in the app with no row, a row for a control the app no longer has, or two rows for one key. The flash button and the update bar can't be reached in headless Chrome; the gate checks they're still in `index.html` instead.
- **Not yet walked on a phone.** `EGS-STD:controls` goes into `index.html` only after the first walk, recorded on the file's "Walked on a phone" line.

## True wording and the ways to pay (th_nb_true_words, 2026-12-28)

Built by `fix_nb_true_words.py`; gate `node test_true_words.mjs .` (57 checks; the pre-fix build `1d8d9ed` and 3 mutants must fail). It walks all 13 screens `render()` draws by name, and stops if `render()` gains one the walk doesn't name.

- **A way to pay shows only when it's filled in.** `paySet()` / `payTabsLive()` (`NB_TRUE_WORDS`) filter the tabs in `renderSupport()`; `paymentDetailHtml()` and `egsSupportCoreHtml()` stay word for word with the fleet. Today: Interac and Bitcoin. Putting a real Stripe, PayPal or Wise link into `PAYMENT_CONFIG` brings its tab back, and its row goes back into `CONTROLS.md` in the same commit.
- **Bitcoin** is Edwin's address, the same as Stagger's (confirmed Dec 28). The gate checks it character for character, by its BIP-173 checksum, and through a real tap on Copy address.
- **The price** on the Pricing card is `nbPriceLine()`, read from `UNLOCK`; it drops out when `EXTERNAL_PURCHASE` is false.
- **Other gates** tap whatever payment tabs are on screen (`test_controls.mjs`) and leave the card, paypal and wise tabs out of the look comparison by name (`test_look1_themes.mjs`).

## A crew report counts as sent only when the worker says so (th_nb_report_sent, 2026-12-29)

Built by `fix_nb_report_sent.py`; gate `node test_report_sent.mjs .` (70 checks: 65 on the build, then the pre-fix build `993c35a` and 4 mutants must each fail a scenario). Leaving the app is real in the gate: a foreground tab makes Chrome hide the page. A scenario that throws still closes its pages (`runScen`); a leaked page holds the databases and the next wipe hangs. Every DevTools call has 30 s (`CDP_LIMIT_MS`): Chrome twice dropped a reply to a tab call, so a call that runs out stops the run with exit 3, naming the call. It is never a failed check or a caught mutant.

- **Rule.** `crewShareText(text, boss)` resolves true only on **I've sent it**. A share or a copy is followed by "Did your report go?"; Cancel in the share sheet asks nothing. All three sheets use `data-crew-sent-manual` / `data-crew-sent-cancel`, "I've sent it" / "Not yet" (`NB_REPORT_SENT`).
- **Survives leaving.** `_crewAsk` holds the open question. A sheet closed while the page is hidden (vaultRelock) stays pending and is drawn again on return; closed in sight, it is "Not yet". In parts, every way out resolves false and `draw()` brings the parts back with their ticks.
- **Gotcha.** This code sits above `const $mr`. Touch `$mr` only inside a function: the observer is made on the first question. A top-level `observe($mr)` passed the syntax check and stopped the app booting.

## The phone's back closes help first (th_nb_back_help, 2026-12-30)

Built by `fix_nb_back_help.py`; gate `node test_back_help.mjs .` (42 checks: 40 on the build, then the pre-fix build `26efef1` and 2 mutants must each fail a scenario). Same 30 s DevTools limit as `test_report_sent.mjs`. `test_back_hash.mjs` passes unchanged.

- **Rule.** Help (`nbHelpSheet()`, z 81) is a layer of its own to the back code (`NB_BACK_HELP`): `navOpenChain()` lists one `help` per `.help-scrim`, between `sheet` and `vault`. Opening it and closing it by Got it or a tap outside call `navReconcile()`; `navCloseTo()` closes it with `nbHelpClose()`. One press of back closes only the help; the sheet under it, and anything typed in it, stays.
- **Anything that removes a help layer** goes through Got it, a tap outside or `nbHelpClose()` plus `navReconcile()`. Removing the node by hand leaves a back press that does nothing.

## A stuck test stops by itself (th_nb_test_limits, 2026-12-30)

Built by `fix_nb_test_limits.py`. Tests only: no app file changed, so it was a plain commit with no version stamp.

- **Every DevTools call in every `test_*.mjs` has 30 s** (`CDP_LIMIT_MS`; 120 s in `test_plans_mode.mjs`, which processes a full-size sheet in one call), and a new test needs the same. A call that runs out prints `ABORT (no verdict)` with the call's name and exits 3. That says nothing about the build: run that test again. The eleven older tests end the run from the timer itself, because their catches would swallow an error.
- **`test_onboarding.mjs` waits 0.4 s before it taps the walkthrough's card or pointer.** Their words change a frame before they move into place, so an earlier tap could miss (section [20], found shipping th_nb_look2_details).
- **`test_crew_worker.mjs` compares with `b4175c0`**, the last build without crew tasks, unless it is given another ref. It used to default to `HEAD` and abort.
- **`test_calc_placeholder.mjs` runs without the service worker.** It serves the repo itself, and the worker's first visit ends in a reload that could land in the middle of the checks.

## A new version never interrupts anyone (th_nb_quiet_update, 2026-12-31)

Built by `fix_nb_quiet_update.py`; gate `node test_quiet_update.mjs .` (42 checks, about 4 minutes: a real service worker, two versions, typing in progress; the build before it, `0d2f23a`, and 15 mutants must fail), and `node test_sw_offline_browser.cjs` as for every registration-block change.

- **What was wrong.** The page reloaded itself the moment a worker took charge: on everyone's first visit once the offline copy was saved, and on each later visit after a deploy, 1 to 10 s after opening. Whatever was half typed went with it. So did a crew list nobody had tapped Add on yet, because its link has left the address by then.
- **Rule (`NB_QUIET_UPDATE`, in the registration block).** The app refreshes itself only while nobody has touched it since it opened. A tap, a key, `input` alone (voice, autofill) or `click` alone (a screen reader) sets `touched`; arriving by a crew link starts it set. After that a new version waits for Refresh (`asked`), or for the next time the app is opened. A first visit never refreshes. `held()` decides, and `swUpdateBlocked()` still holds an update while the vault is unlocked or a photo is being taken, asked for or not.
- **The message can stay up all session**, so it sits at z 40 with the other two, under sheets, help and the full-screen layers. One message at a time, none during the walkthrough.
- As with SHELL_FIRST, Notebuilt runs ahead of the fleet here until a fleet thread folds it into `../../platform/`.
