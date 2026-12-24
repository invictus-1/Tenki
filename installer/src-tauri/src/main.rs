// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Tenki Setup: a per-user installer and uninstaller with an animated weather interface.
//!
//! Install: unpack the embedded app into `%LOCALAPPDATA%\Tenki`, copy this program beside it as
//! `uninstall.exe`, add shortcuts, register in Apps & Features, and record what was picked
//! (theme, language) in `HKCU\Software\Tenki` for the app.
//! Uninstall: the same program with `--uninstall`, run from a temporary copy so it can remove its own folder.
//! `--silent` installs or updates without a window (Seikatsu updates Tenki that way): an update keeps the folder,
//! the desktop shortcut and the start with Windows as they are, and brings a running Tenki back.
//! `--update` is the same, started by Tenki's own "Update now": afterwards it opens Tenki's window. If it fails,
//! the setup's window opens instead, so the person sees what happened.

mod alt;
mod webview2;
#[path = "../../../src-tauri/src/words.rs"]
mod words;

use anyhow::Context;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

static PAYLOAD: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/tenki.exe.deflate"));
const VERSION: &str = env!("TENKI_VERSION");
const APP_SIZE: &str = env!("TENKI_SIZE");
const APP_EXE: &str = "tenki.exe";

/// Whether this setup gave its own window a browser folder in `%TEMP%` (see `main`). Tenki started from here must not
/// inherit it: it would keep that session's settings and places there, and lose them at its next start.
static OWN_WEBVIEW_FOLDER: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Tenki was opened by hand while an update without a window swapped its file, and had to close again.
static OPENED_MEANWHILE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Tenki itself, to start from the setup, with Tenki's own browser folder.
fn app_command(exe: &Path) -> std::process::Command {
    let mut cmd = std::process::Command::new(exe);
    if OWN_WEBVIEW_FOLDER.load(std::sync::atomic::Ordering::Relaxed) {
        cmd.env_remove("WEBVIEW2_USER_DATA_FOLDER");
    }
    cmd
}
const UNINSTALL_EXE: &str = "uninstall.exe";
const RUN_VALUE: &str = "Tenki"; // the same value the app's "Start with Windows" switch writes
const DATA_DIR: &str = "app.tenki.weather"; // the app's WebView data: settings, places, cached forecasts
const THEMES: [&str; 14] = [
    "abyss", "torii", "fuji", "cyberpunk", "synthwave", "aurora", "yukiguni", "ember", "pixel", "phosphor", "daybreak", "sakura", "momiji", "sumi",
];
const LANGS: [&str; 7] = ["en", "de", "es", "ru", "zh", "ja", "ko"];

/// TENKI_SETUP_TEST=1 sends every registry write under HKCU\Software\TenkiSetupTest, and every shortcut,
/// the default install folder and the app-data folder into TENKI_SETUP_TEST_DIR, so the full flow can be
/// exercised without touching a real installation.
fn test_mode() -> bool {
    std::env::var("TENKI_SETUP_TEST").is_ok_and(|v| v == "1")
}
fn test_dir(sub: &str) -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var("TENKI_SETUP_TEST_DIR").ok()?).join(sub))
}
fn uninstall_key() -> &'static str {
    if test_mode() { r"Software\TenkiSetupTest\Uninstall" } else { r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Tenki" }
}
fn app_key() -> &'static str {
    if test_mode() { r"Software\TenkiSetupTest\App" } else { r"Software\Tenki" }
}
fn run_key() -> &'static str {
    if test_mode() { r"Software\TenkiSetupTest\Run" } else { r"Software\Microsoft\Windows\CurrentVersion\Run" }
}

#[derive(Serialize)]
struct Info {
    mode: &'static str,
    version: &'static str,
    theme: String,
    dir: String,
    existing_version: Option<String>,
    running: bool,
    autostart: bool,
    desktop: bool,
    size_mb: f64,
    has_data: bool,
    /// Tenki's own "Update now" just failed; nothing changed.
    failed: bool,
}

#[derive(Deserialize)]
struct Options {
    dir: String,
    autostart: bool,
    desktop: bool,
    theme: String,
    lang: String,
}

#[derive(Clone, Serialize)]
struct Step {
    pct: f64,
    key: &'static str,
    detail: String,
}

struct Launch {
    mode: &'static str,
    theme: String,
    dir: PathBuf,
    failed: bool,
}

/// Progress for the interface: `key` names the step (the interface translates it), `detail` is a path or size.
fn emit(app: Option<&AppHandle>, pct: f64, key: &'static str, detail: impl Into<String>) {
    let detail = detail.into();
    write_log(key, None);
    if let Some(app) = app {
        let _ = app.emit("setup-step", Step { pct, key, detail });
    }
}

/// The steps of this run, and Windows' number for what failed, go to %TEMP%\tenki-setup.log. Only words from this
/// source: a folder's name can hold the person's. Each run begins a new file, which also takes away what 0.5.0 and
/// older wrote. A file or link someone else put there is replaced, never written to.
fn write_log(step: &'static str, number: Option<i32>) {
    use std::{fs::{self, File}, io::Write, sync::{Mutex, PoisonError}};
    static LOG: Mutex<Option<File>> = Mutex::new(None);
    let mut log = LOG.lock().unwrap_or_else(PoisonError::into_inner);
    if log.is_none() {
        let path = std::env::temp_dir().join("tenki-setup.log");
        let _ = fs::remove_file(&path);
        *log = fs::OpenOptions::new().write(true).create_new(true).open(&path).ok();
        if let Some(f) = log.as_mut() {
            let _ = writeln!(f, "Tenki Setup {VERSION}");
        }
    }
    if let Some(f) = log.as_mut() {
        let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let _ = match number {
            Some(n) => writeln!(f, "[{at}] {step}, Windows error {n}"),
            None => writeln!(f, "[{at}] {step}"),
        };
    }
}

/// Windows' own number for what went wrong, without its text.
fn error_number(e: &anyhow::Error) -> Option<i32> {
    e.chain().find_map(|c| c.downcast_ref::<std::io::Error>().and_then(|e| e.raw_os_error()).or_else(|| c.downcast_ref::<windows::core::Error>().map(|e| e.code().0)))
}

