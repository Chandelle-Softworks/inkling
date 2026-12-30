import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Two strokes per command, so the icon follows the foreground and accent of its surface.
const paths = {
  New: ["M5 3h10l4 4v6M5 3v18h7M14 3v5h5", "M18 15v6m-3-3h6"],
  Open: ["M3 18V5h7l2 3h8v3", "M3 19l3-8h16l-3 8z"],
  Paste: ["M8 5H5v16h14V5h-3M9 3h6v4H9z", "M9 12h6m-6 4h4"],
  "Add image": ["M21 11V4H3v16h10M3 17l5-5 5 5 3-3M8 8h.1", "M19 15v6m-3-3h6"],
  Undo: ["M4 9h9a7 7 0 0 1 7 7v2", "M9 4 4 9l5 5"],
  Redo: ["M20 9h-9a7 7 0 0 0-7 7v2", "M15 4l5 5-5 5"],
  Delete: ["M6 7l1 14h10l1-14M4 6h16M10 6V3h4v3", "M10 10v7m4-7v7"],
  Crop: ["M6 3v15h15", "M3 6h15v15"],
  Trim: ["M4 4h16v16H4z", "M8 8h8v8H8zM2 12h5m10 0h5"],
  Select: ["M4 3l6 17 3-7 7-3z", "M14 14l6 6"],
  Comment: ["M4 4h16v13H11l-5 4v-4H3V4z", "M7 9h9m-9 4h6"],
  Text: ["M4 7V4h16v3M12 4v16", "M8 20h8"],
  Draw: ["M4 16 16 4q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4", "M4 16l4 4M13 20h8"],
  Eraser: ["M3 13 14 2l8 8-10 10H9z", "M8 8l8 8M9 20h12"],
  Shapes: ["M3 3h12v12H3z", "M21 15a6 6 0 1 1-12 0 6 6 0 0 1 12 0"],
  Symbols: ["M12 2l3 7 7 .6-5.4 4.8 1.4 7-6-3.7-6 3.7 1.4-7L2 9.6 9 9z", "M10 12l2 2 3-4"],
  Border: ["M3 3h18v18H3z", "M7 7h10v10H7z"],
  "Copy text": ["M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4", "M9 9h6m-3 0v7"],
  Copy: ["M8 8h13v13H8z", "M4 16H3V3h13v1"],
  "Save PNG": ["M4 15v5h16v-5", "M12 3v12m-5-5 5 5 5-5"],
  hide: ["M6 13l6-6 6 6", "M6 18l6-6 6 6"],
  image: ["M2 5h20v14H2z", "M3 17l6-6 4 4 3-3 5 5M15 9h.1"]
} as const;

export function RibbonIcon({ name }: { name: keyof typeof paths }) {
  const [base, detail] = paths[name];
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
    <path d={base} /><path stroke="var(--accent, currentColor)" d={detail} />
  </svg>;
}

export interface RibbonContent {
  image: ReactNode;
  output: ReactNode;
  message: string;
  messageInTitle?: boolean;
  collapsed: boolean;
}

interface RibbonProps {
  content: RibbonContent;
  edit: ReactNode;
  markup: ReactNode;
  addImage: ReactNode;
  drawer: ReactNode;
  undo: () => void;
  redo: () => void;
  viewOnly: boolean;
}

export function Ribbon({ content, edit, markup, addImage, drawer, viewOnly, undo, redo }: RibbonProps) {
  const groups = [
    { name: "Image", tools: <>{content.image}{addImage}</> },
    ...(viewOnly ? [] : [{ name: "Edit", tools: edit }, { name: "Markup", tools: markup }]),
    { name: "Export", tools: content.output },
  ];
  const [tab, setTab] = useState("Markup");
  const selected = groups.some(g => g.name === tab) ? tab : "Image";
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = row.current, ribbon = strip?.parentElement;
    if (!strip || !ribbon || content.collapsed) return;
    // Measure the actual commands, including optional host buttons. Restore the mode before paint.
    const fit = () => {
      ribbon.removeAttribute("data-compact");
      ribbon.toggleAttribute("data-compact", strip.scrollWidth > strip.clientWidth);
    };
    fit();
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    sizes?.observe(ribbon);
    const commands = new MutationObserver(fit);
    strip.querySelectorAll(".ink-actions").forEach(el => commands.observe(el, { childList: true }));
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      sizes?.disconnect();
      commands.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  }, [content.collapsed, viewOnly]);
  return <div className="ink-ribbon" role="toolbar" aria-label="Inkling tools" hidden={content.collapsed}>
    {!viewOnly && <div className="ink-quick">
      <button type="button" aria-label="Undo" onClick={undo}><RibbonIcon name="Undo" /></button>
      <button type="button" aria-label="Redo" onClick={redo}><RibbonIcon name="Redo" /></button>
    </div>}
    <div className="ink-tabs" role="group" aria-label="Ribbon groups">
      {groups.map(g => <button key={g.name} type="button" aria-pressed={selected === g.name} onClick={() => setTab(g.name)}>{g.name}</button>)}
    </div>
    <div className="ink-row" ref={row}>
      {groups.map(g => <div key={g.name} role="group" aria-label={g.name} className="ink-group" data-selected={selected === g.name}>
        <div className="ink-actions">{g.tools}</div>
        <span className="ink-caption" aria-hidden="true">{g.name}</span>
        {g.name === "Markup" && drawer}
      </div>)}
    </div>
  </div>;
}
