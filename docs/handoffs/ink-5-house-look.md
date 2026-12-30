# INK-5 · Inkling house style

## Goal and decision

Apply navy and mint from the individual A preview (INK-N4) and check the ribbon, status bar and bundled DM Sans in both themes on Windows, Android and the web. Keep the embedded bar and dock modes. The owner reviews the screenshots before a merge. Merging to main publishes the site. No release authorized.

## Branch and implementation

[Draft PR #51](https://github.com/Chandelle-Softworks/inkling/pull/51) targets main from `ink-5/house-look`. The branch started at 1a4e15c (1.4.0). At resume the PR, local and remote branch matched f44d0c9. Pushed d44a80f and confirmed the PR head. Nothing merged, deployed, released or installed.

- `src/core/Ribbon.tsx` groups Image, Edit, Markup and Export. It measures the commands, including optional host actions, before using tabs. `MarkupApp.tsx`, `MarkupEditor.tsx`, `app.css` and `editor.css` handle compact mode, the collapsible ribbon, window controls, live tool and image data, and zoom. In compact mode, the title identifies an opened file so the footer can still display its dimensions.
- `src/base.css` contains the selected light and dark tokens. `index.html` matches browser chrome to the title strip. `apps/android/native/MainActivity.java` follows configuration changes for the Android system bars and WebView. Capacitor generates a DayNight activity theme and `apply-share-target.mjs` copies this activity after sync. The navy launch backgrounds and frameless Tauri window already matched.
- DM Sans Latin variable WOFF2 and its OFL are in `src/fonts/` (Fontsource 6.0.1). Check the hosted, offline, Android and library outputs. Tests in `src/core/MarkupApp.test.tsx` cover compact mode, view-only controls, collapse and status.

## Verification in progress

The earlier layout passed TypeScript and 29 focused tests before the palette change. The earlier mockups on the task are design previews. No build or runtime result for d44a80f yet.

ULTRA queue on Dec 30: PLN-109 finished. PLN-126 holds the turn, then PLN-127 and PLN-117. Commit and push before any check. Run one check at a time on D: only when at least 8 GB RAM is available, commit below 93%, at least 12 GB free on C: and all concurrent work within the shared 12 GB budget. No emulator, VM or Sandbox before the requested restart. Boot time on resume was Dec 29 at 07:14 local. At 10:12 local commit was 95.49%.

The scratch folder on ULTRA is `D:\Temp\ink-5-2a4364a6`. It holds an isolated source copy under verify, a dependency junction to the earlier D: verification tree, the Android source dependencies, resource probes, preview artwork, a browser exercise script and a separate hidden Tauri test copy without tray or single-instance startup. The installed desktop app is running. Do not launch a normal second window.

Next run TypeScript, Vitest (one worker), hosted, offline, library and native checks in sequence. Verify the actual images exported, local font, status, pins, stickers, text, copy, collapse and zoom in each available runtime. Attach light and dark screenshots and document untested paths. Leave the task on Review and the PR unmerged.
