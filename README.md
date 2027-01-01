# PixlBox Community Edition

[![Community checks](https://github.com/adamk1973/PixlBox-Community/actions/workflows/check.yml/badge.svg)](https://github.com/adamk1973/PixlBox-Community/actions/workflows/check.yml) [![License MIT](https://img.shields.io/badge/license-MIT-674ba0)](LICENSE)

Keep the handwriting on the back of an old photograph with the picture on the front. Scan a stack of prints with your phone, restore faded colors, name the people you recognize and search your family archive on your own computer.

**Free and open source (MIT) · Public alpha · One trusted computer · No account or API key required**

![Print archive showing the Import button and a stack of historical photos](preview.png)

## Two ways to use PixlBox

| | PixlBox Community (this project) | [PixlBox Cloud](https://pixlbox.app) |
|---|---|---|
| Cost | Free and open source | Starts with 100 MB free. Larger paid plans are coming soon |
| Your photos live | On your own computer | In your private hosted library |
| Sign in | None | Your account, on your phone and computer |
| Scan with a phone | On your home Wi-Fi | Anywhere you sign in |
| Backups | You make them | Save copies to your computer when you like |
| Finding people | Optional face matching that runs on your computer | Mark and name people by hand |

The two are separate. They do not sync, and Community never contacts Cloud. You can start with either one and export your photos at any time.

[Download for Windows x64](https://github.com/adamk1973/PixlBox-Community/releases/download/v0.1.0-alpha.2/PixlBox-Community-0.1.0-alpha.2-Setup-x64.exe) · [Docker image](#docker-linux) · [Node ZIP](https://github.com/adamk1973/PixlBox-Community/releases/download/v0.1.0-alpha.2/PixlBox-Community-0.1.0-alpha.2.zip) · [Release notes](https://github.com/adamk1973/PixlBox-Community/releases/tag/v0.1.0-alpha.2) · [PixlBox Cloud](https://pixlbox.app) · [Report an issue](https://github.com/adamk1973/PixlBox-Community/issues)

The Windows alpha is **unsigned**, so Windows may show an unknown publisher warning. See the [code signing policy](CODE-SIGNING.md) and [privacy and security](SECURITY.md) notes.

## Choose an installation

Use one installation per archive. Each option stores its own local database. Keep the original scans and a separate backup.

### Windows x64

[Download for Windows x64](https://github.com/adamk1973/PixlBox-Community/releases/download/v0.1.0-alpha.2/PixlBox-Community-0.1.0-alpha.2-Setup-x64.exe) and run Setup. This alpha is **unsigned**. Windows may show an unknown publisher warning. [Compare the SHA-256 checksum](https://github.com/adamk1973/PixlBox-Community/releases/download/v0.1.0-alpha.2/SHA256SUMS.txt) before installing. Node.js is included.

Open **PixlBox Community** from Start and choose **Try a sample print**. Your browser opens through a private link that changes at each start, so other accounts on the PC cannot open your archive. Always open PixlBox from Start or its tray icon. To use a different browser, right-click the tray icon and choose **Copy private link**. To stop the app, right-click its tray icon and choose **Quit PixlBox**. After quitting, back up the whole `%LOCALAPPDATA%\PixlBox Community\Data` folder. Uninstalling leaves this folder in place.

### Docker (Linux)

Run this command on the computer where you will use PixlBox. The image supports x86-64 and ARM64.

```sh
docker run -d --name pixlbox --restart unless-stopped --read-only --cap-drop ALL -p 127.0.0.1:4377:4377 -v pixlbox-data:/data ghcr.io/adamk1973/pixlbox-community:0.1.0-alpha.2
```

Open [the local archive](http://127.0.0.1:4377) on the Docker host. Use `docker stop pixlbox` and `docker start pixlbox` to stop and restart. Keep the named volume `pixlbox-data` and back it up while stopped. Leave the loopback address in place. Anyone who can use this computer can open the archive. To require a private link, see `PIXLBOX_ACCESS` in [Security and privacy](SECURITY.md).

For an offline transfer to an x86-64 computer, download the [image archive](https://github.com/adamk1973/PixlBox-Community/releases/download/v0.1.0-alpha.2/PixlBox-Community-0.1.0-alpha.2-linux-amd64.tar.gz), check its SHA-256 and run `docker load -i PixlBox-Community-0.1.0-alpha.2-linux-amd64.tar.gz` before the command above.

### Portable ZIP with Node.js

1. Install [Node.js](https://nodejs.org/) 24.15 or newer. Download and extract the ready-to-run ZIP above into a new writable folder.
2. Open a terminal in the extracted folder containing `server.js` and run `node server.js`. The ZIP already includes the built interface.
3. Enter `http://127.0.0.1:4377` in your browser and choose **Try a sample print**. Press Ctrl+C in the terminal to stop the app.

Use copies of prints while testing this alpha. Node and Docker start without a login. Keep PixlBox on your own computer and back up the unencrypted archive. This edition has its own database and does not connect to your hosted PixlBox account. Read the [security and privacy notes](SECURITY.md).

## Run from source

Download [the current source](https://github.com/adamk1973/PixlBox-Community/archive/refs/heads/main.zip) and extract it, or clone the main branch with Git.

```sh
git clone --branch main --depth 1 https://github.com/adamk1973/PixlBox-Community.git
cd PixlBox-Community
```

### Docker Compose

With Docker and a recent Compose v2 installed, run the following in the source folder.

```sh
docker compose up --wait --build
```

Enter `http://127.0.0.1:4377` in the browser on the Docker host. Use `docker compose down` to stop it. The named volume `archive` keeps the database between runs. Removing the volume deletes your archive.

### Node.js

With Node.js 24.15 or newer, run the following in the source folder.

```sh
npm ci
npm run build
npm start
```

Enter `http://127.0.0.1:4377` in your browser. Press Ctrl+C to stop. The default Node archive location is `data/pixlbox.sqlite` under the working directory. Set `PIXLBOX_DATA` to a private directory on a local disk to change it. Docker and Node have separate default archives.

## Save a print

1. Choose **Scan with phone**, **Choose photos** or **Import a folder**. To look around first, choose **Try a sample print** from the Library of Congress. Once you have prints, the same choices are under **Add prints**. You can cancel before saving.
2. Check the preview. Choose **Auto crop** to use a detected outline, **Adjust crop** to position the four corners yourself or **Full photo** to undo a crop. In Adjust crop, drag the handles or use the arrow keys. Shift and an arrow move a corner farther. Choose rotation, faded color restoration or negative conversion before saving.
3. Add the back now or reopen the saved print and attach it later. Review the images and enter a title, date and notes.
4. Save. Reopen the print to download its unmodified originals or the edited front as a JPEG. Search matches title, date, notes and names, with or without accents.

Choose JPEG, PNG or WebP files up to 32 MiB and 64 megapixels each. A saved original cannot be replaced. If you attached the wrong back, open the print, choose **Replace back** and save. Keep separate originals.

## Browse and change prints

- Open a print and use **Next** and **Previous**, or the left and right arrow keys, to move through the prints you filtered. Your browser’s Back button returns to the archive.
- **Edit photo** changes the crop, rotation or colors of a saved print. PixlBox remembers how each scan was made, so you can carry on from your last crop, preset and sliders. It works from the untouched original. Named faces follow the change. PixlBox tells you before saving if a new crop would cut one out.
- Some scans cannot be made again from the original, such as a FastFoto corrected copy. **Rotate** turns those as they are. If you change their crop or colors, PixlBox asks before it replaces the saved scan. **Edit a copy** keeps both.
- **Select** marks several prints at once. Set one date, add the same note or move them to Trash. If a print was changed elsewhere, only that print is skipped and you can retry it.
- Dates can be written the way you remember them. “Summer ’82” appears under 1982 in the timeline.

## Review and empty Trash

In **Print details**, choose **Delete → Move to Trash**. Both sides stay together in your local archive, even after restarting PixlBox. Open **Trash** at the top of the archive and select a print to preview it. **Close** leaves it there. **Restore** returns it to the archive. **Restore all** returns everything in Trash. Search first to restore only the prints that match.

Prints stay in Trash until you act. To remove all of them, clear any search, select **Empty Trash**, check the count and confirm **Delete forever**. This permanently removes the originals, scans, backs, notes and face data for those prints. PixlBox overwrites the deleted photos and returns the space to your disk in the background. You can keep working. Separate files, exports and backups are unaffected.

## Scan with a phone

Use the Windows or local Node source build on a trusted private home network. The container keeps its existing local-only port mapping and supports file review. The phone receiver is disabled in Docker.

1. Use your home Wi-Fi on your phone. The PC can use Wi-Fi or a cable to the same router. Choose **Scan with phone → Show QR code** on the PC. PixlBox suggests a connection automatically. If you have several connections, **Change network** lets you choose another one.
2. Scan the code with the phone’s camera and open the link. Keep the code private. It expires after ten minutes and pairs one phone tab.
3. Lay the print on a contrasting surface in even light and leave a little space around all four sides. Tap **Take photo**, then **Send to PC**. A front is enough. For handwriting on the reverse, tap **Add back** before sending. **Choose from photos** lets you use an existing photo instead. Keep both pages open.
4. On **Review print**, choose **Enhance** beside **Save & next** to adjust the front. Check the title and date. Choose **Save & next**. You do not need to wait between prints. Keep photographing and sending, and up to 25 prints line up on the PC in order. The phone shows how many are waiting and how many are saved.
5. Select **Finish session** on the computer. The upload receiver stops, and PixlBox asks first if prints are still waiting. A paired session stays open while you send or review prints and ends after an hour without either. It also expires if the desktop page stops checking in for two minutes, so keep the PC awake.

For phone scans, the PC applies light enhancement to the front and straightens a detected print when the outline is large enough and clear of the frame edges. Review the result before saving. If the full photo appears, use **Adjust crop** to mark the four corners. PixlBox turns a sideways print upright when it finds a clear face. For other prints, **Rotate** turns the print a quarter turn and the next print photographed the same way follows. Plain or lightly grained surfaces work best. Avoid checked cloth and keep the print large in the frame. In **Enhance**, choose **Natural** to turn off light enhancement. Original files are preserved. Existing PC files start at full size with natural colors.

To discard a bad shot before sending, tap **Delete** on the phone. After sending, use **Delete** at the top left of **Review print** on the computer. Confirm **Delete scan** to clear both sides and continue scanning. This leaves your camera roll alone. For a saved print, **Delete → Move to Trash** lets you restore it later.

If the connection drops, leave the photo open, check Wi-Fi and keep the same PC scan session open. Tap **Send to PC** again. PixlBox checks the previous transfer before retrying. Only a successful save on the PC counts as a saved print. Waiting prints are held in memory, so keep the phone page open until all of them are saved. If the PC goes away first, the phone page offers the photos it still holds for download.

To try again after saving, open a print and choose **Edit a copy** on its front. Start with a saved print that has no pending edits. The new draft uses the original front, date, notes and back. **Save copy** adds another print to the archive. Face labels stay with the first print because cropping changes their positions.

If the phone cannot connect, check that both devices are on the same private network and can reach each other. Guest Wi-Fi, VPNs and local firewalls can prevent this. Do not disable security controls or forward a router port. Instead, transfer files to the PC and use **Add prints**. Camera behavior depends on the phone. For HEIC photos, choose JPEG in camera settings or convert a copy first. Phone pairing uses local HTTP to deliver the scanner page. See the [network limitations](SECURITY.md#phone-scanning) before use.

## Review files continuously

Choose **Add prints → Choose photos**. Select one or more fronts. Use **Save & next** to advance or **Delete → Delete scan** to skip a print. Your source files stay on your computer. To end a file batch early, check **Finish after this print** and use the same save button. Only carry the date forward when the next print shares it. From a single new print, check **Add another after saving** to continue with a batch. For a whole folder with paired filenames use the regular import instead.

## Compare colors and explore the timeline

Open **Enhance** on the computer. **Automatic** shows all five presets. Choose **Light enhance** for a little more contrast and detail, **Restore faded colors** for faded prints, or **Natural** for the original colors. Use **Color negative** or **B&W negative** for film. Compare **Before** and **After**, then choose **Done** to return to the draft.

For more control, choose **Manual**. Adjust brightness, contrast, shadows, highlights, saturation, warmth and sharpness on top of the selected preset. Switching presets keeps your adjustments. **Reset sliders** leaves only the preset. **Cancel** discards changes made since opening Enhance. The usual save button stores the scan and preserves your original.

For a saved print, use **Edit photo → Enhance** for the same controls, or **Edit a copy** to leave the saved scan alone. **Compare colors** previews a restoration next to the original and downloads a separate JPEG. It never changes the saved scan.

Choose **Timeline** in a populated archive. Filter by decade, year or a person whose name you have saved. A date such as “Summer 1968” belongs to 1968. A decade alone stays approximate. Prints without a date and those without a single clear decade remain available. Open a print to edit its details and return to the same filters.

## Import a folder or mounted NAS share

Choose **Add prints → Import a folder**, then select a folder on your computer, mapped drive or mounted NAS. Desktop Edge or Chrome supports whole folders. You can also select multiple files. This copies images into local storage. Allow room for originals, scans and thumbnails. Keep the live database on a local disk.

- Keep pairs in the same folder. Use `pic_front.jpg` with `pic_back.jpg`, `pic_a.jpg` with `pic_b.jpg`, or `pic.jpg` with `pic_b.jpg`. Epson FastFoto folders work as they are. `pic.jpg` is kept as the original, its color-corrected `pic_a.jpg` becomes the edited scan and `pic_b.jpg` is the back. PixlBox never replaces that corrected scan without asking. **Choose photos** does not pair files. Suffixes are case insensitive. Check filenames before importing. Ambiguous groups and lone backs are skipped. Convert HEIC and TIFF files to JPEG first. **Skipped items** gives the reason for each file.
- The preview lists up to 100 matching rows. The total covers the entire selection. All accepted rows are included when you click **Import prints**. Split very large collections into smaller batches.
- **Use folder years as dates** fills in a date when a folder name contains a year, such as `1962 Lake`. Years in file names are ignored. **Crop and straighten automatically** helps with prints that were photographed or scanned with a border around them.
- Prints save one at a time with natural color. Pause after the current print or retry failed files. If PixlBox stops, the import waits until you start it again and choose **Retry remaining**. Fronts that are already in the archive are skipped, including prints you saved by hand. A conflicting back needs review.
- A NAS is a file source and backup destination. There is no live index, shared database or remote login.

## Find people locally

Open a saved print, expand **People on this print** and select **Find faces locally**. Type names or review suggested matches from other saved prints. **Save changes** keeps named examples in the archive. Clear a name and save to remove its example. Names are searchable.

Scans are analyzed in the browser using the bundled models. The app stores names, face positions and measurements for confirmed examples in SQLite. They are also in backups. Only use this on photos you have permission to process. A match can be wrong, and the detector can miss faces. You can always type names in **Notes**, where search finds them. There is no automatic naming or bulk face processing.

## Save to computer

Choose **Save to computer** below the archive filters. The count shows which prints will be included. Filter first to export just those matches. In Edge or Chrome, **Choose folder** creates a new dated folder and reads the files back to verify them. **Download ZIP** creates the same layout for extraction in your file manager. A browser can start a ZIP download without knowing whether it finished.

- Open **Photos** to browse edited fronts and any matching backs. Each pair shares a number and title.
- **Originals** keeps the front files unchanged. **Photo notes.txt** includes titles, dates, names and notes.
- The edited fronts also carry the title, names, notes and date inside the file, where many photo apps can read them. Approximate dates are kept as text.
- Keep the folder private. Photos may include camera metadata. For a full archive with recognition data and Trash, also use **Backups**.

Community stores your archive on your own computer and has no Cloud quota. A folder export leaves the archive in place. Saving on the same disk uses more local space. To free space in PixlBox Cloud, use the separate signed-in Cloud library.

### Advanced export for Immich

On desktop Edge or Chrome, filter the archive first if needed. Open **Save to computer → Advanced options** and choose a private local or mounted destination. A fresh folder contains one JPEG per edited front and the original back when present. The filenames share a print identifier. A companion `.xmp` file for each side includes title, free-text date, confirmed names and notes as a description. This preserves approximate dates without inventing a capture timestamp. Face measurements are excluded. Backs may have embedded metadata.

Mount the completed folder read-only in Immich and scan it as an [external library](https://docs.immich.app/guides/external-library/). See [XMP sidecar support](https://docs.immich.app/features/xmp-sidecars/). The export is a snapshot. Immich sees separate files. Automatic stacking and two-way synchronization are outside this preview. For an interrupted export, inspect the partial folder before trying again.

## Optional handwriting transcription

The archive works offline after installation. Both providers are disabled by default. Each request requires a separate click. A failed provider never causes automatic fallback.

The Windows launcher inherits environment variables from Windows at startup. Quit PixlBox from the tray before restarting it. With the prebuilt Docker image, set the variable on the host and pass its name (for example, `-e PIXLBOX_OPENAI_API_KEY`) before the image name when creating the container. On Linux, add `--add-host=host.docker.internal:host-gateway` for host Ollama access. Keep keys private and out of scripts, screenshots and support requests.

### Local Ollama

Install a [vision model](https://docs.ollama.com/capabilities/vision) locally in Ollama. Enable local-only operation with `OLLAMA_NO_CLOUD=1` on the Ollama server, restart it and set `PIXLBOX_OLLAMA_MODEL` to an installed model name in the PixlBox server environment. Restart PixlBox. Select **Read with Ollama** on a print with a back. Review the text before appending it.

Node contacts the host loopback address on port 11434. The prebuilt image and Compose use `host.docker.internal` on the same port. For Docker, the host service needs to be reachable from the container. Prefer running via Node when Ollama only listens on the host loopback. Keep Ollama off public networks. No API key is passed to Ollama.

### OpenAI

For OpenAI transcription only, set `PIXLBOX_OPENAI_API_KEY` in the server environment before starting Node, or use a private untracked Compose .env file with that variable. Restart the service. Keep credentials out of the browser, builds, logs and Git.

With a back attached, **Send preview to OpenAI** submits a JPEG preview of that side, up to 1200 pixels on its longest edge, to the OpenAI Responses API using gpt-5.4-mini and store set to false. The image can contain sensitive family details. Provider terms and API charges apply. Read the suggestion, append it to notes if useful and correct mistakes before saving. Remove the key and restart to turn this off. Tests use a mock provider.

## Storage and backups

Archives made by alpha.1 or an earlier source build are updated once, the first time a newer PixlBox opens them. Large archives show their progress. PixlBox copies every print into a new file, checks the copy and keeps your earlier file unchanged under `Restore points` in the data folder. This needs free space equal to the archive. Close older copies of PixlBox first, because they cannot open the updated file. After checking your photos and making a backup, you can delete the earlier file.

From the archive choose **Backups → Download backup** for one checked SQLite copy with original files, backs, edited scans, notes, face data and Trash. Confirm the download completed and store the unencrypted file on a separate private drive. Allow space for temporary copies.

To recover, close other archive tabs and finish any scan session. Choose **Backups → Choose backup** and select a trusted PixlBox .sqlite file. Review the counts, then confirm **Replace archive** only if you want to replace the entire current archive. A restore creates a dated safety copy in the data folder under `Restore points`. Choose that copy through the same dialog to undo a restore. Reopen a print and check both sides afterward.

Only run this preview on a trusted machine. Programs running under your own account can read the database, and with Node or Docker any local user can open the service unless `PIXLBOX_ACCESS` is set. Keep the default loopback port binding. Do not expose it through a public port, reverse proxy or shared network. The SQLite file is unencrypted. Use disk encryption and restrict access to your backups.

For a running Node archive, use `npm run backup -- "path-to-private-backup-folder"`. A local SQLite snapshot passes an integrity check before copying. The command compares the destination bytes before naming the file `pixlbox.sqlite`. It creates a new dated subdirectory each time. A failed copy may leave a partial file. Reserve enough local space for the temporary snapshot. A private mapped NAS drive also works as the destination.

For a manual file copy, stop the server before copying the database. For Node, copy the entire data directory to a separate backup location. For the prebuilt Docker image, run `docker stop pixlbox`, then `docker cp pixlbox:/data ./pixlbox-backup` to a new private folder and `docker start pixlbox`. For Docker Compose from source, use these commands from the project folder, with a new backup filename each time.

```sh
docker compose stop
docker compose cp pixlbox:/data/pixlbox.sqlite ./pixlbox-backup.sqlite
docker compose start
```

To check a backup, copy it to an empty local directory as `pixlbox.sqlite`. Start Node with `PIXLBOX_DATA` pointing there and a different `PORT`, then open a print and compare both downloads. Never overwrite a working archive to test a backup.

## Development

Run `npm test` for image processing, persistence, conflict and provider tests. For browser coverage run `npm run build`, `npx playwright install chromium`, then `npm run test:ui`. Tests use temporary archives and public sample photographs.

This alpha supports local archives, one-way Immich file exports and optional transcription. Tests cover the exported files and mock provider requests. Live Immich imports, transcription quality, physical phones and large NAS collections still need field testing.

## License and credits

K2 AI Solutions, LLC releases the Community code under the [MIT license](LICENSE). See [PixlBox branding](BRANDING.md) for the separate name and logo guidelines. Contributions are welcome. See [how to contribute](CONTRIBUTING.md).

See [photograph credits](public/credits.txt), [Interior](public/INTERIOR-LICENSE.txt), [glur](public/GLUR-LICENSE.txt) and [dependency notices](public/DEPENDENCY-LICENSES.txt). The face runtime and weights come from [@vladmandic/face-api 1.7.15](https://www.npmjs.com/package/@vladmandic/face-api/v/1.7.15). Retain the [original MIT notice](public/models/LICENSE-face-api-original.txt), [fork MIT notice](public/models/LICENSE-face-api-vladmandic.txt) and [TensorFlow.js Apache license](public/models/LICENSE-apache-2.0.txt).
