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

mod webview2;

use anyhow::Context;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

static PAYLOAD: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/tenki.exe.deflate"));
const VERSION: &str = env!("TENKI_VERSION");
const APP_SIZE: &str = env!("TENKI_SIZE");
const APP_EXE: &str = "tenki.exe";
const UNINSTALL_EXE: &str = "uninstall.exe";
const RUN_VALUE: &str = "Tenki"; // the same value the app's "Start with Windows" switch writes
const DATA_DIR: &str = "app.tenki.weather"; // the app's WebView data: settings, places, cached forecasts
const THEMES: [&str; 14] = [
    "abyss", "torii", "fuji", "cyberpunk", "synthwave", "aurora", "yukiguni", "ember", "pixel", "phosphor", "daybreak", "sakura", "momiji", "sumi",
];
const LANGS: [&str; 3] = ["en", "ja", "zh"];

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
}

/// Progress for the interface: `key` names the step (the interface translates it), `detail` is a path or size.
fn emit(app: Option<&AppHandle>, pct: f64, key: &'static str, detail: impl Into<String>) {
    let detail = detail.into();
    write_log(&format!("{key} {detail}"));
    if let Some(app) = app {
        let _ = app.emit("setup-step", Step { pct, key, detail });
    }
}

/// Every step and error also goes to %TEMP%\tenki-setup.log, for when something fails.
fn write_log(line: &str) {
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(std::env::temp_dir().join("tenki-setup.log")) {
        let _ = writeln!(f, "[{}] {line}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0));
    }
}

/// An install folder must be a plain absolute path on a drive (the folder picker can hand back virtual
/// locations like "This PC" or a library, which Windows can't create files in).
fn check_dir(dir: &str) -> anyhow::Result<PathBuf> {
    let d = dir.trim().trim_matches('"');
    let p = PathBuf::from(d);
    let bad = d.chars().skip(2).any(|c| matches!(c, '<' | '>' | '"' | '|' | '?' | '*' | ':')) || d.starts_with("::");
    if d.is_empty() || !p.is_absolute() || bad {
        anyhow::bail!("Tenki can't be installed in \"{d}\". Pick a normal folder on a drive, for example {}.", default_dir().display());
    }
    Ok(p)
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
    let _ = std::process::Command::new(&exe).arg("--quit").spawn();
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
    }
}

/// `--silent`: no window, what was chosen before stays. The exit code says whether it worked.
fn silent() -> i32 {
    let dir = home_dir();
    let was_open = !running(&dir.join(APP_EXE)).is_empty();
    let opts = Options { dir: dir.to_string_lossy().into_owned(), autostart: has_autostart(), desktop: has_desktop_icon(), theme: String::new(), lang: String::new() };
    write_log(&format!("silent install {VERSION} into {dir:?}"));
    let result = do_install(None, &opts);
    if was_open {
        let _ = std::process::Command::new(dir.join(APP_EXE)).arg("--tray").spawn();
    }
    match result {
        Ok(()) => 0,
        Err(e) => {
            write_log(&format!("FAILED: {e:#}"));
            1
        }
    }
}

