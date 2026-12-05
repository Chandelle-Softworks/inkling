// Agent Hub hand-off (CLAUDE.md CONTRACT, "Markup hand-off"): open a ?img= shot from the hub, and send the flattened picture to one of its chats.
// All hub-specific code lives here, outside src/core (which is synced into the Compendium and stays generic).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Btn } from "./ui";
import "./hub.css";

export const HUB = "http://127.0.0.1:47600";
const SHOT = /^http:\/\/127\.0\.0\.1:47600\/shots\/[0-9a-f]+\.png$/; // exactly one of the hub's own shots, nothing else under that prefix

interface HubChat { id: string; agentId: string; title: string; active: boolean }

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

/** The hub's chats (active first) with their agent names, or null when the hub isn't answering. */
async function loadChats(): Promise<{ chats: HubChat[]; names: Record<string, string> } | null> {
  try {
    const r = await fetch(`${HUB}/api/chats`); if (!r.ok) return null;
    const chats = (await r.json()) as HubChat[];
    const names: Record<string, string> = {};
    try { const a = await fetch(`${HUB}/api/agents`); if (a.ok) for (const g of (await a.json()) as { id: string; name: string }[]) names[g.id] = g.name; } catch { /* ids stand in for names */ }
    return { chats: [...chats].sort((x, y) => Number(!!y.active) - Number(!!x.active)), names };
  } catch { return null; }
}

/** "Send to chat": hidden unless the hub answers; checked at load and whenever the window regains focus. */
export function SendToChat({ getPng, say }: { getPng: () => Promise<Blob>; say: (msg: string) => void }) {
  const [hub, setHub] = useState<Awaited<ReturnType<typeof loadChats>>>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const check = useCallback(() => { loadChats().then(setHub); }, []);
  useEffect(() => { check(); window.addEventListener("focus", check); return () => window.removeEventListener("focus", check); }, [check]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", key); window.addEventListener("mousedown", out);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("mousedown", out); };
  }, [open]);
  if (!hub) return null;
  const send = async (c: HubChat) => {
    setOpen(false);
    try {
      const r = await fetch(`${HUB}/api/chats/${encodeURIComponent(c.id)}/image`, { method: "POST", headers: { "Content-Type": "image/png" }, body: await getPng() });
      say(r.ok ? `Sent to ${c.title}` : "Couldn't send to Agent Hub");
    } catch { say("Couldn't send to Agent Hub"); }
  };
  return <span className="mka-hub" ref={box}>
    <Btn size="sm" icon="external" data-testid="mka-send-chat" aria-haspopup="menu" aria-expanded={open} onClick={() => { check(); setOpen(o => !o); }}>Send to chat</Btn>
    {open && <div className="mka-hub-menu" role="menu" data-testid="mka-chat-menu">
      {hub.chats.length ? hub.chats.map(c => <button key={c.id} type="button" role="menuitem" className="mka-hub-row" data-testid="mka-chat-row" onClick={() => send(c)}>{hub.names[c.agentId] ?? c.agentId} · {c.title}</button>)
        : <div className="mka-hub-empty">No open chats in Agent Hub</div>}
    </div>}
  </span>;
}

export const hubActions = (getPng: () => Promise<Blob>, say: (msg: string) => void): ReactNode => <SendToChat getPng={getPng} say={say} />;
