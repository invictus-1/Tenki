// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

//! Tenki's native shell. The forecast engine and interface live in the web view (`src/`).
//! On Windows this side adds the taskbar tray widget: an icon that shows the temperature, opens the app
//! on click, and keeps Tenki running when the window is closed. On Android it only provides location.

mod problem_list;
mod problems;
mod trouble;
#[cfg(windows)]
mod update;
#[cfg(windows)]
mod words;

#[cfg(windows)]
mod placement {
    #[derive(Clone, Copy, Debug, PartialEq)]
    struct Placement {
        x: i32,
        y: i32,
        w: u32,
        h: u32,
        max: bool,
    }

    impl Placement {
        fn parse(v: &str) -> Option<Placement> {
            let p: Vec<&str> = v.split_whitespace().collect();
            let [x, y, w, h, max] = p[..] else { return None };
            Some(Placement { x: x.parse().ok()?, y: y.parse().ok()?, w: w.parse().ok()?, h: h.parse().ok()?, max: max == "1" })
        }
        fn text(&self) -> String {
            format!("{} {} {} {} {}", self.x, self.y, self.w, self.h, self.max as u8)
        }
    }

    struct Desk {
        x: i32, y: i32, w: u32, h: u32, scale: f64,
    }

    impl Desk {
        fn new(m: &tauri::Monitor) -> Self {
            // WINDOWPLACEMENT uses workspace coordinates, including for left taskbars.
            Self { x: m.position().x, y: m.position().y, w: m.work_area().size.width,
                h: m.work_area().size.height, scale: m.scale_factor() }
        }
        fn contains(&self, p: Placement) -> bool {
            p.w > 0 && p.h > 0 && p.x >= self.x && p.y >= self.y &&
                i64::from(p.x) + i64::from(p.w) <= i64::from(self.x) + i64::from(self.w) &&
                i64::from(p.y) + i64::from(p.h) <= i64::from(self.y) + i64::from(self.h)
        }
        fn fit(&self, mut p: Placement, frame: (u32, u32), center: bool) -> (Placement, f64) {
            let zoom = self.scale.min(self.w.saturating_sub(frame.0) as f64 / 360.)
                .min(self.h.saturating_sub(frame.1) as f64 / 560.);
            let here = self.contains(p) && !center;
            p.w = p.w.max((360. * zoom).ceil() as u32 + frame.0).min(self.w);
            p.h = p.h.max((560. * zoom).ceil() as u32 + frame.1).min(self.h);
            let dx = (self.w - p.w) as i32;
            let dy = (self.h - p.h) as i32;
            p.x = self.x.saturating_add(if here { p.x.saturating_sub(self.x).min(dx) } else { dx / 2 });
            p.y = self.y.saturating_add(if here { p.y.saturating_sub(self.y).min(dy) } else { dy / 2 });
            (p, zoom)
        }
    }

    #[test]
    fn restored_window_fits_the_work_area_on_another_screen() {
        let left = Desk { x: -1920, y: 0, w: 1920, h: 1040, scale: 1.0 };
        let p = Placement::parse("-1600 40 1280 820 1").unwrap();
        assert_eq!(left.fit(p, (16, 39), false).0, p);
        let main = Desk { x: 0, y: 0, w: 1024, h: 680, scale: 1.5 };
        let (fit, scale) = main.fit(p, (16, 39), true);
        assert!(main.contains(fit) && fit.max && scale < 1.5);
        assert!(!main.contains(Placement { x: i32::MAX, w: u32::MAX, ..p }));
    }

