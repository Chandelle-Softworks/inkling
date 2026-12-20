// The Windows app (apps/desktop, Tauri) has no system title bar (decorations off): Inkling's own header is the title bar.
// Its empty space drags the window (Tauri's data-tauri-drag-region; double-click maximises) and these buttons minimise / maximise / close.
// In a browser there is no __TAURI__ and none of this appears.
import type { ReactNode } from "react";

interface TauriWindow { minimize(): Promise<void>; toggleMaximize(): Promise<void>; close(): Promise<void> }
const tauriWindow = (): TauriWindow | null =>
  (globalThis as { __TAURI__?: { window?: { getCurrentWindow?: () => TauriWindow } } }).__TAURI__?.window?.getCurrentWindow?.() ?? null;

const path = (d: string) => <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1"><path d={d} /></svg>;

export function desktopChrome(): { windowControls?: ReactNode; dragRegion?: Record<string, string> } {
  const w = tauriWindow();
  if (!w) return {};
  return {
    dragRegion: { "data-tauri-drag-region": "" },
    windowControls: <>
      <button type="button" aria-label="Minimise" title="Minimise" onClick={() => void w.minimize()}>{path("M0 5.5h10")}</button>
      <button type="button" aria-label="Maximise" title="Maximise" onClick={() => void w.toggleMaximize()}>{path("M.5.5h9v9h-9z")}</button>
      <button type="button" className="mka-close" aria-label="Close" title="Close" onClick={() => void w.close()}>{path("M0 0l10 10M10 0L0 10")}</button>
    </>,
  };
}
