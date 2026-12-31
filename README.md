# PixlBox Community Edition

Keep a photograph with the handwriting on its back. Add a date, names and a story, then search them in a private archive on your computer.

**Private development preview.** Try copies of prints first. This edition has its own database and never connects to a hosted PixlBox account. It currently supports a single trusted computer.

![Local print archive with three historical photographs](preview.png)

## Start with Docker Compose 2.20.2 or newer

From the project folder run

```sh
docker compose up --wait --build
```

Open [PixlBox on this computer](http://127.0.0.1:4377). Use `docker compose down` to stop it. The named volume `archive` holds the database between runs. Removing the volume deletes your archive.

## Start with Node.js

Use Node.js 24.15 or newer. From the project folder run

```sh
npm ci
npm run build
npm start
```

Open [the local archive](http://127.0.0.1:4377). Press Ctrl+C to stop. The default location is `data/pixlbox.sqlite`. Set `PIXLBOX_DATA` to a private directory on a local disk to change it. Docker and Node have separate default archives.

## Save a print

1. Select **Add your first print** or try the sample from the Library of Congress. You can cancel before saving.
2. Check the preview. Auto crop detects the edge of a print. Turn it off for the full frame. Choose rotation, faded color restoration or negative conversion before saving.
3. Add the back now or reopen the saved print and attach it later. Review the images and enter a title, date and notes.
4. Save. Reopen the print to download its unmodified originals or the edited front as a JPEG. Search matches title, date and notes.

Choose JPEG, PNG or WebP files up to 32 MiB and 64 megapixels each. A saved original or back cannot be replaced in this preview. Keep separate originals. Move unwanted prints to Trash from Print details. Both sides stay together. Select a print in Trash to restore it. Items there remain on disk until restored, with no automatic purge.

## Import a folder or mounted NAS share

Choose **Import**, then select a folder on your computer, mapped drive or mounted NAS. Desktop Edge or Chrome supports whole folders. You can also select multiple files. This copies images into local storage. Allow room for originals, scans and thumbnails. Keep the live database on a local disk.

- Keep pairs in the same folder. Use `pic_front.jpg` with `pic_back.jpg`, `pic_a.jpg` with `pic_b.jpg`, or `pic.jpg` with `pic_b.jpg`. Suffixes are case insensitive. Check filenames before importing. Ambiguous groups and lone backs are skipped.
- The preview lists up to 100 matching rows. The total covers the entire selection. All accepted rows are included when you click **Import prints**. Split very large collections into smaller batches.
- Prints save one at a time with natural color and full framing. Pause after the current print or retry failed files. Reselecting a folder skips identical fronts previously saved by batch import. A conflicting back needs review. Single-print saves are separate.
- A NAS is a file source and backup destination. There is no live index, shared database or remote login.

## Find people locally

Open a saved print, expand **People on this print** and select **Find faces locally**. Type names or review suggested matches from other saved prints. **Save changes** keeps named examples in the archive. Clear a name and save to remove its example. Names are searchable.

Scans are analyzed in the browser using the bundled models. The app stores names, face positions and measurements for confirmed examples in SQLite. They are also in backups. Only use this on photos you have permission to process. A match can be wrong, and the detector can miss faces. There is no automatic naming or bulk face processing.

## Export for Immich

On desktop Edge or Chrome, filter the archive first if needed. Open **Export for Immich** and choose a private local or mounted destination. A fresh folder contains one JPEG per edited front and the original back when present. The filenames share a print identifier. A companion `.xmp` file for each side includes title, free-text date, confirmed names and notes as a description. This preserves approximate dates without inventing a capture timestamp. Face measurements are excluded. Backs may have embedded metadata.

Mount the completed folder read-only in Immich and scan it as an [external library](https://docs.immich.app/guides/external-library/). See [XMP sidecar support](https://docs.immich.app/features/xmp-sidecars/). The export is a snapshot. Immich sees separate files. Automatic stacking and two-way synchronization are outside this preview. For an interrupted export, inspect the partial folder before trying again.

## Optional handwriting transcription

The archive works offline after installation. Both providers are disabled by default. Each request requires a separate click. A failed provider never causes automatic fallback.

### Local Ollama

Install a [vision model](https://docs.ollama.com/capabilities/vision) locally in Ollama. Enable local-only operation with `OLLAMA_NO_CLOUD=1` on the Ollama server, restart it and set `PIXLBOX_OLLAMA_MODEL` to an installed model name in the PixlBox server environment. Restart PixlBox. Select **Read with Ollama** on a print with a back. Review the text before appending it.

Node contacts the host loopback address on port 11434. Compose uses `host.docker.internal` on the same port. For Docker, the host service needs to be reachable from the container. Prefer running via Node when Ollama only listens on the host loopback. Keep Ollama off public networks. No API key is passed to Ollama.

### OpenAI

For OpenAI transcription only, set `PIXLBOX_OPENAI_API_KEY` in the server environment before starting Node, or use a private untracked Compose .env file with that variable. Restart the service. Keep credentials out of the browser, builds, logs and Git.

With a back attached, **Send preview to OpenAI** submits a JPEG preview of that side, up to 1200 pixels on its longest edge, to the OpenAI Responses API using gpt-5.4-mini and store set to false. The image can contain sensitive family details. Provider terms and API charges apply. Read the suggestion, append it to notes if useful and correct mistakes before saving. Remove the key and restart to turn this off. Tests use a mock provider.

## Storage and backups

Only run this preview on a trusted machine. There is no account or login. Local users and programs with access to this service or its database can read photos and notes. Keep the default loopback port binding. Do not expose it through a public port, reverse proxy or shared network. The SQLite file is unencrypted. Use disk encryption and restrict access to your backups.

For a running Node archive, use `npm run backup -- "path-to-private-backup-folder"`. A local SQLite snapshot passes an integrity check before copying. The command compares the destination bytes before naming the file `pixlbox.sqlite`. It creates a new dated subdirectory each time. A failed copy may leave a partial file. Reserve enough local space for the temporary snapshot. A private mapped NAS drive also works as the destination.

For a manual file copy, stop the server before copying the database. For Node, copy the entire data directory to a separate backup location. For Docker, use these commands from the project folder, with a new backup filename each time.

```sh
docker compose stop
docker compose cp pixlbox:/data/pixlbox.sqlite ./pixlbox-backup.sqlite
docker compose start
```

To check a backup, copy it to an empty local directory as `pixlbox.sqlite`. Start Node with `PIXLBOX_DATA` pointing there and a different `PORT`, then open a print and compare both downloads. Never overwrite a working archive to test a backup.

## Development

Run `npm test` for image processing, persistence, conflict and provider tests. For browser coverage run `npm run build`, `npx playwright install chromium`, then `npm run test:ui`. Tests use temporary archives and public sample photographs.

This is an early conversion. Live network access, Immich synchronization and hosted archive migration remain future work.

## Credits and release status

See [photograph credits](public/credits.txt), [Interior](public/INTERIOR-LICENSE.txt), [glur](public/GLUR-LICENSE.txt) and [dependency notices](public/DEPENDENCY-LICENSES.txt). The face runtime and weights come from [@vladmandic/face-api 1.7.15](https://www.npmjs.com/package/@vladmandic/face-api/v/1.7.15). Retain the [original MIT notice](public/models/LICENSE-face-api-original.txt), [fork MIT notice](public/models/LICENSE-face-api-vladmandic.txt) and [TensorFlow.js Apache license](public/models/LICENSE-apache-2.0.txt). The PixlBox name and artwork belong to the existing product. A public code license has not been selected yet.
