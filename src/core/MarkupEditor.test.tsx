// @vitest-environment jsdom
// Regression (2026-11-23): New window / Bring back moves the editor through a portal, which mounts a NEW <canvas>. The draw effect has to run
// for it, or the popped-out (and the returned) editor shows a blank 300x150 canvas.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MarkupEditor, NOPAD, darker, itemsAtPad, draw, flattenMarkup, box } from "./MarkupEditor";
import type { Item, Pad } from "./types";

class FakeImage { naturalWidth = 640; naturalHeight = 480; onload: (() => void) | null = null; crossOrigin = "";
  set src(_: string) { queueMicrotask(() => this.onload?.()); } }

const realImage = globalThis.Image;
beforeEach(() => { (globalThis as unknown as { Image: unknown }).Image = FakeImage; vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); });
afterEach(() => { (globalThis as unknown as { Image: unknown }).Image = realImage; vi.restoreAllMocks(); document.querySelectorAll(".srv-pop").forEach(n => n.remove()); });

const ed = () => render(<MarkupEditor img="data:image/png;base64,x" items={[]} setItems={() => {}} onUndo={() => {}} onRedo={() => {}} pad={NOPAD} setPad={() => {}} active hint={false} />);
const canvas = () => document.querySelector<HTMLCanvasElement>("canvas.srv-cv")!;

describe("MarkupEditor view only", () => {
  it("is off by default; turned on it shows zoom / Fit only and a press on the canvas adds nothing", async () => {
    ed(); await act(async () => {});
    expect(screen.getByTestId("mk-draws")).toBeTruthy();
    cleanup();
    const setItems = vi.fn();
    render(<MarkupEditor img="data:image/png;base64,x" items={[]} setItems={setItems} onUndo={() => {}} onRedo={() => {}} pad={NOPAD} setPad={() => {}} active hint={false} viewOnly />);
    await act(async () => {});
    expect(screen.queryByTestId("mk-draws")).toBeNull(); expect(screen.queryByTestId("srv-undo")).toBeNull(); expect(screen.queryByTestId("srv-space-t")).toBeNull();
    expect(screen.getByRole("button", { name: "Fit" })).toBeTruthy();
    fireEvent.pointerDown(canvas(), { clientX: 100, clientY: 100, pointerId: 1 }); fireEvent.pointerUp(canvas(), { pointerId: 1 });
    expect(setItems).not.toHaveBeenCalled();
  });
});

describe("MarkupEditor live layer", () => {
  it("draws over the host's live content; Interact (the default) lets the pointer through, a drawing tool stores the mark in data units", async () => {
    let seen: Item[] = [];
    function Host() {
      const [items, set] = useState<Item[]>([]); seen = items;
      return <MarkupEditor img="" items={items} setItems={f => set(f)} onUndo={() => {}} onRedo={() => {}} pad={NOPAD} setPad={() => {}} active hint={false}
        live={{ node: <svg data-testid="chart" width={400} height={300} />, w: 400, h: 300, toPx: ([x, y]) => [x * 4, y * 4], toData: ([x, y]) => [x / 4, y / 4] }} />;
    }
    if (!("PointerEvent" in window)) (window as unknown as { PointerEvent: unknown }).PointerEvent = class extends MouseEvent {};
    render(<Host />); await act(async () => {});
    vi.spyOn(canvas(), "getBoundingClientRect").mockImplementation(() => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }));
    expect(screen.getByTestId("chart")).toBeTruthy();
    expect(screen.getByTestId("mk-interact").getAttribute("aria-pressed")).toBe("true");
    expect(canvas().hasAttribute("data-pass")).toBe(true);
    expect(screen.queryByRole("button", { name: "Fit" })).toBeNull();   // the content has its own zoom
    fireEvent.pointerDown(canvas(), { clientX: 40, clientY: 40, pointerId: 1 }); fireEvent.pointerUp(canvas(), { pointerId: 1 });
    expect(seen).toHaveLength(0);
    await act(async () => { screen.getByTestId("mk-draws").click(); });
    await act(async () => { screen.getByRole("button", { name: "Rectangle" }).click(); });
    expect(canvas().hasAttribute("data-pass")).toBe(false);
    fireEvent.pointerDown(canvas(), { clientX: 40, clientY: 40, pointerId: 1 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: 120, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(canvas().parentElement!, { pointerId: 1 });
    expect(seen[0]).toMatchObject({ t: "box", x: 10, y: 10, w: 20, h: 15 });
  });
});

