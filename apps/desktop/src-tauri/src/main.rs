// Inkling for Windows: one window showing the offline Inkling page (app/index.html, copied in by the apps workflow) in the
// system WebView2. "Open with > Inkling" passes the picture's path; it reaches the page as window.inklingDesktop.file (src/desktop.ts).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine;
mod watch;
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

/// Share sheet target (INK-4, the MSIX windows.shareTarget entry): Windows launches Inkling with a ShareTarget
/// activation when a person picks it under Share. The shared picture becomes a file this process opens: shared
/// files keep their own path (opened like "Open with"); shared image data (Bitmap, e.g. a screenshot) is written
/// to a temp file first. Null on any other launch (and, unpackaged, in dev). ShareTarget activation args need
/// Windows 10 2004+; on older builds the cast fails and the app just opens as usual.
#[cfg(windows)]
fn shared_picture() -> Option<String> {
    use windows::{
        core::{Interface, HSTRING},
        ApplicationModel::{
            Activation::{ActivationKind, IShareTargetActivatedEventArgs},
            AppInstance,
        },
    };
    let args = AppInstance::GetActivatedEventArgs().ok()?;
    if args.Kind().ok()? != ActivationKind::ShareTarget { return None; }
    let op = args.cast::<IShareTargetActivatedEventArgs>().ok()?.ShareOperation().ok()?;
    let _ = op.ReportStarted();
    let got = take_shared(&op);
    match &got {
        Some(_) => { let _ = op.ReportDataRetrieved(); let _ = op.ReportCompleted(); }
        None => { let _ = op.ReportError(&HSTRING::from("Inkling couldn't use that picture")); }
    }
    got
}

#[cfg(windows)]
fn take_shared(op: &windows::ApplicationModel::DataTransfer::ShareTarget::ShareOperation) -> Option<String> {
    use windows::{
        core::Interface,
        ApplicationModel::DataTransfer::{DataPackageView, StandardDataFormats},
        Storage::{StorageFile, Streams::DataReader},
    };
    let data: DataPackageView = op.Data().ok()?;
    let storage_items = StandardDataFormats::StorageItems().ok()?;
    let bitmap = StandardDataFormats::Bitmap().ok()?;
    if data.Contains(&storage_items).unwrap_or(false) {
        if let Ok(items) = data.GetStorageItemsAsync().and_then(|o| o.join()) {
            if let Ok(n) = items.Size() {
                for i in 0..n {
                    if let Ok(f) = items.GetAt(i).and_then(|it| it.cast::<StorageFile>()) {
                        if let Ok(p) = f.Path() { if !p.is_empty() { return Some(p.to_string()); } }
                    }
                }
            }
        }
    }
    if data.Contains(&bitmap).unwrap_or(false) {
        let go = || -> Option<String> {
            let opened = data.GetBitmapAsync().ok()?.join().ok()?.OpenReadAsync().ok()?.join().ok()?;
            let stream = opened.cast::<windows::Storage::Streams::IRandomAccessStream>().ok()?;
            let size = stream.Size().ok()?;
            if size == 0 { return None; }
            let reader = DataReader::CreateDataReader(&stream).ok()?;
            reader.LoadAsync(size.min(u32::MAX as u64) as u32).ok()?.join().ok()?;
            let mut bytes = vec![0u8; size as usize];
            reader.ReadBytes(&mut bytes).ok()?;
            let path = std::env::temp_dir().join(format!("inkling-shared-{}.png", std::process::id()));
            std::fs::write(&path, bytes).ok()?;
            Some(path.to_string_lossy().into_owned())
        };
        if let Some(p) = go() { return Some(p); }
    }
    None
}

#[cfg(not(windows))]
fn shared_picture() -> Option<String> { None }

