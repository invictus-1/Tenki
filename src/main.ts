// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Tenki: the whole interface. Plain DOM, rendered from state as HTML strings; one delegated click handler.
import '@fontsource/saira/latin-300.css';
import '@fontsource/saira/latin-500.css';
import '@fontsource/saira/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import '@fontsource/ibm-plex-sans/cyrillic-400.css';
import '@fontsource/ibm-plex-sans/cyrillic-500.css';
import '@fontsource/ibm-plex-sans/cyrillic-600.css';
import '@fontsource/ibm-plex-mono/cyrillic-500.css';
import '@fontsource/ibm-plex-mono/cyrillic-600.css';
import '@fontsource/dotgothic16/latin-400.css';
import '@fontsource/shippori-mincho/latin-500.css';
import './ds/tokens.css';
import './ds/bundle.css';
import './view.css';
import './app.css';
import './ds/bundle.js';
import themes from './ds/themes.json';
import { version as VERSION } from '../package.json';
import { STRONG, WINDY, peakGust, windScale } from './wind';
import { agreement, current, ended, hourAt, hourPart, nextChange, nowIndex, placeTime, MODELS, type Day, type Forecast, type Hour, type Kind } from './blend';
import { fetchForecast, FetchError, locate, searchPlaces, type FailKind, type Trip } from './api';
import { compass, dayMonth, lang, LANGS, num, pct, setLang, t, tag, weekday } from './i18n';
import type { SceneState } from './scene';
import { problemWords } from './problem-words';
import { themeName } from './theme-names';
import { clearProblems, endedBadly, noteProblem, readProblems, recordProblems, watchPage, type Problem, type ProblemLog } from './problems';
import { LANDS } from './scenes';
import { createView, thumb } from './view';
import { ambient } from './ambient';
import {
  addLog, dropForecast, dropOldLog, loadActive, loadForecast, loadLog, loadPlaces, loadSettings, saveActive, saveForecast, savePlaces, saveSettings,
  type Place, type Settings,
} from './store';

const STALE_MS = 20 * 60 * 1000;
const OTHERS_MS = 3 * 60 * 60 * 1000; // the saved places that are not open

watchPage();
addEventListener('tenki-no-scene', () => { if (settings.sky !== 'off') noteProblem('scene'); });
dropOldLog();

// ---------- state ----------
let settings: Settings = loadSettings();
let places: Place[] = loadPlaces();
let activeId: string | null = loadActive();
let status: 'idle' | 'loading' | 'error' = 'idle';
let openDay: string | null = null;
type Sheet = 'places' | 'settings' | 'problems' | null;
let sheet: Sheet = null;
let results: Place[] = [];
const cache = new Map<string, Forecast | null>();
const THEMES = (themes as { id: string; name: string; night?: string }[]).filter((x) => !x.night);
const NIGHTS = new Set((themes as { night?: string }[]).map((x) => x.night)); // the light places that have colours for the night
// Settings can preview any weather at any hour; null means "live".
const demo: { base: string | null; hour: number | null } = { base: null, hour: null };
const BASES = ['clear', 'partly', 'cloudy', 'fog', 'drizzle', 'rain', 'sleet', 'snow', 'thunder'];
const ANDROID = /Android/i.test(navigator.userAgent);
if (ANDROID) document.documentElement.classList.add('android');
if ('__TAURI_INTERNALS__' in window && !ANDROID) document.documentElement.classList.add('desktop');
const view = createView(document.getElementById('view')!);
if (import.meta.env.DEV) (window as unknown as { __view: typeof view }).__view = view; // lets pictures jump to a state
// The Windows shell: tray icon with the temperature, start with Windows. Absent in a browser and on Android.
const DESKTOP = '__TAURI_INTERNALS__' in window && !/Android/i.test(navigator.userAgent);
let autostart: boolean | null = null;
/** "Check for updates" in Settings (Windows only): where it stands, drawn into #upd. */
type Upd = { s: 'idle' | 'checking' | 'getting' | 'starting' } | { s: 'done'; latest: string; current: string; newer: boolean; page: string } | { s: 'error'; why: string };
let upd: Upd = { s: 'idle' }, updDone = 0, updLast: Extract<Upd, { s: 'done' }> | null = null;

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const active = (): Place | undefined => places.find((p) => p.id === activeId) ?? places[0];
function forecastOf(id: string): Forecast | null {
  if (!cache.has(id)) cache.set(id, loadForecast(id));
  const fc = cache.get(id) ?? null;
  return fc && !ended(fc, Date.now()) ? fc : null;
}

// ---------- formatting ----------
const deg = (c: number): string => `${Math.round(settings.temp === 'f' ? (c * 9) / 5 + 32 : c)}°`;
/** A difference between temperatures, in the chosen unit. */
const gap = (c: number): number => (settings.temp === 'f' ? (c * 9) / 5 : c);
const WIND = { kmh: 1, ms: 1 / 3.6, mph: 0.621371 } as const;
const wind = (kmh: number): number => Math.round(kmh * WIND[settings.wind]);
const windUnit = (): string => t(`u.${settings.wind}`);
/** Gusts for the graphs: a forecast without them must not draw a line below the wind. */
const gustOf = (h: Hour): number => Math.max(h.wind, h.gust);
const gustText = (hs: Hour[]): string => {
  const peak = peakGust(hs);
  return t('gusts', { v: peak === null ? '—' : wind(peak) });
};
/** The scale beside a wind graph, in the chosen unit, and the height of a speed (km/h) between `bottom` and `top`. */
function windAxis(hs: Hour[], top: number, bottom: number): { marks: [number, number][]; y: (kmh: number) => number } {
  const f = WIND[settings.wind], s = windScale(Math.max(...hs.map(gustOf)) * f, 25 * f);
  const y = (kmh: number): number => bottom - ((kmh * f) / s.top) * (bottom - top);
  return { marks: s.marks.map((m) => [m, y(m / f)]), y };
}
/** Calm is grey, from WINDY on it turns yellow, from STRONG on red: the colour belongs to the speed, not to the graph. */
const windColors = (id: string, y: (kmh: number) => number): string => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${y(0).toFixed(1)}" y2="${y(100).toFixed(1)}"><stop offset=".14" stop-color="var(--ink-muted)"/><stop offset="${WINDY / 100}" stop-color="var(--sun)"/><stop offset="${STRONG / 100}" stop-color="var(--alert)"/></linearGradient>`;
const GUST = '<svg class="wind-ic" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 4.500h6a1.700 1.700 0 1 0-1.600-2.300M1 7.500h8.500a1.700 1.700 0 1 1-1.600 2.300"/></svg>';
const hhmm = (time: string): string => time.slice(11, 16);
const pop5 = (p: number): number => Math.round(p / 5) * 5;

// ---------- rain and snow amounts ----------
/** An amount as [number, unit]: rain in mm or in, snow in cm or in. Tiny but real amounts read "<0.01 in", never "0.00". */
function amtParts(v: number, what: 'rain' | 'snow'): [string, string] {
  if (settings.precip === 'in') {
    const inch = v / (what === 'rain' ? 25.4 : 2.54), dp = what === 'rain' ? 2 : 1, min = 10 ** -dp;
    return [v > 0 && inch < min ? `<${num(min, dp)}` : num(inch, dp), t('u.in')];
  }
  return [v >= 10 ? String(Math.round(v)) : num(v, 1), t(what === 'rain' ? 'u.mm' : 'u.cm')];
}
const amt = (v: number, what: 'rain' | 'snow'): string => amtParts(v, what).join(' ');
const DROP = '<svg class="amt-ic amt-ic--rain" viewBox="0 0 10 12" aria-hidden="true"><path d="M5 .6C6.9 3.5 9 5.7 9 7.9a4 4 0 0 1-8 0C1 5.7 3.1 3.5 5 .6Z"/></svg>';
const FLAKE = '<svg class="amt-ic amt-ic--snow" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1v10M1.7 3.5l8.6 5M1.7 8.5l8.6-5"/></svg>';
/** A day's rain and snow, each with its mark; only what actually falls (0.1 mm or 0.1 cm and up). */
const wetParts = (d: Day): string[] => [
  d.rain >= 0.1 ? `${DROP}${amt(d.rain, 'rain')}` : '',
  d.snow >= 0.1 ? `${FLAKE}${amt(d.snow, 'snow')}` : '',
].filter(Boolean);
const kindName = (k: Kind): string => t(`k.${k.replace(/-(day|night)$/, '')}`);
const placeName = (p: Place): string => (p.here ? t('currentLocation') : p.name);
const clock = (ms: number): string => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** The time, with the date in front when it was not today. */
const since = (ms: number): string => { const d = new Date(ms); return d.toDateString() === new Date().toDateString() ? clock(ms) : `${dayMonth(d.getMonth() + 1, d.getDate())} ${clock(ms)}`; };
const scene = (k: Kind, size: number, still = true, label?: string): string => window.Tenki.scene(k, { size, still, label });

