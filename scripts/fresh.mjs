// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// node scripts/fresh.mjs dist   moves an old build folder to the temp folder before a new build.
// Vite's own emptying misses folders whose path holds Japanese letters (seen with Node 24), and everything
// left in dist is packed into the app.
import { existsSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const dir of process.argv.slice(2)) if (existsSync(dir)) renameSync(dir, join(tmpdir(), `tenki-old-${Date.now()}`));
