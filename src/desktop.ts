// The Windows app (apps/desktop, Tauri) hands over the picture it was opened with ("Open with > Inkling") in an initialization script:
// window.inklingDesktop.file = { name, type, data (base64) } or null. In a browser there is no inklingDesktop and this is null.
export interface DesktopFile { name: string; type: string; data: string }
export const desktopFile = (): DesktopFile | null => (globalThis as { inklingDesktop?: { file?: DesktopFile | null } }).inklingDesktop?.file ?? null;
export function desktopPicture(f: DesktopFile): Blob {
  const bin = atob(f.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: f.type || "image/png" });
}