const icon = (d: string): string => `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
const I = {
  menu: icon('<path d="M3 5h14M3 10h14M3 15h14"/>'),
  refresh: icon('<path d="M16.5 10a6.5 6.5 0 1 1-2-4.7M16.5 3v4h-4"/>'),
  sliders: icon('<path d="M3 6h7m5 0h2M3 14h2m5 0h7"/><circle cx="12.5" cy="6" r="2.2"/><circle cx="7.5" cy="14" r="2.2"/>'),
  plus: icon('<path d="M10 4v12M4 10h12"/>'),
  x: icon('<path d="M5 5l10 10M15 5L5 15"/>'),
  search: icon('<circle cx="9" cy="9" r="5.5"/><path d="m13.5 13.5 3.5 3.5"/>'),
  min: icon('<path d="M5 10h10"/>'),
  max: icon('<rect x="5.500" y="5.500" width="9" height="9" rx="1"/>'),
  pin: icon('<path d="M10 17.500C6.500 13.500 4.500 11 4.500 8a5.500 5.500 0 0 1 11 0c0 3-2 5.500-5.500 9.500Z"/><circle cx="10" cy="8" r="1.800"/>'),
  locate: icon('<path d="M10 2v3m0 10v3M2 10h3m10 0h3"/><circle cx="10" cy="10" r="4"/>'),
};
/** The Blue umbrella mark, drawn in the current theme's colours. */
const logo = (size: number): string => `<svg class="logo" width="${size}" height="${size}" viewBox="2 5 60 54" aria-hidden="true"><path class="logo-canopy" d="M4 37C8 7 55 7 60 37Q50 30 41 37Q32 30 23 37Q14 30 4 37"/><path class="logo-panel" d="M22 37Q23 18 32 14Q41 18 42 37Q32 30 22 37"/><path class="logo-handle" d="M32 13V48C32 57 20 57 20 49"/><circle class="logo-knob" cx="32" cy="11" r="3"/></svg>`;
const WARN ='<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" d="M10 1.5 19 17.5H1zM9 7v5h2V7zm0 6.5v2h2v-2z"/></svg>';

// ---------- pieces ----------
function summary(fc: Forecast, i: number): string {
  const c = kindName(fc.hours[i].kind), next = nextChange(fc.hours, i);
  if (!next) return c;
  const h = fc.hours[next.at];
  const w = kindName(h.kind); // in the middle of a line, where only German nouns keep their capital
  return next.dry ? t('until', { c, t: hhmm(h.time) }) : t('from', { c, w: lang() === 'de' ? w : w.toLowerCase(), t: hhmm(h.time) });
}

const clockAt = (fc: Forecast): string => hhmm(placeTime(fc, Date.now()));

function agreementLine(hs: Hour[]): { a: ReturnType<typeof agreement>; head: string } {
  const a = agreement(hs);
  return { a, head: `${t(`lv.${a.level}`)} · ${t('nOfM', { a: a.agree, n: a.models.length })}` };
}

function confidence(hs: Hour[]): string {
  const { a, head } = agreementLine(hs);
  const out = new Set(a.outliers.map((o) => o.name));
  const chips = a.models.filter((m) => !out.has(m)).map((m) => `<span class="tk-chip">${m}</span>`).join('') +
    a.outliers.map((o) => `<span class="tk-chip tk-chip--out">${o.name} ${o.dev > 0 ? '+' : '−'}${Math.abs(Math.round(gap(o.dev)))}°</span>`).join('');
  return `<section class="tk-card tk-conf" aria-label="${esc(`${t('agreement')}: ${head}`)}">
    <div class="tk-conf__head"><span class="label">${t('agreement')}</span><span class="label">${head}</span></div>
    <div class="tk-conf__bar" aria-hidden="true">${[1, 2, 3, 4, 5].map((n) => `<i${n <= a.level ? ' class="on"' : ''}></i>`).join('')}</div>
    <div class="caption tk-muted">${t('tempWithin', { v: num(gap(a.spread), 1) })} · ${t('rainIn', { a: a.rainFor, n: a.models.length })}</div>
    <div class="tk-conf__models data-sm">${chips}</div>
  </section>`;
}

/** A run of hours as a chart: the blended temperature, the spread between models around it, and the chance of rain. */
function chart(hs: Hour[], title: string): string {
  const n = hs.length, every = n > 30 ? 6 : 3;
  if (n < 12) return '';
  const W = 480, H = 120, top = 8, bottom = 30;
  const lo = Math.min(...hs.map((h) => h.temp - h.spread)), hi = Math.max(...hs.map((h) => h.temp + h.spread));
  const x = (j: number): string => ((j / (n - 1)) * W).toFixed(1);
  const y = (v: number): string => (top + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - top - bottom)).toFixed(1);
  const line = hs.map((h, j) => `${j ? 'L' : 'M'}${x(j)} ${y(h.temp)}`).join('');
  const band = hs.map((h, j) => `${j ? 'L' : 'M'}${x(j)} ${y(h.temp + h.spread)}`).join('') + hs.map((_h, j) => `L${x(n - 1 - j)} ${y(hs[n - 1 - j].temp - hs[n - 1 - j].spread)}`).join('') + 'Z';
  const bw = W / n;
  const bars = hs.map((h, j) => (h.pop >= 5 ? `<rect x="${(j * bw + 1).toFixed(1)}" y="${(H - (h.pop / 100) * 24).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${((h.pop / 100) * 24).toFixed(1)}"/>` : '')).join('');
  const ticks = hs.map((h, j) => (j && j < n - 1 && +h.time.slice(11, 13) % every === 0 ? `<span style="left:${((j / (n - 1)) * 100).toFixed(1)}%">${h.time.slice(11, 13)}</span>` : '')).join('');
  return `<section class="chart">
    <div class="tk-conf__head"><span class="label">${title}</span><span class="data tk-muted">${deg(lo)} – ${deg(hi)}</span></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(title)}"><g class="chart-rain">${bars}</g><path class="chart-band" d="${band}"/><path class="chart-line" d="${line}"/></svg>
    <div class="chart-ticks data-sm tk-muted">${ticks}</div>
  </section>`;
}

/** A day's wind and gusts, with the speeds at the side. */
function windChart(hs: Hour[]): string {
  const n = hs.length;
  if (n < 12) return '';
  const W = 480, H = 120, { marks, y } = windAxis(hs, 8, H - 2);
  const line = (v: (h: Hour) => number): string => hs.map((h, j) => `${j ? 'L' : 'M'}${((j / (n - 1)) * W).toFixed(1)} ${y(v(h)).toFixed(1)}`).join('');
  const most = wind(Math.max(...hs.map((h) => h.wind))), gust = gustText(hs);
  const ticks = hs.map((h, j) => (j && j < n - 1 && +h.time.slice(11, 13) % 3 === 0 ? `<span style="left:${((j / (n - 1)) * 100).toFixed(1)}%">${h.time.slice(11, 13)}</span>` : '')).join('');
  return `<section class="chart">
    <div class="tk-conf__head"><span class="label">${t('wind')}</span><span class="data tk-muted">${most} ${windUnit()} · ${gust}</span></div>
    <div class="wind-plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(`${t('wind')} ${most} ${windUnit()}, ${gust}`)}"><defs>${windColors('gale-day', y)}</defs>${marks.map(([, my]) => `<path class="wind-mark" d="M0 ${my.toFixed(1)}H${W}"/>`).join('')}<path class="wind-fill" fill="url(#gale-day)" d="${line((h) => h.wind)}L${W} ${y(0)}L0 ${y(0)}Z"/><path class="wind-gust" d="${line(gustOf)}"/><path class="wind-line" stroke="url(#gale-day)" d="${line((h) => h.wind)}"/></svg>${marks.map(([v, my]) => `<span class="wind-at data-sm" aria-hidden="true" style="top:${((my / H) * 88).toFixed(1)}px">${v}</span>`).join('')}
    <div class="chart-ticks data-sm tk-muted">${ticks}</div></div>
  </section>`;
}

const uvLevel = (v: number): string => t(`uv.${v < 3 ? 0 : v < 6 ? 1 : v < 8 ? 2 : v < 11 ? 3 : 4}`);
const minutes = (time: string): number => +time.slice(11, 13) * 60 + +time.slice(14, 16);

/** Sunrise and sunset in minutes. In a northern summer the sun can set after midnight: that counts on past 1440. */
const daylight = (d: Day): [number, number] => { const a = minutes(d.sunrise!), b = minutes(d.sunset!); return [a, b < a ? b + 1440 : b]; };
/** A minute of the day on the same scale: just after midnight can still belong to yesterday's light. */
const inLight = (m: number, [a, b]: [number, number]): number => (m < a && m + 1440 <= b ? m + 1440 : m);

/** Everything known about one day: the numbers behind the row, a chart and its hours. */
function dayDetail(fc: Forecast, d: Day): string {
  const hs = fc.hours.slice(d.from, d.to);
  const feels = hs.map((h) => h.feels), windiest = hs.reduce((a, b) => (b.wind > a.wind ? b : a));
  const stat = (label: string, value: string, sub = ''): string => `<div class="stat"><dt class="data-sm tk-muted">${label}</dt><dd class="label">${value}</dd>${sub ? `<dd class="caption tk-muted">${sub}</dd>` : ''}</div>`;
  const [up, down] = d.sunrise && d.sunset ? daylight(d) : [0, 0], light = down - up;
  const stats = [
    stat(t('feelsLabel'), `${deg(Math.min(...feels))} – ${deg(Math.max(...feels))}`),
    stat(t('precip'), wetParts(d).join(' ') || amt(0, 'rain'), t('chance', { v: pct(pop5(d.pop)) })),
    stat(t('wind'), `${wind(windiest.wind)} ${windUnit()} ${compass(windiest.dir)}`, gustText(hs)),
    stat(t('humidity'), pct(Math.round(hs.reduce((s, h) => s + h.hum, 0) / hs.length)), t('dew', { v: deg(hs.reduce((s, h) => s + h.dew, 0) / hs.length) })),
    d.uv != null ? stat(t('uv'), String(Math.round(d.uv)), uvLevel(d.uv)) : '',
    d.sunrise && d.sunset ? stat(t('daylight'), `${hhmm(d.sunrise)} – ${hhmm(d.sunset)}`, t('dur', { h: Math.floor(light / 60), m: light % 60 })) : '',
    stat(t('agreement'), t(`lv.${agreement(hs).level}`), t('nOfM', { a: agreement(hs).agree, n: agreement(hs).models.length })),
  ].join('');
  return `<div class="day-detail">
    <p class="heading">${kindName(d.kind)}</p>
    <dl class="stats">${stats}</dl>
    ${chart(hs, t('dayChart'))}
    ${windChart(hs)}
  </div>`;
}

// ---------- the hour ribbon ----------
// Every hour of the forecast as one flowing line: temperature, the spread between the models around it, the chance of
// rain, night and day, and below it the wind with its own scale. Sliding along it moves the whole app to that hour.
const HW = 50, RT = 66, RB = 142, RH = 178; // an hour's width, the curve's top and bottom, the height
const WT = RH + 20, WB = WT + 64, TH = WB + 20; // the wind's top and bottom under it, and the height of both with the speeds below
let ribbonY: (j: number) => number = () => RB, ribbonW: (j: number) => number = () => WB; // the curves' heights at hour j (fractions allowed), for the marker

function ribbon(fc: Forecast, i: number): string {
  const hs = fc.hours.slice(i), n = hs.length, W = n * HW;
  const lo = Math.min(...hs.map((h) => h.temp)), hi = Math.max(...hs.map((h) => h.temp));
  const x = (j: number): number => j * HW + HW / 2, yOf = (c: number): number => RB - ((c - lo) / Math.max(4, hi - lo)) * (RB - RT);
  const between = (v: (h: Hour) => number) => (j: number): number => { const a = Math.min(n - 1, Math.max(0, Math.floor(j))), b = Math.min(n - 1, a + 1), f = j - a; return v(hs[a]) + (v(hs[b]) - v(hs[a])) * f * f * (3 - 2 * f); };
  const air = windAxis(hs, WT, WB);
  ribbonY = between((h) => yOf(h.temp)); ribbonW = between((h) => air.y(h.wind));
  /** A smooth line through the points. */
  const curve = (p: [number, number][]): string => p.map(([px, py], j) => (j ? `C${px - HW / 2},${p[j - 1][1].toFixed(1)} ${px - HW / 2},${py.toFixed(1)} ${px},${py.toFixed(1)}` : `M${px},${py.toFixed(1)}`)).join('');
  const pts = hs.map((h, j): [number, number] => [x(j), yOf(h.temp)]);
  const up = hs.map((h, j): [number, number] => [x(j), Math.max(50, yOf(h.temp + h.spread))]), down = hs.map((h, j): [number, number] => [x(j), Math.min(162, yOf(h.temp - h.spread))]);
  const band = `${curve(up)}${down.reverse().map(([px, py]) => `L${px},${py.toFixed(1)}`).join('')}Z`;
  let nights = '', marks = '', cells = '', from = -1;
  hs.forEach((h, j) => {
    if (!h.isDay && from < 0) from = j;
    if ((h.isDay || j === n - 1) && from >= 0) { nights += `<rect x="${from * HW}" width="${(j - from) * HW}" height="${TH}"/>`; from = -1; }
    const date = h.time.slice(0, 10), day = fc.days.find((d) => d.date === date), p = pop5(h.pop), first = j > 0 && date !== hs[j - 1].time.slice(0, 10); // in some places the clocks change at midnight, and 00:00 is missing
    if (first) marks += `<line class="rb-day" x1="${j * HW}" x2="${j * HW}" y2="${TH}"/>`;
    for (const [s, rise] of [[day?.sunrise, true], [day?.sunset, false]] as const) {
      if (!s || s.slice(0, 13) !== h.time.slice(0, 13) || (j === 0 && s.slice(14, 16) < clockAt(fc).slice(3))) continue;
      marks += `<g class="rb-sun" transform="translate(${(x(j) + (minutes(s) % 60) * (HW / 60)).toFixed(1)} 0)"><line y1="50" y2="${RH - 34}"/><path d="${rise ? 'M-5,0a5,5 0 0 1 10,0zM0,-8v-4M-7.500,-5.500l-2.500,-2.500M7.500,-5.500l2.500,-2.500' : 'M-5,0a5,5 0 0 1 10,0zM0,-13v5M-2.800,-10.500l2.800,2.800 2.800,-2.800'}" transform="translate(0 ${RH - 18})"/></g>`;
    }
    const label = first ? `<b class="label" data-day="${date}">${weekday(date)}</b>` : `<span class="${j ? 'data-sm' : 'caption'}">${j ? h.time.slice(11, 13) : t('now')}</span>`;
    cells += `<div class="rb-hour">${label}${scene(h.kind, 26)}<span class="data" style="top:${(yOf(h.temp) - 23).toFixed(0)}px">${deg(h.temp)}</span>${p >= 10 ? `<span class="data-sm rb-pop">${pct(p)}</span>` : ''}<span class="data-sm rb-blow" style="top:${WB + 4}px"><svg viewBox="0 0 12 12" aria-hidden="true" style="transform:rotate(${(h.dir + 180) % 360}deg)"><path d="M6 11V1.500M2.300 5.200 6 1.500l3.700 3.700"/></svg>${wind(h.wind)}</span></div>`;
  });
  const bars = hs.map((h, j) => (h.pop >= 8 ? `<rect x="${x(j) - 15}" y="${(RH - 16 - h.pop * 0.3).toFixed(1)}" width="30" height="${(h.pop * 0.3).toFixed(1)}" rx="3"/>` : '')).join('');
  const blow = curve(hs.map((h, j): [number, number] => [x(j), air.y(h.wind)])), gusts = curve(hs.map((h, j): [number, number] => [x(j), air.y(gustOf(h))]));
  const lane = `${air.marks.map(([, y]) => `<path class="wind-mark" d="M0 ${y.toFixed(1)}H${W}"/>`).join('')}<path class="wind-fill" fill="url(#gale)" d="${blow}L${x(n - 1)},${WB}L${x(0)},${WB}Z"/><path class="wind-gust" d="${gusts}"/><path class="wind-line" stroke="url(#gale)" d="${blow}"/>`;
  return `<section class="tk-card ribbon-card"><h2 class="sr">${t('hourly')}</h2>
    <div class="ribbon" id="strip" tabindex="0" role="slider" aria-label="${t('hourly')}" aria-valuemin="0" aria-valuemax="${n - 1}" aria-valuenow="0"><div class="rb-in" style="width:${W}px">
      <svg width="${W}" height="${TH}" aria-hidden="true"><defs>${windColors('gale', air.y)}<linearGradient id="heat" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${RT}" y2="${RB}"><stop stop-color="var(--warm)"/><stop offset="1" stop-color="var(--cold)"/></linearGradient><linearGradient id="heat2" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${RT - 10}" y2="${RH - 14}"><stop stop-color="var(--warm)" stop-opacity=".34"/><stop offset="1" stop-color="var(--cold)" stop-opacity="0"/></linearGradient></defs>
        <g class="rb-night">${nights}</g><path fill="url(#heat2)" d="${curve(pts)}L${x(n - 1)},${RH - 14}L${x(0)},${RH - 14}Z"/><g class="rb-rain">${bars}</g>${marks}<path class="rb-band" d="${band}"/><path class="rb-line" stroke="url(#heat)" d="${curve(pts)}"/>${lane}</svg>
      ${cells}<div class="rb-at" id="at" aria-hidden="true"><i></i></div>
    </div></div>
    <div class="wind-side data-sm" aria-hidden="true"><span class="wind-name" id="lane" style="top:${RH + 2}px"></span><span class="wind-scale" style="top:${WT - 8}px;height:${TH - WT + 8}px">${air.marks.map(([v, y]) => `<span class="wind-at" style="top:${(y - WT + 8).toFixed(1)}px">${v}</span>`).join('')}</span></div></section>`;
}

// ---------- the moment the app shows ----------
/** An hour picked on the ribbon, counted from now (fractions allowed); null is now. `held` by a click, it stays until the next click somewhere else. */
let picked: number | null = null, held = false, shownKey = '';
// Match the local date as well as the hour after the ribbon advances or a forecast is replaced.
let heldAt: number | null = null; // the moment of the hour: its text can come twice when the clocks go back

/** Where the sun is and what the weather is doing at a minute of a day; honours a preview chosen in Settings. */
function sceneOf(kindNow: Kind, isDay: boolean, day: Day | undefined, minute: number): { state: SceneState; kind: Kind } {
  const span: [number, number] = day?.sunrise && day.sunset ? daylight(day) : [360, 1080], [rise, set] = span;
  const now = inLight(demo.hour !== null ? demo.hour * 60 : minute, span);
  let sun: number, across: number;
  if (day && !day.sunrise && demo.hour === null) { across = 0.5; sun = isDay ? 0.35 : -0.5; } // near the poles the sun can stay up or down all day
  else if (now >= rise && now <= set) { across = (now - rise) / Math.max(1, set - rise); sun = Math.sin(Math.PI * across); }
  else { across = ((now - set + 2880) % 1440) / Math.max(1, 1440 - (set - rise)); sun = -0.75 * Math.sin(Math.PI * across); }
  const base = demo.base ?? kindNow.replace(/-(day|night)$/, '');
  const of = (m: Record<string, number>): number => m[base] ?? 0;
  return {
    kind: (base === 'clear' || base === 'partly' ? `${base}-${sun > 0 ? 'day' : 'night'}` : base) as Kind,
    state: {
      sun, across,
      cover: of({ clear: 0.16, partly: 0.56, cloudy: 0.86, fog: 0.7, drizzle: 0.86, rain: 0.95, sleet: 0.95, snow: 0.9, thunder: 1 }),
      rain: of({ drizzle: 0.35, rain: 0.85, sleet: 0.5, thunder: 1 }),
      snow: of({ snow: 1, sleet: 0.5 }),
      fog: of({ fog: 1, drizzle: 0.15, rain: 0.2, snow: 0.2, thunder: 0.2 }),
      storm: of({ rain: 0.5, sleet: 0.4, thunder: 1 }),
    },
  };
}

/** Light places turn dark when the sun goes down there. */
function setLook(sun: number): void {
  const id = sun < -0.03 && NIGHTS.has(settings.theme) ? `${settings.theme}-night` : settings.theme, root = document.documentElement;
  if (root.dataset.theme === id) return;
  root.dataset.theme = id;
  try { localStorage.setItem('tenki.look', id); } catch { /* it only saves the first frame a flash */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
}

/** Turns the arrow beside the wind speed to where it's blowing, the short way round (350° to 10° is 20°, not 340°). */
let arrowAt = 0;
function turnArrow(to: number): void {
  arrowAt += ((to - arrowAt + 180) % 360 + 360) % 360 - 180;
  document.querySelector<SVGElement>('#wind svg')?.style.setProperty('transform', `rotate(${arrowAt}deg)`);
}

/** Shows the picked hour (or now) in the big numbers, the tiles and the view, without drawing the page again. */
function showMoment(): void {
  const p = active(), fc = p ? forecastOf(p.id) : null, at = document.getElementById('at');
  if (!fc || !at) { if (!fc) plainView(); return; }
  const now = Date.now(), i = nowIndex(fc, now), part = hourPart(fc, now), last = fc.hours.length - 1 - i;
  if (held && heldAt !== null) {
    const index = Math.round((heldAt - hourAt(fc, 0)) / 3600000);
    if (index < i || index >= fc.hours.length) {
      heldAt = null; picked = null; held = false;
    } else {
      picked = index - i;
    }
  }
  const live = picked === null, f = picked === null ? part : Math.min(last, Math.max(0, picked)), n = live ? 0 : Math.round(f), j = i + n; // the hour closest to the pointer
  const h = live ? current(fc, now) : fc.hours[j];
  heldAt = held ? hourAt(fc, j) : null;
  const day = fc.days.find((d) => d.date === h.time.slice(0, 10)), previewing = demo.base !== null || demo.hour !== null;
  const v = sceneOf(h.kind, h.isDay, day, (+h.time.slice(11, 13) + f - n + 24) * 60 % 1440);
  setLook(v.state.sun);
  view.set(v.state, settings.sky === 'on', live ? 1 : 2.6);
  at.style.transform = `translateX(${(f * HW + HW / 2).toFixed(1)}px)`;
  at.style.setProperty('--y', `${ribbonY(f).toFixed(1)}px`);
  at.style.setProperty('--w', `${ribbonW(f).toFixed(1)}px`);
  at.classList.toggle('picked', !live);
  document.getElementById('back-now')?.toggleAttribute('hidden', live || !held);
  const key = `${live ? 'now' : j} ${v.kind} ${h.temp}`;
  if (key === shownKey) return;
  shownKey = key;
  const put = (id: string, html: string): void => { const e = document.getElementById(id); if (e) e.innerHTML = html; };
  const when = `${weekday(h.time.slice(0, 10))} ${hhmm(h.time)}`;
  put('when', live ? '' : when);
  put('icon', scene(v.kind, 76, false, kindName(v.kind)));
  put('cond', esc(live && !previewing ? summary(fc, i) : kindName(v.kind)));
  if (!live || !counting) put('temp', deg(h.temp));
  const wet = day ? wetParts(day) : [];
  put('meta', [
    day ? `<span class="hilo"><b>${deg(day.hi)}</b> ${deg(day.lo)}</span>` : '', `<span>${t('feels', { v: deg(h.feels) })}</span>`,
    !live ? `<span>${t('chance', { v: pct(pop5(h.pop)) })}</span>` : !day ? '' : wet.length ? `<span>${t('wetToday', { v: wet.join(' ') })}</span>` : `<span>${t('dryToday')}</span>`,
  ].join(''));
  put('wind-text', `${t('wind')} ${wind(h.wind)} ${windUnit()}`);
  put('lane', `<b>${t('wind')} ${wind(h.wind)}</b> ${windUnit()}<i></i>${gustText([h])}`);
  turnArrow(h.dir + 180);
  put('tiles', tiles(fc, j, h, day, live));
  $('strip').setAttribute('aria-valuenow', String(live ? 0 : j - i));
  $('strip').setAttribute('aria-valuetext', `${live ? t('now') : when}, ${deg(h.temp)}, ${kindName(h.kind)}`);
}

// ---------- the days ----------
function daily(fc: Forecast, today: string): string {
  const days = fc.days.filter((d) => d.date >= today);
  if (!days.length) return ''; // an old forecast in its last hours
  const min = Math.min(...days.map((d) => d.lo)), span = Math.max(1, Math.max(...days.map((d) => d.hi)) - min);
  const at = (c: number): string => `${Math.round(((c - min) / span) * 100)}%`;
  const blows = days.map((d) => Math.max(0, ...fc.hours.slice(d.from, d.to).map((h) => h.wind)));
  const rows = days.map((d: Day, k) => {
    const open = openDay === d.date, wet = wetParts(d);
    const air = blows[k] >= WINDY ? `<span class="day-wind data-sm${blows[k] >= STRONG ? ' strong' : ''}">${GUST}<span class="sr">${t('wind')} </span>${wind(blows[k])}<span class="sr"> ${windUnit()}</span></span>` : '';
    return `<button class="day" data-act="day" data-id="${d.date}" aria-expanded="${open}"><span class="day-name"><b class="label">${d.date === today ? t('today') : weekday(d.date)}</b><span class="data-sm tk-muted">${dayMonth(+d.date.slice(5, 7), +d.date.slice(8, 10))}</span></span>${scene(d.kind, 34, true, kindName(d.kind))}<span class="data day-hi">${deg(d.hi)}</span><span class="day-range" style="--from:${at(d.lo)};--to:${at(d.hi)}"><i></i></span><span class="data day-lo">${deg(d.lo)}</span><span class="day-wet data-sm">${wet.length ? wet.map((w) => `<span>${w}</span>`).join('') : d.pop >= 10 ? `<span class="tk-muted">${pct(pop5(d.pop))}</span>` : ''}${air}</span>${air}</button>${open ? dayDetail(fc, d) : ''}`;
  }).join('');
  return `<section><h2 class="sr">${t('daily', { n: days.length })}</h2><div class="tk-card days${blows.some((b) => b >= WINDY) ? ' days--wind' : ''}" style="--n:${days.length}">${rows}</div></section>`;
}

// ---------- the tiles: each with a small instrument ----------
/** A point on a circle around the middle of an instrument: degrees clockwise from the top. */
const polar = (r: number, a: number): string => `${(40 + r * Math.sin((a * Math.PI) / 180)).toFixed(1)},${(40 - r * Math.cos((a * Math.PI) / 180)).toFixed(1)}`;
const arc = (r: number, a: number, b: number): string => `M${polar(r, a)}A${r},${r} 0 ${b - a > 180 ? 1 : 0} 1 ${polar(r, b)}`;
const ticks = (n: number, from: number, to: number, r: number, len: number): string => Array.from({ length: n }, (_, k) => { const a = from + ((to - from) * k) / (n - 1); return `M${polar(r, a)}L${polar(r - len, a)}`; }).join('');

function tiles(fc: Forecast, i: number, h: Hour, day: Day | undefined, live: boolean): string {
  const tile = (label: string, value: string, unit: string, sub: string, art: string): string =>
    `<div class="tk-card tile"><span class="data-sm tile-label">${label}</span><span class="temp-lg">${value}${unit ? `<small>${unit}</small>` : ''}</span><span class="caption tk-muted">${sub}</span><svg viewBox="0 0 80 80" aria-hidden="true">${art}</svg></div>`;
  const later = fc.hours[Math.min(i + 3, fc.hours.length - 1)].pres - h.pres;
  // Water with a moving surface, filled up to `y`.
  const water = (y: number, cls = ''): string => `<path class="g-back" d="M0,0h80v80h-80z"/><path class="g-water${cls}" d="M-40,${y.toFixed(1)}q10,-4 20,0t20,0t20,0t20,0t20,0t20,0t20,0V90H-40Z"/>`;
  const DROPLET = 'M40,6C50,24 64,36 64,50A24,24 0 0 1 16,50C16,36 30,24 40,6Z';
  // A needle that points where the wind is blowing to, swaying harder the windier it is.
  const vane = `<path class="g-tick" d="${ticks(25, 0, 360, 39, 3)}"/><g class="g-text"><text x="40" y="17">${compass(0)}</text><text x="67" y="43.500">${compass(90)}</text><text x="40" y="70">${compass(180)}</text><text x="13" y="43.500">${compass(270)}</text></g><g class="vane-needle" style="--a:${(h.dir + 180) % 360}deg;--sway:${Math.min(14, 2 + h.wind / 4).toFixed(1)}deg"><path class="g-main" d="M40,18l6.500,16h-13z"/><path class="g-line" d="M40,60V32"/></g>`;
  const uv = h.uv ?? 0, [ux, uy] = polar(32, -125 + Math.min(1, uv / 12) * 250).split(',');
  const uvArt = `<linearGradient id="uvg"><stop stop-color="var(--cold)"/><stop offset=".5" stop-color="var(--sun)"/><stop offset="1" stop-color="var(--alert)"/></linearGradient><path class="g-arc" stroke="url(#uvg)" d="${arc(32, -125, 125)}"/><circle class="g-dot" r="6" cx="${ux}" cy="${uy}"/><circle class="g-sun" cx="40" cy="40" r="7.500"/><path class="g-rays" d="${ticks(9, 0, 360, 17.5, 5)}"/>`;
  const prA = Math.max(-125, Math.min(125, ((h.pres - 1013) / 40) * 125));
  const press = `<path class="g-tick" d="${ticks(21, -125, 125, 38, 4)}${ticks(5, -125, 125, 38, 8)}"/><path class="g-arc g-accent" d="${arc(26, Math.min(0, prA), Math.max(0.5, prA))}"/><path class="g-hand" d="M40,40L${polar(28, prA)}"/><circle class="g-main" cx="40" cy="40" r="4.500"/>`;
  const out = [
    tile(t('wind'), String(wind(h.wind)), windUnit(), `${compass(h.dir)}, ${gustText([h])}`, vane),
    tile(t('humidity'), String(h.hum), '%', t('dew', { v: deg(h.dew) }), `<clipPath id="drop"><path d="${DROPLET}"/></clipPath><g clip-path="url(#drop)">${water(72 - h.hum * 0.58)}</g><path class="g-rim" d="${DROPLET}"/>`),
    tile(t('uv'), h.uv === null ? '–' : String(Math.round(uv)), '', h.uv === null ? '' : live && day?.uv != null ? t('peakToday', { l: uvLevel(uv), v: Math.round(day.uv) }) : uvLevel(uv), uvArt),
    tile(t('pressure'), String(h.pres), t('u.hpa'), t(later > 1 ? 'rising' : later < -1 ? 'falling' : 'steady'), press),
  ];
  if (day) {
    // Snow leads when there is any; otherwise rain.
    const what = day.snow >= 0.1 ? 'snow' : 'rain', [n, unit] = amtParts(what === 'snow' ? day.snow : day.rain, what);
    const full = Math.min(1, what === 'snow' ? Math.sqrt(day.snow / 30) : Math.sqrt(day.rain / 40));
    const sub = what === 'snow' && day.rain >= 0.1 ? t('plusRain', { r: amt(day.rain, 'rain') }) : t('chance', { v: pct(pop5(day.pop)) });
    out.push(tile(t(what === 'snow' ? 'snowLabel' : 'precip'), n, unit, `${live ? t('today') : weekday(day.date)} · ${sub}`, `<clipPath id="tube"><rect x="26" y="10" width="26" height="62" rx="11"/></clipPath><g clip-path="url(#tube)">${water(74 - full * 58, what === 'snow' ? ' g-snow' : '')}</g><rect class="g-rim" x="26" y="10" width="26" height="62" rx="11"/><path class="g-tick" d="M58,22h7M58,34h4M58,46h7M58,58h4"/>`));
  }
  // The moon's age from a known new moon (6 January 2000, 18:14 UTC); good to a few hours.
  const MONTH = 29.530589 * 86400000, utc = Date.parse(`${h.time}:00Z`) - fc.offset * 1000;
  const ph = (((utc - 947182440000) % MONTH) + MONTH) % MONTH / MONTH, k = Math.cos(ph * 2 * Math.PI), grow = ph < 0.5;
  // South of the equator it is lit from the other side.
  // One outer edge, one inner edge: the inner one bulges toward the dark side once more than half is lit.
  const lit = `M40,12A28,28 0 0 ${grow ? 1 : 0} 40,68A${Math.abs(k * 28).toFixed(1)},28 0 0 ${(k > 0) === grow ? 0 : 1} 40,12Z`;
  out.push(tile(t('moon'), String(Math.round((1 - k) * 50)), '%', t(`moon.${Math.round(ph * 8) % 8}`), `<circle class="g-back" cx="40" cy="40" r="28"/><path class="g-moon"${(active()?.lat ?? 0) < 0 ? ' transform="matrix(-1 0 0 1 80 0)"' : ''} d="${lit}"/><g class="g-crater"><circle cx="33" cy="30" r="5"/><circle cx="48" cy="44" r="7"/><circle cx="34" cy="53" r="3.500"/></g>`));
  if (day?.sunrise && day.sunset) {
    const span = daylight(day), a0 = span[0], len = span[1] - a0, m = inLight(live ? minutes(`0000-00-00T${clockAt(fc)}`) : +h.time.slice(11, 13) * 60, span);
    const f = (m - a0) / Math.max(1, len), g = Math.min(1, Math.max(0, f)), off = f > 0 && f < 1 ? '' : ' sun-down';
    out.push(`<div class="tk-card tile tile-sun"><span class="data-sm tile-label">${t('daylight')}</span><span class="caption tk-muted">${t('dur', { h: Math.floor(len / 60), m: len % 60 })}</span>
      <svg viewBox="0 0 160 66" aria-hidden="true"><path class="sun-track" d="M10 60A70 54 0 0 1 150 60"/><path class="sun-done" pathLength="1" style="stroke-dasharray:${g.toFixed(3)} 1" d="M10 60A70 54 0 0 1 150 60"/><line class="sun-horizon" x1="0" y1="60" x2="160" y2="60"/><g transform="translate(${(80 - 70 * Math.cos(Math.PI * g)).toFixed(1)} ${(60 - 54 * Math.sin(Math.PI * g)).toFixed(1)})"><circle class="sun-halo${off}" r="9"/><circle class="sun-dot${off}" r="5"/></g></svg>
      <span class="sun-times data"><span>${hhmm(day.sunrise)}</span><span>${hhmm(day.sunset)}</span></span></div>`);
  }
  return out.join('');
}

// ---------- render ----------
/** Redraw `root`. A button that had the keyboard focus gets it back, so Tab and Enter go on from there. */
function keepFocus(root: HTMLElement, draw: () => void): void {
  const f = document.activeElement as HTMLElement | null, had = f && f !== root && root.contains(f) ? f : null;
  draw();
  if (!had || had.isConnected || root.contains(document.activeElement)) return; // `draw` may have a better place for it
  const sel = had.id ? `#${CSS.escape(had.id)}` : ['act', 'id', 'key', 'val'].filter((k) => had.dataset[k] !== undefined).map((k) => `[data-${k}="${CSS.escape(had.dataset[k]!)}"]`).join('');
  // The first that can have it: what lies behind an open sheet closes it too, but takes no keyboard.
  const same = sel ? [...root.querySelectorAll<HTMLElement>(sel)].find((x) => x.tabIndex >= 0 && !x.matches(':disabled')) : undefined;
  // Gone with what it did (a place taken away, an emptied list): the keyboard stays in the open sheet.
  (same ?? root.querySelector<HTMLElement>('.sheet .icon-btn'))?.focus({ preventScroll: true });
}

