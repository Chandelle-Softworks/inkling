import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./base.css";
import { MarkupApp } from "./core/MarkupApp";
import "./core/app.css";
import { hubActions, hubInitialPicture } from "./hub";
import { desktopFile, desktopPicture } from "./desktop";
import { desktopChrome } from "./desktopChrome";
import { readText } from "./ocr";
import { UpdateBanner } from "./update";

// The picture to start with: the file the Windows app was opened with, else an Agent Hub shot (?img=), else the clipboard (MarkupApp).
const file = desktopFile();
const initialPicture = file ? async () => desktopPicture(file) : hubInitialPicture;
const note = file ? `Opened ${file.name}` : "Opened the picture from Agent Hub";
createRoot(document.getElementById("root")!).render(<StrictMode><MarkupApp initialPicture={initialPicture} initialPictureNote={note} extraActions={hubActions} readText={readText} {...desktopChrome()} /><UpdateBanner /></StrictMode>);
