// Copy text (OCR) for the Inkling app, plugged into core through MarkupApp's `readText`. The picture never leaves the device:
// - the Windows app asks the OCR engine built into Windows (apps/desktop/src-tauri `ocr` command): fast, offline, nothing to download;
// - the site and the Android app run Tesseract.js in the page, from our own site (scripts/ocr-assets.mjs copies it into dist/ocr at build time; no CDN).
//   Its engine and English data download once, on the first Copy text, then stay cached. The Android app (Capacitor) fetches them from the site.
type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
const tauriInvoke = (): Invoke | undefined => (globalThis as { __TAURI__?: { core?: { invoke?: Invoke } } }).__TAURI__?.core?.invoke;

const SITE_OCR = "https://chandelle-softworks.github.io/inkling/ocr/";
/** Where the Tesseract files live: next to the page on the site (and a local preview), the hosted site from the Android app or the offline file. */
const ocrBase = () => (/^https?:$/.test(location.protocol) && !("Capacitor" in globalThis) ? new URL("ocr/", document.baseURI).href : SITE_OCR);

let worker: Promise<import("tesseract.js").Worker> | null = null;

/** The words in the picture, one line per line of text ("" when there are none). `note` hears about a slow first run. */
export async function readText(c: HTMLCanvasElement, note?: (msg: string) => void): Promise<string> {
  const invoke = tauriInvoke();
  if (invoke) return String(await invoke("ocr", { png: c.toDataURL("image/png").split(",")[1] }));
  if (!worker) {
    note?.("Getting the text reader ready (first time only, a few MB)…");
    worker = import("tesseract.js").then(T => { const b = ocrBase(); return T.createWorker("eng", 1, { workerPath: `${b}worker.min.js`, corePath: b, langPath: b.replace(/\/$/, "") }); });
    worker.catch(() => { worker = null; });   // offline the first time: try again next press
  }
  const { data } = await (await worker).recognize(c);
  return data.text.replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n").trim();
}
