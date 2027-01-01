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
$root='http://127.0.0.1:4378'
$url="$root/api/prints"
# The launcher makes its own key unless it starts with --no-browser and finds this one.
$env:PIXLBOX_TEST_KEY=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')
$photo=Get-Item public\place.jpg
function Install-PixlBoxTest {
    $setupProcess=Start-Process -FilePath $setup -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    if ($setupProcess.ExitCode -ne 0) {throw 'Setup failed'}
    if ($Signed) { & "$PSScriptRoot\verify.ps1" -Paths @("$folder\PixlBox.exe","$folder\Uninstall.exe") }
    Start-PixlBoxTest
}
function Start-PixlBoxTest {
    $app=Start-Process -FilePath "$folder\PixlBox.exe" -ArgumentList '--no-browser' -WindowStyle Hidden -PassThru
    foreach ($i in 1..45) {
        if ($app.HasExited) {throw 'Launcher stopped unexpectedly'}
        # The page answers first. The archive follows once it is open.
        try {
            $null=Invoke-WebRequest "$root/open?key=$env:PIXLBOX_TEST_KEY" -SessionVariable opened -TimeoutSec 5
            $null=Invoke-RestMethod $url -WebSession $opened -TimeoutSec 5
            break
        }
        catch {if ($i -eq 45) {throw 'Startup timeout'}; Start-Sleep -Milliseconds 500}
    }
    $locked=Invoke-WebRequest $url -SkipHttpErrorCheck -TimeoutSec 5
    if ($locked.StatusCode -ne 401) {throw 'The archive answered without its private link'}
    $script:session=$opened
}
function Save-PrintTest($web) {
    $id=[guid]::NewGuid().ToString()
    $receipt=Invoke-RestMethod -Method Post -Uri $url @web -Headers @{'X-PixlBox'='1'} -Form @{id=$id;title='Colorado';taken='1940';notes='Sample';original=$photo;scan=(Get-Item public\outing.jpg);thumb=(Get-Item public\cover.jpg)}
    if ($receipt.id -ne $id) {throw 'Save failed'}
    $id
}
function Assert-PrintTest($id) {
    $copy="$env:RUNNER_TEMP\recovered.jpg"
    Invoke-WebRequest "$url/$id/original" -WebSession $session -OutFile $copy
    if ((Get-FileHash $copy).Hash -ne (Get-FileHash $photo).Hash) {throw 'Original mismatch'}
}
function Remove-PixlBoxTest {
    $p=Start-Process -FilePath "$folder\Uninstall.exe" -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    if ($p.ExitCode -ne 0 -or (Test-Path "$folder\PixlBox.exe") -or !(Test-Path $data)) {throw 'Uninstall did not preserve the archive'}
}
# Update from the first public release while it is running.
$first="$env:RUNNER_TEMP\alpha.1-setup.exe"
Invoke-WebRequest 'https://github.com/adamk1973/PixlBox-Community/releases/download/v0.1.0-alpha.1/PixlBox-Community-0.1.0-alpha.1-Setup-x64.exe' -OutFile $first
# From SHA256SUMS.txt of that release.
if ((Get-FileHash $first).Hash -ne 'c2fb5b711bf5ae146e3817ed39f0e2ccc57312e61dc972d44c25fdbf402edded') {throw 'Unexpected alpha.1 installer'}
$setupProcess=Start-Process -FilePath $first -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
if ($setupProcess.ExitCode -ne 0) {throw 'Alpha.1 setup failed'}
$null=Start-Process -FilePath "$folder\PixlBox.exe" -ArgumentList '--no-browser' -WindowStyle Hidden -PassThru
foreach ($i in 1..45) {
    try {$null=Invoke-RestMethod $url -TimeoutSec 2; break}
    catch {if ($i -eq 45) {throw 'Alpha.1 startup timeout'}; Start-Sleep -Milliseconds 500}
}
$early=Save-PrintTest @{}
Install-PixlBoxTest
Assert-PrintTest $early
if (!(Test-Path "$(Split-Path $data)\Restore points\Before update *\pixlbox.sqlite")) {throw 'The alpha.1 archive was not kept'}

$id=Save-PrintTest @{WebSession=$session}
Remove-PixlBoxTest
Install-PixlBoxTest
Assert-PrintTest $id

# A second copy on the same archive stops with one sentence.
$env:PIXLBOX_DATA=Split-Path $data
$env:PORT='4390'
$reason="$env:RUNNER_TEMP\second.txt"
$second=Start-Process -FilePath "$folder\node.exe" -ArgumentList 'server.js' -WorkingDirectory $folder -RedirectStandardError $reason -WindowStyle Hidden -PassThru
if (!$second.WaitForExit(30000)) {throw 'A second copy kept running'}
if ((Get-Content -Raw $reason) -notmatch '^PixlBox could not start because another copy') {throw 'A second copy gave no reason'}

# A change cut off halfway is undone at the next start.
$quit=Start-Process -FilePath "$folder\PixlBox.exe" -ArgumentList '--quit' -WindowStyle Hidden -Wait -PassThru
if ($quit.ExitCode -ne 0) {throw 'Quit failed'}
$cut="$env:RUNNER_TEMP\cut.mjs"
@'
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.argv[2]);
db.exec("PRAGMA secure_delete=ON; PRAGMA cache_size=1; BEGIN; DELETE FROM photos; DELETE FROM prints");
process.kill(process.pid, "SIGKILL");
'@ | Set-Content $cut
$null=Start-Process -FilePath "$folder\node.exe" -ArgumentList "`"$cut`" `"$data`"" -WindowStyle Hidden -Wait -PassThru
if (!(Test-Path "$data-journal")) {throw 'Expected an unfinished change'}
Start-PixlBoxTest
Assert-PrintTest $early
Assert-PrintTest $id
Remove-PixlBoxTest
Write-Output 'Updated alpha.1, saved, removed, reinstalled, recovered from a cut-off change and kept every original byte for byte.'
