# Windows releases

The [Windows installer workflow](https://github.com/adamk1973/PixlBox-Community/actions/workflows/windows.yml) runs for a version change in package.json on main. It also accepts a manual run on main and is called by the Release workflow. Every run exercises the two-pass NSIS build, rejects an unsigned launcher and tests uninstall, reinstall and original recovery. A manual **rehearsal** stops there and keeps no download.

The repository variable `SIGNPATH_ORGANIZATION_ID` decides what the other runs produce.

- **Not set, as today.** The tested installer and its SHA-256 are uploaded as **windows-x64-unsigned-VERSION**. Nothing is signed. Never describe this file as signed.
- **Set.** The steps below sign and verify it as **windows-x64-signed-VERSION**. An incomplete signing configuration fails the run. It never falls back to an unsigned file.

## Publish a release

1. Raise the version in package.json, package-lock.json and START-HERE.txt and complete its section in CHANGELOG.md. Merge to main.
2. Run the [Release workflow](https://github.com/adamk1973/PixlBox-Community/actions/workflows/release.yml) on main. It refuses a version whose tag, release or image already exists. It repeats the checks and tests the Windows installer, the Node ZIP and the container image on x86-64 and ARM64. It prepares a **draft** pre-release at the tested commit with one SHA256SUMS.txt. The tag and container stay unpublished. Record the Release run ID.
3. Download the files from the draft, compare their SHA-256 and try the installer on a clean Windows PC. After approval, publish the draft on the Releases page to create the tag.
4. Within 30 days of the build, run **Publish tested container** on the published version tag with the recorded Release run ID. It verifies the commit, workflow and release digest before pushing the tested image. Verify both architectures on the registry. If the artifact expires, prepare a new version.

If only the last job fails, choose **Re-run failed jobs**. If a later check shows a problem, raise the version and start again. Keep prior releases and checksums intact.

## Signed builds

Only the signing job uses the protected environment and a submitter token. It runs on a fresh runner without npm build scripts. First approve the launcher and uninstaller together in SignPath. After their signatures are verified, approve the assembled installer separately. Each approval has a one-hour timeout. An independent runner checks the publisher, timestamp and signature on the downloaded installer and the two installed executables. It installs, saves a public sample, uninstalls, reinstalls and verifies the recovered bytes.

Use only **windows-x64-signed-VERSION** after all three jobs pass. Intermediate files are for the same workflow run only. Rerun all jobs together if a run fails. Never substitute an intermediate build. Recheck the downloaded setup with Get-AuthenticodeSignature, compare its SHA-256 to SHA256SUMS.txt and check first-run behavior on a clean Windows PC.

## Maintainer setup after Foundation acceptance

The [Code signing policy](../../CODE-SIGNING.md) describes who reviews requests. The Foundation has not yet authorized signing. Rehearsals can run without credentials. There is no paid signing fallback.

1. Enable MFA on GitHub and SignPath. Follow the Foundation's onboarding instructions for [GitHub Actions](https://docs.signpath.io/trusted-build-systems/github). Link the trusted GitHub build system to this repository only. Keep all jobs on GitHub-hosted runners and the environment `windows-signing` restricted to main.
2. With SignPath, configure a manual release approval policy and two ZIP artifact configurations. The **inner** archive must contain only `payload/PixlBox.exe` and `Uninstall.exe`. The **setup** archive must contain only `PixlBox-Community-VERSION-Setup-x64.exe`. Require the exact product name `PixlBox Community` and matching product version from package.json for all three files. Require timestamped Authenticode signatures. Never sign the entire intermediate artifact or third-party executables.
3. Set `SIGNPATH_ORGANIZATION_ID` as a repository variable, last of all, because it turns signing on. Jobs outside the protected environment cannot see that environment's variables. In the protected environment set `SIGNPATH_PROJECT`, `SIGNPATH_POLICY`, `SIGNPATH_INNER_CONFIG`, `SIGNPATH_SETUP_CONFIG` and `WINDOWS_PUBLISHER` using the approved IDs, slugs and certificate simple name. Store `SIGNPATH_API_TOKEN` only as an environment secret for a submitter without approval rights.
4. Run a manual build on main and inspect the origin, version and files for each approval. Check all signatures independently before publishing. Update the public policy, README and release notes to reflect the outcome. Never label a previous unsigned download as signed.
