// Share target hand-off: the web target's stash is taken out once (and the marker leaves the address bar), the Android
// plugin's file becomes a Blob, and a plain launch shares nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { SHARE_CACHE, androidSharedPicture, looksLikeShareLaunch, shareCacheKey, shareInitialPicture, sharedPicture, webSharedPicture } from "./share";

class FakeCache {
  store = new Map<string, Blob>();
  async match(key: string) { const b = this.store.get(key); return b ? { blob: async () => b } : undefined; }
  async put(key: string, blob: Blob) { this.store.set(key, blob); }
  async delete(key: string) { return this.store.delete(key); }
}
let fake: FakeCache;
const stubCaches = () => { fake = new FakeCache(); vi.stubGlobal("caches", { open: async (name: string) => { expect(name).toBe(SHARE_CACHE); return fake; } }); };
afterEach(() => { vi.unstubAllGlobals(); history.replaceState(null, "", "/"); });

describe("web share target", () => {
  it("takes the stashed picture out once and removes ?shared= from the address bar", async () => {
    stubCaches();
    history.replaceState(null, "", "/inkling/?shared=1&keep=1");
    await fake.put(shareCacheKey(location.href), new Blob(["png-bytes"], { type: "image/png" }));
    const b = await webSharedPicture();
    expect(b?.type).toBe("image/png");
    const text = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsText(b!); });
    expect(text).toBe("png-bytes");
    expect(location.search).toBe("?keep=1");
    expect(await webSharedPicture()).toBeNull();   // the marker is gone, so no second take
    expect(fake.store.size).toBe(0);                // and the stash itself was cleared
  });
  it("is null without the marker (no cache read) and when the stash is empty", async () => {
    const open = vi.fn(); vi.stubGlobal("caches", { open });
    expect(await webSharedPicture()).toBeNull(); expect(open).not.toHaveBeenCalled();
    stubCaches(); history.replaceState(null, "", "/inkling/?shared=1");
    expect(await webSharedPicture()).toBeNull();
  });
  it("looksLikeShareLaunch follows the marker in a browser", () => {
    expect(looksLikeShareLaunch()).toBe(false);
    history.replaceState(null, "", "/inkling/?shared=1");
    expect(looksLikeShareLaunch()).toBe(true);
  });
});

describe("shared picture bytes", () => {
  it("decodes the Android plugin's base64 file into a Blob of its type", async () => {
    const b = sharedPicture({ name: "a.jpg", type: "image/jpeg", data: btoa("\xff\xd8jpeg") });
    expect(b.type).toBe("image/jpeg"); expect(b.size).toBe(6);
    expect(sharedPicture({ name: "a", type: "", data: btoa("x") }).type).toBe("image/png");
  });
  it("shares nothing in a plain browser launch", async () => {
    expect(await androidSharedPicture()).toBeNull();
    expect(await shareInitialPicture()).toBeNull();
  });
});
