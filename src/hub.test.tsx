// Agent Hub hand-off: ?img= opens only the hub's own shots, Send to chat shows only while the hub answers, lists live chats only, POSTs the PNG,
// and "Send to new chat" starts a chat (agent + folder), waits for its CLI and then POSTs the PNG.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SendToChat, hubActions, hubInitialPicture } from "./hub";
import { MarkupApp } from "./core/MarkupApp";

const ok = (body: unknown) => ({ ok: true, json: async () => body, blob: async () => new Blob(["png"], { type: "image/png" }) });
const flush = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); history.replaceState(null, "", "/"); });

describe("hubInitialPicture", () => {
  it("fetches an allowed shots url and removes ?img= from the address bar", async () => {
    const f = vi.fn().mockResolvedValue(ok(null)); vi.stubGlobal("fetch", f);
    history.replaceState(null, "", "/markup/?img=http://127.0.0.1:47600/shots/a1.png&keep=1");
    const b = await hubInitialPicture();
    expect(f).toHaveBeenCalledWith("http://127.0.0.1:47600/shots/a1.png");
    expect(b?.type).toBe("image/png");
    expect(location.search).toBe("?keep=1");
  });
  it("ignores any other url without fetching", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    for (const u of ["http://127.0.0.1:47600/api/chats", "http://127.0.0.1:47600/shots/../api/chats", "http://127.0.0.1:47601/shots/a.png", "https://evil.example/shots/a.png"]) {
      history.replaceState(null, "", `/?img=${encodeURIComponent(u)}`);
      expect(await hubInitialPicture()).toBeNull();
    }
    expect(f).not.toHaveBeenCalled();
  });
});

const openMenu = async () => { await act(async () => { screen.getByTestId("mka-send-chat").click(); }); await flush(); };

const sendToNewChat = async () => {
  await openMenu();
  await act(async () => { fireEvent.click(screen.getByTestId("mka-new-chat")); });
  await act(async () => { fireEvent.click(screen.getByTestId("mka-new-send")); });
  await flush(); await flush(); await flush();
};

/** Hub stub for "Send to new chat": creating a chat returns n1, its CLI goes busy -> idle -> idle; uploads can fail on the first try. */
const newChatFetch = (failFirstImage: boolean) => {
  let created = false; let polls = 0; let images = 0;
  const states = ["busy", "idle", "idle"]; // cycles, so a second wait (the unfixed retry) also terminates
  const front = { id: "c2", agentId: "claude-work", title: "Maps", cwd: "C:/git/maps", state: "idle", active: true };
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url.endsWith("/api/chats")) { created = true; return ok({ id: "n1", agentId: "claude-work", title: "New chat", state: "idle", active: false }); }
    if (init?.method === "POST") { const first = images++ === 0; if (failFirstImage && first) throw new Error("down"); return ok({ path: "p", url: "u" }); }
    if (url.endsWith("/api/chats")) return ok(created ? [front, { id: "n1", agentId: "claude-work", title: "New chat", state: states[polls++ % states.length], active: false }] : [front]);
    return ok([{ id: "claude-work", name: "Claude (work)" }]);
  });
};

