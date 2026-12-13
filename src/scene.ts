// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The sky and the water behind the app: one fragment shader paints sun or moon, stars, northern lights, drifting cloud,
// and where the place has them a sea that mirrors the sky and a beach with surf. view.ts mixes the place's colours for
// the real sun and weather and hands them in. Nothing is loaded: no images, no video.
import type { Look } from './scenes';

export interface SceneState {
  sun: number;    // sun elevation: 1 overhead, 0 on the horizon, negative below it
  across: number; // where the sun (or, at night, the moon) is on its way across the sky, 0..1
  cover: number;  // cloud cover 0..1
  rain: number;
  snow: number;
  fog: number;
  storm: number;  // how dark and heavy the cloud is
}
export type RGB = [number, number, number];
export interface Paint {
  zenith: RGB; horizon: RGB; cloud: RGB; deep: RGB;
  look: Look; sea: boolean; beach: boolean; aurora: boolean;
  hor: number;   // the horizon, 0 at the bottom of the window to 1 at the top
  focus: number; // where the picture's subject is, 0..1 across the window
}

const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uT, uSun, uAcross, uCover, uSnow, uStorm, uFlash, uHor, uFocus, uMode, uSea, uBeach, uAur;
uniform vec3 uZen, uHorC, uCloudC, uDeep;
float aspect;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return s; }

float dayF, nightF, duskF, vis, disk = 1.0; // the water mirrors the glow, not the disc itself
vec2 sunAt, moonAt;

