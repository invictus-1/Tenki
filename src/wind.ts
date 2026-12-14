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

/** A missing gust is stored as zero. A peak below the steady wind cannot describe this period. */
export function peakGust(hours: { wind: number; gust: number }[]): number | null {
  const peak = Math.max(...hours.map((h) => h.gust));
  return hours.length && hours.every((h) => peak >= h.wind) ? peak : null;
}
