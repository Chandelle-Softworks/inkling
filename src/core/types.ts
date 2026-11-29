// Markup item types (part of markup/core: owned by the Markup repo, synced in; see markup/core/README.md).
/** One markup item on the figure canvas. */
/** `tip` (text only) = a label with its own arrow: the canvas point the arrow ends on. Moving the label leaves the tip where it is. */
export type ShapeKind = "star" | "circle" | "triangle" | "square" | "diamond" | "check" | "x" | "no" | "question" | "chevron";   // check / x / no / question / chevron = stickers (stroked, `text` = optional initials beside it)
/** `t: "shape"` = a FILLED shape (the Shapes tool) in the box x, y, w, h (w / h may be negative like a box), `shape` = which one (star when missing). */
export interface Item { t: "arrow" | "line" | "box" | "ellipse" | "pen" | "text" | "img" | "shape"; shape?: ShapeKind; x: number; y: number; w: number; h: number; color: string; background?: string; canvasOrigin?: [number, number]; pts?: [number, number][]; text?: string; el?: HTMLImageElement; tip?: [number, number]; rot?: number }   // rot = a chevron sticker's turn in radians (0 = points right)
export type Pad = { t: number; r: number; b: number; l: number };
