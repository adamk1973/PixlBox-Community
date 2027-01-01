# Security and privacy

PixlBox Community Edition is an early release for one trusted computer. Keep the default loopback binding. There are no user accounts. Avoid public ports, tunnels and shared machines.

The local address is shared by every account and program on a computer. The Windows app therefore locks the archive with a random key that changes at each start. Its tray icon and Start menu entry open your browser through a private link that carries the key, and the browser keeps it in a cookie that page scripts cannot read. **Copy private link** in the tray menu unlocks another browser. Treat that link like a password while PixlBox is running. Browsers share cookies between all sites on `127.0.0.1`, so another local web app you open in the same browser could receive it. Anything running under your own Windows account can still read the archive file directly. Separate Windows accounts are not a full security boundary either, because another account that runs a program on PixlBox’s address while PixlBox is closed could interfere with the browser page later.

Node and Docker start without this lock, so anyone who can reach the local service can read and change the archive. To turn it on, set `PIXLBOX_ACCESS` to a random value of 32 to 200 letters, digits, `-` or `_`, then open `http://127.0.0.1:4377/open?key=` followed by that value once in each browser. With Docker, set the variable on the host and add `-e PIXLBOX_ACCESS` before the image name.

```sh
export PIXLBOX_ACCESS="$(openssl rand -hex 32)"
docker run -d --name pixlbox --restart unless-stopped --read-only --cap-drop ALL -p 127.0.0.1:4377:4377 -v pixlbox-data:/data -e PIXLBOX_ACCESS ghcr.io/adamk1973/pixlbox-community:0.1.0-alpha.2
echo "http://127.0.0.1:4377/open?key=$PIXLBOX_ACCESS"
```

Keep the live database on a local disk. Protect the data folder, backups and exports. The database is unencrypted and may contain full-resolution originals, handwritten notes, face measurements, names and prints in Trash. Retain separate copies of irreplaceable files.

Face matching runs in the browser. Each handwriting provider is optional. Requesting a transcription sends a preview to the selected provider. Check that Ollama is configured for local use if you need offline operation.

## Community privacy policy

The local edition has no usage analytics and does not sync with PixlBox Cloud. It processes scans and faces on your computer. Your browser talks to the local service. You decide whether to export files or request transcription. Only use a storage destination and provider you trust.

Optional transcription sends a preview of the back of a print to your chosen provider. With OpenAI, see [API data controls](https://platform.openai.com/docs/guides/your-data). For Ollama, see [local and cloud processing](https://docs.ollama.com/faq). Using a cloud model can send data off your computer. You can leave both providers disabled. Uninstalling the Windows app keeps your archive in your user profile.

## Phone scanning

The archive stays on loopback. Only **Show QR code** starts a separate, temporary receiver on the chosen private IPv4 address. It serves the phone scanner and accepts one paired phone for uploads. It has no access to the archive database, backups, transcription services or API keys. Up to 25 pending prints are held in memory until saved, removed or the session closes. The phone page keeps each sent photo until the PC reports it saved or removed. The QR link is private. Keep it out of screenshots. The phone keeps short-lived pairing material in the current tab’s session storage.

During phone review and **Edit a copy**, the browser looks for faces to decide which way is up. This runs on the PC with the bundled model. It does not identify anyone and nothing from it is saved. Naming people still starts only when you choose **Find faces locally**.

The browser encrypts the photo pair with ChaCha20-Poly1305 using a random key from the QR fragment. That key is not sent in HTTP requests. The scanner page itself loads over local HTTP without server authentication. Anyone able to actively change network traffic could replace the page or interfere with status messages. Use only a trusted private home network. Check the saved print on the PC before deleting any source files. Do not open the archive port, disable a firewall, use public Wi-Fi, or forward the receiver through a router. **Finish session** closes the listener. An unpaired code expires in ten minutes, a paired session after one hour without a print being sent, saved or removed, and an abandoned desktop session after two minutes without a heartbeat.

Emptying Trash overwrites the deleted photos in the archive file. Backups, restore points and the file kept from before an archive update still contain them. If PixlBox stops unexpectedly during a backup, the next start removes the private temporary copy it left behind.

Only restore a backup you trust. Restoring replaces the archive after a review and creates a local safety copy, including private data. Protect that copy as carefully as the live archive.

## Report a problem

For a potential security issue, email info@k2aisolutionsllc.com with the affected version, operating system, setup method, impact and steps using synthetic data. Avoid posting sensitive details on the public issue tracker. Never include API keys, private photos, database files, face measurements or identifiable family information.

Use [GitHub issues](https://github.com/adamk1973/PixlBox-Community/issues) for general bugs and feature requests. Reproduce problems with a supplied public sample when possible.
