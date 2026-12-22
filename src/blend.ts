// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The forecast engine: turns one multi-model Open-Meteo response into a single blended forecast
// plus a measure of how much the models agree. Pure functions, no imports, so it runs under node --test.

export const MODELS = [
  { id: 'ecmwf_ifs025', name: 'ECMWF' },
  { id: 'gfs_seamless', name: 'GFS' },
  { id: 'icon_seamless', name: 'ICON' },
  { id: 'jma_seamless', name: 'JMA' },
  { id: 'gem_seamless', name: 'GEM' },
  { id: 'meteofrance_seamless', name: 'ARPEGE' },
  { id: 'ukmo_seamless', name: 'UKMO' },
  { id: 'cma_grapes_global', name: 'CMA' },
  { id: 'kma_seamless', name: 'KMA' },
  { id: 'bom_access_global', name: 'ACCESS' },
] as const;

export const HOURLY_VARS = [
  'temperature_2m', 'apparent_temperature', 'precipitation_probability', 'precipitation', 'weather_code',
  'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'relative_humidity_2m', 'dew_point_2m',
  'pressure_msl', 'uv_index', 'is_day', 'snowfall',
] as const;

/** Open-Meteo: 7 cm of fresh snow is about 10 mm of water. */
const SNOW_MM_PER_CM = 10 / 7;

export type Kind =
  | 'clear-day' | 'clear-night' | 'partly-day' | 'partly-night' | 'cloudy' | 'fog'
  | 'drizzle' | 'rain' | 'sleet' | 'snow' | 'thunder';
type Base = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'sleet' | 'snow' | 'thunder';

export interface Hour {
  time: string;       // place-local, "2026-11-10T14:00"
  temp: number;       // °C, median of models
  feels: number;
  pop: number;        // chance of precipitation, 0..100
  precip: number;     // mm of water (rain and melted snow), mean of models
  snow: number;       // cm of snowfall, mean of models
  kind: Kind;
  isDay: boolean;
  wind: number;       // km/h
  gust: number;
  hasGust?: boolean; // v3 caches written before this flag cannot tell an absent gust from zero
  dir: number;        // degrees
  hum: number;
  dew: number;
  pres: number;       // hPa
  uv: number | null;
  spread: number;     // ± °C between the models (half of the 10th..90th percentile range)
  has: number;        // bitmask: models with a temperature for this hour
  wet: number;        // bitmask: models with >= 0.1 mm this hour
  dev: (number | null)[]; // per model: its temperature minus the median
}

export interface Day {
  date: string;       // "2026-11-10"
  lo: number;
  hi: number;
  pop: number;
  precip: number;     // mm of water in all
  rain: number;       // mm of it that falls as rain
  snow: number;       // cm of snowfall
  kind: Kind;
  uv: number | null;
  sunrise: string | null;
  sunset: string | null;
  from: number;       // index range into hours
  to: number;
}

export interface Forecast {
  v: 3;
  fetchedAt: number;
  offset: number;     // utc offset of the place when it was asked, seconds
  tz: string;
  start?: number;     // the moment the first hour begins; the others follow hour by hour. Missing in older caches
  hours: Hour[];
  days: Day[];
}

export interface Agreement {
  level: 1 | 2 | 3 | 4 | 5;
  models: string[];   // names of the models that had data
  agree: number;      // models within 2° of the blend
  spread: number;     // mean ± °C
  rainFor: number;    // models that produce rain in the window
  outliers: { name: string; dev: number }[];
}

const WET: Base[] = ['drizzle', 'rain', 'sleet', 'snow', 'thunder'];

function baseOf(code: number): Base {
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 55) return 'drizzle';
  if (code === 56 || code === 57 || code === 66 || code === 67) return 'sleet';
  if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'cloudy';
}
const toKind = (b: Base, isDay: boolean): Kind => (b === 'clear' || b === 'partly' ? (`${b}-${isDay ? 'day' : 'night'}` as Kind) : b);
const toBase = (k: Kind): Base => k.replace(/-(day|night)$/, '') as Base;
export const isWet = (k: Kind): boolean => WET.includes(toBase(k));

