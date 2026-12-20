import { describe, expect, it, vi } from "vitest";
import { desktopChrome } from "./desktopChrome";

describe("desktopChrome", () => {
  it("is empty in a browser (no __TAURI__)", () => expect(desktopChrome()).toEqual({}));
  it("in the Tauri app: drag region + minimise / maximise / close on the current window", () => {
    const w = { minimize: vi.fn(async () => {}), toggleMaximize: vi.fn(async () => {}), close: vi.fn(async () => {}) };
    (globalThis as { __TAURI__?: unknown }).__TAURI__ = { window: { getCurrentWindow: () => w } };
    try {
      const c = desktopChrome();
      expect(c.dragRegion).toEqual({ "data-tauri-drag-region": "" });
      expect(c.windowControls).toBeTruthy();
    } finally { delete (globalThis as { __TAURI__?: unknown }).__TAURI__; }
  });
});
