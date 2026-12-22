// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

//! The problem log's place in Tenki: where it is, what the page may note, and what its Problems page shows.

use crate::problem_list::Problem;
use crate::problems::{self, note, Detail};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use tauri::Manager;

/// The last run ended without closing, and nobody was told yet.
static CRASHED: AtomicBool = AtomicBool::new(false);
static KEPT: AtomicBool = AtomicBool::new(false);

/// For how many days the same problem isn't noted again. Tenki can start with Windows and asks for the
/// forecast all day: a count or a line for every time that fails would tell when this PC was on.
const QUIET_DAYS: i64 = 7;

/// Whether the list has this problem from the last days. The list itself remembers, also after a restart,
/// and an emptied one notes it again.
fn known(problem: Problem, detail: &Detail) -> bool {
    let number = match detail {
        Detail::System(n) => format!("{} error {n}", if cfg!(windows) { "Windows" } else { "system" }),
        Detail::Http(n) => format!("web answer {n}"),
        _ => String::new(),
    };
    let today = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| (d.as_secs() / 86400) as i64);
    problems::list().iter().any(|p| {
        p.code == problem as u16 && p.detail == number && p.version == env!("CARGO_PKG_VERSION") && day(&p.when).is_some_and(|d| (today - d).abs() < QUIET_DAYS)
    })
}

/// "2026-12-13 …" as days since 1970. The time zone can put it one day off, which doesn't matter here.
fn day(when: &str) -> Option<i64> {
    let mut parts = when.get(..10)?.split('-').map(|n| n.parse::<i64>().ok());
    let (y, m, d) = (parts.next()??, parts.next()??, parts.next()??);
    // Years that start in March, so that the leap day comes last.
    let (y, m) = if m > 2 { (y, m - 3) } else { (y - 1, m + 9) };
    Some(365 * y + y / 4 - y / 100 + y / 400 + (153 * m + 2) / 5 + d - 1 - 719468)
}

#[cfg(test)]
#[test]
fn days_are_counted_right() {
    assert_eq!(day("1970-01-01 00:00"), Some(0));
    assert_eq!(day("2024-02-29 12:00"), Some(19782));
    assert_eq!(day("2026-12-13 06:14"), Some(20800));
    assert_eq!(day("nothing"), None);
}

/// Call first in the app's setup, in the one copy that keeps running.
pub fn start(app: &tauri::App) {
    let Some(dir) = folder(app) else { return };
    CRASHED.store(problems::start(&dir), SeqCst);
    KEPT.store(true, SeqCst);
    #[cfg(windows)]
    if let Some(w) = app.get_webview_window("main").and_then(|w| w.hwnd().ok()) {
        windows::at_sign_out(w.0);
    }
}