const nums = (a: (number | null | undefined)[]): number[] => a.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
function quantile(sorted: number[], q: number): number {
  const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
}
export function median(a: number[]): number { return quantile([...a].sort((x, y) => x - y), 0.5); }
function circularMean(deg: number[]): number {
  const s = mean(deg.map((d) => Math.sin((d * Math.PI) / 180))), c = mean(deg.map((d) => Math.cos((d * Math.PI) / 180)));
  return (Math.round((Math.atan2(s, c) * 180) / Math.PI) + 360) % 360;
}
function mostCommon<T>(items: T[]): T | undefined {
  const count = new Map<T, number>();
  let best: T | undefined, n = 0;
  for (const it of items) {
    const c = (count.get(it) ?? 0) + 1;
    count.set(it, c);
    if (c > n) { n = c; best = it; } // ties keep the earlier item, i.e. the earlier model
  }
  return best;
}
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100; // hourly amounts keep two decimals so day totals add up

const HOUR = 3600000;
const stamp = (ms: number, offset: number): string => new Date(ms + offset * 1000).toISOString().slice(0, 16);
/** The utc offset of a time zone at a moment, in seconds. A zone this device doesn't know keeps the offset the answer came with. */
function offsetAt(tz: string, ms: number, fallback: number): number {
  try {
    const p: Record<string, number> = {};
    for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms)) p[x.type] = +x.value;
    const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return Number.isFinite(local) ? Math.round((local - Math.floor(ms / 1000) * 1000) / 1000) : fallback;
  } catch { return fallback; }
}

