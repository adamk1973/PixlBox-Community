# Security and privacy

PixlBox Community Edition is an early release for one trusted computer. Keep the default loopback binding. There is no login, and anyone who can access the local service can read and modify the archive. Avoid public ports, tunnels and shared machines.

Keep the live database on a local disk. Protect the data folder, backups and exports. The database is unencrypted and may contain full-resolution originals, handwritten notes, face measurements, names and prints in Trash. Retain separate copies of irreplaceable files.

Face matching runs in the browser. Each handwriting provider is optional. Requesting a transcription sends a preview to the selected provider. Check that Ollama is configured for local use if you need offline operation.

## Community privacy policy

The local edition has no usage analytics and does not sync with PixlBox Cloud. It processes scans and faces on your computer. Your browser talks to the local service. You decide whether to export files or request transcription. Only use a storage destination and provider you trust.

Optional transcription sends a preview of the back of a print to your chosen provider. With OpenAI, see [API data controls](https://platform.openai.com/docs/guides/your-data). For Ollama, see [local and cloud processing](https://docs.ollama.com/faq). Using a cloud model can send data off your computer. You can leave both providers disabled. Uninstalling the Windows app keeps your archive in your user profile.

## Report a problem

For a potential security issue, email info@k2aisolutionsllc.com with the affected version, operating system, setup method, impact and steps using synthetic data. Avoid posting sensitive details on the public issue tracker. Never include API keys, private photos, database files, face measurements or identifiable family information.

Use [GitHub issues](https://github.com/adamk1973/PixlBox-Community/issues) for general bugs and feature requests. Reproduce problems with a supplied public sample when possible.
