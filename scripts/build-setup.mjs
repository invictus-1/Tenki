// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// npm run setup: builds Tenki, then the setup around it, into release/. The files must not carry this PC's folder
// names (they hold the Windows user name): source paths are remapped and only the .pdb's file name is kept.
import { execSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const home = homedir();
// rustc applies the last prefix that matches, so the broad one goes first. 0x1f between them, so paths may hold spaces.
const env = {
  ...process.env,
  CARGO_ENCODED_RUSTFLAGS: [
    `--remap-path-prefix=${home}=user`,
    `--remap-path-prefix=${process.env.CARGO_HOME || join(home, '.cargo')}=cargo`,
    `--remap-path-prefix=${process.env.RUSTUP_HOME || join(home, '.rustup')}=rustup`,
    `--remap-path-prefix=${root}=tenki`,
    '-Clink-arg=/PDBALTPATH:%_PDB%',
  ].join('\x1f'),
};
const run = (cmd, cwd = root) => execSync(cmd, { cwd, env, stdio: 'inherit' });
run('npx tauri build --no-bundle');
run('npx tsc --noEmit -p installer');
run('node scripts/fresh.mjs installer/dist');
run('npx tauri build --no-bundle', join(root, 'installer'));
run('node scripts/copy-setup.mjs');
