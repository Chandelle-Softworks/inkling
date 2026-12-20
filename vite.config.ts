// Hosted build for GitHub Pages: https://chandelle-softworks.github.io/inkling/ (base = the repo name, inkling).
/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/inkling/",
  plugins: [react()],
  test: { environment: "jsdom", globals: true, setupFiles: ["src/test-setup.ts"] },
});