    #[cfg(windows)]
    fn normal_bounds(handle: *mut std::ffi::c_void) -> Option<(Placement, bool)> {
        use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::*};
        let mut native = WINDOWPLACEMENT::default();
        native.length = std::mem::size_of_val(&native) as u32;
        unsafe { GetWindowPlacement(HWND(handle), &mut native) }.ok()?;
        let r = native.rcNormalPosition;
        Some((Placement { x: r.left, y: r.top, w: r.right.checked_sub(r.left)?.try_into().ok()?,
            h: r.bottom.checked_sub(r.top)?.try_into().ok()?,
            max: native.showCmd == SW_SHOWMAXIMIZED.0 as u32 || native.flags.0 & WPF_RESTORETOMAXIMIZED.0 != 0 },
            native.showCmd == SW_SHOWMINIMIZED.0 as u32))
    }

    fn path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
        use tauri::Manager;
        let root = if std::env::var_os("TENKI_TEST_INSTANCE").is_some() {
            std::path::PathBuf::from(std::env::var_os("WEBVIEW2_USER_DATA_FOLDER")?)
        } else {
            app.path().app_local_data_dir().ok()?
        };
        Some(root.join("tenki-window-v1.txt"))
    }

    /// The kept place couldn't be read when the window opened, so where it is now isn't where the person had it.
    static UNREAD: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

    /// What the file says, nothing without one. `None` if it is there and can't be read, also not a moment later.
    fn read(file: &std::path::Path) -> Option<String> {
        for wait in [0, 50, 100, 200] {
            std::thread::sleep(std::time::Duration::from_millis(wait));
            match std::fs::read(file) {
                Ok(bytes) => return Some(String::from_utf8_lossy(&bytes).into_owned()),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Some(String::new()),
                Err(_) => {}
            }
        }
        None
    }

    #[test]
    fn a_held_place_is_not_taken_for_none() {
        use std::os::windows::fs::OpenOptionsExt;
        let file = std::env::temp_dir().join(format!("tenki-place-{}.txt", std::process::id()));
        assert_eq!(read(&file).as_deref(), Some(""));
        std::fs::write(&file, "1 2 900 600 0").unwrap();
        let held = std::fs::File::options().read(true).share_mode(0).open(&file).unwrap();
        assert_eq!(read(&file), None);
        let wait = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(80));
            drop(held);
        });
        assert_eq!(read(&file).as_deref(), Some("1 2 900 600 0"));
        wait.join().unwrap();
        // Damaged is not held: the next place replaces it.
        std::fs::write(&file, [0xff, 0, 0xfe]).unwrap();
        assert!(read(&file).is_some_and(|t| Placement::parse(&t).is_none()));
        std::fs::remove_file(&file).unwrap();
    }

    pub(super) fn save(w: &tauri::WebviewWindow) -> Option<()> {
        use std::io::Write;
        use tauri::Manager;
        if UNREAD.load(std::sync::atomic::Ordering::Relaxed) || !w.is_visible().ok()? { return None; }
        let file = path(w.app_handle())?;
        let (p, minimized) = normal_bounds(w.hwnd().ok()?.0)?;
        if p.w == 0 || p.h == 0 { return None; }
        let screen = w.available_monitors().ok()?.into_iter()
            .find(|m| Desk::new(m).contains(p)).and_then(|m| m.name().cloned()).unwrap_or_default();
        std::fs::create_dir_all(file.parent()?).ok()?;
        let tmp = file.with_extension(format!("{}.new", std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos()));
        let mut out = std::fs::File::create_new(&tmp).ok()?;
        writeln!(out, "{}\n{}\n{}", p.text(), minimized, screen).ok()?;
        out.sync_all().ok()?;
        drop(out);
        std::fs::rename(tmp, file).ok()
    }

    /// Opens the window where it was, normal or maximized. Never minimized: a Tenki started by hand opens to be seen
    /// (the suite's rule), and a start with Windows stays in the tray without a window at all.
    pub(super) fn restore(w: &tauri::WebviewWindow) -> Option<()> {
        use tauri::Manager;
        use windows::Win32::{Foundation::{HWND, RECT}, UI::WindowsAndMessaging::*};
        let saved = read(&path(w.app_handle())?);
        UNREAD.store(saved.is_none(), std::sync::atomic::Ordering::Relaxed);
        let saved = saved.unwrap_or_default();
        let mut lines = saved.lines();
        let old = lines.next().and_then(Placement::parse);
        let _minimized = lines.next();
        let screen = lines.next().map(str::to_owned);
        let outer = w.outer_size().ok()?;
        let inner = w.inner_size().ok()?;
        let frame = (outer.width.saturating_sub(inner.width), outer.height.saturating_sub(inner.height));
        let p = old.unwrap_or(Placement { x: 0, y: 0, w: outer.width, h: outer.height, max: false });
        let here = w.available_monitors().ok()?.into_iter().find(|m| old.is_some() && Desk::new(m).contains(p)
            && screen.as_ref().is_none_or(|name| name.is_empty() || m.name() == Some(name)));
        let center = here.is_none();
        let area = Desk::new(&here.or_else(|| w.primary_monitor().ok().flatten())?);
        let (p, scale) = area.fit(p, frame, center);
        if scale <= 0. { return None; }
        let _ = w.set_min_size(Some(tauri::PhysicalSize::new((360. * scale) as u32, (560. * scale) as u32)));
        let _ = w.set_zoom(scale / area.scale);
        let mut native = WINDOWPLACEMENT::default();
        native.length = std::mem::size_of_val(&native) as u32;
        native.rcNormalPosition = RECT { left: p.x, top: p.y, right: p.x.checked_add(p.w as i32)?, bottom: p.y.checked_add(p.h as i32)? };
        native.showCmd = (if p.max { SW_SHOWMAXIMIZED } else { SW_SHOWNORMAL }).0 as u32;
        unsafe { SetWindowPlacement(HWND(w.hwnd().ok()?.0), &native) }.ok()?;
        // SetWindowPlacement shows the window behind the framework's back; say so to it too, or a later
        // show() may think there is nothing to do and the window stays hidden.
        let _ = w.show();
        let _ = w.set_focus();
        super::web_visible(w, true);
        Some(())
    }
}

