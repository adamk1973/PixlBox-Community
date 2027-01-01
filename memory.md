# PixlBox Community

## 2026-12-31 | Private alpha

Separate community repository. Selected PixlBox imaging modules, tests, the action hook, brand art and credited sample photographs came from the December 31 hosted source at 03435ce. The new server and editor have independent storage. The hosted site continues separately.

Local tests covered original preservation, front/back pairing, edits, search, a save failure and retry, desktop and 390px browser layouts. AI tests use mocks. The phone checks use browser emulation.

Before public release, select a license and brand terms, review bundled assets, add a recovery path for unwanted prints and verify backups on a second machine. Keep external access disabled pending authentication. No sponsorship account has been configured.

Container verification on GitHub Actions run 53033012459 passed after adding a startup health check. The runner recreated the container and compared the retrieved file with the sample bytes. A separate local restore test opened just a copy of the stopped database and verified both files and the note. Local checks now include 26 Node tests and four desktop/phone browser scenarios including mocked AI failure, retry and editing. Keep trial data separate from family originals.

## 2026-12-31 | Folders, people and recovery

Bulk import reads a browser-selected folder or files, including mounted drives. It pairs front and back suffixes by directory, skips repeats within batch imports and reports incomplete items. The database schema adds reversible Trash, an import hash and confirmed face examples. Importing the original schema and copying a live SQLite backup were tested with fixtures. The local preview database was backed up before restarting.

The People panel uses the existing PixlBox face runtime, three local model sets and the known-example matcher with user review. The source and assets came from the same PixlBox 03435ce checkout. License notices are in public/models. The local Ollama route is opt-in and independent of OpenAI. The Immich export writes images and XMP descriptions into a new directory. Review AGENTS.md and README.md for operation and credits.

30 Node checks and six browser tests passed locally, including real browser detection on a historical sample, naming, retry, duplicate imports, original preservation, Trash restore and a browser filesystem export. Phone checks use emulation. Ollama and OpenAI requests used test doubles. No live Immich instance, real network share or hardware phone was used. Next verify those integrations with test copies, review model redistribution and brand permissions and discuss the license before publication. Funding is on hold.

## 2026-12-31 | MIT public alpha

The owner approved releasing the Community edition under MIT with separate PixlBox brand guidance. Release target v0.1.0-alpha.1 includes a built Node ZIP alongside source and Docker setup. See README.md, LICENSE, BRANDING.md and SECURITY.md. npm publishing stays disabled. The hosted service and its repository are independent. Keep funding links off pending a confirmed destination.

The preflight reviewed the complete prior Git history, workflow logs, bundled notices, credited photographs and the face runtime and weight files against the upstream 1.7.15 package. Continue testing with public fixtures. Live NAS, Immich, physical phone and real provider tests remain open.

## 2026-12-31 | Desktop and Docker