function renderBar(): void { keepFocus($('bar'), drawBar); }
function renderMain(): void { keepFocus($('main'), drawMain); }
function renderSheet(): void { keepFocus($('sheet'), drawSheet); }

function drawBar(): void {
  const p = active(), fc = p ? forecastOf(p.id) : null, now = Date.now();
  const state = status === 'loading' ? t('loading') : fc ? t('updated', { t: since(fc.fetchedAt) }) : '';
  const left = $('bar').querySelector('.pills')?.scrollLeft ?? 0;
  const pills = places.map((x) => {
    const f = forecastOf(x.id), c = f ? current(f, now) : null;
    return `<button class="pill" data-act="pick" data-id="${esc(x.id)}"${x === p ? ' aria-current="true"' : ''}>${c ? scene(c.kind, 22) : I.pin}<span class="label">${esc(placeName(x))}</span>${c ? `<span class="data">${deg(c.temp)}</span>` : ''}</button>`;
  }).join('');
  $('bar').innerHTML = `<span class="brand" data-tauri-drag-region>${logo(26)}<b>Tenki</b></span>
    <button class="icon-btn only-narrow" data-act="places" aria-label="${t('places')}">${I.menu}</button>
    <nav class="pills" aria-label="${t('places')}">${pills}<button class="icon-btn" data-act="places" aria-label="${t('addPlace')}" title="${t('addPlace')}">${I.plus}</button></nav>
    <span class="bar-status caption" role="status" data-tauri-drag-region>${state}</span>
    <button class="icon-btn${status === 'loading' ? ' spin' : ''}" data-act="refresh" aria-label="${t('refresh')}" title="${t('refresh')}"${p ? '' : ' disabled'}>${I.refresh}</button>
    <button class="icon-btn" data-act="settings" aria-label="${t('settings')}" title="${t('settings')}">${I.sliders}</button>
    ${DESKTOP ? `<span class="win"><button data-act="win" data-val="minimize" aria-label="${t('minimize')}">${I.min}</button><button data-act="win" data-val="toggleMaximize" aria-label="${t('maximize')}">${I.max}</button><button class="win-x" data-act="win" data-val="close" aria-label="${t('close')}">${I.x}</button></span>` : ''}`;
  $('bar').querySelector('.pills')!.scrollLeft = left;
}

