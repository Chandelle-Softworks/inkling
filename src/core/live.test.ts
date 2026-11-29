import { describe, expect, it } from "vitest";
import { fromPx, toPx, type Live, type XY } from "./live";
import type { Item } from "./types";

// a chart: data x 0..100 -> px 0..400, data y 0..10 -> px 300..0; one anchor (ROI "7") at data (50, 5) -> px (200, 150)
const toPxF = ([x, y]: XY): XY => [x * 4, 300 - y * 30], toData = ([x, y]: XY): XY => [x / 4, (300 - y) / 30];
const L: Live = { node: null, w: 400, h: 300, toPx: toPxF, toData, pinAt: p => (p === "7" ? [200, 150] : null),
  nearest: ([x, y]) => (Math.hypot(x - 200, y - 150) < 16 ? "7" : null), clip: { l: 10, t: 10, r: 10, b: 10 } };

describe("live layer (marks stored in the content's units)", () => {
  it("a box is stored in data units and drawn back in px; a zoom (new scales) keeps it on the same data", () => {
    const px: Item = { t: "box", x: 40, y: 270, w: 80, h: -60, color: "#f00" };
    const s = fromPx(px, undefined, L);
    expect(s).toMatchObject({ x: 10, y: 1, w: 20, h: 2 });
    expect(toPx(s, L)).toMatchObject({ x: 40, y: 270, w: 80, h: -60, hidden: false });
    const zoomed: Live = { ...L, toPx: ([x, y]) => [x * 8, 300 - y * 60] };
    expect(toPx(s, zoomed)).toMatchObject({ x: 80, y: 240, w: 160, h: -120 });
  });
  it("a label dropped on an anchor pins to it and follows it; with the anchor gone it is hidden, never lost", () => {
    const px: Item = { t: "text", x: 230, y: 110, w: 200, h: 14, color: "#f00", text: "odd ROI", tip: [203, 148] };
    const s = fromPx(px, undefined, L);
    expect(s.pin).toBe("7"); expect([s.x, s.y]).toEqual([30, -40]);
    const moved: Live = { ...L, pinAt: () => [100, 100] };
    expect(toPx(s, moved)).toMatchObject({ tip: [100, 100], x: 130, y: 60 });
    expect(toPx(s, { ...L, pinAt: () => null }).hidden).toBe(true);
    expect(fromPx({ ...toPx(s, { ...L, pinAt: () => null }) }, s, L)).toBe(s);
  });
  it("a label tip dragged away from every anchor unpins and stays put in data", () => {
    const s = fromPx({ t: "text", x: 230, y: 110, w: 200, h: 14, color: "#f00", text: "x", tip: [203, 148] }, undefined, L);
    const u = fromPx({ ...toPx(s, L), tip: [40, 270] }, s, L);
    expect(u.pin).toBeUndefined(); expect(u.tip).toEqual([10, 1]);
  });
  it("a star snaps its centre to a nearby anchor; marks whose anchor leaves the plot area are hidden", () => {
    const s = fromPx({ t: "shape", shape: "star", x: 190, y: 140, w: 22, h: 22, color: "#f00" }, undefined, L);
    expect(s.pin).toBe("7");
    expect(toPx(s, L)).toMatchObject({ x: 189, y: 139 });
    expect(toPx({ t: "box", x: 110, y: 1, w: 1, h: 1, color: "#f00" }, L).hidden).toBe(true);   // x 110 -> 440 px, past the right edge
  });
  it("host fields ride along untouched", () => {
    expect(fromPx({ t: "line", x: 0, y: 300, w: 40, h: -30, color: "#f00", meta: { id: "a1", note: true } }, undefined, L).meta).toEqual({ id: "a1", note: true });
  });
});
