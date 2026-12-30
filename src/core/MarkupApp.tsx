// Standalone markup app (Josiah 2026-11-22): the ONE markup editor (markup/core/MarkupEditor.tsx, unchanged) over any image. Opens with the
// picture on the clipboard (or a blank white page), Ctrl+V on a blank page makes the pasted picture the page (later pastes land as layers,
// the editor's own behavior), Open image replaces the page, Copy / Save PNG get the result out. State lives only in this tab.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RibbonIcon } from "./Ribbon";
import { MarkupEditor, NOPAD, box, flattenMarkup, itemsAtPad } from "./MarkupEditor";
import { Btn, PickerInput, canvasBlob, copyPicture } from "../ui";
import type { Item, Pad } from "./types";
import { contentBox } from "./geom";

/** One undo step: the marks, and the picture they sit on (a crop changes the picture, so undo brings it back). */
interface Frame { now: Item[]; img: string; pad: Pad; blank: boolean }
interface Doc { name: string; img: string; blank: boolean; now: Item[]; past: Frame[]; fut: Frame[]; pad: Pad }
const frame = (d: Doc): Frame => ({ now: d.now, img: d.img, pad: d.pad, blank: d.blank });
/** Back to a step: its marks, and its picture when that differs (otherwise the pad stays as the editor fitted it). */
const restore = (d: Doc, f: Frame): Doc => (f.img === d.img ? { ...d, now: f.now } : { ...d, now: f.now, img: f.img, pad: f.pad, blank: f.blank });

/** The picture and its marks as data: `img` = the picture (a data URL), drawn at (pad.l, pad.t) of the flattened picture; `items` = the marks,
 *  in the flattened picture's pixels. */
export interface MarkupMarks { img: string; items: Item[]; pad: Pad }

/** A white page for a blank start (the editor draws on a picture). */
/** Inky, Inkling's mark: an ink drop with a face on a mint swoosh (public/inkling-icon.svg is the same drawing). */
const INKY = <svg width="28" height="28" viewBox="0 0 64 64" role="img" aria-label="Inkling"><rect width="64" height="64" rx="15" fill="#1a2340" /><path d="M32 12c7 10 13 17 13 25a13 13 0 01-26 0c0-8 6-15 13-25z" fill="#fff4e0" /><circle cx="27" cy="38" r="2.4" fill="#1a2340" /><circle cx="37" cy="38" r="2.4" fill="#1a2340" /><path d="M28 44q4 3 8 0" stroke="#1a2340" strokeWidth="2" fill="none" strokeLinecap="round" /><path d="M14 54q9-5 18 0t18 0" stroke="#3ee6b0" strokeWidth="3.5" fill="none" strokeLinecap="round" /><path d="M50 12l1.4 3 3 1.4-3 1.4-1.4 3-1.4-3-3-1.4 3-1.4z" fill="#ff6fb5" /></svg>;

export function blankPage(w = 1600, h = 1000): string {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); if (g) { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); }
  return c.toDataURL("image/png");
}
const fresh = (img: string, blank: boolean, name = blank ? "Blank page" : "Picture"): Doc => ({ name, img, blank, now: [], past: [], fut: [], pad: NOPAD });
const readFile = (f: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(f); });
/** A picture opened, pasted or dropped, with its plain (white / solid) edges cut off: the snip's page around the content goes. */
const readPicture = async (f: Blob): Promise<string> => {
  const url = await readFile(f);
  const im = new Image(); im.src = url;
  try { await im.decode(); } catch { return url; }   // not a picture the browser can read (or no decode(): tests): open it untrimmed
  const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true }); if (!g) return url;
  g.drawImage(im, 0, 0);
  const box = contentBox(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height); if (!box) return url;
  const out = document.createElement("canvas"); out.width = box.w; out.height = box.h;
  out.getContext("2d")?.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  return out.toDataURL("image/png");
};

/** The picture on the clipboard, or null (nothing there, no permission, window not focused). */
async function clipboardImage(): Promise<Blob | null> {
  try {
    for (const it of await navigator.clipboard.read()) { const t = it.types.find(x => x.startsWith("image/")); if (t) return await it.getType(t); }
  } catch { /* not allowed / not focused: Ctrl+V still works */ }
  return null;
}

