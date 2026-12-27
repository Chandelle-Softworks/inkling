# Inkling apps

Built by `.github/workflows/apps.yml` (Actions tab > apps > Run workflow, or push a `vX.Y.Z` tag to attach them to a release).

## Windows (`inkling-windows` artifact)
`Inkling.msixbundle` (x64 and arm64 in one file) + `Inkling.cer` + `INSTALL.txt`. `apps/desktop` is a small Tauri app (Rust, `src-tauri/`) that shows the
offline page (`dist-offline/Markup.html`, copied to `app/index.html`) in the WebView2 built into Windows, with "Open with > Inkling" for pictures (handed to
the page as `window.inklingDesktop.file`, see `src/desktop.ts`) and clipboard access. The MSIX also declares a Share sheet target
(`windows.shareTarget`, image files and bitmap data): "Share > Inkling" opens the shared picture the same way (see `shared_picture` in `src-tauri/src/main.rs`). The workflow builds `Inkling.exe` with `tauri build --no-bundle` and
packs the MSIX itself from `msix/AppxManifest.xml` + `build/appx/` with the Windows SDK's makeappx. Self-signed: trust `Inkling.cer` once
(Local Machine > Trusted People), then double-click the `.msixbundle`.
It also lives in the tray (`src-tauri/src/watch.rs`, started at sign-in by the MSIX startup task): each new snip in the Screenshots folder (or, if picked in
the tray menu, each picture copied to the clipboard) gets a "Mark it up with Inkling" notification; clicking it opens the snip. Copy text uses Windows' own OCR.
Run `scripts/make-windows-cert.ps1` once (admin PowerShell) so every build is signed with the same certificate; until then each build makes a throwaway one,
which has to be trusted again.

**Automatic updates:** each release also carries `Inkling.appinstaller` (at `releases/latest/download/Inkling.appinstaller`). `Install Inkling.cmd` installs through it,
so Windows checks for a newer release every time Inkling starts (and in the background) and updates it by itself. This needs the same certificate on every
release (the `WINDOWS_PFX_BASE64` / `WINDOWS_PFX_PASSWORD` secrets), or Windows refuses the update. An install made straight from the `.msixbundle` doesn't
auto-update: run `Install Inkling.cmd` once more to switch it over. Store installs update through the Store.

**Android updates:** the app asks GitHub for the latest release when it starts (`src/update.tsx`) and, if it's newer, shows "Inkling X is out" with an
Update button that downloads the new APK; Android installs it over the old one (same signing key required: set the keystore secrets below).

## Microsoft Store (`inkling-store` artifact)
`Inkling-Store.msixbundle`, unsigned, with the identity Partner Center reserved for **Inkling: Picture Markup** (Store ID 9NG9W03TG538):
Name `ChandelleSoftworks.InklingPictureMarkup`, Publisher `CN=F2EC5F72-C3AF-4EB9-B470-65A19D9625F7`, PublisherDisplayName `Chandelle Softworks`.
The Start menu shows plain "Inkling". Upload it in Partner Center > the product > a new submission > Packages; the Store signs it.

**Automatic submission:** on a version tag, apps.yml submits it with the msstore CLI (`msstore publish`, replacing the packages and committing the submission for certification). It skips until these repo secrets exist:
1. Partner Center > Account settings > User management > Microsoft Entra applications: add (or create) an app, role **Manager**, and make a client secret (key) for it.
2. Partner Center > Account settings > Legal info / Organization profile: the Seller ID.
3. `gh secret set AZURE_AD_TENANT_ID`, `AZURE_AD_CLIENT_ID`, `AZURE_AD_CLIENT_SECRET` and `SELLER_ID` on Chandelle-Softworks/inkling.

The first submission (listing, age rating, pricing) has to be finished by hand in Partner Center; after that each tag sends the new bundle. If a draft is open in Partner Center when a tag builds, the submission is skipped (a warning on the run says "Store submission skipped: draft open in Partner Center") so the draft isn't wiped: finish or delete the draft, then re-run the windows job.

## Android (`inkling-android` artifact)
`Inkling.apk`: Capacitor with the page bundled in, so it works offline. Install by opening the APK on the phone (allow installs from that app when asked).
It is also a Share menu target for pictures: after `cap sync`, `node apply-share-target.mjs android` adds the SEND image intent filter to the generated manifest and copies `native/` (MainActivity + the InklingShare plugin) into the generated sources; the plugin hands the shared picture to the page (see `src/share.ts`).
Until a keystore is set, builds use the debug key. To sign with your own (keep the .jks safe: Android only updates an app signed with the same key):

```sh
keytool -genkeypair -v -keystore inkling.jks -alias inkling -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Chandelle Softworks"
base64 -w0 inkling.jks | gh secret set ANDROID_KEYSTORE_BASE64 -R Chandelle-Softworks/inkling
gh secret set ANDROID_KEYSTORE_PASSWORD -R Chandelle-Softworks/inkling
echo inkling | gh secret set ANDROID_KEY_ALIAS -R Chandelle-Softworks/inkling
```