describe("SendToChat", () => {
  it("is hidden when /api/chats fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("refused")));
    render(<SendToChat getPng={async () => new Blob()} say={() => {}} />); await flush();
    expect(screen.queryByTestId("mka-send-chat")).toBeNull();
  });
  it("lists live chats only (active first, agent names; archived and exited left out) and POSTs the PNG to the picked one", async () => {
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return ok({ path: "p", url: "u" });
      if (url.endsWith("/api/chats")) return ok([
        { id: "c1", agentId: "codex", title: "Fix bug", state: "idle", active: false, archived: false },
        { id: "c2", agentId: "claude-work", title: "Maps", state: "busy", active: true, archived: false },
        { id: "c3", agentId: "codex", title: "Old one", state: "idle", active: false, archived: true },
        { id: "c4", agentId: "codex", title: "Ended", state: "exited", active: false, archived: false },
      ]);
      return ok([{ id: "claude-work", name: "Claude (work)" }]);
    });
    vi.stubGlobal("fetch", f);
    const say = vi.fn(); const png = new Blob(["png"], { type: "image/png" });
    render(<SendToChat getPng={async () => png} say={say} />); await flush();
    await openMenu();
    const rows = screen.getAllByTestId("mka-chat-row");
    expect(rows[0].textContent).toContain("Claude (work) · Maps");
    expect(rows[0].textContent).toContain("busy");
    expect(rows[0].getAttribute("aria-current")).toBe("true");
    expect(rows[1].textContent).toContain("codex · Fix bug");
    expect(rows[1].getAttribute("aria-current")).toBeNull();
    expect(screen.getByTestId("mka-send-chat").getAttribute("title")).toContain("Esc");
    expect(screen.getByTestId("mka-hub-keys").textContent).toBe("Esc to close");
    await act(async () => { fireEvent.click(screen.getAllByTestId("mka-chat-row")[1]); }); await flush();
    const post = f.mock.calls.find(c => c[1]?.method === "POST")!;
    expect(post[0]).toBe("http://127.0.0.1:47600/api/chats/c1/image");
    expect((post[1]!.headers as Record<string, string>)["Content-Type"]).toBe("image/png");
    expect(post[1]!.body).toBe(png);
    expect(say).toHaveBeenCalledWith("In the prompt of Fix bug (press Enter there)");
    expect(screen.queryByTestId("mka-chat-menu")).toBeNull();
  });
  it("Send it box: ticked = POST with ?send=1 and \"Sent to\", remembered; the hub's send guard holding Enter back says NOT sent and why", async () => {
    localStorage.clear();
    let held: string | null = null;
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return ok({ path: "p", url: "u", sent: !held, held });
      return ok(url.endsWith("/api/chats") ? [{ id: "c1", agentId: "codex", title: "Fix bug", state: "idle", active: true }] : []);
    });
    vi.stubGlobal("fetch", f);
    const say = vi.fn();
    render(<SendToChat getPng={async () => new Blob()} say={say} />); await flush();
    await openMenu();
    expect((screen.getByTestId("mka-send-it") as HTMLInputElement).checked).toBe(false);
    await act(async () => { fireEvent.click(screen.getByTestId("mka-send-it")); });
    expect(localStorage.getItem("markup.hub.sendit")).toBe("1");
    await act(async () => { fireEvent.click(screen.getByTestId("mka-chat-row")); }); await flush();
    expect(f.mock.calls.find(c => c[1]?.method === "POST")![0]).toBe("http://127.0.0.1:47600/api/chats/c1/image?send=1");
    expect(say).toHaveBeenLastCalledWith("Sent to Fix bug");
    held = "draft";
    await openMenu();
    expect((screen.getByTestId("mka-send-it") as HTMLInputElement).checked).toBe(true);
    await act(async () => { fireEvent.click(screen.getByTestId("mka-chat-row")); }); await flush();
    expect(say).toHaveBeenLastCalledWith("NOT sent: Fix bug has unsent text in its prompt. The picture is in its prompt: press Enter there.");
    held = "menu";
    await openMenu();
    await act(async () => { fireEvent.click(screen.getByTestId("mka-chat-row")); }); await flush();
    expect(say).toHaveBeenLastCalledWith("NOT sent: Fix bug is waiting on a question. The picture is in its prompt: press Enter there.");
  });
  it("says so with no chats; Esc closes the menu", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ok(url.endsWith("/api/chats") ? [] : [])));
    render(<SendToChat getPng={async () => new Blob()} say={() => {}} />); await flush();
    await openMenu();
    expect(screen.getByTestId("mka-hub-empty").textContent).toContain("paste a picture (Ctrl+V)");
    expect(screen.getByTestId("mka-hub-keys").textContent).toContain("Esc");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("mka-chat-menu")).toBeNull();
  });
  it("a failed POST says Couldn't send", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") throw new Error("down");
      return ok(url.endsWith("/api/chats") ? [{ id: "c1", agentId: "gemini", title: "T", active: true }] : []);
    }));
    const say = vi.fn();
    render(<SendToChat getPng={async () => new Blob()} say={say} />); await flush();
    await openMenu();
    await act(async () => { fireEvent.click(screen.getByTestId("mka-chat-row")); }); await flush();
    expect(say).toHaveBeenCalledWith("Couldn't send to Agent Hub");
  });
  it("Send to new chat: defaults to the active chat's agent + folder, starts the chat, waits for its CLI, POSTs the PNG and remembers the pick", async () => {
    localStorage.clear();
    const states = ["idle", "busy", "idle", "idle"]; let polls = 0;
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST" && url.endsWith("/api/chats")) return ok({ id: "n1", agentId: "codex", title: "New chat", state: "idle", active: false });
      if (init?.method === "POST") return ok({ path: "p", url: "u" });
      if (url.endsWith("/api/chats")) {
        const front = { id: "c2", agentId: "claude-work", title: "Maps", cwd: "C:/git/maps", state: "idle", active: true };
        if (polls === 0 && !f.mock.calls.some(c => c[1]?.method === "POST")) return ok([front]);
        return ok([front, { id: "n1", agentId: "codex", title: "New chat", state: states[Math.min(polls++, states.length - 1)], active: false }]);
      }
      return ok([{ id: "claude-work", name: "Claude (work)" }, { id: "codex", name: "Codex" }]);
    });
    vi.stubGlobal("fetch", f);
    const say = vi.fn(); const png = new Blob(["png"], { type: "image/png" });
    render(<SendToChat getPng={async () => png} say={say} wait={async () => {}} />); await flush();
    await openMenu();
    await act(async () => { fireEvent.click(screen.getByTestId("mka-new-chat")); });
    expect((screen.getByTestId("mka-new-agent") as HTMLSelectElement).value).toBe("claude-work");
    expect((screen.getByTestId("mka-new-folder") as HTMLInputElement).value).toBe("C:/git/maps");
    fireEvent.change(screen.getByTestId("mka-new-agent"), { target: { value: "codex" } });
    await act(async () => { fireEvent.click(screen.getByTestId("mka-new-send")); }); await flush(); await flush();
    const start = f.mock.calls.find(c => c[1]?.method === "POST" && c[0].endsWith("/api/chats"))!;
    expect(JSON.parse(start[1]!.body as string)).toEqual({ agentId: "codex", cwd: "C:/git/maps" });
    const img = f.mock.calls.find(c => c[1]?.method === "POST" && c[0].includes("/image"))!;
    expect(img[0]).toBe("http://127.0.0.1:47600/api/chats/n1/image?send=1");
    expect(img[1]!.body).toBe(png);
    expect(polls).toBeGreaterThanOrEqual(3);
    expect(f.mock.calls.filter(c => c[1]?.method === "POST" && c[0].endsWith("/api/chats"))).toHaveLength(1);
    expect(f.mock.calls.filter(c => c[0].includes("/image"))).toHaveLength(1);
    expect(say).toHaveBeenCalledWith("Sent to the new chat New chat");
    expect(JSON.parse(localStorage.getItem("markup.hub.newchat")!)).toEqual({ agentId: "codex", cwd: "C:/git/maps" });
  });
  it("Send to new chat says why when the hub refuses to start it", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return { ok: false, json: async () => ({ error: "folder not found" }) };
      return ok(url.endsWith("/api/chats") ? [] : [{ id: "codex", name: "Codex" }]);
    }));
    localStorage.setItem("markup.hub.newchat", JSON.stringify({ agentId: "codex", cwd: "C:/nope" }));
    const say = vi.fn();
    render(<SendToChat getPng={async () => new Blob()} say={say} wait={async () => {}} />); await flush();
    await openMenu();
    await act(async () => { fireEvent.click(screen.getByTestId("mka-new-chat")); });
    expect((screen.getByTestId("mka-new-folder") as HTMLInputElement).value).toBe("C:/nope");
    await act(async () => { fireEvent.click(screen.getByTestId("mka-new-send")); }); await flush();
    expect(say).toHaveBeenCalledWith("Couldn't start a chat: folder not found");
  });
  it("Send to new chat retry after a failed upload reuses the created chat instead of starting a second one", async () => {
    localStorage.clear();
    const f = newChatFetch(true); vi.stubGlobal("fetch", f);
    const say = vi.fn(); const png = new Blob(["png"], { type: "image/png" });
    render(<SendToChat getPng={async () => png} say={say} wait={async () => {}} />); await flush();
    await sendToNewChat();
    expect(say).toHaveBeenLastCalledWith("Couldn't send to Agent Hub");
    await sendToNewChat();
    expect(f.mock.calls.filter(c => c[1]?.method === "POST" && c[0].endsWith("/api/chats"))).toHaveLength(1);
    const images = f.mock.calls.filter(c => c[0].includes("/image"));
    expect(images.map(c => c[0])).toEqual([
      "http://127.0.0.1:47600/api/chats/n1/image?send=1",
      "http://127.0.0.1:47600/api/chats/n1/image?send=1",
    ]);
    expect(images[1][1]!.body).toBe(png);
    expect(say).toHaveBeenLastCalledWith("Sent to the new chat New chat");
  });
  it("opening the menu focuses its first chat row and Esc returns focus to the Send to chat button", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ok(url.endsWith("/api/chats") ? [{ id: "c1", agentId: "codex", title: "Fix bug", state: "idle", active: true }] : [])));
    render(<SendToChat getPng={async () => new Blob()} say={() => {}} />); await flush();
    await openMenu();
    expect(document.activeElement).toBe(screen.getAllByTestId("mka-chat-row")[0]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("mka-chat-menu")).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("mka-send-chat"));
  });
  it("clamps the menu inside the viewport when the button sits at the bottom-right edge", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ok(url.endsWith("/api/chats") ? [{ id: "c1", agentId: "codex", title: "Fix bug", state: "idle", active: true }] : [])));
    render(<SendToChat getPng={async () => new Blob()} say={() => {}} />); await flush();
    const rect = (left: number, top: number, width: number, height: number) => ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.classList.contains("mka-hub-menu")) return rect(900, 734, 300, 200);
      if (this.classList.contains("mka-hub")) return rect(900, 700, 100, 30);
      return rect(0, 0, 0, 0);
    });
    Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    await openMenu();
    const menu = screen.getByTestId("mka-chat-menu") as HTMLElement;
    expect(menu.style.left).toBe("-208px"); // 1000 - 8 margin - 300 wide = 692 viewport-px, i.e. 692 - 900 from the button
    expect(menu.style.top).toBe("-204px"); // flips above the button: 700 - 4 - 200 = 496 viewport-px, i.e. 496 - 700
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
  });
});

