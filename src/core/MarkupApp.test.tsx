// Standalone markup app (src/markup/): the embedded editor's full toolbar plus the app's own way out (Copy / Save PNG), and the
// clipboard read on launch never throws when there's no permission / no picture.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MarkupApp, type MarkupMarks } from "./MarkupApp";

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: vi.fn().mockRejectedValue(new Error("NotAllowedError")), write: vi.fn() } });
});

describe("MarkupApp", () => {
  it("opens blank with every editor tool and the copy / save buttons", async () => {
    render(<MarkupApp />);
    for (const l of ["Shapes", "Symbols", "Draw", "Text label", "Select, move, resize", "Drawing color"]) expect(screen.getByLabelText(l)).toBeTruthy();
    expect(screen.getByTestId("mk-label")).toBeTruthy();
    expect(screen.getByTestId("srv-undo")).toBeTruthy();
    expect(screen.getByTestId("srv-redo")).toBeTruthy();
    expect(screen.getByLabelText(/^Eraser/)).toBeTruthy();
    // + space shows on a blank page too (kept through the auto-crop)
    for (const s of ["t", "r", "b", "l"]) expect(screen.getByTestId(`srv-space-${s}`)).toBeTruthy();
    expect(screen.getByText("Add image")).toBeTruthy();
    expect(screen.getByTestId("mka-copy")).toBeTruthy();
    expect(screen.getByTestId("mka-save")).toBeTruthy();
    expect(screen.queryByTestId("mk-copy")).toBeNull();   // one Copy: the header's
  });

  it("a frameless desktop window: the header drags the window and carries the host's window controls; a browser gets neither", () => {
    const close = vi.fn();
    const { unmount } = render(<MarkupApp windowControls={<button type="button" aria-label="Close" onClick={close} />} dragRegion={{ "data-tauri-drag-region": "" }} />);
    const win = screen.getByRole("group", { name: "Window" });
    fireEvent.click(screen.getByRole("button", { name: "Close" })); expect(close).toHaveBeenCalledOnce();
    expect(win.parentElement?.hasAttribute("data-tauri-drag-region")).toBe(true);
    expect(screen.getByText("Blank page").hasAttribute("data-tauri-drag-region")).toBe(true);
    expect(screen.getByRole("status").closest("[data-tauri-drag-region]")).toBeNull();
    unmount(); render(<MarkupApp />);
    expect(screen.queryByRole("group", { name: "Window" })).toBeNull();
    expect(document.querySelector("[data-tauri-drag-region]")).toBeNull();
  });
  it("groups commands in a collapsible ribbon and keeps view controls and the active tool in the status bar", () => {
    render(<MarkupApp />);
    const ribbon = screen.getByRole("toolbar", { name: "Inkling tools" });
    for (const name of ["Image", "Edit", "Markup", "Export"]) expect(ribbon.contains(screen.getByRole("group", { name }))).toBe(true);
    for (const l of ["Select", "Comment", "Text", "Shapes", "Symbols", "Draw", "Eraser"]) expect(ribbon.textContent).toContain(l);
    fireEvent.click(screen.getByLabelText("Draw"));
    fireEvent.click(screen.getByLabelText("Hide ribbon"));
    expect(ribbon.hidden).toBe(true);
    const footer = screen.getByRole("status").closest("footer")!;
    expect(footer.textContent).toContain("Draw");
    expect(footer.textContent).toContain("0 marks");
    expect(footer.contains(screen.getByRole("button", { name: "Fit" }))).toBe(true);
    fireEvent.click(screen.getByLabelText("Show ribbon"));
    expect(ribbon.hidden).toBe(false);
    expect(screen.getByLabelText("Draw").getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps file, export and view actions in view-only mode without edit commands", () => {
    render(<MarkupApp viewOnly />);
    expect(screen.queryByTestId("srv-undo")).toBeNull();
    expect(screen.queryByLabelText("Draw")).toBeNull();
    expect(screen.getByLabelText("Open image")).toBeTruthy();
    expect(screen.getByTestId("mka-save")).toBeTruthy();
    expect(screen.getByRole("toolbar", { name: "View" }).textContent).toContain("Fit");
  });

  it("shows ribbon groups one at a time when commands exceed the available width", () => {
    const width = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(360);
    const content = vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(1100);
    try {
      render(<MarkupApp />);
      const ribbon = screen.getByRole("toolbar", { name: "Inkling tools" });
      expect(ribbon.hasAttribute("data-compact")).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Export" }));
      expect(screen.getByRole("group", { name: "Export" }).dataset.selected).toBe("true");
      expect(screen.getByRole("group", { name: "Markup" }).dataset.selected).toBe("false");
      width.mockReturnValue(1200);
      fireEvent.click(screen.getByLabelText("Hide ribbon"));
      fireEvent.click(screen.getByLabelText("Show ribbon"));
      expect(ribbon.hasAttribute("data-compact")).toBe(false);
    } finally {
      width.mockRestore();
      content.mockRestore();
    }
  });

  it("text boxes start with a colored background; stickers (check / X) take remembered initials", async () => {
    localStorage.removeItem("markup-initials");
    render(<MarkupApp />);
    expect(screen.queryByTestId("mk-float-text")).toBeNull();   // the dock shows the text background only while it applies
    await act(async () => { screen.getByRole("button", { name: "Text label" }).click(); });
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
    expect(screen.getByText("shot.png").className).toBe("mka-name");
    expect(screen.getByRole("status").dataset.inTitle).toBe("true");
    await act(async () => { screen.getByTestId("mka-paste").click(); });
    expect(screen.getByRole("status").dataset.inTitle).toBeUndefined();
    expect(screen.getByRole("status").textContent).toContain("Ctrl+V");
    delete (window as unknown as { launchQueue?: unknown }).launchQueue;
  });

  it("initialPicture: a Blob opens as the page with the host's note, and the clipboard is not tried", async () => {
    setPerm("granted"); vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const pic = vi.fn().mockResolvedValue(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
    render(<MarkupApp initialPicture={pic} initialPictureNote="Opened the host picture" />); await flush();
    expect(pic).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Opened the host picture")).toBeTruthy();
    expect(navigator.clipboard.read).not.toHaveBeenCalled();
  });

  it("extraActions: renders next to Copy / Save and getPng resolves to a PNG blob; say shows the message", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (cb: BlobCallback) { cb(new Blob(["x"], { type: "image/png" })); });
    class FakeImage { onload: (() => void) | null = null; naturalWidth = 4; naturalHeight = 3; crossOrigin = ""; set src(_: string) { queueMicrotask(() => this.onload?.()); } }
    vi.stubGlobal("Image", FakeImage);
    let png: Blob | null = null;
    render(<MarkupApp extraActions={(getPng, say) => <button data-testid="x-act" onClick={async () => { png = await getPng(); say("hi from host"); }}>Host</button>} />);
    await act(async () => { screen.getByTestId("x-act").click(); });
    expect(png!.type).toBe("image/png");
    expect(await screen.findByText("hi from host")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("extraActions: getMarks hands the host the picture, its pad and its marks as data", async () => {
    let marks: MarkupMarks | null = null;
    render(<MarkupApp extraActions={(_getPng, _say, getMarks) => <button data-testid="x-marks" onClick={() => { marks = getMarks(); }}>Marks</button>} />);
    await act(async () => { screen.getByTestId("x-marks").click(); });
    expect(marks!.img.startsWith("data:image/")).toBe(true);
    expect(marks!.items).toEqual([]);
    expect(marks!.pad).toEqual({ t: 0, r: 0, b: 0, l: 0 });
  });
});

describe("MarkupApp Copy text", () => {
  it("shows only when the host can read text; copies what it read and says how many lines", async () => {
    const mod = await import("./MarkupEditor");
    vi.spyOn(mod, "flattenMarkup").mockResolvedValue(document.createElement("canvas"));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: vi.fn().mockRejectedValue(new Error("no")), writeText } });
    const { unmount } = render(<MarkupApp />);
    expect(screen.queryByTestId("mka-copytext")).toBeNull();
    unmount();
    const readText = vi.fn().mockResolvedValue("Packing list\nSleeping bags\n");
    render(<MarkupApp readText={readText} />);
    await act(async () => { fireEvent.click(screen.getByTestId("mka-copytext")); });
    expect(readText).toHaveBeenCalledOnce();
    expect(writeText).toHaveBeenCalledWith("Packing list\nSleeping bags\n");
    expect(screen.getByRole("status").textContent).toContain("Copied the text (2 lines)");
    readText.mockResolvedValueOnce("");
    await act(async () => { fireEvent.click(screen.getByTestId("mka-copytext")); });
    expect(screen.getByRole("status").textContent).toContain("No text found");
  });
});