/** The places to look out at. */
const themeCards = (): string => THEMES.map((th) => {
  const [name, beside] = themeName(th.id, th.name, LANDS[th.id].kanji, lang());
  return `<button class="theme" data-act="set" data-key="theme" data-val="${th.id}" aria-pressed="${th.id === settings.theme}">${thumb(th.id)}<span class="label">${name}</span>${beside ? `<span class="caption" lang="ja">${beside}</span>` : ''}</button>`;
}).join('');

function placeRows(withRemove: boolean): string {
  const cur = active();
  return places.map((p) => {
    const fc = forecastOf(p.id);
    const temp = fc ? deg(current(fc, Date.now()).temp) : '';
    return `<li><button class="place-row" data-act="pick" data-id="${esc(p.id)}"${p === cur ? ' aria-current="true"' : ''}><span><span class="label">${esc(placeName(p))}</span><span class="caption tk-muted"> ${esc(p.here ? '' : p.region)}</span></span><span class="data">${temp}</span></button>${withRemove ? `<button class="icon-btn" data-act="remove" data-id="${esc(p.id)}" aria-label="${esc(t('remove', { p: placeName(p) }))}">${I.x}</button>` : ''}</li>`;
  }).join('');
}

/** Without a forecast the view shows the hour on this device's clock. */
function plainView(): void {
  const d = new Date(), v = sceneOf('partly-day', true, undefined, d.getHours() * 60 + d.getMinutes());
  setLook(v.state.sun); view.set(v.state, settings.sky === 'on');
}

