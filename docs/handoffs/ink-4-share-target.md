# INK-4: Inkling as a Share menu target

**Goal:** In another app, Share > Inkling opens the shared picture in Inkling, ready to mark up — on the web
(installed PWA), Android (APK) and Windows (MSIX). No `src/core` changes: everything plugs into `MarkupApp`'s
existing `initialPicture` prop via `src/main.tsx`, like the hub/desktop hand-offs.

**Branch/PR:** `feat/share-target`, PR #49 (https://github.com/Chandelle-Softworks/inkling/pull/49). State:
implemented and tests pass locally. The PR's `apps` jobs (windows + android) never started — GitHub reports
"your account is locked due to a billing issue" (run 52061123002) — so the native compiles are still unverified
by CI. Not merged (house rule: merge once checks pass), not released.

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
- Android wiring proven locally without an SDK: `cap add android` + `cap sync` + `node apply-share-target.mjs
  android` on the real Capacitor 6 template — filter lands inside `.MainActivity` (singleTask), Java sources
  copied, no duplicate-class twin. Capacitor plugin APIs checked against the installed
  `@capacitor/android` sources (`Plugin.handleOnNewIntent`, `Bridge.onNewIntent` forwarding).
- Windows Rust signatures checked against the windows 0.62 API docs (`AppInstance`, `ShareOperation`,
  `DataPackageView`).

## Not tested

- No Rust toolchain and no Android SDK on this PC: the Tauri compile, MSIX pack and APK build are verified
  only by the `apps.yml` jobs on the PR. Runtime share behaviour on real devices (share sheet appearance,
  bitmap shares, warm shares) still wants a device pass after a release.
- CLAUDE.md says to run tests on the Mac mini (`ssh mac`); that host name does not resolve from this PC, so
  tests ran locally on Windows instead.

## Next

Once the GitHub billing lock clears, re-run PR #49's checks; merge when `apps` (windows + android) and pages
are green, then a version tag release ships it. Device-verify: Android Gallery > Share > Inkling; Windows
Photos > Share > Inkling; installed web app in an Android share sheet. (Alternative local proof: install
rustup + the MSVC target on a dev PC and `cargo check` in `apps/desktop/src-tauri`, and build the APK with
an Android SDK — neither exists on the PC that wrote this.)