/** Clipboard reading already granted (so a read won't open Edge's permission prompt). */
async function clipAllowed(): Promise<boolean> {
  try { return (await navigator.permissions?.query({ name: "clipboard-read" as PermissionName }))?.state === "granted"; } catch { return false; }
}

/** viewOnly (off by default): a host can open the app to look at a picture and its marks without the drawing tools. */
export interface MarkupAppProps {
  viewOnly?: boolean;
  /** A host's own first picture (called once on launch, before the clipboard try): a Blob becomes the page. */
  initialPicture?: () => Promise<Blob | null>;
  /** Status message shown when initialPicture's picture opened. */
  initialPictureNote?: string;
  initialPictureName?: string;
  /** Host buttons next to Copy / Save: getPng = the flattened picture (with the border when on), say = the status message,
   *  getMarks = the picture and its marks as data, for a host that needs more than the flat PNG. */
  extraActions?: (getPng: () => Promise<Blob>, say: (msg: string) => void, getMarks: () => MarkupMarks) => ReactNode;
  /** Copy text (OCR): the host reads the words in the picture (with its marks); `say` = the status message for a slow first run. No prop, no button. */
  readText?: (picture: HTMLCanvasElement, say: (msg: string) => void) => Promise<string>;
  /** A frameless desktop window's own controls (minimise / maximise / close), at the header's far right. */
  windowControls?: ReactNode;
  /** Attributes that make the header's empty space drag the window (e.g. Tauri's { "data-tauri-drag-region": "" }). */
  dragRegion?: Record<string, string>;
}
export function MarkupApp({ viewOnly = false, initialPicture, initialPictureName, initialPictureNote = "Opened the picture", extraActions, readText, windowControls, dragRegion }: MarkupAppProps = {}) {
  const [doc, setDoc] = useState<Doc>(() => fresh(blankPage(), true));
  const [collapsed, setCollapsed] = useState(false);
  const [msg, setMsg] = useState("");
  const [border, setBorderState] = useState(() => { try { return localStorage.getItem("markup.border") !== "0"; } catch { return true; } });
  const setBorder = (on: boolean) => { setBorderState(on); try { localStorage.setItem("markup.border", on ? "1" : "0"); } catch { /* storage off: this tab only */ } };
  const docRef = useRef(doc); docRef.current = doc;
  const untouched = (d: Doc) => d.blank && !d.now.length && !d.past.length;
  const usePicture = useCallback(async (b: Blob, why: string, name?: string) => { setDoc(fresh(await readPicture(b), false, name)); setMsg(why); }, []);

  // On launch: the clipboard's picture, ONE try once the window has focus, and only when clipboard reading is already allowed.
  // Never prompts on its own: Edge's permission prompt takes focus and gives it back, which fired `focus` again and asked
  // again, forever (the offline file:// page can't keep the permission). "From clipboard" and Ctrl+V still work.
  const firstRef = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    let done = false;
    if (!firstRef.current) firstRef.current = (async () => {
      let b: Blob | null = null;
      try { b = initialPicture ? await initialPicture() : null; } catch { /* host picture failed: fall through to the clipboard */ }
      if (b) await usePicture(b, initialPictureNote, initialPictureName);
      return !!b;
    })();
    const tryClip = async () => {
      if (done || !untouched(docRef.current) || !document.hasFocus()) return;
      done = true;
      if (await firstRef.current) return;
      if (!(await clipAllowed())) return;
      const b = await clipboardImage();
      if (b && untouched(docRef.current)) usePicture(b, "Opened the picture on the clipboard");
    };
    tryClip();
    window.addEventListener("focus", tryClip);
    return () => window.removeEventListener("focus", tryClip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usePicture]);

  // Windows "Open with" > Markup (the installed app's manifest file_handlers): Edge hands the file over through launchQueue; it becomes the page.
  useEffect(() => {
    const lq = (window as unknown as { launchQueue?: { setConsumer: (f: (p: { files?: { getFile: () => Promise<File> }[] }) => void) => void } }).launchQueue;
    lq?.setConsumer(async p => { const h = p.files?.[0]; if (!h) return; const f = await h.getFile(); setDoc(fresh(await readPicture(f), false, f.name)); setMsg(`Opened ${f.name}`); });
  }, []);

  // Ctrl+V on a blank page = that picture becomes the page. Capture phase, so the editor's own paste (adds a layer) doesn't also run.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!untouched(docRef.current) || /INPUT|TEXTAREA/.test((e.target as HTMLElement)?.tagName || "")) return;
      const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith("image/"));
      if (!f) return;
      e.preventDefault(); e.stopImmediatePropagation(); usePicture(f, "Pasted");
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, [usePicture]);

  // same undo / redo stacks as the embedded editor (keep = a drag step, false = undo)
  const setItems = useCallback((f: (x: Item[]) => Item[], keep?: boolean) => setDoc(o => {
    if (keep === false) return o.past.length ? { ...restore(o, o.past[o.past.length - 1]), past: o.past.slice(0, -1), fut: [frame(o), ...o.fut] } : o;
    const now = f(o.now);
    return keep ? { ...o, now } : { ...o, now, past: [...o.past, frame(o)], fut: [] };
  }), []);
  const onUndo = useCallback(() => setItems(x => x, false), [setItems]);
  const onRedo = useCallback(() => setDoc(o => (o.fut.length ? { ...restore(o, o.fut[0]), past: [...o.past, frame(o)], fut: o.fut.slice(1) } : o)), []);
  /** Crop (the editor's Crop tool, r in canvas px): the page becomes that part of it, white where it ran past the picture; marks keep their place
   *  on the page and the ones wholly outside go. One undo step (the picture comes back with it). */
  const cropTo = useCallback(async (r: { x: number; y: number; w: number; h: number }) => {
    const o = docRef.current, im = new Image(); im.src = o.img;
    try { await im.decode(); } catch { setMsg("Couldn't crop this picture"); return; }
    const c = document.createElement("canvas"); c.width = r.w; c.height = r.h;
    const g = c.getContext("2d"); if (!g) return;
    g.fillStyle = "#fff"; g.fillRect(0, 0, r.w, r.h); g.drawImage(im, o.pad.l - r.x, o.pad.t - r.y);
    const img = c.toDataURL("image/png");
    const kept = itemsAtPad(o.now, o.pad).filter(it => { const b = box(it, g); return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y; })
      .map(it => ({ ...it, canvasOrigin: [r.x, r.y] as [number, number] }));   // the crop's corner is the new page's 0, 0
    setDoc(d => (d.img !== o.img ? d : { ...d, img, pad: NOPAD, blank: false, now: itemsAtPad(kept, NOPAD), past: [...d.past, frame(d)], fut: [] }));
    setMsg("Cropped (Ctrl+Z puts it back)");
  }, []);

  /** Border on: Copy / Save PNG carry a thin gray border, so added white space still shows on a white page or chat. */
  const flat = async () => { const c = await flattenMarkup(doc.img, doc.now, doc.pad), g = c.getContext("2d"); if (g && border) { g.strokeStyle = "#c4cbd6"; g.lineWidth = 2; g.strokeRect(1, 1, c.width - 2, c.height - 2); } return c; };
  const getPng = async () => canvasBlob(await flat());
  const copy = async () => { const e = await copyPicture(await flat()); setMsg(e || "Copied to the clipboard"); };
  const [reading, setReading] = useState(false);
  const copyText = async () => {
    if (!readText || reading) return;
    setReading(true); setMsg("Reading the text…");
    try {
      const text = await readText(await flattenMarkup(doc.img, doc.now, doc.pad), setMsg);
      if (!text) { setMsg("No text found in the picture"); return; }
      await navigator.clipboard.writeText(text);
      const n = text.split("\n").filter(l => l.trim()).length;
      setMsg(`Copied the text (${n} line${n === 1 ? "" : "s"})`);
    } catch (e) { setMsg(`Couldn't read the text: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setReading(false); }
  };
  const save = async () => {
    const url = URL.createObjectURL(await canvasBlob(await flat()));
    const a = document.createElement("a"); a.href = url; a.download = `inkling-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000); setMsg("Saved a PNG to Downloads");
  };
  // Edge refuses clipboard reads outright for the offline file (file://, no prompt, policy or not): say Ctrl+V, which always works.
  const fromClipboard = async () => {
    let items: ClipboardItems;
    try { items = await navigator.clipboard.read(); } catch { setMsg("This browser won't let the page read the clipboard: press Ctrl+V to paste the picture"); return; }
    for (const it of items) { const t = it.types.find(x => x.startsWith("image/")); if (t) { startOver(await readPicture(await it.getType(t)), false, "Opened the picture on the clipboard"); return; } }
    setMsg("No picture on the clipboard");
  };
  const startOver = (img: string, blank: boolean, why: string, name?: string) => {
    if (doc.now.length && !window.confirm("Start over? Your markup on this picture goes away.")) return;
    setDoc(fresh(img, blank, name)); setMsg(why);
  };

  const image = <>
    <Btn size="sm" data-testid="mka-new" onClick={() => startOver(blankPage(), true, "Blank page")}><RibbonIcon name="New" />New</Btn>
    <label className="btn ink-file" title="Open image"><RibbonIcon name="Open" />Open
      <PickerInput type="file" accept="image/*" aria-label="Open image" onFiles={async ([f]) => { if (f) startOver(await readPicture(f), false, `Opened ${f.name}`, f.name); }} />
    </label>
    <Btn size="sm" data-testid="mka-paste" title="From clipboard" onClick={fromClipboard}><RibbonIcon name="Paste" />Paste</Btn>
  </>;
  const output = <>
    <Btn size="sm" pressed={border} data-testid="mka-border" title="Thin gray border on Copy and Save PNG" onClick={() => setBorder(!border)}><RibbonIcon name="Border" />Border</Btn>
    {readText && <Btn size="sm" data-testid="mka-copytext" disabled={reading} title="Copy the words in the picture as text" onClick={copyText}><RibbonIcon name="Copy text" />Copy text</Btn>}
    <Btn size="sm" data-testid="mka-copy" onClick={copy}><RibbonIcon name="Copy" />Copy</Btn>
    <Btn size="sm" variant="primary" data-testid="mka-save" onClick={save}><RibbonIcon name="Save PNG" />Save PNG</Btn>
    {extraActions?.(getPng, setMsg, () => ({ img: doc.img, items: itemsAtPad(doc.now, doc.pad), pad: doc.pad }))}
  </>;
  const toggle = collapsed ? "Show ribbon" : "Hide ribbon";
  // On a phone the status field and dimensions share a slot. Keep the dimensions
  // when the title already identifies the picture that just opened.
  const messageInTitle = msg === doc.name || msg === `Opened ${doc.name}`;
  return <div className="mka" data-testid="markup-app">
    <div className={`mka-top${windowControls ? " mka-frameless" : ""}`} {...dragRegion}>
      <span className="mka-brand" {...dragRegion}>{INKY}<h1>Inkling</h1></span>
      <span className="mka-name" {...dragRegion}>{doc.name}</span>
      <button type="button" className="mka-toggle" aria-label={toggle} title={toggle} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
        <RibbonIcon name="hide" />
      </button>
      {windowControls && <span className="mka-win" role="group" aria-label="Window">{windowControls}</span>}
    </div>
    <div className="mka-ed">
      <MarkupEditor img={doc.img} items={doc.now} setItems={setItems} onUndo={onUndo} onRedo={onRedo} pad={doc.pad} setPad={p => setDoc(o => ({ ...o, pad: p }))} active textPx={16} popOut={false} textBg="#ffffff" fit={doc.blank ? "marks" : "picture"} viewOnly={viewOnly} layout="dock" ribbon={{ image, output, message: msg, messageInTitle, collapsed }} hint={false} onCrop={viewOnly ? undefined : cropTo} />
    </div>
  </div>;
}