#[tauri::command]
async fn install(app: AppHandle, opts: Options) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        write_log(&format!("install {VERSION} into {:?}", opts.dir));
        do_install(Some(&app), &opts).map_err(|e| {
            let msg = format!("{e:#}");
            write_log(&format!("FAILED: {msg}"));
            msg
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn do_install(app: Option<&AppHandle>, o: &Options) -> anyhow::Result<()> {
    let dir = check_dir(&o.dir)?;
    let before = reg::get(uninstall_key(), "InstallLocation").map(|d| PathBuf::from(d.trim_matches('"')));
    emit(app, 0.04, "target", dir.display().to_string());
    stop_app(app, &dir, 0.08);

    emit(app, 0.15, "unpacking", format!("{:.1} MB", APP_SIZE.parse::<f64>().unwrap_or(0.0) / 1e6));
    std::fs::create_dir_all(&dir).with_context(|| format!("creating {}", dir.display()))?;
    let exe = dir.join(APP_EXE);
    let bytes = miniz_oxide::inflate::decompress_to_vec(PAYLOAD).map_err(|e| anyhow::anyhow!("the installer is damaged: {e:?}"))?;
    let tmp = dir.join("tenki.exe.new");
    std::fs::write(&tmp, &bytes).with_context(|| format!("writing {}", tmp.display()))?;
    patiently(|| std::fs::rename(&tmp, &exe)).with_context(|| format!("replacing {} (is Tenki still running?)", exe.display()))?;
    emit(app, 0.45, "written", APP_EXE);

    let me = std::env::current_exe()?;
    let uninstaller = dir.join(UNINSTALL_EXE);
    if me != uninstaller {
        std::fs::copy(&me, &uninstaller).with_context(|| format!("writing {}", uninstaller.display()))?;
    }
    emit(app, 0.55, "written", UNINSTALL_EXE);

    for old in shortcut_paths() {
        let _ = std::fs::remove_file(old);
    }
    if let Some(programs) = programs_dir() {
        shortcut(&programs.join("Tenki.lnk"), &exe, "Tenki weather").with_context(|| format!("adding the Start menu shortcut in {}", programs.display()))?;
        emit(app, 0.65, "startmenu", "");
    }
    if o.desktop {
        if let Some(desktop) = desktop_dir() {
            shortcut(&desktop.join("Tenki.lnk"), &exe, "Tenki weather").with_context(|| format!("adding the desktop shortcut in {}", desktop.display()))?;
            emit(app, 0.7, "desktop", "");
        }
    }

    let quoted = |p: &Path| format!("\"{}\"", p.display());
    let ctx = "registering Tenki with Windows";
    reg::set_str(uninstall_key(), "DisplayName", "Tenki").context(ctx)?;
    reg::set_str(uninstall_key(), "DisplayVersion", VERSION).context(ctx)?;
    reg::set_str(uninstall_key(), "Publisher", "invictus-1").context(ctx)?;
    reg::set_str(uninstall_key(), "DisplayIcon", &exe.to_string_lossy()).context(ctx)?;
    reg::set_str(uninstall_key(), "InstallLocation", &dir.to_string_lossy()).context(ctx)?;
    reg::set_str(uninstall_key(), "UninstallString", &format!("{} --uninstall", quoted(&uninstaller))).context(ctx)?;
    reg::set_u32(uninstall_key(), "EstimatedSize", (bytes.len() as u64 / 1024 + 4096) as u32).context(ctx)?;
    reg::set_u32(uninstall_key(), "NoModify", 1).context(ctx)?;
    reg::set_u32(uninstall_key(), "NoRepair", 1).context(ctx)?;
    emit(app, 0.8, "registered", "");

    reg::set_str(app_key(), "InstallDir", &dir.to_string_lossy()).context(ctx)?;
    reg::set_str(app_key(), "Version", VERSION).context(ctx)?;
    // What was picked here, for the app to take over once. Nothing picked: its own settings stay.
    for (name, picked, known) in [("InitialTheme", &o.theme, &THEMES[..]), ("InitialLang", &o.lang, &LANGS[..])] {
        if known.contains(&picked.as_str()) {
            reg::set_str(app_key(), name, picked).context(ctx)?;
        } else {
            reg::delete_value(app_key(), name);
        }
    }
    if o.autostart {
        reg::set_str(run_key(), RUN_VALUE, &format!("{} --tray", quoted(&exe))).context(ctx)?;
        emit(app, 0.9, "autostart", "");
    } else {
        reg::delete_value(run_key(), RUN_VALUE);
    }
    // Moved to another folder: the old copy goes, or both would be there.
    if let Some(old) = before.filter(|old| old.is_absolute() && old.join(APP_EXE).is_file() && !same_folder(old, &dir)) {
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
    let _ = std::process::Command::new(PathBuf::from(dir).join(APP_EXE)).spawn();
    app.exit(0);
}

#[tauri::command]
async fn uninstall(app: AppHandle, remove_data: bool) -> Result<(), String> {
    let dir = app.state::<Launch>().dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        write_log(&format!("uninstall from {dir:?}, remove data: {remove_data}"));
        do_uninstall(Some(&app), &dir, remove_data).map_err(|e| {
            let msg = format!("{e:#}");
            write_log(&format!("FAILED: {msg}"));
            msg
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn do_uninstall(app: Option<&AppHandle>, dir: &Path, remove_data: bool) -> anyhow::Result<()> {
    stop_app(app, dir, 0.1);
    for lnk in shortcut_paths() {
        if std::fs::remove_file(&lnk).is_ok() {
            emit(app, 0.3, "removed", lnk.file_name().unwrap_or_default().to_string_lossy());
        }
    }
    reg::delete_value(run_key(), RUN_VALUE);
    if !test_mode() {
        reg::delete_value(r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", RUN_VALUE);
    }
    reg::delete_tree(uninstall_key());
    reg::delete_tree(app_key());
    emit(app, 0.5, "unregistered", "");
    // Only the two files Setup put there; anything else in the folder is left alone.
    for name in [APP_EXE, UNINSTALL_EXE] {
        let file = dir.join(name);
        patiently(|| if file.exists() { std::fs::remove_file(&file) } else { Ok(()) }).with_context(|| format!("removing {}", file.display()))?;
    }
    let _ = std::fs::remove_dir(dir);
    emit(app, 0.7, "removed", dir.display().to_string());
    if remove_data {
        if let Some(data) = data_dir().filter(|d| d.exists()) {
            patiently(|| if data.exists() { std::fs::remove_dir_all(&data) } else { Ok(()) }).with_context(|| format!("deleting {}", data.display()))?;
            emit(app, 0.9, "removed", data.display().to_string());
        }
    } else {
        emit(app, 0.9, "kept", "");
    }
    emit(app, 1.0, "done", "");
    Ok(())
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

// ---- start -------------------------------------------------------------------------------

/// The uninstaller can't delete itself while running from the install folder, so it hands over to a
/// copy in %TEMP%, which deletes itself shortly after it exits.
fn relaunch_from_temp(dir: &Path) -> bool {
    let Ok(me) = std::env::current_exe() else { return false };
    let temp = std::env::temp_dir().join(format!("tenki-uninstall-{}.exe", std::process::id()));
    if std::fs::copy(&me, &temp).is_err() {
        return false;
    }
    let mut args: Vec<String> = std::env::args().skip(1).filter(|a| a != "--uninstall").collect();
    args.extend(["--uninstall".into(), "--from-temp".into(), "--dir".into(), dir.to_string_lossy().into_owned()]);
    std::process::Command::new(&temp).args(args).spawn().is_ok()
}

/// Windows' System32 folder, asked of Windows itself: a program started by bare name could be
/// another one in the folder this runs from, and some of these run as administrator.
fn system_dir() -> PathBuf {
    let mut buf = [0u16; 260];
    let n = unsafe { windows::Win32::System::SystemInformation::GetSystemDirectoryW(Some(&mut buf)) } as usize;
    if n == 0 || n > buf.len() {
        return r"C:\Windows\System32".into();
    }
    String::from_utf16_lossy(&buf[..n]).into()
}

fn schedule_self_delete() {
    if let Ok(me) = std::env::current_exe() {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        // raw_arg: cmd needs these quotes exactly as written, not re-escaped.
        let system = system_dir();
        let _ = std::process::Command::new(system.join("cmd.exe"))
            .current_dir(&system)
            .raw_arg(format!("/C ping 127.0.0.1 -n 3 > nul & del \"{}\"", me.display()))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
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
    if !webview2::ensure("Tenki Setup", quiet) {
        std::process::exit(1);
    }
    if quiet {
        std::process::exit(silent());
    }
    let theme = arg_after("--theme").filter(|t| THEMES.contains(&t.as_str())).unwrap_or_else(|| "torii".into());

    // Keep the setup window's browser profile out of the app's folders.
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", std::env::temp_dir().join("tenki-setup-webview"));
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Launch { mode: if uninstalling { "uninstall" } else { "install" }, theme, dir })
        .invoke_handler(tauri::generate_handler![info, install, launch_app, uninstall, quit])
        .build(tauri::generate_context!())
        .expect("error while starting Tenki Setup")
        .run(move |_app, event| {
            if let tauri::RunEvent::Exit = event {
                if from_temp {
                    schedule_self_delete();
                }
            }
        });
}
