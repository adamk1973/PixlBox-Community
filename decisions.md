# PixlBox Community decisions

## 2026-12-31 | Independent local preview

**What** — Use a clean private repository, React and a Node 24 local server. Store originals, scans, thumbnails and notes in one SQLite database. Reuse PixlBox processing, typography, purple wordmark and the Interior-derived async hook documented in AGENTS.md.

**Why** — A single database allows atomic saves and a simple offline backup. The approved visual identity and existing processing tests carry over. A new history keeps hosted operations separate.

**Alternatives considered** — Copying the full hosted app would retain its account and storage dependencies. A network file tree with a separate metadata database could suit larger libraries but requires more recovery logic.

## 2026-12-31 | Optional AI

**What** — Require an explicit server setting and a user action for each handwriting request. Send only the back preview. Leave notes editable.

**Why** — The archive works without a provider or subscription. Users decide when to disclose an image or incur API charges.

**Alternatives considered** — Automatic processing on save or passing personal keys through a hosted account. A local model remains a future option.

## 2026-12-31 | Folder transfers and local matching

**What** — Keep the live SQLite file local. Copy from read-only user selections, export Immich XMP snapshots and make verified backups to a chosen folder. Keep deleted prints recoverable. Run matching in the browser and save only confirmed examples. Require separate actions for Ollama and OpenAI.

**Why** — A mapped drive can serve as a source and destination without database locks across a network. Explicit review gives families control of names and handwriting. Partial transfers retain completed work.

**Alternatives considered** — Live network SQLite, direct Immich uploads, automatic provider fallback and assigning names without review. Each requires new trust or synchronization decisions.

## 2026-12-31 | Release and funding

**What** — Keep the project private pending an owner discussion of licensing. Leave funding links off until an account is ready.

**Why** — The owner wants to weigh licensing options before release and has deferred funding links.

**Alternatives considered** — Public release under MIT or AGPLv3. Neither license has been selected.

## 2026-12-31 | Open-source release

**What** — Publish PixlBox Community Edition under MIT with a separate branding policy. Provide a downloadable alpha with the interface already built, plus source instructions and Docker Compose. Retain third-party notices. Leave funding links off.

**Why** — The owner prioritizes adoption and permits commercial reuse. A built ZIP reduces setup to starting the local Node server. Keep the official product identity distinct from independent forks.

**Alternatives considered** — AGPLv3, commercial-use restrictions and a longer private preview. MIT fits the owner's preference for broad reuse.

## 2026-12-31 | Release packaging

**What** — Offer a per-user Windows x64 installer with bundled Node, an anonymous Linux amd64 Docker image and an offline image download alongside the Node ZIP.

**Why** — Reduce setup for people scanning family prints while keeping archives local. Store data outside the installation and image.

**Alternatives considered** — Requiring Node or a Docker build, a Windows service and a shared network instance. Keep a single trusted computer as the security boundary.

## 2026-12-31 | Foundation signing

**What** — Prepare GitHub-hosted builds for SignPath Foundation review, with separate approvals for the inner executables and completed installer. Keep the existing release labeled unsigned.

**Why** — A manual review preserves the connection between source, release and signature while allowing the open-source project to seek free signing.

**Alternatives considered** — Paid signing is on hold. No automatic fallback to another provider or unsigned public release.

## 2026-12-31 | Free Store distribution

**What** — Prepare a free MSIX for Microsoft Store review with a separate local archive and manual package builds.

**Why** — Store signing can provide a trusted distribution path without buying a certificate. Separate storage avoids concurrent access to an existing standalone archive and keeps originals outside virtualized AppData.

**Alternatives considered** — The standalone installer remains a separate option pending signing. No paid signing subscription or automatic Store publishing.

## 2026-12-31 | Editor navigation and print inspection

**What** — Keep save and side controls within reach, preserve the active search when updating an existing print, and confirm discarding edits. Use native dialogs in src/main.jsx and src/PrintPreview.jsx, ordinary pressed buttons and native filters. Keep the MIT-derived hook in src/useAsyncAction.js from Interior revision b6b272307464ba79db7183cee0515846d7eb1f9c and its public/INTERIOR-LICENSE.txt notice.

**Why** — Phone tests showed key actions below the first screen. Returning to the archive could silently lose a draft. Users need to read small writing and find prints without dates or backs.

**Alternatives considered** — Reviewed Interior Loading Button and Segmented Control. Native controls fit the current React and CSS setup, preserve reduced motion and avoid another runtime. No new upstream code copied. Avoid autosaving incomplete changes to the archive.

## 2026-12-31 | Scan sessions, restoration, timeline and backup

**What** — Add a separate, temporary phone receiver to local Windows and Node builds. Keep each print in review until saved or skipped. Offer the same review queue for local files. Preview colors without changing originals, place uncertain dates in their own groups, and require validation and an automatic recovery copy for restore.

**Why** — Keep a stack moving while preserving each print’s back and keeping the family archive private. Avoid silent changes to originals or accidental replacement of an archive.

**Alternatives considered** — Exposing the full archive, automatic saving, a cloud relay and automatic overwrites would compromise privacy or review. Use trusted home Wi-Fi with an explicit local HTTP warning. The phone, session and backup controls reuse the existing Interior-derived hook in src/useAsyncAction.js (MIT, revision b6b272307464ba79db7183cee0515846d7eb1f9c, public/INTERIOR-LICENSE.txt). Keep the existing React styles, native dialogs and real operation feedback. No additional Interior code or motion library.

## 2026-12-31 | Show what processing did

