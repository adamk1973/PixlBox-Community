# PixlBox Community

## 2026-12-31 | Private alpha

Separate community repository. Selected PixlBox imaging modules, tests, the action hook, brand art and credited sample photographs came from the December 31 hosted source at 03435ce. The new server and editor have independent storage. The hosted site continues separately.

Local tests covered original preservation, front/back pairing, edits, search, a save failure and retry, desktop and 390px browser layouts. AI tests use mocks. The phone checks use browser emulation.

Before public release, select a license and brand terms, review bundled assets, add a recovery path for unwanted prints and verify backups on a second machine. Keep external access disabled pending authentication. No sponsorship account has been configured.

Container verification on GitHub Actions run 53033012459 passed after adding a startup health check. The runner recreated the container and compared the retrieved file with the sample bytes. A separate local restore test opened just a copy of the stopped database and verified both files and the note. Local checks now include 26 Node tests and four desktop/phone browser scenarios including mocked AI failure, retry and editing. Keep trial data separate from family originals.
