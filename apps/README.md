# Inkling apps

Built by `.github/workflows/apps.yml` (Actions tab > apps > Run workflow, or push a `vX.Y.Z` tag to attach them to a release).

## Windows (`inkling-windows` artifact)
`Inkling.msixbundle` (x64 and arm64 in one file) + `Inkling.cer` + `INSTALL.txt`. `apps/desktop` is a small Tauri app (Rust, `src-tauri/`) that shows the
offline page (`dist-offline/Markup.html`, copied to `app/index.html`) in the WebView2 built into Windows, with "Open with > Inkling" for pictures (handed to
the page as `window.inklingDesktop.file`, see `src/desktop.ts`) and clipboard access. The workflow builds `Inkling.exe` with `tauri build --no-bundle` and
packs the MSIX itself from `msix/AppxManifest.xml` + `build/appx/` with the Windows SDK's makeappx. Self-signed: trust `Inkling.cer` once
(Local Machine > Trusted People), then double-click the `.msixbundle`.
It also lives in the tray (`src-tauri/src/watch.rs`, started at sign-in by the MSIX startup task): each new snip in the Screenshots folder (or, if picked in
the tray menu, each picture copied to the clipboard) gets a "Mark it up with Inkling" notification; clicking it opens the snip. Copy text uses Windows' own OCR.
Run `scripts/make-windows-cert.ps1` once (admin PowerShell) so every build is signed with the same certificate; until then each build makes a throwaway one,
which has to be trusted again.

## Microsoft Store (`inkling-store` artifact)
`Inkling-Store.msixbundle`, unsigned, with the identity Partner Center reserved for **Inkling: Picture Markup** (Store ID 9NG9W03TG538):
Name `ChandelleSoftworks.InklingPictureMarkup`, Publisher `CN=F2EC5F72-C3AF-4EB9-B470-65A19D9625F7`, PublisherDisplayName `Chandelle Softworks`.
The Start menu shows plain "Inkling". Upload it in Partner Center > the product > a new submission > Packages; the Store signs it.

## Android (`inkling-android` artifact)
`Inkling.apk`: Capacitor with the page bundled in, so it works offline. Install by opening the APK on the phone (allow installs from that app when asked).
Until a keystore is set, builds use the debug key. To sign with your own (keep the .jks safe: Android only updates an app signed with the same key):

```sh
keytool -genkeypair -v -keystore inkling.jks -alias inkling -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Chandelle Softworks"
base64 -w0 inkling.jks | gh secret set ANDROID_KEYSTORE_BASE64 -R Chandelle-Softworks/inkling
gh secret set ANDROID_KEYSTORE_PASSWORD -R Chandelle-Softworks/inkling
echo inkling | gh secret set ANDROID_KEY_ALIAS -R Chandelle-Softworks/inkling
```
