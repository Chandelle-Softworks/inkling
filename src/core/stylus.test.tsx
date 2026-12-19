// @vitest-environment jsdom
// Stylus (S Pen, Surface pen), 2026-12-19: pressure makes a pen stroke thick and thin, the eraser end or side button erases,
// and a resting palm (touch) is ignored while the pen is in use.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MarkupEditor, NOPAD } from "./MarkupEditor";
import type { Item } from "./types";

class FakeImage { naturalWidth = 640; naturalHeight = 480; onload: (() => void) | null = null; crossOrigin = "";
  set src(_: string) { queueMicrotask(() => this.onload?.()); } }
// jsdom has no PointerEvent: this one carries what the editor reads
class FakePointer extends MouseEvent {
  pointerId: number; pointerType: string; pressure: number;
  constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; this.pointerType = init.pointerType ?? "mouse"; this.pressure = init.pressure ?? 0; }
}
const realImage = globalThis.Image, realPointer = (window as unknown as { PointerEvent?: unknown }).PointerEvent;
beforeEach(() => {
  (globalThis as unknown as { Image: unknown }).Image = FakeImage; (window as unknown as { PointerEvent: unknown }).PointerEvent = FakePointer;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => { cleanup(); (globalThis as unknown as { Image: unknown }).Image = realImage; (window as unknown as { PointerEvent: unknown }).PointerEvent = realPointer; vi.restoreAllMocks(); });

let seen: Item[] = [];
function Host({ start = [] as Item[] }) {
  const [items, set] = useState<Item[]>(start); seen = items;
  return <MarkupEditor img="data:image/png;base64,x" items={items} setItems={f => set(f)} onUndo={() => {}} onRedo={() => {}} pad={NOPAD} setPad={() => {}} active hint={false} />;
}
const canvas = () => document.querySelector<HTMLCanvasElement>("canvas.srv-cv")!;
const mount = async (start?: Item[]) => {
  render(<Host start={start} />); await act(async () => {});
  vi.spyOn(canvas(), "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 640, height: 480, right: 640, bottom: 480, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.click(screen.getByRole("button", { name: "Draw" }));
};
const ev = (type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number, more: PointerEventInit = {}) =>
  act(async () => { fireEvent[type](canvas(), { clientX: x, clientY: y, pointerId: 1, ...more }); });

describe("stylus", () => {
  it("a pen stroke keeps the pressure at each point; a mouse stroke has none", async () => {
    await mount();
    await ev("pointerDown", 100, 100, { pointerType: "pen", pressure: 0.2, buttons: 1 });
    await ev("pointerMove", 150, 120, { pointerType: "pen", pressure: 0.9, buttons: 1 });
    await ev("pointerUp", 150, 120, { pointerType: "pen" });
    expect(seen).toHaveLength(1);
    expect(seen[0].pw).toEqual([0.2, 0.9]);
    expect(seen[0].pts).toHaveLength(2);
    await ev("pointerDown", 300, 300, { pointerType: "mouse", pressure: 0.5, buttons: 1 });
    await ev("pointerMove", 350, 320, { pointerType: "mouse", pressure: 0.5, buttons: 1 });
    await ev("pointerUp", 350, 320);
    expect(seen[1].pw).toBeUndefined();
  });

  it("the side button or eraser end erases the mark under it, whatever tool is on", async () => {
    await mount([{ t: "box", x: 100, y: 100, w: 100, h: 80, color: "#e5262b" }]);
    await ev("pointerDown", 100, 140, { pointerType: "pen", pressure: 0.6, buttons: 2, button: 2 });
    await ev("pointerUp", 100, 140, { pointerType: "pen" });
    expect(seen).toHaveLength(0);
  });

  it("a touch right after the pen is a palm and adds nothing", async () => {
    await mount();
    await ev("pointerMove", 50, 50, { pointerType: "pen" });   // the pen hovering
    await ev("pointerDown", 400, 400, { pointerType: "touch", pointerId: 2, buttons: 1 });
    await ev("pointerMove", 450, 420, { pointerType: "touch", pointerId: 2, buttons: 1 });
    await ev("pointerUp", 450, 420, { pointerType: "touch", pointerId: 2 });
    expect(seen).toHaveLength(0);
  });
});
