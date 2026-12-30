// The ONE markup editor ("ONE markup editor everywhere"): a canvas over a figure with select / move / resize, arrow,
// box, pen, text, a label maker (Label: click what you point at and type; the label is see-through and carries its own arrow, dragging the label
// leaves the arrow's tip on its spot, the round handle re-aims it), five color dots + any color, undo / redo, delete, zoom - / Fit / +, + space
// (room for comments), image layers (add, paste, drop), Shapes (a click stamps a filled star / circle / triangle / square / diamond in the color, a drag sizes it) and,
// where the host gives `onCopy`, copy this figure with its markup. Used by host apps that embed it and by the standalone Markup app.
// Markup state lives with the host. flattenMarkup() draws a figure + its markup to one canvas.
// Open in its own window (Josiah 2026-11-22): the same live editor moves into a popup window (a React portal, so markup state stays with the host and
// every edit lands in the page); closing the popup or Bring back puts it back. The standalone Markup app (already its own window) passes popOut={false}.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { plateExit, wrapLines } from "./geom";
import type { Item, Pad, ShapeKind } from "./types";
import { fromPx, toPx, type Live } from "./live";
import { Ribbon, RibbonIcon, type RibbonContent } from "./Ribbon";
import { Btn, PickerInput } from "../ui";
import "./editor.css";

type Tool = "interact" | "select" | "arrow" | "line" | "box" | "ellipse" | "pen" | "text" | "label" | "shape" | "sticker" | "erase" | "crop";
/** Stickers: a stroked check / X stamp, with the person's initials beside it when they typed some. */
export const STICKERS: { k: ShapeKind; label: string; glyph: string }[] = [{ k: "check", label: "Check", glyph: "✔" }, { k: "x", label: "X", glyph: "✘" },
  { k: "no", label: "No", glyph: "🚫" }, { k: "question", label: "Question", glyph: "❓" }, { k: "chevron", label: "Chevron", glyph: "›" }];
const isSticker = (k?: ShapeKind) => STICKERS.some(s => s.k === k);
const INITIALS_KEY = "markup-initials";
const readInitials = () => { try { return localStorage.getItem(INITIALS_KEY) || ""; } catch { return ""; } };
/** Pinned toolbar flyouts (the Shapes / Symbols drawer, the color dots) stay open across picks and outside clicks. */
type Pins = { drawer: "shapes" | "marks" | null; color: boolean };
const PINS_KEY = "markup-pins";
const readPins = (): Pins => { try { const p = JSON.parse(localStorage.getItem(PINS_KEY) || "{}"); return { drawer: p.drawer === "shapes" || p.drawer === "marks" ? p.drawer : null, color: !!p.color }; } catch { return { drawer: null, color: false }; } };
/** Initials beside a sticker: bold, 45% of its height, bottom-aligned just right of it. */
const initialsFont = (h: number) => `bold ${Math.max(10, Math.abs(h) * 0.45)}px "DM Sans", sans-serif`;
export const SHAPES: { k: ShapeKind; label: string; glyph: string }[] = [
  { k: "star", label: "Star", glyph: "★" }, { k: "circle", label: "Filled circle", glyph: "●" }, { k: "triangle", label: "Triangle", glyph: "▲" },
  { k: "square", label: "Square", glyph: "■" }, { k: "diamond", label: "Diamond", glyph: "◆" }];
/** A darker edge of a #rrggbb color (so a filled shape reads on any background); other color strings fall back to near-black. */
export function darker(c: string, k = 0.45) {
  const m = /^#([0-9a-f]{6})$/i.exec(c); if (!m) return "#1a1a1a";
  const n = parseInt(m[1], 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * (1 - k)).toString(16).padStart(2, "0")).join("")}`;
}
/** Trace a shape's outline inside the box x, y, w, h (negative w / h = dragged up / left). */
function shapePath(g: CanvasRenderingContext2D, kind: ShapeKind, bx: number, by: number, bw: number, bh: number) {
  const x = Math.min(bx, bx + bw), y = Math.min(by, by + bh), w = Math.abs(bw), h = Math.abs(bh), cx = x + w / 2, cy = y + h / 2;
  g.beginPath();
  if (kind === "circle") g.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (kind === "square") g.rect(x, y, w, h);
  else if (kind === "triangle") { g.moveTo(cx, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); }
  else if (kind === "diamond") { g.moveTo(cx, y); g.lineTo(x + w, cy); g.lineTo(cx, y + h); g.lineTo(x, cy); g.closePath(); }
  else for (let i = 0; i < 10; i++) {   // the 5-point star: points on the box's ellipse, inner corners at 0.4
    const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.4 : 1, px = cx + (w / 2) * r * Math.cos(a), py = cy + (h / 2) * r * Math.sin(a);
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
    if (i === 9) g.closePath();
  }
}
const DOTS = ["#e5262b", "#f2a900", "#2e9e44", "#2f5a96", "#111111"];

/** `layer` = a live layer (live.ts): items are already px, the canvas stays see-through (or gets `under`, the host's snapshot, for an export), `scale`
 *  draws at a higher resolution, `lw` = the line width. */
export function draw(c: HTMLCanvasElement, base: HTMLImageElement | null, items: Item[], sel: number, pad = { t: 0, l: 0 }, hide = -1,
  layer?: { lw: number; scale?: number; under?: CanvasImageSource }) {
  if (!layer) items = itemsAtPad(items, pad);
  const g = c.getContext("2d"); if (!g) return;
  if (layer) g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  if (!layer) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
  else if (layer.under) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(layer.under, 0, 0, c.width, c.height); }
  if (layer?.scale) g.setTransform(layer.scale, 0, 0, layer.scale, 0, 0);
  if (base) g.drawImage(base, pad.l, pad.t);
  const lw = layer?.lw ?? Math.max(3, (base?.naturalWidth || c.width) / 300);
  items.forEach((it, i) => {
    if (i === hide || it.hidden) return;
    g.strokeStyle = g.fillStyle = it.color; g.lineWidth = lw; g.lineCap = g.lineJoin = "round";
    if (it.t === "img" && it.el) g.drawImage(it.el, it.x, it.y, it.w, it.h);
    else if (it.t === "box") g.strokeRect(it.x, it.y, it.w, it.h);
    else if (it.t === "ellipse") { g.beginPath(); g.ellipse(it.x + it.w / 2, it.y + it.h / 2, Math.abs(it.w) / 2, Math.abs(it.h) / 2, 0, 0, Math.PI * 2); g.stroke(); }
    else if (it.t === "line") { g.beginPath(); g.moveTo(it.x, it.y); g.lineTo(it.x + it.w, it.y + it.h); g.stroke(); }
    else if (it.t === "shape" && isSticker(it.shape)) {
      const x = Math.min(it.x, it.x + it.w), y = Math.min(it.y, it.y + it.h), w = Math.abs(it.w), h = Math.abs(it.h);
      g.beginPath();
      if (it.shape === "check") { g.moveTo(x + w * 0.12, y + h * 0.55); g.lineTo(x + w * 0.4, y + h * 0.82); g.lineTo(x + w * 0.88, y + h * 0.18); }
      else if (it.shape === "no") { g.ellipse(x + w / 2, y + h / 2, w * 0.4, h * 0.4, 0, 0, Math.PI * 2); g.moveTo(x + w * 0.22, y + h * 0.22); g.lineTo(x + w * 0.78, y + h * 0.78); }
      else if (it.shape === "chevron") {   // turned about its centre by `rot`
        const cx = x + w / 2, cy = y + h / 2, c = Math.cos(it.rot || 0), s = Math.sin(it.rot || 0);
        const P = (u: number, v: number): [number, number] => { const dx = (u - 0.5) * w, dy = (v - 0.5) * h; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
        g.moveTo(...P(0.3, 0.15)); g.lineTo(...P(0.72, 0.5)); g.lineTo(...P(0.3, 0.85));
      }
      else if (it.shape === "question") { g.save(); g.font = `bold ${h}px "DM Sans", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", x + w / 2, y + h * 0.54); g.restore(); }
      else { g.moveTo(x + w * 0.18, y + h * 0.18); g.lineTo(x + w * 0.82, y + h * 0.82); g.moveTo(x + w * 0.82, y + h * 0.18); g.lineTo(x + w * 0.18, y + h * 0.82); }
      g.lineWidth = Math.max(lw, w * 0.14); g.stroke();
      if (it.text) { g.font = initialsFont(h); g.textBaseline = "bottom"; g.fillText(it.text, x + w * 1.02, y + h); }
    }
    else if (it.t === "shape") { shapePath(g, it.shape || "star", it.x, it.y, it.w, it.h); g.fill(); g.strokeStyle = darker(it.color); g.lineWidth = Math.max(1.5, lw * 0.5); g.stroke(); }
    else if (it.t === "pen" && it.pts && it.pw?.length === it.pts.length && it.pts.length > 1) {   // a stylus stroke: each piece as thick as the pressure there
      const base = g.lineWidth, p = it.pts, w = it.pw;
      for (let k = 1; k < p.length; k++) { g.beginPath(); g.lineWidth = base * (0.35 + 1.3 * (w[k - 1] + w[k]) / 2); g.moveTo(p[k - 1][0], p[k - 1][1]); g.lineTo(p[k][0], p[k][1]); g.stroke(); }
      g.lineWidth = base;
    }
    else if (it.t === "pen" && it.pts) { g.beginPath(); it.pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
    else if (it.t === "arrow") {
      const x2 = it.x + it.w, y2 = it.y + it.h, a = Math.atan2(it.h, it.w), hl = lw * 5;
      g.beginPath(); g.moveTo(it.x, it.y); g.lineTo(x2, y2); g.stroke();
      g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - hl * Math.cos(a - 0.45), y2 - hl * Math.sin(a - 0.45)); g.lineTo(x2 - hl * Math.cos(a + 0.45), y2 - hl * Math.sin(a + 0.45)); g.fill();
    } else if (it.t === "text") {
      g.font = font(it); g.textBaseline = "top";
      const lines = wrapLines(g, it.text || "", textW(it));
      const p = plate(it, g, lines);
      const bg = it.background ?? (it.tip ? it.color : "none");
      if (it.bubble && it.tip) drawBubble(g, it, p, lw);
      else if (bg !== "none") {
        g.save(); g.fillStyle = bg; g.globalAlpha = it.background ? 1 : 0.16; g.beginPath(); if (g.roundRect) g.roundRect(p.x, p.y, p.w, p.h, it.h * 0.35); else g.rect(p.x, p.y, p.w, p.h); g.fill();
        g.globalAlpha = 0.55; g.lineWidth = lw / 2; g.stroke(); g.restore();
      }
      if (it.tip && !it.bubble) {
        const from = plateExit(p, it.tip);
        if (from) { const [tx, ty] = it.tip, a = Math.atan2(ty - from[1], tx - from[0]), hl = lw * 5;
          g.beginPath(); g.moveTo(from[0], from[1]); g.lineTo(tx, ty); g.stroke();
          g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx - hl * Math.cos(a - 0.45), ty - hl * Math.sin(a - 0.45)); g.lineTo(tx - hl * Math.cos(a + 0.45), ty - hl * Math.sin(a + 0.45)); g.fill(); }
      }
      lines.forEach((ln, k) => g.fillText(ln, it.x, it.y + k * it.h * 1.25));
    }
    if (i === sel) { const b = box(it, g); g.save(); g.setLineDash([lw * 2, lw * 2]); g.strokeStyle = "#2f5a96"; g.lineWidth = lw / 2; g.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
      g.setLineDash([]); g.fillStyle = "#2f5a96"; g.fillRect(b.x + b.w - lw * 2, b.y + b.h - lw * 2, lw * 4, lw * 4);
      if (it.tip) { g.beginPath(); g.arc(it.tip[0], it.tip[1], lw * 2.2, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill(); g.lineWidth = lw * 0.7; g.stroke(); }   // the handle that re-aims the arrow
      const rh = rotHandle(it);
      if (rh) { g.beginPath(); g.arc(rh[0], rh[1], lw * 2.2, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill(); g.lineWidth = lw * 0.7; g.stroke(); }   // the handle that turns a chevron
      g.restore(); }
  });
}