#[cfg(desktop)]
mod tray {
    use tauri::{
        image::Image,
        menu::{Menu, MenuItem},
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
        AppHandle, Emitter, Manager, Wry,
    };
    use std::sync::{atomic::{AtomicBool, Ordering}, Mutex, MutexGuard};

    /// The tray menu's entries, kept so they can follow the app's language.
    pub struct Entries(MenuItem<Wry>, MenuItem<Wry>);

    /// Bring the main window back from the tray.
    pub fn show(app: &AppHandle) {
        if let Some(w) = app.get_webview_window("main") {
            #[cfg(windows)]
            if !w.is_visible().unwrap_or(true) && super::placement::restore(&w).is_some() {
                return;
            }
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
            super::web_visible(&w, true);
        }
    }

    /// Tenki was asked to quit. Closing for an update doesn't count: the setup opens Tenki again itself.
    static LEAVING: AtomicBool = AtomicBool::new(false);
    /// A start that reached this copy and hasn't been answered with a window yet. If this copy is
    /// quitting, it opens Tenki again for it once it has closed, or the start would be lost.
    static WAITING: Mutex<Option<Vec<String>>> = Mutex::new(None);

    fn waiting() -> MutexGuard<'static, Option<Vec<String>>> {
        WAITING.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn has(args: &[String], flag: &str) -> bool {
        args.iter().any(|a| a == flag)
    }

    /// Quit for good, as asked by the person or by Tenki Setup.
    pub fn leave(app: &AppHandle) {
        LEAVING.store(true, Ordering::SeqCst);
        app.exit(0);
    }

    /// Which start is kept: the newest, but one by hand isn't replaced by a quiet one, and `--quit` takes it back.
    pub(crate) fn keep(before: Option<Vec<String>>, args: &[String]) -> Option<Vec<String>> {
        if has(args, "--quit") {
            None
        } else if before.is_some() && has(args, "--tray") {
            before
        } else {
            Some(args.to_vec())
        }
    }

