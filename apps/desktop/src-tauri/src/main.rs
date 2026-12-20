// Inkling for Windows: one window showing the offline Inkling page (app/index.html, copied in by the apps workflow) in the
// system WebView2. "Open with > Inkling" passes the picture's path; it reaches the page as window.inklingDesktop.file (src/desktop.ts).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
use std::{path::Path, sync::atomic::{AtomicUsize, Ordering}};
use tauri::{webview::NewWindowResponse, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const TYPES: &[(&str, &str)] = &[("png", "image/png"), ("jpg", "image/jpeg"), ("jpeg", "image/jpeg"), ("gif", "image/gif"), ("webp", "image/webp"), ("bmp", "image/bmp")];
static WINDOWS: AtomicUsize = AtomicUsize::new(0);

fn mime(p: &Path) -> Option<&'static str> {
    let ext = p.extension()?.to_str()?.to_ascii_lowercase();
    TYPES.iter().find(|(e, _)| *e == ext).map(|(_, t)| *t)
}

/// The first argument that is a picture file (argv[0] is the program).
fn picture_arg(argv: &[String]) -> Option<String> {
    argv.iter().skip(1).find(|a| { let p = Path::new(a); mime(p).is_some() && p.is_file() }).cloned()
}

/// `window.inklingDesktop = { file: { name, type, data (base64) } | null }`, set before the page's own scripts run.
fn desktop_script(picture: Option<&str>) -> String {
    let file = picture.and_then(|p| {
        let path = Path::new(p);
        let data = std::fs::read(path).ok()?;
        Some(serde_json::json!({
            "name": path.file_name()?.to_string_lossy(),
            "type": mime(path)?,
            "data": base64::engine::general_purpose::STANDARD.encode(data),
        }))
    });
    format!("window.inklingDesktop = Object.freeze({{ file: {} }});", file.unwrap_or(serde_json::Value::Null))
}

fn open(app: &AppHandle, picture: Option<String>) {
    let n = WINDOWS.fetch_add(1, Ordering::SeqCst);
    let handle = app.clone();
    let built = WebviewWindowBuilder::new(app, format!("inkling-{n}"), WebviewUrl::App("index.html".into()))
        .title("Inkling")
        .inner_size(1280.0, 860.0)
        .min_inner_size(420.0, 480.0)
        .background_color(tauri::webview::Color(0x1a, 0x23, 0x40, 0xff))
        .decorations(false)   // chromeless: Inkling's header is the title bar (src/desktopChrome.tsx), Windows keeps the edges, shadow and snapping
        .enable_clipboard_access()   // Paste / Copy read and write pictures on the clipboard without a prompt
        .initialization_script(desktop_script(picture.as_deref()))
        // web links open in the browser; the editor's own pop-out window (about:blank) opens as a window of the app
        .on_new_window(move |url, _features| {
            if matches!(url.scheme(), "http" | "https" | "mailto") {
                let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                NewWindowResponse::Deny
            } else {
                NewWindowResponse::Allow
            }
        })
        .build();
    if let Err(e) = built { eprintln!("Inkling: could not open a window: {e}"); }
}

fn main() {
    tauri::Builder::default()
        // a second "Open with" while Inkling is open: a new window for that picture (or bring the app forward)
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            match picture_arg(&argv) {
                Some(p) => open(app, Some(p)),
                None => if let Some(w) = app.webview_windows().values().next() { let _ = w.unminimize(); let _ = w.set_focus(); },
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let argv: Vec<String> = std::env::args().collect();
            open(app.handle(), picture_arg(&argv));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Inkling failed to start");
}
