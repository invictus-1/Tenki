// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// node scripts/fresh.mjs dist   moves an old build folder aside, right beside itself, before a new build, and deletes it.
// Not to the temp folder: that can be on another drive, where Windows can't move a folder to.
// Vite's own emptying misses folders whose path holds Japanese letters (seen with Node 24), and everything
// left in dist is packed into the app.
import { existsSync, readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MARK = '.tenki-old'; // only folders holding this file are ever deleted

export function fresh(dir, temp = dirname(resolve(dir))) {
  if (existsSync(dir)) {
    const old = join(temp, `tenki-old-${Date.now()}`);
    renameSync(dir, old);
    writeFileSync(join(old, MARK), '');
  }
  for (const e of readdirSync(temp, { withFileTypes: true })) {
    if (e.isDirectory() && /^tenki-old-\d{13}$/.test(e.name)) try { remove(join(temp, e.name)); } catch { /* the next build tries again */ }
  }
}

function remove(old) {
  const files = [], dirs = [old];
  for (const d of dirs) for (const e of readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) dirs.push(join(d, e.name));
    else if (e.isFile()) files.push(join(d, e.name));
    else return; // a link or junction: a build has none
  }
  const mark = join(old, MARK);
  if (!files.includes(mark)) return;
  renameSync(old, old); // Windows refuses this while anything in the folder is open
  for (const f of files) if (f !== mark) unlinkSync(f);
  for (const d of dirs.slice(1).reverse()) rmdirSync(d); // only goes if empty
  unlinkSync(mark);
  rmdirSync(old);
}

for (const dir of process.argv.slice(2)) fresh(dir);
