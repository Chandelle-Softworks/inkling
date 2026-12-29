// The module build (npm run build:lib -> dist-lib/): core as "@chandelle-softworks/inkling", src/ui.tsx as ".../ui".
// Core's own `../ui` import stays an external "@chandelle-softworks/inkling/ui", so a host can alias it to its own buttons.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const UI = "@chandelle-softworks/inkling/ui";
function uiExternal(): Plugin {
  return {
    name: "inkling-ui-external",
    enforce: "pre",
    resolveId(id, importer) {
      if (id === "../ui" && importer && /[\\/]src[\\/]core[\\/]/.test(importer)) return { id: UI, external: true };
      return null;
    },
  };
}

// Keep the optional standalone styles and base.css's relative font URL intact for package consumers.
function standaloneStyles(): Plugin {
  return {
    name: "inkling-standalone-styles",
    generateBundle() {
      for (const path of ["core/app.css", "base.css", "fonts/dm-sans-latin-wght-normal.woff2", "fonts/OFL.txt"]) {
        this.emitFile({ type: "asset", fileName: path.replace(/^core\//, ""), source: readFileSync(resolve("src", path)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [uiExternal(), standaloneStyles(), react()],
  publicDir: false,
  build: {
    outDir: "dist-lib",
    emptyOutDir: true,
    sourcemap: true,
    cssCodeSplit: false,
    lib: { entry: { index: resolve("src/core/index.ts"), ui: resolve("src/ui.tsx") }, formats: ["es"] },
    rollupOptions: {
      external: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", UI],
      output: { assetFileNames: a => (a.names?.[0]?.endsWith(".css") ? "style.css" : "assets/[name][extname]") },
    },
  },
});
