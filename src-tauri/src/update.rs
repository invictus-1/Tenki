// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

//! "Check for updates" in Settings, on Windows. Only when pressed: Tenki asks GitHub for its latest release, and
//! on "Update now" downloads `Tenki-Setup-<version>.exe`, checks it against the SHA-256 GitHub publishes for it and
//! against the 生活 Suite's signature (`<file>.sig`, which also names the file, so an older setup or another app's
//! can't pose as it), and runs it with `--update`: the setup closes Tenki, installs over it (places and settings
//! stay) and opens it again. Updates through Seikatsu keep working as before.

use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

use crate::problem_list::Problem;
use crate::problems::{note, Detail};

const REPO: &str = "invictus-1/Tenki";
/// The public half of the 生活 Suite's signing key (the same one Seikatsu checks Tenki's setups with).
const SUITE_KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDhEQjg3RkQwODg3RjVBRUYKUldUdlduK0kwSCs0alUwQUs4a1FsbHlJcU1VUVJYZy9RTDJqd3hoNExDZEg3SkRJeEVSb1JYeUwK";
/// Far more than the setup needs (about 6 MB).
const MAX_SETUP: u64 = 100 << 20;

/// What the page shows. Errors are a key the page has words for, in all three languages.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    current: String,
    latest: String,
    /// The latest release is newer than this copy.
    newer: bool,
    /// Its page on GitHub, for "What's new".
    page: String,
    /// Bytes to download.
    size: u64,
}

struct Asset {
    url: String,
    size: u64,
    sha256: Option<String>,
}

#[derive(Serialize, Clone)]
struct Progress {
    done: u64,
    total: u64,
}

/// "v0.7.2" or "0.7.2-beta" → (0, 7, 2).
fn version(s: &str) -> Option<(u64, u64, u64)> {
    let core = s.trim().trim_start_matches(['v', 'V']).split(['-', '+']).next()?;
    let mut parts = core.split('.').map(|p| p.parse::<u64>().ok());
    Some((parts.next()??, parts.next().flatten().unwrap_or(0), parts.next().flatten().unwrap_or(0)))
}

/// True when `url` starts with `prefix`, ignoring case: GitHub names are case-insensitive.
fn starts_with_ci(url: &str, prefix: &str) -> bool {
    url.get(..prefix.len()).is_some_and(|p| p.eq_ignore_ascii_case(prefix))
}

// Only stable x.y.z labels can become part of a path or executable name.
fn release_number(tag: &str) -> Option<&str> {
    let v = tag.strip_prefix(['v', 'V']).unwrap_or(tag);
    (v.split('.').count() == 3 && v.split('.').all(|p|
        !p.is_empty() && p.bytes().all(|c| c.is_ascii_digit()) && p.parse::<u64>().is_ok()
    )).then_some(v)
}

fn release_page(url: &str) -> bool {
    let prefix = format!("https://github.com/{REPO}/releases/");
    starts_with_ci(url, &prefix) && (&url[prefix.len()..] == "latest" ||
        url[prefix.len()..].strip_prefix("tag/").and_then(release_number).is_some())
}

