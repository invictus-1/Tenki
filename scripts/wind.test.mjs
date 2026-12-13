// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

import test from 'node:test';
import assert from 'node:assert/strict';
import { windScale } from '../src/wind.ts';

test('a calm day keeps the small scale', () => {
  assert.deepEqual(windScale(4, 15), { top: 15, marks: [5, 10, 15] });
  assert.deepEqual(windScale(0, 25), { top: 25, marks: [5, 10, 15, 20, 25] });
});

test('every speed fits, with one to five round lines', () => {
  for (const least of [7, 15, 25]) for (let max = 0; max <= 400; max++) {
    const { top, marks } = windScale(max, least);
    assert.ok(top >= max && top >= least);
    assert.ok(marks.length >= 1 && marks.length <= 5, `${max}: ${marks}`);
    assert.ok(marks.every((m) => m > 0 && m <= top));
  }
});