function drawMain(): void {
  const main = $('main'), p = active(), fc = p ? forecastOf(p.id) : null;
  shownKey = '';
  if (!fc) plainView();
  if (!p) {
    const was = main.querySelector('.welcome-themes')?.scrollLeft ?? 0;
    main.innerHTML = `<div class="welcome"><div class="hero"><h1 class="place">Tenki <span lang="ja">天気</span></h1><p class="heading">${t('welcome')}</p><div class="row"><button class="tk-btn" data-act="places">${I.search}${t('search')}</button><button class="tk-btn tk-btn--quiet" data-act="locate">${I.locate}${t('useLocation')}</button></div><p id="welcome-msg" class="label" role="status"></p></div><div class="welcome-pick"><h2 class="heading hero">${t('pickTheme')}</h2><div class="themes welcome-themes" role="group" aria-label="${t('theme')}">${themeCards()}</div></div></div>`;
    main.querySelector('.welcome-themes')!.scrollLeft = was;
    return;
  }
  const alert = status === 'error' ? `<div class="tk-alert" role="alert">${WARN}<div><p class="label">${why()}</p><p class="body">${fc ? t('offline', { t: since(fc.fetchedAt) }) : t('failed')} ${t('retrying')}</p></div></div>` : '';
  const name = `<h1 class="place">${esc(placeName(p))}</h1>`;
  if (!fc) {
    main.innerHTML = `<div class="page"><div class="hero">${name}${alert ? '' : `<p class="heading">${t('loading')}</p>`}</div>${alert}${alert ? `<div><button class="tk-btn" data-act="refresh">${t('retry')}</button></div>` : ''}</div>`;
    return;
  }
  const i = nowIndex(fc, Date.now()), cur = current(fc, Date.now()), today = fc.hours[i].time.slice(0, 10);
  // Keep the ribbon where the user dragged it across re-renders of the same place.
  const strip = document.getElementById('strip'), keep = strip && !entrance ? strip.scrollLeft : 0;
  const enter = entrance ? ` enter${entrance === 'left' || entrance === 'right' ? ` enter--${entrance}` : ''}` : '', previewing = demo.base !== null || demo.hour !== null;
  main.innerHTML = `<div class="page${enter}">
    <div class="first">
      <section class="hero">
        <div class="hero-top">${name}<span id="when" class="heading"></span><button class="now-chip label" id="back-now" data-act="now" hidden>${t('backNow')}</button>${previewing ? `<button class="now-chip label" data-act="demo" data-val="">${t('previewOn')}</button>` : ''}</div>
        <div class="hero-now"><div class="temp-hero" id="temp">${deg(cur.temp)}</div><div id="icon"></div></div>
        <div class="heading" id="cond"></div>
        <div class="hero-meta label"><span id="meta"></span><span id="wind"><span id="wind-text"></span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 11V1.500M2.300 5.200 6 1.500l3.700 3.700"/></svg></span></div>
      </section>
      ${alert}
      ${ribbon(fc, i)}
      ${daily(fc, today)}
    </div>
    <div class="more">${confidence(fc.hours.slice(i, i + 24))}<div class="tiles" id="tiles"></div></div>
    <p class="foot caption tk-muted">${t('attribution')} · ${t('blendNote', { n: MODELS.length })}</p>
  </div>`;
  // On arrival (first paint, another place, fresh data) the temperature counts up to its value.
  const shownTemp = Math.round(settings.temp === 'f' ? (cur.temp * 9) / 5 + 32 : cur.temp);
  // After a refresh it only ticks from the old value to the new one.
  if ((entrance || lastTemp !== null) && picked === null && !matchMedia('(prefers-reduced-motion: reduce)').matches) countTo($('temp'), lastTemp ?? shownTemp - 8, shownTemp);
  lastTemp = shownTemp; entrance = null;
  showMoment();
  if (keep) {
    const strip = $('strip');
    strip.scrollLeft = keep; // after the tiles are back, or the shorter page would jump up
    if (held && picked !== null && picked * HW < keep) strip.scrollLeft = Math.max(0, picked * HW - HW);
  }
  stepBack();
}

/** What the next render of the forecast should play: a rise, or a slide in from the side a swipe came from. */
let entrance: 'rise' | 'left' | 'right' | null = 'rise';
let lastTemp: number | null = null, counting = false;
function countTo(el: HTMLElement, from: number, to: number): void {
  if (from === to) return;
  const start = performance.now(), ms = 700;
  counting = true;
  const step = (now: number): void => {
    if (!el.isConnected || picked !== null) { counting = false; return; }
    const f = Math.min(1, (now - start) / ms), eased = 1 - (1 - f) ** 3;
    el.textContent = `${Math.round(from + (to - from) * eased)}°`;
    if (f < 1) requestAnimationFrame(step); else counting = false;
  };
  requestAnimationFrame(step);
}

/** Big windows scale the page (see app.css). */
const zoom = (): number => +getComputedStyle(document.documentElement).zoom || 1;

/** Drag the ribbon with the mouse (touch already scrolls it), with a little glide on release. */
function dragScroll(): void {
  let el: HTMLElement | null = null, startX = 0, startLeft = 0, lastX = 0, lastT = 0, v = 0, moved = false, glide = 0;
  document.addEventListener('pointerdown', (e) => {
    const strip = (e.target as HTMLElement).closest<HTMLElement>('.ribbon');
    if (!strip || e.pointerType !== 'mouse' || e.button !== 0) return;
    cancelAnimationFrame(glide);
    el = strip; startX = lastX = e.clientX; startLeft = strip.scrollLeft; lastT = e.timeStamp; v = 0; moved = false;
  });
  document.addEventListener('pointermove', (e) => {
    if (!el) return;
    if (!moved && Math.abs(e.clientX - startX) < 4) return;
    moved = true; el.classList.add('dragging');
    el.scrollLeft = startLeft - (e.clientX - startX) / zoom();
    const dt = e.timeStamp - lastT;
    if (dt > 0) v = (lastX - e.clientX) / dt / zoom();
    lastX = e.clientX; lastT = e.timeStamp;
  });
  const end = (): void => {
    if (!el) return;
    const strip = el; el = null; strip.classList.remove('dragging');
    let last = performance.now();
    const coast = (now: number): void => {
      strip.scrollLeft += v * (now - last); last = now; v *= 0.94;
      if (Math.abs(v) > 0.02 && strip.isConnected) glide = requestAnimationFrame(coast);
    };
    if (moved && Math.abs(v) > 0.05) glide = requestAnimationFrame(coast);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
}
dragScroll();

// Sliding along the hours: the mouse over the ribbon, a tap, or the arrow keys while it has the focus.
{
  let hovering = false, frame = 0, leave = 0, x = 0, downX = 0, downAt = 0;
  const go = (): void => {
    frame = 0;
    const el = document.getElementById('strip');
    if (!el) return;
    picked = Math.max(0, ((x - el.getBoundingClientRect().left) / zoom() + el.scrollLeft) / HW - 0.5);
    showMoment();
  };
  const on = (e: Event): HTMLElement | null => (e.target as HTMLElement).closest?.<HTMLElement>('.ribbon') ?? null;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || held) return;
    hovering = !!on(e);
    if (hovering) { clearTimeout(leave); leave = 0; x = e.clientX; if (!frame) frame = requestAnimationFrame(go); }
    else if (picked !== null && !leave) leave = window.setTimeout(() => { leave = 0; if (!held) backNow(); }, 220);
  }, { passive: true });
  // A wheel or the glide after a drag moves the hours under a stationary mouse.
  document.addEventListener('scroll', (e) => {
    if (hovering && !held && picked !== null && !frame && on(e)) frame = requestAnimationFrame(go);
  }, true);
  document.documentElement.addEventListener('pointerleave', () => { hovering = false; if (!held) backNow(); });
  document.addEventListener('pointerdown', (e) => { downX = e.clientX; downAt = e.button === 0 && on(e) ? e.timeStamp : 0; });
  document.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !on(e) || !downAt || Math.abs(e.clientX - downX) > 6 || e.timeStamp - downAt > 600) return;
    const was = held ? Math.round(picked ?? 0) : -1;
    cancelAnimationFrame(frame); heldAt = null;
    x = e.clientX; held = true; go(); // a click or tap holds the hour
    if (Math.round(picked ?? 0) === was) { held = false; showMoment(); if (e.pointerType !== 'mouse') backNow(); } // the same one again lets go of it
  });
  // So does a click anywhere else, or the hours would never follow the mouse again. Not one from the keyboard (detail 0).
  document.addEventListener('click', (e) => { if (held && e.detail && !downAt && !on(e)) backNow(); });
  document.addEventListener('keydown', (e) => {
    const el = on(e), step = { ArrowRight: 1, ArrowLeft: -1, PageDown: 24, PageUp: -24 }[e.key];
    if (!el) return;
    if (e.key === 'Escape' || e.key === 'Home') { cancelAnimationFrame(frame); frame = 0; backNow(); el.scrollTo({ left: 0, behavior: 'smooth' }); return; }
    if (!step) return;
    e.preventDefault(); cancelAnimationFrame(frame); frame = 0; heldAt = null; held = true;
    picked = Math.min(+el.getAttribute('aria-valuemax')!, Math.max(0, Math.round(picked ?? 0) + step));
    showMoment();
    const at = picked * HW;
    if (at < el.scrollLeft + HW || at > el.scrollLeft + el.clientWidth - 2 * HW) el.scrollTo({ left: at - el.clientWidth / 2, behavior: 'smooth' });
  });
}
function backNow(): void { if (picked === null && !held) return; picked = null; held = false; heldAt = null; showMoment(); }

// The view steps back as the page scrolls over it.
function stepBack(): void {
  const top = $('main').scrollTop, hero = document.querySelector<HTMLElement>('.first > .hero');
  $('view').style.setProperty('--veil', Math.min(0.72, top / 520).toFixed(2));
  if (hero) hero.style.opacity = Math.max(0, 1 - top / 130).toFixed(2); // gone before it would slide under the bar
}
$('main').addEventListener('scroll', stepBack, { passive: true });

/** The reason the last update failed, in a sentence; an HTTP error names its status. */
const why = (kind: string | null | undefined = failKind, status = failStatus): string =>
  t(`why.${kind ?? 'network'}`, { d: `HTTP ${status}` });

/** The last refreshes, newest first: when, and how each went. */
function connectionLog(): string {
  const rows = loadLog().slice(0, 12).map((e) => {
    const when = new Date(e.at), at = `${dayMonth(when.getMonth() + 1, when.getDate(), true)} ${clock(e.at)}`;
    const how = e.ok
      ? `<span class="log-ok">${t('logOk', { s: num(e.ms / 1000, 1) })}</span>`
      : `<span class="log-fail">${why(e.kind, e.status)}</span>`;
    return `<li class="${e.ok ? 'ok' : 'fail'}"><span class="data tk-muted">${at}</span><span class="log-how caption">${how}${e.route === 'native' ? ` <span class="tk-muted">${t('logNative')}</span>` : ''}</span></li>`;
  }).join('');
  return `<div class="setting"><span class="label tk-muted">${t('log')}</span>${rows ? `<ul class="conn-log">${rows}</ul>` : `<span class="caption tk-muted">${t('logEmpty')}</span>`}</div>`;
}