    /// What a second launch asks of the copy that is already running.
    pub fn second(app: &AppHandle, args: &[String]) {
        {
            let mut w = waiting();
            *w = keep(w.take(), args);
        }
        if has(args, "--quit") {
            return leave(app);
        }
        // Windows hands this over ahead of a click on X or Quit that came first but is still in line.
        // From another thread, the answer waits its turn behind them.
        let app = app.clone();
        std::thread::spawn(move || {
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || answer(&handle));
        });
    }

    fn answer(app: &AppHandle) {
        if LEAVING.load(Ordering::SeqCst) {
            return; // `closed` sees to it
        }
        let Some(args) = waiting().take() else { return };
        if !has(&args, "--tray") {
            show(app);
            if has(&args, "--settings") {
                let _ = app.emit("open-settings", ());
            }
        }
    }

    /// Tenki has closed, all but its process: takes in the starts already on their way, lets later ones
    /// open their own Tenki, and opens Tenki again if one is still waiting.
    pub fn closed(app: &AppHandle) {
        #[cfg(windows)]
        {
            use windows::Win32::UI::WindowsAndMessaging::{PeekMessageW, MSG, PM_NOREMOVE};
            let _ = unsafe { PeekMessageW(&mut MSG::default(), None, 0, 0, PM_NOREMOVE) };
        }
        tauri_plugin_single_instance::destroy(app);
        if !LEAVING.load(Ordering::SeqCst) {
            return;
        }
        let Some(args) = waiting().take() else { return };
        let Ok(exe) = std::env::current_exe() else { return };
        #[cfg(windows)]
        gone(&format!("{}-sim", app.config().identifier));
        let _child = std::process::Command::new(exe).args(args.iter().skip(1)).spawn();
        #[cfg(windows)]
        if let Ok(child) = _child {
            let _ = unsafe { windows::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow(child.id()) };
        }
    }

    /// The start that was just taken in holds on to "Tenki is running" until it has ended, and a new Tenki
    /// that still saw it would end too. Waits for that, two seconds at most.
    #[cfg(windows)]
    fn gone(name: &str) {
        use windows::Win32::{Foundation::CloseHandle, System::Threading::{OpenMutexW, SYNCHRONIZATION_SYNCHRONIZE}};
        let name = windows_core::HSTRING::from(name);
        for _ in 0..200 {
            let Ok(h) = (unsafe { OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, false, &name) }) else { return };
            let _ = unsafe { CloseHandle(h) };
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
    }

    /// Whether this copy was started with `--settings`. The page asks once it is ready.
    #[tauri::command]
    pub fn wants_settings() -> bool {
        std::env::args().any(|a| a == "--settings")
    }

    pub fn setup(app: &tauri::App) -> tauri::Result<()> {
        let open = MenuItem::with_id(app, "open", "Open Tenki", true, None::<&str>)?;
        let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&open, &quit])?;
        let mut tray = TrayIconBuilder::with_id("main")
            .tooltip("Tenki")
            .menu(&menu)
            .show_menu_on_left_click(false)
            .on_menu_event(|app, event| match event.id.as_ref() {
                "open" => show(app),
                "quit" => leave(app),
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                    show(tray.app_handle());
                }
            });
        if let Some(icon) = app.default_window_icon() {
            tray = tray.icon(icon.clone());
        }
        tray.build(app)?;
        app.manage(Entries(open, quit));

        // `--quit` asks a running copy to close (Tenki Setup uses it before replacing the exe).
        // If this is the only copy, there is nothing to close.
        if std::env::args().any(|a| a == "--quit") {
            leave(app.handle());
            return Ok(());
        }
        // Started by Windows at sign-in (`--tray`): stay in the tray. Started by hand: open the window.
        if !std::env::args().any(|a| a == "--tray") {
            #[cfg(windows)]
            if let Some(w) = app.get_webview_window("main") {
                if super::placement::restore(&w).is_some() {
                    return Ok(());
                }
            }
            show(app.handle());
        } else if let Some(w) = app.get_webview_window("main") {
            // A window that was never shown still draws unless its web view is told it is hidden.
            super::web_visible(&w, false);
        }
        Ok(())
    }

    /// The web view draws the temperature into a square RGBA image; this puts it in the tray.
    /// Without an image the plain app icon comes back. `open` and `quit` are the menu's words.
    #[tauri::command]
    pub fn set_tray(app: AppHandle, rgba: Vec<u8>, size: u32, tooltip: String, open: String, quit: String) -> Result<(), String> {
        let tray = app.tray_by_id("main").ok_or("no tray icon")?;
        let icon = if (1..=256).contains(&size) && rgba.len() == (size * size * 4) as usize {
            Some(Image::new_owned(rgba, size, size))
        } else {
            app.default_window_icon().cloned()
        };
        tray.set_icon(icon).map_err(|e| e.to_string())?;
        if let Some(entries) = app.try_state::<Entries>() {
            let _ = entries.0.set_text(open);
            let _ = entries.1.set_text(quit);
        }
        tray.set_tooltip(Some(tooltip)).map_err(|e| e.to_string())
    }

    /// The theme and language picked in Tenki Setup (`HKCU\Software\Tenki`), as `[theme, lang]`.
    /// Handed over once: reading them removes them. A test copy (`TENKI_TEST_INSTANCE`) leaves them for the real one.
    #[tauri::command]
    pub fn first_run() -> (Option<String>, Option<String>) {
        initial_choice(std::env::var_os("TENKI_TEST_INSTANCE").is_some(), r"Software\Tenki")
    }

    pub(crate) fn initial_choice(test_instance: bool, _subkey: &str) -> (Option<String>, Option<String>) {
        if test_instance {
            return (None, None);
        }
        #[cfg(windows)]
        {
            use winreg::{enums::*, RegKey};
            if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(_subkey, KEY_READ | KEY_SET_VALUE) {
                let take = |name: &str| {
                    let value: Option<String> = key.get_value(name).ok();
                    let _ = key.delete_value(name);
                    value
                };
                return (take("InitialTheme"), take("InitialLang"));
            }
        }
        (None, None)
    }
}

