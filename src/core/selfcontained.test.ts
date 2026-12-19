// markup/core is owned by the standalone Markup repo (github.com/Chandelle-Softworks/inkling) and synced in by tools/markup_sync.ps1.
// It must build there too, so it imports only React, its own files, and the adapter "../ui" (each side has its own ui.ts).
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const OK = /^(react|react-dom|react-dom\/client|\.\/[\w.-]+|\.\.\/ui)$/;
const TEST_OK = /^(vitest|@testing-library\/react|node:(fs|path|url))$/;

describe("markup/core is self-contained", () => {
  for (const f of readdirSync(here).filter(n => /\.(tsx?|css)$/.test(n))) {
    it(f, () => {
      const src = readFileSync(join(here, f), "utf8");
      const specs = [...src.matchAll(/(?:^|\n)\s*import\s+(?:[^"']*?\sfrom\s+)?["']([^"']+)["']/g)].map(m => m[1]);
      const bad = specs.filter(s => !OK.test(s) && !(/\.test\.tsx?$/.test(f) && TEST_OK.test(s)));
      expect(bad).toEqual([]);
    });
  }
});