/** A comic bubble round a label's words (plate p), its tail or trail of puffs reaching to the tip. Filled with the label's background (white when it
 *  has none: a see-through bubble would show its own seams), outlined in its color. */
function drawBubble(g: CanvasRenderingContext2D, it: Item, p: { x: number; y: number; w: number; h: number }, lw: number) {
  const [tx, ty] = it.tip!, fill = it.background && it.background !== "none" ? it.background : "#ffffff", ow = Math.max(2, lw * 0.6);
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2, dx = tx - cx, dy = ty - cy, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  g.save(); g.lineWidth = ow; g.strokeStyle = it.color; g.fillStyle = fill;
  if (it.bubble === "speech") {
    const rx = p.w / 2 + it.h * 0.35, ry = p.h / 2 + it.h * 0.25, r = Math.min(ry, it.h * 1.1);
    const body = new Path2D(); body.roundRect(cx - rx, cy - ry, rx * 2, ry * 2, r);
    const inside = Math.abs(dx) <= rx && Math.abs(dy) <= ry;
    const bw = Math.min(rx * 0.45, ry * 0.8), tail = new Path2D();   // the tail: a wedge from inside the bubble to the tip
    tail.moveTo(cx - uy * bw, cy + ux * bw); tail.lineTo(tx, ty); tail.lineTo(cx + uy * bw, cy - ux * bw);
    g.fill(body); if (!inside) g.fill(tail);   // two fills: one path would leave a hole where they overlap if they wind opposite ways
    const big = (cut: Path2D) => { const c = new Path2D(); c.rect(-1e5, -1e5, 2e5, 2e5); c.addPath(cut); return c; };
    if (!inside) { const t = new Path2D(); t.moveTo(cx - uy * bw, cy + ux * bw); t.lineTo(tx, ty); t.lineTo(cx + uy * bw, cy - ux * bw); t.closePath();
      g.save(); g.clip(big(t), "evenodd"); g.stroke(body); g.restore();   // the bubble's edge, open where the tail joins
      g.save(); g.clip(big(body), "evenodd"); g.beginPath(); g.moveTo(cx - uy * bw, cy + ux * bw); g.lineTo(tx, ty); g.lineTo(cx + uy * bw, cy - ux * bw); g.stroke(); g.restore(); }
    else g.stroke(body);
  } else {
    const rx = p.w / 2 + it.h * 0.7, ry = p.h / 2 + it.h * 0.55, br = Math.max(it.h * 0.45, Math.min(rx, ry) * 0.38);
    const n = Math.max(8, Math.round(Math.PI * (rx + ry) / (br * 1.25)));
    const puffs: [number, number, number][] = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; puffs.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a), br * (k % 2 ? 0.9 : 1.05)]); }
    // the trail: the further the tip is from the cloud, the more puffs, each smaller than the last
    const edge = 1 / Math.hypot(ux / (rx + br), uy / (ry + br)), gap = d - edge, trail: [number, number, number][] = [];
    let px = -uy, py = ux; if (py > 0.05 || (Math.abs(py) <= 0.05 && px < 0)) { px = -px; py = -py; }
    if (gap > it.h * 0.6) {
      const m = Math.max(1, Math.min(10, Math.round(gap / (it.h * 1.3)))), r0 = it.h * 0.42, r1 = it.h * 0.16;
      for (let k = 0; k < m; k++) { const f = m === 1 ? 0.6 : 0.15 + 0.85 * (k / (m - 1)), r = m === 1 ? (r0 + r1) / 2 : r0 + (r1 - r0) * (k / (m - 1)), s = edge + gap * f - (k === m - 1 ? r : 0);
        const t = (s - edge) / gap, bend = Math.sin(Math.PI * t) * gap * 0.22;   // a cartoony arc, bowed upward (or right when it runs straight up / down)
        trail.push([cx + ux * s + px * bend, cy + uy * s + py * bend, r]); }
    }
    g.lineWidth = ow * 2;   // drawn twice as thick: the fill below covers the inner half (and every seam between puffs)
    const cloud = new Path2D(); cloud.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    puffs.forEach(([x, y, r]) => { const c = new Path2D(); c.arc(x, y, r, 0, Math.PI * 2); g.stroke(c); cloud.addPath(c); });
    g.fill(cloud);
    g.lineWidth = ow; trail.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); });
  }
  g.restore(); g.fillStyle = it.color;
}
/** A chevron's turn handle: just past the point it aims at (null for anything else). */
function rotHandle(it: Item): [number, number] | null {
  if (it.t !== "shape" || it.shape !== "chevron") return null;
  const w = Math.abs(it.w), cx = Math.min(it.x, it.x + it.w) + w / 2, cy = Math.min(it.y, it.y + it.h) + Math.abs(it.h) / 2, a = it.rot || 0, r = w * 0.75;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}
/** Distance from a point to the segment a-b (the eraser's hit test for strokes). */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

const font = (it: Item) => `bold ${it.h}px "DM Sans", sans-serif`;
/** A label's wrap width in canvas px (w; older labels without one wrap at 18 em). */
const textW = (it: Item) => (it.w > 0 ? it.w : it.h * 18);
/** The see-through plate behind a label that has its own arrow: the words' box plus a little padding. */
function plate(it: Item, g: CanvasRenderingContext2D, lines: string[]) {
  const w = Math.max(...lines.map(l => g.measureText(l).width), it.h), px = it.h * 0.45, py = it.h * 0.25;
  return { x: it.x - px, y: it.y - py, w: w + 2 * px, h: lines.length * it.h * 1.25 + 2 * py - it.h * 0.25 };
}
/** Bounding box of an item (normalized, so a box or arrow drawn up / left still hit-tests). */
export function box(it: Item, g?: CanvasRenderingContext2D | null) {
  if (it.t === "pen" && it.pts?.length) { const xs = it.pts.map(p => p[0]), ys = it.pts.map(p => p[1]); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; }
  if (it.t === "text") {   // the words' own box: as wide as the longest line (the wrap width is only the most it may take)
    if (!g) return { x: it.x, y: it.y, w: textW(it), h: (it.text || "").split("\n").length * it.h * 1.25 };
    g.font = font(it); const lines = wrapLines(g, it.text || "", textW(it));
    return { x: it.x, y: it.y, w: Math.min(textW(it), Math.max(it.h, ...lines.map(l => g.measureText(l).width))), h: lines.length * it.h * 1.25 };
  }
  if (it.t === "shape" && isSticker(it.shape) && it.text) {   // the initials beside it are part of the sticker (select / move / grow room)
    const h = Math.abs(it.h); let tw = it.text.length * h * 0.32;
    if (g) { g.save(); g.font = initialsFont(h); tw = g.measureText(it.text).width; g.restore(); }
    return { x: Math.min(it.x, it.x + it.w), y: Math.min(it.y, it.y + it.h), w: Math.abs(it.w) * 1.02 + tw, h };
  }
  return { x: Math.min(it.x, it.x + it.w), y: Math.min(it.y, it.y + it.h), w: Math.abs(it.w), h: Math.abs(it.h) };
}

/** The toolbar's line icons (24 box, drawn with currentColor; each tool has its own colour in editor.css). */
const ICONS: Record<string, string> = {
  select: '<path d="M6 4l12 7-5.5 1.5L10 18z"/>',
  comment: '<path d="M4 6h16v9H10l-4 3v-3H4z"/>',
  text: '<path d="M6 6h12M12 6v13M9 19h6"/>',
  shapes: '<path d="M5 19L18 6M10 6h8v8"/>',
  symbols: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>',
  pen: '<path d="M5 19c3-1 4-6 7-9l3-3 2 2-3 3c-3 3-8 4-9 7z"/><path d="M14 6l4 4"/>',
  erase: '<path d="M9 19h10M5 15l8-9 6 6-6 7H9z"/>',
  crop: '<path d="M7 3v14h14"/><path d="M3 7h14v14"/>',
  interact: '<path d="M8 13V6a1.5 1.5 0 013 0v6M11 11V5a1.5 1.5 0 013 0v6M14 11V6.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a5 5 0 01-4.2-2.3L4 13.5a1.5 1.5 0 012.5-1.6L8 14"/>',
};
const icon = (k: string) => <svg className={`mk-ic mk-ic-${k}`} width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONS[k] }} />;
export const NOPAD: Pad = { t: 0, r: 0, b: 0, l: 0 };
const SIDES: [keyof Pad, string][] = [["t", "Top"], ["r", "Right"], ["b", "Bottom"], ["l", "Left"]];
/** Move items; a label's arrow tip stays where it is (dragging a label re-routes its arrow). */
const shift = (v: Item[], dx: number, dy: number) => v.map(it => ({ ...it, x: it.x + dx, y: it.y + dy, pts: it.pts?.map(([px, py]) => [px + dx, py + dy] as [number, number]) }));
/** Move everything with the picture (white space added on the left / top): arrow tips move too. */
const shiftAll = (v: Item[], dx: number, dy: number) => shift(v, dx, dy).map(it => ({ ...it,
  ...(it.canvasOrigin ? { canvasOrigin: [it.canvasOrigin[0] + dx, it.canvasOrigin[1] + dy] as [number, number] } : {}),
  ...(it.tip ? { tip: [it.tip[0] + dx, it.tip[1] + dy] as [number, number] } : {}) }));

