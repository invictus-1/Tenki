// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// node --test scripts/blend.test.mjs   (Node 24 strips the TypeScript types on import)
import test from 'node:test';
import assert from 'node:assert/strict';
import { blend, agreement, nowIndex, current, ended, median, MODELS, isWet } from '../src/blend.ts';

// Builds a raw response: `per(modelIndex, hour)` returns that model's values for one hour, or null for "no data".
function raw(hours, per) {
  const hourly = { time: [] };
  for (let i = 0; i < hours; i++) {
    hourly.time.push(`2026-11-${String(10 + Math.floor(i / 24)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:00`);
    MODELS.forEach((m, mi) => {
      const v = per(mi, i);
      for (const [k, d] of Object.entries({ temperature_2m: null, apparent_temperature: null, precipitation_probability: null, precipitation: null, snowfall: null, weather_code: null, wind_direction_10m: null, wind_gusts_10m: null, is_day: i % 24 >= 6 && i % 24 < 17 ? 1 : 0 })) {
        (hourly[`${k}_${m.id}`] ??= []).push(v ? (v[k] ?? d) : k === 'is_day' ? d : null);
      }
    });
  }
  return { utc_offset_seconds: 32400, timezone: 'Asia/Tokyo', hourly, daily: { time: ['2026-11-10', '2026-11-11'], sunrise_ecmwf_ifs025: ['2026-11-10T06:11', '2026-11-11T06:12'], sunset_ecmwf_ifs025: ['2026-11-10T16:37', '2026-11-11T16:36'] } };
}

test('v3 preserves measured calm and missing gusts separately after a cache round trip', () => {
  const fc = blend(raw(24, (_, i) => ({ temperature_2m: 12, wind_gusts_10m: i === 1 ? null : 0 })), 0);
  const copy = JSON.parse(JSON.stringify(fc));
  assert.equal(copy.v, 3);
  assert.deepEqual(copy.hours.slice(0, 2).map(h => [h.gust, h.hasGust]), [[0, false], [0, true]]);
});

test('median ignores one wild model', () => {
  assert.equal(median([10, 10, 11, 10, 25]), 10);
  const fc = blend(raw(24, (m) => ({ temperature_2m: m === 1 ? 25 : 10, precipitation: 0, weather_code: 0 })), 0);
  assert.equal(fc.hours[0].temp, 10);
  const a = agreement(fc.hours);
  assert.deepEqual(a.outliers, [{ name: 'GFS', dev: 15 }]);
  assert.equal(a.agree, MODELS.length - 1);
});

test('models without data are left out, and the forecast stops when all run out', () => {
  const fc = blend(raw(48, (m, i) => (m >= 3 || i >= 30 ? null : { temperature_2m: 10 + m, precipitation: 0, weather_code: 3 })), 0);
  assert.equal(fc.hours.length, 30);
  assert.equal(fc.hours[0].temp, 11);
  assert.deepEqual(agreement(fc.hours).models, ['ECMWF', 'GFS', 'ICON']);
  assert.equal(fc.days.length, 1); // 6 hours of a second day are not a day
});

test('chance of rain mixes model probabilities with the share of models that rain', () => {
  // 5 of 10 models rain; those that report a probability say 80.
  const fc = blend(raw(24, (m) => ({ temperature_2m: 10, precipitation: m < 5 ? 1 : 0, precipitation_probability: m < 4 ? 80 : null, weather_code: m < 5 ? 61 : 3 })), 0);
  assert.equal(fc.hours[0].pop, 65); // (80 + 50) / 2
  assert.equal(fc.hours[0].precip, 0.5);
  assert.equal(fc.hours[0].kind, 'rain');
  assert.ok(isWet(fc.days[0].kind));
  assert.equal(agreement(fc.hours).level, 2); // an even split on rain
});

test('a wet majority code is dropped when hardly any model rains', () => {
  const fc = blend(raw(24, (m) => ({ temperature_2m: 10, precipitation: 0, precipitation_probability: 10, weather_code: m < 6 ? 51 : 3 })), 0);
  assert.equal(fc.hours[12].kind, 'cloudy');
});

test('full agreement is level 5; days carry lows, highs and sun times', () => {
  const fc = blend(raw(48, (_m, i) => ({ temperature_2m: 10 + (i % 24) / 2, precipitation: 0, precipitation_probability: 0, weather_code: 0 })), 0);
  assert.equal(agreement(fc.hours).level, 5);
  assert.equal(fc.days.length, 2);
  assert.deepEqual([fc.days[0].lo, fc.days[0].hi, fc.days[0].kind, fc.days[0].sunrise], [10, 21.5, 'clear-day', '2026-11-10T06:11']);
  assert.equal(fc.hours[2].kind, 'clear-night');
});

test('now is found in the place\'s own time zone and eased toward the next hour', () => {
  const fc = blend(raw(48, (_m, i) => ({ temperature_2m: i, precipitation: 0, weather_code: 0 })), 0);
  const now = Date.UTC(2026, 10, 10, 5, 30); // 14:30 in Tokyo
  assert.equal(nowIndex(fc, now), 14);
  assert.equal(current(fc, now).temp, 14.5);
});

test('a day splits its water into rain and snow', () => {
  // Hours 0-11: 1 mm of rain each. Hours 12-23: 0.7 cm of snow each (1 mm of water). Told in the row after each hour.
  const fc = blend(raw(24, (_m, i) => ({ temperature_2m: 1, precipitation: 1, snowfall: i < 13 ? 0 : 0.7, weather_code: i < 13 ? 61 : 71 })), 0);
  const d = fc.days[0];
  assert.deepEqual([d.precip, d.rain, d.snow], [24, 12, 8.4]);
});

test('wind direction averages around north', () => {
  const fc = blend(raw(1, (m) => ({ temperature_2m: 10, precipitation: 0, weather_code: 0, wind_direction_10m: m % 2 ? 350 : 10 })), 0);
  assert.equal(fc.hours[0].dir, 0);
});

test('a forecast ends with its last hour', () => {
  const fc = blend(raw(48, () => ({ temperature_2m: 1, precipitation: 0, weather_code: 0 })), 0);
  assert.equal(ended(fc, Date.UTC(2026, 10, 11, 14, 59)), false); // 23:59 on the last day in Tokyo
  assert.equal(ended(fc, Date.UTC(2026, 10, 11, 15, 1)), true);
});

test('polar night and midnight sun have no sunrise or sunset', () => {
  const r = raw(24, () => ({ temperature_2m: -20, precipitation: 0, weather_code: 0 }));
  r.daily = { time: ['2026-11-10'], sunrise_ecmwf_ifs025: ['2026-11-10T00:00'], sunset_ecmwf_ifs025: ['2026-11-10T00:00'] };
  const d = blend(r, 0).days[0];
  assert.deepEqual([d.sunrise, d.sunset], [null, null]);
});
