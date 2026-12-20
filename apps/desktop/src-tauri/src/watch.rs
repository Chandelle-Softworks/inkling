// Inkling piggybacks on Snipping Tool (Josiah 2026-12-19: "Snipping Tool does the snip work, then Inkling offers to mark it up"): it stays in the
// tray and, for each new snip, shows a "Mark up with Inkling" notification with the snip in it; clicking it opens the snip in Inkling.
// "screenshots" (the default) watches the Screenshots folder Snipping Tool saves into; "clipboard" offers any picture copied to the clipboard
// (by another app: Inkling's own Copy is ignored); "off" = an ordinary app that quits with its last window. The tray menu switches between them;
// the choice is kept in settings.json in the app's config folder.
use std::{
    path::{Path, PathBuf},
    sync::{atomic::{AtomicU8, Ordering}, Mutex},
    time::{Duration, Instant},
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager,
};

pub const OFF: u8 = 0;
pub const SCREENSHOTS: u8 = 1;
pub const CLIPBOARD: u8 = 2;
static MODE: AtomicU8 = AtomicU8::new(SCREENSHOTS);

pub fn mode() -> u8 { MODE.load(Ordering::SeqCst) }

fn settings_file(app: &AppHandle) -> Option<PathBuf> { app.path().app_config_dir().ok().map(|d| d.join("settings.json")) }
fn name(m: u8) -> &'static str { match m { OFF => "off", CLIPBOARD => "clipboard", _ => "screenshots" } }

fn load(app: &AppHandle) {
    let m = settings_file(app).and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .and_then(|v| v.get("watch").and_then(|w| w.as_str()).map(|w| match w { "off" => OFF, "clipboard" => CLIPBOARD, _ => SCREENSHOTS }))
        .unwrap_or(SCREENSHOTS);
    MODE.store(m, Ordering::SeqCst);
}

fn save(app: &AppHandle) {
    if let Some(f) = settings_file(app) {
        if let Some(d) = f.parent() { let _ = std::fs::create_dir_all(d); }
        let _ = std::fs::write(f, serde_json::json!({ "watch": name(mode()) }).to_string());
    }
}

/// The tray icon and its menu, then the two watchers (each idles while its mode is off).
pub fn start(app: &AppHandle, open: fn(&AppHandle, Option<String>)) -> tauri::Result<()> {
    load(app);
    let open_item = MenuItem::with_id(app, "open", "Open Inkling", true, None::<&str>)?;
    let shots = CheckMenuItem::with_id(app, "screenshots", "Offer to mark up new screenshots", true, mode() == SCREENSHOTS, None::<&str>)?;
    let clip = CheckMenuItem::with_id(app, "clipboard", "Offer to mark up copied pictures", true, mode() == CLIPBOARD, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Inkling", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open_item, &PredefinedMenuItem::separator(app)?, &shots, &clip, &PredefinedMenuItem::separator(app)?, &quit])?;
    let (s2, c2) = (shots.clone(), clip.clone());
    let mut tray = TrayIconBuilder::with_id("inkling").tooltip("Inkling").menu(&menu).show_menu_on_left_click(false)
        .on_menu_event(move |app, e| {
            let pick = |m: u8| { MODE.store(if mode() == m { OFF } else { m }, Ordering::SeqCst); let _ = s2.set_checked(mode() == SCREENSHOTS); let _ = c2.set_checked(mode() == CLIPBOARD); save(app); };
            match e.id().as_ref() {
                "open" => open(app, None),
                "screenshots" => pick(SCREENSHOTS),
                "clipboard" => pick(CLIPBOARD),
                "quit" => app.exit(0),
                _ => {}
            }
        })
        .on_tray_icon_event(move |t, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {   // bring Inkling forward, or a fresh window
                match t.app_handle().webview_windows().values().next() { Some(w) => { let _ = w.unminimize(); let _ = w.set_focus(); } None => open(t.app_handle(), None) }
            }
        });
    if let Some(icon) = app.default_window_icon() { tray = tray.icon(icon.clone()); }
    tray.build(app)?;
    #[cfg(windows)]
    {
        let a = app.clone(); std::thread::spawn(move || watch_folder(a, open));
        let a = app.clone(); std::thread::spawn(move || watch_clipboard(a, open));
    }
    Ok(())
}

