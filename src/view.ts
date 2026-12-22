// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The view out of the window: puts the sky (scene.ts), the place (scenes.ts) and what falls in front of it (fall.ts)
// together, lights all of it for one sun and one weather, and eases from one state to the next.
import { ambient } from './ambient';
import { createFall } from './fall';
import { createScene, type Paint, type RGB, type SceneState } from './scene';
import { draw as drawLand, HORIZON, LANDS, type Land, type Tone } from './scenes';

const KEYS = ['sun', 'across', 'cover', 'rain', 'snow', 'fog', 'storm'] as const;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number): number => { const f = clamp((v - a) / (b - a)); return f * f * (3 - 2 * f); };
const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const mix = (a: RGB, b: RGB, f: number): RGB => a.map((v, i) => v + (b[i] - v) * f) as RGB;
const css = (c: RGB): string => `rgb(${c.map((v) => Math.round(clamp(v) * 255)).join(' ')})`;

/** Mixes a day, dusk and night colour for a sun elevation. */
function tone(t: Tone, sun: number): RGB {
  const day = smooth(-0.08, 0.3, sun), dusk = clamp(1 - Math.abs(sun - 0.02) / 0.32) ** 2;
  return mix(mix(rgb(t[2]), rgb(t[0]), day), rgb(t[1]), dusk * 0.9);
}
const SNOW: Tone = ['#ffffff', '#ffdcd6', '#8294c2'];
const WHITENS = /^(far|mid|land|cliff|ground|bank|field2?|grass|hill2?|mount|shade|near|low|leaf|stone|roof|thatch|wood|dark|tree)$/;

/** The CSS variables a landscape is painted with. */
function light(l: Land, s: SceneState): [string, string][] {
  const dull = smooth(0.5, 1, s.cover), plain = l.look === 2 || l.look === 3 || l.look === 4;
  const out = Object.entries(l.tones).map(([name, t]): [string, string] => {
    let c = tone(t, s.sun);
    if (!plain) {
      const g = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
      c = mix(c, [g, g, g * 1.04], dull * 0.32).map((v) => v * (1 - 0.1 * dull - 0.22 * s.storm)) as RGB;
      if (s.snow > 0.05 && WHITENS.test(name)) c = mix(c, tone(SNOW, s.sun), s.snow * (/wood|dark|tree/.test(name) ? 0.28 : name === 'roof' ? 0.4 : 0.62));
    }
    return [`--l-${name}`, css(c)];
  });
  out.push(['--fair', (1 - dull * 0.85).toFixed(2)], ['--lit', Math.max(smooth(0.16, -0.08, s.sun), s.storm * 0.75, s.fog * 0.4).toFixed(2)], ['--day', (smooth(-0.1, 0.1, s.sun) * (1 - s.storm)).toFixed(2)]);
  return out;
}

/** A small still picture of a place, for the theme list. It never changes, and Settings asks for all of them at every click. */
const thumbs = new Map<string, string>();
export function thumb(id: string): string {
  const made = thumbs.get(id);
  if (made) return made;
  const l = LANDS[id], s: SceneState = { sun: l.show, across: 0.5, cover: 0.2, rain: 0, snow: 0, fog: 0, storm: 0 };
  const x = Math.min(520, Math.max(0, l.focus - 560)), vars = light(l, s).map(([k, v]) => `${k}:${v}`).join(';');
  const sun = l.look === 3 ? '<circle cx="1080" cy="390" r="170" fill="#ff5aa0"/><path d="M900,430h360M900,400h360M900,372h360" stroke="#3a1260" stroke-width="9"/>' : l.look === 4 ? '<circle cx="1440" cy="130" r="46" fill="#c8402c"/>' : '';
  const svg = `<svg class="thumb" viewBox="${x} 60 1080 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style="background:linear-gradient(${css(tone(l.zenith, l.show))},${css(tone(l.horizon, l.show))} 68%);${vars}"><path d="M0,${HORIZON}H1600V900H0Z" fill="${css(mix(tone(l.deep, l.show), tone(l.horizon, l.show), l.sea ? 0.35 : 0))}"/>${sun}${drawLand(id).join('')}</svg>`;
  thumbs.set(id, svg);
  return svg;
}

