# Markup

Mark up any image in the browser: Comment (a label with its own arrow), text (white plate + border by default), a Shapes drawer
(arrow, line, rectangle, circle) and a Symbols drawer (filled shapes, stickers) that slide down under the toolbar, Draw (pen), eraser; every tool is the same square button (✔ ✘ 🚫 ❓ › with optional initials; the chevron turns), an eraser, undo / redo. The page crops to what you drew.
Paste (Ctrl+V) or open a picture, mark it up, Copy or Save PNG. Everything stays in your browser.

**Use it:** https://shamgar1214.github.io/markup/ · Edge: ⋯ > Apps > Install this site as an app (then "Open with > Markup" works for
images, and the clipboard permission sticks, so it opens with the picture on your clipboard).

## Layout
- `src/core/`: the editor and the app. **Synced into the SUPER Data Compendium** (`aso-super-insitu-atlas` `web/src/markup/core/`)
  by its `tools/markup_sync.ps1` (work PC: opens the sync PR; its nightly super2 job `deploy/markup_drift.sh` DMs when the copies differ). Core imports only React, its own files
  and `../ui` (guard `src/core/selfcontained.test.ts`).
- `src/core/live.ts`: the live layer: `MarkupEditor live={...}` draws marks over a host's live content (interactive chart) instead of a picture, stores them in the
  content's units (data / pinned to anchors such as ROIs), Interact tool passes the pointer through, `api` + `onContext` serve the host's own menus, `flattenLive` exports.
- `src/ui.tsx`: this repo's buttons / file input / clipboard helpers (the Compendium has its own `ui.ts` with the same exports).
- `src/hub.tsx` (+ `hub.css`): Agent Hub hand-off, all hub code lives here, never in core: `?img=` (only `http://127.0.0.1:47600/shots/`) opens as the picture, and the "Send to chat" header button (shown only when `/api/chats` answers) lists only live chats (not archived, CLI not exited) and POSTs the flattened PNG to one (it waits in that chat's prompt unless the menu's "Send it" box is ticked: `?send=1`, remembered in localStorage `markup.hub.sendit`; when the hub's send guard answers `held: "menu"|"draft"` the toast says NOT sent and why), or "Send to new chat" (agent + folder, remembered in localStorage `markup.hub.newchat`, default = the active chat's) POSTs `/api/chats`, waits for the CLI (busy, then idle twice, 45 s cap) and POSTs the PNG with `?send=1` (always sends, like the picker; agent-hub Contract v29). `main.tsx` plugs it into core through two generic `MarkupApp` props: `initialPicture` (+ `initialPictureNote`) and `extraActions(getPng, say)`.
- `src/main.tsx`, `src/base.css`, `index.html`, `public/` (manifest, icons, service worker): the hosted app.

## Commands
- `npm ci`, `npm run dev`, `npx vitest run`, `npm run build` (-> `dist/`), `npm run build:offline` (-> `dist-offline/Markup.html`, one file, no internet).
- Deploy: push to `main`; `.github/workflows/pages.yml` tests, builds and publishes to Pages.

## House rules
- Edit the editor here (`src/core/`), never in the Compendium copy. Keep core free of other imports (the guard test fails otherwise).
- A new `../ui` export or prop must also be added to the Compendium's `web/src/markup/ui.ts`, or its sync PR fails tsc.

- Run tests on the Mac mini (`ssh mac`), never on the Windows work PC: `git archive` HEAD -> mktemp -d dir -> npm ci -> npx tsc --noEmit -> npx vitest run -> rm.
