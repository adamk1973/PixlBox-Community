# Run on a clean Windows checkout after npm ci and npm run build.
$ErrorActionPreference = 'Stop'
$root=(Resolve-Path "$PSScriptRoot\..\..").Path
Set-Location -LiteralPath $PSScriptRoot
New-Item -ItemType Directory -Path payload | Out-Null
Copy-Item -LiteralPath "$root\dist" -Destination payload -Recurse
foreach($file in 'server.js','package.json','backup.js','LICENSE','BRANDING.md','SECURITY.md'){
    Copy-Item -LiteralPath "$root\$file" -Destination payload
}
Copy-Item -LiteralPath desktop.js -Destination payload
$node=(Get-Command node.exe).Source
if ((node -p process.arch) -ne 'x64') {throw 'Node x64 required'}
Copy-Item -LiteralPath $node -Destination payload
$version=node --version
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$version/LICENSE" -OutFile payload\NODE-LICENSE.txt
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /win32icon:PixlBox.ico /out:payload\PixlBox.exe /reference:System.Windows.Forms.dll /reference:System.Drawing.dll Launcher.cs
if ($LASTEXITCODE) {throw 'Failed to compile launcher'}
$base=(Resolve-Path payload).Path
$lines=foreach($item in Get-ChildItem -LiteralPath $base -File -Recurse) {
    'Delete "$INSTDIR\' + $item.FullName.Substring($base.Length+1) + '"'
}
$lines+=foreach($item in Get-ChildItem -LiteralPath $base -Directory -Recurse | Sort-Object FullName -Descending) {
    'RMDir "$INSTDIR\' + $item.FullName.Substring($base.Length+1) + '"'
}
$lines | Set-Content -Encoding utf8 remove-files.nsh
& "${env:ProgramFiles(x86)}\NSIS\makensis.exe" /V2 installer.nsi
if ($LASTEXITCODE) {throw 'Failed to build installer'}
