import { describe, expect, it } from "vitest";
import { plateExit, wrapLines } from "./geom";

describe("wrapLines", () => {
  const g = { measureText: (t: string) => ({ width: t.length * 10 }) };
  it("keeps newlines and wraps words at the width", () => {
    expect(wrapLines(g, "one two three\nfour", 80)).toEqual(["one two", "three", "four"]);
    expect(wrapLines(g, "averyveryverylongword x", 50)).toEqual(["averyveryverylongword", "x"]);
  });
});

describe("plateExit (a label's own arrow leaves its plate at the edge facing the tip)", () => {
  const b = { x: 100, y: 100, w: 200, h: 40 };   // center 200, 120
  it("exits through the side the tip is on", () => {
    expect(plateExit(b, [500, 120])).toEqual([300, 120]);   // straight right
    expect(plateExit(b, [200, 20])).toEqual([200, 100]);    // straight up
    const [x, y] = plateExit(b, [400, 320])!;               // down-right: leaves through the bottom edge
    expect(y).toBe(140); expect(x).toBeCloseTo(220);
  });
  it("draws no arrow when the tip is inside the plate", () => expect(plateExit(b, [150, 110])).toBeNull());
});