/// The setup among a release's assets, only from Tenki's own repository.
fn setup_asset(release: &Value) -> Option<Asset> {
    let prefix = format!("https://github.com/{REPO}/releases/download/");
    let tag = release["tag_name"].as_str()?;
    let expected = format!("Tenki-Setup-{}.exe", release_number(tag)?);
    release["assets"].as_array().into_iter().flatten().find_map(|a| {
        let name = a["name"].as_str()?;
        let url = a["browser_download_url"].as_str()?;
        (name == expected && starts_with_ci(url, &prefix)
            && url[prefix.len()..] == format!("{tag}/{expected}")).then(|| Asset {
            url: url.to_string(),
            size: a["size"].as_u64().unwrap_or(0),
            sha256: a["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).map(str::to_ascii_lowercase),
        })
    })
}

/// Checks `data` against a signature from `tauri signer sign`. Returns the file name the signature names.
fn signed_name(data: &[u8], sig_file: &str) -> Option<String> {
    use base64::Engine;
    let text = |s: &str| base64::engine::general_purpose::STANDARD.decode(s.trim()).ok().and_then(|b| String::from_utf8(b).ok());
    let key = minisign_verify::PublicKey::decode(&text(SUITE_KEY)?).ok()?;
    let sig = minisign_verify::Signature::decode(&text(sig_file)?).ok()?;
    key.verify(data, &sig, false).ok()?;
    sig.trusted_comment().split('\t').find_map(|p| p.trim().strip_prefix("file:")).map(str::to_string)
}

/// Whether a signed name is Tenki's setup and newer than this copy. The key signs every app of the suite and
/// every older version too, so a real signature alone isn't enough.
fn is_newer_setup(name: &str) -> bool {
    let v = name.strip_prefix("Tenki-Setup-").and_then(|v| v.strip_suffix(".exe")).filter(|v| !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit() || b == b'.'));
    matches!((v.and_then(release_number).and_then(version), version(env!("CARGO_PKG_VERSION"))), (Some(a), Some(b)) if a > b)
}

/// Whether GitHub gave a size and a well-formed SHA-256: without both the download can't be checked, so it's never run.
fn verifiable(asset: &Asset) -> bool {
    asset.size > 0 && asset.size <= MAX_SETUP && asset.sha256.as_ref().is_some_and(|h| h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit()))
}

fn agent() -> Result<ureq::Agent, String> {
    let tls = native_tls::TlsConnector::new().map_err(|_| "offline".to_string())?;
    Ok(ureq::AgentBuilder::new()
        .tls_connector(std::sync::Arc::new(tls))
        .https_only(true)
        .timeout_connect(Duration::from_secs(15))
        .timeout_read(Duration::from_secs(30))
        .user_agent(concat!("Tenki/", env!("CARGO_PKG_VERSION")))
        .build())
}

/// A failed request in a word the page knows (never the error's text: it holds the address), noted as `p`.
#[track_caller]
fn reason(p: Problem, e: ureq::Error) -> String {
    note(p, if let ureq::Error::Status(n, _) = &e { Detail::Http(*n) } else { Detail::None });
    match e {
        ureq::Error::Status(404, _) => "none",
        ureq::Error::Status(403 | 429, _) => "busy",
        ureq::Error::Status(..) => "github",
        ureq::Error::Transport(_) => "offline",
    }
    .into()
}

fn latest() -> Result<(UpdateInfo, Option<Asset>), String> {
    let resp = agent()?
        .get(&format!("https://api.github.com/repos/{REPO}/releases/latest"))
        .set("Accept", "application/vnd.github+json")
        .call()
        .map_err(|e| reason(Problem::UpdateCheck, e))?;
    let unclear = |_| {
        note(Problem::UpdateCheck, Detail::None);
        "github".to_string()
    };
    let mut body = String::new();
    resp.into_reader().take(4 << 20).read_to_string(&mut body).map_err(|e| unclear(e.to_string()))?;
    let r: Value = serde_json::from_str(&body).map_err(|e| unclear(e.to_string()))?;
    let tag = r["tag_name"].as_str().unwrap_or_default();
    let number = release_number(tag).ok_or_else(|| unclear(String::new()))?;
    let current = env!("CARGO_PKG_VERSION").to_string();
    let newer = matches!((version(tag), version(&current)), (Some(a), Some(b)) if a > b);
    let asset = setup_asset(&r);
    let page = r["html_url"].as_str().filter(|u| release_page(u)).unwrap_or_default();
    let info = UpdateInfo { current, latest: number.to_string(), newer, page: page.to_string(), size: asset.as_ref().map_or(0, |a| a.size) };
    Ok((info, asset))
}

#[tauri::command]
pub async fn check_update() -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(|| latest().map(|(info, _)| info)).await.map_err(|_| "github".to_string())?
}

