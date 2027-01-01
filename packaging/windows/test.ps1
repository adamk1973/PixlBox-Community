# Only run on a disposable runner with an empty local profile.
param([switch]$Signed)
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {throw 'Use a disposable GitHub-hosted runner'}
$version=(Get-Content -Raw "$PSScriptRoot\..\..\package.json" | ConvertFrom-Json).version
$setup=Join-Path $PSScriptRoot "PixlBox-Community-$version-Setup-x64.exe"
if ($Signed) { & "$PSScriptRoot\verify.ps1" -Paths $setup }
$folder=Join-Path $env:LOCALAPPDATA 'Programs\PixlBox Community'
$data=Join-Path $env:LOCALAPPDATA 'PixlBox Community\Data\pixlbox.sqlite'
if ((Test-Path $folder) -or (Test-Path $data)) {throw 'Expected an empty profile'}
$url='http://127.0.0.1:4378/api/prints'
function Install-PixlBoxTest {
    $setupProcess=Start-Process -FilePath $setup -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    if ($setupProcess.ExitCode -ne 0) {throw 'Setup failed'}
    if ($Signed) { & "$PSScriptRoot\verify.ps1" -Paths @("$folder\PixlBox.exe","$folder\Uninstall.exe") }
    $app=Start-Process -FilePath "$folder\PixlBox.exe" -ArgumentList '--no-browser' -WindowStyle Hidden -PassThru
    foreach ($i in 1..45) {
        if ($app.HasExited) {throw 'Launcher stopped unexpectedly'}
        try {$null=Invoke-RestMethod $url -TimeoutSec 2; return} catch {Start-Sleep -Milliseconds 500}
    }
    throw 'Startup timeout'
}
function Remove-PixlBoxTest {
    $p=Start-Process -FilePath "$folder\Uninstall.exe" -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    if ($p.ExitCode -ne 0 -or (Test-Path "$folder\PixlBox.exe") -or !(Test-Path $data)) {throw 'Uninstall did not preserve the archive'}
}
Install-PixlBoxTest
$file=Get-Item public\place.jpg
$id=[guid]::NewGuid().ToString()
$receipt=Invoke-RestMethod -Method Post -Uri $url -Headers @{'X-PixlBox'='1'} -Form @{id=$id;title='Colorado';taken='1940';notes='Sample';original=$file;scan=(Get-Item public\outing.jpg);thumb=(Get-Item public\cover.jpg)}
if($receipt.id -ne $id){throw 'Save failed'}
Remove-PixlBoxTest
Install-PixlBoxTest
Invoke-WebRequest "$url/$id/original" -OutFile "$env:RUNNER_TEMP\recovered.jpg"
if ((Get-FileHash "$env:RUNNER_TEMP\recovered.jpg").Hash -ne (Get-FileHash $file).Hash) {throw 'Original mismatch'}
Remove-PixlBoxTest
Write-Output 'Installed, saved, removed, reinstalled and recovered the exact original.'
