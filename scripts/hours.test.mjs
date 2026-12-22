// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// node --test scripts/hours.test.mjs   What an hour of Open-Meteo's answer means, and which hour it is at the place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blend, nowIndex, ended, current, placeTime, nextChange, MODELS } from '../src/blend.ts';

const HOUR = 3600000;
/** An answer as Open-Meteo sends it: every time written with the one offset of the moment it was asked. */
function answer({ from, hours, offset, tz, per = () => ({}), daily = {} }) {
  const hourly = { time: [] }, first = Date.parse(`${from}:00Z`);
  for (let i = 0; i < hours; i++) {
    hourly.time.push(new Date(first + i * HOUR).toISOString().slice(0, 16));
    MODELS.forEach((m, mi) => {
      const v = { temperature_2m: 10, precipitation: 0, weather_code: 3, is_day: 1, ...per(i, mi) };
      for (const [k, x] of Object.entries(v)) (hourly[`${k}_${m.id}`] ??= []).push(x);
    });
  }
  return { utc_offset_seconds: offset, timezone: tz, hourly, daily };
}
const day = (per, hours = 24) => blend(answer({ from: '2026-11-10T00:00', hours, offset: 32400, tz: 'Asia/Tokyo', per }), 0);

test('rain, its chance, snow and gusts belong to the hour before their row', () => {
  // Open-Meteo: "preceding hour". A shower from 14:00 to 15:00 stands in the row 15:00.
  const fc = day((i) => (i === 15 ? { precipitation: 1, precipitation_probability: 90, weather_code: 61, wind_gusts_10m: 70, snowfall: 0.2 } : { precipitation_probability: 0, wind_gusts_10m: 10, snowfall: 0 }));
  assert.deepEqual([13, 14, 15].map((i) => fc.hours[i].precip), [0, 1, 0]);
  assert.deepEqual([13, 14, 15].map((i) => fc.hours[i].pop), [0, 95, 0]);
  assert.deepEqual([13, 14, 15].map((i) => fc.hours[i].gust), [10, 70, 10]);
  assert.deepEqual([13, 14, 15].map((i) => fc.hours[i].snow), [0, 0.2, 0]);
  assert.deepEqual([13, 14, 15].map((i) => fc.hours[i].kind), ['cloudy', 'rain', 'cloudy']);
});

test('clouds, fog and temperature belong to their own row', () => {
  const fc = day((i) => ({ weather_code: i === 15 ? 45 : 0, temperature_2m: i }));
  assert.deepEqual([14, 15, 16].map((i) => fc.hours[i].kind), ['clear-day', 'fog', 'clear-day']);
  assert.equal(fc.hours[15].temp, 15);
});

test('the very last hour has no row after it and keeps its own', () => {
  const fc = day(() => ({ precipitation: 1, precipitation_probability: 80, weather_code: 61 }));
  assert.deepEqual([fc.hours.length, fc.hours[23].precip, fc.hours[23].kind], [24, 1, 'rain']);
});

test('after the clocks go forward, every hour has the place\'s real time', () => {
  // New York, 14 March 2027: 02:00 becomes 03:00. Asked the day before, everything comes with -5 hours.
  const fc = blend(answer({ from: '2027-03-13T00:00', hours: 72, offset: -18000, tz: 'America/New_York', per: (i) => ({ temperature_2m: i }),
    daily: { time: ['2027-03-13', '2027-03-14', '2027-03-15'], sunrise_ecmwf_ifs025: ['2027-03-13T06:12', '2027-03-14T06:10', '2027-03-15T06:09'], sunset_ecmwf_ifs025: ['2027-03-13T18:00', '2027-03-14T18:01', '2027-03-15T18:02'] } }), 0);
  assert.deepEqual(fc.hours.slice(24, 28).map((h) => h.time.slice(5)), ['03-14T00:00', '03-14T01:00', '03-14T03:00', '03-14T04:00']);
  assert.equal(fc.hours[37].time, '2027-03-14T14:00'); // sent as 13:00
  assert.deepEqual([fc.days[0].sunrise, fc.days[1].sunrise, fc.days[1].sunset], ['2027-03-13T06:12', '2027-03-14T07:10', '2027-03-14T19:01']);
  assert.deepEqual([fc.days[1].from, fc.days[1].to], [24, 47]); // a day of 23 hours
  const now = Date.UTC(2027, 2, 14, 18, 30); // 14:30 there
  assert.deepEqual([nowIndex(fc, now), fc.hours[nowIndex(fc, now)].time, placeTime(fc, now)], [37, '2027-03-14T14:00', '2027-03-14T14:30']);
  assert.equal(current(fc, now).temp, 37.5);
});