/// The setup's signature, from beside it on the release page.
fn signature(asset: &Asset) -> Result<String, String> {
    let mut sig = String::new();
    agent()?
        .get(&format!("{}.sig", asset.url))
        .call()
        .ok()
        .and_then(|r| r.into_reader().take(64 << 10).read_to_string(&mut sig).ok())
        .map(|_| sig)
        .ok_or_else(|| {
            note(Problem::UpdateDownload, Detail::None);
            "offline".to_string()
        })
}

fn download(asset: &Asset, mut progress: impl FnMut(u64, u64)) -> Result<Vec<u8>, String> {
    if !verifiable(asset) {
        return Err("unsigned".into());
    }
    let resp = agent()?.get(&asset.url).call().map_err(|e| reason(Problem::UpdateDownload, e))?;
    let mut data = Vec::new();
    data.try_reserve_exact(asset.size as usize).map_err(|_| "save".to_string())?;
    let mut body = resp.into_reader().take(asset.size + 1);
    let mut hash = Sha256::new();
    let mut buf = vec![0u8; 256 << 10];
    let (mut done, mut told) = (0u64, Instant::now());
    loop {
        let n = body.read(&mut buf).map_err(|e| {
            note(Problem::UpdateDownload, &e);
            "offline".to_string()
        })?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
        if done + n as u64 > asset.size {
            note(Problem::UpdateUnsafe, Detail::None);
            return Err("damaged".into());
        }
        data.extend_from_slice(&buf[..n]);
        done += n as u64;
        if told.elapsed() > Duration::from_millis(100) {
            told = Instant::now();
            progress(done, asset.size);
        }
    }
    let digest: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if done != asset.size || asset.sha256.as_deref() != Some(digest.as_str()) {
        note(Problem::UpdateUnsafe, Detail::None);
        return Err("damaged".into());
    }
    progress(done, done);
    Ok(data)
}

// The private directory is new for each attempt. Keep the directory and
// the checked file open without delete sharing until CreateProcess returns.
fn stage(parent: &Path, name: &str, data: &[u8]) -> std::io::Result<(PathBuf, File, File)> {
    const OPEN_REPARSE_POINT: u32 = 0x00200000;
    const BACKUP_SEMANTICS: u32 = 0x02000000;
    let refused = || std::io::Error::from(std::io::ErrorKind::InvalidData);
    if !is_newer_setup(name) {
        return Err(refused());
    }
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos();
    let dir = parent.canonicalize()?.join(format!("tenki-update-{}-{stamp}", std::process::id()));
    fs::create_dir(&dir)?;
    let folder = OpenOptions::new().access_mode(0).share_mode(3)
        .custom_flags(OPEN_REPARSE_POINT | BACKUP_SEMANTICS).open(&dir)?;
    let meta = folder.metadata()?;
    if !meta.is_dir() || meta.file_attributes() & 0x400 != 0 {
        return Err(refused());
    }
    let exe = dir.join(name);
    {
        let mut out = OpenOptions::new().create_new(true).write(true).share_mode(0).open(&exe)?;
        out.write_all(data)?;
        out.sync_all()?;
    }
    let mut held = OpenOptions::new().read(true).share_mode(1).custom_flags(OPEN_REPARSE_POINT).open(&exe)?;
    let meta = held.metadata()?;
    if !meta.is_file() || meta.file_attributes() & 0x400 != 0 || meta.len() != data.len() as u64 {
        return Err(refused());
    }
    let mut buf = vec![0u8; 64 << 10];
    for part in data.chunks(buf.len()) {
        held.read_exact(&mut buf[..part.len()])?;
        if &buf[..part.len()] != part {
            return Err(refused());
        }
    }
    Ok((exe, folder, held))
}