const hourText = (h: number): string => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

// ---------- what went wrong ----------
let problems: ProblemLog | null = null;
let copied: 'yes' | 'no' | null = null;
let stuck = false; // the list couldn't be emptied or switched off, so it would be wrong to act as if it was
const NATIVE = '__TAURI_INTERNALS__' in window;

/** `when` is local on Windows; Android's side only knows UTC. */
function told(when: string): string {
  const [y, m, d, h, min] = when.split(/\D/).map(Number);
  return since(ANDROID ? Date.UTC(y, m - 1, d, h, min) : new Date(y, m - 1, d, h, min).getTime());
}
function problemRow(p: Problem): string {
  const [place, what, fix] = problemWords(lang(), p.code) ?? [p.place, p.what, p.fix];
  return `<li><span class="problem-head"><b>${esc(place)}</b><span class="caption tk-muted">${esc(told(p.when))}${p.times > 1 ? ` · ${t('times', { n: p.times })}` : ''}</span></span>
    <span>${esc(what)}</span><span class="tk-muted">${esc(fix)}</span>
    <span class="log-detail">code ${p.code}${p.detail ? ` · ${esc(p.detail)}` : ''} · ${esc(p.spot)} · Tenki ${esc(p.version)}</span></li>`;
}
function problemSheet(): string {
  const log = problems;
  if (!log) return '';
  if (!log.kept) return `<p class="caption tk-muted">${t('problemsAdmin')}</p>`;
  return `<p class="caption tk-muted">${t('problemsIntro')}</p>
    ${log.list.length ? `<ul class="problems">${log.list.map(problemRow).join('')}</ul>` : `<p class="label">${t(log.on ? 'problemsNone' : 'problemsOff')}</p>`}
    ${log.list.length ? `<div class="setting"><span class="label tk-muted">${t('report')}</span><span class="caption tk-muted">${t('reportNote')}</span>
      <pre id="report" class="report" tabindex="0" aria-label="${t('report')}">${esc(log.report)}</pre>
      <div class="row"><button class="tk-btn" data-act="problems-copy">${t('copyReport')}</button><button class="tk-btn tk-btn--quiet" data-act="problems-clear">${t('deleteAll')}</button></div>
      <span class="caption tk-muted" role="status">${copied ? t(copied === 'yes' ? 'copied' : 'copyFailed') : ''}</span></div>` : ''}
    <div class="setting"><span class="label tk-muted">${t('keepList')}</span><div class="tk-seg" role="group" aria-label="${t('keepList')}"><button data-act="problems-keep" data-val="1" aria-pressed="${log.on}">${t('on')}</button><button data-act="problems-keep" data-val="0" aria-pressed="${!log.on}">${t('off')}</button></div><span class="caption tk-muted">${t('keepListNote')}</span>
      ${stuck ? `<span class="problems-stuck" role="alert">${t('problemsStuck')}</span>` : ''}</div>`;
}
async function openProblems(): Promise<void> {
  const log = await readProblems().catch(() => null);
  if (!log || sheet === 'problems') return;
  problems = log; copied = null; stuck = false;
  // It lies over Settings, so going back leads there.
  if (!sheet) { pushLayer(); askAutostart(); }
  pushLayer();
  sheet = 'problems'; renderSheet();
}
async function changeProblems(done: Promise<boolean>): Promise<void> {
  stuck = !(await done.catch(() => false)); copied = null;
  problems = await readProblems().catch(() => problems);
  if (sheet === 'problems') renderSheet();
}
async function copyReport(): Promise<void> {
  // What is on the screen, not what may have been added since.
  copied = await navigator.clipboard.writeText(problems?.report ?? '').then(() => 'yes' as const, () => 'no' as const);
  if (sheet === 'problems') renderSheet();
}
/** Tenki ended without closing last time. Said once, and calmly: it stays until it's answered. */
function sayEndedBadly(): void {
  const el = document.createElement('div');
  el.id = 'crashed'; el.className = 'tk-glass'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="label">${t('endedBadly')}</span><span class="row"><button class="tk-btn tk-btn--quiet" data-act="crashed-close">${t('close')}</button><button class="tk-btn" data-act="crashed-show">${t('showMe')}</button></span>`;
  document.body.append(el);
}

let drawn: Sheet = null;
function drawSheet(): void {
  const el = $('sheet'), was = drawn;
  drawn = sheet;
  el.hidden = !sheet; el.dataset.kind = sheet ?? '';
  $('app').inert = !!sheet; // what is behind an open sheet cannot be clicked or reached with Tab
  if (!sheet) {
    el.innerHTML = '';
    // The button that opened it gets the focus back.
    if (was) [...document.querySelectorAll<HTMLElement>(`#app [data-act="${was}"]`)].find((x) => x.offsetParent)?.focus({ preventScroll: true });
    return;
  }
  // Drawn again after a change inside it: stay where it was scrolled to, keep the search, and don't slide in again.
  const again = was === sheet, top = again ? el.querySelector('.sheet')?.scrollTop ?? 0 : 0;
  const typed = again ? (document.getElementById('q') as HTMLInputElement | null)?.value ?? '' : '';
  el.classList.toggle('again', again);
  const head = (title: string): string => `<header class="sheet-head"><h2 class="title">${title}</h2><button class="icon-btn" data-act="close" aria-label="${t('close')}">${I.x}</button></header>`;
  const key = (name: string, v: string, value: string, label: string, more = ''): string => `<button data-act="set" data-key="${name}" data-val="${v}" aria-pressed="${v === value}"${more}>${label}</button>`;
  const seg = (name: 'temp' | 'wind' | 'precip' | 'sky', value: string, opts: [string, string][]): string =>
    `<div class="tk-seg" role="group" aria-label="${t(name === 'sky' ? 'background' : 'units')}">${opts.map(([v, label]) => key(name, v, value, label)).join('')}</div>`;
  // Three by three: the system's language takes two places, then the seven, each by its own name in its own letters.
  const langs = (): string => `<div class="tk-seg langs" role="group" aria-label="${t('language')}">${key('lang', 'auto', settings.lang, t(ANDROID ? 'langAutoPhone' : 'langAuto'))}${LANGS.map((l) => key('lang', l.id, settings.lang, l.label, ` lang="${l.tag}"`)).join('')}</div>`;
  let body: string;
  if (sheet === 'places') {
    body = `${head(t('places'))}
      <button class="tk-btn" data-act="locate">${I.locate}${t('useLocation')}</button>
      <div class="tk-search"><label class="tk-input">${I.search}<input id="q" type="search" role="combobox" aria-autocomplete="list" aria-controls="results" aria-expanded="false" autocomplete="off" spellcheck="false" placeholder="${t('search')}" aria-label="${t('search')}"></label><ul id="results" class="tk-results" role="listbox" aria-label="${t('places')}" hidden></ul></div>
      <p id="sheet-msg" class="caption tk-muted" role="status"></p>
      <ul class="saved">${placeRows(true)}</ul>`;
  } else if (sheet === 'problems') {
    body = `${head(t('problems'))}${problemSheet()}`;
  } else {
    body = `${head(t('settings'))}
      <div class="setting"><span class="label tk-muted">${t('language')}</span>${langs()}</div>
      <div class="setting"><span class="label tk-muted">${t('units')}</span><div class="row">${seg('temp', settings.temp, [['c', '°C'], ['f', '°F']])}${seg('wind', settings.wind, [['kmh', t('u.kmh')], ['ms', t('u.ms')], ['mph', t('u.mph')]])}${seg('precip', settings.precip, [['mm', t('u.mm')], ['in', t('u.in')]])}</div></div>
      <div class="setting"><span class="label tk-muted">${t('theme')}</span><div class="themes" role="group" aria-label="${t('theme')}">${themeCards()}</div></div>
      <div class="setting"><span class="label tk-muted">${t('background')}</span>${seg('sky', settings.sky, [['on', t('sky.on')], ['still', t('sky.still')], ['off', t('sky.off')]])}</div>
      ${DESKTOP ? `<div class="setting"><span class="label tk-muted">${t('autostart')}</span><div class="tk-seg" role="group" aria-label="${t('autostart')}"><button data-act="autostart" data-val="1" aria-pressed="${autostart === true}">${t('on')}</button><button data-act="autostart" data-val="0" aria-pressed="${autostart === false}">${t('off')}</button></div><span class="caption tk-muted">${t('trayNote')}</span></div>` : ''}
      <div class="setting"><span class="label tk-muted">${t('preview')}</span>
        <div class="preview-kinds" role="group" aria-label="${t('preview')}">${BASES.map((b) => `<button class="pk" data-act="demo" data-val="${b}" aria-pressed="${demo.base === b}" aria-label="${t(`k.${b}`)}" title="${t(`k.${b}`)}">${scene((b === 'clear' || b === 'partly' ? `${b}-day` : b) as Kind, 28)}</button>`).join('')}</div>
        <label class="preview-hour"><input id="demo-hour" type="range" min="0" max="24" step="0.25" value="${demo.hour ?? 12}" aria-label="${t('previewHour')}"><span class="data" id="demo-hour-out">${demo.hour === null ? '–' : hourText(demo.hour)}</span></label>
        <button class="tk-btn tk-btn--quiet" data-act="demo" data-val=""${demo.base === null && demo.hour === null ? ' disabled' : ''}>${t('live')}</button>
        <span class="caption tk-muted">${t('previewNote')}</span></div>
      ${connectionLog()}
      ${NATIVE ? `<div class="setting" id="upd">${updRow()}</div>` : ''}
      ${NATIVE ? `<div class="setting"><span class="label tk-muted">${t('problems')}</span><button class="tk-btn tk-btn--quiet" data-act="problems">${t('problemsOpen')}</button><span class="caption tk-muted">${t('problemsNote')}</span></div>` : ''}
      <p class="caption tk-muted">${t('attribution')}<br>${t('blendNote', { n: MODELS.length })}<br>Tenki ${VERSION}</p>`;
  }
  el.innerHTML = `<div class="sheet-back" data-act="close"></div><section class="sheet" role="dialog" aria-modal="true" aria-label="${t(sheet)}">${body}</section>`;
  if (again) el.querySelector('.sheet')!.scrollTop = top;
  if (sheet === 'places') {
    const q = $('q') as HTMLInputElement;
    q.value = typed;
    if (again) renderResults(); else q.focus({ preventScroll: true });
  } else if (was === 'problems' && sheet === 'settings') el.querySelector<HTMLElement>('[data-act="problems"]')?.focus(); // back where it was opened
  else if (!again) el.querySelector<HTMLElement>('.sheet .icon-btn')?.focus({ preventScroll: true });
}

let chosen = 0; // the search result Enter adds; the arrow keys move it
function renderResults(msg = ''): void {
  const list = document.getElementById('results');
  if (!list) return;
  list.hidden = !results.length;
  list.innerHTML = results.map((r, n) => `<li role="option" id="result-${n}" data-act="add" data-id="${n}" aria-selected="${n === chosen}"><span>${esc(r.name)}</span><span class="caption tk-muted">${esc(r.region)}</span></li>`).join('');
  // The keyboard stays in the field, so the field says which one the arrow keys are at.
  const q = document.getElementById('q');
  q?.setAttribute('aria-expanded', String(!!results.length));
  if (results.length) q?.setAttribute('aria-activedescendant', `result-${chosen}`); else q?.removeAttribute('aria-activedescendant');
  const m = document.getElementById('sheet-msg');
  if (m) m.textContent = msg;
}

function renderAll(): void { renderBar(); renderMain(); renderSheet(); void updateTray(); }