/** History snapshots keep their own canvas origin: undo/redo after expansion stays aligned with the picture. */
export const itemsAtPad = (items: Item[], pad: Pick<Pad, "l" | "t">): Item[] => items.map(it => {
  const origin = it.canvasOrigin;
  return origin ? shiftAll([it], pad.l - origin[0], pad.t - origin[1])[0] : { ...it, canvasOrigin: [pad.l, pad.t] };
});

/** A live layer flattened for an export (Save to deck, Copy): the host's snapshot of its content (w x h css px) with the marks on top, at `scale`. */
export function flattenLive(under: CanvasImageSource, live: Live, items: Item[], scale = 2, lw = LIVE_LW): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = Math.round(live.w * scale); c.height = Math.round(live.h * scale);
  draw(c, null, items.map(it => toPx(it, live)), -1, undefined, -1, { lw, scale, under });
  return c;
}
const LIVE_LW = 2.5;
/** What a host can ask a live layer to do (its own menus: an ROI's "Add label", "Write a note", "Add star"). */
export interface MarkupApi {
  /** open a label pinned to this anchor for typing; an existing one `find` picks is edited instead; `meta` goes on a new one */
  label: (pin: string, opts?: { find?: (it: Item) => boolean; meta?: Record<string, unknown> }) => void;
  /** stamp a filled shape / sticker centred on this anchor */
  stamp: (pin: string, shape: ShapeKind) => void;
}

