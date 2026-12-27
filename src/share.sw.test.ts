// Share target wiring: the manifest declares Inkling for image shares, and public/sw.js stashes a shared picture
// under the key src/share.ts reads, then redirects to ?shared=1 (a share with no picture just opens the app).
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as {
  share_target: { action: string; method: string; enctype: string; params: { files: { name: string; accept: string[] }[] } };
};

describe("manifest share_target", () => {
  it("accepts images as a POSTed file under the app's scope", () => {
    expect(manifest.share_target.method).toBe("POST");
    expect(manifest.share_target.enctype).toBe("multipart/form-data");
    expect(manifest.share_target.action).toBe("share-target");   // relative to the manifest: inside scope "./"
    expect(manifest.share_target.params.files).toEqual([{ name: "image", accept: expect.arrayContaining(["image/*", "image/png", "image/jpeg"]) }]);
  });
});

/** Run public/sw.js against fakes and hand back its fetch handler plus the share cache's puts. */
function loadSw() {
  const listeners = new Map<string, (e: unknown) => void>();
  const puts: { key: string; type: string | null }[] = [];
  const cachesFake = {
    open: async (name: string) => ({
      put: async (key: string, res: Response) => { if (name === "inkling-share-v1") puts.push({ key: String(key), type: res.headers.get("Content-Type") }); },
    }),
    match: async () => undefined,
  };
  const selfFake = {
    addEventListener: (n: string, f: (e: unknown) => void) => listeners.set(n, f),
    registration: { scope: "https://example.test/inkling/" },
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  };
  const code = readFileSync("public/sw.js", "utf8");
  new Function("self", "caches", "fetch", "location", code)(selfFake, cachesFake, vi.fn(), { origin: "https://example.test" });
  return { onFetch: listeners.get("fetch")!, puts };
}

const post = (onFetch: (e: unknown) => void, file: unknown) => new Promise<Response>((done) => {
  const form = new Map([["image", file]]);
  onFetch({ request: { method: "POST", url: "https://example.test/inkling/share-target", formData: async () => ({ get: (k: string) => form.get(k) ?? null }) }, respondWith: (p: Promise<Response>) => void p.then(done) });
});

describe("service worker share target", () => {
  it("stashes the picture under shared-image and redirects to ?shared=1", async () => {
    const { onFetch, puts } = loadSw();
    const res = await post(onFetch, new Blob(["x"], { type: "image/jpeg" }));
    expect(puts).toEqual([{ key: "https://example.test/inkling/shared-image", type: "image/jpeg" }]);
    expect(res.status).toBe(303); expect(res.headers.get("Location")).toBe("https://example.test/inkling/?shared=1");
  });
  it("just opens the app when no picture was shared", async () => {
    const { onFetch, puts } = loadSw();
    const res = await post(onFetch, null);
    expect(puts).toEqual([]);
    expect(res.status).toBe(303); expect(res.headers.get("Location")).toBe("https://example.test/inkling/");
  });
});