fn is_picture(p: &Path) -> bool {
    matches!(p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp"))
}

/// The Screenshots folder (it can be moved, or live in OneDrive): Windows' known folder, else Pictures\Screenshots.
#[cfg(windows)]
fn screenshots_dir() -> Option<PathBuf> {
    use windows::Win32::{System::Com::CoTaskMemFree, UI::Shell::{FOLDERID_Screenshots, SHGetKnownFolderPath, KF_FLAG_DEFAULT}};
    unsafe {
        if let Ok(p) = SHGetKnownFolderPath(&FOLDERID_Screenshots, KF_FLAG_DEFAULT, None) {
            let s = p.to_string().ok(); CoTaskMemFree(Some(p.0 as _));
            if let Some(s) = s { return Some(PathBuf::from(s)); }
        }
    }
    std::env::var_os("USERPROFILE").map(|h| PathBuf::from(h).join("Pictures").join("Screenshots"))
}

#[cfg(windows)]
fn watch_folder(app: AppHandle, open: fn(&AppHandle, Option<String>)) {
    use notify::{event::{CreateKind, ModifyKind, RenameMode}, EventKind, RecursiveMode, Watcher};
    let Some(dir) = screenshots_dir() else { return };
    let _ = std::fs::create_dir_all(&dir);
    let (tx, rx) = std::sync::mpsc::channel();
    let Ok(mut w) = notify::recommended_watcher(tx) else { return };
    if w.watch(&dir, RecursiveMode::NonRecursive).is_err() { return; }
    let seen: Mutex<Vec<(PathBuf, Instant)>> = Mutex::new(Vec::new());
    for ev in rx.into_iter().flatten() {
        if mode() != SCREENSHOTS { continue; }
        if !matches!(ev.kind, EventKind::Create(CreateKind::File | CreateKind::Any) | EventKind::Modify(ModifyKind::Name(RenameMode::To | RenameMode::Any))) { continue; }
        for p in ev.paths.into_iter().filter(|p| is_picture(p)) {
            {   // one window per snip, however many events the save makes
                let mut s = seen.lock().unwrap();
                s.retain(|(_, t)| t.elapsed() < Duration::from_secs(10));
                if s.iter().any(|(q, _)| *q == p) { continue; }
                s.push((p.clone(), Instant::now()));
            }
            // wait until the file stops growing (Snipping Tool is still writing it)
            let mut last = u64::MAX;
            for _ in 0..40 {
                std::thread::sleep(Duration::from_millis(150));
                let n = std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
                if n > 0 && n == last { break; }
                last = n;
            }
            if p.is_file() { offer(&app, open, Some(p.to_string_lossy().into_owned())); }
        }
    }
}

#[cfg(windows)]
fn watch_clipboard(app: AppHandle, open: fn(&AppHandle, Option<String>)) {
    use windows::Win32::{
        System::{DataExchange::{GetClipboardSequenceNumber, IsClipboardFormatAvailable}, Threading::GetCurrentProcessId},
        UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId},
    };
    let mut seq = unsafe { GetClipboardSequenceNumber() };
    loop {
        std::thread::sleep(Duration::from_millis(400));
        let now = unsafe { GetClipboardSequenceNumber() };
        if now == seq { continue; }
        seq = now;
        if mode() != CLIPBOARD { continue; }
        // a picture (CF_BITMAP 2, CF_DIB 8, CF_DIBV5 17), copied by another app: Inkling's own Copy stays put
        let picture = unsafe { [2u32, 8, 17].iter().any(|f| IsClipboardFormatAvailable(*f).is_ok()) };
        if !picture { continue; }
        let mine = unsafe { let mut pid = 0u32; GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid)); pid == GetCurrentProcessId() };
        if mine { continue; }
        std::thread::sleep(Duration::from_millis(250));   // let the copying app finish writing every format
        offer(&app, open, None);   // the page reads the clipboard when it starts
    }
}

/// Started by Windows at sign-in (the MSIX startup task): stay in the tray, open nothing.
#[cfg(windows)]
pub fn launched_at_startup() -> bool {
    use windows::ApplicationModel::{Activation::ActivationKind, AppInstance};
    AppInstance::GetActivatedEventArgs().ok().flatten_args().map(|a| a == ActivationKind::StartupTask).unwrap_or(false)
}
#[cfg(not(windows))]
pub fn launched_at_startup() -> bool { false }

#[cfg(windows)]
trait FlattenArgs { fn flatten_args(self) -> Option<windows::ApplicationModel::Activation::ActivationKind>; }
#[cfg(windows)]
impl FlattenArgs for Option<windows::ApplicationModel::Activation::IActivatedEventArgs> {
    fn flatten_args(self) -> Option<windows::ApplicationModel::Activation::ActivationKind> { self.and_then(|a| a.Kind().ok()) }
}

/// The notification: "Mark up with Inkling", the snip as its picture; a click on it (or its button) opens the snip in Inkling.
/// Windows keeps it in the notification centre too; a click there while Inkling runs works the same. If Windows refuses the notification
/// (notifications off for Inkling), nothing opens on its own: the tray still has Open Inkling.
#[cfg(windows)]
fn offer(app: &AppHandle, open: fn(&AppHandle, Option<String>), picture: Option<String>) {
    use windows::{core::{HSTRING, IInspectable}, Data::Xml::Dom::XmlDocument, Foundation::TypedEventHandler, UI::Notifications::{ToastNotification, ToastNotificationManager}};
    static SHOWN: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());   // kept alive so their click handlers stay registered
    let esc = |t: &str| t.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;");
    let (title, body, image) = match &picture {
        Some(p) => ("New screenshot", "Mark it up with Inkling", format!(r#"<image src="{}"/>"#, esc(&format!("file:///{}", p.replace('\\', "/").replace(' ', "%20"))))),
        None => ("Picture copied", "Mark it up with Inkling", String::new()),
    };
    let xml = format!(r#"<toast launch="inkling" activationType="foreground"><visual><binding template="ToastGeneric"><text>{title}</text><text>{body}</text>{image}</binding></visual><actions><action content="Mark up" arguments="markup" activationType="foreground"/></actions></toast>"#);
    let go = || -> windows::core::Result<()> {
        let doc = XmlDocument::new()?; doc.LoadXml(&HSTRING::from(xml))?;
        let toast = ToastNotification::CreateToastNotification(&doc)?;
        let (a, pic) = (app.clone(), picture.clone());
        toast.Activated(&TypedEventHandler::<ToastNotification, IInspectable>::new(move |_, _| { open(&a, pic.clone()); Ok(()) }))?;
        ToastNotificationManager::CreateToastNotifier()?.Show(&toast)?;
        let mut v = SHOWN.lock().unwrap(); v.push(toast); let n = v.len(); if n > 20 { v.drain(..n - 20); }
        Ok(())
    };
    if let Err(e) = go() { eprintln!("Inkling: could not show the notification: {e}"); }
}