/// When Inkling is already running (a window, or just the tray), a share launches a second process that the
/// single-instance plugin then closes: the shared picture's path is dropped in this file first, and the running
/// instance's plugin callback picks it up (take_share_drop). Freshness keeps a crashed share from reopening later.
fn share_drop_path() -> std::path::PathBuf { std::env::temp_dir().join("inkling-share-drop.txt") }
fn write_share_drop(picture: &str) { let _ = std::fs::write(share_drop_path(), picture); }
fn take_share_drop() -> Option<String> {
    let p = share_drop_path();
    let s = std::fs::read_to_string(&p).ok()?;
    let fresh = std::fs::metadata(&p).and_then(|m| m.modified()).map(|t| t.elapsed().map(|d| d.as_secs() < 60).unwrap_or(false)).unwrap_or(false);
    let _ = std::fs::remove_file(&p);
    let s = s.trim().to_string();
    if fresh && !s.is_empty() && Path::new(&s).is_file() { Some(s) } else { None }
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

/// Copy text: read the words in a PNG (base64) with the OCR engine built into Windows, in the languages the person has installed.
/// One line per line of text. Pictures larger than the engine's limit are scaled down first.
#[tauri::command]
async fn ocr(png: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(png).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || read_text(&bytes)).await.map_err(|e| e.to_string())?
}

#[cfg(windows)]
fn read_text(bytes: &[u8]) -> Result<String, String> {
    use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapDecoder, BitmapInterpolationMode, BitmapPixelFormat, BitmapTransform, ColorManagementMode, ExifOrientationMode};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};
    let go = || -> windows::core::Result<String> {
        let stream = InMemoryRandomAccessStream::new()?;
        let w = DataWriter::CreateDataWriter(&stream)?;
        w.WriteBytes(bytes)?; w.StoreAsync()?.join()?; w.FlushAsync()?.join()?; w.DetachStream()?;
        stream.Seek(0)?;
        let dec = BitmapDecoder::CreateAsync(&stream)?.join()?;
        let (pw, ph) = (dec.PixelWidth()?, dec.PixelHeight()?);
        let max = OcrEngine::MaxImageDimension()?;
        let t = BitmapTransform::new()?;
        if pw > max || ph > max {
            let k = max as f64 / pw.max(ph) as f64;
            t.SetScaledWidth(((pw as f64 * k) as u32).max(1))?; t.SetScaledHeight(((ph as f64 * k) as u32).max(1))?;
            t.SetInterpolationMode(BitmapInterpolationMode::Fant)?;
        }
        let bmp = dec.GetSoftwareBitmapTransformedAsync(BitmapPixelFormat::Bgra8, BitmapAlphaMode::Premultiplied, &t, ExifOrientationMode::IgnoreExifOrientation, ColorManagementMode::DoNotColorManage)?.join()?;
        let engine = OcrEngine::TryCreateFromUserProfileLanguages()?;
        let res = engine.RecognizeAsync(&bmp)?.join()?;
        let mut out = Vec::new();
        for line in res.Lines()? { out.push(line.Text()?.to_string()); }
        Ok(out.join("\n"))
    };
    go().map_err(|e| format!("Windows couldn't read the text: {e}"))
}

#[cfg(not(windows))]
fn read_text(_: &[u8]) -> Result<String, String> { Err("Copy text needs Windows here".into()) }

fn main() {
    // A Share sheet launch carries its picture in the activation, not argv: take it before anything else, and
    // drop it for the running instance in case this process turns out to be a second one (closed below).
    let share_pic = shared_picture();
    if let Some(p) = &share_pic { write_share_drop(p); }
    tauri::Builder::default()
        // a second "Open with" (or a Share) while Inkling is open: a new window for that picture (or bring the app forward)
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            match picture_arg(&argv).or_else(take_share_drop) {
                Some(p) => open(app, Some(p)),
                None => match app.webview_windows().values().next() {   // (only the tray is left: a fresh window)
                    Some(w) => { let _ = w.unminimize(); let _ = w.set_focus(); }
                    None => open(app, None),
                },
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![ocr])
        .setup(move |app| {
            let argv: Vec<String> = std::env::args().collect();
            watch::start(app.handle(), open)?;
            let drop = take_share_drop();   // consume this launch's drop either way, so no later launch reopens it
            let pic = picture_arg(&argv).or_else(|| share_pic.clone()).or(drop);
            if pic.is_some() || !watch::launched_at_startup() { open(app.handle(), pic); }   // at sign-in: just the tray
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Inkling failed to start")
        .run(|_app, e| {
            // closing the last window leaves Inkling in the tray while it watches for snips (Quit in the tray menu ends it)
            if let tauri::RunEvent::ExitRequested { api, code: None, .. } = e { if watch::mode() != watch::OFF { api.prevent_exit(); } }
        });
}