/// Why it stopped, as a word the window has a sentence for in every language (`e.` in src/setup-words.ts), with the
/// folder or file it is about.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct Said {
    key: &'static str,
    detail: String,
    example: String,
}
impl std::fmt::Display for Said {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} {}", self.key, self.detail)
    }
}
impl std::error::Error for Said {}
fn said(key: &'static str, detail: impl std::fmt::Display) -> Said {
    Said { key, detail: detail.to_string(), example: String::new() }
}

/// What the window gets when it stopped: `why` is what Windows itself says, in its own language.
#[derive(Debug, Serialize)]
struct Trouble {
    said: Vec<Said>,
    why: String,
}
impl From<anyhow::Error> for Trouble {
    fn from(e: anyhow::Error) -> Self {
        let mut words: Vec<Said> = e.downcast_ref::<Said>().cloned().into_iter().collect();
        let root = e.root_cause();
        match root.downcast_ref::<Said>() {
            Some(last) if words.contains(last) => {}
            Some(last) => words.push(last.clone()),
            None => return Self { said: words, why: root.to_string() },
        }
        Self { said: words, why: String::new() }
    }
}

// ---- careful with links and damaged programs ------------------------------------------

/// Whether someone chose "Run as administrator". Not where Windows gives every program those rights.
fn raised() -> bool {
    use std::ffi::c_void;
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

/// Whether this has an administrator's rights, also where Windows gives them to every program.
fn admin() -> bool {
    unsafe { windows::Win32::UI::Shell::IsUserAnAdmin().as_bool() }
}

/// Require ordinary local paths and check the whole chain for redirection.
fn direct(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    use std::path::{Component, Prefix};
    if !path.is_absolute() || !matches!(path.components().next(),
        Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_))) {
        return false;
    }
    if path.to_string_lossy().split(['/', '\\']).skip(1)
        .any(|s| s.ends_with([' ', '.']) || s.contains(':')) {
        return false;
    }
    path.ancestors().all(|p| match std::fs::symlink_metadata(p) {
        Ok(m) => m.file_attributes() & 0x400 == 0 && (p == path || m.is_dir()),
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    })
}

fn no_links(dir: &Path, file: &Path) -> bool {
    file.starts_with(dir) && file.parent().is_some_and(direct)
}

#[test]
fn reject_ambiguous_installation_paths() {
    for p in [r"X:\Sample\..\Folder", r"X:\Path.\file", r"X:\One:stream", r"folder\file", r"\\example\share\file"] {
        assert!(!direct(Path::new(p)));
    }
}

/// A redirected parent stays untouched. For a Problems junction only
/// remove the junction itself, under the same rules for both tokens.
fn forget_problems(data: &Path, _admin: bool) -> bool {
    const FILES: [&str; 3] = ["problems.txt", "problems.tmp", "open.txt"];
    let dir = data.join("Problems");
    let gone = || FILES.iter().all(|f| std::fs::symlink_metadata(dir.join(f))
        .is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound));
    if !no_links(data, &dir) { return false; }
    // Another program may be reading one of them, so this is tried for a moment.
    for wait in [0, 250, 250, 500] {
        std::thread::sleep(Duration::from_millis(wait));
        if !no_links(data, &dir) { return false; }
        match std::fs::symlink_metadata(&dir) {
            Err(e) => return e.kind() == std::io::ErrorKind::NotFound,
            Ok(m) if m.is_symlink() => {}
            Ok(m) if m.is_dir() && direct(&dir) => {
                for f in FILES {
                    let p = dir.join(f);
                    if direct(&p) { let _ = std::fs::remove_file(p); }
                }
            }
            _ => return false,
        }
        if std::fs::remove_dir(&dir).is_ok() {
            return true;
        }
    }
    direct(&dir) && gone()
}

/// Runs `start`, which starts a program. If that program's file is damaged, Windows would show a box of its own and
/// hold Setup up until someone closes it. This way the start just fails.
fn quietly<T>(start: impl FnOnce() -> T) -> T {
    #[link(name = "kernel32")]
    extern "system" {
        fn SetThreadErrorMode(mode: u32, before: *mut u32) -> i32;
    }
    const FAIL_CRITICAL_ERRORS: u32 = 0x0001;
    const NO_OPEN_FILE_ERROR_BOX: u32 = 0x8000;
    let mut before = 0;
    let set = unsafe { SetThreadErrorMode(FAIL_CRITICAL_ERRORS | NO_OPEN_FILE_ERROR_BOX, &mut before) } != 0;
    let result = start();
    if set {
        unsafe { SetThreadErrorMode(before, std::ptr::null_mut()) };
    }
    result
}

/// An install folder must be a plain absolute path on a drive (the folder picker can hand back virtual
/// locations like "This PC" or a library, which Windows can't create files in).
fn check_dir(dir: &str) -> anyhow::Result<PathBuf> {
    let d = dir.trim().trim_matches('"');
    let p = PathBuf::from(d);
    let bad = d.chars().skip(2).any(|c| matches!(c, '<' | '>' | '"' | '|' | '?' | '*' | ':')) || d.starts_with("::");
    if d.is_empty() || p.file_name().is_none() || !direct(&p) || bad {
        return Err(Said { example: default_dir().display().to_string(), ..said("folder", d) }.into());
    }
    Ok(p)
}

fn registered(dir: &Path) -> bool {
    dir.file_name().is_some() && direct(dir) &&
        reg::get(uninstall_key(), "InstallLocation").is_some_and(|s| same_dir(Path::new(s.trim_matches('"')), dir))
}

/// Windows doesn't care about upper and lower case in folder names, so neither does this.
fn same_dir(a: &Path, b: &Path) -> bool {
    let low = |p: &Path| PathBuf::from(p.to_string_lossy().to_lowercase());
    low(a) == low(b)
}

