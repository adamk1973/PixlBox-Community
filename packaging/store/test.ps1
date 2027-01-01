# Exercise the actual unpacked launcher and database on a disposable runner.
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {throw 'Use a disposable GitHub-hosted runner'}
$exe="$PSScriptRoot\output\unpacked\PixlBox.exe"
$db="$env:USERPROFILE\PixlBox Community\Data\pixlbox.sqlite"
$root='http://127.0.0.1:4379'
$url="$root/api/prints"
# The launcher makes its own key unless it starts with --no-browser and finds this one.
$env:PIXLBOX_TEST_KEY=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')
if ((Test-Path $db) -or (Get-NetTCPConnection -LocalPort 4379 -ErrorAction SilentlyContinue)) {throw 'Expected an empty profile and a free port'}
$id=[guid]::NewGuid().ToString()
$samples="$PSScriptRoot\..\..\public"
$file=Get-Item "$samples\place.jpg"
foreach ($pass in 1,2) {
    $app=Start-Process -FilePath $exe -ArgumentList '--no-browser' -WindowStyle Hidden -PassThru
    try {
        foreach ($i in 1..40) {
            if ($app.HasExited) {throw 'Launcher stopped unexpectedly'}
            try { $null=Invoke-WebRequest "$root/open?key=$env:PIXLBOX_TEST_KEY" -SessionVariable session -TimeoutSec 5; $null=Invoke-RestMethod $url -WebSession $session -TimeoutSec 5; break }
            catch { if ($i -eq 40) {throw}; Start-Sleep -Milliseconds 500 }
        }
        $locked=Invoke-WebRequest $url -SkipHttpErrorCheck -TimeoutSec 5
        if ($locked.StatusCode -ne 401) {throw 'The archive answered without its private link'}
        if (!(Test-Path $db)) {throw 'Archive in wrong folder'}
        if ($pass -eq 1) {
            $result=Invoke-RestMethod -Method Post -Uri $url -WebSession $session -Headers @{'X-PixlBox'='1'} -Form @{id=$id;title='Colorado';taken='1940';notes='Sample';original=$file;scan=(Get-Item "$samples\outing.jpg");thumb=(Get-Item "$samples\cover.jpg")}
            if ($result.id -ne $id) {throw 'Save failed'}
        } else {
            $copy="$env:RUNNER_TEMP\store-original.jpg"
            Invoke-WebRequest "$url/$id/original" -WebSession $session -OutFile $copy
            if ((Get-FileHash $file).Hash -ne (Get-FileHash $copy).Hash) {throw 'Recovered original mismatch'}
        }
    } finally {
        $stop=Start-Process -FilePath $exe -ArgumentList '--quit' -WindowStyle Hidden -Wait -PassThru
        if ($stop.ExitCode -ne 0 -or !$app.WaitForExit(15000) -or $app.ExitCode -ne 0) {throw 'Shutdown failed'}
    }
}
Write-Output 'Unpacked launcher saved a print, restarted and recovered the original byte for byte.'
