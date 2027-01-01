param([switch]$Extract)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$version=(Get-Content -Raw -LiteralPath payload\package.json | ConvertFrom-Json).version
if ($version -cnotmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') {throw 'Invalid release version'}
$argsNSIS=@('/V2',"/DVERSION=$version")
if ($Extract) {
    $argsNSIS+='/DEXTRACT_UNINSTALLER'
} elseif (!(Test-Path -LiteralPath Uninstall.exe -PathType Leaf)) {throw 'Missing uninstaller'}
& "${env:ProgramFiles(x86)}\NSIS\makensis.exe" @argsNSIS installer.nsi
if ($LASTEXITCODE) {throw 'NSIS build failed'}
if ($Extract) {
    if (!(Test-Path -LiteralPath Uninstall.exe -PathType Leaf)) {throw 'NSIS did not export Uninstall.exe'}
    Remove-Item -LiteralPath "$PSScriptRoot\bootstrap.exe"
}
