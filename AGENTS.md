# PixlBox Community

Read memory.md and decisions.md. Pull before edits and push completed changes. Never import production configuration, credentials, family photos, databases or private history. Keep the default server on loopback and test with temporary archives.

The [Interior loading button](https://www.interior.dev/docs/loading-button) and [source](https://github.com/ddoemonn/interior) informed PixlBox's React hook in src/useAsyncAction.js. It is adapted from revision b6b272307464ba79db7183cee0515846d7eb1f9c under the MIT notice in public/INTERIOR-LICENSE.txt. Keep duplicate prevention, retryable drafts, keyboard submission and accurate status in src/main.jsx. No Motion dependency.

Run npm test, npm run build and npm run test:ui. Check desktop and phone layouts, failed saves, paired original downloads and the no-key path. Never send real photos or spend API credit in automated checks.

Batch imports and Immich folder exports in src/Transfer.jsx reuse the Interior-derived action hook. src/People.jsx and the Trash confirmation in src/main.jsx use the same real-operation feedback and native controls. Preserve review before naming faces or requesting transcription, local-only storage and the MIT notices. Use public sample prints for tests. Leave funding, licensing and repository visibility untouched until the owner decides.

Release policy for Community code is MIT. Retain LICENSE, BRANDING.md, SECURITY.md, sample credits and upstream notices in distributions. Never package a live working folder. Build from a clean checkout and include only the runtime, built interface and public documentation. Keep npm publishing disabled and funding off until separately requested.

The editor in src/main.jsx uses a sticky Save action and a native draft confirmation. src/PrintPreview.jsx uses native modal zoom. Keep Escape, focus return, reduced motion, keyboard scrolling, original downloads and local data handling intact. Reviewed [Interior controls](https://www.interior.dev/docs/segmented-control) and [source](https://github.com/ddoemonn/interior) for this pass. No new code copied. Run e2e/workspace.spec.js on both profiles.

ScanSession.jsx and phone/main.jsx use the same Interior-derived action hook and native controls as the print editor. Keep calls to the archive on loopback. Start the independent phone receiver only after explicit pairing setup, never in Docker. Keep QR links, keys, photos and backups out of logs and screenshots. Test e2e/session.spec.js with the loopback adapter. Confirm transfers only after a successful archive write. Keep reviewed restore and a safety copy in Backup.jsx and backup-service.js.

The front editor uses src/CropEditor.jsx and src/crop.css with a native modal, pointer capture, arrow keys, Reset, Cancel and Apply. Keep corner coordinates in the original image orientation. Report an applied crop only after rendering. Test the phone flow in e2e/session.spec.js, including a tilted print, no detected edge and edits to a copy. Reviewed [Interior controls](https://www.interior.dev/docs/segmented-control) and [source](https://github.com/ddoemonn/interior) for this pass. Keep the existing MIT notice and hook. No new upstream code.

The Save to computer dialog in src/Transfer.jsx offers a checked PC folder, ZIP and an advanced Immich disclosure. Retain native modal focus/escape, error reporting and the existing Interior-derived action hook (MIT, public/INTERIOR-LICENSE.txt). See src/pc-folder.js, src/save-photos.js and e2e/community.spec.js. Folder verification and ZIP download initiation are different outcomes. Keep Community archives intact.
