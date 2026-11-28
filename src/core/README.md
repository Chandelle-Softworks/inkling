# markup/core: the markup editor + Markup app

**Source of truth: https://github.com/Shamgar1214/markup (`src/core/`).** Edit it there, never in the Compendium copy (`aso-super-insitu-atlas` `web/src/markup/core/`).
The Compendium's `tools/markup_sync.ps1` (work PC) copies that folder into `web/src/markup/core/` and opens a PR; its nightly super2 job
`deploy/markup_drift.sh` DMs when the two differ;
a change made only here is overwritten by the next sync.

- `MarkupEditor.tsx`: the ONE markup editor (Table 2, depth review, bias figures, deck slides, the Markup app).
- `MarkupApp.tsx` + `app.css`: the standalone app (Compendium `markup.html` / offline `Markup.html`; hosted at https://shamgar1214.github.io/markup/).
- `types.ts`, `geom.ts`, `editor.css`.
- Imports only React, its own files and `../ui` (guard `selfcontained.test.ts`). `../ui` is per side: the Compendium's
  `web/src/markup/ui.ts` re-exports the site's `Btn` / `PickerInput` / clipboard + PNG helpers; the Markup repo has its own small one.