export function MarkupEditor({ img, items: storedItems, setItems: storeItems, onRedo, onUndo, pad, setPad, active, onCopy, hint = true, textPx, popOut = true, textBg = "none", fit, viewOnly = false, strip, live, api, layout = "bar", ribbon, onCrop }: { img: string; items: Item[]; setItems: (f: (x: Item[]) => Item[], keep?: boolean) => void;
  onRedo: () => void; onUndo: () => void; pad: Pad; setPad: (p: Pad) => void; active: boolean; onCopy?: () => void; hint?: boolean; textPx?: number; popOut?: boolean;
  /** "bar" (default): the toolbar sits on top of the canvas. "dock": the canvas fills the editor and the tools float in a dock at the bottom
   *  (labelled, touch and pen sized), the view controls top right, the text background over the dock while it applies (Inkling app). */ layout?: "bar" | "dock";
  /** The standalone app supplies its file and export commands alongside the editor tools. */ ribbon?: RibbonContent;
  /** Crop tool (shown only when given): the user drags round the part to keep; the host gets that rectangle in canvas px (the picture sits at
   *  pad.l, pad.t) and replaces the picture, marks and pad itself (MarkupApp: one undo step). */ onCrop?: (r: { x: number; y: number; w: number; h: number }) => void;
  /** New text boxes' background: "none" (the site) or a color (the Markup app: white plate + border in the text color). */ textBg?: string;
  /** The Markup app: the canvas always crops to its content, live (shrinks and grows): "marks" = only the marks (a blank page), "picture" = the picture
   *  plus any marks outside it. Off on the site (+ space there instead). */ fit?: "marks" | "picture";
  /** View only (off by default; a host turns it on): the picture and its marks with zoom / Fit / copy, no drawing tools, no edits. */ viewOnly?: boolean;
  /** A film strip along the bottom: the host's pictures (e.g. every image in the picture's folder); picking one is the host's to show. Hidden under 2 pictures. */
  strip?: { items: { id: string; src: string; label: string }[]; sel: string | null; onPick: (id: string) => void };
  /** Live layer (live.ts): marks over the host's live content (an interactive chart) instead of a picture; `img` is ignored. An Interact tool hands the
   *  pointer to the content. */ live?: Live;
  /** filled in with what the host's own menus can ask of a live layer */ api?: { current: MarkupApi | null } }) {
  const items = live ? storedItems.map(it => toPx(it, live)) : itemsAtPad(storedItems, pad);
  const cv = useRef<HTMLCanvasElement>(null);
  // The film strip keeps its picked picture in sight by scrolling ITSELF sideways, only when the pick changes: scrollIntoView on every render
  // scrolled the whole page to the strip (the page jumped whenever the host re-rendered).
  const film = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = film.current, el = box?.querySelector<HTMLElement>(".mk-film-pic.on");
    if (!box || !el) return;
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.left < b.left) box.scrollLeft -= b.left - r.left; else if (r.right > b.right) box.scrollLeft += r.right - b.right;
  }, [strip?.sel]);
  const stage = useRef<HTMLDivElement>(null);
  const [base, setBase] = useState<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<Tool>(live ? "interact" : "select");   // a live layer starts handing the pointer to its content
  const [bubble, setBubble] = useState<"arrow" | "speech" | "thought">("arrow");   // what Comment makes: a label with an arrow, a speech bubble or a thought cloud
  const [color, setColor] = useState("#e5262b");
  const [background, setBackground] = useState(textBg);
  const [backgroundColor, setBackgroundColor] = useState(textBg !== "none" ? textBg : "#ffffff");
  const [sticker, setSticker] = useState<ShapeKind>("check");
  const [initials, setInitialsState] = useState(readInitials);
  const setInitials = (v: string) => { setInitialsState(v); try { localStorage.setItem(INITIALS_KEY, v); } catch { /* storage off: this tab only */ } };
  /** Pick a color: it becomes the drawing color, and a selected mark takes it too. */
  const pickColor = (c: string) => { setColor(c); if (sel >= 0 && items[sel] && items[sel].t !== "img") setItems(v => v.map((it, i) => (i === sel ? { ...it, color: c } : it))); };
  const [canvasScale, setCanvasScale] = useState<number | null>(null);
  const [room, setRoom] = useState<Pad>(NOPAD);   // fit: white space added with + space, kept as a minimum margin around the picture (the crop never takes it)
  const [shape, setShape] = useState<ShapeKind>("star");
  const [zoom, setZoom] = useState(0);   // 0 = fit
  const [sel, setSel] = useState(-1);
  const [tx, setTx] = useState<{ x: number; y: number; left: number; top: number; val: string; i: number; w: number; fontSize?: number; tip?: [number, number]; meta?: Record<string, unknown> } | null>(null);   // the inline text box
  const drag = useRef<{ mode: "new" | "move" | "size" | "tip" | "rot" | "erase" | "crop"; x: number; y: number; i: number; textSize?: { w: number; h: number; bw: number; bh: number; ox: number; oy: number } } | null>(null);
  const [crop, setCrop] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);   // the Crop tool's rectangle while dragging
  const [fitTick, setFitTick] = useState(0);   // bumped on pointer up: a finished drag re-crops
  const padRef = useRef(pad);
  padRef.current = pad;
  const itemsRef = useRef(items); itemsRef.current = items;
  const projection = useRef<{ clientX: number; clientY: number; x: number; y: number; k: number } | null>(null);
  const scrollGoal = useRef<{ left: number; top: number } | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);   // the text background's color picker (opened from the Color button)
  const [pop, setPop] = useState<{ win: Window; host: HTMLElement } | null>(null);   // the editor's own window, while it is popped out
  const W = pop?.win ?? window;   // keys and paste are heard in whichever window holds the editor
  const [stageSize, setStageSize] = useState({ w: 900, h: 480 });
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    // offsetWidth/Height include the scrollbars: clientWidth shrinks when one appears, which refit the canvas, which hid it again (the canvas shook)
    const size = () => setStageSize(s => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    size(); if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(size); observer.observe(el); return () => observer.disconnect();
  }, [pop]);
  useLayoutEffect(() => { if (scrollGoal.current) stage.current?.scrollTo?.(scrollGoal.current); }, [pad, stageSize]);
  const view = useRef({ displayScale: 1, fitScale: 1 });
  // Ctrl + mouse wheel over the workspace zooms the canvas (not the page), keeping the point under the cursor in place
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const { displayScale: cur, fitScale: fs } = view.current, c = cv.current; if (!c) return;
      const z = Math.min(4, Math.max(0.25, (cur * (e.deltaY < 0 ? 1.1 : 1 / 1.1)) / fs)), next = fs * z;
      const r = c.getBoundingClientRect(), px = (e.clientX - r.left) / cur, py = (e.clientY - r.top) / cur;
      const goal = { left: Math.max(0, el.scrollLeft + px * (next - cur)), top: Math.max(0, el.scrollTop + py * (next - cur)) };
      scrollGoal.current = goal;
      setCanvasScale(null); setZoom(z);
      (pop?.win ?? window).requestAnimationFrame(() => el.scrollTo?.(goal));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [pop]);
  useEffect(() => {   // the popup goes when the editor unmounts or the page unloads
    if (!pop) return;
    const shut = () => pop.win.close();
    window.addEventListener("pagehide", shut);
    return () => { window.removeEventListener("pagehide", shut); pop.win.close(); };
  }, [pop]);
  useEffect(() => { const im = new Image(); im.onload = () => setBase(im); im.src = img; setSel(-1); setTx(null); setCanvasScale(null); setRoom(NOPAD); projection.current = null; }, [img]);
  useEffect(() => { const c = cv.current;
    if (c && live) { c.width = live.w; c.height = live.h; draw(c, null, items, tx ? -1 : sel, undefined, tx?.i ?? -1, { lw }); }
    else if (c && base) { c.width = base.naturalWidth + pad.l + pad.r; c.height = base.naturalHeight + pad.t + pad.b; draw(c, base, items, tx ? -1 : sel, pad, tx?.i ?? -1);
      const g = crop && c.getContext("2d");
      if (g) {   // Crop: dim what goes, dashed edge round what stays
        const x = Math.min(crop.x0, crop.x1), y = Math.min(crop.y0, crop.y1), w = Math.abs(crop.x1 - crop.x0), h = Math.abs(crop.y1 - crop.y0), L = Math.max(2, c.width / 400);
        g.save(); g.fillStyle = "rgba(20,24,40,.45)"; g.beginPath(); g.rect(0, 0, c.width, c.height); g.rect(x, y, w, h); g.fill("evenodd");
        g.setLineDash([L * 4, L * 3]); g.lineWidth = L; g.strokeStyle = "#fff"; g.strokeRect(x, y, w, h); g.restore();
      } } });   // every render: a live layer's marks follow its content   // pop: popping out / back mounts a NEW canvas (portal), redraw it
  // Crop to content (fit): after every edit, undo / redo and finished drag, the white space around the content becomes exactly the margin it needs.
  // The pad may go negative (crops into a blank page); marks stay anchored to the picture through their canvasOrigin.
  useEffect(() => {
    if (!fit || !base || drag.current || tx) return;
    const c = cv.current, g = c?.getContext("2d") ?? null, p = padRef.current, Wb = base.naturalWidth, Hb = base.naturalHeight;
    const rects = itemsRef.current.map(it => { const b = box(it, g), m = it.t === "text" ? it.h * 0.5 : lw * 6;
      return { x: Math.min(b.x - m, it.tip?.[0] ?? Infinity), y: Math.min(b.y - m, it.tip?.[1] ?? Infinity), r: Math.max(b.x + b.w + m, it.tip?.[0] ?? -Infinity), b: Math.max(b.y + b.h + m, it.tip?.[1] ?? -Infinity) }; });
    if (fit === "picture" || !rects.length) rects.push({ x: p.l - room.l, y: p.t - room.t, r: p.l + Wb + room.r, b: p.t + Hb + room.b });   // an empty blank page stays the whole page
    let minX = Math.min(...rects.map(q => q.x)), minY = Math.min(...rects.map(q => q.y)), maxX = Math.max(...rects.map(q => q.r)), maxY = Math.max(...rects.map(q => q.b));
    if (fit === "marks" && itemsRef.current.length) { minX -= room.l; minY -= room.t; maxX += room.r; maxY += room.b; }   // a blank page: + space stays around the marks
    const next = { l: Math.ceil(p.l - minX), t: Math.ceil(p.t - minY), r: Math.ceil(maxX - p.l - Wb), b: Math.ceil(maxY - p.t - Hb) };
    if (next.l === p.l && next.t === p.t && next.r === p.r && next.b === p.b) return;
    const scale = c ? c.getBoundingClientRect().width / c.width || 1 : 1;
    setCanvasScale(s => s ?? scale);   // keep the zoom: the page crops around the marks, they don't jump in size
    const goal = scrollGoal.current ?? { left: stage.current?.scrollLeft || 0, top: stage.current?.scrollTop || 0 };
    scrollGoal.current = { left: Math.max(0, goal.left + (next.l - p.l) * scale), top: Math.max(0, goal.top + (next.t - p.t) * scale) };
    padRef.current = next; setPad(next);
  }, [fit, base, storedItems, fitTick, tx, room]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z while the editor is open (never while typing in a field)
  useEffect(() => {
    if (!active || viewOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName || "")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); setSel(-1); onUndo(); } else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); setSel(-1); onRedo(); }
    };
    W.addEventListener("keydown", onKey); return () => W.removeEventListener("keydown", onKey);
  }, [active, viewOnly, onUndo, onRedo, W]);
  const at = (e: { clientX: number; clientY: number }) => { const p = projection.current; if (p) return [p.x + (e.clientX - p.clientX) * p.k, p.y + (e.clientY - p.clientY) * p.k] as [number, number]; const c = cv.current!, r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height] as [number, number]; };
  const lw = live ? LIVE_LW : Math.max(3, (base?.naturalWidth || 900) / 300);
  const th = textPx ?? lw * 9;   // text height in canvas px (the site: 9 x the line width; the Markup app passes 12 pt)
  /** Grow around the actual marks, keeping the picture, labels, pen points and arrow tips together. */
  const setItems = (f: (x: Item[]) => Item[], keep?: boolean) => {
    if (live) {   // the editor edits px marks; the store keeps data / pinned form (an untouched mark stays exactly as stored)
      storeItems(v => { const px = v.map(it => toPx(it, live)), next = f(px); return next.map((p, i) => { const k = px.indexOf(p); return k >= 0 ? v[k] : fromPx(p, next.length === px.length ? v[i] : undefined, live); }); }, keep);
      return;
    }
    // Stamp legacy snapshots before the host saves its undo baseline.
    const before = { ...padRef.current };
    if (storedItems.some(it => !it.canvasOrigin)) storeItems(v => itemsAtPad(v, before), true);
    let next = itemsAtPad(f(itemsRef.current), padRef.current);
    const c = cv.current, old = padRef.current;
    if (base && c && next.length) {
      const g = c.getContext("2d");
      const bounds = next.map(it => { const b = box(it, g); const margin = it.t === "text" ? it.h * 0.5 : lw * 6;
        return { x: Math.min(b.x - margin, it.tip?.[0] ?? Infinity), y: Math.min(b.y - margin, it.tip?.[1] ?? Infinity),
          r: Math.max(b.x + b.w + margin, it.tip?.[0] ?? -Infinity), b: Math.max(b.y + b.h + margin, it.tip?.[1] ?? -Infinity) }; });
      const extra = { l: Math.max(0, Math.ceil(-Math.min(...bounds.map(b => b.x)))), t: Math.max(0, Math.ceil(-Math.min(...bounds.map(b => b.y)))),
        r: Math.max(0, Math.ceil(Math.max(...bounds.map(b => b.r)) - base.naturalWidth - old.l - old.r)),
        b: Math.max(0, Math.ceil(Math.max(...bounds.map(b => b.b)) - base.naturalHeight - old.t - old.b)) };
      if (Object.values(extra).some(Boolean)) {
        const scale = c.getBoundingClientRect().width / c.width || 1;
        setCanvasScale(s => s ?? scale);
        next = shiftAll(next, extra.l, extra.t);
        if (drag.current) { drag.current.x += extra.l; drag.current.y += extra.t; }
        if (projection.current) { projection.current.x += extra.l; projection.current.y += extra.t; }
        const grown = { l: old.l + extra.l, t: old.t + extra.t, r: old.r + extra.r, b: old.b + extra.b };
        padRef.current = grown;
        itemsRef.current = next;
        storeItems(() => next, keep); setPad(grown);
        // Scroll after layout expands, so the original image stays under the same screen coordinates.
        const goal = scrollGoal.current ?? { left: stage.current?.scrollLeft || 0, top: stage.current?.scrollTop || 0 };
        scrollGoal.current = { left: goal.left + extra.l * scale, top: goal.top + extra.t * scale };
        W.requestAnimationFrame(() => { if (scrollGoal.current) stage.current?.scrollTo?.(scrollGoal.current); });
        return;
      }
    }
    itemsRef.current = next; storeItems(() => next, keep);
  };
  const hover = useRef<[number, number] | null>(null);   // the pointer over the canvas (canvas px): pasted / dropped images land centered on it
  const addImage = (f: File | null | undefined, p: [number, number] | null = hover.current) => {
    if (!f || !f.type.startsWith("image/")) return;
    const im = new Image(); im.onload = () => { const W = cv.current?.width || 900, s = Math.min(1, (W * 0.45) / im.naturalWidth), w = im.naturalWidth * s, h = im.naturalHeight * s;
      setItems(x => [...x, { t: "img", x: p ? p[0] - w / 2 : 20, y: p ? p[1] - h / 2 : 20, w, h, color, el: im }]); setTool("select"); };
    im.src = URL.createObjectURL(f);
  };
  useEffect(() => {
    if (!active) return;
    const onPaste = (e: ClipboardEvent) => { if (viewOnly) return; const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith("image/")); if (f) { e.preventDefault(); addImage(f); } };
    W.addEventListener("paste", onPaste); return () => W.removeEventListener("paste", onPaste);
  });
  const g2 = () => { const g = cv.current?.getContext("2d") ?? null; if (g) g.font = `bold ${th}px "DM Sans", sans-serif`; return g; };
  const hit = (x: number, y: number) => { const g = g2(); return items.map((it, k) => [box(it, g), k] as const).reverse().find(([b], n, all) => !items[all[n][1]].hidden && x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6)?.[1] ?? -1; };
  /** The eraser's target under the point: strokes (pen, arrow, box outline) by distance to the line, everything else by its box. */
  const eraseHit = (x: number, y: number, only: (it: Item, k: number) => boolean = () => true) => {
    const g = g2(), tol = lw * 3;
    for (let k = items.length - 1; k >= 0; k--) {
      const it = items[k]; if (it.hidden || !only(it, k)) continue;
      if (it.t === "pen" && it.pts?.length) { const p = it.pts; if (p.some((q, n) => segDist(x, y, q[0], q[1], (p[n + 1] ?? q)[0], (p[n + 1] ?? q)[1]) < tol)) return k; continue; }
      if (it.t === "ellipse") { const rx = Math.abs(it.w) / 2, ry = Math.abs(it.h) / 2, nx = (x - (it.x + it.w / 2)) / (rx || 1), ny = (y - (it.y + it.h / 2)) / (ry || 1);
        if (Math.abs(Math.hypot(nx, ny) - 1) * Math.min(rx, ry) < tol) return k; continue; }   // near the outline
      if (it.t === "arrow" || it.t === "line") { if (segDist(x, y, it.x, it.y, it.x + it.w, it.y + it.h) < tol) return k; continue; }
      if (it.t === "box") { const [a, b, c2, d] = [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]];
        if ([[a, b], [b, c2], [c2, d], [d, a]].some(([p, q]) => segDist(x, y, p[0], p[1], q[0], q[1]) < tol)) return k; continue; }
      const b = box(it, g); if (x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6) return k;
    }
    return -1;
  };
  /** What a placed mark is, in tool terms (a text with an arrow is a label, a check / X shape a sticker). */
  const kindOf = (it: Item): Tool => it.t === "shape" ? (STICKERS.some(s => s.k === it.shape) ? "sticker" : "shape") : it.t === "text" ? (it.tip ? "label" : "text") : it.t === "img" ? "select" : it.t;
  /** A drawing tool over a placed mark of its own kind doesn't place another one (double-click edits it); Shift places anyway. */
  const sameKindAt = (x: number, y: number) => eraseHit(x, y, it => kindOf(it) === tool);
  const penAt = useRef(0);   // when a stylus (S Pen, Surface pen) last touched or hovered: palm rejection ignores fingers for a moment after
  const penErase = useRef(false);   // this stroke erases: the pen's eraser end or its side button is held
  /** A stylus's pressure, or undefined for a mouse / finger / a pen that reports none (0.5 = no data in the spec). */
  const pressure = (e: React.PointerEvent | PointerEvent) => (e.pointerType === "pen" && e.pressure > 0 && e.pressure !== 0.5 ? e.pressure : undefined);
  /** Palm rejection: a touch while a pen is in use (or was in the last 1.5 s) is a resting hand, not a mark. */
  const palm = (e: React.PointerEvent) => { if (e.pointerType === "pen") { penAt.current = Date.now(); return false; } return e.pointerType === "touch" && Date.now() - penAt.current < 1500; };
  const made = useRef<{ i: number; t: number }[]>([]);   // marks placed by recent clicks: a double-click takes them back
  /** Open the inline text box right under the pointer (i = the label being re-edited, -1 = a new one). */
  const openText = (e: { clientX: number; clientY: number }, x: number, y: number, i = -1, tip?: [number, number]) => {
    const st = stage.current!, s = st.getBoundingClientRect(), it = i >= 0 ? items[i] : null;
    const c = cv.current!, r = c.getBoundingClientRect(), k = c.width && r.width ? r.width / c.width : 1;
    const fontSize = Math.max(12, Math.round((it ? it.h : th) * k));
    setTx({ x: it ? it.x : x, y: it ? it.y : y, left: (it ? r.left + it.x * k : e.clientX) - s.left + st.scrollLeft, top: (it ? r.top + it.y * k : e.clientY) - s.top + st.scrollTop, val: it?.text || "", i, w: it ? Math.max(120, textW(it) * k) : tip ? 240 : 320, fontSize, tip });
  };
  /** Client point of a canvas px (a live layer's menus open the text box at an anchor). */
  const clientAt = ([x, y]: [number, number]) => { const c = cv.current!, r = c.getBoundingClientRect(), k = r.width / (c.width || 1); return { clientX: r.left + x * k, clientY: r.top + y * k }; };
  if (api) api.current = live ? {
    label: (pin, opts) => {
      const at = live.pinAt?.(pin); if (!at) return;
      const i = opts?.find ? storedItems.findIndex(it => it.pin === pin && opts.find!(it)) : -1;
      if (i >= 0) { const it = items[i]; openText(clientAt([it.x, it.y]), it.x, it.y, i); return; }
      const dx = at[0] > live.w - 280 ? -240 : 24, dy = at[1] < 80 ? 40 : -32, p: [number, number] = [at[0] + dx, at[1] + dy];
      openText(clientAt(p), p[0], p[1], -1, at); setTx(t => (t ? { ...t, meta: opts?.meta } : t));
    },
    stamp: (pin, kind) => { const at = live.pinAt?.(pin); if (!at) return; const s = 22;
      setItems(v => [...v, { t: "shape", shape: kind, x: at[0] - s / 2, y: at[1] - s / 2, w: s, h: s, color }]); },
  } : null;
  /** Right-click with a drawing tool on or near an anchor: the host's own menu (with Interact the live content hears the click itself). */
  const context = (e: React.MouseEvent) => {
    if (Date.now() - penAt.current < 1500) { e.preventDefault(); return; }   // the S Pen's side button erases; it must not open a menu
    if (!live?.onContext || tool === "interact" || viewOnly) return;
    const pin = live.nearest?.(at(e)); if (!pin) return;
    e.preventDefault(); live.onContext(pin, { clientX: e.clientX, clientY: e.clientY });
  };
  const commitText = () => {
    if (!tx) return;
    const v = tx.val.replace(/\s+$/, "");
    const c = cv.current, k = c ? c.width / c.getBoundingClientRect().width || 1 : 1;   // css px -> canvas px
    const ta = taRef.current;
    const w = (ta?.offsetWidth || tx.w) * k;   // the box's (possibly resized) width = the label's wrap width
    if (tx.i >= 0) setItems(list => (v ? list.map((it, n) => (n === tx.i ? { ...it, text: v, w } : it)) : list.filter((_, n) => n !== tx.i)));
    else if (v) { setItems(list => [...list, { t: "text", x: tx.x, y: tx.y, w, h: th, color, background, text: v, ...(tx.tip ? { tip: tx.tip, ...(bubble !== "arrow" ? { bubble } : {}) } : {}), ...(tx.meta ? { meta: tx.meta } : {}) }]); setSel(items.length); }
    setTx(null);
  };
  const onSizeHandle = (x: number, y: number) => {
    if (sel < 0 || !items[sel] || items[sel].t === "pen") return false;
    if (tool !== "select" && !((tool === "text" || tool === "label") && items[sel].t === "text")) return false;
    const b = box(items[sel], g2()), r = Math.min(lw * 4, Math.max(Math.abs(b.w), Math.abs(b.h)) / 4);   // small marks: a small handle, so dragging the middle still moves it
    return Math.abs(x - (b.x + b.w)) < r && Math.abs(y - (b.y + b.h)) < r;
  };
  const down = (e: React.PointerEvent) => {
    if (tool === "interact" || viewOnly) return;
    if (palm(e)) return;
    // The pen's eraser end (buttons 32) or side button (S Pen: buttons 2) erases, whatever tool is on.
    penErase.current = e.pointerType === "pen" && ((e.buttons & 32) !== 0 || (e.buttons & 2) !== 0 || e.button === 5 || e.button === 2);
    if (penErase.current) {
      const [x, y] = at(e); (e.target as Element).setPointerCapture?.(e.pointerId); setSel(-1); e.preventDefault();
      const i = eraseHit(x, y); setItems(v => (i >= 0 ? v.filter((_, k) => k !== i) : v));
      drag.current = { mode: "erase", x, y, i: -1 }; return;
    }
    if ((e.target as HTMLElement).closest("textarea")) return;
    if (tx) { commitText(); return; }
    const [x, y] = at(e);
    scrollGoal.current = { left: stage.current?.scrollLeft || 0, top: stage.current?.scrollTop || 0 };
    const c0 = cv.current!; projection.current = { clientX: e.clientX, clientY: e.clientY, x, y, k: c0.width / (c0.getBoundingClientRect().width || 1) };
    // a selected label's round handle re-aims its arrow (Select or Label tool)
    if ((tool === "select" || tool === "label") && sel >= 0 && items[sel]?.tip && Math.hypot(x - items[sel].tip![0], y - items[sel].tip![1]) < lw * 4) {
      (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { mode: "tip", x, y, i: sel }; setItems(v => v); return; }
    // a selected chevron's round handle turns it
    const rh = tool === "select" && sel >= 0 && items[sel] ? rotHandle(items[sel]) : null;
    if (rh && Math.hypot(x - rh[0], y - rh[1]) < lw * 4) { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { mode: "rot", x, y, i: sel }; setItems(v => v); return; }
    // the bottom-right resize handle (Select on any item, or Text / Comment on a selected text box)
    if (onSizeHandle(x, y)) {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      const it = items[sel], b = box(it, g2());
      const textSize = it.t === "text" ? { w: textW(it), h: it.h, bw: Math.max(1, b.w), bh: Math.max(1, b.h), ox: b.x + b.w - x, oy: b.y + b.h - y } : undefined;
      drag.current = { mode: "size", x, y, i: sel, textSize }; setItems(v => v); return;
    }
    if (tool === "crop") { (e.target as Element).setPointerCapture?.(e.pointerId); setSel(-1); e.preventDefault(); setCrop({ x0: x, y0: y, x1: x, y1: y }); drag.current = { mode: "crop", x, y, i: -1 }; return; }
    if (tool === "erase") {   // click or drag across marks: each one touched goes (one drag = one undo step)
      (e.target as Element).setPointerCapture?.(e.pointerId); setSel(-1);
      const i = eraseHit(x, y); setItems(v => (i >= 0 ? v.filter((_, k) => k !== i) : v));
      drag.current = { mode: "erase", x, y, i: -1 }; return;
    }
    if (tool === "label") {   // on a label: drag it (its arrow stays on its spot); anywhere else: this point is the new arrow's tip, the label opens beside it
      const i = hit(x, y);
      if (i >= 0 && items[i].t === "text") { (e.target as Element).setPointerCapture?.(e.pointerId); setSel(i); drag.current = { mode: "move", x, y, i }; setItems(v => v); return; }
      e.preventDefault();
      const c = cv.current!, k = c.width / (c.getBoundingClientRect().width || 1), up = y - 60 * k > 0;
      projection.current = null; openText({ clientX: e.clientX + 36, clientY: e.clientY + (up ? -52 : 52) }, x + 36 * k, y + (up ? -52 : 52) * k, -1, [x, y]); return;
    }
    if (tool === "select") {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      const i = hit(x, y);
      setSel(i); if (i >= 0) { drag.current = { mode: "move", x, y, i }; setItems(v => v); } return;
    }
    if (!e.shiftKey && sameKindAt(x, y) >= 0) { projection.current = null; return; }
    if (tool === "text") { e.preventDefault(); projection.current = null; openText(e, x, y); return; }
    (e.target as Element).setPointerCapture?.(e.pointerId);
    // Re-save the current white space with every new mark so drawing in it cannot reset the padding.
    setPad({ ...padRef.current });
    setItems(v => [...v, tool === "sticker" ? { t: "shape", shape: sticker, x, y, w: 0, h: 0, color, ...(initials.trim() ? { text: initials.trim() } : {}) }
      : tool === "shape" ? { t: "shape", shape, x, y, w: 0, h: 0, color }
      : { t: tool, x, y, w: 0, h: 0, color, pts: tool === "pen" ? [[x, y]] : undefined, ...(tool === "pen" && pressure(e) !== undefined ? { pw: [pressure(e)!] } : {}) }]);
    drag.current = { mode: "new", x, y, i: items.length };
    made.current = [...made.current.filter(m => Date.now() - m.t < 600), { i: items.length, t: Date.now() }];
  };
  const move = (e: React.PointerEvent) => {
    if (tool === "interact" && !drag.current) return;
    if (palm(e)) return;
    hover.current = at(e);
    const d = drag.current;
    if (!d) {
      const c = cv.current;
      if (c) {
        const [hx, hy] = at(e);
        if (onSizeHandle(hx, hy)) c.style.cursor = "nwse-resize";
        else if (tool !== "select" && tool !== "erase" && tool !== "label") c.style.cursor = !e.shiftKey && sameKindAt(hx, hy) >= 0 ? "not-allowed" : "";
        else c.style.cursor = "";
      }
      return;
    }
    const [x, y] = at(e);
    if (d.mode === "crop") { setCrop(r => (r ? { ...r, x1: x, y1: y } : r)); return; }
    if (d.mode === "erase") { const i = eraseHit(x, y); if (i >= 0) setItems(v => v.filter((_, k) => k !== i), true); return; }
    setItems(v => v.map((it, k) => {
      if (k !== d.i) return it;
      if (d.mode === "new") {
        if (it.t === "pen") {   // a stylus sends many points per frame: take them all (getCoalescedEvents) so fast strokes stay smooth
          const evs = (e.pointerType === "pen" && e.nativeEvent.getCoalescedEvents?.()) || [], pts = evs.length ? evs.map(c => at(c)) : [[x, y] as [number, number]];
          if (!it.pw) return { ...it, pts: [...(it.pts || []), ...pts] };
          const ps = evs.length ? evs.map(c => pressure(c) ?? 0.5) : [pressure(e) ?? 0.5];
          return { ...it, pts: [...(it.pts || []), ...pts], pw: [...it.pw, ...ps] };
        }
        if (it.t === "shape") { const s = Math.max(Math.abs(x - it.x), Math.abs(y - it.y)); return { ...it, w: x < it.x ? -s : s, h: y < it.y ? -s : s }; }   // a shape stays square-boxed: its drag sets the size
        return { ...it, w: x - it.x, h: y - it.y };
      }
      if (d.mode === "tip") return { ...it, tip: [x, y] as [number, number] };
      if (d.mode === "rot") { const b = box(it); return { ...it, rot: Math.atan2(y - (b.y + b.h / 2), x - (b.x + b.w / 2)) }; }
      const dx = x - d.x, dy = y - d.y;
      if (d.mode === "size") {
        if (it.t === "img") return { ...it, w: Math.max(20, it.w + dx), h: Math.max(20, (it.w + dx) * it.h / it.w) };
        if (it.t === "text" && d.textSize) {
          const { w: origW, h: origH, bw, bh, ox, oy } = d.textSize;
          const sx = Math.max(0.01, (x + ox - it.x) / bw), sy = Math.max(0.01, (y + oy - it.y) / bh);
          const h = Math.max(8, origH * (Math.hypot(sx, sy) / Math.SQRT2)), k = h / origH;
          return { ...it, h, w: Math.max(h * 3, origW * k) };
        }
        return it.t === "pen" ? it : { ...it, w: it.w + dx, h: it.h + dy };
      }
      return shift([it], dx, dy)[0];
    }), true);
    if (d.mode !== "new") { const p = at(e); drag.current = { ...d, x: p[0], y: p[1] }; }
  };
  /** Pointer up: a shape that was only clicked (no drag) becomes the default size (3% of the picture's width) centred on the click. */
  const up = () => {
    const d = drag.current; drag.current = null; penErase.current = false; projection.current = null; setFitTick(n => n + 1);
    if (d?.mode === "crop") {   // the rectangle, kept inside the canvas; a click or a sliver crops nothing
      const c = cv.current, r = crop; setCrop(null);
      if (!c || !r) return;
      const x = Math.max(0, Math.round(Math.min(r.x0, r.x1))), y = Math.max(0, Math.round(Math.min(r.y0, r.y1)));
      const w = Math.min(c.width, Math.round(Math.max(r.x0, r.x1))) - x, h = Math.min(c.height, Math.round(Math.max(r.y0, r.y1))) - y;
      if (w >= 8 && h >= 8) { onCrop?.({ x, y, w, h }); setTool("select"); }
      return;
    }
    if ((d?.mode !== "new" && d?.mode !== "size") || items[d.i]?.t !== "shape") return;
    const s = Math.max(16, Math.round((base?.naturalWidth || 900) * 0.03));
    // a shape dragged up / left has negative w / h: store its box normalized, so the resize handle (bottom right) is always on the corner it shows
    setItems(v => v.map((it, k) => {
      if (k !== d.i || it.t !== "shape") return it;
      if (d.mode === "new" && Math.abs(it.w) < 6 && Math.abs(it.h) < 6) return { ...it, x: it.x - s / 2, y: it.y - s / 2, w: s, h: s };
      return it.w < 0 || it.h < 0 ? { ...it, x: Math.min(it.x, it.x + it.w), y: Math.min(it.y, it.y + it.h), w: Math.abs(it.w), h: Math.abs(it.h) } : it;
    }), true);
  };
  /** Double-click edits any mark: a text / label opens its text, anything else is selected under Select (move, resize).
   *  Marks the two clicks just placed (a different tool over it) are taken back first. */
  const dbl = (e: React.MouseEvent) => {
    if (tool === "interact" || viewOnly) return;
    const [x, y] = at(e), recent = made.current.filter(m => Date.now() - m.t < 600).map(m => m.i); made.current = [];
    const j = eraseHit(x, y, (_, k) => !recent.includes(k)); if (j < 0) return;
    if (recent.length) setItems(v => v.filter((_, k) => !recent.includes(k)));
    const i = j - recent.filter(k => k < j).length;
    if (items[j].t === "text") openText(e, x, y, i); else { setSel(i); setTool("select"); }
  };
  const del = () => { if (sel >= 0) { setItems(v => v.filter((_, k) => k !== sel)); setSel(-1); } };
  /** White space on one side; markup moves with the picture when the space goes on the left / top. */
  const grow = (side: keyof Pad) => {
    const n = Math.round((side === "l" || side === "r" ? base?.naturalWidth || 900 : base?.naturalHeight || 600) * 0.25);
    const next = { ...pad, [side]: pad[side] + n };
    if (fit) setRoom(r => ({ ...r, [side]: r[side] + n }));
    if (next.l !== pad.l || next.t !== pad.t) storeItems(v => shiftAll(itemsAtPad(v, pad), next.l - pad.l, next.t - pad.t), true);
    setPad(next);
  };
  /** Every toolbar tool is the same square button (.srv-tool); a drop-down one carries a small caret in its corner. */
  const T = (t: Tool, label: string, glyph: React.ReactNode, testid?: string, short?: string) => <Btn size="sm" variant="secondary" className="srv-tool" pressed={tool === t} aria-label={label} title={label} data-testid={testid} onClick={() => setTool(t)}>
    {glyph}{short && <span className="mk-lbl">{ribbon && t === "label" ? <><span className="ink-long">{short}</span><span className="ink-short">Note</span></> : short}</span>}
  </Btn>;
  const dock = layout === "dock" && !live;
  const padded = pad.t + pad.r + pad.b + pad.l > 0;
  // Toolbar menus (shapes / symbols drawer, color): one open at a time; a press anywhere outside closes it
  const [menu, setMenu] = useState<"shapes" | "marks" | "color" | null>(null);
  const [drawer, setDrawer] = useState<"shapes" | "marks">("marks");   // what the drawer holds (kept while it slides shut)
  const [pins, setPinsState] = useState<Pins>(readPins);
  const setPins = (p: Pins) => { setPinsState(p); try { localStorage.setItem(PINS_KEY, JSON.stringify(p)); } catch { /* storage off: this tab only */ } };
  const isPinned = (k: "shapes" | "marks" | "color") => (k === "color" ? pins.color : pins.drawer === k);
  const isOpen = (k: "shapes" | "marks" | "color") => menu === k || isPinned(k);
  /** The pin in a flyout: pinning keeps it open (one drawer pin at a time); unpinning closes it. */
  const togglePin = (k: "shapes" | "marks" | "color") => {
    const on = !isPinned(k);
    setPins(k === "color" ? { ...pins, color: on } : { ...pins, drawer: on ? k : null });
    if (k !== "color" && on) setDrawer(k);
    setMenu(null);
  };
  /** A toolbar button: opens / closes its flyout; on a pinned one it unpins and closes. */
  const openMenu = (k: "shapes" | "marks" | "color") => {
    if (isPinned(k)) { togglePin(k); return; }
    if (k !== "color") setDrawer(k);
    setMenu(m => (m === k ? null : k));
  };
  const drawerKind = menu === "shapes" || menu === "marks" ? menu : pins.drawer ?? drawer;
  const drawerOpen = isOpen("shapes") || isOpen("marks");
  const pinBtn = (k: "shapes" | "marks" | "color") => <button type="button" className={`mk-pin${isPinned(k) ? " on" : ""}`} aria-pressed={isPinned(k)} data-testid={`mk-pin-${k}`}
    aria-label={isPinned(k) ? "Unpin (close after each pick)" : "Pin open"} title={isPinned(k) ? "Unpin (close after each pick)" : "Pin open"} onClick={() => togglePin(k)}>
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 1h4l-.5 3.5L9.5 6.5h-7L4.5 4.5zM6 6.5V11" fill={isPinned(k) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg></button>;
  useEffect(() => {
    if (!menu) return;
    const shut = (e: Event) => { if (!(e.target as Element)?.closest?.(".mk-pop-wrap, .mk-drawer")) setMenu(null); };
    W.document.addEventListener("pointerdown", shut); return () => W.document.removeEventListener("pointerdown", shut);
  }, [menu, W]);
  const wide = stageSize.w >= 980;   // a wide editor spells out "Text background"
  type Pick = { id: string; label: string; glyph: string; testid: string; on: boolean; pick: () => void };
  /** Shapes: the drawn outlines (arrow, line, rectangle, circle): drag to draw. */
  const [lastDraw, setLastDraw] = useState<Tool>("arrow");
  const DRAWS: Pick[] = ([["arrow", "Arrow", "➚"], ["line", "Line", "╱"], ["box", "Rectangle", "▭"], ["ellipse", "Circle", "◯"]] as const)
    .map(([t, label, glyph]) => ({ id: t, label, glyph, testid: `mk-mark-${t}`, on: tool === t, pick: () => { setTool(t); setLastDraw(t); } }));
  const drawOn = DRAWS.find(m => m.on), lastDrawn = DRAWS.find(m => m.id === lastDraw) ?? DRAWS[0];
  /** Symbols (filled shapes + stickers): click to stamp, drag to size. */
  const MARKS: Pick[] = [
    ...SHAPES.map(m => ({ id: m.k, label: m.label, glyph: m.glyph, testid: `mk-shape-${m.k}`, on: tool === "shape" && shape === m.k, pick: () => { setTool("shape"); setShape(m.k); } })),
    ...STICKERS.map(m => ({ id: m.k, label: m.label, glyph: m.glyph, testid: `mk-sticker-${m.k}`, on: tool === "sticker" && sticker === m.k, pick: () => { setTool("sticker"); setSticker(m.k); } })),
  ];
  const markOn = MARKS.find(m => m.on);
  const lastMark = MARKS.find(m => m.id === shape) ?? MARKS[0];
  const drawerBtns = (list: Pick[], gapAt = -1) => list.map((m, n) => <Btn key={m.testid} size="sm" className={`srv-tool mk-shape${n === gapAt ? " mk-gap" : ""}`} style={{ "--i": n } as React.CSSProperties} pressed={m.on} aria-label={m.label} title={m.label} data-testid={m.testid} onClick={() => { m.pick(); setMenu(null); }}>{m.glyph}</Btn>);   // a pinned drawer stays open (isOpen)
  const caret = <span className="mk-caret" aria-hidden="true">▾</span>;
  const initialsBox = tool === "sticker" && <input className="mk-initials" type="text" maxLength={4} size={5} aria-label="Initials on stickers" data-testid="mk-initials" placeholder="Initials" title="Your initials, added beside each sticker (leave empty for none)" value={initials} onChange={e => setInitials(e.target.value)} />;
  const removeSpace = () => { if (pad.l || pad.t) storeItems(v => shiftAll(itemsAtPad(v, pad), -pad.l, -pad.t), true); scrollGoal.current = null; setPad(NOPAD); setRoom(NOPAD); setCanvasScale(null); };
  /** Move the editor into its own window: same styles, theme and edition as the page; closing that window brings it back. */
  const popOutNow = () => {
    const fw = (base?.naturalWidth || 900) + pad.l + pad.r, fh = (base?.naturalHeight || 600) + pad.t + pad.b;
    const w = Math.min(screen.availWidth - 40, Math.max(760, fw + 60)), h = Math.min(screen.availHeight - 40, Math.max(560, fh + 170));
    const win = window.open("", "", `popup,width=${Math.round(w)},height=${Math.round(h)}`);
    if (!win) { alert("The browser blocked the new window. Allow popups for this site and try again."); return; }
    const d = win.document;
    d.title = "Inkling";
    for (const a of Array.from(document.documentElement.attributes)) d.documentElement.setAttribute(a.name, a.value);
    document.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('link[rel="stylesheet"], style').forEach(n => {
      const c = n.cloneNode(true) as HTMLLinkElement | HTMLStyleElement;
      if (n instanceof HTMLLinkElement) (c as HTMLLinkElement).href = n.href;   // absolute, so it loads in the blank window
      d.head.appendChild(c);
    });
    d.body.className = `${document.body.className} srv-popbody`;
    const host = d.createElement("div"); host.className = "srv-pop"; d.body.appendChild(host);
    win.addEventListener("pagehide", () => { setTx(null); setPop(null); });
    setTx(null); setPop({ win, host });
  };
  const bringBack = () => { setTx(null); setPop(null); };
  const popBtn = popOut && (pop
    ? <Btn size="sm" variant="ghost" icon="contract" label="Bring the editor back into the page" data-testid="mk-popin" onClick={bringBack} />
    : <Btn size="sm" variant="ghost" icon="external" label="Open in its own window" data-testid="mk-popout" onClick={popOutNow} />);
  const canvasW = (base?.naturalWidth || 900) + pad.l + pad.r, canvasH = (base?.naturalHeight || 600) + pad.t + pad.b;
  const DOCK_H = dock && !ribbon && !viewOnly ? 96 : 0;   // the floating dock covers the bottom of the stage: fit and centre above it
  const margin = ribbon ? 36 : 72;
  const fitScale = Math.min(1, Math.max(1, stageSize.w - 2 * margin) / canvasW, Math.max(1, stageSize.h - 2 * margin - DOCK_H) / canvasH);
  const displayScale = canvasScale ?? fitScale * (zoom || 1);
  view.current = { displayScale, fitScale };
  // Keep the four space controls inside the workspace even at Fit.
  const mL = dock ? Math.max(margin, Math.round((stageSize.w - canvasW * displayScale) / 2)) : 72, mT = dock ? Math.max(margin, Math.round((stageSize.h - DOCK_H - canvasH * displayScale) / 2)) : 72;
  const textBackground = items[sel]?.t === "text" ? items[sel].background ?? (items[sel].tip ? items[sel].color : "none") : background;
  const toolIcon = (name: React.ComponentProps<typeof RibbonIcon>["name"], embedded: string) => ribbon ? <RibbonIcon name={name} /> : icon(embedded);
  const cropTool = onCrop && T("crop", "Crop: drag round the part to keep", toolIcon("Crop", "crop"), "mk-crop", "Crop");
  const freehand = <>
      {T("pen", "Draw", toolIcon("Draw", "pen"), undefined, "Draw")}
      {T("erase", "Eraser: click or drag across marks to remove them", toolIcon("Eraser", "erase"), undefined, "Eraser")}
    </>;
  const commentTool = T("label", "Comment: click what you point at, then type (it gets its own arrow)", toolIcon("Comment", "comment"), "mk-label", "Comment");
  const toolsJsx = <>{live && T("interact", "Interact: use the chart itself (hover, zoom, its own menus)", icon("interact"), "mk-interact", "Interact")}{T("select", "Select, move, resize", toolIcon("Select", "select"), undefined, "Select")}
      {ribbon ? freehand : commentTool}
      {T("text", "Text label", toolIcon("Text", "text"), undefined, "Text")}
      {ribbon && commentTool}
      <span className="mk-pop-wrap"><Btn size="sm" variant="secondary" className="srv-tool" pressed={!!drawOn} aria-label="Shapes" aria-expanded={drawerOpen && drawerKind === "shapes"} data-testid="mk-draws" title="Shapes: arrow, line, rectangle, circle (drag to draw)"
          onClick={() => { if (!drawOn) lastDrawn.pick(); openMenu("shapes"); }}>{dock ? toolIcon("Shapes", "shapes") : (drawOn ?? lastDrawn).glyph}{dock && <span className="mk-lbl">Shapes</span>}{caret}</Btn></span>
      <span className="mk-pop-wrap"><Btn size="sm" variant="secondary" className="srv-tool" pressed={!!markOn} aria-label="Symbols" aria-expanded={drawerOpen && drawerKind === "marks"} data-testid="mk-shapes" title="Symbols: filled shapes and stickers (click to stamp, drag to size)"
          onClick={() => { if (!markOn) lastMark.pick(); openMenu("marks"); }}>{dock ? toolIcon("Symbols", "symbols") : (markOn ?? lastMark).glyph}{dock && <span className="mk-lbl">Symbols</span>}{caret}</Btn></span>
      {!ribbon && <>{initialsBox}{freehand}{cropTool}</>}
      <span className="mk-pop-wrap"><Btn size="sm" variant="secondary" className="srv-tool" aria-label="Drawing color" aria-expanded={isOpen("color")} data-testid="mk-color" title="Drawing color" onClick={() => openMenu("color")}><span className="mk-swatch" style={{ background: color }} />{dock && <span className="mk-lbl">{ribbon ? "Color" : "Colour"}</span>}{caret}</Btn>
        {isOpen("color") &&<span className="mk-pop mk-dots" role="group" aria-label="Colors">{DOTS.map(c => <button key={c} type="button" className={`mk-dot${color === c ? " on" : ""}`} style={{ background: c }} aria-label={c} aria-pressed={color === c} onClick={() => { pickColor(c); setMenu(null); }} />)}
          <label className="srv-color mk-any" title="Any color"><input type="color" aria-label="Any color" value={color} onChange={e => pickColor(e.target.value)} /></label>{pinBtn("color")}</span>}</span></>;
  const selTip = tool !== "label" && items[sel]?.t === "text" && !!items[sel].tip;   // Comment on: the style is for the next one (the one just placed stays as it is)
  const bubbleNow = selTip ? items[sel].bubble ?? "arrow" : bubble;
  const pickBubble = (b: "arrow" | "speech" | "thought") => { setBubble(b); if (selTip) setItems(v => v.map((it, i) => { if (i !== sel) return it; const { bubble: _, ...rest } = it; return b === "arrow" ? rest : { ...rest, bubble: b }; })); };
  const textBgJsx = <>
      {(tool === "label" || selTip) && <span className="mk-bubble" role="group" aria-label="Comment style">
        {([["arrow", "Arrow", "A label with an arrow"], ["speech", "Speech", "Speech bubble: click who's talking, then type"], ["thought", "Thought", "Thought cloud: click who's thinking, then type (the further away, the more little puffs)"]] as const)
          .map(([k, l, t]) => <Btn key={k} size="sm" pressed={bubbleNow === k} aria-label={`${l} comment`} title={t} data-testid={`mk-bubble-${k}`} onClick={() => pickBubble(k)}>{l}</Btn>)}
      </span>}
      <span className="mk-background" role="group" aria-label="Text box background">
        {wide && <span>Text background</span>}
        <Btn size="sm" pressed={textBackground === "none"} onClick={() => { setBackground("none"); if (items[sel]?.t === "text") setItems(v => v.map((it, i) => i === sel ? { ...it, background: "none" } : it)); }}>None</Btn>
        {/* Color carries its own swatch: the first click turns the background on, a click while it's on opens the color picker */}
        <span className="mk-bgpick">
          <Btn size="sm" pressed={textBackground !== "none"} aria-label="Color" title={textBackground !== "none" ? "Pick the text background color" : "Give text boxes a background color"}
            onClick={() => { if ((items[sel]?.t === "text" ? items[sel].background ?? "none" : background) !== "none") { bgInput.current?.click(); return; } /* a set color: pick another (a label's default tint isn't one) */ setBackground(backgroundColor); if (items[sel]?.t === "text") setItems(v => v.map((it, i) => i === sel ? { ...it, background: backgroundColor } : it)); }}>
            Color <span className="mk-swatch" style={{ background: /^#[0-9a-f]{6}$/i.test(textBackground) ? textBackground : backgroundColor }} /></Btn>
          <input ref={bgInput} type="color" className="mk-bginput" tabIndex={-1} aria-label="Text background color" value={/^#[0-9a-f]{6}$/i.test(textBackground) ? textBackground : backgroundColor}
            onChange={e => { const bg = e.target.value; setBackground(bg); setBackgroundColor(bg); if (items[sel]?.t === "text") setItems(v => v.map((it, i) => i === sel ? { ...it, background: bg } : it)); }} /></span>
      </span></>;
  const undo = () => { setSel(-1); onUndo(); };
  const redo = () => { setSel(-1); onRedo(); };
  const historyJsx = <>
      <Btn size="sm" variant="ghost" icon={ribbon ? undefined : "undo"} title="Undo (Ctrl+Z)" aria-label="Undo (Ctrl+Z)" data-testid="srv-undo" onClick={undo}>{ribbon && <><RibbonIcon name="Undo" />Undo</>}</Btn>
      <Btn size="sm" variant="ghost" icon={ribbon ? undefined : "redo"} title="Redo (Ctrl+Y or Ctrl+Shift+Z)" aria-label="Redo (Ctrl+Y or Ctrl+Shift+Z)" data-testid="srv-redo" onClick={redo}>{ribbon && <><RibbonIcon name="Redo" />Redo</>}</Btn>
      <Btn size="sm" variant="ghost" icon={ribbon ? undefined : "trash"} title="Delete selected" aria-label="Delete selected" disabled={sel < 0} onClick={del}>{ribbon && <><RibbonIcon name="Delete" />Delete</>}</Btn></>;
  const addPicture = <label className={ribbon ? "btn ink-file" : "srv-up"}>{ribbon && <RibbonIcon name="Add image" />}<PickerInput type="file" accept="image/*" aria-label="Add image" onFiles={files => addImage(files[0])} />Add image</label>;
  const viewJsx = <>
      {!live && <><Btn size="sm" variant="ghost" pressed={!zoom && !canvasScale} onClick={() => { scrollGoal.current = null; stage.current?.scrollTo?.(0, 0); setZoom(0); setCanvasScale(null); }}>Fit</Btn>
      <Btn size="sm" variant="ghost" icon="minus" label="Zoom out" onClick={() => { setCanvasScale(null); setZoom(z => Math.max(0.25, (z || 1) / 1.25)); }} />
      {ribbon && base && <span className="ink-zoom">{Math.round(displayScale * 100)}%</span>}
      <Btn size="sm" variant="ghost" icon="plus" label="Zoom in" onClick={() => { setCanvasScale(null); setZoom(z => Math.min(4, (z || 1) * 1.25)); }} />
      {!viewOnly && padded && !ribbon && <Btn size="sm" variant="ghost" onClick={removeSpace}>Remove space</Btn>}
      {!viewOnly && !ribbon && addPicture}</>}</>;
  const endJsx = <>
      <span className="mk-end">{onCopy && <Btn size="sm" variant="ghost" icon="copy" label="Copy this figure with its markup" data-testid="mk-copy" onClick={onCopy} />}{popBtn}</span></>;
  const drawerJsx = <>
      {/* the Symbols drawer: slides down under the toolbar over the canvas (an overlay, so the canvas never jumps when it closes) */}
      {/* (not .mk-pop-wrap: that class's position: relative / inline-flex kept the drawer in the toolbar row) */}
      {!viewOnly && <div className={`mk-drawer${drawerOpen ? " open" : ""}`} role="group" aria-label={drawerKind === "shapes" ? "Shape choices" : "Symbol choices"} aria-hidden={!drawerOpen} inert={!drawerOpen} data-testid="mk-drawer">
        <div className="mk-drawer-in">{drawerKind === "shapes" ? drawerBtns(DRAWS) : drawerBtns(MARKS, SHAPES.length)}{pinBtn(drawerKind)}</div>
      </div>}</>;
  // the text background applies while writing or with a text box selected: in the dock it only shows then
  const textBgNow = tool === "text" || tool === "label" || items[sel]?.t === "text";
  const toolName = drawOn?.label ?? markOn?.label ?? ({
    select: "Select", label: "Comment", text: "Text", pen: "Draw", erase: "Eraser", crop: "Crop",
  } as Partial<Record<Tool, string>>)[tool] ?? tool;
  const ed = <div className={`srv-ed${dock ? " mk-dock" : ""}`} data-testid="srv-editor">
    {ribbon ? <>
      <Ribbon content={ribbon} viewOnly={viewOnly} addImage={!viewOnly && addPicture} undo={undo} redo={redo}
        edit={<>{historyJsx}{cropTool}<Btn size="sm" disabled={!padded} title="Remove space" aria-label="Remove space" onClick={removeSpace}><RibbonIcon name="Trim" />Trim</Btn></>}
        markup={toolsJsx} drawer={drawerJsx} />
      {!ribbon.collapsed && !viewOnly && (textBgNow || initialsBox) && <div className="ink-context" data-testid="mk-float-text">{textBgNow && textBgJsx}{initialsBox}</div>}
    </> : dock ? <>
      {!viewOnly && <div className="srv-bar mk-dockbar" role="toolbar" aria-label="Inkling tools">{toolsJsx}<span className="srv-sep" />{historyJsx}{drawerJsx}</div>}
      {!viewOnly && textBgNow && <div className="mk-float mk-float-text" data-testid="mk-float-text">{textBgJsx}</div>}
      <div className="mk-float mk-float-view" role="toolbar" aria-label="View">{viewJsx}{endJsx}</div>
    </> : <div className="srv-bar" role="toolbar" aria-label={viewOnly ? "View tools" : "Markup tools"}>
      {!viewOnly && <>{toolsJsx}
      <span className="srv-sep" />
      {textBgJsx}
      <span className="srv-sep" />
      {historyJsx}
      <span className="srv-sep" /></>}
      {viewJsx}
      {endJsx}
      {drawerJsx}
    </div>}
    <div className={`srv-stage${live ? " mk-live" : ""}`} ref={stage} onContextMenu={context} aria-label={viewOnly ? "Picture (view only)" : "Markup canvas and surrounding workspace"} onPointerDown={viewOnly ? undefined : down} onPointerMove={viewOnly ? undefined : move} onPointerUp={viewOnly ? undefined : up} onPointerCancel={() => { drag.current = null; projection.current = null; }} onDoubleClick={viewOnly ? undefined : dbl}
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!viewOnly) addImage(e.dataTransfer.files[0], at(e)); }} onPointerLeave={() => { hover.current = null; }}
      tabIndex={0} onKeyDown={e => { if (!viewOnly && !tx && (e.key === "Delete" || e.key === "Backspace") && sel >= 0) { e.preventDefault(); del(); } }}>
      <div className="srv-workspace" style={live ? undefined : { width: Math.max(stageSize.w + pad.l * displayScale, canvasW * displayScale + mL + margin), height: Math.max(stageSize.h + pad.t * displayScale, canvasH * displayScale + mT + margin + DOCK_H), ...(dock ? { padding: `${mT}px ${margin}px ${margin + DOCK_H}px ${mL}px` } : {}) }}>
        {live && <div className="mk-live-node" data-testid="mk-live">{live.node}</div>}
        <canvas ref={cv} className={`srv-cv ${viewOnly || tool === "interact" ? "t-view" : `t-${tool}`}`} data-pass={live && (viewOnly || tool === "interact") ? "" : undefined} style={live ? undefined : { width: canvasW * displayScale, maxWidth: "none" }} />
        {/* expand the canvas: an arrow on each side adds white space there (room for comments) */}
        {!viewOnly && !live && SIDES.map(([sd, name]) => { const cw = canvasW * displayScale, ch = canvasH * displayScale;
          const pos = sd === "t" ? { left: mL + cw / 2 - 13, top: mT - 32 } : sd === "b" ? { left: mL + cw / 2 - 13, top: mT + ch + 6 } : sd === "l" ? { left: mL - 32, top: mT + ch / 2 - 13 } : { left: mL + cw + 6, top: mT + ch / 2 - 13 };
          return <button key={sd} type="button" className="mk-grow" style={pos} data-testid={`srv-space-${sd}`} aria-label={`Add space: ${name}`} title={`Add white space on the ${name.toLowerCase()}`}
            onPointerDown={e => e.stopPropagation()} onClick={() => grow(sd)}>{{ t: "↑", r: "→", b: "↓", l: "←" }[sd]}</button>; })}
      </div>
      {tx && <textarea ref={taRef} className="srv-tx" data-testid="srv-textbox" autoFocus aria-label="Label text" rows={5} value={tx.val} placeholder="Type a note. Ctrl+Enter or click outside places it, Esc cancels."
        style={{ left: tx.left, top: tx.top, width: tx.w, color, ...(tx.fontSize ? { fontSize: tx.fontSize } : {}) }} onChange={e => setTx({ ...tx, val: e.target.value })}
        onKeyDown={e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitText(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTx(null); } }} onBlur={commitText} />}
    </div>
    {ribbon && <footer className="ink-status">
      <span className="ink-active" title={viewOnly ? undefined : toolName}>{viewOnly ? "View" : toolName}</span>
      <span className="ink-count">{items.length} {items.length === 1 ? "mark" : "marks"}</span>
      {base && <span className="ink-size"><RibbonIcon name="image" />{canvasW} × {canvasH} px</span>}
      <span className="mka-msg" role="status" title={ribbon.message} data-in-title={ribbon.messageInTitle || undefined}>{ribbon.message}</span>
      <div role="toolbar" aria-label="View">{viewJsx}{endJsx}</div>
    </footer>}
    {strip && strip.items.length > 1 && <div ref={film} className="mk-film" role="listbox" aria-label="Pictures" data-testid="mk-film">
      {strip.items.map(p => <button key={p.id} type="button" role="option" aria-selected={p.id === strip.sel} aria-label={p.label} title={p.label} className={`mk-film-pic${p.id === strip.sel ? " on" : ""}`}
        data-testid={`mk-film-${p.id}`} onClick={() => strip.onPick(p.id)}>
        <img src={p.src} alt="" loading="lazy" draggable={false} /></button>)}
    </div>}
    {hint && !viewOnly && <p className="sub2 srv-hint">Draw anywhere in the surrounding workspace; the canvas grows to include your marks. Paste (Ctrl+V) or drop an image to add a layer. Text: click and type (Ctrl+Enter places it, Esc cancels); double-click to edit. Select a text box to change its background color or choose None. A Comment keeps its arrow on the same spot when you move the text.</p>}
  </div>;
  if (!pop) return ed;
  return <>
    <div className="srv-ed srv-popped" data-testid="srv-popped">
      <span className="sub2">The markup editor is open in its own window. Edits there land here.</span>
      <Btn size="sm" variant="ghost" icon="external" onClick={() => pop.win.focus()}>Show window</Btn>
      <Btn size="sm" variant="ghost" icon="contract" onClick={bringBack}>Bring back here</Btn>
    </div>
    {createPortal(ed, pop.host)}
  </>;
}

/** A figure + its markup flattened to one canvas (what Copy / the .pptx export carry). */
export function flattenMarkup(img: string, items: Item[], pad: Pad = NOPAD): Promise<HTMLCanvasElement> {
  return new Promise((ok, bad) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => { const c = document.createElement("canvas"); c.width = im.naturalWidth + pad.l + pad.r; c.height = im.naturalHeight + pad.t + pad.b; draw(c, im, items, -1, pad); ok(c); };
    im.onerror = () => bad(new Error("figure not loaded"));
    im.src = img;
  });
}
