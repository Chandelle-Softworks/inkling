// One offline file: dist-offline/Markup.html with every script, style and icon inlined (opens from disk, no internet).
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

function inlineAll(): Plugin {
  return {
    name: "markup-inline-all",
    enforce: "post",
    transformIndexHtml(html) {
      const icon = "data:image/svg+xml;base64," + readFileSync("public/inkling-icon.svg").toString("base64");
      return html.replace(/<link rel="manifest"[^>]*>\n?/, "").replace(/<link rel="preconnect"[^>]*>\n?/g, "")
        .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/, "")
        .replace(/<script>if \("serviceWorker"[^<]*<\/script>\n?/, "")
        .replace('href="inkling-icon.svg"', `href="${icon}"`);
    },
    generateBundle(_o, bundle) {
      const page = Object.values(bundle).find(f => f.type === "asset" && f.fileName.endsWith(".html"));
      if (!page || page.type !== "asset") return;
      let html = String(page.source);
      for (const [name, f] of Object.entries(bundle)) {
        const q = f.fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (f.type === "chunk") { html = html.replace(new RegExp(`<script[^>]*src="[^"]*${q}"[^>]*></script>`), () => `<script type="module">${f.code}</script>`); delete bundle[name]; }
        else if (f.fileName.endsWith(".css")) { html = html.replace(new RegExp(`<link[^>]*href="[^"]*${q}"[^>]*>`), () => `<style>${String(f.source)}</style>`); delete bundle[name]; }
      }
      page.source = html; page.fileName = "Markup.html";
    },
  };
}

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [react(), inlineAll()],
  build: { outDir: "dist-offline", emptyOutDir: true, assetsInlineLimit: 100_000_000, cssCodeSplit: false, modulePreload: false },
});
