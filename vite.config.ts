// Hosted build for GitHub Pages: https://chandelle-softworks.github.io/markup/ (base = the repo name).
/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/markup/",
  plugins: [react()],
  test: { environment: "jsdom", globals: true, setupFiles: ["src/test-setup.ts"] },
});
