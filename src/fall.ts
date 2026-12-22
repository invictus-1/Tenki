// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// What falls and flies in front of the landscape: rain, snow, lightning, now and then a shooting star, and the place's
// own petals, leaves, fireflies or sparks. One 2D canvas at a reduced resolution, so a 4K window costs about the same
// as a small one.
import type { Land } from './scenes';
import type { SceneState } from './scene';

interface Bit { x: number; y: number; z: number; p: number; }
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const bits = (n: number): Bit[] => Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: rand(0.35, 1), p: rand(0, 6.283) }));

export function createFall(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!;
  const drops = bits(420), flakes = bits(340);
  let air = bits(0), land: Land, W = 0, H = 0, flashAt = 0, bolt: [number, number][] = [], painted = false, meteorAt = 0, meteor = [0, 0, 0, 0];

  return {
    theme(l: Land): void { land = l; air = bits(l.air?.n ?? 0); },
    /** Draws one frame and returns how bright the lightning is right now (0..1). */
    draw(s: SceneState, t: number, dt: number, w: number, h: number, at: (x: number, y: number) => [number, number], light: number): number {
      W = w; H = h;
      const pixel = land.look === 1, k = pixel ? 1 / Math.max(3, Math.round(h / 260)) : Math.min(0.8, Math.sqrt(700000 / Math.max(1, w * h)));
      const cw = Math.round(w * k), ch = Math.round(h * k), sec = t / 1000;
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; painted = false; }
      g.setTransform(k, 0, 0, k, 0, 0); // everything below is in CSS pixels
      if (painted) { g.clearRect(0, 0, W, H); painted = false; } // clearing an empty layer would blur every card over it again
      const ink = land.look === 4, size = Math.min(1.3, Math.max(0.8, H / 800)), amount = Math.min(1, (W * H) / 900000);

      if (s.rain > 0.02) {
        painted = true;
        const heavy = s.rain > 0.5, n = drops.length * amount * Math.min(1, s.rain * 0.9 + 0.1);
        g.strokeStyle = land.look === 2 ? 'rgba(120,255,160,.5)' : ink ? 'rgba(60,62,70,.5)' : light > 0.6 ? 'rgba(225,238,255,.62)' : 'rgba(170,198,235,.45)';
        g.lineWidth = Math.max(1.25 * size, 1 / k); g.lineCap = 'butt'; g.beginPath();
        for (let i = 0; i < n; i++) {
          const d = drops[i], v = (heavy ? 1.5 : 0.8) * (0.6 + 0.7 * d.z), len = (heavy ? 30 : 13) * d.z * size;
          d.y += v * dt; if (d.y > 1.05) { d.y = -0.05; d.x = Math.random() * 1.2; }
          const x = (d.x * 1.2 - d.y * 0.1) * W, y = d.y * H;
          g.moveTo(x, y); g.lineTo(x - len * 0.13, y + len);
        }
        g.stroke();
      }
      if (s.snow > 0.02) {
        painted = true;
        g.fillStyle = ink ? 'rgba(120,126,138,.6)' : land.look === 2 ? 'rgba(190,255,205,.8)' : 'rgba(255,255,255,.86)'; g.beginPath();
        for (let i = 0; i < flakes.length * amount * s.snow; i++) {
          const f = flakes[i], r = (0.8 + 2.4 * f.z * f.z) * size;
          f.y += (0.035 + 0.075 * f.z) * dt; if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
          const x = f.x * W + Math.sin(sec * 0.7 + f.p) * 18 * f.z, y = f.y * H;
          if (pixel) g.rect(x, y, 2.4 / k * f.z, 2.4 / k * f.z); else { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.283); }
        }
        g.fill();
      }

      // The place's own air
      const a = land.air, day = light > 0.45;
      const share = !a || (a.when === 'night' && day) || (a.when === 'day' && !day) || s.rain > 0.5 ? 0 : a.n * (W < 700 ? 0.5 : 1);
      if (share > 0) painted = true;
      for (let i = 0; i < share; i++) {
        const b = air[i], tone = a!.tones[i % a!.tones.length], z = b.z * size;
        g.fillStyle = tone;
        if (a!.kind === 'petal' || a!.kind === 'leaf') {
          b.y += (0.035 + 0.045 * b.z) * dt; b.x -= (0.02 + 0.02 * Math.sin(sec * 0.6 + b.p)) * dt;
          if (b.y > 1.03 || b.x < -0.04) { b.y = rand(-0.1, 0.2); b.x = rand(0.1, 1.15); }
          g.globalAlpha = 0.9 * Math.max(0.45, light);
          g.save(); g.translate(b.x * W + Math.sin(sec + b.p) * 14, b.y * H); g.rotate(sec * 0.9 + b.p); g.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(sec * 1.4 + b.p)));
          g.beginPath();
          if (a!.kind === 'petal') { const r = 7.5 * z; g.moveTo(0, -r); g.quadraticCurveTo(r, -r * 0.4, r * 0.25, r); g.lineTo(0, r * 0.7); g.lineTo(-r * 0.25, r); g.quadraticCurveTo(-r, -r * 0.4, 0, -r); }
          else for (let j = 0; j < 10; j++) { const q = (j * Math.PI) / 5 - 1.571, r = (j % 2 ? 4 : 11) * z; g.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
          g.fill(); g.restore();
        } else if (a!.kind === 'ember') {
          const life = (sec * (0.13 + 0.1 * b.z) + b.p) % 1, [x, y] = at(960, 530);
          g.globalAlpha = (1 - life) * 0.95;
          g.beginPath(); g.arc(x + Math.sin(life * 7 + b.p * 3) * 34 * size * life + (b.x - 0.5) * 60 * size * (0.4 + life * 2.2), y - life * H * 0.42, (1 + 1.5 * b.z) * size * (1 - life * 0.5), 0, 6.283); g.fill();
        } else if (a!.kind === 'firefly') {
          const x = (b.x + 0.03 * Math.sin(sec * 0.3 + b.p) + 0.012 * Math.sin(sec * 0.9 + b.p * 2)) * W, y = H * (0.42 + 0.5 * b.y) + Math.cos(sec * 0.5 + b.p) * 18, on = Math.max(0, Math.sin(sec * 1.1 + b.p * 4));
          g.globalAlpha = on * 0.22; g.beginPath(); g.arc(x, y, 9 * z, 0, 6.283); g.fill();
          g.globalAlpha = on; g.beginPath(); if (pixel) g.rect(x, y, 1.6 / k, 1.6 / k); else g.arc(x, y, 2 * z, 0, 6.283); g.fill();
        } else {
          b.y += (0.012 + 0.016 * b.z) * dt; if (b.y > 1.02) { b.y = -0.02; b.x = Math.random(); }
          g.globalAlpha = 0.25 + 0.45 * b.z; g.beginPath(); g.arc(b.x * W + Math.sin(sec * 0.4 + b.p) * 20, b.y * H, 1.7 * z, 0, 6.283); g.fill();
        }
      }
      g.globalAlpha = 1;

      // Now and then, a shooting star on a clear night.
      if (dt && s.sun < -0.2 && s.cover < 0.4 && !ink) {
        if (!meteorAt) meteorAt = t + rand(5000, 14000);
        const f = (t - meteorAt) / 700;
        if (f > 1) meteorAt = 0;
        else if (f > 0) {
          painted = true;
          if (!meteor[2]) meteor = [rand(0.35, 0.75) * W, rand(0.03, 0.2) * H, rand(0.2, 0.34) * W, rand(0.08, 0.18) * H];
          const [mx, my, dx, dy] = meteor, hx = mx + dx * f, hy = my + dy * f, line = g.createLinearGradient(hx, hy, hx - dx * 0.3, hy - dy * 0.3);
          line.addColorStop(0, `rgba(255,255,255,${0.9 * (1 - f)})`); line.addColorStop(1, 'rgba(255,255,255,0)');
          g.strokeStyle = line; g.lineWidth = 1.8; g.lineCap = 'round'; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - dx * 0.3, hy - dy * 0.3); g.stroke();
        } else meteor[2] = 0;
      }

      if (s.storm < 0.85 || !dt) { flashAt = 0; bolt = []; return 0; }
      if (!flashAt) flashAt = t + rand(2500, 8000);
      const since = t - flashAt;
      if (since < 0) return 0;
      if (since > 300) { flashAt = 0; bolt = []; return 0; }
      if (!bolt.length) { // a jagged bolt down to the horizon
        let x = rand(0.4, 0.95) * W, y = 0; bolt = [[x, y]];
        while (y < H * 0.48) { x += rand(-0.035, 0.035) * W; y += rand(0.03, 0.08) * H; bolt.push([x, y]); }
      }
      painted = true;
      const a2 = since < 90 ? 1 : since < 170 ? 0.15 : 0.7;
      for (const [lw, o] of [[9, 0.18], [2.4, 1]]) { g.strokeStyle = ink ? `rgba(30,28,26,${a2 * o})` : `rgba(226,222,255,${a2 * o})`; g.lineWidth = lw * size; g.lineJoin = 'round'; g.beginPath(); bolt.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
      return a2;
    },
  };
}
