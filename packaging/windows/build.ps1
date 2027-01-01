# Run on a clean Windows checkout after npm ci and npm run build.
param([switch]$Prepare, [switch]$Store)
$ErrorActionPreference = 'Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location -LiteralPath $PSScriptRoot
New-Item -ItemType Directory -Path payload | Out-Null
Copy-Item -LiteralPath "$root\dist" -Destination payload -Recurse
foreach($file in 'server.js','access.js','package.json','backup.js','backup-service.js','phone-service.js','storage.js','worker.js','LICENSE','BRANDING.md','SECURITY.md'){
    Copy-Item -LiteralPath "$root\$file" -Destination payload
}
Copy-Item -LiteralPath desktop.js -Destination payload
$node=(Get-Command node.exe).Source
if ((node -p process.arch) -ne 'x64') {throw 'Node x64 required'}
Copy-Item -LiteralPath $node -Destination payload
$version=node --version
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$version/LICENSE" -OutFile payload\NODE-LICENSE.txt
$productVersion=(Get-Content -Raw payload\package.json | ConvertFrom-Json).version
if ($productVersion -cnotmatch '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') {throw 'Invalid release version'}
$numericVersion=($productVersion -split '-')[0]+'.0'
$metadata=Join-Path ([IO.Path]::GetTempPath()) ("PixlBox-"+[guid]::NewGuid()+".cs")
try {
    @"
using System.Reflection;
[assembly: AssemblyProduct("PixlBox Community")]
[assembly: AssemblyCompany("K2 AI Solutions, LLC")]
[assembly: AssemblyTitle("PixlBox Community Launcher")]
[assembly: AssemblyFileVersion("$numericVersion")]
[assembly: AssemblyInformationalVersion("$productVersion")]
"@ | Set-Content -LiteralPath $metadata -Encoding utf8
    $variant=if ($Store) {'/define:STORE'} else {'/define:DESKTOP'}
    & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo $variant /target:winexe /platform:x64 /win32icon:PixlBox.ico /out:payload\PixlBox.exe /reference:System.Windows.Forms.dll /reference:System.Drawing.dll Launcher.cs $metadata
    if ($LASTEXITCODE) {throw 'Failed to compile launcher'}
} finally { Remove-Item -LiteralPath $metadata -ErrorAction SilentlyContinue }
if ($Store) {return}
$base=(Resolve-Path payload).Path
$lines=foreach($item in Get-ChildItem -LiteralPath $base -File -Recurse) {
    'Delete "$INSTDIR\' + $item.FullName.Substring($base.Length+1) + '"'
}
$lines+=foreach($item in Get-ChildItem -LiteralPath $base -Directory -Recurse | Sort-Object FullName -Descending) {
    'RMDir "$INSTDIR\' + $item.FullName.Substring($base.Length+1) + '"'
}
$lines | Set-Content -Encoding utf8 remove-files.nsh
& "$PSScriptRoot\assemble.ps1" -Extract
if (!$Prepare) { & "$PSScriptRoot\assemble.ps1" }
