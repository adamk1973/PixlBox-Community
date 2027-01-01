# Record the SHA-256 of the finished installer beside it.
$ErrorActionPreference='Stop'
$version=(Get-Content -Raw "$PSScriptRoot\..\..\package.json" | ConvertFrom-Json).version
$file=Get-Item -LiteralPath (Join-Path $PSScriptRoot "PixlBox-Community-$version-Setup-x64.exe")
$hash=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $($file.Name)" | Set-Content -Encoding ascii (Join-Path $PSScriptRoot 'SHA256SUMS.txt')