/// GET an Open-Meteo address from Tenki's own process, returning `(status, body)`. The web view uses this when its
/// own requests cannot connect at all, which can happen on Windows after the computer wakes from sleep.
/// Only Open-Meteo addresses are allowed. An error is only whether it took too long, and Windows' own number for it:
/// its text would hold the address, and that says where the place is.
#[cfg(desktop)]
#[tauri::command]
async fn fetch_text(url: String, timeout_ms: u64) -> Result<(u16, String), (bool, i32)> {
    if !(url.starts_with("https://api.open-meteo.com/") || url.starts_with("https://geocoding-api.open-meteo.com/")) {
        return Err((false, 0));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let tls = native_tls::TlsConnector::new().map_err(|e| failure(&e))?;
        let agent = ureq::AgentBuilder::new()
            .tls_connector(std::sync::Arc::new(tls))
            .redirects(0) // never follow an answer to another address
            .timeout(std::time::Duration::from_millis(timeout_ms.clamp(1000, 60_000)))
            .build();
        match agent.get(&url).call() {
            Ok(res) => {
                let status = res.status();
                res.into_string().map(|body| (status, body)).map_err(|e| failure(&e))
            }
            // Open-Meteo answers errors (a 429 for its limits, for example) with a JSON reason: pass it on.
            Err(ureq::Error::Status(status, res)) => Ok((status, res.into_string().unwrap_or_default())),
            Err(e) => Err(failure(&e)),
        }
    })
    .await
    .map_err(|_| (false, 0))?
}

