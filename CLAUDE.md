# Inkling (formerly Markup)

Mark up any image in the browser: Comment (a label with its own arrow, or a speech bubble or thought cloud: the further the cloud, the more puffs), text (white plate + border by default), a Shapes drawer
(arrow, line, rectangle, circle) and a Symbols drawer (filled shapes, stickers) that slide down under the toolbar, Draw (pen), eraser, Crop (drag round the part to keep; undo brings the picture back); every tool is the same square button (✔ ✘ 🚫 ❓ › with optional initials; the chevron turns), an eraser, undo / redo. The page crops to what you drew.
Works with a stylus (S Pen, Surface pen): pressure-sensitive Draw, the side button or eraser end erases, and a resting palm is ignored.
Paste (Ctrl+V) or open a picture, mark it up, Copy or Save PNG. Copy text reads the words in the picture (OCR) onto the clipboard. Everything stays in your browser.

**Use it:** https://chandelle-softworks.github.io/inkling/ · Edge: ⋯ > Apps > Install this site as an app (then "Open with > Inkling" works for
images, and the clipboard permission sticks, so it opens with the picture on your clipboard).

## Layout
- `src/core/`: the editor and the app. Self-contained so a host app can embed it: core imports only React, its own files
  and `../ui` (guard `src/core/selfcontained.test.ts`).
- `MarkupEditor layout="dock"` (the Inkling app): canvas fills the editor, labelled tools float in a dock at the bottom (drawers and the colour menu open upward), view controls in a pill top right, the text background in a pill over the dock only while Text / Comment is on or a text box is selected. `layout="bar"` (default) is the classic toolbar for hosts. Tool icons are line SVGs (`ICONS` in MarkupEditor.tsx), each tool its own colour (editor.css); no emoji in the chrome. Brand: Inky (ink drop mascot), colours midnight ink #1a2340, cream #fff4e0, mint #3ee6b0, pink #ff6fb5; app chrome uses the Chandelle house tokens (src/base.css).
- `src/core/live.ts`: the live layer: `MarkupEditor live={...}` draws marks over a host's live content (interactive chart) instead of a picture, stores them in the
  content's units (data / pinned to anchors such as ROIs), Interact tool passes the pointer through, `api` + `onContext` serve the host's own menus, `flattenLive` exports.
- `src/ui.tsx`: this repo's buttons / file input / clipboard helpers (a host app that embeds core supplies its own `ui` with the same exports).
- `src/hub.tsx` (+ `hub.css`): Agent Hub hand-off, all hub code lives here, never in core: `?img=` (only `http://127.0.0.1:47600/shots/`) opens as the picture, and the "Send to chat" header button (shown only when `/api/chats` answers) lists only live chats (not archived, CLI not exited) and POSTs the flattened PNG to one (it waits in that chat's prompt unless the menu's "Send it" box is ticked: `?send=1`, remembered in localStorage `markup.hub.sendit`; when the hub's send guard answers `held: "menu"|"draft"` the toast says NOT sent and why), or "Send to new chat" (agent + folder, remembered in localStorage `markup.hub.newchat`, default = the active chat's) POSTs `/api/chats`, waits for the CLI (busy, then idle twice, 45 s cap) and POSTs the PNG with `?send=1` (always sends, like the picker; agent-hub Contract v29). `main.tsx` plugs it into core through two generic `MarkupApp` props: `initialPicture` (+ `initialPictureNote`) and `extraActions(getPng, say, getMarks)` (`getMarks` = the picture and its marks as data, for a host that needs more than the flat PNG).
- `src/share.ts`: Share target hand-off, plugged into core through the same `initialPicture` prop in `src/main.tsx`. Web: `public/manifest.webmanifest`'s `share_target` POSTs to `share-target`, `public/sw.js` stashes the file in Cache Storage (`inkling-share-v1` / `shared-image`) and redirects to `?shared=1`, and `webSharedPicture()` takes it out once. Android: the `InklingShare` Capacitor plugin (`apps/android/native/`, copied into the generated project by `apps/android/apply-share-target.mjs` after `cap sync`) answers `getShared()` with the shared `{ name, type, data }`; a share while the app is open notifies `shared` and the page reloads. Windows: the MSIX `windows.shareTarget` declaration + `shared_picture` in `apps/desktop/src-tauri/src/main.rs`.
- `src/ocr.ts`: Copy text, plugged into core through `MarkupApp readText`: the Windows app calls the Tauri `ocr` command (Windows.Media.Ocr, in `apps/desktop/src-tauri/src/main.rs`); the site and Android run Tesseract.js from our own site (`scripts/ocr-assets.mjs` copies worker, LSTM cores and eng data into `dist/ocr` in `npm run build`; Android fetches them from the Pages site). The button uses the ui icon `text` (a host's ui may lack it: no icon).
- `src/core/index.ts` + `vite.lib.config.ts` + `tsconfig.lib.json`: the module build (`npm run build:lib` -> `dist-lib/`), published as `@chandelle-softworks/inkling` to GitHub Packages on a `vX.Y.Z` tag (`.github/workflows/package.yml`). Core's `../ui` import becomes the external `@chandelle-softworks/inkling/ui`, which a host aliases to its own ui module. `MarkupEditor`/`MarkupApp` are also exported as `InklingEditor`/`InklingApp`.
- `src/main.tsx`, `src/base.css`, `index.html`, `public/` (manifest, icons, service worker): the hosted app.

## Commands
- `npm ci`, `npm run dev`, `npx vitest run`, `npm run build` (-> `dist/`), `npm run build:offline` (-> `dist-offline/Markup.html`, one file, no internet).
- Deploy: push to `main`; `.github/workflows/pages.yml` tests, builds and publishes to Pages.

## House rules
- Edit the editor here (`src/core/`). Keep core free of other imports (the guard test fails otherwise).
- A new `../ui` export or prop must also be added to any host app's own `ui` module.

- Run tests on the Mac mini (`ssh mac`), never on Windows: `git archive` HEAD -> mktemp -d dir -> npm ci -> npx tsc --noEmit -> npx vitest run -> rm.

@AGENTS.md
