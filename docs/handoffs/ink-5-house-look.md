# INK-5 · Inkling house style

## Goal

Apply the owner’s Inkling palette, a collapsible ribbon, a status bar and local DM Sans. Check light and dark on Windows, Android and the web. Preserve the frameless desktop window and embedded editor controls.

## Current state

Branch `ink-5/house-look` starts at `1a4e15c` (1.4.0). Implementation commit `9dd6cf1` was pushed and the remote head was confirmed with `git ls-remote origin refs/heads/ink-5/house-look`. [Draft PR #51](https://github.com/Chandelle-Softworks/inkling/pull/51) is open. Nothing merged, deployed, released or installed.

- Three mockups are attached to INK-5. Use the individual A (navy and mint), B (plum and apricot) and C (pine and honey) sheets. Disregard the earlier two-option sheet. The palette decision will arrive as a task note. The existing base colors remain untouched pending that decision.
- `src/core/MarkupApp.tsx` and `src/main.tsx` provide the title strip, file name, host commands and export actions. `src/core/Ribbon.tsx` measures whether the commands fit a single row, including optional host actions. HS-N5 permits tabs only on overflow.
- `src/core/MarkupEditor.tsx`, `app.css` and `editor.css` connect existing tools and zoom to the ribbon and footer. View-only mode leaves out editing. The standalone canvas no longer reserves space for a floating dock. Embedded editors keep the bar and dock options.
- DM Sans Latin variable WOFF2 and its OFL are in `src/fonts/` (Fontsource 6.0.1). `src/base.css`, `index.html`, the offline and library Vite configs and `package.json` handle local delivery. Check that the license is present in all three outputs.
- `src/core/MarkupApp.test.tsx` covers grouping, compact mode, collapse, view-only actions and status.

## Checks and blockers

- `git ls-remote origin refs/heads/main` matched local main at the start. No existing INK-5 branch or open PR was found.
- Verified the font package against the registry SHA-512 integrity value. Rendered the three static mockups in headless Edge, visually reviewed both modes at 1120 and 360 px and verified the planner attachments. These are design previews only.
- `git diff --check` passed. `git diff --cached --check` found a trailing space in the upstream OFL. Removed that space and the check passed.
- Available physical memory reached 7.6 GB, below the 8 GB stop point. A later preflight measured 7.2 GB and stopped before TypeScript started. Both stops were logged on INK-5.
- Once resources recovered, the isolated D: copy passed `node node_modules/typescript/bin/tsc --noEmit` and `node node_modules/vitest/vitest.mjs run src/core/MarkupApp.test.tsx src/core/selfcontained.test.ts --maxWorkers=1 --no-file-parallelism` (29 tests in 2 files). Preflight held the full suite due to CPU and memory pressure. No app build, runtime platform checks or installer yet.
- The verification copy is at `D:\Temp\ink-5-951dc781\verify`. Refresh its sources from this branch before checks. The three mockup PNGs and their preview source are in its parent directory.

## Resume

1. Read the latest INK-5 notes and checklist, verify the branch and PR, and wait for the palette decision before doing color work. Check title, canvas surround, two-tone icons, controls, status and native surfaces in both themes.
2. Check host resources and concurrent jobs before work. Keep output, temporary files, npm and Gradle caches and test browsers on D:. Use one build at a time. Stop builds and update INK-5 below 4 GB free on C: or 8 GB free physical RAM. No emulator, VM or Sandbox until after the requested PC restart.
3. In a D: copy run `npx tsc --noEmit`, `npm test -- --maxWorkers=1 --no-file-parallelism`, `npm run build`, `npm run build:offline` and `npm run build:lib` sequentially. Check the actual web, Windows and Android UIs in both themes, including narrow widths, drawer pins, text and stickers, zoom, copy and Save PNG. Record evidence on the task and update this handoff before merge.
