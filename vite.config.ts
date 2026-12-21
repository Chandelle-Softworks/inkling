// Hosted build for GitHub Pages: https://chandelle-softworks.github.io/inkling/ (base = the repo name, inkling).
/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

export default defineConfig({
  base: "/inkling/",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync("package.json", "utf8")).version) },
  test: { environment: "jsdom", globals: true, setupFiles: ["src/test-setup.ts"] },
});