**What** — Apply a conservative crop and light enhancement to incoming phone fronts. Keep full frame, manual perspective adjustment and original colors available. Reprocess a saved original through a separate draft. Use the native modal and buttons in src/CropEditor.jsx and the existing Interior-derived src/useAsyncAction.js (MIT, b6b272307464ba79db7183cee0515846d7eb1f9c, public/INTERIOR-LICENSE.txt). No new Interior source copied.

**Why** — A selected Auto crop button could conceal a full-frame fallback. New phone captures had no treatment until selected by hand. A missed outline needs visible feedback and a way to correct it without reshooting.

**Alternatives considered** — Applying heavy color restoration to every print could change intentional coloring. Replacing saved scans could overwrite prior work or invalidate face positions. Keep stronger restoration optional and store edited copies separately.

## 2026-12-31 | PC export first

**What** — Put Save to computer above the gallery and keep the Immich-specific path in Advanced options. Use a native dialog in src/Transfer.jsx, the existing Interior hook (MIT, revision b6b272307464ba79db7183cee0515846d7eb1f9c in src/useAsyncAction.js, public/INTERIOR-LICENSE.txt) and zip.js 2.25.0 (BSD, public/DEPENDENCY-LICENSES.txt). No new Interior source copied.

**Why** — A photo viewer should be enough to browse exported pictures. Distinguish a verified folder from a download request and a complete SQLite backup.

**Alternatives considered** — Immich alone requires external setup. Local deletion cannot free hosted storage. The Cloud edition handles its own verified cleanup.

## 2026-12-31 | A front is enough

**What** — Offer one primary action after each capture. Retain an explicit send and a single save after PC review. Keep the seven fine adjustments inside Enhance with the presets. Reuse the existing Interior-derived feedback hook and native controls in phone/main.jsx, src/main.jsx and src/Enhance.jsx (MIT, revision b6b272307464ba79db7183cee0515846d7eb1f9c in src/useAsyncAction.js, public/INTERIOR-LICENSE.txt). No new source copied or animation dependencies.

**Why** — A failed connection check could disable sending while the warning was off screen. Showing both sets of pickers made a back look required. Users need to see the effect of corrections before committing a scan.

**Alternatives considered** — Sending automatically after capture would remove the chance to retake or add handwriting. Separate save buttons and permanent slider panels crowded the editor. Preserve a single decision at each step, and use a fresh check and the same transfer ID on retry.

## 2026-12-31 | Keep Delete and Enhance visible during review

**What** — Place Delete at the left and Enhance beside Save & next in src/main.jsx. Use native confirmation dialogs in the editor and phone/main.jsx. The session in src/ScanSession.jsx reconciles a lost removal response by transfer ID. Retain the Interior feedback hook, revision and MIT license described above. No new upstream code.

**Why** — A user reviewing a shot could miss the adjustment controls and could not find a clear way to reject the scan. A rejected scan should never count as saved. A deletion failure should keep the draft available to retry.

**Alternatives considered** — Skip print and the below-photo tools were hard to find. Immediate deletion could lose a good scan. Keep one primary save action and a separate confirmation that spells out what will be removed.

## 2026-12-31 | Offer manual adjustments after an automatic starting point

**What** — Expose presets as native radio choices under Automatic. Put the seven range inputs under Manual. Preserve the preset and manual adjustments across switches. Keep the same Done, Cancel and review save controls. Retain the existing Interior-derived hook and MIT notice at the revision above. No new source or motion dependency.

**Why** — Hiding the automatic treatments in a dropdown made them difficult to discover. A photo can benefit from a quick correction followed by a small adjustment to one setting.

**Alternatives considered** — Leaving all controls open competes with the photo on a small screen. Clearing the sliders on a preset change loses work. Show when manual edits are active and offer an explicit reset.

## 2026-12-31 | Deliberate Trash actions and automatic connection selection

**What** — Keep both sides in Trash until explicit Restore or confirmed Empty Trash. Hide network details behind Change network. Use existing Interior-derived feedback, native dialogs and disclosure in src/TrashDialog.jsx and src/ScanSession.jsx. See AGENTS.md for the source revision and MIT notice.

**Why** — A thumbnail should be safe to inspect. Confirming the reviewed set protects prints that changed in another tab. The router route helps Windows distinguish a home connection from virtual adapters with similar names.

**Alternatives considered** — A fixed expiry could remove irreplaceable scans. A second database would split the existing backups. Listing every interface in the main pairing flow is confusing and preventing manual override could strand people with more than one network.

## 2027-01-01 | Keep photos apart from print details

**What** — Store image bytes in their own table and copy earlier archives into a new file on first open. Keep the earlier file as a restore point. Return deleted space with incremental vacuum and overwrite deleted photos.

**Why** — Every listing read through full-size images, and Empty Trash rewrote the whole archive while the app was frozen. Change the layout before many people hold archives in the first one.

**Alternatives considered** — A metadata index leaves Trash slow. Files on disk split the single-file backup. Changing the file in place needs less space but gives up an untouched copy of irreplaceable photos.

## 2027-01-01 | Scan first, review later

**What** — Let the phone send up to 25 prints while the PC reviews them in order, and extend the session with activity.

**Why** — Waiting for a review after every photo sends people back and forth between a shoebox and the PC.

**Alternatives considered** — Saving phone scans without review gives up the crop and title check. Writing waiting photos to disk leaves private files behind after a crash. The phone keeps its own copy until the PC confirms the save.

## 2027-01-01 | Turn phone prints upright

**What** — Turn a print when the bundled detector finds a clear face. Otherwise repeat the last saved turn for the same capture and print shape.

**Why** — People photograph a whole stack the same way, and turning every print by hand undoes the time saved by scanning ahead.

**Alternatives considered** — Camera orientation data does not describe how a print lies on a table. A larger scene model would add a big download. Repeating the last turn without checking the layout would turn mixed stacks wrongly.
