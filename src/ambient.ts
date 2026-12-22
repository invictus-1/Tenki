// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The ambient clock: one 30 fps heartbeat for everything that moves on its own (the sky, the shoreline, and every
// looping CSS animation such as the hero icon, the wind vane and the sun's pulse).
//
// Why: a web view draws as fast as the display allows. On a 160 Hz monitor that was about 240 frames a second, and
// every frame also redrew the glass blur behind each card. Here, looping CSS animations are paused and stepped by
// hand 30 times a second, and the canvases draw on the same beat, so the page produces at most 30 frames a second.
//
// It stops completely when nobody is looking: when the page is hidden (minimised, closed to the tray, app in the
// background), and on Windows when Tenki has been out of focus for IDLE_MS. One click, key or mouse move resumes it.
export type Tick = (now: number, dt: number) => void;

const FRAME_MS = 1000 / 30;
const IDLE_MS = 20_000;
const subs = new Set<Tick>();
let timer = 0, raf = 0, last = 0, idle = false, calm = false, idleTimer = 0, freezeTimer = 0;

/** Looping CSS animations: pause each (so the browser stops running it every frame) and move it on by `dt` ms. */
function stepLoops(dt: number): boolean {
  let any = false;
  for (const a of document.getAnimations()) {
    if (a.effect?.getComputedTiming().iterations !== Infinity) continue; // one-off entrances run natively
    if (a.playState !== 'paused') a.pause();
    if (dt) a.currentTime = (Number(a.currentTime) || 0) + dt;
    any = true;
  }
  return any;
}

function run(now: number): void {
  raf = 0;
  if (document.hidden || idle) return;
  const dt = last ? Math.min(100, now - last) : FRAME_MS;
  last = now;
  calm = !stepLoops(dt) && !subs.size;
  for (const f of [...subs]) f(now, dt / 1000);
  schedule();
}

/** Ask for the next beat: wait out the rest of this frame's 33 ms, then draw in step with the display. */
function schedule(): void {
  if (timer || raf || document.hidden || idle) return;
  const wait = calm ? 400 : Math.max(0, last + FRAME_MS - performance.now() - 4); // nothing moves: only look now and then
  timer = window.setTimeout(() => { timer = 0; raf = requestAnimationFrame(run); }, wait);
}

/** While frozen, loops the page adds (a re-render every few minutes) are paused too, so nothing runs unseen. */
function freeze(): void {
  stepLoops(0);
  clearInterval(freezeTimer);
  freezeTimer = window.setInterval(() => stepLoops(0), 1500);
}

function setIdle(on: boolean): void {
  if (on === idle) return;
  idle = on;
  if (on) freeze();
  else { clearInterval(freezeTimer); last = 0; schedule(); }
}

export const ambient = {
  /** Call `f` on every beat until removed. */
  add(f: Tick): void { subs.add(f); if (calm) { calm = false; clearTimeout(timer); timer = 0; } schedule(); },
  remove(f: Tick): void { subs.delete(f); },
  /** True while the clock is stopped because nobody is looking. */
  get resting(): boolean { return idle || document.hidden; },
  /** Watch the window: on Windows, rest after a while out of focus. Call once at start. */
  start(desktop: boolean): void {
    document.addEventListener('visibilitychange', () => { if (document.hidden || idle) freeze(); else { clearInterval(freezeTimer); last = 0; schedule(); } }); // back without the focus: still at rest
    if (desktop) {
      const wake = (): void => { clearTimeout(idleTimer); setIdle(false); if (!document.hasFocus()) idleTimer = window.setTimeout(() => setIdle(true), IDLE_MS); };
      addEventListener('blur', () => { clearTimeout(idleTimer); idleTimer = window.setTimeout(() => setIdle(true), IDLE_MS); });
      addEventListener('focus', wake);
      addEventListener('pointermove', wake, { passive: true });
      addEventListener('keydown', wake);
      if (!document.hasFocus()) idleTimer = window.setTimeout(() => setIdle(true), IDLE_MS);
    }
    schedule();
  },
};
