import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./base.css";
import { MarkupApp } from "./core/MarkupApp";
import "./core/app.css";
import { hubActions, hubInitialPicture } from "./hub";
import { looksLikeShareLaunch, shareInitialPicture } from "./share";
import { desktopFile, desktopPicture } from "./desktop";
import { desktopChrome } from "./desktopChrome";
import { readText } from "./ocr";
import { UpdateBanner } from "./update";

// The picture to start with: the file the Windows app was opened with, else an Agent Hub shot (?img=), else a picture
// another app shared with Inkling (Share menu), else the clipboard (MarkupApp).
const file = desktopFile();
const shared = looksLikeShareLaunch();
const initialPicture = file ? async () => desktopPicture(file) : async () => (await hubInitialPicture()) ?? (await shareInitialPicture());
const note = file ? `Opened ${file.name}` : shared ? "Opened the picture shared with Inkling" : "Opened the picture from Agent Hub";
createRoot(document.getElementById("root")!).render(<StrictMode><MarkupApp initialPicture={initialPicture} initialPictureNote={note} initialPictureName={file?.name} extraActions={hubActions} readText={readText} {...desktopChrome()} /><UpdateBanner /></StrictMode>);
