# INK-4: Inkling as a Share menu target

**Goal:** In another app, Share > Inkling opens the shared picture in Inkling, ready to mark up — on the web
(installed PWA), Android (APK) and Windows (MSIX). No `src/core` changes: everything plugs into `MarkupApp`'s
existing `initialPicture` prop via `src/main.tsx`, like the hub/desktop hand-offs.

**Branch/PR:** `feat/share-target`, PR #49 (https://github.com/Chandelle-Softworks/inkling/pull/49). State:
implemented; tests, native builds and a Windows share-sheet E2E all pass locally (Josiah, Dec 27: test
locally instead of waiting on CI). The PR's `apps` jobs never started — GitHub reports "your account is
locked due to a billing issue" (run 52061123002). Not merged, not released.

## What changed

- **Web:** `public/manifest.webmanifest` gains `share_target` (POST, `multipart/form-data`, file field `image`,
  `image/*`). `public/sw.js` intercepts the POST, stashes the file in Cache Storage (`inkling-share-v1`,
  key `shared-image` under the scope) and 303-redirects to `./?shared=1` (no picture: plain `./`).
  `src/share.ts` `webSharedPicture()` takes the stash out once and strips the marker. Keep the cache name/key
  in step between `public/sw.js` and `src/share.ts`.
- **Android:** `apps/android/apply-share-target.mjs` runs in `apps.yml` after `cap sync`: it adds the
  SEND/SEND_MULTIPLE `image/*` intent filter to the generated manifest and copies `apps/android/native/`
  (`MainActivity.java`, `InklingSharePlugin.java`) over the generated sources. The plugin answers `getShared()`
  with `{ name, type, data (base64) }` (same shape as the Windows file hand-off) and notifies `shared` when a
  share arrives while the app runs; `src/share.ts` then reloads so the picture becomes the page. Java, not
  Kotlin: the Capacitor 6 template generates a Java activity and applies no Kotlin plugin. `registerPlugin`
  must stay before `super.onCreate`.
- **Windows:** `apps/desktop/msix/AppxManifest.xml` gains `windows.shareTarget` (the six image file types,
  `StorageItems` + `Bitmap`). `shared_picture()` in `apps/desktop/src-tauri/src/main.rs` reads the
  `ShareTarget` activation via `AppInstance.GetActivatedEventArgs()` (same API as `watch.rs`): files keep
  their path, bitmap data is written to a temp PNG. It reports started/data-retrieved/completed (or error) on
  the `ShareOperation`. A share that launches a second process drops the path in
  `%TEMP%/inkling-share-drop.txt` (60 s freshness, consumed once) for the running/tray instance's
  single-instance callback. Needs Windows 10 2004+ for the activation args; older builds simply never get
  share activations (manifest minimum stays 17763).
- `src/main.tsx` start-picture order is now: desktop file → hub `?img=` → share → clipboard (in MarkupApp).
  Added root dependency `@capacitor/core` (JS proxy for the Android plugin only).

## Checks run

- This PC (ULTRA, Windows): `npx vitest run` — 93 passed (14 files; new: `src/share.test.ts`,
  `src/share.sw.test.ts`, `apps/android/apply-share-target.test.mjs`). `npx tsc --noEmit` clean.
  `npm run build` and `npm run build:offline` pass; `dist/manifest.webmanifest` carries `share_target` and
  `dist/sw.js` the POST handler. `npm run build:lib` builds, but its last step uses `cp`, which fails on
  Windows (pre-existing; the repo's scripts assume the Mac).
- Windows, locally (Dec 27, at Josiah's word to test locally instead of waiting on CI): a Rust toolchain was
  already on this PC (`D:\caches\cargo`). `cargo check` failed once — Tauri's setup closure needed `move`
  (fixed in 359f46f) — then passed, and `cargo build --release --target x86_64-pc-windows-msvc` produced
  Inkling.exe. The MSIX was packed with makeappx (the shareTarget manifest validates), signed with a
  throwaway cert and registered via developer mode (`Add-AppxPackage -Register`, no admin needed). E2E:
  Photos > Share listed "Inkling"; picking it opened a second Inkling window, and the share-drop file was
  consumed — the warm share path works end to end. Test package and cert removed afterwards.
- Android, locally: SDK installed to `D:\Android\Sdk`. `cap add android` + `cap sync` +
  `node apply-share-target.mjs android`, then `gradle assembleDebug` — BUILD SUCCESSFUL (the Java plugin
  compiles). `aapt dump xmltree` on the APK shows SEND + SEND_MULTIPLE `image/*` with the "Mark up with
  Inkling" label on MainActivity, and `InklingSharePlugin` is in classes4.dex. (Gradle's own downloads kept
  timing out on this connection; the distribution came down with curl and Gradle ran from `D:\Android`.)

## Not tested

- Android runtime: no device or emulator here, so a real Gallery > Share > Inkling tap is still unproven;
  the manifest, compile and Capacitor plugin contracts are all verified. Same for the installed web PWA's
  share-sheet appearance (unit + service-worker tests cover the logic).
- The Windows arm64 leg and the signed release path ride on CI (`apps.yml`), still billing-locked; the x64
  leg is proven locally as above. Bitmap (non-file) shares on Windows use the same activation code but were
  only exercised via a file share from Photos.
- CLAUDE.md says to run tests on the Mac mini (`ssh mac`); that host name does not resolve from this PC, so
  tests ran locally on Windows instead.

## Next

Merge PR #49 (local checks stand in for the billing-locked CI, per Josiah, Dec 27), then a version tag
release ships it. After a release, device-verify Android Gallery > Share > Inkling and the installed web
app in an Android share sheet.
