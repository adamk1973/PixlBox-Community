# Contributing to PixlBox Community Edition

Start with the [setup guide](README.md). For bugs, include your PixlBox version, operating system, browser, installation method and steps with a sample print. Report sensitive issues [privately](SECURITY.md).

Use a separate test archive. Run `npm ci`, `npm test`, `npm run build`, `npx playwright install chromium` and `npm run test:ui` from the source directory. The tests use temporary data, public photographs and mock transcription providers. Docker persistence is checked in GitHub Actions.

Be kind to each other. See the [code of conduct](CODE_OF_CONDUCT.md). Add changes people will notice to the [changelog](CHANGELOG.md).

Keep changes focused. Include tests for changed behavior and check keyboard and phone layouts for interface changes. Preserve original files, local-only defaults and explicit review of suggested names and handwriting.

Submit code you can share under the [MIT license](LICENSE). Document the source, license and notices for third-party material. Never commit personal photographs, real archive data, API keys or environment files.
