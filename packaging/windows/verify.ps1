param([Parameter(Mandatory)][string[]]$Paths)
$ErrorActionPreference='Stop'
if ([string]::IsNullOrWhiteSpace($env:WINDOWS_PUBLISHER)) {throw 'Expected publisher missing'}
foreach ($path in $Paths) {
    $signature=Get-AuthenticodeSignature -LiteralPath $path
    if ($signature.Status -ne 'Valid' -or $signature.SignatureType -ne 'Authenticode' -or !$signature.TimeStamperCertificate) {
        throw "Expected a valid timestamped Authenticode signature on $path. Status $($signature.Status)"
    }
    $name=$signature.SignerCertificate.GetNameInfo('SimpleName',$false)
    if ($name -cne $env:WINDOWS_PUBLISHER) {throw "Unexpected publisher on $path"}
    Write-Output "Verified $path signed by $name with a timestamp."
}
