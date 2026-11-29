// Standalone markup app (src/markup/): the Table 2 editor's full toolbar plus the app's own way out (Copy / Save PNG), and the
// clipboard read on launch never throws when there's no permission / no picture.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MarkupApp } from "./MarkupApp";

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: vi.fn().mockRejectedValue(new Error("NotAllowedError")), write: vi.fn() } });
});

describe("MarkupApp", () => {
  it("opens blank with every editor tool and the copy / save buttons", async () => {
    render(<MarkupApp />);
    for (const l of ["Arrow", "Line", "Rectangle", "Circle", "Symbols", "Pen", "Text label", "Select, move, resize", "Drawing color"]) expect(screen.getByLabelText(l)).toBeTruthy();
    expect(screen.getByTestId("mk-label")).toBeTruthy();
    expect(screen.getByTestId("srv-undo")).toBeTruthy();
    expect(screen.getByTestId("srv-redo")).toBeTruthy();
    expect(screen.getByLabelText(/^Eraser/)).toBeTruthy();
    // + space shows on a blank page too (kept through the auto-crop)
    for (const s of ["t", "r", "b", "l"]) expect(screen.getByTestId(`srv-space-${s}`)).toBeTruthy();
    expect(screen.getByText("Add image")).toBeTruthy();
    expect(screen.getByTestId("mka-copy")).toBeTruthy();
    expect(screen.getByTestId("mka-save")).toBeTruthy();
    expect(screen.getByTestId("mk-copy")).toBeTruthy();
  });

  it("text boxes start with a colored background; stickers (check / X) take remembered initials", async () => {
    localStorage.removeItem("markup-initials");
    render(<MarkupApp />);
    expect(screen.getByRole("button", { name: "Color" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => { screen.getByTestId("mk-shapes").click(); });
    for (const k of ["check", "x", "no", "question", "chevron"]) expect(screen.getByTestId(`mk-sticker-${k}`)).toBeTruthy();
    await act(async () => { screen.getByTestId("mk-sticker-check").click(); });
    const ini = screen.getByTestId("mk-initials") as HTMLInputElement;
    await act(async () => { fireEvent.change(ini, { target: { value: "JG" } }); });
    expect(localStorage.getItem("markup-initials")).toBe("JG");
  });

  // Edge's clipboard prompt takes focus and gives it back: the launch read must never prompt, and never retry on focus.
  const setPerm = (state: string) => Object.defineProperty(navigator, "permissions", { configurable: true, value: { query: vi.fn().mockResolvedValue({ state }) } });
  const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

  it("From clipboard: a refused read says press Ctrl+V, not 'no picture'", async () => {
    setPerm("prompt");
    render(<MarkupApp />);
    await act(async () => { screen.getByTestId("mka-paste").click(); });
    expect(await screen.findByText(/press Ctrl\+V to paste the picture/)).toBeTruthy();
  });

  it("launch: reads the clipboard once when reading is already allowed", async () => {
    setPerm("granted"); vi.spyOn(document, "hasFocus").mockReturnValue(true);
    render(<MarkupApp />); await flush();
    window.dispatchEvent(new Event("focus")); window.dispatchEvent(new Event("focus")); await flush();
    expect(navigator.clipboard.read).toHaveBeenCalledTimes(1);
  });

  it("launch: never reads (never prompts) when reading isn't allowed yet, focus after focus", async () => {
    setPerm("prompt"); vi.spyOn(document, "hasFocus").mockReturnValue(true);
    render(<MarkupApp />); await flush();
    for (let i = 0; i < 3; i++) window.dispatchEvent(new Event("focus"));
    await flush();
    expect(navigator.clipboard.read).not.toHaveBeenCalled();
  });

  it("Open with > Markup: a file Edge hands over through launchQueue becomes the page", async () => {
    let consumer: ((p: { files: { getFile: () => Promise<File> }[] }) => Promise<void>) | null = null;
    (window as unknown as { launchQueue: unknown }).launchQueue = { setConsumer: (f: typeof consumer) => { consumer = f; } };
    render(<MarkupApp />);
    expect(consumer).toBeTruthy();
    const f = new File([new Uint8Array([137, 80, 78, 71])], "shot.png", { type: "image/png" });
    await act(async () => { await consumer!({ files: [{ getFile: async () => f }] }); });
    expect(await screen.findByText("Opened shot.png")).toBeTruthy();
    delete (window as unknown as { launchQueue?: unknown }).launchQueue;
  });
});
