// Agent Hub hand-off (CLAUDE.md CONTRACT, "Markup hand-off"; agent-hub Contract v29): open a ?img= shot from the hub, and send the flattened picture
// to one of its live chats or to a new chat. All hub-specific code lives here, outside src/core (which is synced into the Compendium and stays generic).
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Btn } from "./ui";
import "./hub.css";

export const HUB = "http://127.0.0.1:47600";
const SHOT = /^http:\/\/127\.0\.0\.1:47600\/shots\/[0-9a-f]+\.png$/; // exactly one of the hub's own shots, nothing else under that prefix
const NEW_KEY = "markup.hub.newchat"; // last agent + folder used for a new chat
const SENDIT_KEY = "markup.hub.sendit"; // the "Send it" box for an open chat: "1" = the hub presses Enter after the picture

interface HubChat { id: string; agentId: string; title: string; cwd?: string; state?: "busy" | "idle" | "exited"; active: boolean; archived?: boolean }
interface HubAgent { id: string; name: string }

/** The picture named by ?img= (only the hub's own shots url), removed from the address bar; null when absent or not allowed. */
export async function hubInitialPicture(): Promise<Blob | null> {
  let url: string | null = null;
  try { url = new URLSearchParams(location.search).get("img"); } catch { return null; }
  if (!url || !SHOT.test(url)) return null;
  try {
    const u = new URL(location.href); u.searchParams.delete("img");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  } catch { /* address bar untouched */ }
  try { const r = await fetch(url); return r.ok ? await r.blob() : null; } catch { return null; }
}

/** Viewport position for the menu: just below the button's left edge, flipped above it and clamped (8px margin) so the whole menu stays inside the viewport near screen edges. */
function clampMenuPosition(left: number, top: number, anchorTop: number, width: number, height: number, vw: number, vh: number) {
  const margin = 8;
  const x = Math.max(margin, Math.min(left, vw - margin - width));
  let y = top + height > vh - margin ? anchorTop - 4 - height : top;
  y = Math.min(Math.max(y, margin), Math.max(margin, vh - margin - height));
  return { left: x, top: y };
}

/** A chat that is open and running in the hub: not archived, CLI not exited. */
const live = (c: HubChat) => !c.archived && c.state !== "exited";

/** The hub's live chats (active first) and its agents, or null when the hub isn't answering. */
async function loadChats(): Promise<{ chats: HubChat[]; agents: HubAgent[]; names: Record<string, string>; front: HubChat | null } | null> {
  try {
    const r = await fetch(`${HUB}/api/chats`); if (!r.ok) return null;
    const all = (await r.json()) as HubChat[];
    let agents: HubAgent[] = [];
    try { const a = await fetch(`${HUB}/api/agents`); if (a.ok) agents = ((await a.json()) as HubAgent[]).map(g => ({ id: g.id, name: g.name })); } catch { /* ids stand in for names */ }
    const names: Record<string, string> = {}; for (const g of agents) names[g.id] = g.name;
    const chats = all.filter(live).sort((x, y) => Number(!!y.active) - Number(!!x.active));
    return { chats, agents, names, front: chats.find(c => c.active) ?? chats[0] ?? null };
  } catch { return null; }
}

/** A new chat is ready once its CLI has drawn something (busy) and then gone quiet (idle twice in a row); gives up waiting after 45 s and sends anyway. */
export async function whenReady(id: string, wait = (ms: number) => new Promise(r => setTimeout(r, ms)), limit = 45000) {
  const t0 = Date.now(); let sawBusy = false; let idle = 0;
  while (Date.now() - t0 < limit) {
    await wait(500);
    let chat: HubChat | undefined;
    try { chat = ((await (await fetch(`${HUB}/api/chats`)).json()) as HubChat[]).find(c => c.id === id); } catch { continue; }
    if (!chat) throw new Error("The new chat is gone");
    if (chat.state === "exited") throw new Error("The new chat's CLI ended before it was ready");
    if (chat.state === "busy") { sawBusy = true; idle = 0; }
    else if (sawBusy && ++idle >= 2) return;
  }
}

