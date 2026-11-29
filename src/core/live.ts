// Live layer (Josiah 2026-11-29: "make markup support interactivity"): the editor draws its marks on a see-through canvas over LIVE content the host
// renders (an interactive chart, a table) instead of over a flattened picture. Marks are stored in the content's own units so they stay where they belong
// when the chart zooms, pans or its data changes:
//  - data units through the host's toPx / toData (identity = css px of the content box);
//  - a label's arrow tip, or a shape / sticker's centre, can be PINNED to one of the host's anchors (an ROI point): it follows that point, and is hidden
//    while the point is gone or outside the clip box (the plot area). Labels and shapes snap to the host's nearest anchor when dropped near one.
// Stored (data) form: arrow / line / box / circle = start + far corner in data; pen = points in data; text = top-left in data (w, h in px); shape /
// sticker = CENTRE in data (w, h in px); a pinned label = its text box's offset in px from the point + tip in data; a pinned shape = centred on the point.
// The editor works in px only: toPx turns a stored mark into px for one render, fromPx turns an edited px mark back. Pure, no React.
import type { ReactNode } from "react";
import type { Item } from "./types";

export type XY = [number, number];
export interface Live {
  /** the live content, drawn under the marks; w x h = its own units (an SVG's viewBox): the marks canvas is stretched over the content box */
  node: ReactNode; w: number; h: number;
  /** data <-> css px of the content box (a chart's scales); identity when absent */
  toPx?: (p: XY) => XY; toData?: (p: XY) => XY;
  /** where an anchor (an ROI point) is now, in px; null = gone */
  pinAt?: (pin: string) => XY | null;
  /** the anchor a dropped label tip / shape centre snaps to (the host decides the radius), or null */
  nearest?: (p: XY) => string | null;
  /** the plot area in px: a mark whose anchor leaves it is hidden (zoomed out of view) */
  clip?: { l: number; t: number; r: number; b: number };
  /** right-click on or near an anchor with a drawing tool: the host's own menu (ROI actions); with Interact the content gets the click itself */
  onContext?: (pin: string, at: { clientX: number; clientY: number }) => void;
}

const SPAN = new Set<Item["t"]>(["arrow", "line", "box", "ellipse"]);
const isLabel = (it: Item) => it.t === "text" && !!it.tip;
const near = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 3;

/** A stored mark -> px for this render (hidden when its anchor is gone or outside the clip box). */
export function toPx(it: Item, L: Live): Item {
  const P = L.toPx ?? ((p: XY) => p), c = L.clip;
  const out = (p: XY) => !!c && (p[0] < c.l || p[0] > L.w - c.r || p[1] < c.t || p[1] > L.h - c.b);
  if (it.pin) {
    const a = L.pinAt?.(it.pin) ?? null;
    if (!a) return { ...it, hidden: true };
    if (isLabel(it)) return { ...it, tip: a, x: a[0] + it.x, y: a[1] + it.y, hidden: out(a) };
    return { ...it, x: a[0] - it.w / 2, y: a[1] - it.h / 2, hidden: out(a) };
  }
  if (SPAN.has(it.t)) { const [x, y] = P([it.x, it.y]), [x2, y2] = P([it.x + it.w, it.y + it.h]); return { ...it, x, y, w: x2 - x, h: y2 - y, hidden: out([x, y]) }; }
  if (it.t === "pen") { const pts = it.pts?.map(p => P(p)); const [x, y] = P([it.x, it.y]); return { ...it, x, y, pts, hidden: out(pts?.[0] ?? [x, y]) }; }
  if (it.t === "shape") { const [cx, cy] = P([it.x, it.y]); return { ...it, x: cx - it.w / 2, y: cy - it.h / 2, hidden: out([cx, cy]) }; }
  const [x, y] = P([it.x, it.y]), tip = it.tip ? P(it.tip) : undefined;
  return { ...it, x, y, ...(tip ? { tip } : {}), hidden: out(tip ?? [x, y]) };
}

/** An edited px mark -> stored form. `prev` = the stored mark it came from (kept as is when the edit didn't touch it). */
export function fromPx(px: Item, prev: Item | undefined, L: Live): Item {
  const { hidden, ...r } = px;
  if (hidden && prev) return prev;
  const D = L.toData ?? ((p: XY) => p);
  const snap = (p: XY): { pin: string; at: XY } | null => {
    if (prev?.pin) { const a = L.pinAt?.(prev.pin); if (a && near(a, p)) return { pin: prev.pin, at: a }; }
    const pin = L.nearest?.(p) ?? null, at = pin ? L.pinAt?.(pin) ?? null : null;
    return pin && at ? { pin, at } : null;
  };
  const base: Item = { ...r }; delete base.pin;
  if (isLabel(r)) {
    const s = snap(r.tip!);
    return s ? { ...base, pin: s.pin, tip: D(s.at), x: r.x - s.at[0], y: r.y - s.at[1] } : { ...base, tip: D(r.tip!), ...xy(D([r.x, r.y])) };
  }
  if (r.t === "shape") {
    const c: XY = [r.x + r.w / 2, r.y + r.h / 2], s = snap(c);
    return { ...base, ...(s ? { pin: s.pin } : {}), ...xy(D(s ? s.at : c)) };
  }
  if (SPAN.has(r.t)) { const [x, y] = D([r.x, r.y]), [x2, y2] = D([r.x + r.w, r.y + r.h]); return { ...base, x, y, w: x2 - x, h: y2 - y }; }
  if (r.t === "pen") return { ...base, ...xy(D([r.x, r.y])), pts: r.pts?.map(p => D(p)) };
  return { ...base, ...xy(D([r.x, r.y])), ...(r.tip ? { tip: D(r.tip) } : {}) };
}
const xy = ([x, y]: XY) => ({ x, y });
