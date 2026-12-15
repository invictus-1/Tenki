// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The scale beside the wind graphs, and what counts as windy. No page in here, so the tests can read it.

/** A day with this much wind (km/h) gets a mark in the row of days; from the second one on it's strong. */
export const WINDY = 30, STRONG = 55;

/** The scale for a graph that has to reach `max`: round numbers, five lines at most. It never ends below `least`, so a
 *  breeze doesn't look like a storm. */
export function windScale(max: number, least: number): { top: number; marks: number[] } {
  const top = Math.max(max, least), step = [1, 2, 5, 10, 20, 50, 100].find((s) => top / s < 6) ?? 200;
  return { top, marks: Array.from({ length: Math.floor(top / step) }, (_, k) => (k + 1) * step) };
}

/** A zero in an old cache is ambiguous. Show a dash until the next forecast. */
export function peakGust(hours: { wind: number; gust: number; hasGust?: boolean }[]): number | null {
  const readings = hours.filter((h) => h.hasGust ?? (h.gust > 0));
  const peak = Math.max(...readings.map((h) => h.gust));
  return readings.length && hours.every((h) => peak >= h.wind) ? peak : null;
}
