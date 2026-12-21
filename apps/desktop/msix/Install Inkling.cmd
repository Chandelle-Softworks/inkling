@echo off
rem Inkling for Windows: trusts Inkling.cer (asks for admin once), then installs Inkling (via Inkling.appinstaller, so it updates itself). Keep this next to the other files.
cd /d "%~dp0"
if not exist "Inkling.cer" ( echo Inkling.cer is missing: keep this file in the same folder as Inkling.cer and Inkling.msixbundle. & pause & exit /b 1 )
echo Step 1 of 2: trusting the Inkling certificate (Windows will ask for permission)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-Command','Import-Certificate -FilePath ''%~dp0Inkling.cer'' -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null'; exit $p.ExitCode"
if errorlevel 1 ( echo Could not trust the certificate. Click Yes when Windows asks for permission, then run this again. & pause & exit /b 1 )
echo Step 2 of 2: installing Inkling...
rem Through Inkling.appinstaller when it's here (and online): Windows then keeps Inkling up to date by itself. Else the bundle beside this file.
set AUTO=0
if exist "Inkling.appinstaller" ( powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-AppxPackage -AppInstallerFile '%~dp0Inkling.appinstaller' -ForceUpdateFromAnyVersion" && set AUTO=1 )
if "%AUTO%"=="0" powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-AppxPackage -Path '%~dp0Inkling.msixbundle' -ForceUpdateFromAnyVersion"
if errorlevel 1 ( echo Install failed: the message above says why. & pause & exit /b 1 )
if "%AUTO%"=="1" ( echo Done! Inkling is in your Start menu, and it will update itself when a new version comes out. ) else ( echo Done! Inkling is in your Start menu. )
pause
