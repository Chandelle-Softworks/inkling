// Updates for the sideloaded Android app (Capacitor): on start, ask GitHub for the latest Inkling release and,
// when it's newer than this build, offer a one-tap download of its APK (Android then offers to install it over this one).
// The Windows app updates itself through Inkling.appinstaller, and the site is always the latest, so this only runs in the Android app.
import { useEffect, useState } from "react";

declare const __APP_VERSION__: string | undefined;
export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";
const LATEST = "https://api.github.com/repos/Chandelle-Softworks/inkling/releases/latest";
const SKIP_KEY = "inkling.update.skip";

/** 1 if a > b, -1 if a < b, 0 if equal ("v1.10.0" vs "1.9.2"). */
export function compareVersions(a: string, b: string): number {
  const p = (v: string) => v.replace(/^v/, "").split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  return 0;
}

export type Update = { version: string; apk: string; page: string };

/** The newer release's APK, or null when this build is current (or GitHub can't be reached). */
export async function findUpdate(current = APP_VERSION, get: typeof fetch = fetch): Promise<Update | null> {
  try {
    const r = await get(LATEST, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) return null;
    const rel = await r.json() as { tag_name?: string; html_url?: string; assets?: { name: string; browser_download_url: string }[] };
    const apk = rel.assets?.find(a => a.name.toLowerCase().endsWith(".apk"));
    if (!rel.tag_name || !apk || compareVersions(rel.tag_name, current) <= 0) return null;
    return { version: rel.tag_name.replace(/^v/, ""), apk: apk.browser_download_url, page: rel.html_url ?? apk.browser_download_url };
  } catch { return null; }
}

const isAndroidApp = () => {
  const cap = (globalThis as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  return cap?.getPlatform?.() === "android";
};

export function UpdateBanner({ enabled = isAndroidApp() }: { enabled?: boolean }) {
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    findUpdate().then(u => { if (live && u && localStorage.getItem(SKIP_KEY) !== u.version) setUpdate(u); });
    return () => { live = false; };
  }, [enabled]);
  if (!update) return null;
  return (
    <div className="ink-update" role="status" data-testid="ink-update">
      <span>Inkling {update.version} is out.</span>
      {/* An outside link: Capacitor hands it to the browser, which downloads the APK and offers to install it. */}
      <a className="btn btn-primary btn-sm" href={update.apk} target="_blank" rel="noopener" onClick={() => setUpdate(null)}>Update</a>
      <button className="btn btn-ghost btn-sm" onClick={() => { localStorage.setItem(SKIP_KEY, update.version); setUpdate(null); }}>Not now</button>
    </div>
  );
}