#[test]
fn folders_differing_only_in_case_are_the_same() {
    assert!(same_dir(Path::new(r"C:\Users\Sample\AppData\Local\Tenki"), Path::new(r"c:\users\sample\appdata\local\TENKI\")));
    assert!(!same_dir(Path::new(r"C:\Users\Sample\Tenki"), Path::new(r"C:\Users\Sample\Tenki2")));
}

fn put_file(path: &Path, mut input: impl std::io::Read) -> anyhow::Result<()> {
    if !direct(path) { return Err(said("links", "").into()); }
    let parent = path.parent().context(said("links", ""))?;
    let tick = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos();
    let tmp = parent.join(format!("tenki-{}-{tick}.new", std::process::id()));
    let mut out = std::fs::File::create_new(&tmp)?;
    let done = (|| -> anyhow::Result<()> {
        std::io::copy(&mut input, &mut out)?;
        out.sync_all()?;
        Ok(())
    })();
    drop(out);
    // A failed copy or swap would otherwise leave the half-written file in the install folder for good.
    let done = done.and_then(|()| Ok(patiently(|| std::fs::rename(&tmp, path))?));
    if done.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    done
}

#[test]
fn a_failed_swap_leaves_no_staged_file() -> anyhow::Result<()> {
    let tick = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos();
    let dir = std::env::temp_dir().join(format!("tenki-stage-fail-{tick}"));
    std::fs::create_dir(&dir)?;
    // A folder where the file should go: the swap fails.
    std::fs::create_dir(dir.join("sample.bin"))?;
    std::fs::write(dir.join("sample.bin").join("inside"), b"x")?;
    assert!(put_file(&dir.join("sample.bin"), &b"complete"[..]).is_err());
    let left: Vec<_> = std::fs::read_dir(&dir)?.filter_map(|e| e.ok()).map(|e| e.file_name()).collect();
    assert_eq!(left, vec![std::ffi::OsString::from("sample.bin")]);
    Ok(())
}

#[test]
fn staging_preserves_a_preexisting_neighbor() -> anyhow::Result<()> {
    use std::io::Write;
    let tick = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_nanos();
    let dir = std::env::temp_dir().join(format!("tenki-stage-{tick}"));
    std::fs::create_dir(&dir)?;
    let old = dir.join("tenki.exe.new");
    std::fs::File::create_new(&old)?.write_all(b"unrelated")?;
    put_file(&dir.join("sample.bin"), &b"complete"[..])?;
    assert_eq!(std::fs::read(old)?, b"unrelated");
    assert_eq!(std::fs::read(dir.join("sample.bin"))?, b"complete");
    Ok(())
}

fn default_dir() -> PathBuf {
    if test_mode() {
        if let Some(dir) = test_dir("Tenki") {
            return dir;
        }
    }
    PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default()).join("Tenki")
}

fn data_dir() -> Option<PathBuf> {
    if test_mode() {
        return test_dir(DATA_DIR);
    }
    Some(PathBuf::from(std::env::var("LOCALAPPDATA").ok()?).join(DATA_DIR))
}

// ---- registry ---------------------------------------------------------------------

mod reg {
    use winreg::{enums::*, RegKey};
    fn hkcu() -> RegKey {
        RegKey::predef(HKEY_CURRENT_USER)
    }
    pub fn get(path: &str, name: &str) -> Option<String> {
        hkcu().open_subkey(path).ok()?.get_value::<String, _>(name).ok()
    }
    pub fn set_str(path: &str, name: &str, value: &str) -> std::io::Result<()> {
        hkcu().create_subkey(path)?.0.set_value(name, &value)
    }
    pub fn set_u32(path: &str, name: &str, value: u32) -> std::io::Result<()> {
        hkcu().create_subkey(path)?.0.set_value(name, &value)
    }
    pub fn delete_value(path: &str, name: &str) {
        if let Ok(k) = hkcu().open_subkey_with_flags(path, KEY_SET_VALUE) {
            let _ = k.delete_value(name);
        }
    }
    pub fn delete_tree(path: &str) {
        let _ = hkcu().delete_subkey_all(path);
    }
}

// ---- processes ----------------------------------------------------------------------

/// Process ids whose executable is `exe` (case-insensitive).
fn running(exe: &Path) -> Vec<u32> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    let want = exe.to_string_lossy().to_lowercase();
    let mut out = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let name = String::from_utf16_lossy(&e.szExeFile[..e.szExeFile.iter().position(|&c| c == 0).unwrap_or(0)]);
            if name.eq_ignore_ascii_case(APP_EXE) {
                if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, e.th32ProcessID) {
                    let mut buf = [0u16; 1024];
                    let mut len = buf.len() as u32;
                    if QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len).is_ok()
                        && String::from_utf16_lossy(&buf[..len as usize]).to_lowercase() == want
                    {
                        out.push(e.th32ProcessID);
                    }
                    let _ = CloseHandle(h);
                }
            }
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    out
}

fn terminate(pid: u32) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
    unsafe {
        if let Ok(h) = OpenProcess(PROCESS_TERMINATE, false, pid) {
            let _ = TerminateProcess(h, 0);
            let _ = CloseHandle(h);
        }
    }
}

/// Ask a running Tenki in `dir` to close (`tenki.exe --quit` reaches it through its single-instance lock);
/// a copy that ignores that is stopped after a few seconds.
fn stop_app(app: Option<&AppHandle>, dir: &Path, pct: f64) {
    let exe = dir.join(APP_EXE);
    if running(&exe).is_empty() {
        return;
    }
    emit(app, pct, "closing", "");
    let _ = quietly(|| app_command(&exe).arg("--quit").spawn());
    let started = Instant::now();
    while !running(&exe).is_empty() && started.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(150));
    }
    for pid in running(&exe) {
        terminate(pid);
    }
    std::thread::sleep(Duration::from_millis(300));
}

// ---- shortcuts ------------------------------------------------------------------------

fn known_folder(id: &windows::core::GUID) -> Option<PathBuf> {
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let s = p.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _));
        s.map(PathBuf::from)
    }
}