describe("MarkupEditor film strip", () => {
  it("shows the host's pictures along the bottom, rings the shown one, and hands a pick back", async () => {
    const onPick = vi.fn(), items = ["a", "b", "c"].map(id => ({ id, src: `data:image/png;base64,${id}`, label: `Pic ${id}` }));
    render(<MarkupEditor img="data:image/png;base64,x" items={[]} setItems={() => {}} onUndo={() => {}} onRedo={() => {}} pad={NOPAD} setPad={() => {}} active hint={false} viewOnly strip={{ items, sel: "b", onPick }} />);
    await act(async () => {});
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(screen.getByTestId("mk-film-b").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByTestId("mk-film-c")); expect(onPick).toHaveBeenCalledWith("c");
  });
  it("never scrolls the page to the strip (walk 2026-11-29 #19: the page jumped on every re-render)", async () => {
    const spy = vi.fn(); (Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = spy;
    const items = ["a", "b"].map(id => ({ id, src: `data:image/png;base64,${id}`, label: id }));
    const props = { img: "data:image/png;base64,x", items: [], setItems: () => {}, onUndo: () => {}, onRedo: () => {}, pad: NOPAD, setPad: () => {}, active: true, hint: false, viewOnly: true };
    const { rerender } = render(<MarkupEditor {...props} strip={{ items, sel: "a", onPick: () => {} }} />);
    rerender(<MarkupEditor {...props} strip={{ items, sel: "b", onPick: () => {} }} />);
    rerender(<MarkupEditor {...props} strip={{ items, sel: "b", onPick: () => {} }} />);
    await act(async () => {});
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("MarkupEditor pop-out", () => {
  it("draws the picture on the new canvas in the pop-out window and again after bringing it back", async () => {
    ed();
    await act(async () => {});
    expect(canvas().width).toBe(640);
    // the pop-out window = this document + its own events (the editor uses document, events, focus, close)
    const et = new EventTarget();
    vi.spyOn(window, "open").mockReturnValue({ document, focus: () => {}, close: () => {},
      addEventListener: et.addEventListener.bind(et), removeEventListener: et.removeEventListener.bind(et) } as unknown as Window);
    await act(async () => { fireEvent.click(screen.getByTestId("mk-popout")); });
    expect(screen.getByTestId("srv-popped")).toBeTruthy();
    expect(canvas().closest(".srv-pop")).toBeTruthy();
    expect(canvas().width).toBe(640);
    expect(canvas().height).toBe(480);
    await act(async () => { et.dispatchEvent(new Event("pagehide")); });   // closing the window brings the editor back
    expect(screen.queryByTestId("srv-popped")).toBeNull();
    expect(canvas().closest(".srv-pop")).toBeNull();
    expect(canvas().width).toBe(640);
  });
});

describe("MarkupEditor workspace and text backgrounds", () => {
  let seen: Item[], padding: Pad;
  function Host() {
    const [items, set] = useState<Item[]>([{ t: "text", x: 200, y: 100, w: 150, h: 16, color: "#e5262b", text: "Note", tip: [300, 300] }]);
    const [pad, setPad] = useState(NOPAD);
    seen = items; padding = pad;
    return <MarkupEditor img="data:image/png;base64,x" items={items} setItems={f => set(f)} onUndo={() => {}} onRedo={() => {}} pad={pad} setPad={setPad} active hint={false} />;
  }
  async function mount() {
    if (!("PointerEvent" in window)) (window as unknown as { PointerEvent: unknown }).PointerEvent = class extends MouseEvent {};
    render(<Host />); await act(async () => {});
    vi.spyOn(canvas(), "getBoundingClientRect").mockImplementation(() => ({ left: 0, top: 0, width: canvas().width, height: canvas().height, right: canvas().width, bottom: canvas().height, x: 0, y: 0, toJSON: () => ({}) }));
  }
  it("Comment makes speech and thought bubbles; with Select the style buttons change the selected comment", async () => {
    await mount();
    fireEvent.click(screen.getByTestId("mk-label"));
    fireEvent.click(screen.getByTestId("mk-bubble-thought"));
    fireEvent.pointerDown(canvas(), { clientX: 500, clientY: 400, pointerId: 1 });
    fireEvent.change(screen.getByTestId("srv-textbox"), { target: { value: "hmm" } });
    fireEvent.keyDown(screen.getByTestId("srv-textbox"), { key: "Enter", ctrlKey: true });
    expect(seen[1]).toMatchObject({ t: "text", text: "hmm", tip: [500, 400], bubble: "thought" });
    fireEvent.click(screen.getByTestId("mk-bubble-speech"));   // Comment still on: only the next one changes
    expect(seen[1].bubble).toBe("thought");
    fireEvent.click(screen.getByRole("button", { name: "Select, move, resize" }));
    fireEvent.pointerDown(canvas(), { clientX: 205, clientY: 105, pointerId: 2 }); fireEvent.pointerUp(canvas(), { pointerId: 2 });
    fireEvent.click(screen.getByTestId("mk-bubble-speech"));
    expect(seen[0].bubble).toBe("speech");
    fireEvent.click(screen.getByTestId("mk-bubble-arrow"));
    expect(seen[0].bubble).toBeUndefined();
  });
  it("expands on the right and bottom while drawing through the surrounding workspace", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    fireEvent.click(screen.getByRole("button", { name: "Arrow" }));
    fireEvent.pointerDown(canvas(), { clientX: 600, clientY: 400, pointerId: 1 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: 760, clientY: 580, pointerId: 1 });
    fireEvent.pointerUp(canvas().parentElement!, { pointerId: 1 });
    expect(padding.r).toBeGreaterThanOrEqual(120); expect(padding.b).toBeGreaterThanOrEqual(100);
    expect(seen[1]).toMatchObject({ t: "arrow", w: 160, h: 180 });
    expect(canvas().width).toBe(640 + padding.r);
    const flat = await flattenMarkup("x", seen, padding); expect(flat.width).toBe(canvas().width); expect(flat.height).toBe(canvas().height);
  });
  it("draws a line and an outlined circle; symbols sit in a drawer that opens from the Symbols button and closes on a pick", async () => {
    await mount();
    for (const [id, t] of [["Line", "line"], ["Circle", "ellipse"]] as const) {
      await act(async () => { screen.getByTestId("mk-draws").click(); });   // the Shapes drawer holds them
      await act(async () => { screen.getByRole("button", { name: id }).click(); });
      expect(screen.getByTestId("mk-drawer").classList.contains("open")).toBe(false);
      fireEvent.pointerDown(canvas(), { clientX: 100, clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(canvas().parentElement!, { clientX: 180, clientY: 160, pointerId: 1 });
      fireEvent.pointerUp(canvas().parentElement!, { pointerId: 1 });
      expect(seen[seen.length - 1]).toMatchObject({ t, w: 80, h: 60 });
    }
    const drawer = screen.getByTestId("mk-drawer");
    expect(drawer.classList.contains("open")).toBe(false);
    await act(async () => { screen.getByTestId("mk-shapes").click(); });
    expect(drawer.classList.contains("open")).toBe(true);
    await act(async () => { screen.getByTestId("mk-sticker-check").click(); });
    expect(drawer.classList.contains("open")).toBe(false);
  });
  it("a pinned flyout stays open across picks and outside clicks until unpinned", async () => {
    localStorage.removeItem("markup-pins");
    await mount();
    const drawer = screen.getByTestId("mk-drawer");
    await act(async () => { screen.getByTestId("mk-shapes").click(); });
    await act(async () => { screen.getByTestId("mk-pin-marks").click(); });
    await act(async () => { screen.getByTestId("mk-sticker-check").click(); });
    fireEvent.pointerDown(document.body);
    expect(drawer.classList.contains("open")).toBe(true);
    await act(async () => { screen.getByTestId("mk-color").click(); });
    await act(async () => { screen.getByTestId("mk-pin-color").click(); });
    await act(async () => { screen.getByRole("button", { name: "#f2a900" }).click(); });
    expect(screen.getByTestId("mk-pin-color")).toBeTruthy();   // color dots still open
    expect(JSON.parse(localStorage.getItem("markup-pins")!)).toEqual({ drawer: "marks", color: true });
    await act(async () => { screen.getByTestId("mk-pin-marks").click(); });
    expect(drawer.classList.contains("open")).toBe(false);
    await act(async () => { screen.getByTestId("mk-color").click(); });   // the toolbar button unpins + closes too
    expect(screen.queryByTestId("mk-pin-color")).toBeNull();
    localStorage.removeItem("markup-pins");
  });
  it("expands left and top, moves every existing arrow tip with the image, and keeps drag coordinates stable", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    fireEvent.click(screen.getByRole("button", { name: "Arrow" }));
    fireEvent.pointerDown(canvas(), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: -100, clientY: -80, pointerId: 1 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: -130, clientY: -110, pointerId: 1 });
    fireEvent.pointerUp(canvas().parentElement!, { pointerId: 1 });
    expect(padding.l).toBeGreaterThan(130); expect(padding.t).toBeGreaterThan(110);
    expect(seen[0].x - padding.l).toBe(200); expect(seen[0].tip!.map((v, i) => v - (i ? padding.t : padding.l))).toEqual([300, 300]);
    expect(seen[1].w).toBe(-230); expect(seen[1].h).toBe(-210);
    const beforeGrowth = [{ ...seen[0], x: 200, y: 100, tip: [300, 300] as [number, number], canvasOrigin: [0, 0] as [number, number] }];
    expect(itemsAtPad(beforeGrowth, padding)[0]).toMatchObject({ x: seen[0].x, y: seen[0].y, tip: seen[0].tip });
  });
  it("can start an arrow in the workspace outside the image", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    fireEvent.click(screen.getByRole("button", { name: "Arrow" }));
    fireEvent.pointerDown(canvas().parentElement!, { clientX: -40, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: 60, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(canvas().parentElement!, { pointerId: 1 });
    expect(padding.l).toBeGreaterThan(40); expect(seen[1].w).toBe(100);
  });
  it("the existing Add space and Remove space controls keep normalized marks anchored to the image", async () => {
    await mount(); fireEvent.click(screen.getByRole("button", { name: "Select, move, resize" }));
    fireEvent.pointerDown(canvas(), { clientX: 230, clientY: 110, pointerId: 1 }); fireEvent.pointerUp(canvas(), { pointerId: 1 });
    fireEvent.click(screen.getByTestId("srv-space-l")); fireEvent.click(screen.getByTestId("srv-space-t"));
    expect(seen[0].x - padding.l).toBe(200); expect(seen[0].y - padding.t).toBe(100);
    expect(seen[0].tip).toEqual([300 + padding.l, 300 + padding.t]);
    fireEvent.click(screen.getByRole("button", { name: "Remove space" }));
    expect(seen[0]).toMatchObject({ x: 200, y: 100, tip: [300, 300] }); expect(padding).toEqual(NOPAD);
  });
  it("changes and removes the selected text box background", async () => {
    await mount(); fireEvent.click(screen.getByRole("button", { name: "Select, move, resize" }));
    fireEvent.pointerDown(canvas(), { clientX: 230, clientY: 110, pointerId: 1 }); fireEvent.pointerUp(canvas(), { pointerId: 1 });
    fireEvent.click(screen.getByRole("button", { name: /^Color$/ }));
    expect(seen[0].background).toBe("#ffffff");
    fireEvent.change(screen.getByLabelText("Text background color"), { target: { value: "#cceeff" } }); expect(seen[0].background).toBe("#cceeff");
    const picker = vi.spyOn(screen.getByLabelText("Text background color") as HTMLInputElement, "click");   // the picker lives in the Color button: a click while on opens it
    fireEvent.click(screen.getByRole("button", { name: /^Color$/ })); expect(picker).toHaveBeenCalled(); expect(seen[0].background).toBe("#cceeff");
    fireEvent.click(screen.getByRole("button", { name: "None" })); expect(seen[0].background).toBe("none");
  });
  it("renders a custom background in the shared export renderer, and none removes its fill and border", () => {
    const g = { clearRect: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn(), measureText: (s: string) => ({ width: s.length * 8 }), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), roundRect: vi.fn(), fill: vi.fn(), stroke: vi.fn(), fillText: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(g as unknown as CanvasRenderingContext2D);
    const c = document.createElement("canvas"), text: Item = { t: "text", x: 10, y: 10, w: 100, h: 16, text: "Note", color: "#e5262b", background: "#ffffff" };
    draw(c, null, [text], -1); expect(g.roundRect).toHaveBeenCalledOnce();
    g.roundRect.mockClear(); g.stroke.mockClear(); draw(c, null, [{ ...text, background: "none" }], -1);
    expect(g.roundRect).not.toHaveBeenCalled(); expect(g.stroke).not.toHaveBeenCalled(); expect(g.fillText).toHaveBeenLastCalledWith("Note", 10, 10);
  });
});

// Josiah 2026-12-19: "no matter how big the note is it always makes a huge box": a label's box is its words, not its wrap width.
describe("text box size", () => {
  const g = { font: "", measureText: (s: string) => ({ width: s.length * 10 }) } as unknown as CanvasRenderingContext2D;
  const note: Item = { t: "text", x: 10, y: 20, w: 400, h: 20, text: "big ol test", color: "#e5262b", tip: [0, 0] };
  it("a short note's box is as wide as its words", () => expect(box(note, g)).toEqual({ x: 10, y: 20, w: 110, h: 25 }));
  it("a long note still wraps at its width, and the box is the widest line", () => {
    const b = box({ ...note, w: 100, text: "one two three four five six" }, g);
    expect(b.w).toBeLessThanOrEqual(100); expect(b.h).toBeGreaterThan(25);
  });
});

describe("text box resize", () => {
  let seen: Item[] = [];
  function Host({ initial }: { initial: Item[] }) {
    const [items, set] = useState<Item[]>(initial);
    const [pad, setPad] = useState(NOPAD);
    seen = items;
    return <MarkupEditor img="data:image/png;base64,x" items={items} setItems={f => set(f)} onUndo={() => {}} onRedo={() => {}} pad={pad} setPad={setPad} active hint={false} />;
  }
  const mount = async (initial: Item[] = [{ t: "text", x: 100, y: 100, w: 200, h: 20, color: "#e5262b", text: "Hello", tip: [50, 50] }]) => {
    if (!("PointerEvent" in window)) (window as unknown as { PointerEvent: unknown }).PointerEvent = class extends MouseEvent {};
    const g = {
      font: "", clearRect: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(),
      beginPath: vi.fn(), roundRect: vi.fn(), rect: vi.fn(), fill: vi.fn(), stroke: vi.fn(), strokeRect: vi.fn(),
      setLineDash: vi.fn(), fillText: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), arc: vi.fn(),
      measureText(this: { font: string }, s: string) { const m = /(\d+(?:\.\d+)?)px/.exec(this.font); const sz = m ? parseFloat(m[1]) : 20; return { width: s.length * sz * 0.6 }; },
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(g);
    render(<Host initial={initial} />); await act(async () => {});
    vi.spyOn(canvas(), "getBoundingClientRect").mockImplementation(() => ({ left: 0, top: 0, width: canvas().width, height: canvas().height, right: canvas().width, bottom: canvas().height, x: 0, y: 0, toJSON: () => ({}) }));
    return g;
  };
  it("dragging the resize handle scales both text size and wrap width proportionally while keeping the arrow tip pinned", async () => {
    const g = await mount();
    // "Hello" at h=20 -> width = 5 * 12 = 60, height = 25 -> bottom-right handle at (160, 125)
    fireEvent.click(screen.getByRole("button", { name: "Select, move, resize" }));
    fireEvent.pointerDown(canvas(), { clientX: 120, clientY: 110, pointerId: 1 }); fireEvent.pointerUp(canvas(), { pointerId: 1 });
    // Drag bottom-right corner from (160, 125) to (220, 150) => 2x width (120) and 2x height (50)
    fireEvent.pointerDown(canvas(), { clientX: 160, clientY: 125, pointerId: 2 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: 220, clientY: 150, pointerId: 2 });
    fireEvent.pointerUp(canvas().parentElement!, { pointerId: 2 });
    expect(seen[0].h).toBeCloseTo(40, 1);
    expect(seen[0].w).toBeCloseTo(400, 1);
    expect(seen[0].tip).toEqual([50, 50]);
    expect(box(seen[0], g)).toEqual({ x: 100, y: 100, w: 120, h: 50 });
  });
  it("clamps text size at the minimum when dragged very small", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Select, move, resize" }));
    fireEvent.pointerDown(canvas(), { clientX: 120, clientY: 110, pointerId: 1 }); fireEvent.pointerUp(canvas(), { pointerId: 1 });
    fireEvent.pointerDown(canvas(), { clientX: 160, clientY: 125, pointerId: 2 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: 102, clientY: 102, pointerId: 2 });
    fireEvent.pointerUp(canvas().parentElement!, { pointerId: 2 });
    expect(seen[0].h).toBe(8);
    expect(seen[0].w).toBeGreaterThanOrEqual(24);
  });
  it("lets you resize a newly placed text box right away while still on the Text tool, and preserves its font size on re-edit", async () => {
    const g = await mount([]);
    fireEvent.click(screen.getByRole("button", { name: "Text label" }));
    fireEvent.pointerDown(canvas(), { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.change(screen.getByTestId("srv-textbox"), { target: { value: "Big" } });
    fireEvent.keyDown(screen.getByTestId("srv-textbox"), { key: "Enter", ctrlKey: true });
    expect(seen).toHaveLength(1);
    const h0 = seen[0].h, b0 = box(seen[0], g);
    // Drag the visible resize handle immediately without switching to Select
    fireEvent.pointerDown(canvas(), { clientX: b0.x + b0.w, clientY: b0.y + b0.h, pointerId: 2 });
    fireEvent.pointerMove(canvas().parentElement!, { clientX: b0.x + b0.w * 2, clientY: b0.y + b0.h * 2, pointerId: 2 });
    fireEvent.pointerUp(canvas().parentElement!, { pointerId: 2 });
    expect(seen[0].h).toBeCloseTo(h0 * 2, 1);
    // Double-click to re-edit: textarea shows scaled font size and commit keeps it
    fireEvent.doubleClick(canvas(), { clientX: b0.x + 10, clientY: b0.y + 10 });
    const ta = screen.getByTestId("srv-textbox");
    expect(ta.style.fontSize).toBe(`${Math.round(h0 * 2)}px`);
    fireEvent.change(ta, { target: { value: "Bigger" } });
    fireEvent.keyDown(ta, { key: "Enter", ctrlKey: true });
    expect(seen[0].text).toBe("Bigger");
    expect(seen[0].h).toBeCloseTo(h0 * 2, 1);
  });
});

// Hannah via Josiah 2026-12-19: crop to a selection. The editor only measures the rectangle; the host crops (MarkupApp, one undo step).
describe("Crop tool", () => {
  const mount = async (onCrop?: (r: { x: number; y: number; w: number; h: number }) => void) => {
    if (!("PointerEvent" in window)) (window as unknown as { PointerEvent: unknown }).PointerEvent = class extends MouseEvent {};
    render(<MarkupEditor img="data:image/png;base64,x" items={[]} setItems={() => {}} onUndo={() => {}} onRedo={() => {}} pad={NOPAD} setPad={() => {}} active hint={false} onCrop={onCrop} />);
    await act(async () => {});
    const c = canvas(); c.width = 640; c.height = 480;
    vi.spyOn(c, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 640, height: 480, right: 640, bottom: 480, x: 0, y: 0, toJSON: () => ({}) });
  };
  const at = (type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number) => act(async () => { fireEvent[type](canvas(), { clientX: x, clientY: y, pointerId: 1 }); });
  it("is only there when the host can crop", async () => { await mount(); expect(screen.queryByTestId("mk-crop")).toBeNull(); });
  it("a drag hands the host the rectangle (either direction, kept on the canvas); a click crops nothing", async () => {
    const onCrop = vi.fn(); await mount(onCrop);
    fireEvent.click(screen.getByTestId("mk-crop"));
    await at("pointerDown", 300, 200); await at("pointerUp", 302, 201); expect(onCrop).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("mk-crop"));
    await at("pointerDown", 500, 400); await at("pointerMove", 300, 100); await at("pointerMove", 100, 50); await at("pointerUp", 100, 50);
    expect(onCrop).toHaveBeenCalledWith({ x: 100, y: 50, w: 400, h: 350 });
  });
});

// Shapes tool (2026-11-24): a click stamps a filled shape in the chosen color, a drag sizes it; select / move / delete work like a box.
describe("MarkupEditor Shapes tool", () => {
  let seen: Item[] = [];
  function Host() {
    const [items, set] = useState<Item[]>([]);
    seen = items;
    return <MarkupEditor img="data:image/png;base64,x" items={items} setItems={f => set(f)} onUndo={() => {}} onRedo={() => {}} pad={NOPAD} setPad={() => {}} active hint={false} />;
  }
  // jsdom: the canvas has no layout (rect 640 x 480 = 1:1) and may lack PointerEvent (clientX is what the editor reads)
  const mount = async () => {
    if (!("PointerEvent" in window)) (window as unknown as { PointerEvent: unknown }).PointerEvent = class extends MouseEvent {};
    render(<Host />);
    await act(async () => {});
    vi.spyOn(canvas(), "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 640, height: 480, right: 640, bottom: 480, x: 0, y: 0, toJSON: () => ({}) });
  };
  const at = (type: "pointerDown" | "pointerMove" | "pointerUp", x: number, y: number) => act(async () => { fireEvent[type](canvas(), { clientX: x, clientY: y, pointerId: 1 }); });

  it("a click with the Shapes tool stamps one filled star in the picked color, centred on the click at the default size", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Symbols" }));
    fireEvent.click(screen.getByRole("button", { name: "Drawing color" }));
    fireEvent.click(screen.getByRole("button", { name: "#2e9e44" }));
    await at("pointerDown", 300, 200); await at("pointerUp", 300, 200);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ t: "shape", shape: "star", color: "#2e9e44" });
    expect(seen[0].w).toBe(seen[0].h);
    expect(seen[0].w).toBeGreaterThanOrEqual(16);
    expect(seen[0].x + seen[0].w / 2).toBeCloseTo(300);
    expect(seen[0].y + seen[0].h / 2).toBeCloseTo(200);
  });

  it("another shape in the picker is stamped, and a drag sizes it", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Symbols" }));
    fireEvent.click(screen.getByRole("button", { name: "Triangle" }));
    await at("pointerDown", 100, 100); await at("pointerMove", 160, 140); await at("pointerUp", 160, 140);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ t: "shape", shape: "triangle", x: 100, y: 100, w: 60, h: 60 });   // square box: the longer side wins
  });

  it("a shape dragged up and left is stored with a positive box, so its resize handle sits on the corner it shows", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Symbols" }));
    await at("pointerDown", 200, 200); await at("pointerMove", 150, 170); await at("pointerUp", 150, 170);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ t: "shape", x: 150, y: 150, w: 50, h: 50 });
  });

  it("Select picks a stamped shape and moves it, Delete selected removes it", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Symbols" }));
    await at("pointerDown", 300, 200); await at("pointerUp", 300, 200);
    const x0 = seen[0].x, y0 = seen[0].y;
    fireEvent.click(screen.getByRole("button", { name: "Select, move, resize" }));
    await at("pointerDown", 300, 200); await at("pointerMove", 350, 240); await at("pointerUp", 350, 240);
    expect(seen).toHaveLength(1);
    expect(seen[0].x).toBeCloseTo(x0 + 50); expect(seen[0].y).toBeCloseTo(y0 + 40);
    fireEvent.click(screen.getByRole("button", { name: "Delete selected" }));
    expect(seen).toHaveLength(0);
  });

  it("darker() gives a shape its outline color", () => {
    expect(darker("#ffffff")).toBe("#8c8c8c");
    expect(darker("not a color")).toBe("#1a1a1a");
  });
});
