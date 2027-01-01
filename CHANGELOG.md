# Changelog

Notable changes to PixlBox Community Edition. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions are early alphas, so keep separate copies of your original photographs.

## [0.1.0-alpha.4] - 2027-01-01

Scan paper photos with your phone and keep the digital copies on your own computer for free. No account or cloud storage is required.

### What's new

- Includes the alpha.3 fix for reopening unchanged photos in Edge. Editing still asks before replacing a scan when PixlBox cannot confirm its edit history.
- Updates the ZIP export library, icons and bundled fonts. The archive format is unchanged from alpha.3.
- Docker now uses Node.js 26 on x86-64 and ARM64. The Windows installer still includes Node.js 24. Phone scanning works with Windows and the portable Node ZIP. Docker uses files you import from your computer.

### Scanning your first print

On Windows, open PixlBox Community and select **Scan with phone**. If you have saved prints, look under **Add prints**. Choose **Show QR code** and scan it with a phone on the same private home network. Photograph the front and optionally the back. Check the crop on your PC and choose **Save & next**.

### Before updating

Back up your archive and close the old app. If you are upgrading from alpha.1, allow free space equal to the size of your archive for a checked copy. The earlier file stays under **Restore points**. Open the Windows app from Start or the tray icon, since the private link changes at startup.

Use the phone page only on trusted private Wi-Fi. It runs over local HTTP. See the [setup guide](README.md) and [phone scanning precautions](SECURITY.md#phone-scanning).

## [0.1.0-alpha.3] - 2027-01-01

Scan paper photos with your phone and save them on your PC for free. Open PixlBox Community on Windows, choose **Scan with phone**, then **Show QR code**. Use your phone's camera to scan the code on the same private home Wi-Fi. Photograph the front and, if you like, the handwriting on the back. Review the scans on your PC and choose **Save & next**. No Cloud account is required.

### What's changed since alpha.1

- Send up to 25 prints ahead, adjust the crop, restore faded colors and save both sides together. Phone scanning works with the Windows app and the Node ZIP. Docker supports file import only.
- Reopening an unchanged JPEG in Edge now shows the full picture even when the browser estimates its colors differently. PixlBox still asks before replacing a scan whose editing history is unknown.
- Export scans with confirmed names, dates and notes. Keep a separate backup of your originals.

### Before you update

- Back up your archive and close the old app. On the first start after alpha.1, PixlBox makes and checks a copy and keeps the earlier file under **Restore points**. Allow free space equal to the size of your archive. Alpha.1 cannot open the updated file.
- Open PixlBox from Start or its tray icon. The private link changes every time the app starts.
- Use phone scanning only on a trusted private network. The local phone page uses HTTP. Check every crop before saving. See [Security and privacy](SECURITY.md#phone-scanning) and the [setup guide](README.md).

## [0.1.0-alpha.2] - 2027-01-01

### Before you update

- The first start copies an alpha.1 archive into a new file layout and checks the copy. The earlier file stays unchanged under `Restore points` in the data folder. This needs free space equal to the archive. Alpha.1 cannot open the updated file.
- The Windows app now opens through a private link that changes at each start. Use its Start menu entry or tray icon. Bookmarks to `http://127.0.0.1:4378` only work in the browser it last opened. For another browser, right-click the tray icon and choose **Copy private link**.

### Added

- Scan prints with a phone on trusted home Wi-Fi. Send up to 25 prints ahead while the computer reviews them in order. Fronts can be sent alone.
- Crop and straighten phone scans, adjust the four corners by hand, and turn sideways prints upright from a clear face or the last saved turn.
- Enhance with five automatic presets, seven manual adjustments and a before and after view. **Edit a copy** starts again from the saved original.
- Compare original and restored colors, and browse a family timeline by decade, year or person.
- Review a batch of files one print at a time.
- Save filtered prints to a checked folder or a ZIP for any photo viewer.
- Download a checked backup of the whole archive, and restore one after a review. Each restore first makes a safety copy. Both check for free space before they start and say how much they need.
- Preview prints in Trash, restore one or all of them, and empty it after confirming the exact contents. Deleted photos are overwritten in the archive file.
- Step through prints with Next and Previous, and use the browser’s Back button and bookmarks.
- Select several prints to set a date, add a note or move them to Trash together.
- **Edit photo** changes the crop, rotation or colors of a saved print without making a copy, and carries on from the last edit. It asks before replacing a scan that cannot be made again from the original.
- Exported fronts carry the title, names, notes and date inside the file.
- Use folder years as dates, and crop automatically, while importing a folder.
- Import Epson FastFoto folders with the original, its enhanced copy and the back together. The enhanced copy is never replaced without asking.
- Replace a wrong back on a saved print.
- Container image for ARM64 computers alongside x86-64.
- Lock for the Windows app, so other accounts and programs on the same PC cannot read the archive through the local address. Set `PIXLBOX_ACCESS` to use the same lock with Node or Docker.

### Changed

- One **Add prints** button offers phone scanning, photos and folder import. Trash moved to the top of the archive.
- Photos are stored apart from titles, dates and names, so large archives open much faster.
- Search ignores accents, also in the names of people.
- Save, Delete and Enhance stay within reach while editing, and leaving a changed draft asks first.

### Fixed

- A folder import recognizes a photo that was already saved by hand, including in archives from alpha.1. Saving the same photo twice on purpose still works.
- A folder import gives a reason for each skipped file, names the file that failed and waits if PixlBox stops.
- When PixlBox is not running, the page says so and keeps your changes.
- A busy port, an unwritable data folder or a damaged archive file is explained in one sentence.
- A link to PixlBox on a website shows an explanation instead of raw data. The archive still does not open that way.
- `docker stop` closes the archive right away instead of waiting to be killed.
- Updating the Windows app removes the earlier version's interface files.

### Known limits

- The Windows installer is unsigned unless the release notes say otherwise. Windows may warn about an unknown publisher.
- The phone page loads over local HTTP. Use it on a private home network only. See [Security and privacy](SECURITY.md#phone-scanning).
- Checked cloth can cause a wrong crop, and a print that fills little of the photo is not cropped.
- The archive file is not encrypted. Phones, network drives and the Immich export have had little testing on real devices.

## [0.1.0-alpha.1] - 2026-12-31

### Added

- First public alpha. Save both sides of a print with its title, date and notes, import paired folders, restore faded colors, convert negatives, name faces locally, move prints to Trash and export to Immich.
- Optional handwriting transcription with a local Ollama model or your own OpenAI key.
- Node ZIP, unsigned Windows installer and x86-64 container image.

[0.1.0-alpha.4]: https://github.com/adamk1973/PixlBox-Community/releases/tag/v0.1.0-alpha.4
[0.1.0-alpha.3]: https://github.com/adamk1973/PixlBox-Community/releases/tag/v0.1.0-alpha.3
[0.1.0-alpha.2]: https://github.com/adamk1973/PixlBox-Community/releases/tag/v0.1.0-alpha.2
[0.1.0-alpha.1]: https://github.com/adamk1973/PixlBox-Community/releases/tag/v0.1.0-alpha.1
