# Use a clean Windows checkout. Never point this at an installed application.
param(
    [switch]$Rehearsal,
    [string]$Version = '1.0.0.0',
    [string]$MakeAppx
)
$ErrorActionPreference='Stop'
if ($Version -cnotmatch '^[1-9]\d{0,4}\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.0$' -or
    ($Version.Split('.') | Where-Object { [int]$_ -gt 65535 })) {throw 'Use a Store version such as 1.0.1.0'}
[xml]$manifest=Get-Content "$PSScriptRoot\AppxManifest.xml" -Raw
$identity=$manifest.Package.Identity
$identity.Version=$Version
$label='REHEARSAL'
if (!$Rehearsal) {
    if ($env:STORE_IDENTITY_NAME -notmatch '^[a-z0-9.-]{3,50}$' -or
        $env:STORE_PUBLISHER -notmatch '^CN=.+' -or
        [string]::IsNullOrWhiteSpace($env:STORE_PUBLISHER_DISPLAY_NAME) -or
        "$env:STORE_IDENTITY_NAME $env:STORE_PUBLISHER $env:STORE_PUBLISHER_DISPLAY_NAME" -match 'Rehearsal') {
        throw 'Supply all three Product identity values from Partner Center or use -Rehearsal'
    }
    $identity.Name=$env:STORE_IDENTITY_NAME
    $identity.Publisher=$env:STORE_PUBLISHER
    $manifest.Package.Properties.PublisherDisplayName=$env:STORE_PUBLISHER_DISPLAY_NAME
    $label='Store'
}
if (!$MakeAppx) {
    $kits=(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots').KitsRoot10
    $MakeAppx=(Get-ChildItem "$kits\bin\10.*\x64\makeappx.exe" |
        Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1).FullName
}
if (!$MakeAppx -or (Get-AuthenticodeSignature -LiteralPath $MakeAppx).Status -ne 'Valid') {throw 'Install Microsoft Windows SDK x64 MakeAppx'}
$payload=Join-Path $PSScriptRoot '..\windows\payload'
$out=Join-Path $PSScriptRoot 'output'
$package=Join-Path $out "PixlBox-Community-$label-$Version-x64.msix"
New-Item -ItemType Directory -Path $out | Out-Null
Push-Location
try { & "$PSScriptRoot\..\windows\build.ps1" -Store }
finally { Pop-Location }
$manifest.Save("$payload\AppxManifest.xml")
New-Item -ItemType Directory -Path "$payload\Assets" | Out-Null
Add-Type -AssemblyName System.Drawing
$logo=[System.Drawing.Image]::FromFile("$PSScriptRoot\PixlBox.png")
try {
    foreach ($asset in @{StoreLogo=50;Square44=44;Square150=150}.GetEnumerator()) {
        $image=[System.Drawing.Bitmap]::new($logo,$asset.Value,$asset.Value)
        try { $image.Save("$payload\Assets\$($asset.Key).png",[System.Drawing.Imaging.ImageFormat]::Png) }
        finally { $image.Dispose() }
    }
} finally { $logo.Dispose() }
& $MakeAppx pack /d $payload /p $package /h SHA256 /o
if ($LASTEXITCODE) {throw 'MSIX validation failed'}
& $MakeAppx unpack /p $package /d "$out\unpacked" /o
if ($LASTEXITCODE) {throw 'Cannot unpack MSIX'}
foreach ($file in Get-ChildItem $payload -File -Recurse) {
    $path=[IO.Path]::GetRelativePath($payload,$file.FullName)
    if ($path -match '(^|[\\/])(\.env.*|.*\.sqlite.*|.*\.db|.*\.pfx|.*\.key|Uninstall\.exe)$') {throw "Unexpected file $path"}
    if ((Get-FileHash $file.FullName).Hash -ne (Get-FileHash "$out\unpacked\$path").Hash) {throw "Mismatch $path"}
}
Get-FileHash $package