Packaging workflow run [53049009486](https://github.com/adamk1973/PixlBox-Community/actions/runs/53049009486) tested Windows uninstall and reinstall, Docker save/load, volume persistence and public pull. Windows x64 uses loopback port 4378 and preserves the user data folder on uninstall. Linux amd64 uses port 4377 and the pixlbox-data volume. Keep the alpha warning, backups, checksums and unsigned status visible. Test on personal Windows hardware and obtain a signing certificate before a wider stable release.

## 2026-12-31 | Community signing preparation

The Windows alpha remains unsigned. See CODE-SIGNING.md and packaging/windows/SIGNING.md. The Windows build now enforces consistent product name and version for the launcher, uninstaller and setup. GitHub run 53062123612 passed the metadata checks, negative signature test and recovery rehearsal. Live signing depends on Foundation acceptance and manual approvals. Keep third-party executables outside both signing requests. The separate hosted service is outside the project.

## 2026-12-31 | Microsoft Store preparation

The manual Microsoft Store package workflow builds a Windows desktop x64 MSIX. Use packaging/store/README.md. Rehearsals use a test identity and keep no artifact. The Store build uses loopback 4379 and its own profile folder. Partner Center identity, installation tests and certification remain release gates. No Store release is implied by a successful build.

## 2026-12-31 | Print workspace review

The review branch keeps Save visible and puts the back picker by the photo. The editor protects changed drafts when returning to the archive. PrintPreview.jsx uses a native dialog with 1× to 4× zoom and scrollable details. Search supports print sides, missing dates and title order. The gallery uses two columns on small screens. No new dependencies or API calls.

Tested with public samples in Windows Edge at 320×640, 390×844, 820×1024, 1024×680 and 1366×768. At 390×844 Save moved from y=1102 to y=85 and Add back from y=1038 to y=152. Run e2e/workspace.spec.js alongside the existing tests. Phone sizes are emulated. Physical devices, first-time users, Windows Store activation and backup recovery remain separate checks. Refresh Store images if this branch ships.

## 2026-12-31 | Scan sessions and archive tools

Use Scan with phone to pair one phone over trusted home Wi-Fi. Import also offers continuous review of local files. The phone only sends the selected sides of a print and waits for the PC to save or skip it. The archive itself stays on loopback. See SECURITY.md for local HTTP limitations. Rebuild both Vite entry points with npm run build.

Restoration.jsx previews original and corrected colors locally. Timeline.jsx groups dates and confirmed names. Backup.jsx downloads a private SQLite copy and reviews restores before replacement. Test coverage includes decoding the real QR in a second browser context, retries, paired originals, date carryover, local file batches, color comparison, navigation, backup corruption and recovery. A physical camera, home router, firewall and installed Store launch still need a device check. Current alpha downloads predate these changes.

## 2026-12-31 | Phone scan correction

Phone fronts and Edit a copy now start with light enhancement and a detected crop when the outline is entirely inside the frame and covers at least 15 percent of it. The review explains the result and offers Full photo or Adjust crop. Use the four handles in src/CropEditor.jsx to correct perspective with touch, mouse or arrow keys. PC imports still open in Natural. Saved originals remain unchanged. Edit a copy carries the original front and back, date and notes and leaves face positions with the first print. The copy is only stored after Save copy.

The session tests cover a framed public sample, a missed outline, keyboard and pointer adjustment after rotation, retrying a failed original download, and separate copies with both originals intact. Retest against real prints on different backgrounds. The phone page still uses local HTTP.

## 2026-12-31 | Save to computer

The archive offers a folder for ordinary photo viewers and a ZIP for other browsers. Photos uses matching numbered names, Originals contains original fronts, and Photo notes.txt holds the descriptions. Folder writes compare re-read bytes with the source and refuse stale versions. Immich remains in Advanced options. Tests cover filtered results, a mid-export conflict, retry, real browser file handles and ZIP contents. Community has no Cloud quota and does not delete after export.

## 2026-12-31 | Front-first phone scanning and Enhance

Take photo leads directly to a front preview with Send to PC. Add back and Retake are secondary. Status checks resume when the camera closes. Allow explicit retries even when the last check failed and reconcile the same transfer before resending. Save confirmation still comes from the archive. The PC has a single submit per print, with optional file batch behavior. Choose Enhance for presets, live Before/After, seven local adjustments and Reset sliders. Edit a copy starts again from the original. Tests use public samples, temporary archives and emulated handset sizes. Retest the native camera, Wi-Fi interruption and resumption on physical phones. The local HTTP limitation remains.

## 2026-12-31 | Review print toolbar

Delete replaces Skip print at the left of Review print. Enhance beside Save & next opens all seven controls even when the back is showing. Delete scan discards only the current unsaved draft after confirmation. The phone also has Delete before sending. The saved print action moves the print to recoverable Trash. Test against temporary archives and public sample photos. An already open review keeps the old interface until the next load. Finish pending scans before reloading.

## 2026-12-31 | Automatic presets first

Enhance opens on Automatic. All five presets are visible choices. Phone arrivals start with Light enhance and PC files start with Natural as before. Manual shows the active starting preset and seven sliders. Changing presets retains manual values and shows an adjustment notice. Reset sliders removes only the manual changes. The preview, comparisons and saves still use the existing local processing. See src/Enhance.jsx, src/enhance.css and e2e/restoration.spec.js.

Review generates only the displayed JPEG from the shared developScan pipeline. Archive thumbnails and duplicate checks wait for Save. The paired test verifies the selected preset, the slider value and the brightness of both the review image and the saved copy on a uniform sample, with the original bytes intact.

## 2026-12-31 | Trash and simpler phone pairing

Trash persists in the existing SQLite prints table. Opening a card previews it. Restore is explicit. Empty Trash confirms a count, checks every removed ID and version in a transaction, deletes only those rows and attempts compaction. A search hiding items disables the action. There is no timed purge. Tests use temporary archives. Windows phone setup prefers the home route over host-only adapters. Network details stay under Change network. Opening setup still does not start the receiver.

## 2027-01-01 | Separate photo storage and phone queue

Listing a 2,000-print, 13.5 GB test archive took 7 to 10 seconds because image bytes shared a row with the details. storage.js now keeps them in a photos table. The same archive lists in 17 ms and emptying one print from Trash takes 27 ms instead of 87 seconds. Updating that archive took 39 seconds with progress shown. Archives created by the real v0.1.0-alpha.1 code were updated, compared and restored in tests.

The phone can send up to 25 prints ahead of the PC review. Activity extends the session. Startup removes private .snapshot- folders left by a crash. Import pairs Epson FastFoto original, _a and _b files. A wrong back can be replaced. Fronts without a back no longer show a stray 0.

Still open: physical phones and a real FastFoto folder, the packages workflow still publishes a fixed 0.1.0-alpha.1 image tag and must change before the next release, and refresh the Store and README images.

## 2027-01-01 | First real phone scans

The owner sent five prints in a row from a real phone. The queue worked. Three missed auto crop on a glossy wood table. Two were reproduced: every edge was found, but the texture rule rejected detailed pictures beside wood grain and curled paper failed the straight-edge check. Both now crop, along with the two that already worked. Sideways prints now turn upright from a clear face or follow the last saved turn.

Known limits: checked cloth can still give a wrong crop, very strong grain and prints under about 15 percent of the frame are not cropped, and profiles or rooms without faces need one manual turn.