// The hosted wiring (main.tsx: MarkupApp + hubInitialPicture + hubActions) end to end on a synthetic picture:
// paste it in, draw on it, Copy / Save PNG out, then hand the flattened PNG to a hub chat. Nothing real is used.
describe("hosted wiring with a synthetic picture", () => {
  it("paste -> annotate -> copy / save -> send to chat", async () => {
    localStorage.clear();
    class FakeImage { naturalWidth = 640; naturalHeight = 480; onload: (() => void) | null = null; crossOrigin = "";
      set src(_: string) { queueMicrotask(() => this.onload?.()); } }
    const realImage = globalThis.Image;
    (globalThis as unknown as { Image: unknown }).Image = FakeImage;
    if (!("PointerEvent" in window)) (window as unknown as { PointerEvent: unknown }).PointerEvent = class extends MouseEvent {};
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,x");
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (cb: BlobCallback) { cb(new Blob(["x"], { type: "image/png" })); });
    const clipWrite = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { read: vi.fn().mockRejectedValue(new Error("no")), write: clipWrite } });
    Object.defineProperty(navigator, "permissions", { configurable: true, value: { query: vi.fn().mockResolvedValue({ state: "prompt" }) } });
    class FakeClipItem { init: Record<string, Promise<Blob>>; constructor(init: Record<string, Promise<Blob>>) { this.init = init; } }
    (window as unknown as { ClipboardItem: unknown }).ClipboardItem = FakeClipItem;
    const mkUrl = vi.fn().mockReturnValue("blob:synthetic");
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: mkUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") return ok({ path: "p", url: "u" });
      if (url.endsWith("/api/chats")) return ok([{ id: "c1", agentId: "codex", title: "Fix bug", state: "idle", active: true }]);
      return ok([{ id: "codex", name: "Codex" }]);
    });
    vi.stubGlobal("fetch", f);
    try {
      render(<MarkupApp initialPicture={hubInitialPicture} extraActions={hubActions} />);
      await flush();
      const file = new File([new Uint8Array([137, 80, 78, 71])], "synthetic.png", { type: "image/png" });
      await act(async () => { fireEvent.paste(window, { clipboardData: { files: [file] } }); });
      expect(await screen.findByText("Pasted")).toBeTruthy();
      await flush();
      const cv = document.querySelector<HTMLCanvasElement>("canvas.srv-cv")!;
      vi.spyOn(cv, "getBoundingClientRect").mockImplementation(() => ({ left: 0, top: 0, width: cv.width, height: cv.height, right: cv.width, bottom: cv.height, x: 0, y: 0, toJSON: () => ({}) }));
      await act(async () => { screen.getByTestId("mk-draws").click(); });
      fireEvent.pointerDown(cv, { clientX: 40, clientY: 40, pointerId: 1 });
      fireEvent.pointerMove(cv.parentElement!, { clientX: 120, clientY: 100, pointerId: 1 });
      fireEvent.pointerUp(cv.parentElement!, { pointerId: 1 });
      await act(async () => { screen.getByTestId("mka-copy").click(); });
      expect(clipWrite).toHaveBeenCalledTimes(1);
      const item = clipWrite.mock.calls[0][0][0] as unknown as FakeClipItem;
      expect((await item.init["image/png"]).type).toBe("image/png");
      expect(await screen.findByText("Copied to the clipboard")).toBeTruthy();
      await act(async () => { screen.getByTestId("mka-save").click(); });
      expect(mkUrl).toHaveBeenCalled();
      expect(anchorClick).toHaveBeenCalled();
      expect(await screen.findByText("Saved a PNG to Downloads")).toBeTruthy();
      await openMenu();
      await act(async () => { fireEvent.click(screen.getByTestId("mka-chat-row")); }); await flush();
      const post = f.mock.calls.find(c => c[1]?.method === "POST")!;
      expect(post[0]).toBe("http://127.0.0.1:47600/api/chats/c1/image");
      expect((post[1]!.body as Blob).type).toBe("image/png");
      expect(await screen.findByText("In the prompt of Fix bug (press Enter there)")).toBeTruthy();
    } finally {
      (globalThis as unknown as { Image: unknown }).Image = realImage;
      anchorClick.mockRestore();
    }
  });
});