/** Blend a raw Open-Meteo response (requested with `models=` so every key carries a model suffix). */
export function blend(raw: any, fetchedAt: number): Forecast {
  const h = raw.hourly ?? {};
  const offset: number = raw.utc_offset_seconds ?? 0, tz: string = raw.timezone ?? 'UTC';
  // Open-Meteo writes every time with the offset of today, also those after the clocks change. Here each gets its own.
  const sent: string[] = h.time ?? [], moment = (time: string): number => Date.parse(`${time}:00Z`) - offset * 1000;
  const changes = sent.length > 0 && [sent[0], sent[sent.length - 1]].some((x) => offsetAt(tz, moment(x), offset) !== offset);
  const local = (time: string): string => (changes ? stamp(moment(time), offsetAt(tz, moment(time), offset)) : time);
  const times = sent.map(local);
  const col = (v: string, i: number): (number | null)[] => MODELS.map((m) => h[`${v}_${m.id}`]?.[i] ?? null);
  const med = (v: string, i: number): number | null => { const a = nums(col(v, i)); return a.length ? median(a) : null; };

  /** Rain, snow, their chance and gusts are told for the hour before their row, so an hour finds its own in the next one. */
  const after = (v: string, i: number): (number | null)[] => { const a = col(v, i + 1); return nums(a).length || i + 1 < times.length ? a : col(v, i); };

  const hours: Hour[] = [], rains: number[] = []; // mm of an hour that fall as rain, not rounded: small errors would add up over a day
  for (let i = 0; i < times.length; i++) {
    const temps = col('temperature_2m', i);
    const t = nums(temps);
    if (!t.length) break; // past every model's horizon
    const sorted = [...t].sort((a, b) => a - b);
    const tMed = quantile(sorted, 0.5);
    const spread = t.length >= 3 ? (quantile(sorted, 0.9) - quantile(sorted, 0.1)) / 2 : (sorted[sorted.length - 1] - sorted[0]) / 2;

    const amounts = after('precipitation', i);
    const a = nums(amounts);
    let has = 0, wet = 0;
    temps.forEach((v, m) => { if (v !== null) has |= 1 << m; });
    amounts.forEach((v, m) => { if (v !== null && v >= 0.1) wet |= 1 << m; });
    const vote = a.length ? (a.filter((v) => v >= 0.1).length / a.length) * 100 : 0;
    const probs = nums(after('precipitation_probability', i));
    // Half the models' own (ensemble-based) probabilities, half the share of models that actually produce rain.
    const pop = Math.round(probs.length ? (mean(probs) + vote) / 2 : vote);

    const isDay = (nums(col('is_day', i))[0] ?? 1) === 1;
    // The code of a row means its own moment for clouds and fog, but the hour before for anything that falls.
    const codes = col('weather_code', i), next = after('weather_code', i);
    const bases = codes.flatMap((c, m): Base[] => {
      const own = c === null ? null : baseOf(c), then = next[m] === null ? null : baseOf(next[m]!);
      const b = then && WET.includes(then) ? then : own && !WET.includes(own) ? own : then ?? own;
      return b ? [b] : [];
    });
    let base = mostCommon(bases) ?? 'cloudy';
    const wetBases = bases.filter((b) => WET.includes(b));
    if (WET.includes(base) && pop < 25) base = 'cloudy';
    else if (!WET.includes(base) && pop >= 60 && wetBases.length) base = mostCommon(wetBases)!;

    const dirs = nums(col('wind_direction_10m', i));
    const gusts = nums(after('wind_gusts_10m', i)), gust = gusts.length ? median(gusts) : null;
    const flakes = nums(after('snowfall', i)), water = a.length ? mean(a) : 0, snow = flakes.length ? mean(flakes) : 0;
    rains.push(Math.max(0, water - snow * SNOW_MM_PER_CM));
    hours.push({
      time: times[i], temp: r1(tMed), feels: r1(med('apparent_temperature', i) ?? tMed), pop, precip: r2(water), snow: r2(snow),
      kind: toKind(base, isDay), isDay,
      wind: Math.round(med('wind_speed_10m', i) ?? 0), gust: Math.round(gust ?? 0), hasGust: gust !== null, dir: dirs.length ? circularMean(dirs) : 0,
      hum: Math.round(med('relative_humidity_2m', i) ?? 0), dew: r1(med('dew_point_2m', i) ?? 0), pres: Math.round(med('pressure_msl', i) ?? 0),
      uv: med('uv_index', i), spread: r1(spread), has, wet, dev: temps.map((v) => (v === null ? null : r1(v - tMed))),
    });
  }

  const d = raw.daily ?? {};
  /** Sunrise and sunset of a day, or nothing when the sun stays up or down all day (Open-Meteo then says midnight for both). */
  const sun = (i: number): [string | null, string | null] => {
    for (const m of MODELS) {
      const up = d[`sunrise_${m.id}`]?.[i], down = d[`sunset_${m.id}`]?.[i];
      if (up && down) return up.slice(11) === down.slice(11) ? [null, null] : [local(up), local(down)];
    }
    return [null, null];
  };
  const days: Day[] = [];
  for (let from = 0; from < hours.length;) {
    const date = hours[from].time.slice(0, 10);
    let to = from;
    while (to < hours.length && hours[to].time.startsWith(date)) to++;
    const hs = hours.slice(from, to);
    if (hs.length >= 12 || !days.length) {
      const di = (d.time ?? []).indexOf(date);
      const uvs = nums(hs.map((x) => x.uv)), [sunrise, sunset] = di >= 0 ? sun(di) : [null, null];
      days.push({
        date, lo: Math.min(...hs.map((x) => x.temp)), hi: Math.max(...hs.map((x) => x.temp)),
        pop: Math.max(...hs.map((x) => x.pop)), precip: r1(hs.reduce((s, x) => s + x.precip, 0)),
        rain: r1(rains.slice(from, to).reduce((s, x) => s + x, 0)),
        snow: r1(hs.reduce((s, x) => s + x.snow, 0)), kind: dayKind(hs),
        uv: uvs.length ? Math.max(...uvs) : null, sunrise, sunset, from, to,
      });
    }
    from = to;
  }
  return { v: 3, fetchedAt, offset, tz, start: sent.length ? moment(sent[0]) : fetchedAt, hours, days };
}