/// Whether it took too long, and the first error number of Windows in there (0: none).
#[cfg(desktop)]
fn failure(e: &(dyn std::error::Error + 'static)) -> (bool, i32) {
    let (mut late, mut number, mut next) = (false, 0, Some(e));
    while let Some(e) = next {
        if let Some(io) = e.downcast_ref::<std::io::Error>() {
            late |= io.kind() == std::io::ErrorKind::TimedOut;
            number = if number == 0 { io.raw_os_error().unwrap_or(0) } else { number };
        }
        next = e.source();
    }
    (late, number)
}

/// Close the app. On Android this is the "Leave" button of the prompt shown when back is pressed on the main screen.
#[tauri::command]
fn quit(app: tauri::AppHandle) {
    #[cfg(desktop)]
    tray::leave(&app);
    #[cfg(mobile)]
    app.exit(0);
}

/// Tell the web view whether anyone can see it. Hidden, it stops drawing frames, CSS animations and
/// `requestAnimationFrame` loops (the page sees `document.hidden`), throttles its timers, and is asked to
/// give memory back. Hiding or minimising the window alone does not do this on Windows: a closed Tenki
/// kept drawing its sky and shoreline in the tray.
#[cfg(windows)]
fn web_visible(w: &tauri::WebviewWindow, visible: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;
    let _ = w.with_webview(move |wv| unsafe {
        let controller = wv.controller();
        let _ = controller.SetIsVisible(visible);
        if let Ok(core) = controller.CoreWebView2() {
            if let Ok(core19) = core.cast::<ICoreWebView2_19>() {
                let _ = core19.SetMemoryUsageTargetLevel(if visible {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                });
            }
        }
    });
}
#[cfg(all(desktop, not(windows)))]
fn web_visible(_w: &tauri::WebviewWindow, _visible: bool) {}

// Only the packaged page should be able to reach the phone's update bridge.
// External release pages are opened separately by the system browser.
#[cfg(any(target_os = "android", test))]
fn local_page(url: &tauri::Url) -> bool {
    url.username().is_empty() && url.password().is_none() && url.port().is_none()
        && matches!(url.path(), "/" | "/index.html")
        && matches!((url.scheme(), url.host_str()),
            ("http" | "https", Some("tauri.localhost")) | ("tauri", Some("localhost")))
}

#[test]
fn the_phone_bridge_stays_on_the_bundled_page() {
    let allowed = |s: &str| local_page(&tauri::Url::parse(s).unwrap());
    assert!(allowed("http://tauri.localhost/"));
    assert!(allowed("https://tauri.localhost/index.html"));
    assert!(allowed("tauri://localhost/"));
    for wrong in ["https://example.org/", "https://tauri.localhost.example.org/", "http://tauri.localhost:1234/", "https://tauri.localhost/else", "data:text/html,Hi"] {
        assert!(!allowed(wrong));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(windows)]
    if trouble::windows::refuses(std::env::args().any(|a| a == "--tray" || a == "--quit")) {
        std::process::exit(1);
    }
    let builder = tauri::Builder::default().plugin(tauri_plugin_geolocation::init());
    #[cfg(all(target_os = "android", not(debug_assertions)))]
    let builder = builder.plugin(tauri::plugin::Builder::<tauri::Wry>::new("tenki-navigation")
        .on_navigation(|_, url| local_page(url))
        .build());
    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        quit,
        trouble::problem_log,
        trouble::clear_problems,
        trouble::record_problems,
        trouble::ended_badly,
        trouble::page_problem,
        trouble::app_problem
    ]);
    #[cfg(mobile)]
    let builder = builder.setup(|app| {
        trouble::start(app);
        Ok(())
    });

    // TENKI_TEST_INSTANCE=1 lets a test copy run beside the installed one (used to measure CPU and GPU);
    // give it its own WEBVIEW2_USER_DATA_FOLDER too.
    #[cfg(desktop)]
    let builder = if std::env::var_os("TENKI_TEST_INSTANCE").is_some() {
        builder
    } else {
        // A second launch shows the copy that is already running; `--quit` closes it instead.
        builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            tray::second(app, &args);
        }))
    };

    #[cfg(desktop)]
    let builder = builder
        // The sign-in entry is the "Tenki" value under HKCU\...\Run; Tenki Setup writes the same one.
        .plugin(tauri_plugin_autostart::Builder::new().args(["--tray"]).app_name("Tenki").build())
        .invoke_handler(tauri::generate_handler![
            tray::set_tray,
            tray::first_run,
            tray::wants_settings,
            quit,
            fetch_text,
            trouble::problem_log,
            trouble::clear_problems,
            trouble::record_problems,
            trouble::ended_badly,
            trouble::page_problem,
            trouble::app_problem,
            #[cfg(windows)]
            update::check_update,
            #[cfg(windows)]
            update::install_update,
            #[cfg(windows)]
            update::open_release_page
        ])
        .setup(|app| {
            // First, so whatever fails from here on is noted.
            trouble::start(app);
            #[cfg(windows)]
            std::thread::spawn(|| update::sweep(&std::env::temp_dir()));
            Ok(tray::setup(app)?)
        })
        // Closing the window hides it; Tenki keeps running as the tray widget. Quit is in the tray menu.
        .on_window_event(|window, event| {
            use tauri::Manager;
            let Some(w) = window.app_handle().get_webview_window(window.label()) else { return };
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    #[cfg(windows)]
                    let _ = placement::save(&w);
                    let _ = window.hide();
                    web_visible(&w, false);
                }
                // Windows ends an open Tenki at a shutdown without asking, so its place is kept each time it's left.
                #[cfg(windows)]
                tauri::WindowEvent::Focused(false) => { let _ = placement::save(&w); }
                // Minimised counts as hidden; coming back from the taskbar shows it again.
                tauri::WindowEvent::Resized(_) => {
                    if let (Ok(min), Ok(shown)) = (window.is_minimized(), window.is_visible()) {
                        web_visible(&w, shown && !min);
                    }
                }
                _ => {}
            }
        });

    builder.build(tauri::generate_context!()).expect("error while running Tenki").run(|_app, event| {
        // At a shutdown Windows tells the window library, which ends the process right after `Exit`, without `ExitRequested`.
        #[cfg(windows)]
        if let tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit = &event {
            use tauri::Manager;
            if let Some(w) = _app.get_webview_window("main") {
                let _ = placement::save(&w);
            }
        }
        if let tauri::RunEvent::Exit = event {
            problems::finish();
            // After that, so a Tenki that opens now doesn't think this one crashed.
            #[cfg(desktop)]
            tray::closed(_app);
        }
    });
}

