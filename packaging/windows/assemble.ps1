param([switch]$Extract)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$version=(Get-Content -Raw -LiteralPath payload\package.json | ConvertFrom-Json).version
if ($version -cnotmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') {throw 'Invalid release version'}
$numericVersion=($version -split '-')[0]+'.0'
$argsNSIS=@('/V2',"/DVERSION=$version","/DNUMERIC_VERSION=$numericVersion")
if ($Extract) {
    $argsNSIS+='/DEXTRACT_UNINSTALLER'
} elseif (!(Test-Path -LiteralPath Uninstall.exe -PathType Leaf)) {throw 'Missing uninstaller'}
& "${env:ProgramFiles(x86)}\NSIS\makensis.exe" @argsNSIS installer.nsi
if ($LASTEXITCODE) {throw 'NSIS build failed'}
if ($Extract) {
    if (!(Test-Path -LiteralPath Uninstall.exe -PathType Leaf)) {throw 'NSIS did not export Uninstall.exe'}
    Remove-Item -LiteralPath "$PSScriptRoot\bootstrap.exe"
} else {
    foreach ($file in 'payload\PixlBox.exe','Uninstall.exe',"PixlBox-Community-$version-Setup-x64.exe") {
        $info=(Get-Item -LiteralPath $file).VersionInfo
        if ($info.ProductName -cne 'PixlBox Community' -or $info.ProductVersion -cne $version) {
            throw "Unexpected Windows metadata on $file ($($info.ProductName), $($info.ProductVersion))"
        }
    }
}
