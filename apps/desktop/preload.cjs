// Hands the page the picture Inkling was opened with (read once, then null). See src/desktop.ts.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("inklingDesktop", { file: ipcRenderer.sendSync("inkling:file") });