fn shortcut_dir(test_sub: &str, id: &windows::core::GUID) -> Option<PathBuf> {
    if test_mode() {
        let dir = test_dir(test_sub)?;
        std::fs::create_dir_all(&dir).ok()?;
        return Some(dir);
    }
    known_folder(id)
}
fn programs_dir() -> Option<PathBuf> {
    shortcut_dir("programs", &windows::Win32::UI::Shell::FOLDERID_Programs)
}
fn desktop_dir() -> Option<PathBuf> {
    shortcut_dir("desktop", &windows::Win32::UI::Shell::FOLDERID_Desktop)
}

fn shortcut(lnk: &Path, target: &Path, description: &str) -> anyhow::Result<()> {
    use windows::core::{Interface, HSTRING};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(&HSTRING::from(target.as_os_str()))?;
        if let Some(dir) = target.parent() {
            link.SetWorkingDirectory(&HSTRING::from(dir.as_os_str()))?;
        }
        link.SetDescription(&HSTRING::from(description))?;
        link.SetIconLocation(&HSTRING::from(target.as_os_str()), 0)?;
        let file: IPersistFile = link.cast()?;
        file.Save(&HSTRING::from(lnk.as_os_str()), true)?;
    }
    Ok(())
}

fn shortcut_paths() -> Vec<PathBuf> {
    [programs_dir(), desktop_dir()].into_iter().flatten().map(|d| d.join("Tenki.lnk")).collect()
}

// ---- commands -----------------------------------------------------------------------

/// Where Tenki is installed, or where it would go.
fn home_dir() -> PathBuf {
    reg::get(uninstall_key(), "InstallLocation").map(|d| PathBuf::from(d.trim_matches('"'))).unwrap_or_else(default_dir)
}
fn has_autostart() -> bool {
    reg::get(run_key(), RUN_VALUE).is_some()
}
fn has_desktop_icon() -> bool {
    desktop_dir().is_some_and(|d| d.join("Tenki.lnk").exists())
}

#[tauri::command]
fn info(launch: tauri::State<Launch>) -> Info {
    let dir = if launch.mode == "uninstall" { launch.dir.clone() } else { home_dir() };
    let installed = dir.join(APP_EXE).is_file();
    Info {
        mode: launch.mode,
        version: VERSION,
        theme: launch.theme.clone(),
        existing_version: if installed { Some(reg::get(uninstall_key(), "DisplayVersion").unwrap_or_default()) } else { None },
        running: !running(&dir.join(APP_EXE)).is_empty(),
        // An update keeps what was chosen before.
        autostart: !installed || has_autostart(),
        desktop: installed && has_desktop_icon(),
        dir: dir.to_string_lossy().into_owned(),
        has_data: data_dir().is_some_and(|d| d.is_dir()),
        size_mb: APP_SIZE.parse::<f64>().unwrap_or(0.0) / 1e6,
        failed: launch.failed,
    }
}

/// Starts the Tenki in `dir` without its window, unless it runs already.
fn back_to_tray(dir: &Path) {
    let exe = dir.join(APP_EXE);
    if direct(&exe) && exe.is_file() && running(&exe).is_empty() {
        let _ = quietly(|| app_command(&exe).arg("--tray").spawn());
    }
}

/// `--silent`: no window, what was chosen before stays. The exit code says whether it worked.
/// `open`: Tenki asked for this update itself, so its window opens afterwards (only when it worked).
fn silent(open: bool) -> i32 {
    let dir = home_dir();
    let was_open = !running(&dir.join(APP_EXE)).is_empty();
    let opts = Options { dir: dir.to_string_lossy().into_owned(), autostart: has_autostart(), desktop: has_desktop_icon(), theme: String::new(), lang: String::new() };
    write_log(if open { "update from Tenki" } else { "silent install" }, None);
    let result = do_install(None, &opts);
    if open || OPENED_MEANWHILE.load(std::sync::atomic::Ordering::Relaxed) {
        if result.is_ok() || !open {
            let _ = quietly(|| app_command(&dir.join(APP_EXE)).spawn());
        }
    } else if was_open {
        // The files are swapped in whole, so after a failure the old Tenki is still there: bring it back to the
        // tray rather than leave it gone until the next sign-in, but only from a folder without links.
        back_to_tray(&dir);
    }
    match result {
        Ok(()) => 0,
        Err(e) => {
            write_log("FAILED", error_number(&e));
            1
        }
    }
}

#[tauri::command]
async fn install(app: AppHandle, opts: Options) -> Result<(), Trouble> {
    tauri::async_runtime::spawn_blocking(move || {
        write_log("install", None);
        do_install(Some(&app), &opts).map_err(|e| {
            write_log("FAILED", error_number(&e));
            e.into()
        })
    })
    .await
    .map_err(|e| Trouble { said: vec![], why: e.to_string() })?
}