test('after the clocks go back, the hour that comes twice stands twice', () => {
  const fc = blend(answer({ from: '2026-10-24T00:00', hours: 72, offset: 7200, tz: 'Europe/Berlin' }), 0);
  assert.deepEqual(fc.hours.slice(25, 29).map((h) => h.time.slice(5)), ['10-25T01:00', '10-25T02:00', '10-25T02:00', '10-25T03:00']);
  assert.equal(nowIndex(fc, Date.UTC(2026, 9, 25, 1, 10)), 27); // the second 02:10
  assert.equal(fc.days[1].to - fc.days[1].from, 25);
});

test('a forecast ends an hour after its last row, whatever the clocks do', () => {
  const fc = blend(answer({ from: '2026-10-24T00:00', hours: 48, offset: 7200, tz: 'Europe/Berlin' }), 0);
  const start = Date.UTC(2026, 9, 23, 22);
  assert.deepEqual([ended(fc, start + 48 * HOUR - 1), ended(fc, start + 48 * HOUR)], [false, true]);
});

test('an unknown time zone, and a forecast saved by an older Tenki, go by their one offset', () => {
  const fc = blend(answer({ from: '2026-11-10T00:00', hours: 24, offset: 32400, tz: 'Nowhere/Land' }), 0);
  assert.equal(fc.hours[14].time, '2026-11-10T14:00');
  const old = JSON.parse(JSON.stringify(fc)); delete old.start;
  assert.equal(nowIndex(old, Date.UTC(2026, 10, 10, 5, 30)), 14);
  assert.equal(ended(old, Date.UTC(2026, 10, 10, 15, 1)), true);
});

test('a day of nothing but snow has no rain, however the models round', () => {
  // 8 models say 0.1 mm of water and 0.07 cm of snow, 2 say 0.2 mm and 0.14 cm.
  const fc = day((_i, m) => (m < 8 ? { precipitation: 0.1, snowfall: 0.07, weather_code: 71 } : { precipitation: 0.2, snowfall: 0.14, weather_code: 71 }));
  assert.equal(fc.days[0].rain, 0);
});

test('the next change is another kind of weather, not only the end of the rain', () => {
  const kinds = (list) => list.map((kind) => ({ kind }));
  assert.deepEqual(nextChange(kinds(['rain', 'rain', 'snow', 'snow', 'cloudy']), 0), { at: 2, dry: false });
  assert.deepEqual(nextChange(kinds(['rain', 'drizzle', 'rain', 'cloudy']), 0), { at: 3, dry: true }); // drizzle is no news in rain
  assert.deepEqual(nextChange(kinds(['drizzle', 'thunder', 'cloudy']), 0), { at: 1, dry: false });
  assert.deepEqual(nextChange(kinds(['cloudy', 'clear-day', 'rain']), 0), { at: 2, dry: false });
  assert.equal(nextChange(kinds(['cloudy', 'clear-day', 'fog']), 0), null);
  assert.equal(nextChange(kinds([...Array(13).fill('cloudy'), 'rain']), 0), null); // more than twelve hours away
});
