// Pure geometry for the markup editor (part of markup/core: owned by the Markup repo, synced in; see markup/core/README.md).
/** Text split on newlines, then word-wrapped to maxW (a word longer than the line keeps its own line). */
/** Where a label's own arrow leaves its plate: the point on the plate's edge on the way from its center to the tip. null when the tip is inside the
 *  plate (then there is no arrow to draw). Pure, so the editor and the flattened copy agree. */
export function plateExit(b: { x: number; y: number; w: number; h: number }, tip: [number, number]): [number, number] | null {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tip[0] - cx, dy = tip[1] - cy;
  if (Math.abs(dx) <= b.w / 2 && Math.abs(dy) <= b.h / 2) return null;
  const k = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity);
  return [cx + dx * k, cy + dy * k];
}

/** Text split on newlines, then word-wrapped to maxW (a word longer than the line keeps its own line). */
export function wrapLines(g: { measureText(t: string): { width: number } }, text: string, maxW: number): string[] {
  return text.split("\n").flatMap(par => {
    const out: string[] = []; let cur = "";
    for (const w of par.split(/\s+/).filter(Boolean)) { const t = cur ? `${cur} ${w}` : w; if (cur && g.measureText(t).width > maxW) { out.push(cur); cur = w; } else cur = t; }
    out.push(cur); return out;
  });
}

/** The content box of a picture with plain edges: rows / columns from the outside in are blank while 98% of their pixels sit within 40 (per channel)
 *  of the top-left corner's color, so a snip's white page and a thin light frame line go, real content stays. null when nothing would be trimmed. */
export function contentBox(px: ArrayLike<number>, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const bg = [px[0], px[1], px[2]];
  const near = (i: number) => Math.abs(px[i] - bg[0]) <= 40 && Math.abs(px[i + 1] - bg[1]) <= 40 && Math.abs(px[i + 2] - bg[2]) <= 40;
  const rowBlank = (y: number, x0: number, x1: number) => { let n = 0; for (let x = x0; x < x1; x++) if (!near((y * w + x) * 4)) n++; return n <= (x1 - x0) * 0.02; };
  const colBlank = (x: number, y0: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) if (!near((y * w + x) * 4)) n++; return n <= (y1 - y0) * 0.02; };
  let t = 0, b = h, l = 0, r = w;
  while (t < b - 1 && rowBlank(t, 0, w)) t++;
  while (b - 1 > t && rowBlank(b - 1, 0, w)) b--;
  while (l < r - 1 && colBlank(l, t, b)) l++;
  while (r - 1 > l && colBlank(r - 1, t, b)) r--;
  if (b - t <= 1 || r - l <= 1) return null;   // all blank: keep the picture as it is
  return t || l || r < w || b < h ? { x: l, y: t, w: r - l, h: b - t } : null;
}
