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
