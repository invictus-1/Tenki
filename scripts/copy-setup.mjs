// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Copies the built installer to release/Tenki-Setup-<version>.exe. With a code-signing certificate in the
// Windows certificate store, set TENKI_SIGN_THUMBPRINT to its SHA-1 thumbprint and the installer is
// Authenticode-signed here (signtool from the Windows SDK).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const url = (p) => new URL('../' + p, import.meta.url);
const { version } = JSON.parse(readFileSync(url('src-tauri/tauri.conf.json'), 'utf8'));
mkdirSync(url('release/'), { recursive: true });
const out = `release/Tenki-Setup-${version}.exe`;
copyFileSync(url('installer/src-tauri/target/release/tenki-setup.exe'), url(out));
const thumb = process.env.TENKI_SIGN_THUMBPRINT;
if (thumb) {
  execFileSync(process.env.TENKI_SIGNTOOL || 'signtool', ['sign', '/sha1', thumb, '/fd', 'SHA256', '/tr', 'http://timestamp.digicert.com', '/td', 'SHA256', out], { cwd: url('.'), stdio: 'inherit' });
  console.log('signed with certificate ' + thumb);
}
if (readFileSync(url(out), 'latin1').toLowerCase().includes(homedir().toLowerCase())) throw new Error(`${out} contains ${homedir()}`);
// The suite's signature (.sig), so Seikatsu accepts the setup. The key lives outside the project.
const key = join(homedir(), '.seikatsu-release', 'update.key');
if (existsSync(key)) execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'signer', 'sign', '-f', key, '-p', '', out], { cwd: url('.'), stdio: ['ignore', 'ignore', 'inherit'] });
else console.warn(`No signing key at ${key}. Seikatsu will refuse this setup.`);
console.log(`${out} (${(statSync(url(out)).size / 1e6).toFixed(1)} MB)`);