export function createView(root: HTMLElement) {
  root.innerHTML = '<canvas class="v-sky"></canvas><div class="v-land"><svg></svg><svg class="v-live"></svg></div><div class="v-mist"></div><canvas class="v-fall"></canvas><div class="v-scrim"></div><div class="v-veil"></div>';
  const el = (s: string): HTMLElement => root.querySelector(s)!;
  const box = el('.v-land'), mist = el('.v-mist');
  const gl = createScene(el('.v-sky') as HTMLCanvasElement, () => kick()), fall = createFall(el('.v-fall') as HTMLCanvasElement);
  let id = '', land: Land, cur: SceneState | null = null, goal: SceneState | null = null;
  let moving = true, running = false, litAt = 0, litKey = '', W = 1, H = 1, scale = 1, left = 0, top = 0, hor = 0.5, quick = 1;
  let px = 0, py = 0, tx = 0, ty = 0, beat = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });

  /** Lays the 1600 by 900 drawing into the window: its horizon on ours, its subject right of the middle. */
  function layout(): void {
    W = root.clientWidth; H = root.clientHeight;
    if (!land || !W) return;
    const narrow = W < 720;
    hor = narrow ? 0.53 : 0.47;
    scale = narrow ? Math.max(W / 690, (H * 0.27) / 432) : Math.max(W / 1560, (H * (1 - hor)) / 432);
    top = H * hor - HORIZON * scale;
    left = Math.min(0, Math.max(W - 1600 * scale, W * (narrow ? 0.6 : 0.69) - land.focus * scale));
    for (const s of box.children as unknown as SVGElement[]) s.setAttribute('style', `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${(1600 * scale).toFixed(1)}px;height:${(900 * scale).toFixed(1)}px`);
    root.style.setProperty('--hor', `${hor * 100}%`);
    root.style.setProperty('--end', `${(top + 900 * scale).toFixed(0)}px`);
    kick();
  }

  function relight(t: number): void {
    const s = cur!, key = KEYS.map((k) => Math.round(s[k] * 60)).join();
    if (key === litKey || t - litAt < 60) return;
    litKey = key; litAt = t;
    for (const [k, v] of light(land, s)) box.style.setProperty(k, v);
    mist.style.opacity = (s.fog * 0.86).toFixed(2);
    mist.style.setProperty('--mist', css(mix(tone(land.horizon, s.sun), tone(['#dfe4ea', '#d9bfb8', '#2b3142'], s.sun), 0.7)));
  }

  function draw(t: number, dt: number): void {
    if (!cur || !goal || !land) return;
    const k = 1 - Math.exp(-dt * 2.4 * quick);
    for (const key of KEYS) cur[key] += (goal[key] - cur[key]) * k;
    const on = moving && !still.matches, s = cur, c = (x: Tone): RGB => tone(x, s.sun);
    const flash = fall.draw(s, t, on ? dt : 0, W, H, (x, y) => [left + x * scale, top + y * scale], smooth(-0.1, 0.3, s.sun));
    const paint: Paint = { zenith: c(land.zenith), horizon: c(land.horizon), cloud: c(land.cloud), deep: c(land.deep), look: land.look ?? 0, sea: !!land.sea, beach: !!land.beach, aurora: !!land.aurora, hor: 1 - hor, focus: (left + land.focus * scale) / W };
    // Clouds and water drift slowly, so a settled sky is painted on every second beat: half the work, same look.
    if (!dt || flash || dt < 0.002 || beat++ % 2 === 0 || KEYS.some((x) => Math.abs(goal![x] - s[x]) > 0.004)) gl.draw(s, paint, on ? t : 40000, flash, W, H);
    relight(t);
    if (on) { px += (tx - px) * Math.min(1, dt * 3); py += (ty - py) * Math.min(1, dt * 3); box.style.transform = `translate(${(-px * 14).toFixed(1)}px, ${(-py * 7).toFixed(1)}px) scale(1.012)`; }
  }
  function tick(t: number, dt: number): void {
    draw(t, dt);
    const settling = !!cur && !!goal && (KEYS.some((k) => Math.abs(goal![k] - cur![k]) > 0.002) || performance.now() - litAt < 100);
    if (!((moving && !still.matches) || settling) || root.hidden) { ambient.remove(tick); running = false; }
  }
  function kick(): void { if (!running && cur && !root.hidden) { running = true; ambient.add(tick); } }
  function snap(): void { if (goal) { cur = { ...goal }; litKey = ''; litAt = 0; beat = 0; draw(performance.now(), 0.016); } }
  addEventListener('resize', () => { layout(); if (ambient.resting && !document.hidden) snap(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

  return {
    /** Go to a place (a theme's id). */
    theme(next: string): void {
      if (next === id) return;
      const first = !id;
      id = LANDS[next] ? next : 'abyss'; land = LANDS[id];
      root.dataset.land = id; root.dataset.look = String(land.look ?? 0);
      const [a, b] = drawLand(id);
      box.children[0].innerHTML = a; box.children[1].innerHTML = b;
      for (const s of box.children as unknown as SVGElement[]) s.setAttribute('viewBox', '0 0 1600 900');
      box.removeAttribute('style'); litKey = ''; litAt = 0;
      fall.theme(land); layout();
      if (!first && !still.matches) root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
      if (cur) draw(performance.now(), 0.001);
    },
    /** Aim at a state. The first call jumps straight to it, later ones ease; `speed` above 1 eases faster. */
    set(state: SceneState, move: boolean, speed = 1): void {
      goal = { ...state }; quick = speed;
      if (!cur) { cur = { ...state }; draw(performance.now(), 0.001); }
      // Midnight to noon must not run the sun backwards through the window: jump when it would cross most of the sky.
      if (Math.abs(goal.across - cur.across) > 0.6) cur.across = goal.across;
      moving = move; kick();
      if (ambient.resting && !document.hidden) snap(); // visible but out of focus: the clock rests, the hour still moves on
    },
    show(on: boolean): void { if (root.hidden === !on) return; root.hidden = !on; if (on) layout(); },
    /** Jump to the target and paint now (tests and pictures). */
    snap,
  };
}
