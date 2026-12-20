# markup/core: the markup editor + Markup app

**Source of truth: https://github.com/Chandelle-Softworks/inkling (`src/core/`).** Host apps that embed the editor copy this folder; edit it here.

- `MarkupEditor.tsx`: the ONE markup editor, used by the Markup app and by any host app that embeds it.
- `MarkupApp.tsx` + `app.css`: the standalone app (offline `Markup.html`; hosted at https://chandelle-softworks.github.io/inkling/).
- `types.ts`, `geom.ts`, `editor.css`.
- Imports only React, its own files and `../ui` (guard `selfcontained.test.ts`). `../ui` is per side: a host app supplies its own
  `ui` module (`Btn` / `PickerInput` / clipboard + PNG helpers); the Markup repo has its own small one.
