# Microsoft Store package

This is a build target for PixlBox Community on x64 Windows. The Store build opens http://127.0.0.1:4379 in the default browser. The archive only answers a browser opened from the Start menu or tray icon. The tray menu opens the archive or data folder, copies the private link for another browser and stops the launcher. Back up the entire `%USERPROFILE%\PixlBox Community\Data` folder after quitting. The Store build intentionally uses its own folder outside virtualized AppData and a different port from the standalone installer. It does not automatically import standalone archives.

## Rehearse

Use a clean Windows checkout with PowerShell 7, Node 24.15+ x64, .NET Framework 4.x and a Windows SDK with x64 MakeAppx. Run the following once per clean checkout.

```powershell
npm ci
npm test
npm run build
./packaging/store/build.ps1 -Rehearsal
```

The test identity cannot be used for submission. The script packs, validates, extracts and compares files. The manual Microsoft Store package workflow on main also exercises the unpacked launcher and checks original recovery after a restart on a disposable Windows runner. A rehearsal retains no artifact.

## Prepare a candidate

Reserve **PixlBox Community** as an MSIX app. Copy the values from Partner Center's Product identity page into the corresponding Actions repository variables. These are public package identifiers. Never supply credentials.

| Variable | Partner Center field |
| --- | --- |
| STORE_IDENTITY_NAME | Package/Identity/Name |
| STORE_PUBLISHER | Package/Identity/Publisher, including CN= |
| STORE_PUBLISHER_DISPLAY_NAME | Package/Properties/PublisherDisplayName |

Confirm the reserved name exactly matches both manifest display names. Run the workflow on main with rehearsal disabled and a higher four-part Store version ending in .0. The version is tracked separately from the source package version. Download the **store-msix-x64** artifact within seven days. It is visible to users of this public repository. The build does not submit, sign or publish a release.

Before submission test installation, Start activation, saving, restarting, upgrading and removal on an isolated Windows test profile with a test-signed copy. Verify the original files survive. Run the Windows App Certification Kit and review Microsoft's [readiness checklist](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist). Explain runFullTrust, the tray launcher, bundled Node runtime, loopback-only archive, optional transcription and local data retention to reviewers. Keep the submission free and use manual publishing. Store signing covers the certified Store package only.
