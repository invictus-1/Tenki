// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Works on made-up folders in a new folder of its own, never on a real build.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fresh } from './fresh.mjs';

const root = mkdtempSync(join(tmpdir(), 'tenki-test-'));
after(() => rmSync(root, { recursive: true, force: true }));
const none = join(root, 'no-build-here');
let n = 0;
function scratch() { const t = join(root, `temp-${++n}`); mkdirSync(t); return t; }
function build(dir, mark = true) {
  mkdirSync(join(dir, 'assets', 'deep'), { recursive: true });
  for (const f of ['index.html', 'assets/a.js', 'assets/deep/b.css', ...(mark ? ['.tenki-old'] : [])]) writeFileSync(join(dir, f), 'x');
  return dir;
}
const whole = (dir) => ['index.html', 'assets/a.js', 'assets/deep/b.css'].every((f) => existsSync(join(dir, f)));

test('the old build goes, and leaves nothing in the temp folder', () => {
  const t = scratch(), dist = build(join(root, '天気 dist'), false);
  build(join(t, 'tenki-old-1796682882305')); // left by an earlier build
  fresh(dist, t);
  assert.equal(existsSync(dist), false);
  assert.deepEqual(readdirSync(t), []);
});

test('without another place it stays on its own drive, beside the build', () => {
  const t = join(scratch(), '天気'), dist = build(join(t, 'dist'), false);
  build(join(t, 'tenki-old-1796682882305'));
  writeFileSync(join(t, 'mine.txt'), 'x');
  fresh(dist);
  assert.deepEqual(readdirSync(t), ['mine.txt']);
});

test('folders it did not make stay', () => {
  const t = scratch();
  const kept = [build(join(t, 'tenki-old-1796682882305'), false), ...['tenki-old-', 'tenki-old-photos', 'tenki-old-1796682882305-2', 'my-tenki-old-1796682882305', 'other'].map((x) => build(join(t, x)))];
  writeFileSync(join(t, 'tenki-old-1796682882306'), 'a file');
  fresh(none, t);
  assert.ok(kept.every(whole));
  assert.ok(existsSync(join(t, 'tenki-old-1796682882306')));
});

test('links and junctions are never followed', () => {
  const t = scratch(), outside = build(join(root, 'outside'));
  symlinkSync(outside, join(t, 'tenki-old-1796682882305'), 'junction');
  const holds = build(join(t, 'tenki-old-1796682882306'));
  symlinkSync(outside, join(holds, 'assets', 'deep', 'link'), 'junction');
  fresh(none, t);
  assert.ok(whole(outside));
  assert.ok(whole(holds));
});

test('a folder in use stays whole until the next build', { skip: process.platform !== 'win32' }, () => {
  const t = scratch(), old = build(join(t, 'tenki-old-1796682882305'));
  const open = openSync(join(old, 'assets', 'deep', 'b.css'));
  try { fresh(none, t); assert.ok(whole(old)); } finally { closeSync(open); }
  fresh(none, t);
  assert.equal(existsSync(old), false);
});
