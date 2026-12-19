// The Markup repo's side of the adapter: src/core imports its buttons, file picker and clipboard / PNG helpers only from "../ui".
// A host app that embeds core supplies its own ui module (its own Btn, file picker); keep these exports and props in step with it.
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

const GLYPH: Record<string, string> = { plus: "+", minus: "−", files: "⧉", copy: "⧉", download: "⤓", undo: "↶", redo: "↷", trash: "🗑", external: "↗", contract: "↙" };

export interface BtnProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "go"; size?: "sm" | "md"; icon?: string; pressed?: boolean; label?: string; className?: string; children?: ReactNode;
}
export function Btn({ variant = "secondary", size = "md", icon, pressed, label, className, children, type = "button", ...rest }: BtnProps) {
  const iconOnly = !children && !!icon;
  const cls = ["btn", `btn-${variant}`, size === "sm" && "btn-sm", iconOnly && "btn-icon", className].filter(Boolean).join(" ");
  return <button type={type} className={cls} aria-pressed={pressed} aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} {...rest}>
    {icon && <span className="ico" aria-hidden="true">{GLYPH[icon] ?? ""}</span>}{children}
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
