import { describe, expect, it } from "vitest";
import { desktopFile, desktopPicture } from "./desktop";

describe("desktop hand-off", () => {
  it("is null in a browser; the Windows app's file becomes a Blob of its bytes", async () => {
    expect(desktopFile()).toBeNull();
    (globalThis as { inklingDesktop?: unknown }).inklingDesktop = { file: { name: "a.png", type: "image/png", data: btoa("\x89PNG") } };
    const f = desktopFile()!; expect(f.name).toBe("a.png");
    const b = desktopPicture(f); expect(b.type).toBe("image/png"); expect(b.size).toBe(4);
    delete (globalThis as { inklingDesktop?: unknown }).inklingDesktop;
  });
});
