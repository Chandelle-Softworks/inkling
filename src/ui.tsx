// The Markup repo's side of the adapter: src/core imports its buttons, file picker and clipboard / PNG helpers only from "../ui".
// A host app that embeds core supplies its own ui module (its own Btn, file picker); keep these exports and props in step with it.
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

/** Line icons (24 box, 1.6 stroke, currentColor), one set for every button: no emoji or text glyphs. */
const PATHS: Record<string, string> = {
  plus: "M12 5v14M5 12h14", minus: "M5 12h14", files: "M6 5h9l3 3v11H6zM15 5v3h3", copy: "M8 8h11v11H8zM5 15V5h10",
  download: "M12 4v11M7 10l5 5 5-5M5 19h14", undo: "M9 7L5 11l4 4M5 11h9a5 5 0 010 10h-2", redo: "M15 7l4 4-4 4M19 11h-9a5 5 0 000 10h2",
  trash: "M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12", external: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5", contract: "M10 14H5M10 14v5M10 14l-6 6M14 10h5M14 10V5M14 10l6-6",
  open: "M4 7h6l2 2h8v9H4z", paste: "M8 5h8v3H8zM6 6h-1v14h14V6h-1", border: "M4 4h16v16H4z", send: "M4 12l16-7-6 16-3-7z",
  text: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9h8M8 12h8M8 15h5",
};
const glyph = (k: string) => PATHS[k] ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[k]} /></svg> : null;

export interface BtnProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "go"; size?: "sm" | "md"; icon?: string; pressed?: boolean; label?: string; className?: string; children?: ReactNode;
}
export function Btn({ variant = "secondary", size = "md", icon, pressed, label, className, children, type = "button", ...rest }: BtnProps) {
  const iconOnly = !children && !!icon;
  const cls = ["btn", `btn-${variant}`, size === "sm" && "btn-sm", iconOnly && "btn-icon", className].filter(Boolean).join(" ");
  return <button type={type} className={cls} aria-pressed={pressed} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} {...rest}>
    {icon && <span className="ico" aria-hidden="true">{glyph(icon)}</span>}{children}
  </button>;
}

/** A file input that hands over the picked files (a host app's may also offer its own file picker). */
export function PickerInput({ onFiles, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & { onFiles: (f: File[]) => void }) {
  return <input {...rest} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ""; if (fs.length) onFiles(fs); }} />;
}

export const canvasBlob = (c: HTMLCanvasElement): Promise<Blob> => new Promise((ok, bad) => c.toBlob(b => (b ? ok(b) : bad(new Error("no picture"))), "image/png"));

/** Put one picture on the clipboard. -> null, or why it failed. */
export async function copyPicture(c: HTMLCanvasElement): Promise<string | null> {
  try {
    const CI = (window as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
    if (!CI || !navigator.clipboard?.write) return "This browser can't put pictures on the clipboard";
    await navigator.clipboard.write([new CI({ "image/png": canvasBlob(c) })]);
    return null;
  } catch (e) { return e instanceof Error ? e.message : String(e); }
}