/** One condition for a whole day, judged on its daylight hours. */
function dayKind(hs: Hour[]): Kind {
  const light = hs.filter((x) => x.isDay);
  const use = light.length ? light : hs;
  const bases = use.map((x) => toBase(x.kind));
  const wet = bases.filter((b) => WET.includes(b));
  if (wet.filter((b) => b === 'thunder').length >= 2) return 'thunder';
  if (wet.length >= 3 || (wet.length && use.reduce((s, x) => s + x.precip, 0) >= 1)) return toKind(mostCommon(wet)!, true);
  return toKind(mostCommon(bases.filter((b) => !WET.includes(b))) ?? 'cloudy', true);
}

/** How closely the models agree over a run of hours. */
export function agreement(hs: Hour[]): Agreement {
  const idx = MODELS.map((_, m) => m).filter((m) => hs.filter((x) => x.has & (1 << m)).length >= hs.length / 2);
  const spread = hs.length ? mean(hs.map((x) => x.spread)) : 0;
  const devs = idx.map((m) => ({ name: MODELS[m].name as string, dev: mean(nums(hs.map((x) => x.dev[m]))) }));
  const rainFor = idx.filter((m) => hs.some((x) => x.wet & (1 << m))).length;
  const minority = idx.length ? Math.min(rainFor, idx.length - rainFor) / idx.length : 0;
  const tempLevel = spread <= 1 ? 5 : spread <= 2 ? 4 : spread <= 3 ? 3 : spread <= 5 ? 2 : 1;
  const rainLevel = minority === 0 ? 5 : minority <= 0.2 ? 4 : minority <= 0.35 ? 3 : 2;
  return {
    level: (idx.length < 2 ? Math.min(3, tempLevel) : Math.min(tempLevel, rainLevel)) as Agreement['level'],
    models: idx.map((m) => MODELS[m].name), agree: devs.filter((x) => Math.abs(x.dev) <= 2).length, spread: r1(spread), rainFor,
    outliers: devs.filter((x) => Math.abs(x.dev) > 2).sort((a, b) => Math.abs(b.dev) - Math.abs(a.dev)).slice(0, 2).map((x) => ({ name: x.name, dev: r1(x.dev) })),
  };
}

/** The moment the first hour begins. Older caches have only its text and the one offset. */
const startOf = (fc: Forecast): number => fc.start ?? Date.parse(`${fc.hours[0].time}:00Z`) - fc.offset * 1000;
/** The moment an hour begins. */
export const hourAt = (fc: Forecast, i: number): number => startOf(fc) + i * HOUR;
/** The time at the place, "2026-11-10T14:30". */
export const placeTime = (fc: Forecast, now: number): string => stamp(now, offsetAt(fc.tz, now, fc.offset));

/** True once the forecast's last hour has passed: it says nothing about the weather now. */
export const ended = (fc: Forecast, now: number): boolean => now >= hourAt(fc, fc.hours.length);

/** Index of the hour that contains `now`. */
export function nowIndex(fc: Forecast, now: number): number {
  const i = Math.floor((now - startOf(fc)) / HOUR);
  return i < 0 || i >= fc.hours.length ? 0 : i;
}
/** How much of the hour that contains `now` has passed, 0..1. */
export const hourPart = (fc: Forecast, now: number): number => ((((now - startOf(fc)) % HOUR) + HOUR) % HOUR) / HOUR;

/** Current conditions: this hour's values with temperature eased toward the next hour. */
export function current(fc: Forecast, now: number): Hour {
  const i = nowIndex(fc, now), a = fc.hours[i], b = fc.hours[i + 1];
  if (!b) return a;
  const f = hourPart(fc, now);
  return { ...a, temp: r1(a.temp + (b.temp - a.temp) * f), feels: r1(a.feels + (b.feels - a.feels) * f) };
}

/** When the weather next turns within twelve hours: into something that falls, into another kind of it, or dry. */
export function nextChange(hours: Pick<Hour, 'kind'>[], i: number): { at: number; dry: boolean } | null {
  // Drizzle and rain take turns all day long; that is no news.
  const what = (k: Kind): string => (!isWet(k) ? 'dry' : k === 'drizzle' ? 'rain' : k);
  const own = what(hours[i].kind);
  for (let j = i + 1; j < Math.min(i + 13, hours.length); j++) if (what(hours[j].kind) !== own) return { at: j, dry: !isWet(hours[j].kind) };
  return null;
}