#[cfg(all(test, desktop))]
mod tests {
    use super::failure;
    use std::io::{Error, ErrorKind};

    #[test]
    fn a_start_is_kept_until_it_is_answered() {
        let args = |flag: &str| ["tenki.exe", flag].iter().filter(|a| !a.is_empty()).map(|a| a.to_string()).collect::<Vec<_>>();
        let keep = super::tray::keep;
        assert_eq!(keep(None, &args("")), Some(args("")));
        assert_eq!(keep(None, &args("--tray")), Some(args("--tray")));
        assert_eq!(keep(Some(args("--tray")), &args("")), Some(args("")));
        // Not swapped for a quiet start, and gone once someone asks to quit after it.
        assert_eq!(keep(Some(args("")), &args("--tray")), Some(args("")));
        assert_eq!(keep(Some(args("")), &args("--quit")), None);
        assert_eq!(keep(None, &args("--quit")), None);
    }

    /// An address that fails says where a place is, so only numbers come back.
    #[test]
    fn a_failed_request_gives_no_text() {
        assert_eq!(failure(&Error::from_raw_os_error(11001)), (false, 11001));
        assert_eq!(failure(&Error::new(ErrorKind::TimedOut, "https://api.open-meteo.com/v1/forecast?latitude=35.01")), (true, 0));
        // Nobody listens there, so nothing leaves this PC.
        let e = ureq::get("http://127.0.0.1:9/?latitude=35.01").timeout(std::time::Duration::from_secs(5)).call().unwrap_err();
        let (late, number) = failure(&e);
        assert!(late || number != 0, "{e:?}");
    }

    /// A test copy leaves the theme and language from Tenki Setup for the real Tenki. Uses a key of its own,
    /// never Tenki's, and removes it after.
    #[cfg(windows)]
    #[test]
    fn a_test_copy_leaves_the_setup_choice() {
        use super::tray::initial_choice;
        use winreg::{enums::*, RegKey};
        let subkey = format!(r"Software\TenkiFirstRunTest-{}", std::process::id());
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu.create_subkey(&subkey).unwrap();
        key.set_value("InitialTheme", &"sakura").unwrap();
        key.set_value("InitialLang", &"ja").unwrap();
        let test_copy = initial_choice(true, &subkey);
        let left: (Option<String>, Option<String>) = (key.get_value("InitialTheme").ok(), key.get_value("InitialLang").ok());
        let real = initial_choice(false, &subkey);
        let after: Option<String> = key.get_value("InitialTheme").ok();
        drop(key);
        hkcu.delete_subkey_all(&subkey).unwrap();
        assert_eq!(test_copy, (None, None));
        assert_eq!(left, (Some("sakura".into()), Some("ja".into())));
        assert_eq!(real, (Some("sakura".into()), Some("ja".into())));
        assert_eq!(after, None);
    }
}
