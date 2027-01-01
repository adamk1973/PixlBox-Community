# Code signing policy

**The current PixlBox Community Windows alpha is unsigned.** K2 AI Solutions, LLC is seeking free code signing through SignPath Foundation. No certificate has been granted. Until then, the build uploads `windows-x64-unsigned-VERSION` after the same installation tests, and each release states that its installer is unsigned. Check the release notes and the downloaded file's Digital Signatures tab before relying on a signature.

## Scope and responsibilities

This policy covers the MIT-licensed Community project. The separately hosted PixlBox Cloud service is outside the signing request. The project owner [adamk1973](https://github.com/adamk1973) is the committer, reviewer of outside contributions and release approver. Anyone with signing or commit access must use multi-factor authentication on GitHub and SignPath. Changes from outside the trusted team require review before merging.

Build release binaries from the public source on GitHub-hosted runners. Review the source revision, build and file list before each manual signing approval. Restrict signatures to the project's launcher, uninstaller and installer. Do not re-sign Node.js or other third-party binaries. Reject a release if the expected product name, version, publisher, timestamp, signature or installation checks fail. Report concerns through [Security and privacy](SECURITY.md).

## Proposed signing provider

If the Foundation accepts this project, releases that use its certificate will carry this credit:

> Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

The certificate would identify SignPath Foundation as publisher. The project remains maintained by K2 AI Solutions, LLC. We will identify signed versions in their individual release notes.

## Privacy

Read the [Community privacy policy](SECURITY.md#community-privacy-policy) for local storage, optional transcription and third-party processing. Signing requests are for software built from the public repository. Never submit a user's archive, private photographs, settings or credentials.
