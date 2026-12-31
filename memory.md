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
