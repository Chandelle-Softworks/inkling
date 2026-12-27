// Share target hand-off: another app's Share menu opens Inkling with a picture to mark up. All share code lives here,
// outside src/core (which stays generic so other apps can embed it), like the Agent Hub (src/hub.tsx) and Windows
// (src/desktop.ts) hand-offs. src/main.tsx plugs this into the app through MarkupApp's initialPicture prop.
//
// - Web (the installed PWA): public/manifest.webmanifest's share_target POSTs the picture to "share-target";
//   public/sw.js stashes it in Cache Storage and redirects here with ?shared=1; webSharedPicture() takes it out (once).
// - Android app: the InklingShare Capacitor plugin (apps/android/native/) reads the Share intent and answers
//   getShared() with { name, type, data (base64) } — the same shape as the Windows app's file (src/desktop.ts).
import { registerPlugin } from "@capacitor/core";

/** The picture another app shared, as the Windows app hands a file over (src/desktop.ts). */
export interface SharedFile { name: string; type: string; data: string }

interface InklingSharePlugin {
  getShared: () => Promise<SharedFile | null>;
  addListener: (event: "shared", cb: () => void) => Promise<{ remove: () => Promise<void> }>;
}
const InklingShare = registerPlugin<InklingSharePlugin>("InklingShare");
const isNativeApp = (): boolean => { try { return !!(globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(); } catch { return false; } };

// Shared while the app is already open: the plugin says so, and the app reopens with that picture as its page
// (the same trade as the Windows app opening a new window for a second "Open with").
try { if (isNativeApp()) void InklingShare.addListener("shared", () => location.reload()); } catch { /* no plugin: nothing to hear */ }

/** Cache Storage names for the web share hand-off; keep in step with public/sw.js. */
export const SHARE_CACHE = "inkling-share-v1";
export const SHARE_KEY = "shared-image";
/** The cache key both sides use: the fake "shared-image" page under the app's scope (the service worker's scope on
 *  its side, the page's folder on this side — the share redirect lands on the app's page, so they agree). */
export const shareCacheKey = (base: string): string => new URL(SHARE_KEY, base).href;

/** True when this launch came from a Share menu (the web redirect's marker, or the Android app at all: its only
 *  native launch with a picture waiting is a share — getShared() says for sure). */
export function looksLikeShareLaunch(): boolean {
  try { if (new URLSearchParams(location.search).has("shared")) return true; } catch { /* no address bar to read */ }
  return isNativeApp();
}

/** A shared picture's bytes as a Blob. */
export function sharedPicture(f: SharedFile): Blob {
  const bin = atob(f.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: f.type || "image/png" });
}

/** The Android app's shared picture, or null (not the app, nothing shared, plugin missing). One-shot: the plugin
 *  clears its stash, so a later launch doesn't reopen the same picture. */
export async function androidSharedPicture(): Promise<Blob | null> {
  try {
    if (!isNativeApp()) return null;
    const f = await InklingShare.getShared();
    return f && f.data ? sharedPicture(f) : null;
  } catch { return null; }
}

/** The web share target's picture (?shared=1, stashed by public/sw.js), taken out once; null otherwise. */
export async function webSharedPicture(): Promise<Blob | null> {
  let shared = false;
  try { shared = new URLSearchParams(location.search).has("shared"); } catch { return null; }
  if (!shared) return null;
  try {   // the marker has done its job: take it out of the address bar (as the hub does with ?img=)
    const u = new URL(location.href); u.searchParams.delete("shared");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  } catch { /* address bar untouched */ }
  try {
    const cache = await caches.open(SHARE_CACHE);
    const key = shareCacheKey(location.href);
    const res = await cache.match(key);
    if (!res) return null;
    const blob = await res.blob();
    await cache.delete(key);   // one-shot: a reload doesn't reopen the same picture
    return blob.size ? blob : null;
  } catch { return null; }
}

/** The picture a Share menu sent (Android app first, then the web target), or null when this launch shared nothing. */
export async function shareInitialPicture(): Promise<Blob | null> {
  return (await androidSharedPicture()) ?? (await webSharedPicture());
}
