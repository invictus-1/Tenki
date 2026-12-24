// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Settings, saved places and cached forecasts, all in localStorage so the first frame needs no network.
import type { Forecast } from './blend';
import { LANGS, type Choice } from './i18n';
import { noteProblem } from './problems';
import { LANDS } from './scenes';

/** `lang`: one of the languages, or `auto` for the one Windows or the phone uses. */
export interface Settings { lang: Choice; theme: string; temp: 'c' | 'f'; wind: 'kmh' | 'ms' | 'mph'; precip: 'mm' | 'in'; sky: 'on' | 'still' | 'off'; }
export interface Place { id: string; name: string; region: string; lat: number; lon: number; here?: boolean; }

function read<T>(key: string, fallback: T): T {
  try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { noteProblem('save'); /* storage full or blocked: the app still works, uncached */ }
}

const KNOWN = { lang: ['auto', ...LANGS.map((l) => l.id)], theme: Object.keys(LANDS), temp: ['c', 'f'], wind: ['kmh', 'ms', 'mph'], precip: ['mm', 'in'], sky: ['on', 'still', 'off'] };

export function loadSettings(): Settings {
  const saved = read<Partial<Settings> | null>('tenki.settings', {}) ?? {};
  // A value this version doesn't know (a damaged file, an older or newer Tenki) falls back to the default.
  for (const [key, known] of Object.entries(KNOWN)) if (!known.includes(String(saved[key as keyof Settings]))) delete saved[key as keyof Settings];
  // Rain and snow amounts default to inches for anyone who already reads temperatures in °F.
  return { lang: 'auto', theme: 'abyss', temp: 'c', wind: 'kmh', precip: saved.temp === 'f' ? 'in' : 'mm', sky: 'on', ...saved };
}
export const saveSettings = (s: Settings): void => write('tenki.settings', s);

export const loadPlaces = (): Place[] => { const p = read<Place[]>('tenki.places', []); return Array.isArray(p) ? p.filter((x) => x && x.id && Number.isFinite(x.lat) && Number.isFinite(x.lon)) : []; };
export const savePlaces = (p: Place[]): void => write('tenki.places', p);
export const loadActive = (): string | null => read<string | null>('tenki.active', null);
export const saveActive = (id: string | null): void => write('tenki.active', id);

export function loadForecast(id: string): Forecast | null {
  const fc = read<Forecast | null>(`tenki.fc.${id}`, null);
  return fc && fc.v === 3 && fc.hours?.length ? fc : null; // older caches lack rain and snow totals
}
export const saveForecast = (id: string, fc: Forecast): void => write(`tenki.fc.${id}`, fc);
/** One forecast request, kept so Settings can show how updates go. Never for which place, nor an error's text: that can hold
 *  the address, which says where the place is. `status` is the web's answer (503). */
export interface LogEntry { at: number; ok: boolean; ms: number; route: 'web' | 'native'; kind?: string; status?: number; }
export const loadLog = (): LogEntry[] => { const l = read<LogEntry[]>('tenki.updates', []); return Array.isArray(l) ? l : []; };
export const addLog = (e: LogEntry): void => write('tenki.updates', [e, ...loadLog()].slice(0, 40));
/** Up to 0.5.0 the log had the places' names in it. */
export function dropOldLog(): void { try { localStorage.removeItem('tenki.log'); } catch { /* nothing to drop */ } }

export function dropForecast(id: string): void { try { localStorage.removeItem(`tenki.fc.${id}`); } catch { /* nothing to drop */ } }
