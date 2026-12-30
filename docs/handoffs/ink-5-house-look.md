# INK-5 · Inkling house style

## Goal and decision

Apply navy and mint from the individual A preview (INK-N4) and check the ribbon, status bar and bundled DM Sans in both themes on Windows, Android and the web. Keep the embedded bar and dock modes. The owner reviews the screenshots before a merge. Merging to main publishes the site. No release authorized.

## Branch and implementation

[Draft PR #51](https://github.com/Chandelle-Softworks/inkling/pull/51) targets main from `ink-5/house-look`. The branch started at 1a4e15c (1.4.0). At resume the PR, local and remote branch matched f44d0c9. Pushed d44a80f and confirmed the PR head. Nothing merged, deployed, released or installed.

- `src/core/Ribbon.tsx` groups Image, Edit, Markup and Export. It measures the commands, including optional host actions, before using tabs. `MarkupApp.tsx`, `MarkupEditor.tsx`, `app.css` and `editor.css` handle compact mode, the collapsible ribbon, window controls, live tool and image data, and zoom. In compact mode, the title identifies an opened file so the footer can still display its dimensions.
- `src/base.css` contains the selected light and dark tokens. `index.html` matches browser chrome to the title strip. `apps/android/native/MainActivity.java` follows configuration changes for the Android system bars and WebView. Capacitor generates a DayNight activity theme and `apply-share-target.mjs` copies this activity after sync. The navy launch backgrounds and frameless Tauri window already matched.
- DM Sans Latin variable WOFF2 and its OFL are in `src/fonts/` (Fontsource 6.0.1). Check the hosted, offline, Android and library outputs. Tests in `src/core/MarkupApp.test.tsx` cover compact mode, view-only controls, collapse and status.

## Local verification on Dec 30

The code under review is d44a80f. Subsequent commits change this handoff only. Work ran on ULTRA in available gaps, with outputs and caches on D: and one worker. After another check started partway through the initial suite, the suite and type check were repeated in clear slots. Interrupted browser runs were repeated. During the first type check a gross working-set sample including repeated shared pages reached 12.03 GB (5.12 GB private) as the process exited. The clean repeats peaked at 9.2 GB and 9.52 GB gross respectively.

- `node node_modules/typescript/bin/tsc --noEmit` passed. `node node_modules/vitest/vitest.mjs run --maxWorkers=1 --no-file-parallelism` passed all 99 tests in 14 files.
- `npm run build`, `npm run build:offline` and `npm run build:lib` passed. The hosted, inline, library and merged Android assets matched the source WOFF2 and OFL bytes.
- Hosted output in headless Chromium passed light and dark at 1280 × 740 and 360 × 740 with touch. Checked widths 320, 360, 420, 680, 1000, 1120 and 1280. The ribbon used tabs at 1000 and one row at 1120. Verified local font, computed colors, collapse, pinned drawers, drawing, text, arrows, sticker initials, undo/redo, Fit and zoom, PNG clipboard and saved PNG dimensions and changed pixels. The first fixture had a uniform top edge that the normal image trim removed. The final lighthouse fixture has a varied sky and retained all 1008 × 462 pixels.
- Windows passed both themes at 1280 × 800 in a hidden Windows WebView2 host using the actual offline page, a fresh profile per theme, a test file handoff and a stand-in for the desktop window API. Verified the title controls render, palette, font, edit sequence, pins, status and zoom. Isolated Cargo attempts were stopped when other jobs started. No packaged Tauri run, host window actions, OS clipboard or native save dialog test. The running desktop app was left alone.
- Android passed `vite build --base ./ --outDir apps/android/www --emptyOutDir`, `cap add android`, `cap sync android`, `node apply-share-target.mjs android` and Gradle 8.2.1 `--offline --no-daemon --max-workers=1 :app:compileDebugJavaWithJavac :app:mergeDebugAssets` (41 tasks). Gradle warned about flatDir repositories and SDK XML versions. Both themes using the synced assets passed the same touch exercise in Chromium. The two captures matched the phone-width web screenshots byte for byte.
- No device connected. The restart hold remains in effect. The owner accepted compile and phone-width checks for this review. Live Android system bars, WebView theme switching, keyboard, touch, sharing, clipboard and Downloads still need a device pass. No installer or APK was produced.

## Evidence and next action

All six INK-5 attachments were downloaded again and matched the local PNGs. See `ink-5-windows-{light,dark}.png`, `ink-5-web-{light,dark}.png` and `ink-5-mobile-web-{light,dark}.png`. Local scratch on ULTRA is `D:\Temp\ink-5-2a4364a6` with `verify`, `logs`, `shots`, `exercise.cjs` and `webview.ps1`. Review the screenshots on INK-5 before authorizing publication. Keep PR #51 open and unmerged. No release.