fn do_install(app: Option<&AppHandle>, o: &Options) -> anyhow::Result<()> {
    let dir = check_dir(&o.dir)?;
    let before = reg::get(uninstall_key(), "InstallLocation").map(|d| PathBuf::from(d.trim_matches('"')));
    emit(app, 0.04, "target", dir.display().to_string());
    stop_app(app, &dir, 0.08);

    emit(app, 0.15, "unpacking", format!("{:.1}", APP_SIZE.parse::<f64>().unwrap_or(0.0) / 1e6));
    std::fs::create_dir_all(&dir).with_context(|| said("create", dir.display()))?;
    let exe = dir.join(APP_EXE);
    let bytes = miniz_oxide::inflate::decompress_to_vec(PAYLOAD).map_err(|_| said("damaged", ""))?;
    let mut put = put_file(&exe, bytes.as_slice());
    // Someone can open Tenki in the moment between closing it and swapping the file.
    if put.is_err() && !running(&exe).is_empty() {
        OPENED_MEANWHILE.store(true, std::sync::atomic::Ordering::Relaxed);
        stop_app(app, &dir, 0.3);
        put = put_file(&exe, bytes.as_slice());
    }
    put.with_context(|| said("replace", exe.display()))?;
    emit(app, 0.45, "written", APP_EXE);

    let me = std::env::current_exe()?;
    let uninstaller = dir.join(UNINSTALL_EXE);
    if me != uninstaller {
        put_file(&uninstaller, std::fs::File::open(&me)?).with_context(|| said("write", uninstaller.display()))?;
    }
    emit(app, 0.55, "written", UNINSTALL_EXE);

    for old in shortcut_paths() {
        let _ = std::fs::remove_file(old);
    }
    if let Some(programs) = programs_dir() {
        shortcut(&programs.join("Tenki.lnk"), &exe, words::say(&words::SHORTCUT)).with_context(|| said("startmenu", programs.display()))?;
        emit(app, 0.65, "startmenu", "");
    }
    if o.desktop {
        if let Some(desktop) = desktop_dir() {
            shortcut(&desktop.join("Tenki.lnk"), &exe, words::say(&words::SHORTCUT)).with_context(|| said("desktop", desktop.display()))?;
            emit(app, 0.7, "desktop", "");
        }
    }

    let quoted = |p: &Path| format!("\"{}\"", p.display());
    let ctx = said("register", "");
    reg::set_str(uninstall_key(), "DisplayName", "Tenki").context(ctx.clone())?;
    reg::set_str(uninstall_key(), "DisplayVersion", VERSION).context(ctx.clone())?;
    reg::set_str(uninstall_key(), "Publisher", "invictus-1").context(ctx.clone())?;
    reg::set_str(uninstall_key(), "DisplayIcon", &exe.to_string_lossy()).context(ctx.clone())?;
    reg::set_str(uninstall_key(), "InstallLocation", &dir.to_string_lossy()).context(ctx.clone())?;
    reg::set_str(uninstall_key(), "UninstallString", &format!("{} --uninstall", quoted(&uninstaller))).context(ctx.clone())?;
    reg::set_u32(uninstall_key(), "EstimatedSize", (bytes.len() as u64 / 1024 + 4096) as u32).context(ctx.clone())?;
    reg::set_u32(uninstall_key(), "NoModify", 1).context(ctx.clone())?;
    reg::set_u32(uninstall_key(), "NoRepair", 1).context(ctx.clone())?;
    emit(app, 0.8, "registered", "");

    reg::set_str(app_key(), "InstallDir", &dir.to_string_lossy()).context(ctx.clone())?;
    reg::set_str(app_key(), "Version", VERSION).context(ctx.clone())?;
    // What was picked here, for the app to take over once. Nothing picked: its own settings stay.
    for (name, picked, known) in [("InitialTheme", &o.theme, &THEMES[..]), ("InitialLang", &o.lang, &LANGS[..])] {
        if known.contains(&picked.as_str()) {
            reg::set_str(app_key(), name, picked).context(ctx.clone())?;
        } else {
            reg::delete_value(app_key(), name);
        }
    }
    if o.autostart {
        reg::set_str(run_key(), RUN_VALUE, &format!("{} --tray", quoted(&exe))).context(ctx.clone())?;
        emit(app, 0.9, "autostart", "");
    } else {
        reg::delete_value(run_key(), RUN_VALUE);
    }
    // Moved to another folder: the old copy goes, or both would be there.
    if let Some(old) = before.filter(|old| direct(&old.join(APP_EXE)) && old.file_name().is_some() && old.join(UNINSTALL_EXE).is_file() && direct(&old.join(UNINSTALL_EXE)) && old.join(APP_EXE).is_file() && !same_folder(old, &dir)) {
        stop_app(app, &old, 0.95);
        for name in [APP_EXE, UNINSTALL_EXE] {
            let _ = patiently(|| std::fs::remove_file(old.join(name)));
        }
        let _ = std::fs::remove_dir(&old);
    }
    emit(app, 1.0, "done", "");
    Ok(())
}