/// Takes away the setups that earlier updates left in `temp`: they were still running when Tenki closed. Only folders
/// named and filled exactly as `stage` does it, and older than an hour.
pub fn sweep(temp: &Path) {
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    for old in fs::read_dir(temp).into_iter().flatten().flatten() {
        let name = old.file_name().to_string_lossy().into_owned();
        let ours = name.strip_prefix("tenki-update-").and_then(|n| n.split_once('-')).is_some_and(|(pid, stamp)| digits(pid) && digits(stamp));
        let real = |m: &fs::Metadata| m.file_attributes() & 0x400 == 0;
        let aged = |m: &fs::Metadata| m.modified().is_ok_and(|t| t.elapsed().is_ok_and(|age| age > Duration::from_secs(3600)));
        if !ours || !fs::symlink_metadata(old.path()).is_ok_and(|m| m.is_dir() && real(&m) && aged(&m)) {
            continue;
        }
        let inside: Vec<_> = fs::read_dir(old.path()).into_iter().flatten().flatten().collect();
        let setup = |f: &fs::DirEntry| {
            let name = f.file_name().to_string_lossy().into_owned();
            let version = name.strip_prefix("Tenki-Setup-").and_then(|v| v.strip_suffix(".exe")).and_then(release_number);
            version.is_some() && fs::symlink_metadata(f.path()).is_ok_and(|m| m.is_file() && real(&m))
        };
        if inside.len() > 1 || !inside.iter().all(setup) {
            continue;
        }
        for f in inside {
            let _ = fs::remove_file(f.path());
        }
        let _ = fs::remove_dir(old.path());
    }
}

#[test]
fn only_old_setups_of_our_own_are_swept() {
    let temp = std::env::temp_dir().join(format!("tenki-sweep-{}", std::process::id()));
    let old = std::time::SystemTime::now() - Duration::from_secs(7200);
    let make = |name: &str, files: &[&str], aged: bool| {
        let dir = temp.join(name);
        fs::create_dir_all(&dir).unwrap();
        for f in files {
            fs::write(dir.join(f), "sample").unwrap();
        }
        if aged {
            OpenOptions::new().write(true).custom_flags(0x02000000).open(&dir).unwrap().set_modified(old).unwrap();
        }
        dir
    };
    let goes = [make("tenki-update-12-345", &["Tenki-Setup-0.8.1.exe"], true), make("tenki-update-12-346", &[], true)];
    let stays = [
        make("tenki-update-12-347", &["Tenki-Setup-0.8.1.exe"], false),
        make("tenki-update-12-348", &["Tenki-Setup-0.8.1.exe", "mine.txt"], true),
        make("tenki-update-12-349", &["mine.txt"], true),
        make("tenki-update-notes", &["Tenki-Setup-0.8.1.exe"], true),
    ];
    sweep(&temp);
    assert!(goes.iter().all(|d| !d.exists()));
    assert!(stays.iter().all(|d| d.exists()));
    assert!(stays[1].join("mine.txt").exists() && stays[1].join("Tenki-Setup-0.8.1.exe").exists());
    let _ = fs::remove_dir_all(&temp);
}

#[test]
fn staged_bytes_stay_locked_and_distinct() {
    let root = std::env::temp_dir();
    let name = "Tenki-Setup-99.0.0.exe";
    assert!(stage(&root, "not-a-setup", b"sample").is_err());
    let (one, _dir, _held) = stage(&root, name, b"sample one").unwrap();
    let (two, _other_dir, _other) = stage(&root, name, b"sample two").unwrap();
    assert_ne!(one, two);
    assert_eq!(fs::read(&one).unwrap(), b"sample one");
    assert_eq!(fs::read(&two).unwrap(), b"sample two");
    assert_eq!(OpenOptions::new().write(true).open(&one).unwrap_err().raw_os_error(), Some(32));
}

#[track_caller]
fn unsaved(e: std::io::Error) -> String {
    note(Problem::UpdateDownload, &e);
    "save".into()
}

/// Set while an update downloads, so a second click can't start another one alongside.
static INSTALLING: AtomicBool = AtomicBool::new(false);

