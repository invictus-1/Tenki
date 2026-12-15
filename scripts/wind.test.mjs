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

test('a missing or inconsistent gust is not a measured speed', async () => {
  const { peakGust } = await import('../src/wind.ts');
  const calm = { wind: 0, gust: 0, hasGust: true }, missing = { wind: 23, gust: 0 }, low = { wind: 19, gust: 17 };
  assert.equal(peakGust([missing]), null);
  assert.equal(peakGust([low]), null);
  assert.equal(peakGust([calm]), 0);
  assert.equal(peakGust([{ wind: 0, gust: 0, hasGust: false }]), null);
  assert.equal(peakGust([{ wind: 0, gust: 0 }]), null);
  assert.equal(peakGust([{ wind: 0, gust: 8 }]), 8);
  assert.equal(peakGust([{ wind: 0, gust: 0, hasGust: false }, calm]), 0);
  assert.equal(peakGust([missing, { wind: 17, gust: 20 }]), null);
  assert.equal(peakGust([missing, { wind: 17, gust: 32 }]), 32);
});
