// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// node --test scripts/words.test.mjs   Every text in every language, with the same places and the forms that language counts in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compass, dayMonth, fill, form, forms, langOf, LANGS, num, pct, setLang, lang, t, TABLES, weekday } from '../src/i18n.ts';
import { SETUP as BASE } from '../src/setup-words.ts';
import * as de from '../src/lang/de.ts';
import * as es from '../src/lang/es.ts';
import * as ru from '../src/lang/ru.ts';
import * as ko from '../src/lang/ko.ts';
import { THEME_NAMES, themeName } from '../src/theme-names.ts';

const MORE = { de, es, ru, ko };
const SETUP = { ...BASE, ...Object.fromEntries(Object.entries(MORE).map(([l, m]) => [l, m.SETUP])) };
const IDS = LANGS.map((l) => l.id);
const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const all = (text) => [].concat(text);
const places = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();

// The same word in both languages, or a unit. Whatever else reads like the English was forgotten.
const SAME = {
  de: ['wind', 'sky.still', 'updates', 'u.kmh', 'u.ms', 'u.mph', 'u.mm', 'u.cm', 'u.hpa', 'version'], es: ['dur', 'u.kmh', 'u.ms', 'u.mph', 'u.mm', 'u.cm', 'u.hpa'],
  ru: [], ko: ['u.kmh', 'u.ms', 'u.mph', 'u.mm', 'u.cm', 'u.in', 'u.hpa'], ja: ['u.kmh', 'u.ms', 'u.mph', 'u.mm', 'u.cm', 'u.in', 'u.hpa'], zh: ['u.kmh', 'u.ms', 'u.mph', 'u.mm', 'u.cm', 'u.in', 'u.hpa'],
};
const LETTERS = { ru: /[а-яё]/i, ko: /[가-힣]/, ja: /[\u3040-\u30ff\u4e00-\u9fff]/, zh: /[\u4e00-\u9fff]/ };

for (const [what, tables] of [['the app', TABLES], ['the setup', SETUP]]) {
  test(`${what}: every text in every language, with the same places`, () => {
    const keys = Object.keys(tables.en);
    assert.ok(keys.length > 40);
    for (const l of IDS) {
      assert.deepEqual(Object.keys(tables[l]).sort(), [...keys].sort(), l);
      for (const k of keys) {
        const own = all(tables[l][k]), en = all(tables.en[k]);
        for (const s of own) {
          assert.ok(s.trim() === s && s, `${l} ${k}`);
          assert.equal(places(s), places(en[0]), `${l} ${k}: ${s}`);
          assert.ok(!/  |\.\.\./.test(s), `${l} ${k}: ${s}`);
          if (l !== 'en' && !SAME[l].includes(k)) assert.ok(!en.includes(s), `${l} ${k} is still English: ${s}`);
          if (LETTERS[l] && !SAME[l].includes(k)) assert.match(s, LETTERS[l], `${l} ${k}`);
        }
        // A sentence stays a sentence, a question a question.
        const end = (s) => (/[.。]$/.test(s) ? '.' : /[?？]$/.test(s) ? '?' : /…$/.test(s) ? '…' : '');
        if (!k.startsWith('u.') && !['blendNote', 'e.replace', 'e.folder', 'updWhatsNew'].includes(k) && !own.some((s) => /(Std|Min)\.$|Выкл\.$|Вкл\.$/.test(s))) assert.equal(end(own[0]), end(en[0]), `${l} ${k}: ${own[0]}`);
      }
    }
  });
}

test('what is counted has the forms of its language', () => {
  for (const l of IDS) {
    for (const [k, v] of Object.entries(TABLES[l])) if (Array.isArray(v)) { assert.equal(v.length, forms(l), `${l} ${k}`); assert.ok(v.every((s) => s.includes('{n}')), `${l} ${k}`); }
    for (const [k, v] of Object.entries(TABLES.en)) if (Array.isArray(v) && forms(l) > 1 && l !== 'en') assert.ok(Array.isArray(TABLES[l][k]) || k === 'times', `${l} ${k} has one form only`);
  }
  assert.deepEqual([1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 111].map((n) => form('ru', n)), [0, 1, 1, 2, 2, 2, 2, 0, 1, 2, 2]);
  assert.deepEqual([0, 1, 2].map((n) => form('de', n)), [1, 0, 1]);
  assert.deepEqual([0, 1, 2].map((n) => form('ja', n)), [0, 0, 0]);
  assert.equal(fill('ru', ['{n} день', '{n} дня', '{n} дней'], { n: 10 }), '10 дней');
  setLang('en'); assert.equal(t('daily', { n: 1 }), '1 day');
  setLang('de'); assert.equal(t('nOfM', { a: 3, n: 8 }), '3 von 8 Modellen');
});

test('a value never becomes a place of its own', () => {
  setLang('en');
  assert.equal(t('remove', { p: '{p} $& Kyoto' }), 'Remove {p} $& Kyoto');
});

