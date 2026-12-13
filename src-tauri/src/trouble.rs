// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

//! The problem log's place in Tenki: where it is, what the page may note, and what its Problems page shows.

use crate::problem_list::Problem;
use crate::problems::{self, note, Detail};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};
use tauri::Manager;

/// The last run ended without closing, and nobody was told yet.
static CRASHED: AtomicBool = AtomicBool::new(false);
static KEPT: AtomicBool = AtomicBool::new(false);

/// How long the same problem isn't noted again. A forecast that fails is asked for again every few
/// minutes, and a count of those would tell how long this PC was on.
const QUIET: Duration = Duration::from_secs(24 * 60 * 60);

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
        _ => return,
    };
    static LAST: Mutex<Vec<(Problem, i32, Instant)>> = Mutex::new(Vec::new());
    let mut last = LAST.lock().unwrap_or_else(PoisonError::into_inner);
    last.retain(|l| l.2.elapsed() < QUIET);
    if !last.iter().any(|l| l.0 == problem && l.1 == number) {
        last.push((problem, number, Instant::now()));
        note(problem, detail);
    }
}

#[cfg(windows)]
mod windows {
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

    /// Windows signs out or shuts down, and ends Tenki without its usual way out. Call on the main thread.
    pub fn at_sign_out(hwnd: *mut c_void) {
        unsafe extern "system" fn heard(hwnd: *mut c_void, msg: u32, w: usize, l: isize, _: usize, _: usize) -> isize {
            const WM_ENDSESSION: u32 = 0x16;
            if msg == WM_ENDSESSION && w != 0 {
                crate::problems::finish();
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
}
