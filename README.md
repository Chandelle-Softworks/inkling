# Inkling (formerly Markup)

Mark up any image in the browser: arrows, boxes, pen, text (white plate + border by default), labels with their own arrow,
shapes, stickers (with optional initials; the chevron can be turned), an eraser, undo / redo. The page crops to what you drew.
Works with a stylus (S Pen, Surface pen): pressure-sensitive Draw, the side button or eraser end erases, and a resting palm is ignored.

Paste (Ctrl+V) or open a picture, mark it up, Copy or Save PNG. Everything stays in your browser — nothing is uploaded.

**Use it:** https://chandelle-softworks.github.io/inkling/ — in Edge: … > Apps > Install this site as an app (then "Open with > Inkling" works for
images, and the clipboard permission sticks, so it opens with the picture on your clipboard).

## Layout
- `src/core/`: the editor and the app. Kept self-contained on purpose, so the editor can be embedded into other host apps:
  core imports only React, its own files, and `../ui` (guarded by `src/core/selfcontained.test.ts`).
- `src/ui.tsx`: this repo's buttons / file input / clipboard helpers — the small host surface the core expects behind `../ui`.
  A different host app supplies its own implementation with the same exports.
- `src/main.tsx`, `src/base.css`, `index.html`, `public/` (manifest, icons, service worker): the hosted app.

## Commands
- `npm ci`, `npm run dev`, `npx vitest run`, `npm run build` (-> `dist/`), `npm run build:offline` (-> `dist-offline/Markup.html`, one file, no internet).
- Deploy: push to `main`; `.github/workflows/pages.yml` tests, builds and publishes to Pages.

## House rules
- Edit the editor here (`src/core/`), never in an embedded copy — downstream copies are synced from this repo, not edited in place.
  Keep core free of other imports (the guard test fails otherwise).
- If the core needs something new from its host, add it to the `../ui` surface rather than importing host code into core.
