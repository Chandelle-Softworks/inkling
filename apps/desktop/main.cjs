// Inkling for Windows: one window showing app/Markup.html (the offline build, copied in by the apps workflow).
// "Open with > Inkling" passes the picture's path; the preload hands its bytes to the page (src/desktop.ts).
const { app, BrowserWindow, ipcMain, session, shell } = require("electron");
const fs = require("node:fs"), path = require("node:path");

const TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp" };
const pictureArg = argv => argv.slice(1).find(a => TYPES[path.extname(a).toLowerCase()] && fs.existsSync(a)) || null;
const readPicture = p => { try { return { name: path.basename(p), type: TYPES[path.extname(p).toLowerCase()], data: fs.readFileSync(p).toString("base64") }; } catch { return null; } };

let pending = pictureArg(process.argv);
ipcMain.on("inkling:file", e => { e.returnValue = pending ? readPicture(pending) : null; pending = null; });

function open() {
  const win = new BrowserWindow({ width: 1280, height: 860, minWidth: 420, minHeight: 480, backgroundColor: "#1a2340", autoHideMenuBar: true, title: "Inkling",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true } });
  win.loadFile(path.join(__dirname, "app", "Markup.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  return win;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  // a second "Open with" while Inkling is open: a new window for that picture
  app.on("second-instance", (_e, argv) => { pending = pictureArg(argv); open(); });
  app.whenReady().then(() => {
    // the page reads and writes pictures on the clipboard (Paste, Copy)
    session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === "clipboard-read" || perm === "clipboard-sanitized-write"));
    session.defaultSession.setPermissionCheckHandler((_wc, perm) => perm === "clipboard-read" || perm === "clipboard-sanitized-write");
    open();
  });
  app.on("window-all-closed", () => app.quit());
}