/// Downloads, checks and starts the setup, then closes Tenki so the setup can replace it.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    if INSTALLING.swap(true, Ordering::SeqCst) {
        return Err("working".into());
    }
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || run_update(&handle)).await.unwrap_or_else(|_| Err("save".into()));
    if result.is_err() {
        INSTALLING.store(false, Ordering::SeqCst);
        return result;
    }
    // Give the page a moment to say what's happening, then make way for the setup.
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(1200));
        app.exit(0);
    });
    Ok(())
}

fn run_update(app: &AppHandle) -> Result<(), String> {
    let (info, asset) = latest()?;
    if !info.newer {
        return Err("newest".into());
    }
    let asset = asset.ok_or("none")?;
    if !verifiable(&asset) {
        note(Problem::UpdateUnsafe, Detail::None);
        return Err("unsigned".into());
    }
    let expected = format!("Tenki-Setup-{}.exe", info.latest);
    let sig = signature(&asset)?;
    let data = download(&asset, |done, total| {
        let _ = app.emit("update-progress", Progress { done, total });
    })?;
    if !is_newer_setup(&expected) || signed_name(&data, &sig).as_deref() != Some(expected.as_str()) {
        note(Problem::UpdateUnsafe, Detail::None);
        return Err("unsigned".into());
    }
    let (exe, _folder, _held) = stage(&std::env::temp_dir(), &expected, &data).map_err(unsaved)?;
    let mut cmd = std::process::Command::new(&exe);
    cmd.arg("--update").current_dir(exe.parent().ok_or("save")?);
    // A test copy's own browser folder stays with it.
    cmd.env_remove("WEBVIEW2_USER_DATA_FOLDER");
    cmd.spawn().map_err(|e| {
        note(Problem::UpdateStart, &e);
        "start".to_string()
    })?;
    Ok(())
}

