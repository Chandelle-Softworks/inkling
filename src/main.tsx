import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./base.css";
import { MarkupApp } from "./core/MarkupApp";
import "./core/app.css";
import { hubActions, hubInitialPicture } from "./hub";

createRoot(document.getElementById("root")!).render(<StrictMode><MarkupApp initialPicture={hubInitialPicture} initialPictureNote="Opened the picture from Agent Hub" extraActions={hubActions} /></StrictMode>);
