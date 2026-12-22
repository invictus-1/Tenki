// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Open-Meteo: one multi-model forecast request per place, the place search, and the device's position.
import { blend, MODELS, HOURLY_VARS, type Forecast } from './blend';
import type { Lang } from './i18n';
import { noteProblem, notePage, outage } from './problems';
import type { Place } from './store';

/** Why a request failed, in words the app can show. The text is for nobody but the code here: it can hold the address, and so the place. */
export type FailKind = 'network' | 'timeout' | 'limit' | 'http' | 'data';
export class FetchError extends Error {
  /** `number`: the web's answer (503), or Windows' own number for a connection that failed. */
  constructor(public kind: FailKind, detail: string, public number = 0) { super(detail); }
}

const DESKTOP = '__TAURI_INTERNALS__' in window && !/Android/i.test(navigator.userAgent);

/** One GET through the web view. Every failure becomes a FetchError that says what went wrong. */
async function viaWebView(url: string, ms: number): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  let res: Response, text: string;
  try {
    res = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    text = await res.text(); // inside the time limit: a connection can also stall halfway
  } catch (e) {
    throw ctl.signal.aborted ? new FetchError('timeout', `no answer in ${ms / 1000} s`) : new FetchError('network', String((e as Error)?.message ?? e));
  } finally { clearTimeout(timer); }
  return parse(res.status, text);
}

/** The same GET made by Tenki's own Windows process, outside the web view (see `fetch_text` in lib.rs). */
async function viaNative(url: string, ms: number): Promise<any> {
  const { invoke } = await import('@tauri-apps/api/core');
  let r: [number, string];
  try {
    r = await invoke<[number, string]>('fetch_text', { url, timeoutMs: ms });
  } catch (e) {
    const [late, number] = Array.isArray(e) ? (e as [boolean, number]) : [false, 0];
    throw new FetchError(late ? 'timeout' : 'network', 'no connection through Windows either', number);
  }
  return parse(r[0], r[1]);
}

function parse(status: number, text: string): any {
  let j: any = null;
  try { j = JSON.parse(text); } catch { /* not JSON */ }
  if (status === 429) throw new FetchError('limit', j?.reason ?? 'HTTP 429');
  if (status < 200 || status >= 300) throw new FetchError('http', `HTTP ${status}${j?.reason ? `: ${j.reason}` : ''}`, status);
  if (!j) throw new FetchError('data', 'the answer was not JSON');
  if (j.error) throw new FetchError(/limit/i.test(j.reason ?? '') ? 'limit' : 'data', j.reason ?? 'error');
  return j;
}

/** Which way a request went, for the connection log. */
export interface Trip { route: 'web' | 'native' }

async function getJson(url: string, ms = 20000, trip: Trip = { route: 'web' }): Promise<any> {
  trip.route = 'web';
  try {
    return await viaWebView(url, ms);
  } catch (e) {
    // On Windows, a web view can lose its network after the computer sleeps while Windows itself is fine.
    // When the web view cannot connect at all, ask Tenki's own process to make the same request.
    if (!DESKTOP || !(e instanceof FetchError) || (e.kind !== 'network' && e.kind !== 'timeout')) throw e;
    trip.route = 'native';
    return viaNative(url, ms);
  }
}

/** Models Open-Meteo no longer knows. One unknown name makes it refuse the whole request. */
const gone = new Set<string>();

const offline = outage();

export async function fetchForecast(p: Place, trip: Trip = { route: 'web' }): Promise<Forecast> {
  try {
    const fc = await askForecast(p, trip);
    offline.over();
    if (trip.route === 'native') noteProblem('windows');
    return fc;
  } catch (e) {
    const off = e instanceof FetchError && (e.kind === 'network' || e.kind === 'timeout');
    if (!off) offline.over();
    if (!(e instanceof FetchError)) { noteProblem('data'); notePage(e); }
    else if (!off || offline.failed(Date.now())) noteProblem(e.kind, e.number);
    throw e;
  }
}

async function askForecast(p: Place, trip: Trip): Promise<Forecast> {
  // Your own position is only sent to about a kilometre; a forecast needs no more.
  const digits = p.here ? 2 : 4;
  let raw: any;
  while (!raw) {
    const models = MODELS.filter((m) => !gone.has(m.id));
    const q = new URLSearchParams({
      latitude: p.lat.toFixed(digits), longitude: p.lon.toFixed(digits),
      hourly: HOURLY_VARS.join(','), daily: 'sunrise,sunset',
      models: models.map((m) => m.id).join(','), forecast_days: '10', timezone: 'auto',
    });
    try {
      raw = await getJson(`https://api.open-meteo.com/v1/forecast?${q}`, 20000, trip);
    } catch (e) {
      const bad = e instanceof FetchError && e.kind === 'http' ? models.find((m) => e.message.includes(m.id)) : undefined;
      if (!bad || models.length < 3) throw e;
      gone.add(bad.id); // go on without it
      noteProblem('model');
    }
  }
  const fc = blend(raw, Date.now());
  if (!fc.hours.length) throw new FetchError('data', 'the forecast was empty');
  return fc;
}

export async function searchPlaces(name: string, lang: Lang): Promise<Place[]> {
  const q = new URLSearchParams({ name, count: '8', language: lang, format: 'json' });
  const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${q}`, 8000);
  return (j.results ?? []).map((r: any): Place => ({
    id: String(r.id), name: r.name, region: [r.admin1, r.country].filter((x) => x && x !== r.name).join(', '), lat: r.latitude, lon: r.longitude,
  }));
}

/** The device's position: the Tauri plugin on Android (it asks for the permission), the browser API elsewhere. */
export async function locate(): Promise<{ lat: number; lon: number }> {
  if ('__TAURI_INTERNALS__' in window && /Android/i.test(navigator.userAgent)) {
    const geo = await import('@tauri-apps/plugin-geolocation');
    // About a kilometre is enough. Only a phone that can't tell without the exact position (before Android 12) is asked for it.
    let perm = await geo.checkPermissions();
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') perm = await geo.requestPermissions(['coarseLocation']);
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') throw new Error('denied');
    const ask = async (): Promise<{ lat: number; lon: number }> => {
      const pos = await geo.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
      return { lat: pos.coords.latitude, lon: pos.coords.longitude };
    };
    try { return await ask(); } catch (e) {
      if (perm.location === 'granted' || /Android (1[2-9]|[2-9]\d)/.test(navigator.userAgent)) throw e;
      if ((await geo.requestPermissions(['location', 'coarseLocation'])).location !== 'granted') throw e;
      return ask();
    }
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(err), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  });
}