fn same_folder(a: &Path, b: &Path) -> bool {
    matches!((a.canonicalize(), b.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// Windows holds on to files for a moment after a program closes: keep trying for about five seconds.
fn patiently(mut f: impl FnMut() -> std::io::Result<()>) -> std::io::Result<()> {
    for _ in 0..20 {
        if f().is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    f()
}

#[tauri::command]
fn launch_app(app: AppHandle, dir: String) {
    let Ok(dir) = check_dir(&dir) else { return }; // as the installation read it: Explorer copies a path with quotes
    if !registered(&dir) || !direct(&dir.join(APP_EXE)) { return; }
    let _ = quietly(|| app_command(&dir.join(APP_EXE)).spawn());
    leave(&app);
}

#[tauri::command]
async fn uninstall(app: AppHandle, remove_data: bool) -> Result<Vec<&'static str>, Trouble> {
    let dir = app.state::<Launch>().dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        write_log(if remove_data { "uninstall, also the settings" } else { "uninstall" }, None);
        do_uninstall(Some(&app), &dir, remove_data).map_err(|e| {
            write_log("FAILED", error_number(&e));
            e.into()
        })
    })
    .await
    .map_err(|e| Trouble { said: vec![], why: e.to_string() })?
}

/// Gives back what had to stay, as words the window knows.
fn do_uninstall(app: Option<&AppHandle>, dir: &Path, remove_data: bool) -> anyhow::Result<Vec<&'static str>> {
    let (admin, data, mut left) = (admin(), data_dir(), vec![]);
    if !removal_root(dir) || data.as_ref().is_none_or(|d| !removal_root(&d.join("Problems"))) {
        return Err(said("linked", "").into());
    }
    if !registered(dir) || !direct(&dir.join(APP_EXE)) || !direct(&dir.join(UNINSTALL_EXE)) {
        return Err(said("confirm", "").into());
    }
    stop_app(app, dir, 0.1);
    // The list of problems is no setting worth keeping, and nothing would empty it any more.
    let forgotten = data.as_ref().is_none_or(|d| forget_problems(d, admin));
    for lnk in shortcut_paths() {
        if std::fs::remove_file(&lnk).is_ok() {
            emit(app, 0.3, "removed", lnk.file_name().unwrap_or_default().to_string_lossy());
        }
    }
    reg::delete_value(run_key(), RUN_VALUE);
    if !test_mode() {
        reg::delete_value(r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", RUN_VALUE);
    }
    // Only the two files Setup put there; anything else in the folder is left alone. Where Windows doesn't let programs
    // start from Temp, this is the uninstaller in the folder itself, and it can't delete the file it runs from.
    let me = std::env::current_exe().ok();
    for name in [APP_EXE, UNINSTALL_EXE] {
        let file = dir.join(name);
        if me.as_deref().is_some_and(|me| same_dir(me, &file)) {
            left.push("leftUninstaller");
            continue;
        }
        patiently(|| if file.exists() { std::fs::remove_file(&file) } else { Ok(()) }).with_context(|| said("remove", file.display()))?;
    }
    // After the files: while one of them can't be deleted, Tenki stays in Windows' list and can be removed again.
    reg::delete_tree(uninstall_key());
    reg::delete_tree(app_key());
    emit(app, 0.5, "unregistered", "");
    let _ = std::fs::remove_dir(dir);
    emit(app, 0.7, "removed", dir.display().to_string());
    if remove_data {
        if let Some(data) = data.filter(|d| d.exists()) {
            if !data.parent().is_some_and(direct) {
                left.push("leftPlaces");
                if !forgotten { left.push("leftProblems"); }
                return Ok(left);
            }
            // Never recurse through a redirected data root.
            if !direct(&data) {
                left.push("leftPlaces");
                if !forgotten {
                    left.push("leftProblems");
                }
                return Ok(left);
            }
            patiently(|| {
                if !direct(&data) { return Err(std::io::ErrorKind::PermissionDenied.into()); }
                if data.try_exists()? { std::fs::remove_dir_all(&data) } else { Ok(()) }
            }).with_context(|| said("remove", data.display()))?;
            emit(app, 0.9, "removed", data.display().to_string());
        }
    } else {
        if !forgotten {
            left.push("leftProblems");
        }
        emit(app, 0.9, "kept", "");
    }
    emit(app, 1.0, "done", "");
    Ok(left)
}

/// Ends the setup by closing its window. Ended with the window still there, its browser holds on to its folder in
/// %TEMP%, and nothing of it could be taken away.
fn leave(app: &AppHandle) {
    let windows = app.webview_windows();
    if windows.values().filter(|w| w.destroy().is_ok()).count() == 0 {
        app.exit(0);
    }
}

#[tauri::command]
fn quit(app: AppHandle, launch: tauri::State<Launch>) {
    if launch.failed {
        back_to_tray(&home_dir()); // Tenki closed itself for the update
    }
    leave(&app);
}

// ---- start -------------------------------------------------------------------------------

/// The uninstaller can't delete itself while running from the install folder, so it hands over to a
/// copy in %TEMP%, which steps aside at exit.
fn relaunch_from_temp(dir: &Path) -> bool {
    let Ok(me) = std::env::current_exe() else { return false };
    if !registered(dir) { return false; }
    let Ok(stamp) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) else { return false };
    let temp = std::env::temp_dir().join(format!("tenki-uninstall-{}-{}.exe", std::process::id(), stamp.as_nanos()));
    if !direct(&temp) { return false; }
    let Ok(bytes) = std::fs::read(&me) else { return false };
    let Ok(mut copy) = std::fs::File::create_new(&temp) else { return false };
    if std::io::Write::write_all(&mut copy, &bytes).is_err() { return false; }
    drop(copy);
    use std::os::windows::fs::OpenOptionsExt;
    let Ok(_held) = std::fs::OpenOptions::new().read(true).share_mode(1).open(&temp) else { return false };
    if !direct(&temp) || std::fs::read(&temp).ok().as_ref() != Some(&bytes) { return false; }
    let mut args: Vec<String> = std::env::args().skip(1).filter(|a| a != "--uninstall").collect();
    args.extend(["--uninstall".into(), "--from-temp".into(), "--dir".into(), dir.to_string_lossy().into_owned()]);
    quietly(|| std::process::Command::new(&temp).args(args).spawn()).is_ok()
}

/// A new folder in `temp` for the browser of the setup's own window. Takes away what earlier setups left there: from
/// 0.4.0 to 0.7.1 a Tenki opened from its setup kept the places of its first run in it.
fn browser_folder(temp: &Path) -> PathBuf {
    const NAME: &str = "tenki-setup-webview";
    for old in std::fs::read_dir(temp).into_iter().flatten().flatten() {
        let name = old.file_name().to_string_lossy().into_owned();
        // One that isn't an hour old can belong to a setup that is open right now.
        let done = || old.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|age| age > Duration::from_secs(3600)));
        if name == NAME || (name.strip_prefix(NAME).and_then(|n| n.strip_prefix('-')).is_some_and(|n| n.bytes().all(|b| b.is_ascii_digit() || b == b'-')) && done()) {
            let _ = forget_folder(&old.path());
        }
    }
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos();
    temp.join(format!("{NAME}-{}-{stamp}", std::process::id()))
}

/// Deletes a folder of the setup's own with everything in it. One that is a link loses only the link.
fn forget_folder(dir: &Path) -> std::io::Result<()> {
    match std::fs::symlink_metadata(dir) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
        Ok(m) if m.is_symlink() => std::fs::remove_dir(dir),
        Ok(_) => std::fs::remove_dir_all(dir),
    }
}

/// A running exe can't be deleted, but it can take a name that says it is left over.
fn step_aside() {
    if let Ok(me) = std::env::current_exe() {
        if me.parent() != Some(std::env::temp_dir().as_path()) ||
            !me.file_name().and_then(|s| s.to_str()).is_some_and(|n| n.starts_with("tenki-uninstall-")) {
            return;
        }
        let aside = me.with_extension("tmp");
        if std::fs::symlink_metadata(&aside).is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound) {
            let _ = std::fs::rename(me, aside);
        }
    }
}

