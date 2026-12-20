// Markup item types (part of markup/core: owned by the Markup repo, synced in; see markup/core/README.md).
/** One markup item on the figure canvas. */
/** `tip` (text only) = a label with its own arrow: the canvas point the arrow ends on. Moving the label leaves the tip where it is. */
export type ShapeKind = "star" | "circle" | "triangle" | "square" | "diamond" | "check" | "x" | "no" | "question" | "chevron";   // check / x / no / question / chevron = stickers (stroked, `text` = optional initials beside it)
/** `t: "shape"` = a FILLED shape (the Shapes tool) in the box x, y, w, h (w / h may be negative like a box), `shape` = which one (star when missing). */
export interface Item { t: "arrow" | "line" | "box" | "ellipse" | "pen" | "text" | "img" | "shape"; shape?: ShapeKind; x: number; y: number; w: number; h: number; color: string; background?: string; canvasOrigin?: [number, number]; pts?: [number, number][]; pw?: number[]; text?: string; el?: HTMLImageElement; tip?: [number, number]; rot?: number;
  /** a label (has `tip`) drawn as a comic bubble instead of a plate + arrow: speech = a rounded bubble with a tail, thought = a cloud with a trail of puffs */
  bubble?: "speech" | "thought";
  /** live layer (live.ts): the anchor (e.g. ROI) a label tip / shape centre sits on; `hidden` = this render only (anchor gone / out of view), never stored;
   *  `meta` = the host's own fields, carried through edits untouched */
  /** pw (pen only) = a stylus's pressure (0..1) at each of `pts`, so the stroke thickens and thins; missing = even width (mouse, finger) */
  pin?: string; hidden?: boolean; meta?: Record<string, unknown> }   // rot = a chevron sticker's turn in radians (0 = points right)
export type Pad = { t: number; r: number; b: number; l: number };