test('every text the code asks for is there, and none is left over', () => {
  for (const [code, table, from] of [['src/main.ts', TABLES.en, /\bt\(\s*'([\w.]+)'/g], ['installer/src/main.ts', SETUP.en, /\bt\(\s*'([\w.]+)'/g]]) {
    const text = file(code), asked = [...text.matchAll(from)].map((m) => m[1]);
    assert.ok(asked.length > 25);
    for (const k of asked) assert.ok(k in table, `${code} asks for ${k}`);
    const groups = [...text.matchAll(/t\(`([\w.]+)\$\{/g)].map((m) => m[1]).concat('upd.', 'updPhone.', 'left');
    for (const k of Object.keys(table)) assert.ok(text.includes(`'${k}'`) || groups.some((g) => k.startsWith(g)), `${code} never says ${k}`);
    // Nothing for a person stands in the code itself.
    assert.deepEqual([...text.matchAll(/(?:aria-label|title|placeholder)="([A-Za-z][^"$]*)"/g)].map((m) => m[1]), []);
  }
  // The keys the setup's other half sends.
  const rust = file('installer/src-tauri/src/main.rs').split('#[cfg(test)]\nmod tests')[0].split('#[cfg(test)]\r\nmod tests')[0];
  const sent = [...rust.matchAll(/\bsaid\("(\w+)"/g)].map((m) => `e.${m[1]}`).concat([...rust.matchAll(/emit\(app, [\w.]+, "(\w+)"/g)].map((m) => `s.${m[1]}`), [...rust.matchAll(/left\.push\("(\w+)"/g)].map((m) => m[1]));
  assert.ok(sent.length > 20);
  for (const k of sent) assert.ok(k in SETUP.en, `the setup sends ${k}`);
  for (const k of Object.keys(SETUP.en)) if (/^[es]\./.test(k) && k !== 'e.other') assert.ok(sent.includes(k), `the setup never sends ${k}`);
});

test('the language of the system is found', () => {
  const found = { 'de-AT': 'de', de: 'de', 'es-419': 'es', 'ru-RU': 'ru', 'zh-TW': 'zh', 'zh-Hans-CN': 'zh', ja: 'ja', 'ko-KR': 'ko', 'pt-BR': 'en', 'en-GB': 'en', 'DE_ch': 'de', eo: 'en', est: 'en', '': 'en' };
  for (const [tag, l] of Object.entries(found)) assert.equal(langOf(tag), l, tag);
});

test('a language that was chosen is kept, anything else means the one of the system', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'ru-RU' }, configurable: true });
  // As in store.ts, which node can't load by itself: the list it checks against comes from LANGS.
  assert.match(file('src/store.ts'), /lang: \['auto', \.\.\.LANGS\.map\(\(l\) => l\.id\)\]/);
  assert.match(file('src/store.ts'), /return \{ lang: 'auto',/);
  for (const l of IDS) { setLang(l); assert.equal(lang(), l); }
  for (const odd of ['auto', 'xx', '', 'undefined']) { setLang('ja'); setLang(odd); assert.equal(lang(), 'ru', odd); }
  // The setup hands over the same words.
  for (const f of ['installer/src-tauri/src/main.rs']) assert.deepEqual(/const LANGS: \[&str; 7\] = \[(.*)\];/.exec(file(f))[1].replaceAll('"', '').split(', '), IDS);
});

test('days, winds, dates and numbers in the way of each language', () => {
  const said = {};
  for (const l of IDS) { setLang(l); said[l] = [weekday('2026-12-24'), compass(45), dayMonth(1, 5), dayMonth(1, 5, true), num(2.5, 1), pct(60)]; }
  assert.deepEqual(said, {
    en: ['Thu', 'NE', '1/5', '01/05', '2.5', '60%'], de: ['Do', 'NO', '5.1.', '05.01.', '2,5', '60\u00a0%'], es: ['Jue', 'NE', '5/1', '05/01', '2,5', '60\u00a0%'],
    ru: ['Чт', 'СВ', '5.01', '05.01', '2,5', '60\u00a0%'], zh: ['周四', '东北', '1/5', '01/05', '2.5', '60%'], ja: ['木', '北東', '1/5', '01/05', '2.5', '60%'], ko: ['목', '북동', '1.5.', '01.05.', '2.5', '60%'],
  });
  for (const l of IDS) { setLang(l); assert.equal(new Set([0, 45, 90, 135, 180, 225, 270, 315].map(compass)).size, 8, l); }
});

test('every place to look out at has a name', () => {
  const ids = JSON.parse(file('design/project/tokens.json')).color.themes.filter((x) => !x.night).map((x) => x.id);
  assert.deepEqual(Object.keys(THEME_NAMES).sort(), [...ids].sort());
  for (const id of ids) for (const l of IDS) assert.ok(themeName(id, 'Seaside', '海辺', l)[0], `${l} ${id}`);
  assert.deepEqual(themeName('abyss', 'Seaside', '海辺', 'ja'), ['海辺', '']);
});
