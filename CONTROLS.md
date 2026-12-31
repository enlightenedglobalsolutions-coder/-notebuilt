# Notebuilt — Controls

<!--
Rule: EGS-STANDARDS.md §2 row 17 (EGS-STD:controls). Copied from
platform/CONTROLS-template.md, which holds the how-to.

Written 2026-12-28 from the code of build 2026.12.27-0927 (th_nb_controls).
Every screen, sheet and full-screen layer is here. The app does not carry
EGS-STD:controls yet: that marker waits for the first walk on a phone.

The key. After each control's name, in backticks, is how test_controls.mjs
finds it in the page: its id (#h-save), or its first data- attribute
(data-clear-done), or for a link where it goes. The test opens every screen,
sheet and layer in real Chrome and fails when the app has a control with no
row here, or a row here names a control the app no longer has. Rows with no
key are gestures, for people only. A control that appears in several places
has one row, in the first place a person meets it, and says where else it is.

Any commit that adds, removes or changes a tab or button updates this file
in the same commit and re-runs node test_controls.mjs .
-->

Walked on a phone: not yet

## Everywhere

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **To Do** tab `data-nav="todo"` | opens the to-do list | Opens To Do: every to-do from every project that isn't protected, plus the checklist, your projects row and crew lists | Does not show to-dos from protected projects, locked or not | Tap another tab |
| **Projects** tab `data-nav="houses"` | opens the project list | Opens Projects | Does not change anything | Tap another tab |
| **Calc** tab `data-nav="calc"` | opens a calculator | Opens the measurement calculator | Does not save a calculation anywhere | Tap another tab |
| **Notes** tab `data-nav="notes"` | opens notes | Opens Notes: every note that isn't in a protected project | Does not show notes from protected projects | Tap another tab |
| **Settings** tab `data-nav="settings"` | opens settings | Opens Settings | Does not change a setting | Tap another tab |
| **+** (round button, bottom right) `#fab` | adds something | On To Do: opens New to-do. On Projects: opens New project, or the Unlock sheet once you have 3 projects. On Notes: opens a new note | Does not save anything by itself. Not shown on other screens | Close the sheet, or Back |
| **‹** Back `data-back` | goes back | Goes to the screen you came from, the same as the phone's back. Leaving a note keeps what you typed. On the Forgot PIN screens it goes back to the keypad | Does not undo anything you changed | Open it again |
| **i** `data-help` | explains this part | Opens a short explanation of the thing beside it | Does not change anything, and does not close the sheet it sits on, not even with the phone's back, which closes only the explanation | **Got it**, a tap outside, or the phone's back |
| **Got it** (on an explanation) `data-help-close` | closes this | Closes the explanation | Does not change anything | — |
| Outside an explanation `.help-scrim.scrim` | closes it | Closes the explanation | Does not change anything | — |
| Outside a sheet `data-scrim` | closes the sheet | Closes the sheet | Does not save what was typed in it | Open it again and retype |
| Eye on a passphrase box `data-pw-eye` | shows what you typed | Shows or hides the passphrase in the box beside it | Does not save or send the passphrase | Tap again |
| **Copy** / **Copy address** `data-copy` | copies the text | Copies the text shown beside it (an email, an address, or a link and message) to the clipboard. On Support & Backup, in the Share Notebuilt sheet, and in Send this to your boss | Does not send anything | — |

## Welcome and the walkthrough (a new phone, or Replay)

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Show me around** / **Next** / **Got it** `.egs-tour-btn.primary` | goes on | Moves to the next card. On the welcome card it first loads the sample job (its four photos come from the app's own site). On a pointer card it closes the card | Does not create a project of yours | **×** ends it |
| **Show me** `.egs-tour-btn` | shows where | Goes back to the screen the card is about. Shown only once you've wandered off | Does not do the step for you | — |
| **Skip — I'll look around myself** / **Skip this step** `.egs-tour-link` | skips | On the welcome card: ends the walkthrough. On a step: moves past it | Does not load or remove the sample job | Settings → **Replay** |
| **×** End the walkthrough `.egs-tour-x` | closes the walkthrough | Ends it | Does not remove the sample job if it was loaded | Settings → **Replay** |
| The dimmed area around a card `.egs-tour-block` | nothing, or closes it | Gives the card a shake, to point you back at it | Does not close the walkthrough or tap what's underneath | — |

## To Do

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Share** icon (top) `data-share-app` | shares something from here | Opens the phone's share sheet with Notebuilt's web address and one line about it. If there's no share sheet, copies them; if that fails too, shows them to copy. Also on Support & Backup as **Share Notebuilt** | Does not send any project, photo, note or setting | — |
| **Search** icon `data-go="search"` | opens search | Opens Search. Also on Projects and Notes | Does not search protected projects | Back |
| **×** on "New here: the small i marks…" `data-guide-notice-x` | closes the notice | Hides the notice on this phone for good | Does not turn the i marks off | — |
| A checklist row (Start your first project, Add a to-do…) `data-egs-check` | does that step, or ticks it | Takes you to where the step is done: the New project sheet, New to-do, the project's Camera, its Add note, Support & Backup's Export, or the vault explanation | Does not tick itself; a row ticks when you've really done it | Back |
| **Hide** (checklist) `data-egs-check-hide` | hides the checklist | Hides the checklist on this phone | Does not undo any step | Settings → Checklist → **Show** |
| **New project** / **Create your first project** `data-new-project` | starts a project | Opens the New project sheet, or the Unlock sheet once you have 3 projects | Does not create anything until **Create project** | Close the sheet |
| **Show me around first** (empty app) / **Replay** (Settings) `data-tour-start` | starts the walkthrough | Starts the walkthrough. From an empty app it begins on the welcome card | Does not delete anything | **×** ends it |
| A project chip (Projects row on To Do) / a project card (Projects) `data-house` | opens the project | Opens it. A protected one that's locked opens on its locked page | Does not change it | Back |
| The circle beside a to-do `data-punch` | ticks it done | Moves it one step: To do → Doing → Done → To do, and saves | Does not mark it done in one tap from To do (the first tap is Doing). Does not delete it | Tap until it's back |
| A to-do's text `data-edit-task` | opens it | Opens Edit to-do | Does not change it | Close the sheet |
| **Clear done** `data-clear-done` | deletes the finished to-dos | Asks "Clear N completed to-dos? This can't be undone.", then deletes the finished to-dos this list shows | Does not touch finished to-dos in protected projects, locked or not | none — asks first |
| A crew list card (To Do, and the Crew lists screen) `data-crew-open` | opens the crew list | Opens that crew list | Does not send anything to the boss | Back |

## Projects

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Sort** icon `data-sort-houses` | sorts the list | Opens Sort projects | Does not change the order until you pick one | Close the sheet |
| A category chip (**All**, **Construction**…, **Uncategorized**) `data-cat-filter` | filters the list | Shows only projects in that category | Does not move or change any project. Not remembered after the app closes | **All** |
| **⚙️ Edit** `data-manage-categories` | edits categories | Opens Categories | Does not change anything by itself | Close the sheet |

## A project

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Share** icon `data-share-house` | shares the project | Opens Share project, where you choose what goes in the file | Does not share anything until **Share project**. Not shown on protected projects | Close the sheet |
| **Pencil** icon `data-edit-house` | edits the project | Opens Edit project | Does not change anything until **Save** | Close the sheet |
| The cover picture `data-edit-cover` | nothing, or opens the photo. A screen reader says "Choose and crop the cover photo", but a keyboard can't reach it yet (no `tabindex`); how it looks and keyboard reach wait for Stage 5 of the new look | Opens Choose a photo to crop, then the crop | Does not change the cover until **Use as cover**. With no photos it only says so | Close the sheet |
| The category emoji `data-open-cat-picker` | nothing. A screen reader says "Move to another category", but a keyboard can't reach it yet (no `tabindex`); how it looks and keyboard reach wait for Stage 5 of the new look | Opens Move to category | Does not move it until you pick one | Close the sheet |
| **Bin** on a spec `data-del-spec` | deletes the spec | Asks "Delete this spec?", then deletes it | Does not delete without asking | none — asks first |
| **+ Add spec (paint, flooring, trim…)** `data-add-spec` | adds a spec | Opens Add spec | Does not save until **Add spec** | Close the sheet |
| **Camera** `data-open-camera` | takes a photo | Opens Notebuilt's own camera for this project | Does not hand you to the phone's camera app | **×** |
| **Library** `data-add-photo` | adds photos you already have | Opens the phone's photo picker; every photo you pick is added to this project | Does not move or delete the photos on the phone | Delete each one |
| A photo `data-photo` | opens the photo | Opens it full screen | Does not change it | **×** |
| **×** on a photo (Delete photo) `data-del-photo` | deletes the photo | Asks "Delete this photo?", then deletes it from the phone | Does not keep a copy anywhere | none — asks first |
| **Site Notes** heading, and the card under it `data-open-house-notes` | opens site notes | Opens the full Site Notes page, which saves as you type | Does not clear the notes | Back |
| A note card (here and on Notes) `data-note` | opens the note | Opens it | Does not change it | Back |
| **+ Add note** `data-add-note-house` | adds a note to this project | Opens a new note linked to this project | Does not save an empty note | Back |
| **+ Add to-do** `data-add-house-task` | adds a to-do here | Opens New to-do with this project chosen | Does not save until **Add to-do** | Close the sheet |

## A protected project

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Lock** icon (unlocked project, "Lock all protected projects") `data-vault-lock-now` | locks all protected projects | Locks the vault: **every** protected project locks, not just this one, and says "Protected projects locked" | Does not delete or change anything | **Unlock** with the passphrase |
| **Unlock** (locked project) `data-vault-open` | unlocks this project | Asks for the vault passphrase; the right one unlocks **every** protected project | Does not use your app PIN | **Lock** icon, or Settings → **Lock now** |
| **Delete this project (N items)** `data-vault-del` | deletes the project | Asks twice, then deletes the project and everything in it | Does not need the passphrase, and keeps no copy | none — asks twice |

## Calc

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **ft/in** / **metric** (here and in Settings → Units) `data-units-set` | switches units on this screen | Switches the units and saves them as the app's default, everywhere. Numbers already typed convert | Does not change any saved measurement | Tap the other |
| **Add / Subtract**, **Multiply / Divide**, **Board Feet**, **Area**, **Square-up** `data-calc-mode` | switches the tool | Switches to that tool | Does not clear the other tools' numbers | Tap the first |
| **+ − × ÷** `data-calc-op` | picks the sum | Picks add, subtract, multiply or divide | Does not save anything | Tap another |
| **Clear** `data-calc-clear` | clears the numbers | Empties the boxes in the tool you're on | Does not ask, and does not touch the other tools | Type them again |

## A note

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Save** `data-save-note` | saves the note | Saves it and goes back. With no title and no text it only goes back | Does not leave a blank note | Edit it again |
| **Mark as Important** `#note-important` | marks it important | Ticks it; once saved it sits under Important at the top of Notes | Does not notify anyone | Untick |
| **Link to project** `#note-house` | picks a project | Files the note under that project when saved. Protected projects aren't offered unless it's already in one | Does not copy the note | Pick **— none —** |
| **Delete note** `data-del-note` | deletes the note | Asks "Delete this note?", then deletes it and goes back | Does not delete without asking | none — asks first |

## Search

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| A result `data-hit` | opens it | Opens that project or note. A to-do opens its project, or To Do if it has none | Does not search protected projects | Back |

## Settings

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Set PIN** / **Change** `data-pin` | sets the app lock | Opens a keypad: type a 4-digit PIN twice. The first time, with nothing else to get back in with, it also shows a recovery code | Does not encrypt anything | **Turn off app lock** |
| **Turn off app lock** `data-pin-off` | turns the PIN off | Asks "Turn off the app lock?", then removes the PIN | Does not touch protected projects or the vault | **Set PIN** |
| **Create** / **New code** (If you forget your PIN) `data-reco-new` | makes a recovery code | Shows a new one-time recovery code. A new one asks first, because the old code stops working | Does not show the old code again; only a hash of it is kept | Make another |
| **Lock now** (Vault) `data-vault-lock` | locks protected projects | Locks every protected project now | Does not delete or change anything | Unlock with the passphrase |
| **Support & Backup** row (and on Privacy) `data-go="support"` | opens Support & Backup | Opens it | Does not back up anything by itself | Back |
| **Privacy & how this works** row (and on Support & Backup) `data-go="privacy"` | opens privacy | Opens the Privacy page | Does not change anything | Back |
| **Day** / **Night** / **Blueprint** / **Auto** `data-theme-set` | picks the look | Changes the colours now and keeps them on this phone. Auto follows the phone between Day and Night | Does not change your data or other phones | Tap another |
| **On** / **Off** (Paper grain) `data-grain-set` | adds or removes a texture | Puts a fine speckle on the page in Day and Night, or takes it away. Kept on this phone | Does not change your data or other phones. Shows nothing in Blueprint, which has its grid instead | Tap the other |
| **Beginner** / **Expert** `data-guide-set` | shows or hides help | Beginner shows the i marks; Expert hides them. Kept on this phone | Does not change anything else | Tap the other |
| **Load** (Sample job) `data-sample-load` | loads the sample | Adds the sample job, fetching its four photos from the app's own site | Does not count toward your 3 free projects | **Remove** |
| **Remove** (Sample job) `data-sample-remove` | removes the sample | Asks first, then deletes the sample job, its photos and its own to-dos and note. To-dos and notes you added to it stay, unfiled | Does not delete without asking | **Load** brings back a fresh one |
| **Show** / **Hide** (Checklist) `data-check-set` | shows or hides the checklist | Shows or hides the Getting started checklist on To Do | Does not undo any step | Tap the other |
| **Standard** / **Max** / **Plans** (Capture size) `data-photo-preset` | picks photo size | Sets the size new photos are saved at | Does not change photos already taken | Tap another |
| **Unlock** (Unlock section) `data-unlock-open` | unlocks something now | Opens the Unlock unlimited projects sheet | Does not buy or charge anything | **Not now** |

## Support & Backup

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Export** `data-export` | saves a backup | Builds one backup file with everything and downloads it (notebuilt-backup-date.json) | Does not send it anywhere. Protected projects stay encrypted inside it | — |
| **Restore** `data-import` | restores a backup | Opens a file picker. Shows what the file holds and asks first; then **replaces everything** in the app. A backup with a vault asks for its passphrase before anything is replaced | Does not merge with what's here | Restore a newer backup |
| **Choose backup folder** / **Change folder** (Android) `data-bk-choose` | picks a folder | Opens the folder picker, remembers the folder, and **backs up into it straight away** | Does not delete the old folder or anything in it | Choose again |
| **Back up now** (folder chosen) `data-bk-now` | backs up | Adds new photos and a fresh data file to the folder | Does not overwrite earlier data files | — |
| **Restore from backup folder** `data-bk-restore-dir` | restores from the folder | Opens a folder picker, checks every photo is there, then asks the same way **Restore** does and replaces everything | Does not touch anything until you agree | Restore a newer backup |
| **Back up now** (iPhone, backup files) `data-bk-pack` | backs up | Saves a backup file: all your data plus only the photos added since the last one | Does not delete older files | — |
| **Fresh full backup** `data-bk-fresh` | backs up everything again | Saves a full backup that starts a new set of files | Does not delete the old set; you can then | — |
| **Or pick the backup files** `data-bk-restore-files` | restores from files | Opens a picker for the backup files, checks them, then asks and replaces everything | Does not touch anything until you agree | Restore a newer backup |
| **Import shared project** `data-import-project` | brings in a project | Opens a file picker and adds the project in the file as a new project | Does not ask, and does not change any project you already have | Delete the new project |
| **Interac**, **Bitcoin** `data-pay-tab` | shows how to pay | Shows that way to contribute below. Only ways that are really set up show: today Interac (the email to send to) and Bitcoin (Edwin's address, with **Copy address**). Credit Card, PayPal and Wise stay hidden until real links go into `PAYMENT_CONFIG`; each then needs its row here again (Open secure checkout, Donate via PayPal, Send via Wise) | Does not pay or charge anything | Tap another |

## New to-do and Edit to-do

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Project** `#t-house` | picks a project | Files the to-do under that project. Protected projects aren't offered unless it's already in one | Does not copy it | Pick **— none —** |
| **Add to-do** (new) / **Save** (edit) `#t-save` | adds the to-do | Saves the to-do on the To Do list (or the project's). A new one says "To-do added" | Does not give it a date | Edit it, or delete it |
| **Status** (edit) `#t-status` | changes status | Sets To do, Doing or Done when saved | Does not save until **Save** | Pick again |
| **Delete** (edit) `#t-del` | deletes the to-do | Asks "Delete this to-do?", then deletes it. Works inside protected projects too | Does not delete without asking | none — asks first |

## Sort projects

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Last updated**, **Date created**, **Alphabetical**, **Status**, **Category**, **Job type**… `data-sort-opt` | sorts by that | Sorts the list and remembers it | Does not change any project | Pick another |

## Share project

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Address** `#sh-addr` | includes the address | Puts the address in the file | Does not send anything yet | Untick |
| **Site notes** `#sh-notes` | includes site notes | Puts the site notes in the file (ticked to start) | Does not send anything yet | Untick |
| **Photos (N)** `#sh-photos` | includes photos | Puts every photo in the file | Does not send anything yet | Untick |
| **To-dos** `#sh-tasks` | includes to-dos | Puts the project's to-dos in the file | Does not send anything yet | Untick |
| **Share project** `#sh-go` | shares it | Makes a project file (name and specs always, plus what's ticked) and opens the phone's share sheet, or downloads it where there's none | Does not send it anywhere you don't pick | — |

## New project and Edit project

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Category** `#h-category` | picks a category | Sets the category; Job type shows only for Construction | Does not save until **Save** | Pick again |
| **Status** `#h-status` | picks a status | Sets active, quoting or done | Does not save until **Save** | Pick again |
| **Job type** `#h-jobtype` | picks a job type | Sets the job type | Does not save until **Save** | Pick again |
| **Turn on** / **Turn off** (Protect this project, edit only) `#h-protect` | protects the project | Turn on: the first time, walks you through making a vault passphrase; after that asks, then encrypts the project. Turn off: asks, then stores it unencrypted again | Does not protect anything without asking | The other button |
| **Create project** / **Save** `#h-save` | saves | Creates the project and opens it, or saves your changes | Does not save without a name | Edit it again |
| **Delete project** (edit only) `#h-del` | deletes the project | Asks first, then deletes the project with its specs and photos; its to-dos and notes stay, unfiled. A protected project asks twice and deletes everything in it. The sample job goes the sample's way | Does not delete without asking | none — asks first |

## Move to category, and Categories

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| A category `data-move-cat` | moves the project there | Moves this project to that category | Does not change anything else | Move it back |
| **↑** `data-cat-up` | moves it up | Moves the category one place up | Does not touch projects | **↓** |
| **↓** `data-cat-down` | moves it down | Moves the category one place down | Does not touch projects | **↑** |
| **Delete** (category) `data-cat-del` | deletes the category | Asks first, then deletes it; its projects show as Uncategorized | Does not delete any project | Add the category again and move them back |
| **+ Add category** `#cat-new-save` | adds a category | Adds the new category with its emoji | Does not add one without a name | **Delete** |

## Add spec

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Category** `#s-cat` | picks a spec category | Sets Paint, Flooring, Trim… | Does not save until **Add spec** | Pick again |
| **Add spec** `#s-save` | adds the spec | Saves it to this project | Does not save without "What it is" | Bin on the spec |

## App lock and recovery code sheets

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| Keypad **0–9** and **⌫** (here, on the PIN screen, and Set a new PIN) `data-k` | types the PIN | Types a digit, or removes the last one | Does not save a PIN until it's typed twice and matches | ⌫ |
| **I have written it down** `data-done` | closes it | Closes the recovery code (also on the lock screen after a code is used) | Does not show the code again, ever | Make a new code in Settings |
| **Generate a code** `data-reco-go` | makes a code | Shows a one-time recovery code | Does not ask again later | — |
| **Not now** (recovery offer) `data-reco-no` | closes it | Closes the offer; it isn't shown again | Does not make a code | Settings → **Create** |

## Unlock unlimited projects

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Read the full privacy promise →** `data-unlock-privacy` | opens the privacy page | Opens Privacy; Back returns to the unlock | Does not buy anything | Back |
| **Unlock — $29 CAD** `a buy.polar.sh` | buys the unlock | Opens Polar's checkout in the browser | Does not charge anything inside the app | Close the checkout |
| **I already have a key** `data-unlock-key` | enters a key | Opens Enter your key | Does not contact anything | **Back** |
| **Not now** (unlock) `data-unlock-later` | closes it | Closes the sheet | Does not buy anything | — |
| **Activate** `#u-go` | activates the key | Sends the key to Polar, once, and unlocks on success | Does not send anything else about you; never re-checks | — |
| **Back** (key sheet) `#u-back` | goes back | Back to the unlock sheet | Does not keep a half-activated key | — |
| **Done** / **New project** (Unlocked) `#u-done` | closes it | Closes the sheet; New project opens the New project sheet you were heading for | Does not undo the unlock | — |

## Unlock protected projects (passphrase sheet)

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Unlock** `#v-ugo` | unlocks | Checks the passphrase; the right one unlocks every protected project | Does not use your app PIN, and there is no recovery | **Lock now** |

## Choose a photo to crop, and Crop cover

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| A photo `data-sorted-pick` | picks that photo | Opens Crop cover on it | Does not change the cover yet | **Cancel** |
| **Zoom** slider `#crop-zoom` | zooms | Zooms the photo inside the square. Dragging moves it; pinching zooms too | Does not change the photo | Slide back |
| **Cancel** `data-crop-cancel` | closes it | Closes the crop | Does not save anything | — |
| **Use as cover** `data-crop-save` | sets the cover | Saves the square as a **new photo** in the project and makes it the cover | Does not change the photo you cropped from | Delete the new photo, or pick another cover |
| Outside the crop `data-crop-scrim` | closes it | Closes the crop | Does not save anything | — |

## Photo viewer (tap a photo)

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **×** `data-v-close` | closes the photo | Closes the viewer | Does not change anything | — |
| **Star** `data-v-cover` | sets the cover | Makes this photo the project's cover | Does not ask | Star another photo |
| **Rotate** `data-v-rotate` | turns the photo | Turns the stored photo a quarter turn clockwise and saves it | Does not keep the unturned copy | Rotate three more times |
| **Pencil** `data-v-markup` | draws on it | Opens markup on this photo | Does not change it until **Save** | **×** in markup |
| **Share** `data-v-send` | shares the photo | Opens Send this photo | Does not send anything yet | **Cancel** |
| **Bin** `data-v-del` | deletes the photo | Asks "Delete this photo?", then deletes it | Does not delete without asking | none — asks first |
| Swipe, pinch, double-tap | browse and zoom | Swipe moves between photos; pinch or double-tap zooms | Does not change the photo | — |

## Send this photo

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Share…** `data-ph-share` | shares it | Opens the phone's share sheet with the photo only. From a protected project it asks first, because the copy leaves the vault. Where sharing files isn't possible it saves instead | Does not send the project name or anything else | — |
| **Save to device** `data-ph-save` | saves to the photo gallery | Saves the photo to the Downloads folder. A protected project asks first | Does not put it in the camera roll | — |
| **Cancel** `data-ph-cancel` | closes it | Closes the sheet | Does not send anything | — |

## Markup

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **×** `data-a-cancel` | cancels | Closes markup; asks "Discard this markup?" if you drew anything | Does not save | — |
| **Save** `data-a-save` | saves | Saves the marked-up picture as a **new photo** and opens it | Does not change the original | Delete the new photo |
| **◯** / **▭** `data-a-shape` | picks a shape | Circle or box for the next mark | Does not draw anything | Tap the other |
| Colour dots `data-a-color` | picks a colour | Red, brass or white for the next mark | Does not recolour marks already drawn | Tap another |
| **Undo** `data-a-undo` | undoes | Removes the last mark (up to 15) | Does not undo a save | — |
| Drag on the photo, then tap | draws | Drag draws the shape; the next tap places a note beside it | Does not save until **Save** | **Undo** |

## Camera

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **×** / **Not now** / **Cancel** `data-cam-close` | closes the camera | Closes it. On Keep this one? it throws away the photo just taken, without asking | Does not save the photo on screen | Take it again |
| **Continue** (first time) `data-cam-allow` | carries on | Asks the phone for camera permission and starts the viewfinder | Does not take a photo | **×** |
| A lens name (phones with more than one) `data-cam-lens` | picks a lens | Switches to that lens | Does not take a photo | Tap another |
| **Standard** / **Max** / **Plans** `data-cam-preset` | picks a size | Sets the size for photos taken now, until the camera closes | Does not change Settings → Capture size | Tap another |
| **Flash** button (lenses with a lamp) `data-cam-torch` | flash on or off | Steps through flash off → flash → torch | Does not stay on after the camera closes | Tap until off |
| **Shutter** `data-cam-shoot` | takes the photo | Takes it and shows Keep this one? | Does not save it yet | **Retake** |
| **Keep & take another** `data-cam-keep-more` | keeps it, takes more | Saves it to the project and goes back to the viewfinder | Does not leave the camera | Delete the photo |
| **Retake** `data-cam-retake` | tries again | Throws the photo away and goes back to the viewfinder | Does not save it | — |
| **Keep & done** `data-cam-keep-done` | keeps it, closes | Saves it to the project and closes the camera | Does not take another | Delete the photo |
| **Use the phone camera anyway** (camera didn't open) `data-cam-native` | uses the phone's camera | Hands you to the phone's own camera app; the photo comes back to this project | Does not stop Android losing the photo if it closes Notebuilt meanwhile (the screen says so) | Delete the photo |

## Crew lists (a link from your boss)

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Add** / **Update** `data-crew-add` | adds the list | Saves the list on this phone and opens it. An update keeps your check-offs and notes | Does not reply to the boss | — |
| **Cancel** (crew list arriving) `data-crew-cancel` | closes it | Closes it | Does not save the list | Open the link again |
| The circle beside a crew task `data-crew-punch` | ticks it done | Marks it Done, or back to Open | Does not send anything to the boss | Tap again |
| A crew task's text `data-crew-task` | opens it | Opens the Task sheet | Does not change it | Close the sheet |
| **Send report** `data-crew-report` | sends your progress to the boss | Builds the report and opens the phone's share sheet, or copies it where there's no share sheet. Then asks **Did your report go?**, and counts it as sent only on **I've sent it**. Cancel in the share sheet asks nothing | Does not check that a text really went to the boss; a share or a copy alone marks nothing | Send it again |
| **Open** / **Done** / **Waiting on** `data-crew-st` | picks the status | Picks the status, saved with **Save** | Does not save yet | Pick again |
| **Electrician**, **Plumber**, **Materials**, **Inspection**, **Boss** `data-crew-q` | adds that to the note | Picks Waiting on and adds "Waiting on …" to the note | Does not save yet | Edit the note |
| **Save** (task) `data-crew-save` | saves | Saves the status and note on this phone | Does not send them; **Send report** does | Change and save again |
| **All crew lists** `data-go="crew"` | opens all crew lists | Opens Crew lists | Does not change anything | Back |
| **OK** `data-crew-ok` | closes it | Closes the message | Does not change anything | — |
| **Edit that note** `data-crew-fix` | edits the note | Opens the task whose note is too long | Does not send anything | — |
| **I've sent it** `data-crew-sent-manual` | says you sent it | On **Did your report go?** or **Send this to your boss**: marks the report sent, or, in parts, ticks that part and goes back to the parts | Does not send anything itself | Send it again |
| **Not yet** (did your report go? / send this to your boss) `data-crew-sent-cancel` | closes it | Closes the question and leaves the report unsent; in parts, goes back to the parts with their ticks. Tapping outside or the phone's back does the same. Leaving the app doesn't: the question is there when you come back | Does not mark the report sent | **Send report** |
| **Send report, part N of M** `data-crew-part` | sends that part | Opens the share sheet for that part, then asks **Did your report go?**; ticks it only on **I've sent it** | Does not send the other parts. Starting **Send report** again starts the parts over | Tap it again |

## Setting up the vault, and restoring a protected backup

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **I understand — continue** / **Continue** (steps 1 to 3) `data-v-next` | goes on | Goes to the next step; step 2 checks the passphrase is 8 or more characters and typed the same twice; step 3 sets up the vault | Does not protect any project before step 4 | **Cancel** |
| **Cancel** (steps 1 to 3) `data-v-cancel` | stops | Stops; no vault is made | Does not keep the passphrase | — |
| **I have written my passphrase down…** `#v-ack` | agrees | Allows **Continue** on step 3 | Does not save the passphrase anywhere | Untick |
| **Unlock** (step 4, Prove it works) `data-v-go` | unlocks | Checks you can type the passphrase back; there is no skip | Does not go on until it matches | — |
| **Continue** (restore, backup's passphrase) `data-b-go` | carries on | Checks the passphrase opens the backup's vault, then carries on with the restore | Does not replace anything before the check | **Cancel restore** |
| **Cancel restore** `data-b-cancel` | stops the restore | Stops it | Does not change anything | — |

## Lock screen (app lock on)

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Forgot PIN?** `data-forgot` | resets the PIN | Opens the way back in: your vault passphrase, or your recovery code. With neither, it says plainly there is no way past | Does not delete anything | **Back** |
| **Continue** (Forgot PIN) `data-go` | checks it | Checks the passphrase or recovery code, then lets you set a new PIN. A recovery code works once; a new one is shown | Does not open the app until the new PIN is set | — |

## Banners

| Control | Looks like it… | Actually does | Does NOT do | Undo |
|---|---|---|---|---|
| **Back up now** (banner) `#backup-go` | backs up | Same as **Export**, then hides the banner | Does not send the file anywhere | — |
| **×** Not now (backup banner) `#backup-x` | closes it | Hides the reminder for 7 days | Does not back up | — |
| **Add** (Add to home screen, Android) `#install-go` | adds the app icon | Opens the phone's own install prompt | Does not install anything without the phone asking | Remove the icon |
| **×** Dismiss (Add to home screen) `#install-x` | closes it | Hides it on this phone for good | Does not install | — |
| **Refresh** (A new version is ready) `#egs-upd-btn` | updates the app | Switches to the new version now. While protected projects are unlocked or a photo is being taken, it waits and says "Will apply once the vault locks". Left alone, the new version is there the next time you close and reopen the app | Does not save anything half typed. Does not lock the vault for you | — |