/** What the hub did with the picture: sent it (pressed Enter), held Enter back (its send guard: a question on screen, or unsent text in the prompt), or left it waiting. */
async function told(r: Response, title: string, wanted: boolean, isNew = false): Promise<string> {
  if (!r.ok) return "Couldn't send to Agent Hub";
  const j = (await r.json().catch(() => null)) as { held?: string | null } | null;
  if (wanted && j?.held) return `NOT sent: ${title} ${j.held === "menu" ? "is waiting on a question" : "has unsent text in its prompt"}. The picture is in its prompt: press Enter there.`;
  const where = isNew ? `the new chat ${title}` : title;
  return wanted ? `Sent to ${where}` : `In the prompt of ${where} (press Enter there)`;
}

function lastNew(): { agentId: string; cwd: string } | null {
  try { const v = JSON.parse(localStorage.getItem(NEW_KEY) || "null"); return v && typeof v.agentId === "string" && typeof v.cwd === "string" ? v : null; } catch { return null; }
}

/** "Send to chat": hidden unless the hub answers; checked at load and whenever the window regains focus. */
export function SendToChat({ getPng, say, wait }: { getPng: () => Promise<Blob>; say: (msg: string) => void; wait?: (ms: number) => Promise<unknown> }) {
  const [hub, setHub] = useState<Awaited<ReturnType<typeof loadChats>>>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ agentId: string; cwd: string } | null>(null); // the "Send to new chat" form, when open
  const [sendIt, setSendIt] = useState(() => { try { return localStorage.getItem(SENDIT_KEY) === "1"; } catch { return false; } });
  const box = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(null); // menu offset from the button, clamped into the viewport once measured
  const wasOpen = useRef(false);
  const skipReturnFocus = useRef(false); // an outside click keeps focus where the user clicked; Esc / toggle / sending return it to the button
  const pendingNew = useRef<{ chat: HubChat; pick: { agentId: string; cwd: string }; ready: boolean } | null>(null); // a new chat already created for a hand-off whose upload has not landed yet
  const check = useCallback(() => { loadChats().then(setHub); }, []);
  useEffect(() => { check(); window.addEventListener("focus", check); return () => window.removeEventListener("focus", check); }, [check]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { skipReturnFocus.current = true; setOpen(false); } };
    window.addEventListener("keydown", key); window.addEventListener("mousedown", out);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("mousedown", out); };
  }, [open]);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      menu.current?.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled])")?.focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      if (skipReturnFocus.current) skipReturnFocus.current = false;
      else box.current?.querySelector<HTMLButtonElement>('[data-testid="mka-send-chat"]')?.focus();
    }
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (!box.current || !menu.current) return;
      const anchor = box.current.getBoundingClientRect();
      const size = menu.current.getBoundingClientRect();
      const p = clampMenuPosition(anchor.left, anchor.bottom + 4, anchor.top, size.width, size.height, window.innerWidth, window.innerHeight);
      const rel = { left: p.left - anchor.left, top: p.top - anchor.top };
      setMenuPos(prev => (prev && prev.left === rel.left && prev.top === rel.top ? prev : rel));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, form !== null, hub?.chats.length]);
  if (!hub) return null;
  const post = async (c: { id: string }, sendIt = false) => fetch(`${HUB}/api/chats/${encodeURIComponent(c.id)}/image${sendIt ? "?send=1" : ""}`, { method: "POST", headers: { "Content-Type": "image/png" }, body: await getPng() });
  const send = async (c: HubChat) => {
    setOpen(false);
    try { say(await told(await post(c, sendIt), c.title, sendIt)); } catch { say("Couldn't send to Agent Hub"); }
  };
  const openForm = () => {
    const last = lastNew();
    const agentId = last && hub.agents.some(a => a.id === last.agentId) ? last.agentId : hub.front?.agentId ?? hub.agents[0]?.id ?? "";
    setForm({ agentId, cwd: last?.cwd ?? hub.front?.cwd ?? "" });
  };
  const sendNew = async () => {
    if (!form || !form.agentId || !form.cwd.trim()) return;
    const pick = { agentId: form.agentId, cwd: form.cwd.trim() };
    setOpen(false); setForm(null);
    try { localStorage.setItem(NEW_KEY, JSON.stringify(pick)); } catch { /* not remembered */ }
    say("Starting a new chat…");
    // Retrying this same hand-off after the upload failed reuses the chat already created for it (same agent + folder), so no second empty chat is left behind; changing the pick starts a fresh chat, and a landed picture clears the retry.
    const pending = pendingNew.current?.pick.agentId === pick.agentId && pendingNew.current?.pick.cwd === pick.cwd ? pendingNew.current : null;
    try {
      let chat = pending?.chat;
      if (!chat) {
        const r = await fetch(`${HUB}/api/chats`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pick) });
        const created = (await r.json().catch(() => null)) as (HubChat & { error?: string }) | null;
        if (!r.ok || !created?.id) { say(`Couldn't start a chat: ${created?.error ?? "Agent Hub said no"}`); return; }
        chat = created;
        pendingNew.current = { chat, pick, ready: false };
      }
      if (!pending?.ready) {
        await whenReady(chat.id, wait); // then always send (hub presses Enter), like the picker's Send to new chat
        if (pendingNew.current?.chat === chat) pendingNew.current.ready = true;
      }
      const res = await post(chat, true);
      if (res.ok && pendingNew.current?.chat === chat) pendingNew.current = null;
      say(await told(res, chat.title, true, true));
    } catch (e) { say(e instanceof Error && e.message.startsWith("The new chat") ? e.message : "Couldn't send to Agent Hub"); }
    check();
  };
  return <span className="mka-hub" ref={box}>
    <Btn size="sm" icon="external" data-testid="mka-send-chat" aria-haspopup="menu" aria-expanded={open} title="Send the picture to a chat in Agent Hub (Esc closes the menu)" onClick={() => { check(); setForm(null); setOpen(o => !o); }}>Send to chat</Btn>
    {open && <div className="mka-hub-menu" role="menu" data-testid="mka-chat-menu" ref={menu} style={menuPos ? { left: menuPos.left, top: menuPos.top } : undefined}>
      {hub.chats.length ? hub.chats.map(c => <button key={c.id} type="button" role="menuitem" className="mka-hub-row" data-testid="mka-chat-row" aria-current={c.active ? "true" : undefined} title={`${hub.names[c.agentId] ?? c.agentId} · ${c.title}${c.active ? " (current chat)" : ""}${c.state === "busy" ? " — busy" : ""}`} onClick={() => send(c)}>
        {c.active && <span className="mka-hub-cur" aria-hidden="true">●</span>}
        <span className="mka-hub-rowtext">{hub.names[c.agentId] ?? c.agentId} · {c.title}</span>
        {c.state === "busy" && <span className="mka-hub-busy">busy</span>}
      </button>)
        : <div className="mka-hub-empty" data-testid="mka-hub-empty">No open chats yet — paste a picture (Ctrl+V) and mark it up, or start a new chat below.</div>}
      {hub.chats.length > 0 && <label className="mka-hub-sendit" title="Off: the picture waits in the chat's prompt and you press Enter there. On: it is sent right away.">
        <input type="checkbox" data-testid="mka-send-it" checked={sendIt} onChange={e => { setSendIt(e.target.checked); try { localStorage.setItem(SENDIT_KEY, e.target.checked ? "1" : "0"); } catch { /* not remembered */ } }} />
        Send it (press Enter in the chat)
      </label>}
      <div className="mka-hub-sep" role="separator" />
      {!form ? <button type="button" role="menuitem" className="mka-hub-row mka-hub-new" data-testid="mka-new-chat" title="Start a new chat in Agent Hub and send the picture to it" onClick={openForm}>+ Send to new chat</button>
        : <form className="mka-hub-form" data-testid="mka-new-form" onSubmit={e => { e.preventDefault(); sendNew(); }}>
          <label>Agent <select data-testid="mka-new-agent" value={form.agentId} onChange={e => setForm({ ...form, agentId: e.target.value })}>
            {hub.agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></label>
          <label>Folder <input data-testid="mka-new-folder" value={form.cwd} placeholder="C:\Users\…\git\repo" spellCheck={false} autoFocus onChange={e => setForm({ ...form, cwd: e.target.value })} /></label>
          <Btn size="sm" variant="primary" type="submit" data-testid="mka-new-send" disabled={!form.agentId || !form.cwd.trim()}>Send to new chat</Btn>
        </form>}
      <div className="mka-hub-keys" data-testid="mka-hub-keys">Esc to close</div>
    </div>}
  </span>;
}

export const hubActions = (getPng: () => Promise<Blob>, say: (msg: string) => void): ReactNode => <SendToChat getPng={getPng} say={say} />;