fn main() {
    // Setup usually runs from Downloads, where anything could sit beside it, and a DLL with the
    // right name would otherwise be loaded ahead of the real one. From here on, DLLs come from
    // System32 only (the /DEPENDENTLOADFLAG in build.rs covers the imports loaded before main).
    unsafe {
        use windows::Win32::System::LibraryLoader::{SetDefaultDllDirectories, LOAD_LIBRARY_SEARCH_SYSTEM32};
        let _ = SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32);
    }
    let args: Vec<String> = std::env::args().collect();
    if raised() {
        // The folder, the shortcuts and Tenki itself are this user's, and any program of theirs can change them.
        if !args.iter().any(|a| a == "--silent") {
            webview2::normal_start();
        }
        std::process::exit(1);
    }
    let arg_after = |flag: &str| args.iter().position(|a| a == flag).and_then(|i| args.get(i + 1)).cloned();
    let me = std::env::current_exe().unwrap_or_default();
    let named_uninstall = me.file_name().map(|n| n.eq_ignore_ascii_case(UNINSTALL_EXE)).unwrap_or(false);
    let uninstalling = args.iter().any(|a| a == "--uninstall") || named_uninstall;
    let from_temp = args.iter().any(|a| a == "--from-temp");
    let dir = arg_after("--dir").map(PathBuf::from).unwrap_or_else(|| {
        if named_uninstall { me.parent().map(Path::to_path_buf).unwrap_or_else(default_dir) } else { home_dir() }
    });
    if uninstalling && !from_temp && relaunch_from_temp(&dir) {
        return;
    }
    let quiet = !uninstalling && args.iter().any(|a| a == "--silent");
    let update = !uninstalling && !quiet && args.iter().any(|a| a == "--update");
    if !webview2::ensure("Tenki Setup", quiet) {
        std::process::exit(1);
    }
    if quiet {
        std::process::exit(silent(false));
    }
    let failed = update && silent(true) != 0;
    if update && !failed {
        std::process::exit(0);
    }
    let theme = arg_after("--theme").filter(|t| THEMES.contains(&t.as_str())).unwrap_or_else(|| "torii".into());

    // Keep the setup window's browser profile out of the app's folders.
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", browser_folder(&std::env::temp_dir()));
        OWN_WEBVIEW_FOLDER.store(true, std::sync::atomic::Ordering::Relaxed);
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Launch { mode: if uninstalling { "uninstall" } else { "install" }, theme, dir, failed })
        .invoke_handler(tauri::generate_handler![info, install, launch_app, uninstall, quit])
        .setup(|app| {
            app.webview_windows().values().for_each(alt::opens_no_menu);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while starting Tenki Setup")
        .run(move |_app, event| {
            if let tauri::RunEvent::Exit = event {
                if uninstalling && from_temp {
                    step_aside();
                }
                // Its browser needs a moment to let go. What stays is taken away by the next setup.
                if OWN_WEBVIEW_FOLDER.load(std::sync::atomic::Ordering::Relaxed) {
                    if let Some(own) = std::env::var_os("WEBVIEW2_USER_DATA_FOLDER") {
                        let _ = patiently(|| forget_folder(Path::new(&own)));
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    /// Tenki started from the setup keeps its own browser folder, not the setup's in %TEMP%.
    #[test]
    fn tenki_never_gets_the_setups_browser_folder() {
        use std::ffi::OsStr;
        let exe = std::path::Path::new("tenki.exe");
        let gets = |cmd: &std::process::Command| cmd.get_envs().find(|(k, _)| *k == OsStr::new("WEBVIEW2_USER_DATA_FOLDER")).map(|(_, v)| v.is_none());
        assert_eq!(gets(&super::app_command(exe)), None, "the setup's own folder isn't set, so nothing changes");
        super::OWN_WEBVIEW_FOLDER.store(true, std::sync::atomic::Ordering::Relaxed);
        assert_eq!(gets(&super::app_command(exe)), Some(true), "set by the setup: removed for Tenki");
        super::OWN_WEBVIEW_FOLDER.store(false, std::sync::atomic::Ordering::Relaxed);
    }

    use super::*;
    use std::fs;

    #[test]
    fn the_setups_browser_folder_leaves_nothing_behind() {
        let temp = std::env::temp_dir().join(format!("tenki-browser-{}", std::process::id()));
        let other = temp.join("theirs");
        fs::create_dir_all(&other).unwrap();
        fs::write(other.join("keep.txt"), "x").unwrap();
        let old = temp.join("tenki-setup-webview");
        fs::create_dir_all(old.join("Default")).unwrap();
        fs::write(old.join("Default/places"), "x").unwrap();
        let open_now = temp.join("tenki-setup-webview-12-34");
        fs::create_dir_all(&open_now).unwrap();
        fs::create_dir_all(temp.join("tenki-setup-webview-mine")).unwrap();
        let new = browser_folder(&temp);
        assert!(!old.exists() && !new.exists() && new != open_now);
        assert!(open_now.exists() && temp.join("tenki-setup-webview-mine").exists());
        assert!(std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(&old).arg(&other).output().unwrap().status.success());
        browser_folder(&temp);
        assert!(fs::symlink_metadata(&old).is_err() && other.join("keep.txt").exists(), "only the link goes");
        fs::remove_dir_all(&temp).unwrap();
    }

    /// While a program file can't be deleted, Tenki stays in Windows' list, and removing it works the next time.
    #[test]
    fn an_uninstall_that_fails_can_be_repeated() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = std::env::temp_dir().canonicalize().unwrap().to_string_lossy().trim_start_matches(r"\\?\").to_owned();
        let root = Path::new(&root).join(format!("tenki-again-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        std::env::set_var("TENKI_SETUP_TEST", "1");
        std::env::set_var("TENKI_SETUP_TEST_DIR", &root);
        let dir = root.join("Tenki");
        fs::create_dir_all(&dir).unwrap();
        for name in [APP_EXE, UNINSTALL_EXE] {
            fs::write(dir.join(name), "sample").unwrap();
        }
        reg::set_str(uninstall_key(), "InstallLocation", &dir.to_string_lossy()).unwrap();
        let held = fs::OpenOptions::new().read(true).share_mode(0).open(dir.join(APP_EXE)).unwrap();
        assert!(do_uninstall(None, &dir, false).is_err());
        assert!(registered(&dir), "Windows' list still has it");
        drop(held);
        assert_eq!(do_uninstall(None, &dir, false).unwrap(), Vec::<&str>::new());
        assert!(!registered(&dir) && !dir.exists());
        std::env::remove_var("TENKI_SETUP_TEST");
        let _ = fs::remove_dir_all(&root);
    }

    /// A link in place of Tenki's data folder, or of the list's own, leads somewhere else.
    #[test]
    fn removing_the_problems_never_empties_another_folder() {
        let root = std::env::temp_dir().join(format!("tenki-links-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let (data, other) = (root.join("data"), root.join("other"));
        let link = |at: &Path, to: &Path| assert!(std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(at).arg(to).output().unwrap().status.success());
        let fill = |dir: &Path| {
            fs::create_dir_all(dir.join("Problems")).unwrap();
            for f in ["problems.txt", "open.txt"] {
                fs::write(dir.join("Problems").join(f), "x").unwrap();
            }
        };
        // As it is on every PC: the list goes, the settings stay.
        fill(&data);
        fs::write(data.join("settings"), "x").unwrap();
        assert!(forget_problems(&data, true));
        assert!(!data.join("Problems").exists() && data.join("settings").exists());
        fs::remove_dir_all(&data).unwrap();
        // The data folder is a link: an administrator's rights aren't used behind it.
        fill(&other);
        fs::write(other.join("Problems/theirs.txt"), "x").unwrap();
        link(&data, &other);
        assert!(fs::symlink_metadata(&data).unwrap().is_symlink());
        assert!(!forget_problems(&data, true), "it says the list is still there");
        assert!(other.join("Problems/problems.txt").exists());
        assert!(!forget_problems(&data, false));
        assert!(other.join("Problems/problems.txt").exists() && other.join("Problems/theirs.txt").exists());
        // Not keeping the settings takes the link away, not what it leads to.
        fs::remove_dir_all(&data).unwrap();
        assert!(fs::symlink_metadata(&data).is_err() && other.join("Problems/theirs.txt").exists());
        // The list's own folder is a link.
        fill(&other);
        fs::create_dir_all(&data).unwrap();
        for elevated in [false, true] {
            link(&data.join("Problems"), &other.join("Problems"));
            assert!(forget_problems(&data, elevated));
            assert!(fs::symlink_metadata(data.join("Problems")).is_err());
            assert!(other.join("Problems/problems.txt").exists() && other.join("Problems/theirs.txt").exists());
        }
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_damaged_program_only_fails_to_start() {
        let file = std::env::temp_dir().join(format!("tenki-damaged-{}.exe", std::process::id()));
        fs::write(&file, b"MZ, and then nothing that could run").unwrap();
        let started = quietly(|| std::process::Command::new(&file).spawn().map(drop));
        fs::remove_file(&file).unwrap();
        assert!(started.is_err());
    }

    /// The window says it in its own language, so it gets a word for it, and only Windows' own answer as text.
    #[test]
    fn what_stopped_it_reaches_the_window_as_words() {
        use super::{said, Trouble};
        use anyhow::Context;
        let denied = || std::io::Error::from_raw_os_error(5);
        let keys = |t: &Trouble| t.said.iter().map(|s| (s.key, s.detail.clone())).collect::<Vec<_>>();
        let t = Trouble::from(Err::<(), _>(denied()).with_context(|| said("replace", r"C:\Tenki\tenki.exe")).unwrap_err());
        assert_eq!((keys(&t), t.why), (vec![("replace", r"C:\Tenki\tenki.exe".to_string())], denied().to_string()));
        // One reason under another: both, and nothing twice.
        let t = Trouble::from(Err::<(), _>(anyhow::Error::new(said("links", ""))).with_context(|| said("write", "x")).unwrap_err());
        assert_eq!((keys(&t).len(), t.said[0].key, t.said[1].key, t.why.as_str()), (2, "write", "links", ""));
        let t = Trouble::from(super::check_dir("::nowhere").unwrap_err());
        assert_eq!((keys(&t), t.why.as_str()), (vec![("folder", "::nowhere".to_string())], ""));
        assert!(t.said[0].example.ends_with("Tenki"));
        // Nothing the setup has words for: what Windows said stays.
        let t = Trouble::from(anyhow::Error::from(denied()));
        assert!(t.said.is_empty() && !t.why.is_empty());
    }

    #[test]
    fn an_error_gives_its_number_only() {
        let e = anyhow::Error::from(std::io::Error::from_raw_os_error(5)).context("writing C:\\Users\\Someone");
        assert_eq!(error_number(&e), Some(5));
        assert_eq!(error_number(&anyhow::anyhow!("no number")), None);
    }
}

/// Check before closing the app, changing registration or removing any shortcuts.
/// A missing leaf is normal. An unreadable or redirected ancestor is not.
fn removal_root(root: &std::path::Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    removal_chain(root, |p| match std::fs::symlink_metadata(p) {
        Ok(m) => m.is_dir() && m.file_attributes() & 0x400 == 0,
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    })
}
fn removal_chain(root: &std::path::Path, check: impl FnMut(&std::path::Path) -> bool) -> bool {
    use std::path::{Component, Prefix};
    root.is_absolute() && matches!(root.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_)))
        && root.file_name().is_some()
        && !root.to_string_lossy().split(['/', '\\']).skip(1).any(|s| s.contains(':') || s.ends_with([' ', '.']))
        && root.ancestors().collect::<Vec<_>>().into_iter().rev().all(check)
}

#[test]
fn both_modes_stop_before_a_linked_root() {
    use std::path::Path;
    let root = Path::new(r"Q:\Sample\Books\Local");
    assert!(removal_chain(root, |_| true));
    for denied in root.ancestors() {
        let mut reached = false;
        assert!(!removal_chain(root, |p| {
            assert!(!reached);
            reached = p == denied;
            !reached
        }));
        assert!(reached);
    }
    for bad in [r"relative", r"Q:\Sample\..\Local", r"Q:\Sample. \Local", r"Q:\", r"\\server\share\App"] {
        assert!(!removal_chain(Path::new(bad), |_| true));
    }
}