/// Where the list is. Nowhere if Tenki runs as administrator: someone else could lead it to a folder
/// only administrators may write to.
fn folder(app: &tauri::App) -> Option<PathBuf> {
    #[cfg(windows)]
    if windows::raised() {
        return None;
    }
    // A test copy runs beside the installed one, and never touches its list.
    #[cfg(desktop)]
    if std::env::var_os("TENKI_TEST_INSTANCE").is_some() {
        return std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").map(|d| PathBuf::from(d).join("Problems"));
    }
    app.path().app_local_data_dir().ok().map(|d| d.join("Problems"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProblemDto {
    when: String,
    version: String,
    place: &'static str,
    what: &'static str,
    fix: &'static str,
    code: u16,
    detail: String,
    spot: String,
    times: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProblemsDto {
    on: bool,
    /// False: Tenki runs as administrator and keeps no list.
    kept: bool,
    list: Vec<ProblemDto>,
    /// Exactly what "Copy report" copies.
    report: String,
}

#[tauri::command]
pub fn problem_log() -> ProblemsDto {
    // The list first: it reads the file again if that failed before, and so decides what is on.
    let list = problems::list()
        .into_iter()
        .map(|p| ProblemDto { when: p.when, version: p.version, place: p.place, what: p.what, fix: p.fix, code: p.code, detail: p.detail, spot: p.spot, times: p.times })
        .collect();
    ProblemsDto { on: problems::is_on(), kept: KEPT.load(SeqCst), list, report: problems::report() }
}

#[tauri::command]
pub fn clear_problems() -> bool {
    problems::clear()
}

#[tauri::command]
pub fn record_problems(on: bool) -> bool {
    problems::set_on(on)
}

/// Whether the last run ended without closing. Says yes once.
#[tauri::command]
pub fn ended_badly() -> bool {
    CRASHED.swap(false, SeqCst)
}

/// Something failed in the page itself. It can only say where: a line and a column.
#[tauri::command]
pub fn page_problem(line: u32, column: u32) {
    note(Problem::Page, Detail::Page(line, column));
}

/// What the page noticed, as one of these words, and at most a number: the web's answer, or Windows' own
/// for a connection that failed.
#[tauri::command]
pub fn app_problem(what: &str, number: i32) {
    let system = if number == 0 { Detail::None } else { Detail::System(number) };
    let (problem, detail) = match what {
        "network" => (Problem::Network, system),
        "timeout" => (Problem::Timeout, system),
        "limit" => (Problem::Limit, Detail::None),
        "http" => (Problem::Refused, u16::try_from(number).map_or(Detail::None, Detail::Http)),
        "data" => (Problem::Unreadable, Detail::None),
        "windows" => (Problem::ViaWindows, Detail::None),
        "model" => (Problem::ModelGone, Detail::None),
        "tray" => (Problem::Tray, Detail::None),
        "autostart" => (Problem::Autostart, Detail::None),
        "save" => (Problem::Save, Detail::None),
        "scene" => (Problem::Scene, Detail::None),
        // The phone's update (Updater.kt); on Windows update.rs notes its own.
        "update-check" => (Problem::UpdateCheck, Detail::None),
        "update-download" => (Problem::UpdateDownload, Detail::None),
        "update-unsafe" => (Problem::UpdateUnsafe, Detail::None),
        "update-start" => (Problem::UpdateStart, Detail::None),
        _ => return,
    };
    if !known(problem, &detail) {
        note(problem, detail);
    }
}

#[cfg(windows)]
pub(crate) mod windows {
    use std::ffi::c_void;

    type SubclassProc = unsafe extern "system" fn(*mut c_void, u32, usize, isize, usize, usize) -> isize;
    #[link(name = "comctl32")]
    extern "system" {
        fn SetWindowSubclass(hwnd: *mut c_void, proc: SubclassProc, id: usize, data: usize) -> i32;
        fn DefSubclassProc(hwnd: *mut c_void, msg: u32, w: usize, l: isize) -> isize;
    }
    #[link(name = "advapi32")]
    extern "system" {
        fn OpenProcessToken(process: *mut c_void, access: u32, token: *mut *mut c_void) -> i32;
        fn GetTokenInformation(token: *mut c_void, what: i32, into: *mut c_void, room: u32, size: *mut u32) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn CloseHandle(h: *mut c_void) -> i32;
    }

    /// Windows signs out or shuts down, and ends Tenki without its usual way out. Also keeps Alt from opening the window's hidden menu. Call on the main thread.
    pub fn at_sign_out(hwnd: *mut c_void) {
        unsafe extern "system" fn heard(hwnd: *mut c_void, msg: u32, w: usize, l: isize, _: usize, _: usize) -> isize {
            const WM_ENDSESSION: u32 = 0x16;
            const WM_SYSCOMMAND: u32 = 0x112;
            const SC_KEYMENU: usize = 0xF100;
            if msg == WM_ENDSESSION && w != 0 {
                crate::problems::finish();
            }
            // Alt or F10 alone would open a menu nobody sees: the page then waits for it, and the next key is lost.
            // Alt+Space, which has the space with it, still opens the one to move the window with.
            if msg == WM_SYSCOMMAND && w & 0xFFF0 == SC_KEYMENU && l == 0 {
                return 0;
            }
            DefSubclassProc(hwnd, msg, w, l)
        }
        unsafe { SetWindowSubclass(hwnd, heard, 1, 0) };
    }

    /// Whether someone chose "Run as administrator". Not where Windows gives every program those rights.
    pub fn raised() -> bool {
        const TOKEN_QUERY: u32 = 8;
        const TOKEN_ELEVATION_TYPE: i32 = 18;
        const FULL: i32 = 2;
        let (mut token, mut kind, mut size) = (std::ptr::null_mut(), 0i32, 0);
        unsafe {
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
                return true;
            }
            let asked = GetTokenInformation(token, TOKEN_ELEVATION_TYPE, (&raw mut kind).cast(), 4, &mut size);
            CloseHandle(token);
            asked == 0 || kind == FULL
        }
    }

    /// Tenki's files belong to this user, and any program of theirs can change them: nothing here may run with an
    /// administrator's rights. Says so, unless it was started without a window, and gives back whether to stop.
    pub fn refuses(quiet: bool) -> bool {
        #[link(name = "user32")]
        extern "system" {
            fn MessageBoxW(owner: *mut c_void, text: *const u16, title: *const u16, kind: u32) -> i32;
        }
        if !raised() {
            return false;
        }
        if !quiet {
            let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
            let text = wide("Close this window and open Tenki normally, without Run as administrator. This also applies to setup and removal.");
            unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), wide("Tenki").as_ptr(), 0x40) };
        }
        true
    }
}