/// Opens a release page of Tenki's own repository in the default browser.
#[tauri::command]
pub fn open_release_page(url: String) -> Result<(), String> {
    if !release_page(&url) {
        return Err("github".into());
    }
    // By full path, so no explorer.exe in the current folder or on PATH is picked up instead.
    let windows = std::env::var_os("SystemRoot").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    std::process::Command::new(windows.join("explorer.exe")).arg(&url).spawn().map(drop).map_err(|_| "start".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn versions_compare() {
        assert_eq!(version("v0.7.2"), Some((0, 7, 2)));
        assert_eq!(version("1.4"), Some((1, 4, 0)));
        assert_eq!(version("0.8.0-beta.1"), Some((0, 8, 0)));
        assert_eq!(version("wind-1"), None);
        assert!(version("v0.7.10") > version("0.7.9"));
    }

    #[test]
    fn only_a_newer_tenki_setup_counts() {
        assert!(is_newer_setup("Tenki-Setup-99.0.0.exe"));
        for no in ["Tenki-Setup-0.4.0.exe", concat!("Tenki-Setup-", env!("CARGO_PKG_VERSION"), ".exe"), "Kura-Setup-99.0.0.exe", "Tenki-Setup-.exe", "Tenki-Setup-99.0.0.exe.sig", "Tenki-Setup-99.0.0-x.exe", ""] {
            assert!(!is_newer_setup(no), "{no}");
        }
        assert_eq!(signed_name(b"MZ", "not a signature"), None);
    }

    /// The setup about to be published: TENKI_TEST_SETUP=<Tenki-Setup-x.y.z.exe> cargo test signed
    #[test]
    fn the_signed_setup_checks_out() {
        let Ok(f) = std::env::var("TENKI_TEST_SETUP") else { return };
        let (mut data, sig) = (fs::read(&f).unwrap(), fs::read_to_string(format!("{f}.sig")).unwrap());
        assert_eq!(signed_name(&data, &sig).as_deref(), Path::new(&f).file_name().and_then(|n| n.to_str()));
        data[5000] ^= 1;
        assert_eq!(signed_name(&data, &sig), None);
    }

    #[test]
    fn unverifiable_setups_are_refused() {
        let asset = |size, sha256: Option<&str>| Asset { url: String::new(), size, sha256: sha256.map(str::to_string) };
        assert!(verifiable(&asset(10, Some(&"ab".repeat(32)))));
        assert!(!verifiable(&asset(10, None)));
        assert!(!verifiable(&asset(0, Some(&"ab".repeat(32)))));
        assert!(!verifiable(&asset(MAX_SETUP + 1, Some(&"ab".repeat(32)))));
        assert!(!verifiable(&asset(10, Some("abc"))));
        assert!(!verifiable(&asset(10, Some(&"zz".repeat(32)))));
    }

    #[test]
    fn the_setup_comes_only_from_tenkis_repository() {
        let release = |base: &str| {
            serde_json::json!({ "tag_name": "v0.8.0", "assets": [
                { "name": "Tenki-Setup-0.8.0.exe.sig", "browser_download_url": format!("{base}/v0.8.0/Tenki-Setup-0.8.0.exe.sig"), "size": 9 },
                { "name": "Tenki-Setup-0.8.0.exe", "browser_download_url": format!("{base}/v0.8.0/Tenki-Setup-0.8.0.exe"), "size": 5, "digest": format!("sha256:{}", "AB".repeat(32)) },
            ]})
        };
        for base in ["https://github.com/invictus-1/Tenki/releases/download", "https://github.com/INVICTUS-1/tenki/releases/download"] {
            let a = setup_asset(&release(base)).expect(base);
            assert!(a.url.ends_with("/Tenki-Setup-0.8.0.exe"));
            assert_eq!((a.size, a.sha256.as_deref()), (5, Some("ab".repeat(32).as_str())));
        }
        let mut mismatch = release("https://github.com/invictus-1/Tenki/releases/download");
        mismatch["tag_name"] = Value::String("v0.9.0".to_string());
        assert!(setup_asset(&mismatch).is_none());
        assert!(setup_asset(&release("https://github.com/someone/Tenki/releases/download")).is_none());
        assert!(setup_asset(&release("https://github.com/invictus-1/Tenki-x/releases/download")).is_none());
    }

    #[test]
    fn only_tenkis_release_pages_open() {
        assert!(release_page("https://github.com/invictus-1/Tenki/releases/tag/v0.7.3"));
        assert!(release_page("https://github.com/invictus-1/Tenki/releases/latest"));
        for suffix in ["tag/", "tag/v0.7.3/extra", "tag/1..1", "tag/0.7.3?tab=more", "download/a", "../issues", "tag/v0.7.3#notes"] {
            assert!(!release_page(&format!("https://github.com/{REPO}/releases/{suffix}")));
        }
        for v in ["99.0", "99..2", "99.1.1.1", "99.0.2-old", "99.0.2/next", "99.0.2:stream"] {
            assert!(!is_newer_setup(&format!("Tenki-Setup-{v}.exe")));
        }
        assert!(open_release_page("https://example.com/".into()).is_err());
        assert!(open_release_page("https://github.com/invictus-1/Tenki/releases/tag/v0.7.2\" & calc".into()).is_err());
        assert!(open_release_page("https://github.com/invictus-1/Kura/releases/tag/v1".into()).is_err());
    }

    /// Asks the live GitHub API and downloads the real setup the way "Update now" does, without running it:
    /// `cargo test update -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn reads_and_checks_the_latest_release() {
        let (info, asset) = latest().expect("GitHub");
        let asset = asset.expect("a setup");
        assert!(verifiable(&asset));
        println!("latest {} (this is {}), newer: {}, {} bytes, {}", info.latest, info.current, info.newer, asset.size, asset.url);
        let data = download(&asset, |_, _| {}).expect("download");
        let name = signed_name(&data, &signature(&asset).unwrap()).expect("signed with the suite key");
        assert_eq!(name, format!("Tenki-Setup-{}.exe", info.latest));
        let bad = Asset { sha256: Some("0".repeat(64)), ..asset };
        assert!(download(&bad, |_, _| {}).is_err());
    }
}
