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

#[cfg(desktop)]
mod tray {
    use tauri::{
        image::Image,
        menu::{Menu, MenuItem},
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
        AppHandle, Emitter, Manager, Wry,
    };

    /// The tray menu's entries, kept so they can follow the app's language.
    pub struct Entries(MenuItem<Wry>, MenuItem<Wry>);

    /// Bring the main window back from the tray.
    pub fn show(app: &AppHandle) {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
            super::web_visible(&w, true);
        }
    }

    /// What a second launch asks of the copy that is already running.
    pub fn second(app: &AppHandle, args: &[String]) {
        let has = |flag: &str| args.iter().any(|a| a == flag);
        if has("--quit") {
            app.exit(0);
        } else if !has("--tray") {
            show(app);
            if has("--settings") {
                let _ = app.emit("open-settings", ());
            }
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
                "quit" => app.exit(0),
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
            app.handle().exit(0);
            return Ok(());
        }
        // Started by Windows at sign-in (`--tray`): stay in the tray. Started by hand: open the window.
        if !std::env::args().any(|a| a == "--tray") {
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
            Ok(tray::setup(app)?)
        })
        // Closing the window hides it; Tenki keeps running as the tray widget. Quit is in the tray menu.
        .on_window_event(|window, event| {
            use tauri::Manager;
            let Some(w) = window.app_handle().get_webview_window(window.label()) else { return };
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = window.hide();
                    web_visible(&w, false);
                }
                // Minimised counts as hidden; coming back from the taskbar shows it again.
                tauri::WindowEvent::Resized(_) => {
                    if let (Ok(min), Ok(shown)) = (window.is_minimized(), window.is_visible()) {
                        web_visible(&w, shown && !min);
                    }
                }
                _ => {}
            }
        });

    builder.build(tauri::generate_context!()).expect("error while running Tenki").run(|_, event| {
        if let tauri::RunEvent::Exit = event {
            problems::finish();
        }
    });
}

#[cfg(all(test, desktop))]
mod tests {
    use super::failure;
    use std::io::{Error, ErrorKind};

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
