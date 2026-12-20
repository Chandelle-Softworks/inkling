# Makes Inkling's self-signed code-signing certificate ONCE, trusts it on this PC, and saves it as the repo secrets the apps workflow signs with.
# Run in an ADMIN PowerShell from the repo folder (trusting needs admin; the secrets need the GitHub CLI signed in: gh auth login).
# Every PC that installs Inkling needs Inkling.cer in Local Machine > Trusted People (this script does it here).
$ErrorActionPreference = "Stop"
$subject = "CN=Chandelle Softworks"   # must equal the sideload Publisher in .github/workflows/apps.yml (Pack the MSIX bundles)
$pw = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
$c = New-SelfSignedCertificate -Type Custom -Subject $subject -KeyUsage DigitalSignature -FriendlyName "Inkling code signing" -NotAfter (Get-Date).AddYears(5) `
  -CertStoreLocation Cert:\CurrentUser\My -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
$pfx = Join-Path $env:TEMP "inkling.pfx"
Export-PfxCertificate -Cert $c -FilePath $pfx -Password (ConvertTo-SecureString $pw -AsPlainText -Force) | Out-Null
Export-Certificate -Cert $c -FilePath .\Inkling.cer | Out-Null
Import-Certificate -FilePath .\Inkling.cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
[Convert]::ToBase64String([IO.File]::ReadAllBytes($pfx)) | gh secret set WINDOWS_PFX_BASE64 -R Chandelle-Softworks/inkling
$pw | gh secret set WINDOWS_PFX_PASSWORD -R Chandelle-Softworks/inkling
Remove-Item $pfx
Write-Host "Done: certificate trusted on this PC, secrets saved. Inkling.cer is here for your other PCs (install it to Local Machine > Trusted People)."
