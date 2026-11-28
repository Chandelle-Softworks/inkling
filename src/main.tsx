import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./base.css";
import { MarkupApp } from "./core/MarkupApp";
import "./core/app.css";

createRoot(document.getElementById("root")!).render(<StrictMode><MarkupApp /></StrictMode>);
