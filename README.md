# Inkling (formerly Markup)

Mark up any image in the browser: arrows, boxes, pen, text (white plate + border by default), labels with their own arrow,
shapes, stickers (with optional initials; the chevron can be turned), an eraser, undo / redo. The page crops to what you drew.
Works with a stylus (S Pen, Surface pen): pressure-sensitive Draw, the side button or eraser end erases, and a resting palm is ignored.

Paste (Ctrl+V) or open a picture, mark it up, Copy or Save PNG. Everything stays in your browser — nothing is uploaded.

**Use it:** https://chandelle-softworks.github.io/inkling/ — in Edge: … > Apps > Install this site as an app (then "Open with > Inkling" works for
images, and the clipboard permission sticks, so it opens with the picture on your clipboard). Installed (web, Android or Windows), Inkling is also a
Share target: another app's Share menu sends it a picture, ready to mark up.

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

## Use it as a module

Inkling is also a React module, `@chandelle-softworks/inkling` on GitHub Packages, so host apps (Imagine, Agent Hub, L-GIS) install a version instead of copying `src/core/`.

```sh
echo "@chandelle-softworks:registry=https://npm.pkg.github.com" >> .npmrc
npm i @chandelle-softworks/inkling
```

```tsx
import { InklingApp, InklingEditor, flattenMarkup, type Item } from "@chandelle-softworks/inkling";
import "@chandelle-softworks/inkling/style.css";   // the editor
import "@chandelle-softworks/inkling/app.css";     // the whole app (InklingApp)
import "@chandelle-softworks/inkling/base.css";    // standalone tokens and buttons (skip if your app has its own)
```

The editor's buttons, file picker and clipboard helpers come from `@chandelle-softworks/inkling/ui`. A host with its own look points that path at its own module with the same exports (`Btn`, `PickerInput`, `canvasBlob`, `copyPicture`; see `src/ui.tsx`), for example in Vite:

```js
resolve: { alias: [{ find: /^@chandelle-softworks\/inkling\/ui$/, replacement: "/src/inkling-ui.tsx" }] }
```

Build it with `npm run build:lib` (-> `dist-lib/`). Pushing a tag `vX.Y.Z` that matches `package.json` publishes it (`.github/workflows/package.yml`).
