// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

//! What can go wrong in Tenki: a number that never changes, where it was, what happened, what to try.
//! These words are all the problem log ever says (see `problems.rs`). The window shows them in the
//! other languages too, from `src/problem-words.ts` and `src/lang`; a test there compares the numbers.
//!
//! Left out on purpose: a failed search for a place and a position that wasn't given. The window says
//! so at once, and an entry would only tell when someone looked for a place.

pub const APP: &str = "Tenki";

/// The app's own source files, the only names an entry may give as its place. A test compares them
/// with the folders in `SOURCES`.
pub const FILES: &[&str] = &["lib.rs", "main.rs", "problem_list.rs", "problems.rs", "problems_test.rs", "trouble.rs", "update.rs", "words.rs"];
#[cfg(test)]
pub const SOURCES: &[&str] = &["src"];

crate::problems! {
    Crash = 1, "Inside Tenki", "Something failed that shouldn't have.", "If it keeps happening, copy the report below and send it to whoever helps you with Tenki.";
    ClosedUnexpectedly = 2, "The last time Tenki was open", "It ended without closing. It crashed, or it was ended from outside, in Task Manager for example.", "If it keeps happening, look for other entries around the same time.";
    Page = 3, "Tenki's window", "Part of the window stopped working.", "Quit Tenki completely (on Windows from its icon in the taskbar corner), then open it again.";

    Network = 10, "Getting the forecast", "Open-Meteo couldn't be reached.", "Check the internet connection. Tenki tries again by itself.";
    Timeout = 11, "Getting the forecast", "Open-Meteo didn't answer in time.", "The connection may be slow. Tenki tries again by itself.";
    Limit = 12, "Getting the forecast", "Open-Meteo's free request limit was reached.", "Wait an hour, or until tomorrow.";
    Refused = 13, "Getting the forecast", "Open-Meteo had a problem.", "It's usually over soon. Tenki tries again by itself.";
    Unreadable = 14, "Getting the forecast", "The answer wasn't a forecast Tenki can read.", "If it stays, look for a newer Tenki.";
    ViaWindows = 15, "Getting the forecast", "Tenki's window had no connection, so Tenki got the forecast through Windows instead.", "Nothing to do. If it happens every time, quit Tenki and open it again.";
    ModelGone = 16, "Getting the forecast", "Open-Meteo no longer knows one of the forecast models. Tenki goes on without it.", "Look for a newer Tenki.";

    Tray = 20, "The icon in the taskbar corner", "It couldn't be updated, so it may show an old temperature.", "Quit Tenki and open it again.";
    Autostart = 21, "Starting with Windows", "The switch couldn't be changed.", "Look at Startup apps in Windows' settings. An antivirus may have stopped it.";

    Save = 30, "Saving", "Settings or forecasts couldn't be saved.", "Check that the disk isn't full.";
    Scene = 31, "Drawing the sky", "The graphics card couldn't draw it, so the background stays plain.", "Update the graphics driver, or turn the background off in Settings.";

    UpdateCheck = 40, "Checking for updates", "GitHub couldn't be reached, or its answer couldn't be read.", "Check the internet connection and try again later.";
    UpdateDownload = 41, "Downloading an update", "The download stopped, or couldn't be saved.", "Try again. If it keeps happening, download Tenki from its release page.";
    UpdateUnsafe = 42, "Checking an update", "The downloaded setup didn't match its checksum or the 生活 Suite's signature, so it wasn't run.", "Try again. If it keeps happening, tell whoever helps you with Tenki.";
    UpdateStart = 43, "Starting an update", "The downloaded setup couldn't be started.", "An antivirus may have stopped it. Download Tenki from its release page instead.";
}
