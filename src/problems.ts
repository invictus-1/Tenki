// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The problem log (src-tauri/src/problems.rs), from the page's side. An error in the page is noted as a line and a
// column of Tenki's own code, never with its text, which can hold a place or an address with one in it.

/** Something that went wrong. `when` is "2026-12-12 16:40", local on Windows and UTC on Android; `spot` a source file and line. */
export interface Problem { when: string; version: string; place: string; what: string; fix: string; code: number; detail: string; spot: string; times: number; }
/** `kept` is false where Tenki runs as administrator: it keeps no list then. */
export interface ProblemLog { on: boolean; kept: boolean; list: Problem[]; report: string; }

/** What the page can say went wrong. The words are in `app_problem` (src-tauri/src/trouble.rs). */
export type What = 'network' | 'timeout' | 'limit' | 'http' | 'data' | 'windows' | 'model' | 'tray' | 'autostart' | 'save' | 'scene' | 'update-check' | 'update-download' | 'update-unsafe' | 'update-start';

const APP = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
async function ask<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

/** `number`: the web's answer (503), or Windows' own number for a connection that failed. */
export function noteProblem(what: What, number = 0): void {
  if (APP) ask('app_problem', { what, number: Number.isInteger(number) && Math.abs(number) < 2 ** 31 ? number : 0 }).catch(() => {});
}

export const readProblems = (): Promise<ProblemLog> => ask('problem_log');
export const clearProblems = (): Promise<boolean> => ask('clear_problems');
export const recordProblems = (on: boolean): Promise<boolean> => ask('record_problems', { on });
export const endedBadly = (): Promise<boolean> => ask('ended_badly');

/** Plenty to see what's wrong. An error on every frame mustn't keep Tenki busy, and it runs for weeks. */
let left = 40, since = 0;
/** No connection is worth a line only once it has lasted a minute. Wi-Fi often comes a little after Windows does, and
 *  a line each time would tell when this PC is switched on. After a pause of ten minutes, like sleep, it counts anew. */
export function outage(): { failed(now: number): boolean; over(): void } {
  let since = 0, last = 0;
  return {
    failed(now) { if (!since || now - last > 600_000) since = now; last = now; return now - since >= 60_000; },
    over() { since = 0; },
  };
}

export function notePage(error: unknown): void {
  if (!APP || !(error instanceof Error)) return;
  if (Date.now() - since > 3600_000) { left = 40; since = Date.now(); }
  if (left-- <= 0) return;
  const [line, column] = placeOf(error);
  ask('page_problem', { line, column }).catch(() => {});
}

/** The line and column where an error started, from its stack. The text in front is cut off first, and only places in
 *  Tenki's own files count. */
export function placeOf(error: unknown): [number, number] {
  if (!(error instanceof Error) || typeof error.stack !== 'string' || !error.message) return [0, 0];
  const at = error.stack.indexOf(error.message);
  if (at < 0) return [0, 0]; // can't tell the text from the places
  const n = (x: string): number => (Number(x) < 1e9 ? Number(x) : 0);
  for (const call of error.stack.slice(at + error.message.length).split('\n').slice(1)) {
    const m = /^\s+at (?:.* \()?(https?:\/\/[^\s()]+?):(\d+):(\d+)\)?$/.exec(call);
    if (m && m[1].startsWith(`${location.origin}/`)) return [n(m[2]), n(m[3])];
  }
  return [0, 0];
}

export function watchPage(): void {
  // Files that don't load, and the browser's remarks about measuring late, come without an error.
  addEventListener('error', (e) => notePage(e.error));
  // Anything else thrown is an answer from Tenki's other half.
  addEventListener('unhandledrejection', (e) => notePage(e.reason));
}
