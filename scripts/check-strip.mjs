// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Call checkStrip() in the browser on a test forecast with at least two days of hours.
// No connection or native bridge needed. Test a wheel movement while the mouse stays still.
export async function checkStrip() {
  const strip = document.getElementById('strip'), at = document.getElementById('at');
  strip.scrollIntoView({ block: 'center', behavior: 'instant' });
  if (document.getElementById('bar').getBoundingClientRect().top < 0) throw new Error('The header scrolled off screen.');
  const r = strip.getBoundingClientRect(), x = Math.round(r.left + r.width / 2);
  const pointer = (type, button = 0) => strip.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerType: 'mouse', button, clientX: x, clientY: r.top + 100,
  }));
  const paint = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  const tap = (button) => { pointer('pointerdown', button); pointer('pointerup', button); };
  const hour = () => Number(strip.getAttribute('aria-valuenow'));
  const pinned = () => !document.getElementById('back-now').hidden;
  pointer('pointermove');
  await paint();
  const initial = hour();
  strip.scrollLeft += 350;
  await paint();
  const follows = hour() === initial + 7 && Math.abs(at.getBoundingClientRect().left - x) < 2;
  tap(2);
  const secondary = pinned();
  if (secondary) tap(0);
  tap(0);
  const selected = hour();
  strip.scrollLeft += 100;
  await paint();
  const kept = pinned() && hour() === selected;
  strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  if (!follows || secondary || !kept || pinned() || hour() !== 0) {
    throw new Error(JSON.stringify({ follows, secondary, kept, escaped: !pinned() && hour() === 0 }));
  }
}

// Use only with a fixed synthetic forecast, an offline fetch stub and at least two days of hours.
export function checkHeldClock() {
  const now = Date.now;
  const get = id => document.getElementById(id);
  const key = key => get('strip').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  const refresh = () => document.dispatchEvent(new Event('visibilitychange'));
  try {
    key('PageDown');
    const when = get('when').textContent;
    Date.now = () => now() + 3600000;
    refresh();
    if (!when || get('when').textContent !== when || get('strip').getAttribute('aria-valuenow') !== '23') {
      throw new Error('The selected time moved with the start of the ribbon.');
    }
  } finally {
    Date.now = now;
    key('Escape');
    refresh();
  }
}
