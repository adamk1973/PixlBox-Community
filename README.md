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

Choose JPEG, PNG or WebP files up to 32 MiB and 64 megapixels each. A saved original or back cannot be replaced in this preview. Keep separate originals. There is no delete action yet.

## Optional handwriting transcription

Everything above works offline after installation. For transcription only, set `PIXLBOX_OPENAI_API_KEY` in the server environment before starting Node, or use a private untracked Compose .env file with that variable. Restart the service. Keep credentials out of the browser, builds, logs and Git.

With a back attached, **Send preview to OpenAI** submits a JPEG preview of that side, up to 1200 pixels on its longest edge, to the OpenAI Responses API using gpt-5.4-mini and store set to false. The image can contain sensitive family details. Provider terms and API charges apply. Read the suggestion, append it to notes if useful and correct mistakes before saving. Remove the key and restart to turn this off. Tests use a mock provider.

## Storage and backups

Only run this preview on a trusted machine. There is no account or login. Local users and programs with access to this service or its database can read photos and notes. Keep the default loopback port binding. Do not expose it through a public port, reverse proxy or shared network. The SQLite file is unencrypted. Use disk encryption and restrict access to your backups.

Stop the server before copying the database. For Node, copy the entire data directory to a separate backup location. For Docker, use these commands from the project folder, with a new backup filename each time.

```sh
docker compose stop
docker compose cp pixlbox:/data/pixlbox.sqlite ./pixlbox-backup.sqlite
docker compose start
```

To check a backup, copy it to an empty local directory as `pixlbox.sqlite`. Start Node with `PIXLBOX_DATA` pointing there and a different `PORT`, then open a print and compare both downloads. Never overwrite a working archive to test a backup.

## Development

Run `npm test` for image processing, persistence, conflict and provider tests. For browser coverage run `npm run build`, `npx playwright install chromium`, then `npm run test:ui`. Tests use temporary archives and public sample photographs.

This is an early conversion. Bulk import, network access, Immich integration, local models and hosted archive migration remain future work.

## Credits and release status

See [photograph credits](public/credits.txt), [Interior](public/INTERIOR-LICENSE.txt), [glur](public/GLUR-LICENSE.txt) and [dependency notices](public/DEPENDENCY-LICENSES.txt). The PixlBox name and artwork belong to the existing product. A public code license has not been selected yet.
