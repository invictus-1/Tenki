// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// node --test scripts/problems.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROBLEMS, problemWords } from '../src/problem-words.ts';
import { outage, placeOf } from '../src/problems.ts';

const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

import './words.test.mjs'; // the words of every language; here too, so that whoever runs this file runs them

test('every problem has its words in every language', () => {
  const codes = [...file('src-tauri/src/problem_list.rs').matchAll(/^ {4}\w+ = (\d+), "/gm)].map((m) => m[1]);
  assert.ok(codes.length > 10);
  assert.deepEqual(Object.keys(PROBLEMS).sort(), [...codes].sort());
  for (const [code, words] of Object.entries(PROBLEMS)) {
    for (const w of [...words.ja, ...words.zh]) assert.ok(w.length > 1, code);
    assert.equal(words.ja.length + words.zh.length, 6);
    for (const l of ['de', 'es', 'ru', 'ko']) {
      const own = problemWords(l, +code);
      assert.equal(own?.length, 3, `${l} ${code}`);
      assert.ok(own.every((w) => w.length > 1) && own.slice(1).every((w) => w.endsWith('.')) && !own[0].endsWith('.'), `${l} ${code}: ${own}`);
    }
    assert.equal(problemWords('en', +code), undefined);
    assert.ok(words.ja.slice(1).every((w) => w.endsWith('。')) && words.zh.slice(1).every((w) => w.endsWith('。')), code);
  }
});

test('every word the page says is one the other half knows', () => {
  const said = /export type What = (.*);/.exec(file('src/problems.ts'))[1].split(' | ').map((w) => w.slice(1, -1));
  const known = [...file('src-tauri/src/trouble.rs').matchAll(/^ {8}"([\w-]+)" => /gm)].map((m) => m[1]);
  assert.deepEqual(said.sort(), known.sort());
});

test('a page error gives its place and nothing else', () => {
  globalThis.location = { origin: 'http://tauri.localhost' };
  const error = (message, stack) => Object.assign(new Error(message), { stack });
  const own = '    at load (http://tauri.localhost/assets/index-abc.js:1:48211)';
  assert.deepEqual(placeOf(error('x is null', `TypeError: x is null\n${own}`)), [1, 48211]);
  assert.deepEqual(placeOf(error('x is null', `TypeError: x is null\n    at http://elsewhere.example/a.js:7:8\n${own}`)), [1, 48211]);
  // A text made to look like a place.
  const fake = `no such place\n    at f (http://tauri.localhost/secret.js:1987:512)`;
  assert.deepEqual(placeOf(error(fake, `Error: ${fake}\n${own}`)), [1, 48211]);
  assert.deepEqual(placeOf(error('', `Error\n${own}`)), [0, 0]);
  assert.deepEqual(placeOf(error('other', `Error: changed\n${own}`)), [0, 0]);
  assert.deepEqual(placeOf('Kyoto'), [0, 0]);
});

test('a short outage, as when Wi-Fi comes after Windows, is not noted', () => {
  const o = outage(), s = 1000;
  assert.deepEqual([o.failed(5 * s), o.failed(20 * s), o.failed(66 * s)], [false, false, true]);
  o.over();
  assert.equal(o.failed(80 * s), false);
  assert.equal(o.failed(9000 * s), false, 'sleep in between is no long outage');
});