// Everything above the horizon. uv.y is clamped so the water can ask for a mirrored point.
vec3 sky(vec2 uv) {
  float y = clamp((uv.y - uHor) / (1.0 - uHor), 0.0, 1.0);
  vec3 col = mix(uHorC, uZen, pow(y, 0.6));
  float grey = smoothstep(0.35, 1.0, uCover);
  vec3 dull = mix(uHorC, uCloudC, 0.5); dull = mix(dull, vec3(dot(dull, vec3(0.3, 0.6, 0.1))), 0.45) * (0.9 - 0.45 * uStorm);
  col = mix(col, dull, grey * (uMode > 3.5 ? 0.3 : 0.82));
  vec2 p = vec2(uv.x * aspect, uv.y);

  if (uMode < 3.5 && nightF > 0.0) {
    vec2 st = p * 62.0; float h = hash(floor(st));
    float star = pow(max(0.0, 1.0 - length(fract(st) - 0.5) * 2.4), 5.0) * step(0.962, h) * (0.55 + 0.45 * sin(uT * 1.6 + h * 40.0));
    col += star * nightF * vis * smoothstep(0.0, 0.25, y);
  }
  if (uAur > 0.0 && y > 0.0) {
    // Curtains of light that hang and sway
    float x = p.x * 1.5;
    for (int i = 0; i < 2; i++) {
      float k = float(i), w = fbm(vec2(x * 0.9 + k * 7.0 + uT * 0.03, uT * 0.05 + k)) * 0.75 + 0.06 + k * 0.1;
      float up = y - w * 0.8, ray = 0.45 + 0.55 * noise(vec2(x * 16.0 + w * 22.0, uT * 0.4 + k * 3.0));
      float band = smoothstep(-0.03, 0.03, up) * exp(-max(up, 0.0) * 4.2) * ray;
      col += mix(vec3(0.18, 1.0, 0.62), vec3(0.55, 0.30, 1.0), smoothstep(0.05, 0.5, up)) * band * uAur * (0.62 - 0.22 * k);
    }
  }

  float d = distance(p, sunAt), md = distance(p, moonAt), up = smoothstep(-0.16, 0.0, uSun);
  if (uMode > 3.5) {
    // Ink on paper: one red sun, at night a pale moon
    col = mix(col, vec3(0.80, 0.20, 0.13), smoothstep(0.064, 0.060, d + 0.004 * noise(p * 60.0)) * up * (0.35 + 0.65 * vis) * 0.92);
    col = mix(col, vec3(0.99, 0.97, 0.91), smoothstep(0.060, 0.056, md) * nightF * (0.3 + 0.7 * vis));
    col *= 1.0 - 0.14 * smoothstep(0.02, 0.0, abs(md - 0.058)) * nightF;
  } else if (uMode > 2.5) {
    // The big striped sun; it never quite leaves
    float r = 0.235, yy = (p.y - sunAt.y) / r;
    float cut = smoothstep(0.0, 0.03, abs(fract(yy * 5.5 + 0.1) - 0.5) - 0.5 * clamp(0.36 - yy * 0.62, 0.0, 0.46)); // bands that widen toward the bottom
    vec3 disc = mix(vec3(1.0, 0.18, 0.60), vec3(1.0, 0.84, 0.22), smoothstep(-0.7, 0.8, yy));
    col += vec3(1.0, 0.30, 0.65) * exp(-max(d - r, 0.0) * 5.0) * 0.42 * (0.4 + 0.6 * vis);
    col = mix(col, disc, smoothstep(r + 0.003, r - 0.003, d) * mix(1.0, cut, step(yy, 0.35)) * (0.35 + 0.65 * vis));
  } else {
    vec3 sunCol = mix(vec3(1.0, 0.96, 0.84), vec3(1.0, 0.56, 0.26), duskF);
    float disc = uMode > 0.5 && uMode < 1.5 ? step(max(abs(p.x - sunAt.x), abs(p.y - sunAt.y)), 0.045) : smoothstep(0.036, 0.031, d);
    float glow = (exp(-d * 7.5) * 0.5 + exp(-d * 2.4) * 0.22) * up * vis;
    // By day the glow blends towards warm white: adding it to a blue sky alone would turn it cyan.
    col = mix(col + sunCol * glow, mix(col, vec3(1.0, 0.985, 0.94), min(1.0, glow * 1.6)), 0.5 * dayF * (1.0 - duskF));
    col = mix(col, mix(vec3(1.0, 0.995, 0.96), vec3(1.0, 0.85, 0.50), sqrt(duskF)), disc * disk * up * min(1.0, vis * 1.2));
    float moon = uMode > 0.5 && uMode < 1.5 ? step(max(abs(p.x - moonAt.x), abs(p.y - moonAt.y)), 0.034) : smoothstep(0.035, 0.031, md) * (0.82 + 0.25 * noise(p * 46.0));
    col += vec3(0.75, 0.82, 1.0) * (exp(-md * 9.0) * 0.24 + exp(-md * 3.0) * 0.07) * nightF * vis;
    col = mix(col, vec3(0.96, 0.95, 0.90), clamp(moon, 0.0, 1.0) * disk * nightF * vis);
  }

  // Clouds on a plane that recedes to the horizon
  vec2 cp = vec2((uv.x - 0.5) * aspect, 1.0) / (y * 0.9 + 0.14) * 1.05 + vec2(3.7, 1.3);
  cp.x += uT * 0.012;
  float n = fbm(cp + fbm(cp * 0.6 + uT * 0.008)), thr = mix(0.80, 0.26, uCover);
  float dens = smoothstep(thr, thr + 0.28, n) * mix(0.5, 1.0, smoothstep(0.0, 0.35, y));
  vec3 lit = uCloudC * mix(1.0, 0.94, grey), shade = lit * mix(0.78, 0.40, uStorm) * vec3(0.93, 0.96, 1.04);
  if (uMode > 3.5) shade = lit * 0.86;
  vec3 cloud = mix(lit, shade, smoothstep(thr + 0.08, thr + 0.5, n)) + uFlash * vec3(0.6, 0.66, 0.85);
  col = mix(col, cloud, dens * smoothstep(0.0, 0.1, y) * (uMode > 2.5 ? 0.6 : 1.0));
  return mix(col, uHorC * (1.0 - 0.3 * uStorm), exp(-y * 9.0) * 0.45);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  aspect = uRes.x / uRes.y;
  dayF = smoothstep(-0.08, 0.30, uSun);
  nightF = smoothstep(0.08, -0.35, uSun);
  duskF = clamp(1.0 - abs(uSun - 0.02) / 0.32, 0.0, 1.0); duskF *= duskF;
  vis = 1.0 - smoothstep(0.3, 0.97, uCover);
  float far = mix(0.40, 0.92, uAcross) * aspect; // the words are at the left, so the sun keeps to the rest
  if (aspect < 0.8) far = mix(0.62, 0.90, uAcross) * aspect;
  sunAt = vec2(far, uHor + max(uSun, -0.2) * (1.0 - uHor) * 0.80);
  moonAt = vec2(far, uHor + (0.34 + 0.42 * sin(3.1416 * uAcross)) * (1.0 - uHor));
  if (uMode > 2.5 && uMode < 3.5) sunAt = vec2(uFocus * aspect, uHor + (0.17 + 0.30 * max(uSun, 0.0)) * (1.0 - uHor) * 1.2);
  vec3 col;

  if (uv.y >= uHor) col = sky(uv);
  else if (uSea < 0.5) col = uDeep;
  else {
    // Where the beach meets the water; pixels well inside the sand skip the sea entirely.
    float edge = -1.0;
    if (uBeach > 0.5) edge = uHor * (0.52 - 0.56 * uv.x + 0.06 * sin(uv.x * 5.0) + 0.036 * sin(uT * 0.7 + uv.x * 3.0) + 0.016 * sin(uT * 1.3 + uv.x * 7.0));
    float onSand = smoothstep(0.002, -0.002, uv.y - edge), w = 0.5;
    col = vec3(0.0);
    if (onSand < 1.0) {
      // The water: a mirror of the sky, broken up by two crossing swells
      float d = (uHor - uv.y) / uHor; disk = 0.0;
      vec2 wp = vec2((uv.x - 0.5) * aspect, 1.0) / (d + 0.06);
      w = noise(wp * vec2(1.5, 6.0) + vec2(uT * 0.25, uT * 0.9)) * 0.6 + noise(wp * vec2(3.0, 14.0) - vec2(uT * 0.2, uT * 1.4)) * 0.4;
      vec2 r = vec2(uv.x + (w - 0.5) * 0.03, uHor + (uHor - uv.y) * ((1.0 - uHor) / uHor) * 0.9 + (w - 0.5) * 0.07 * (d + 0.2));
      col = mix(sky(r), uDeep, 0.28 + 0.42 * d);
      // Glitter under the sun or moon
      float isDay = step(-0.14, uSun);
      float path = exp(-pow((uv.x - far / aspect) / (0.035 + 0.22 * d), 2.0)) * pow(w, 5.0) * mix(3.0, 1.1, d) * vis;
      col += mix(vec3(0.75, 0.82, 1.0) * 0.5 * nightF, mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.55, 0.25), duskF) * smoothstep(-0.14, 0.02, uSun), isDay) * path;
    }
    if (uBeach > 0.5) {
      if (onSand > 0.0) {
        vec3 sand = mix(vec3(0.060, 0.062, 0.078), vec3(0.83, 0.73, 0.56), dayF);
        sand = mix(sand, vec3(0.62, 0.42, 0.36), duskF * 0.6);
        sand = mix(sand, mix(vec3(0.16, 0.18, 0.22), vec3(0.93, 0.95, 0.98), dayF), uSnow * 0.85);
        sand *= 1.0 + (noise(uv * vec2(aspect, 1.0) * 230.0) - 0.5) * 0.10;
        float wet = smoothstep(0.06, 0.0, edge - uv.y);
        if (wet > 0.0) sand = mix(sand, sand * 0.6 + sky(vec2(uv.x, 0.9)) * 0.14, wet); // dry sand skips the reflection
        col = mix(col, sand, onSand);
      }
      float foam = smoothstep(0.009, 0.0, abs(uv.y - edge)) * (0.55 + 0.45 * noise(vec2(uv.x * 46.0, uT * 0.5)));
      foam += smoothstep(0.006, 0.0, abs(uv.y - edge - 0.03 - 0.010 * sin(uT * 0.9 + uv.x * 4.0))) * 0.45 * noise(vec2(uv.x * 30.0 + uT * 0.3, 2.0));
      col = mix(col, vec3(0.96, 0.98, 1.0) * mix(0.3, 1.0, dayF), clamp(foam, 0.0, 1.0));
    }
  }
  col *= 1.0 - 0.18 * uStorm;
  col += uFlash * 0.16;
  if (uMode > 3.5) col *= 0.985 + 0.03 * noise(gl_FragCoord.xy * 0.7) - 0.03 * noise(gl_FragCoord.xy * 0.05);
  else if (uMode > 1.5 && uMode < 2.5) { float l = dot(col, vec3(0.3, 0.6, 0.1)); col = mix(vec3(0.0, 0.02, 0.0), vec3(0.34, 1.0, 0.50), l * 0.85); }
  else if (uMode > 0.5 && uMode < 1.5) col = floor(col * 18.0 + 0.5 + (mod(gl_FragCoord.x + gl_FragCoord.y, 2.0) - 0.5) * 0.5) / 18.0; // few colours, dithered
  gl_FragColor = vec4(col + (hash(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
}`;

const NAMES = ['uRes', 'uT', 'uSun', 'uAcross', 'uCover', 'uSnow', 'uStorm', 'uFlash', 'uHor', 'uFocus', 'uMode', 'uSea', 'uBeach', 'uAur', 'uZen', 'uHorC', 'uCloudC', 'uDeep'];

export function createScene(canvas: HTMLCanvasElement, again: () => void) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  let ok = false;
  const u: Record<string, WebGLUniformLocation | null> = {};

  function build(): void {
    if (!gl) { dispatchEvent(new Event('tenki-no-scene')); return; }
    const sh = (type: number, src: string): WebGLShader => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!, frag = sh(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, frag); gl.linkProgram(prog);
    ok = !!gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!ok) { console.warn(gl.getShaderInfoLog(frag)); if (!gl.isContextLost()) dispatchEvent(new Event('tenki-no-scene')); return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // one triangle covers the canvas
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of NAMES) u[n] = gl.getUniformLocation(prog, n);
  }
  build();
  // Windows can take the graphics memory away (a driver update, waking from sleep). Build the picture again when it is back.
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { build(); again(); });

  return {
    /** Paint `s` with the colours `p` into a window of w by h pixels. */
    draw(s: SceneState, p: Paint, t: number, flash: number, w: number, h: number): void {
      if (!ok || !gl) return;
      // Never more than about 400,000 pixels: the shader runs per pixel, and the browser scales the soft sky up.
      const k = p.look === 1 ? 1 / Math.max(4, Math.round(h / 170)) : Math.min(1.5, devicePixelRatio || 1, Math.sqrt(400000 / Math.max(1, w * h)));
      const cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      gl.uniform2f(u.uRes, cw, ch);
      const one: Record<string, number> = {
        uT: (t / 1000) % 3600, uSun: s.sun, uAcross: s.across, uCover: s.cover, uSnow: s.snow, uStorm: s.storm, uFlash: flash, uHor: p.hor, uFocus: p.focus,
        uMode: p.look, uSea: +p.sea, uBeach: +p.beach, uAur: p.aurora ? Math.max(0, Math.min(1, (0.05 - s.sun) / 0.35)) * (1 - Math.max(0, Math.min(1, (s.cover - 0.35) / 0.6)) * 0.9) : 0,
      };
      for (const n in one) gl.uniform1f(u[n], one[n]);
      gl.uniform3fv(u.uZen, p.zenith); gl.uniform3fv(u.uHorC, p.horizon); gl.uniform3fv(u.uCloudC, p.cloud); gl.uniform3fv(u.uDeep, p.deep);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
