// The Inkling editor as a module: what a host app (Imagine, Agent Hub, L-GIS, ...) imports from "@chandelle-softworks/inkling".
// Buttons, the file picker and clipboard helpers come from "@chandelle-softworks/inkling/ui"; a host with its own look aliases that
// path to its own module with the same exports (see src/ui.tsx). Styles: "@chandelle-softworks/inkling/style.css" (the editor),
// plus "/app.css" for the whole app and "/base.css" for the standalone tokens and buttons.
export { MarkupEditor, MarkupEditor as InklingEditor, flattenMarkup, flattenLive, draw, darker, itemsAtPad, NOPAD, STICKERS, SHAPES } from "./MarkupEditor";
export type { MarkupApi, MarkupApi as InklingApi } from "./MarkupEditor";
export { MarkupApp, MarkupApp as InklingApp, blankPage } from "./MarkupApp";
export type { MarkupAppProps, MarkupAppProps as InklingAppProps } from "./MarkupApp";
export { toPx, fromPx } from "./live";
export type { Live, XY } from "./live";
export type { Item, Pad, ShapeKind } from "./types";
export { plateExit, wrapLines, contentBox } from "./geom";