/** Draws the temperature into the tray icon and sets its tooltip (Windows only). */
async function updateTray(): Promise<void> {
  if (!DESKTOP) return;
  const words = { open: t('trayOpen'), quit: t('leave') };
  // A canvas does not wait for its font, so the first icon could come out in another one.
  await Promise.race([document.fonts.load('600 40px Saira', '0°').catch(() => []), new Promise((r) => setTimeout(r, 1000))]);
  const p = active(), fc = p ? forecastOf(p.id) : null;
  if (!p || !fc) {
    // Nothing to show: the plain icon, never another place's temperature.
    void import('@tauri-apps/api/core').then(({ invoke }) => invoke('set_tray', { rgba: [], size: 0, tooltip: 'Tenki', ...words })).catch(() => {});
    return;
  }
  const now = Date.now(), cur = current(fc, now), text = deg(cur.temp);
  const css = getComputedStyle(document.documentElement), size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = css.getPropertyValue('--accent').trim();
  g.beginPath(); g.roundRect(0, 0, size, size, 14); g.fill();
  g.fillStyle = css.getPropertyValue('--on-accent').trim();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 ${text.length > 3 ? 30 : text.length > 2 ? 38 : 46}px Saira, sans-serif`;
  g.fillText(text, size / 2 + (text.length > 1 ? 3 : 0), size / 2 + 3);
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_tray', { rgba: Array.from(g.getImageData(0, 0, size, size).data), size, tooltip: `${placeName(p)} · ${text} · ${summary(fc, nowIndex(fc, now))}`, ...words });
  } catch { noteProblem('tray'); /* the tray is a nicety; the app works without it */ }
}

/** Why an update stopped. The phone has its own words where Windows' would mislead. */
function updWhy(why: string): string {
  for (const key of DESKTOP ? [`upd.${why}`] : [`updPhone.${why}`, `upd.${why}`]) if (t(key) !== key) return t(key);
  return t('upd.github');
}

function updRow(): string {
  const busy = upd.s === 'checking' || upd.s === 'getting' || upd.s === 'starting';
  let line = '', more = '';
  if (upd.s === 'checking') line = t('updChecking');
  else if (upd.s === 'getting') line = t('updGetting', { p: pct(updDone) });
  else if (upd.s === 'starting') line = t(DESKTOP ? 'updStarting' : 'updPhone');
  else if (upd.s === 'error') line = updWhy(upd.why);
  else if (upd.s === 'done' && !upd.newer) line = t('updNewest', { v: upd.current });
  else if (upd.s === 'done') {
    line = t('updOut', { v: upd.latest, c: upd.current });
    more = `<div class="row"><button class="tk-btn" data-act="upd-install">${t('updNow')}</button>${upd.page ? `<button class="tk-btn tk-btn--quiet" data-act="upd-page">${t('updWhatsNew')}</button>` : ''}</div>`;
  }
  return `<span class="label tk-muted">${t('updates')}</span>
    ${upd.s === 'done' && upd.newer ? '' : `<button class="tk-btn tk-btn--quiet" data-act="upd-check"${busy ? ' disabled' : ''}>${t('updCheck')}</button>`}
    ${line ? `<span class="caption" role="status">${esc(line)}</span>` : ''}${more}
    <span class="caption tk-muted">${t(DESKTOP ? 'updNote' : 'updNotePhone')}</span>`;
}
function paintUpd(): void {
  const row = document.getElementById('upd');
  if (row) row.innerHTML = updRow();
}
/** The phone's side of it (Updater.kt): it answers through window.__tenkiUpdate. */
type PhoneUpdate = { check(): void; install(): void; open(url: string): void };
const phoneUpdate = (): PhoneUpdate | undefined => (window as unknown as { TenkiPhone?: PhoneUpdate }).TenkiPhone;
type PhoneSays = { kind: 'checked'; current: string; latest: string; newer: boolean; page: string } | { kind: 'progress'; done: number; total: number } | { kind: 'installing' } | { kind: 'error'; why: string };
(window as unknown as { __tenkiUpdate: (json: string) => void }).__tenkiUpdate = (json) => {
  const m = JSON.parse(json) as PhoneSays;
  if (m.kind === 'checked') upd = updLast = { s: 'done', current: m.current, latest: m.latest, newer: m.newer, page: m.page };
  else if (m.kind === 'progress') { updDone = m.total ? Math.min(100, Math.floor((m.done / m.total) * 100)) : 0; upd = { s: 'getting' }; }
  else if (m.kind === 'installing') upd = { s: 'starting' };
  else {
    const during = upd.s === 'getting' ? 'update-download' : 'update-check';
    const what = ({ save: 'update-download', damaged: 'update-unsafe', key: 'update-unsafe', unsigned: 'update-unsafe', install: 'update-start' } as const)[m.why as 'save'] ?? during;
    if (m.why !== 'cancelled' && m.why !== 'newest' && m.why !== 'working') noteProblem(what);
    upd = { s: 'error', why: m.why };
  }
  paintUpd();
};
async function checkUpdate(): Promise<void> {
  upd = { s: 'checking' }; paintUpd();
  const phone = phoneUpdate();
  if (!DESKTOP) { if (phone) phone.check(); else { upd = { s: 'error', why: 'start' }; paintUpd(); } return; }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const r = await invoke<{ current: string; latest: string; newer: boolean; page: string }>('check_update');
    upd = updLast = { s: 'done', ...r };
  } catch (e) { upd = { s: 'error', why: String(e) }; }
  paintUpd();
}
async function installUpdate(): Promise<void> {
  updDone = 0; upd = { s: 'getting' }; paintUpd();
  if (!DESKTOP) { phoneUpdate()?.install(); return; }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const { listen } = await import('@tauri-apps/api/event');
    const stop = await listen<{ done: number; total: number }>('update-progress', ({ payload: p }) => {
      updDone = p.total ? Math.min(100, Math.floor((p.done / p.total) * 100)) : 0;
      if (upd.s === 'getting') paintUpd();
    });
    try { await invoke('install_update'); } finally { stop(); }
    upd = { s: 'starting' };
  } catch (e) { upd = { s: 'error', why: String(e) }; }
  paintUpd();
}

async function setAutostart(on: boolean): Promise<void> {
  try {
    const a = await import('@tauri-apps/plugin-autostart');
    await (on ? a.enable() : a.disable());
    autostart = await a.isEnabled();
  } catch { autostart = null; noteProblem('autostart'); }
  renderSheet();
}

function applySettings(): void {
  setLang(settings.lang);
  const root = document.documentElement;
  root.lang = tag();
  root.classList.toggle('no-view', settings.sky === 'off');
  root.classList.toggle('still', settings.sky !== 'on');
  view.show(settings.sky !== 'off');
  view.theme(settings.theme);
}

// ---------- actions ----------
// After a failed update, try again soon and then less often: 15 s, 45 s, 2 min, then every 5 min.
const RETRY_S = [15, 45, 120, 300];
let failKind: FailKind | null = null, failStatus = 0, fails = 0, retryTimer = 0;
/** A place and where it is: "Current location" keeps its id when it moves. */
const spot = (p: Place): string => `${p.id} ${p.lat} ${p.lon}`;
const loading = new Set<string>();
const fresh = (fc: Forecast | null, ms: number): boolean => !!fc && Math.abs(Date.now() - fc.fetchedAt) < ms;
/** Keep a forecast, unless its place was removed or moved while it was on its way. */
function keep(p: Place, fc: Forecast): void {
  if (places.some((x) => spot(x) === spot(p))) { cache.set(p.id, fc); saveForecast(p.id, fc); }
}

async function load(force: boolean): Promise<void> {
  const p = active();
  if (!p) return;
  const key = spot(p), open = (): boolean => { const a = active(); return !!a && spot(a) === key; };
  if (loading.has(key)) { status = 'loading'; renderBar(); return; }
  const have = forecastOf(p.id);
  if (!force && fresh(have, STALE_MS)) { void loadOthers(); return; }
  loading.add(key); status = 'loading'; renderBar();
  clearTimeout(retryTimer);
  const t0 = performance.now(), trip: Trip = { route: 'web' };
  try {
    const fc = await fetchForecast(p, trip);
    keep(p, fc);
    addLog({ at: Date.now(), ok: true, ms: Math.round(performance.now() - t0), route: trip.route });
    if (open()) {
      if (!have) entrance = 'rise'; // the first forecast for a place arrives with the full entrance
      fails = 0; failKind = null; status = 'idle';
      void loadOthers();
    }
  } catch (e) {
    const err = e instanceof FetchError ? e : new FetchError('data', String((e as Error)?.message ?? e));
    addLog({ at: Date.now(), ok: false, ms: Math.round(performance.now() - t0), route: trip.route, kind: err.kind, ...(err.kind === 'http' && { status: err.number }) });
    if (open()) {
      failKind = err.kind; failStatus = err.number; status = 'error';
      clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => { if (DESKTOP || !document.hidden) void load(true); }, RETRY_S[Math.min(fails++, RETRY_S.length - 1)] * 1000);
    }
  } finally {
    loading.delete(key);
    renderBar();
    if (open()) { renderMain(); void updateTray(); }
  }
}

/** The other saved places show a temperature too. While someone is looking, refresh the ones that are hours old, one at a time. */
let others = false;
async function loadOthers(): Promise<void> {
  if (others || document.hidden) return;
  others = true;
  try {
    for (const p of places) {
      if (spot(p) === spot(active() ?? p) || loading.has(spot(p)) || fresh(forecastOf(p.id), OTHERS_MS)) continue;
      keep(p, await fetchForecast(p));
      renderBar();
    }
  } catch { /* the next update tries again */ } finally { others = false; }
}

/** Another place is open now: the last one's error and its retry no longer matter. */
function forgetErrors(): void { clearTimeout(retryTimer); fails = 0; failKind = null; status = 'idle'; }

// ---------- back: the Android back button (and a mouse's back button) closes the top layer ----------
// On Windows each open sheet or day pushes a history entry; going back pops it and closes that layer.
// On Android the activity hands every back press to `window.__tenkiBack` (see MainActivity.kt) instead: the
// browser ignores history entries made without a tap, so a guard entry cannot be relied on there.
let depth = 0, skipPops = 0, leaveTimer = 0;
function pushLayer(): void { if (!ANDROID) history.pushState({ layer: ++depth }, ''); }
/** Close the top layer the way the back button would. */
function back(): void { if (depth > 0) history.back(); else closeTop(); }
function closeTop(): void {
  locateSeq++;
  if (sheet) { sheet = sheet === 'problems' ? 'settings' : null; renderSheet(); } else if (openDay) { openDay = null; renderMain(); }
}
/** Forget every open layer's history entry (used when the screen changes underneath them). */
function dropLayers(): void { if (depth > 0) { skipPops++; history.go(-depth); depth = 0; } }
function hideLeave(): void {
  clearTimeout(leaveTimer);
  const el = document.getElementById('leave');
  if (el) el.remove();
}
addEventListener('popstate', () => {
  if (skipPops > 0) { skipPops--; return; }
  if (depth > 0) { depth--; closeTop(); }
});
/** Android back. Returns true when the press was dealt with here; false lets the activity close the app. */
(window as unknown as { __tenkiBack: () => boolean }).__tenkiBack = (): boolean => {
  if (sheet || openDay) { closeTop(); return true; }
  if (document.getElementById('leave')) return false; // back again while the prompt is up: leave
  // Back on the main screen: ask first. Waiting or "Stay" dismisses the prompt.
  const el = document.createElement('div');
  el.id = 'leave'; el.className = 'tk-glass'; el.setAttribute('role', 'alertdialog');
  el.innerHTML = `<span class="label">${t('leaveAsk')}</span><span class="row"><button class="tk-btn tk-btn--quiet" data-act="stay">${t('stay')}</button><button class="tk-btn" data-act="leave">${t('leave')}</button></span>`;
  document.body.append(el);
  leaveTimer = window.setTimeout(hideLeave, 4000);
  return true;
};

function pick(id: string, from: 'rise' | 'left' | 'right' = 'rise'): void {
  locateSeq++;
  dropLayers();
  activeId = id; saveActive(id); openDay = null; sheet = null; forgetErrors();
  entrance = from; lastTemp = null; picked = null; held = false; heldAt = null;
  renderAll(); $('main').scrollTop = 0;
  void load(false);
}

function addPlace(p: Place): void {
  places = [...places.filter((x) => x.id !== p.id), p];
  savePlaces(places); results = []; searchSeq++;
  pick(p.id);
}

function removePlace(id: string): void {
  places = places.filter((p) => p.id !== id);
  savePlaces(places); dropForecast(id); cache.delete(id);
  if (activeId === id) { activeId = places[0]?.id ?? null; saveActive(activeId); forgetErrors(); entrance = 'rise'; lastTemp = null; }
  renderAll();
  void load(false);
}

let locateSeq = 0; // a place picked, a sheet closed or opened, or a second press: an answer to an earlier press no longer counts
async function useLocation(): Promise<void> {
  const say = (s: string): void => { for (const id of ['sheet-msg', 'welcome-msg']) { const m = document.getElementById(id); if (m) m.textContent = s; } };
  say('…');
  const asked = ++locateSeq;
  try {
    const at = await locate(), lat = Math.round(at.lat * 100) / 100, lon = Math.round(at.lon * 100) / 100; // about a kilometre is enough
    if (asked !== locateSeq) return; // it can take a while: whoever has moved on since stays where they are
    const was = places.find((p) => p.id === 'here');
    if (!was || was.lat !== lat || was.lon !== lon) { dropForecast('here'); cache.delete('here'); } // a new position must not show the old one's forecast
    addPlace({ id: 'here', name: '', region: `${lat.toFixed(2)}, ${lon.toFixed(2)}`, lat, lon, here: true });
  } catch { if (asked === locateSeq) say(t('locDenied')); }
}

let searchTimer = 0, searchSeq = 0;
let foundFor = '', addFirst = false; // what the results answer; Enter pressed before they came
function onSearch(q: string, wait = 250): void {
  clearTimeout(searchTimer);
  const seq = ++searchSeq; // an answer to what was typed before no longer counts
  addFirst = false;
  q = q.trim();
  const min = /[\u3040-\u30ff\u3400-\u9fff]/.test(q) ? 1 : 2; // one character is a word in Japanese and Chinese
  if (q.length < min) { results = []; foundFor = ''; renderResults(); return; }
  searchTimer = window.setTimeout(async () => {
    let msg = '', failed = false;
    try {
      const r = await searchPlaces(q, lang());
      if (seq !== searchSeq) return;
      results = r;
      if (!r.length) msg = t('noPlaces');
    } catch (e) {
      if (seq !== searchSeq) return;
      results = []; failed = true;
      msg = t(`why.${e instanceof FetchError ? e.kind : 'network'}`, { d: `HTTP ${e instanceof FetchError ? e.number : ''}` });
    }
    foundFor = failed ? '' : q; chosen = 0; // after an error, Enter asks again
    if (addFirst && results[0] && sheet === 'places') addPlace(results[0]); else renderResults(msg);
  }, wait);
}

/** Forgets what was found, and an answer that is still on its way. */
function stopSearch(): void { clearTimeout(searchTimer); searchSeq++; addFirst = false; results = []; foundFor = ''; }

function askAutostart(): void {
  if (DESKTOP) void import('@tauri-apps/plugin-autostart').then((a) => a.isEnabled()).then((v) => { if (v !== autostart) { autostart = v; if (sheet === 'settings') renderSheet(); } }).catch(() => {});
}

function openSettings(): void {
  if (sheet === 'problems') { back(); return; }
  if (!sheet) pushLayer();
  sheet = 'settings'; renderSheet();
  askAutostart();
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const id = el.dataset.id ?? '';
  switch (el.dataset.act) {
    case 'places': if (!sheet) pushLayer(); sheet = 'places'; stopSearch(); renderSheet(); break;
    case 'demo': {
      // Preview a kind of weather in the shoreline and sky; an empty value returns to the live forecast.
      const val = el.dataset.val ?? '';
      if (val) demo.base = demo.base === val ? null : val; else { demo.base = null; demo.hour = null; }
      renderMain(); renderSheet();
      break;
    }
    case 'now': backNow(); $('strip').scrollTo({ left: 0, behavior: 'smooth' }); break;
    case 'win': void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow()[el.dataset.val as 'close']()); break;
    case 'stay': hideLeave(); break;
    case 'leave': void import('@tauri-apps/api/core').then(({ invoke }) => invoke('quit')).catch(() => history.back()); break;
    case 'settings': openSettings(); break;
    case 'problems': void openProblems(); break;
    case 'problems-copy': void copyReport(); break;
    case 'problems-clear': void changeProblems(clearProblems()); break;
    case 'problems-keep': void changeProblems(recordProblems(el.dataset.val === '1')); break;
    case 'crashed-show': void openProblems(); // and the note goes
    // falls through
    case 'crashed-close': document.getElementById('crashed')?.remove(); break;
    case 'autostart': void setAutostart(el.dataset.val === '1'); break;
    case 'upd-check': void checkUpdate(); break;
    case 'upd-install': void installUpdate(); break;
    case 'upd-page': if (updLast?.page && !DESKTOP) phoneUpdate()?.open(updLast.page); else if (updLast?.page) void import('@tauri-apps/api/core').then(({ invoke }) => invoke('open_release_page', { url: updLast!.page })).catch(() => {}); break;
    case 'close': back(); break;
    case 'refresh': void load(true); break;
    case 'pick': pick(id); break;
    case 'remove': removePlace(id); break;
    case 'add': if (results[+id]) addPlace(results[+id]); break;
    case 'locate': void useLocation(); break;
    case 'day': {
      if (openDay === id) { back(); break; }
      if (!openDay) pushLayer();
      openDay = id; renderMain();
      // The hourly strip follows: it glides to the day that was opened.
      const strip = document.getElementById('strip'), mark = strip?.querySelector<HTMLElement>(`[data-day="${id}"]`);
      if (strip && openDay) strip.scrollTo({ left: mark ? mark.parentElement!.offsetLeft : 0, behavior: 'smooth' });
      break;
    }
    case 'set': {
      settings = { ...settings, [el.dataset.key!]: el.dataset.val } as Settings;
      saveSettings(settings); applySettings(); renderAll();
      break;
    }
  }
});
let previewFrame = 0;
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'q') onSearch(el.value);
  if (el.id === 'demo-hour') { demo.hour = +el.value; $('demo-hour-out').textContent = hourText(demo.hour); document.querySelector('#sheet [data-act="demo"][data-val=""]')?.removeAttribute('disabled'); cancelAnimationFrame(previewFrame); previewFrame = requestAnimationFrame(showMoment); }
});
// Letting go of the preview slider: the main page gets its way back to the live forecast.
document.addEventListener('change', (e) => { if ((e.target as HTMLElement).id === 'demo-hour') renderMain(); });
document.addEventListener('keydown', (e) => {
  if (e.isComposing) return; // Enter and Esc belong to the Japanese, Chinese or Korean input while it is converting
  if (e.key === 'Escape' && sheet) { e.preventDefault(); back(); }
  const q = e.target as HTMLInputElement;
  if (q.id !== 'q') return;
  if (e.key === 'Enter' && q.value.trim()) {
    if (foundFor === q.value.trim()) { if (results[chosen]) addPlace(results[chosen]); }
    else { onSearch(q.value, 0); addFirst = true; } // not looked up yet: add the first match when it comes
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step && results.length) {
    e.preventDefault();
    chosen = (chosen + step + results.length) % results.length;
    renderResults();
  }
});
if (DESKTOP) {
  // Keys and menus that belong to a web browser. F5 and Ctrl+R update the forecast instead of reloading the page.
  addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey && !e.altKey, k = e.key.toLowerCase();
    if (k === 'f5' || (ctrl && k === 'r')) { e.preventDefault(); if (!e.repeat) void load(true); }
    else if (k === 'f3' || k === 'f7' || (ctrl && /^[fgjpsu]$/.test(k))) e.preventDefault();
  }, true);
  addEventListener('contextmenu', (e) => { if (!(e.target as HTMLElement).closest('input')) e.preventDefault(); });
}

// Swipe left and right on the forecast to move between saved places.
let sx = 0, sy = 0;
$('main').addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
$('main').addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || places.length < 2 || (e.target as HTMLElement).closest('.ribbon')) return;
  const n = places.findIndex((p) => p === active());
  pick(places[(n + (dx < 0 ? 1 : -1) + places.length) % places.length].id, dx < 0 ? 'right' : 'left');
}, { passive: true });

// Pull down at the top of the forecast to refresh.
{
  const main = $('main'), tip = document.createElement('div');
  tip.id = 'pull'; tip.className = 'tk-glass'; tip.innerHTML = I.refresh; tip.setAttribute('aria-hidden', 'true');
  document.body.append(tip);
  let y0 = 0, x0 = 0, armed = false, dist = 0;
  const show = (d: number): void => { dist = d; tip.style.transform = `translate(-50%, ${d}px) rotate(${d * 4}deg)`; tip.style.opacity = String(Math.min(1, d / 50)); tip.classList.toggle('ready', d >= 64); };
  const rest = (): void => { tip.classList.remove('pulling', 'spin'); show(0); };
  main.addEventListener('touchstart', (e) => { armed = main.scrollTop <= 0 && !!active() && !sheet && !tip.classList.contains('spin'); y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; }, { passive: true });
  main.addEventListener('touchmove', (e) => {
    if (!armed) return;
    const dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
    if (main.scrollTop > 0 || (dist === 0 && (dy < 0 || Math.abs(dx) > Math.abs(dy)))) { armed = false; rest(); return; }
    tip.classList.add('pulling');
    show(Math.max(0, Math.min(110, dy * 0.5)));
  }, { passive: true });
  const end = (): void => {
    if (!armed) return;
    armed = false; tip.classList.remove('pulling');
    if (dist >= 64) { tip.classList.add('spin'); show(64); void load(true).finally(() => window.setTimeout(rest, 400)); } else rest();
  };
  main.addEventListener('touchend', end, { passive: true });
  main.addEventListener('touchcancel', end, { passive: true });
}

// Keep "now" current and refresh stale data while the window is visible.
// A hidden window (running as the tray widget) still refreshes, so the tray temperature stays right.
// The phone has no tray: nothing to keep right there while nobody looks.
const tick = (): void => { if (document.hidden && !DESKTOP) return; if (!document.hidden) { renderMain(); renderBar(); } void updateTray(); void load(status === 'error' && !document.hidden); };
setInterval(tick, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && picked !== null) { backNow(); document.getElementById('strip')?.scrollTo(0, 0); } // opened again, it shows now
  tick();
});
// When the network comes back (after sleep, or a dropped Wi-Fi), update straight away instead of waiting.
addEventListener('online', () => { if (status === 'error' || failKind) void load(true); });

// Windows or the phone got another language while Tenki was open.
addEventListener('languagechange', () => { if (settings.lang === 'auto') { applySettings(); renderAll(); } });

// ---------- start: paint the cached forecast first, then refresh ----------
ambient.start(DESKTOP); // one 30 fps clock for everything that moves; rests when nobody is looking
applySettings();
renderAll();
void load(false);

if (NATIVE) void endedBadly().then((yes) => { if (yes) sayEndedBadly(); }).catch(() => {});

// On Windows: take over, once, the theme and language picked in Tenki Setup.
if (DESKTOP) {
  void import('@tauri-apps/api/core').then(({ invoke }) => invoke<[string | null, string | null]>('first_run')).then(([theme, picked]) => {
    if (!theme && !picked) return;
    if (theme && THEMES.some((x) => x.id === theme)) settings.theme = theme;
    if (LANGS.some((l) => l.id === picked)) settings.lang = picked as Settings['lang'];
    saveSettings(settings); applySettings(); renderAll();
  }).catch(() => {});
}
// `tenki.exe --settings` (the suite's hub uses it), also while Tenki is already running.
if (DESKTOP) {
  void import('@tauri-apps/api/event').then(({ listen }) => listen('open-settings', openSettings)).catch(() => {});
  void import('@tauri-apps/api/core').then(({ invoke }) => invoke<boolean>('wants_settings')).then((yes) => { if (yes) openSettings(); }).catch(() => {});
}
