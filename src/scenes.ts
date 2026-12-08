// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The places. Every theme is somewhere: scene.ts paints its sky and water, and the land here is drawn as SVG on top.
// The land has no fixed colours. Each has a day, a dusk and a night value, and view.ts mixes them for the real sun
// and weather, so the same drawing goes from noon to midnight. Every drawing is our own.

/** day, dusk, night */
export type Tone = [string, string, string];
/** 0 as it is, 1 pixel art, 2 one-colour screen, 3 striped sun and moon, 4 ink on paper */
export type Look = 0 | 1 | 2 | 3 | 4;
export interface Air { kind: 'petal' | 'leaf' | 'firefly' | 'ember' | 'dust'; n: number; tones: string[]; when?: 'night' | 'day'; }
export interface Land {
  kanji: string;
  zenith: Tone; horizon: Tone; cloud: Tone; deep: Tone;
  look?: Look; sea?: boolean; beach?: boolean; aurora?: boolean;
  /** where the picture's subject is, 0..1600: a narrow window looks there */
  focus: number;
  /** the sun elevation this place looks best at, for its small picture */
  show: number;
  tones: Record<string, Tone>;
  air?: Air;
  svg: () => string;
}

export const HORIZON = 468; // in the 1600 x 900 drawing

// ---------- drawing helpers ----------
const v = (name: string): string => `var(--l-${name})`;
const f = (n: number): string => n.toFixed(1);
const R = (n: number, g: (i: number) => string): string => Array.from({ length: n }, (_, i) => g(i)).join('');
/** The same "random" numbers every time, so a picture never changes between visits. */
function dice(seed: number): (a?: number, b?: number) => number {
  let s = seed;
  return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + ((s % 10000) / 10000) * (b - a); };
}
/** Rolling hills from x0 to x1, filled down to `base`. */
function hills(x0: number, x1: number, y: number, amp: number, len: number, seed: number, base = 900, step = 16): string {
  let d = `M${x0},${base}`;
  for (let x = x0; x <= x1; x += step) d += `L${x},${f(y - amp * (0.55 * Math.sin(x / len + seed) + 0.3 * Math.sin(x / (len * 0.43) + seed * 2.3) + 0.15 * Math.sin(x / (len * 0.17) + seed * 5.1)))}`;
  return `${d}L${x1},${base}Z`;
}
/** A conifer standing at x, y. */
function pine(x: number, y: number, h: number, seed = 1): string {
  const n = 5, w = h * 0.2, r = dice(seed * 977 + 13);
  let left = '', right = '';
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n, yy = y - h + t * h * 0.93, ww = w * (0.28 + t * 0.95) * r(0.88, 1.12);
    right += `L${f(x + ww)},${f(yy)}L${f(x + ww * 0.45)},${f(yy - h * 0.035)}`;
    left = `L${f(x - ww * 0.45)},${f(yy - h * 0.035)}L${f(x - ww)},${f(yy)}${left}`;
  }
  return `M${f(x)},${f(y - h)}${right}L${f(x + h * 0.02)},${f(y)}L${f(x - h * 0.02)},${f(y)}${left}Z`;
}
/** A row of conifers as one path. */
function woods(x0: number, x1: number, y: number, h0: number, h1: number, gap: number, seed: number): string {
  const r = dice(seed);
  let d = '';
  for (let x = x0; x < x1; x += gap * r(0.6, 1.4)) d += pine(x, y + r(-4, 8), r(h0, h1), Math.round(x));
  return d;
}
/** A cloud of leaves or blossom: three tones of small circles inside an ellipse. */
function crown(x: number, y: number, w: number, h: number, n: number, size: number, tones: string[], seed: number): string {
  const r = dice(seed), out = tones.map(() => '');
  for (let i = 0; i < n; i++) {
    const a = r(0, 6.283), q = Math.sqrt(r()), cx = x + Math.cos(a) * q * w, cy = y + Math.sin(a) * q * h, s = size * r(0.6, 1.25);
    const k = Math.min(tones.length - 1, Math.floor(((cy - (y - h)) / (2 * h) + r(-0.25, 0.25)) * tones.length));
    out[Math.max(0, k)] += `M${f(cx - s)},${f(cy)}a${f(s)},${f(s)} 0 1 0 ${f(2 * s)},0a${f(s)},${f(s)} 0 1 0 ${f(-2 * s)},0`;
  }
  return tones.map((_, i) => `<path d="${out[tones.length - 1 - i]}" fill="${v(tones[tones.length - 1 - i])}"/>`).join('');
}
/** Lights that come on when it gets dark. */
const lit = (s: string): string => `<g class="lit">${s}</g>`;
/** Moving parts go on a layer of their own, so the still landscape is not painted again for each frame. */
let parts = '';
const live = (s: string): string => { parts += s; return ''; };
/** A picture's mirror image in still water at height y. */
const mirror = (s: string, y: number, o = 0.3): string => `<g transform="matrix(1 0 0 -.8 0 ${f(y * 1.8)})" opacity="${o}">${s}</g>`;
const glow = (x: number, y: number, r: number, id = 'lamp'): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})"/>`;
const lamp = (id: string, c: string, o = 0.55): string => `<radialGradient id="${id}"><stop stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
const fade = (id: string, c: string, a = 1, b = 0): string => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${c}" stop-opacity="${a}"/><stop offset="1" stop-color="${c}" stop-opacity="${b}"/></linearGradient>`;

// ---------- the places ----------
export const LANDS: Record<string, Land> = {
  // Seaside: a headland with a lighthouse
  abyss: {
    kanji: '海辺', sea: true, beach: true, focus: 1150, show: 0.07,
    zenith: ['#3380eb', '#33336f', '#03050f'], horizon: ['#a8d4f5', '#ff8c4d', '#0d1326'], cloud: ['#ffffff', '#ffa680', '#262b3b'], deep: ['#084566', '#332133', '#030913'],
    tones: { far: ['#7fa9c4', '#8a5a6c', '#0d1626'], land: ['#3d6a5a', '#3d3040', '#080f19'], cliff: ['#8a8f86', '#7a5358', '#111a28'], wall: ['#ffffff', '#ffd9c2', '#5a6a86'], red: ['#d8433f', '#b0353c', '#4a2030'], dark: ['#24465a', '#2c2233', '#05090f'] },
    svg: () => {
      const house = `<path d="M1226,352l7,-128h30l7,128z" fill="${v('wall')}"/><path d="M1230,300l2.600,-42h31l2.600,42zM1234,224h28l-.6,-14h-27z" fill="${v('red')}"/><path d="M1228,212h40v-6h-40zM1236,206v-24h24v24z" fill="${v('dark')}"/><path d="M1232,184q16,-26 32,0z" fill="${v('red')}"/><path d="M1270,352v-30l22,-15 22,15v30z" fill="${v('wall')}"/><path d="M1264,324l28,-21 28,21v-7l-28,-21-28,21z" fill="${v('red')}"/>`;
      return `<defs>${lamp('lamp', '#ffe9b0', 0.9)}<linearGradient id="beam"><stop stop-color="#ffeebe" stop-opacity=".55"/><stop offset="1" stop-color="#ffeebe" stop-opacity="0"/></linearGradient></defs>
        <path d="M560,468Q760,436 960,450T1600,436V468Z" fill="${v('far')}"/>
        ${live(lit('<g class="beam"><path d="M1248,194L1980,130v128z" fill="url(#beam)"/><path d="M1248,194L1980,130v128z" fill="url(#beam)" transform="rotate(180 1248 194)"/></g>'))}
        ${house}
        <path d="M1040,470C1080,462 1088,424 1128,408C1160,396 1166,364 1204,354C1260,340 1330,352 1390,330C1460,306 1530,318 1600,296V470Z" fill="${v('cliff')}"/>
        <path d="M1096,432C1130,406 1166,376 1204,354C1260,340 1330,352 1390,330C1460,306 1530,318 1600,296V372C1520,384 1440,372 1380,396C1300,424 1200,404 1096,432Z" fill="${v('land')}"/>
        <path d="${woods(1390, 1600, 350, 34, 66, 20, 7)}" fill="${v('dark')}"/>
        <path d="M1010,470q10,-16 26,-14q14,-12 30,0q18,-4 24,14z" fill="${v('dark')}"/>
        ${lit(glow(1248, 194, 46) + '<path d="M1239,188h18v14h-18z" fill="#fff3cf"/><path d="M1282,330h9v10h-9zM1296,330h9v10h-9z" fill="#ffd07a"/>')}
        ${live(`<g class="bob"><path d="M756,500l0,-70l34,62zM748,500v-54l-24,48z" fill="${v('wall')}"/><path d="M716,504h86l-14,17h-58z" fill="${v('red')}"/></g>`)}
        <g class="dayonly" fill="none" stroke="${v('dark')}" stroke-width="3" stroke-linecap="round"><path d="M930,214q12,-12 20,0q10,-12 20,0M990,176q9,-9 15,0q8,-9 15,0M884,170q7,-7 12,0q6,-7 12,0"/></g>`;
    },
  },

  // Floating gate: a great red torii in the water
  torii: {
    kanji: '鳥居', sea: true, focus: 1090, show: 0.05, air: { kind: 'dust', n: 26, tones: ['#ffd9a0', '#ffb27a'], when: 'night' },
    zenith: ['#4a8fd0', '#3c2a5e', '#07061a'], horizon: ['#cfe4ee', '#ff7a4a', '#241a3e'], cloud: ['#ffffff', '#ff9c86', '#2e2848'], deep: ['#1b5d74', '#4a2440', '#070818'],
    tones: { far: ['#9dbccb', '#9a5a72', '#1c1838'], mid: ['#6f9aa2', '#6d3f60', '#131130'], red: ['#d9432c', '#b8342c', '#5c1c2a'], hi: ['#f0674a', '#e0563c', '#7a2836'], dark: ['#2b2f38', '#231826', '#0a0816'], stone: ['#8d9499', '#6a5566', '#1d1b34'] },
    svg: () => {
      const gate = `<path d="M985,610l12,-330h26l-6,330zM1195,610l-12,-330h-26l6,330z" fill="${v('red')}"/><path d="M997,280h9l-9,330h-12zM1157,280h9l8,330h-11z" fill="${v('hi')}"/>
        <path d="M950,352h280v24h-280z" fill="${v('red')}"/><path d="M950,352h280v7h-280z" fill="${v('hi')}"/><path d="M1076,306h28v48h-28z" fill="${v('dark')}"/><path d="M1080,310h20v38h-20z" fill="#e0b04a" opacity=".85"/>
        <path d="M906,262Q1090,300 1274,262L1266,296Q1090,322 914,296Z" fill="${v('red')}"/><path d="M892,236Q1090,280 1288,236L1276,264Q1090,302 904,264Z" fill="${v('dark')}"/>
        <path d="M958,610l5,-118h18l-4,118zM1222,610l-5,-118h-18l4,118z" fill="${v('red')}"/><path d="M950,498h76v12h-76zM1154,498h76v12h-76z" fill="${v('red')}"/>`;
      const boat = (x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-16,0v-26h32v26z" fill="#ffcf7d"/><path d="M-16,-26h32M-16,0h32M0,-26v26" stroke="#b0572a" stroke-width="2.500"/><path d="M-22,0h44l-6,7h-32z" fill="${v('dark')}"/></g>`;
      return `<defs>${lamp('lamp', '#ffb25a', 0.7)}</defs>
        <path d="${hills(0, 1600, 408, 52, 190, 1.2, 468)}" fill="${v('far')}"/><path d="${hills(0, 1600, 446, 34, 120, 4.6, 468)}" fill="${v('mid')}"/>
        ${mirror(gate, 608, 0.36)}${gate}
        <path d="M968,604h62l8,14h-78zM1150,604h62l8,14h-78z" fill="${v('stone')}"/>
        ${live(lit([[760, 540, 0.7], [842, 512, 0.5], [1330, 548, 0.75], [1410, 510, 0.45], [640, 506, 0.4], [1090, 528, 0.5]].map(([x, y, s]) => `<g class="bob">${glow(x, y - 12 * s, 74 * s)}${boat(x, y, s)}</g>`).join('')))}`;
    },
  },

  // Lake Fuji
  fuji: {
    kanji: '富士', sea: true, focus: 1030, show: 0.5,
    zenith: ['#2f74d6', '#43408e', '#060a20'], horizon: ['#d3e7f7', '#ff9d8a', '#1a2350'], cloud: ['#ffffff', '#ffb3b0', '#2b3560'], deep: ['#155a8a', '#3d2f5c', '#060b1f'],
    tones: { mount: ['#5f86b8', '#75548a', '#18224a'], shade: ['#4a6fa3', '#5a4077', '#111a3c'], snow: ['#ffffff', '#ffd3cf', '#8fa0d0'], snow2: ['#d4e3f3', '#e0a0b4', '#5c6ca4'], far: ['#6f9a96', '#5c4672', '#101a38'], near: ['#2d5a4c', '#33274a', '#080d20'], dark: ['#1d3d38', '#231b38', '#050817'], wood: ['#8a5a3a', '#6b3d40', '#1b1a30'] },
    svg: () => {
      const mount = `<path d="M520,468C700,430 850,330 958,186Q976,166 1000,172L1030,166L1062,173Q1086,168 1102,188C1210,332 1360,430 1560,468Z" fill="${v('mount')}"/>
        <path d="M1062,173Q1086,168 1102,188C1210,332 1360,430 1560,468H1180C1150,400 1096,300 1062,173Z" fill="${v('shade')}"/>
        <path d="M958,186Q976,166 1000,172L1030,166L1062,173Q1086,168 1102,188C1126,222 1150,252 1176,281L1150,273L1136,305L1112,268L1094,322L1066,270L1046,334L1022,274L996,318L976,270L946,300L934,272L896,290C918,252 940,214 958,186Z" fill="${v('snow')}"/>
        <path d="M1062,173Q1086,168 1102,188C1126,222 1150,252 1176,281L1150,273L1136,305L1112,268L1094,322L1084,290Z" fill="${v('snow2')}"/>`;
      return `<defs>${lamp('lamp', '#ffd58a', 0.8)}</defs>${mirror(mount, 468, 0.34)}${mount}
        <path d="M0,470V438Q170,418 340,446T800,470ZM1190,470Q1330,450 1440,436T1600,424V470Z" fill="${v('far')}"/>
        <path d="M0,470V436q80,-18 160,0t180,8t120,26zM1290,470q60,-26 130,-24t180,-20v44z" fill="${v('near')}"/>
        <path d="${woods(1330, 1600, 462, 40, 92, 18, 11)}${woods(0, 330, 462, 30, 62, 16, 5)}" fill="${v('dark')}"/>
        ${lit(R(9, (i) => `<rect x="${1352 + i * 26}" y="${452 - (i % 3) * 5}" width="4" height="4" fill="#ffd58a"/>`) + R(6, (i) => `<rect x="${70 + i * 42}" y="456" width="4" height="3" fill="#ffd58a"/>`))}
        ${live(`<g class="bob"><path d="M770,548q52,22 118,0l-16,22h-84z" fill="${v('wood')}"/><path d="M826,548v-34h5v34zM820,516a9,9 0 1 1 18,0z" fill="${v('dark')}"/><path d="M848,520L904,568" stroke="${v('dark')}" stroke-width="3"/>${lit(glow(786, 536, 30) + '<path d="M781,530h10v12h-10z" fill="#ffe0a0"/>')}</g>`)}
        <path d="M1600,96C1520,104 1480,150 1430,148M1600,180C1550,180 1520,214 1476,214" fill="none" stroke="${v('dark')}" stroke-width="12" stroke-linecap="round"/>
        ${[[1440, 140, 62], [1512, 112, 74], [1584, 88, 70], [1488, 210, 56], [1566, 182, 72]].map(([x, y, w]) => `<path d="M${x - w},${y + 12}q${w * 0.3},-34 ${w},-34t${w},34q-${w},-16 -${w * 2},0z" fill="${v('dark')}"/><path d="M${x - w * 0.7},${y - 4}q${w * 0.3},-18 ${w * 0.7},-18t${w * 0.7},18q-${w * 0.7},-12 -${w * 1.4},0z" fill="${v('near')}"/>`).join('')}`;
    },
  },

  // Neon city: towers over a wet harbour
  cyberpunk: {
    kanji: '電脳', sea: true, focus: 1080, show: -0.5,
    zenith: ['#3c5a78', '#3a1c58', '#050410'], horizon: ['#c9c39a', '#ff5c8a', '#2c1048'], cloud: ['#d9d6c4', '#ff8fb0', '#3a1f55'], deep: ['#2c4a5c', '#3a1440', '#05040e'],
    tones: { back: ['#7f93a3', '#7a3f74', '#1d1036'], mid: ['#566b7e', '#4d2a5c', '#130b26'], front: ['#2f3f50', '#2c1a3d', '#0a0716'], edge: ['#8aa0b0', '#a85c90', '#3a2460'], glass: ['#9db8c6', '#8a4a80', '#1a1030'] },
    svg: () => {
      const r = dice(42), T = (x0: number, x1: number, lo: number, hi: number, w0: number, w1: number, tone: string): [string, [number, number, number, number][]] => {
        let d = ''; const b: [number, number, number, number][] = [];
        for (let x = x0; x < x1;) { const w = r(w0, w1), h = r(lo, hi) * (1 - 0.35 * Math.abs((x - 1080) / 900)); b.push([x, 468 - h, w, h]); d += `M${f(x)},468v${f(-h)}h${f(w)}V468z`; if (r() > 0.6) d += `M${f(x + w * 0.45)},${f(468 - h)}v${f(-r(14, 44))}h3V${f(468 - h)}z`; x += w + r(-4, 8); }
        return [`<path d="${d}" fill="${v(tone)}"/>`, b];
      };
      const [back] = T(0, 1600, 90, 260, 30, 70, 'back'), [mid, mb] = T(0, 1600, 60, 310, 44, 90, 'mid'), [front, fb] = T(0, 1600, 30, 150, 60, 120, 'front');
      const win = (b: [number, number, number, number][], every: number, c: string[]): string => b.map(([x, y, w, h]) => { let s = ''; for (let yy = y + 10; yy < y + h - 8; yy += 11) for (let xx = x + 7; xx < x + w - 8; xx += 10) if (r() < every) s += `M${f(xx)},${f(yy)}h5v5h-5z`; return `<path d="${s}" fill="${c[Math.floor(r(0, c.length))]}"/>`; }).join('');
      const sign = (x: number, y: number, s: string, c: string, size: number): string => `<g><rect x="${x - size * 0.75}" y="${y - size * 1.2}" width="${size * 1.5}" height="${f(size * 1.16 * s.length + size * 0.55)}" rx="3" fill="#0a0614" stroke="${c}" stroke-width="2.500"/>${[...s].map((ch, i) => `<text x="${x}" y="${f(y + i * size * 1.14)}" text-anchor="middle" font-size="${size}" font-weight="700" fill="${c}" lang="ja">${ch}</text>`).join('')}</g>`;
      const tower = `<path d="M1090,468L1104,150h8L1126,468zM1086,262h44l6,12h-56zM1094,202h28l4,9h-36z" fill="${v('front')}"/><path d="M1107,150v-64" stroke="${v('front')}" stroke-width="3"/>`;
      const city = `${back}${mid}${lit(win(mb, 0.34, ['#fcee0a', '#00e5ff', '#ffd9a0', '#ff6ad5', '#ffe9c4']))}${tower}${front}${lit(win(fb, 0.3, ['#ffd98a', '#00e5ff', '#ffe9c4']))}`;
      return `<defs>${lamp('p', '#ff2fa0', 0.5)}${lamp('y', '#fcee0a', 0.45)}${lamp('c', '#00e5ff', 0.45)}</defs>
        ${lit(glow(1090, 420, 420, 'p') + glow(700, 450, 260, 'c'))}${mirror(city, 468, 0.4)}${city}
        ${lit(glow(946, 320, 120, 'y') + glow(1226, 330, 130, 'p') + glow(1404, 370, 100, 'c') + glow(1108, 268, 90, 'c') + '<path d="M1086,266h44v4h-44zM1094,204h28v3h-28z" fill="#7ff4ff"/>')}${live('<circle class="blink" cx="1107" cy="86" r="4.500" fill="#ff3b5c"/>')}
        ${sign(946, 276, '天気', '#fcee0a', 34)}${sign(1226, 276, '電脳街', '#ff5fc0', 32)}${sign(1404, 348, '茶屋', '#3fe9ff', 24)}${sign(756, 372, '酒', '#ff7a4d', 24)}`;
    },
  },

  // Outrun: a grid road to a striped sun
  synthwave: {
    kanji: '疾走', look: 3, focus: 1080, show: 0,
    zenith: ['#6a3ab8', '#2a0d52', '#0a0218'], horizon: ['#ffb0c8', '#ff4f9a', '#5a1470'], cloud: ['#ffe0f0', '#ff8ac0', '#4a1a6a'], deep: ['#3a1468', '#240a48', '#0c031c'],
    tones: { mount: ['#6a3a98', '#3a1260', '#170530'], line: ['#ff9fe0', '#ff5cc8', '#e03ab0'], floor: ['#4a1c78', '#260848', '#0e031f'], grid: ['#ff8ad8', '#ff4fb8', '#d030a8'], palm: ['#2c0f4a', '#16052c', '#07010f'], cyan: ['#8ff4ff', '#2de2e6', '#1cb8c8'] },
    svg: () => {
      const r = dice(9), n = 17, top = Array.from({ length: n }, (_, i) => [i * 100, 468 - r(40, 90) * (0.35 + 1.5 * Math.min(1, Math.abs(i * 100 - 1080) / 520))]);
      const low = top.map(([x], i) => [x + 50, 468 - (i % 2 ? 22 : 34)]);
      const palm = (x: number, y: number, h: number, lean: number): string => `<path d="M${x},${y}q${lean * 0.2},${-h * 0.6} ${lean},${-h}" fill="none" stroke="${v('palm')}" stroke-width="${f(h * 0.05)}"/>${[-170, -140, -105, -70, -38, -8, 14, 166].map((a) => { const L = h * 0.42, c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180), ex = x + lean + c * L, ey = y - h + s * L * 0.55 + L * 0.42; return `<path d="M${f(x + lean)},${f(y - h)}Q${f(x + lean + c * L * 0.6)},${f(y - h + s * L * 0.75 - L * 0.12)} ${f(ex)},${f(ey)}Q${f(x + lean + c * L * 0.5)},${f(y - h + s * L * 0.5 + L * 0.08)} ${f(x + lean)},${f(y - h)}Z" fill="${v('palm')}"/>`; }).join('')}`;
      return `<defs>${fade('haze', '#ff4fb8', 0.55, 0)}</defs>
        <path d="M0,468${top.map(([x, y], i) => `L${x},${f(y)}L${low[i][0]},${f(low[i][1])}`).join('')}L1600,468Z" fill="${v('mount')}"/>
        <path d="${top.map(([x, y], i) => `M${x},${f(y)}L${low[i][0]},${f(low[i][1])}L${x},468L${x},${f(y)}L${f((low[i - 1] ?? [x - 50, 0])[0])},${f((low[i - 1] ?? [0, 440])[1])}M${x},468L${f((low[i - 1] ?? [x - 50, 0])[0])},${f((low[i - 1] ?? [0, 440])[1])}`).join('')}" fill="none" stroke="${v('line')}" stroke-width="1.600" opacity=".8"/>
        <path d="M0,468H1600V900H0Z" fill="${v('floor')}"/>
        <g fill="none" stroke="${v('grid')}" stroke-width="2"><path d="${R(47, (i) => `M${f(1080 + (i - 23) * 34)},468L${f(1080 + (i - 23) * 330)},900`)}" opacity=".7"/><path d="${R(14, (i) => `M0,${f(468 + 430 * (i / 13) ** 2.3)}H1600`)}"/></g>
        <path d="M0,468H1600V540H0Z" fill="url(#haze)"/><path d="M0,468H1600" stroke="${v('cyan')}" stroke-width="3"/>
        ${palm(1400, 560, 330, -38)}${palm(1496, 600, 420, 30)}${palm(760, 520, 190, 22)}${palm(706, 530, 236, -24)}`;
    },
  },

  // Terminal: a wireframe range on a green screen, with a listening dish
  phosphor: {
    kanji: '端末', look: 2, focus: 1120, show: -0.4,
    zenith: ['#1c6a34', '#0f3a1c', '#010602'], horizon: ['#5fd07a', '#2f8a45', '#062410'], cloud: ['#a8ffc0', '#6fe08a', '#0f4a20'], deep: ['#0a2f16', '#06200e', '#010a04'],
    tones: { fill: ['#07230f', '#04170a', '#020b05'], line: ['#8dffa8', '#4fe873', '#2bd653'], dim: ['#2f9a4b', '#1f7a38', '#155f2a'] },
    svg: () => {
      const r = dice(77), W = 33, rows = 10, p: [number, number][][] = [];
      for (let k = 0; k < rows; k++) p.push(Array.from({ length: W }, (_, i) => { const x = i * 50 + (k % 2) * 25, near = Math.abs(x - 1120) / 1000; return [x, 468 + k * k * 5.6 - r(18, 130) * Math.max(0.12, 1 - k / 6) * (0.25 + near)]; }));
      const mesh = p.map((row, k) => `<path d="M0,900${row.map(([x, y]) => `L${x},${f(y)}`).join('')}L1650,900Z" fill="${v('fill')}" stroke="${v(k ? 'dim' : 'line')}" stroke-width="${k ? 1.4 : 2.2}"/>${k < rows - 1 ? `<path d="${row.map(([x, y], i) => `M${x},${f(y)}L${f(p[k + 1][i][0])},${f(p[k + 1][i][1])}${p[k + 1][i + 1] ? `M${x},${f(y)}L${f(p[k + 1][i + 1][0])},${f(p[k + 1][i + 1][1])}` : ''}`).join('')}" stroke="${v('dim')}" stroke-width="1" opacity=".55"/>` : ''}`).join('');
      const dish = (x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})" fill="${v('fill')}" stroke="${v('line')}" stroke-width="${f(2.4 / s)}" stroke-linejoin="round"><path d="M-34,120L-8,40H8L34,120ZM-24,90H24M-15,62H15M-24,90L15,62M24,90L-15,62"/><path d="M-92,-40A96,96 0 0 0 66,62Z"/><path d="M-60,-16Q-8,12 34,44M-92,-40L38,-58L66,62M-13,11L38,-58"/><circle cx="38" cy="-58" r="6"/></g>`;
      return `${mesh}${dish(1170, 372, 1.35)}${dish(930, 420, 0.62)}${dish(1400, 410, 0.7)}${live(`<circle class="blink" cx="1221" cy="294" r="7" fill="#eaff7a"/><g fill="none" stroke="${v('line')}" stroke-width="2.500" class="ping"><path d="M1250,270a46,46 0 0 1 26,42M1262,240a80,80 0 0 1 44,74M1274,210a114,114 0 0 1 62,106"/></g>`)}`;
    },
  },

  // Northern lights over a frozen lake
  aurora: {
    kanji: '極光', sea: true, aurora: true, focus: 1120, show: -0.5,
    zenith: ['#3f86b8', '#2c3f74', '#03101a'], horizon: ['#d0ecf0', '#f0a890', '#0c3a44'], cloud: ['#ffffff', '#f5c0b4', '#1c3c48'], deep: ['#2a7488', '#35456a', '#03141c'],
    tones: { far: ['#8fb4c8', '#8a7a9c', '#123440'], snow: ['#ffffff', '#ffdcd0', '#6fa3ac'], mid: ['#57808c', '#4c5070', '#0a222a'], dark: ['#2a5048', '#26304a', '#04110f'], ice: ['#eef8fb', '#e8c8cc', '#1d4650'], log: ['#8a5a3c', '#6b4038', '#2a1c18'] },
    svg: () => `<defs>${lamp('lamp', '#ffbe64', 0.75)}</defs>
      <path d="M700,468L820,320L868,366L958,232L1010,300L1046,276L1150,400L1236,300L1280,340L1370,214L1440,310L1480,290L1600,420V468Z" fill="${v('far')}"/>
      <path d="M958,232L1010,300L1046,276L1080,316L1052,308L1036,340L1010,322L984,352L962,300L930,322L906,308ZM1370,214L1440,310L1418,304L1396,344L1372,300L1344,330L1326,276ZM820,320L868,366L846,362L830,384L812,360L794,352ZM1236,300L1280,340L1256,340L1240,366L1222,340L1206,336Z" fill="${v('snow')}"/>
      <path d="${hills(0, 1600, 440, 20, 110, 3.1, 470)}" fill="${v('mid')}"/><path d="${woods(0, 1600, 468, 24, 58, 13, 3)}" fill="${v('mid')}"/>
      <path d="M1040,474q120,-34 260,-26t300,-22V560q-150,-30 -300,-34t-260,-52z" fill="${v('ice')}"/>
      <path d="${woods(1330, 1600, 500, 90, 190, 34, 17)}${woods(1040, 1110, 478, 50, 84, 26, 29)}" fill="${v('dark')}"/>
      <path d="M1180,492v-50h116v50z" fill="${v('log')}"/><path d="M1180,454h116M1180,467h116M1180,480h116" stroke="${v('dark')}" stroke-width="2" opacity=".5"/><path d="M1164,448l74,-50 74,50l-6,6H1170z" fill="${v('ice')}"/><path d="M1268,418v-30h14v40z" fill="${v('dark')}"/>${live('<path class="smoke" d="M1275,384q-12,-18 2,-34t-2,-38" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".22"/>')}
      ${lit(glow(1226, 480, 120) + '<path d="M1196,460h22v18h-22zM1264,460h18v18h-18z" fill="#ffd07a"/><path d="M1232,458h18v34h-18z" fill="#ffb050"/>')}`,
  },

  // Campfire in the pines
  ember: {
    kanji: '焚火', focus: 1060, show: -0.2, air: { kind: 'ember', n: 34, tones: ['#ffb04d', '#ff7a2f', '#ffd98a'], when: 'night' },
    zenith: ['#5a88a8', '#5c2c34', '#0a0608'], horizon: ['#f0d8b4', '#ff8a3d', '#3a1a12'], cloud: ['#fff4e4', '#ffb080', '#3a2620'], deep: ['#5a5a40', '#402018', '#0a0605'],
    tones: { far: ['#9aa894', '#9c5440', '#2a1712'], mid: ['#68805f', '#63342c', '#1a0f0c'], dark: ['#37503a', '#371d1a', '#0e0807'], ground: ['#7c8a58', '#5a3024', '#160d09'], tent: ['#e8a24a', '#e07a35', '#a8521f'], tent2: ['#b87428', '#a8501f', '#5c2a12'], wood: ['#7a5236', '#5c3222', '#2c1811'] },
    svg: () => `<defs>${lamp('lamp', '#ff9a3d', 0.75)}${lamp('warm', '#ff8a2d', 0.32)}</defs>
      <path d="${hills(0, 1600, 372, 92, 170, 0.8, 480)}" fill="${v('far')}"/><path d="${hills(0, 1600, 430, 40, 160, 2.2)}" fill="${v('mid')}"/><path d="${woods(0, 1600, 462, 50, 110, 20, 8)}" fill="${v('mid')}"/>
      <path d="${woods(0, 860, 512, 130, 240, 46, 21)}${woods(1290, 1600, 520, 170, 310, 48, 33)}" fill="${v('dark')}"/>
      <path d="M0,520Q400,486 800,500T1600,492V900H0Z" fill="${v('ground')}"/>
      ${lit(`<ellipse cx="1010" cy="548" rx="420" ry="120" fill="url(#warm)"/>`)}
      <path d="M1080,540L1172,404L1282,540Z" fill="${v('tent')}"/><path d="M1172,404L1282,540H1330L1200,410Z" fill="${v('tent2')}"/><path d="M1172,420L1150,540H1196Z" fill="${v('wood')}"/><path d="M1172,404l-6,-12M1172,404l8,-12" stroke="${v('wood')}" stroke-width="4"/>
      ${lit('<path d="M1172,420L1150,540H1196Z" fill="#ffd98a" opacity=".9"/>')}
      <g transform="translate(960 560)"><path d="M-46,8L34,-12M46,8L-34,-12M-40,0h80" stroke="${v('wood')}" stroke-width="13" stroke-linecap="round"/>${lit(glow(0, -34, 170))}${live(`<g transform="translate(960 560)"><path class="flame" d="M0,-96C10,-66 34,-56 30,-26C28,-4 14,4 0,4S-30,-6 -30,-28C-30,-50 -8,-58 0,-96Z" fill="#ff7a2d"/><path class="flame flame--b" d="M2,-62C8,-44 20,-36 18,-18C16,-4 8,2 0,2S-18,-4 -18,-18C-18,-34 -4,-40 2,-62Z" fill="#ffc94d"/></g>`)}</g>
      <path d="M816,574q44,-14 88,0v15h-88z" fill="${v('wood')}"/><path d="M1016,588q50,-16 96,0v15h-96z" fill="${v('wood')}"/>`,
  },

  // Snow country: thatched farmhouses, always under snow
  yukiguni: {
    kanji: '雪国', focus: 1080, show: -0.3, air: { kind: 'dust', n: 46, tones: ['#ffffff', '#dbe8ff'] },
    zenith: ['#7fa8d0', '#4a4a80', '#0a1226'], horizon: ['#eaf2fa', '#f7b5a8', '#2c3c64'], cloud: ['#ffffff', '#ffd0c8', '#3c4a70'], deep: ['#dfeaf5', '#c8a8bc', '#2c3a5e'],
    tones: { far: ['#b9cde2', '#a88cb0', '#2a3a62'], mid: ['#d3e1f0', '#c8a4bc', '#33456f'], snow: ['#ffffff', '#ffdcd8', '#7d92c2'], shade: ['#cbdcee', '#d8a4b4', '#4a5e92'], tree: ['#56748a', '#50486c', '#101a34'], wall: ['#7d5f4c', '#6b4448', '#1f1c30'], thatch: ['#8f7a64', '#7a5558', '#2a2640'] },
    svg: () => {
      const house = (x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-70,0v-46h140v46z" fill="${v('wall')}"/><path d="M-62,-46L0,-150L62,-46z" fill="${v('wall')}"/><path d="M0,-176L96,-30H76L0,-150L-76,-30H-96Z" fill="${v('thatch')}"/><path d="M0,-188Q10,-184 16,-172L104,-34Q92,-26 82,-36L0,-160L-82,-36Q-92,-26 -104,-34L-16,-172Q-10,-184 0,-188Z" fill="${v('snow')}"/><path d="M96,-30L76,-30L0,-150L0,-160L82,-36Z" fill="${v('shade')}"/>
        <path d="M-16,-104h32M-30,-76h60M-52,-24h26M26,-24h26" stroke="${v('tree')}" stroke-width="3" opacity=".5"/>${lit(`${glow(0, -40, 130)}<path d="M-12,-118h10v13h-10zM2,-118h10v13h-10zM-28,-90h14v15h-14zM-7,-90h14v15h-14zM14,-90h14v15h-14zM-56,-36h20v22h-20zM36,-36h20v22h-20z" fill="#ffcb70"/><path d="M-12,-40h24v40h-24z" fill="#ffab45"/>`)}<path d="M-96,0q96,-18 192,0v14h-192z" fill="${v('snow')}"/></g>`;
      return `<defs>${lamp('lamp', '#ffb24d', 0.55)}</defs>
        <path d="${hills(0, 1600, 380, 84, 150, 2.6, 480)}" fill="${v('far')}"/><path d="${hills(0, 1600, 420, 46, 170, 1.4)}" fill="${v('mid')}"/><path d="${woods(0, 1600, 452, 40, 84, 22, 14)}" fill="${v('tree')}" opacity=".75"/>
        <path d="M0,474Q380,430 780,470T1600,440V900H0Z" fill="${v('shade')}"/>${house(800, 486, 0.62)}${house(1398, 478, 0.8)}<path d="${woods(1480, 1600, 510, 120, 210, 40, 6)}${woods(640, 730, 490, 60, 110, 30, 9)}" fill="${v('tree')}"/>
        <path d="M0,540Q420,486 900,520T1600,500V900H0Z" fill="${v('snow')}"/>${house(1090, 548, 1.28)}
        <path d="${R(22, (i) => { const t = i / 21, x = 1092 - 330 * t * t - 60 * t + (i % 2 ? 9 : -9) * (1 + t), y = 572 + 330 * t ** 1.5, s = 3 + 7 * t; return `M${f(x - s)},${f(y)}a${f(s)},${f(s * 0.5)} 0 1 0 ${f(2 * s)},0a${f(s)},${f(s * 0.5)} 0 1 0 ${f(-2 * s)},0`; })}" fill="${v('shade')}"/><path d="M0,640Q300,590 760,650T1600,610V900H0Z" fill="${v('shade')}" opacity=".35"/>
        <g transform="translate(1290 566)"><circle cy="-14" r="20" fill="${v('snow')}" stroke="${v('shade')}" stroke-width="2"/><circle cy="-42" r="14" fill="${v('snow')}" stroke="${v('shade')}" stroke-width="2"/><path d="M-13,-52h26l-4,-16h-18z" fill="#c8433a"/><path d="M-5,-44v3M5,-44v3" stroke="#222b40" stroke-width="3" stroke-linecap="round"/></g>`;
    },
  },

  // Pixel valley
  pixel: {
    kanji: '冒険', look: 1, focus: 1080, show: 0.6, air: { kind: 'firefly', n: 18, tones: ['#fff27a', '#b8ff9a'], when: 'night' },
    zenith: ['#3f8cff', '#4a3a98', '#0a0c2a'], horizon: ['#a8e4ff', '#ff9a6a', '#2a2c70'], cloud: ['#ffffff', '#ffc0a8', '#4a4e90'], deep: ['#2c6ad0', '#4a3480', '#0a0f30'],
    tones: { far: ['#78b0e8', '#8a5c9c', '#22285c'], hill: ['#58b860', '#7a6a58', '#1b3a4c'], hill2: ['#3f9a50', '#5c5048', '#142c40'], grass: ['#7ad85a', '#a08a50', '#20484c'], dirt: ['#a86c3c', '#8a4c3c', '#2a2038'], tree: ['#2c7a44', '#4a4438', '#0f2434'], leaf: ['#4aa854', '#6a5c44', '#17343e'], wall: ['#f0e4c8', '#f0b890', '#6a6a94'], roof: ['#e0483c', '#b83c3c', '#5c2444'], wood: ['#8a5430', '#6a3830', '#221a30'] },
    svg: () => {
      const P = 8, r = dice(5), q = (n: number): number => Math.round(n / P) * P;
      const step = (y: number, amp: number, len: number, seed: number): string => { let d = `M0,900`; for (let x = 0; x < 1600; x += P * 2) d += `V${q(y - amp * (0.6 * Math.sin(x / len + seed) + 0.4 * Math.sin(x / (len * 0.4) + seed * 3)))}H${x + P * 2}`; return `${d}V900Z`; };
      const art = (x: number, y: number, rows: string[], pal: Record<string, string>, s = P): string => Object.entries(pal).map(([k, c]) => `<path d="${rows.map((row, j) => [...row].map((ch, i) => (ch === k ? `M${x + i * s},${y - (rows.length - j) * s}h${s}v${s}h-${s}z` : '')).join('')).join('')}" fill="${c}"/>`).join('');
      const tree = (x: number, y: number, s = P): string => art(x, y, ['..LLLL..', '.LLLLTT.', 'LLLLTTTT', 'LLLTTTTT', 'LTTTTTTT', '.TTTTTT.', '...WW...', '...WW...'], { L: v('leaf'), T: v('tree'), W: v('wood') }, s);
      const mill = ['....RRRRRR....', '...RRRRRRRR...', '..RRRRRRRRRR..', '...CCCCCCCC...', '...CCCCCCDD...', '...CCCCCCDD...', '..CCCCCCCCDD..', '..CCCCCCCCDD..', '..CCCCCCCCDD..', '.CCCCCCCCCCDD.', '.CCCCCWWCCCDD.', '.CCCCCWWCCCDD.', '.CCCCCWWCCCDD.'];
      const home = ['...RRRRRRRR...', '..RRRRRRRRRR..', '.RRRRRRRRRRRR.', 'RRRRRRRRRRRRRR', '.CCCCCCCCCCCC.', '.CCCCCCCCCCCC.', '.CCCCCCWWCCCC.', '.CCCCCCWWCCCC.'];
      const pal = { R: v('roof'), C: v('wall'), D: v('far'), W: v('wood') };
      return `<g shape-rendering="crispEdges"><path d="${step(384, 60, 150, 0.6)}" fill="${v('far')}"/><path d="${step(440, 34, 120, 2)}" fill="${v('hill')}"/><path d="${step(478, 22, 170, 4)}" fill="${v('hill2')}"/>
        ${R(22, (i) => tree(q(i * 74 + r(0, 30)), q(492 + r(-8, 12)), 5))}
        ${art(1024, 544, mill, pal, 13)}${live(`<g transform="translate(1114 396)"><g class="mill"><path d="M-7,-7h14v14h-14zM-6,-126h12v126h-12zM-6,0h12v126h-12zM0,-6h126v12H0zM-126,-6H0v12h-126z" fill="${v('wood')}"/><path d="M6,-122h30v84h-30zM-36,38h30v84h-30zM38,6h84v30h-84zM-122,-36h84v30h-84z" fill="${v('wall')}"/></g></g>`)}
        ${art(1296, 552, home, pal, 10)}${art(816, 548, home, pal, 8)}${tree(1464, 560, 14)}${tree(720, 560, 11)}${tree(1250, 552, 7)}
        <path d="M0,552H1600V576H0Z" fill="${v('grass')}"/><path d="M0,576H1600V900H0Z" fill="${v('dirt')}"/><path d="${R(100, (i) => `M${i * 16},576h8v${i % 3 ? 8 : 16}h-8z`)}" fill="${v('grass')}"/><path d="${R(70, () => `M${q(r(0, 1600))},${q(r(600, 880))}h16v8h-16z`)}" fill="${v('wood')}" opacity=".5"/>
        ${lit('<path d="M1316,512h20v20h-20zM1396,512h20v20h-20zM832,524h16v16h-16zM896,524h16v16h-16zM1063,453h26v26h-26z" fill="#ffd95a"/>')}
        ${live(`<g class="bob">${art(944, 552, ['.HHHH.', 'HHHHHH', '.FFFF.', '.FFFF.', 'SBBBB.', 'SBBBB.', '.B..B.'], { H: '#4a6ae0', F: '#f4c8a0', B: '#d8433f', S: '#e8e8f0' }, 6)}</g>`)}</g>`;
    },
  },

  // Summer: a country station between the paddies
  daybreak: {
    kanji: '夏空', focus: 1080, show: 0.7, air: { kind: 'firefly', n: 24, tones: ['#e6ff8a', '#c8ff6a'], when: 'night' },
    zenith: ['#1f7ae8', '#5a5aa8', '#0c1a3c'], horizon: ['#bfe6ff', '#ffb27a', '#34507a'], cloud: ['#ffffff', '#ffc8a4', '#4a5f88'], deep: ['#5aa86a', '#7a6a58', '#16303c'],
    tones: { far: ['#7fb4c8', '#94789c', '#253e62'], hill: ['#4f9a62', '#706458', '#173244'], wood: ['#2f7a4c', '#544c48', '#0e2434'], field: ['#8fd65a', '#c4a050', '#24484e'], field2: ['#7ecb54', '#b69448', '#20424a'], water: ['#a8dcf5', '#ffc09a', '#3a5a84'], pole: ['#5c5a58', '#4c3c44', '#111c30'], road: ['#d9cdb4', '#c8987c', '#3a4658'], roof: ['#c85a3c', '#a0443c', '#3c2638'], wall: ['#f8ecd4', '#f5c4a0', '#5c6688'], puff: ['#ffffff', '#ffd9bc', '#3c5078'], puff2: ['#d6eafb', '#f2b49a', '#2c4066'], rail: ['#8a7a6c', '#6c5050', '#202a3c'], sun: ['#ffc81e', '#f09a28', '#8a7a3c'] },
    svg: () => {
      const pole = (x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})" fill="${v('pole')}"><path d="M-5,0L-3.500,-330H3.500L5,0zM-58,-308h116v8h-116zM-44,-276h88v7h-88z"/><path d="M-52,-318h7v10h-7zM-26,-318h7v10h-7zM19,-318h7v10h-7zM45,-318h7v10h-7zM10,-250h22v36h-22z"/></g>`;
      const puffs = crown(700, 372, 190, 74, 60, 46, ['puff', 'puff', 'puff2'], 31) + crown(760, 280, 120, 88, 46, 44, ['puff', 'puff', 'puff2'], 32) + crown(790, 196, 66, 60, 26, 36, ['puff', 'puff'], 33) + crown(1330, 392, 180, 50, 44, 36, ['puff', 'puff', 'puff2'], 34) + crown(1290, 326, 84, 50, 26, 34, ['puff', 'puff2'], 35);
      const poles: [number, number, number][] = [[1468, 640, 1.2], [1250, 566, 0.8], [1128, 528, 0.54], [1056, 506, 0.38], [1010, 492, 0.27]];
      const wires = poles.slice(1).map(([x, y, s], i) => { const [px, py, ps] = poles[i]; return [-52, -20, 22, 50].map((dx) => `M${f(px + dx * ps)},${f(py - 316 * ps)}Q${f((px + x) / 2 + dx * 0.5 * (ps + s))},${f((py - 316 * ps + y - 316 * s) / 2 + 60 * ps)} ${f(x + dx * s)},${f(y - 316 * s)}`).join(''); }).join('');
      const flower = (x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0,0Q4,-50 0,-96" stroke="${v('wood')}" stroke-width="6" fill="none"/><path d="M2,-44q28,-18 40,-4q-16,16 -40,4zM0,-60q-26,-20 -40,-4q16,16 40,4z" fill="${v('wood')}"/>${R(14, (i) => `<ellipse cx="0" cy="-27" rx="7" ry="15" fill="${v('sun')}" transform="translate(0 -104) rotate(${(i * 360) / 14})"/>`)}<circle cy="-104" r="17" fill="${v('rail')}"/></g>`;
      return `<defs>${lamp('lamp', '#ffe3a0', 0.7)}</defs><g class="fair">${puffs}</g><path d="${hills(0, 1600, 420, 60, 210, 0.9)}" fill="${v('far')}"/><path d="${hills(0, 1600, 448, 34, 130, 3.4)}" fill="${v('hill')}"/><path d="${crownRow(0, 1600, 474)}" fill="${v('wood')}"/>
        <path d="M0,478H1600V900H0Z" fill="${v('field')}"/><path d="${R(9, (i) => { const a = 478 + 420 * (i / 9) ** 2, b = 478 + 420 * ((i + 0.5) / 9) ** 2; return `M0,${f(a)}H1600V${f(b)}H0Z`; })}" fill="${v('field2')}"/><path d="M0,512H760L690,534H0ZM0,588H600L480,640H0Z" fill="${v('water')}" opacity=".75"/>
        <path d="M988,482h9L1400,900H1010Z" fill="${v('road')}"/><path d="M992,492h1.500L1240,900h-70Z" fill="${v('field2')}"/>
        <g transform="translate(806 520)"><path d="M-120,0h236v16h-236z" fill="${v('road')}"/><path d="M-84,0v-62h156V0z" fill="${v('wall')}"/><path d="M-108,-60L-72,-100H62L96,-60Z" fill="${v('roof')}"/><path d="M-66,-44h34v44h-34zM-16,-44h28v26h-28zM28,-44h28v26h-28z" fill="${v('rail')}"/><path d="M88,0v-46M88,-46h-18v-20h52v20z" stroke="${v('pole')}" stroke-width="4" fill="${v('wall')}"/>${lit(glow(0, -30, 150) + '<path d="M-66,-44h34v44h-34zM-16,-44h28v26h-28zM28,-44h28v26h-28z" fill="#ffd98a"/>')}</g>
        <path d="${wires}" fill="none" stroke="${v('pole')}" stroke-width="2"/>${poles.slice().reverse().map(([x, y, s]) => pole(x, y, s)).join('')}
        ${[[1306, 590, 0.42], [1334, 600, 0.5], [1366, 610, 0.56], [1400, 622, 0.62], [1440, 636, 0.7], [1516, 640, 0.74], [1556, 650, 0.8], [1596, 660, 0.86]].map(([x, y, s]) => flower(x, y, s)).join('')}`;
    },
  },

  // Blossom: cherry trees along a river with a red bridge
  sakura: {
    kanji: '桜', sea: true, focus: 1090, show: 0.6, air: { kind: 'petal', n: 46, tones: ['#ffc4d6', '#ffe1ea', '#ff9fbe'] },
    zenith: ['#86bdf0', '#7a62a8', '#1c1a44'], horizon: ['#fff0f2', '#ffb0a8', '#5a4478'], cloud: ['#ffffff', '#ffd0d0', '#6a5890'], deep: ['#6fb4cc', '#8a6a9c', '#1c1c46'],
    tones: { far: ['#c8d8ec', '#b08cb4', '#3a3468'], mid: ['#a8c4b4', '#94788c', '#2a2858'], bank: ['#8fc47a', '#a08468', '#2c3452'], trunk: ['#6b4a4a', '#543544', '#1c1634'], pink: ['#ffb3cb', '#f792ac', '#8a5c94'], light: ['#ffdbe6', '#ffc0c8', '#b084b4'], deepp: ['#f283a8', '#d06a90', '#5c3c78'], red: ['#d8433f', '#b83a42', '#6a2848'], dark: ['#8a2a30', '#702838', '#341834'] },
    svg: () => {
      const bridge = `<path d="M740,508Q900,400 1060,508V528Q900,424 740,528Z" fill="${v('red')}"/><path d="M736,480Q900,372 1064,480" fill="none" stroke="${v('red')}" stroke-width="8"/><path d="${R(11, (i) => { const x = 752 + i * 29.6, t = (x - 900) / 160, y = 508 - 54 * (1 - t * t); return `M${f(x)},${f(y)}v-32`; })}" stroke="${v('red')}" stroke-width="6"/><path d="M820,478v66M980,478v66" stroke="${v('dark')}" stroke-width="10"/>`;
      const tones = ['light', 'pink', 'deepp'];
      return `<defs>${lamp('lamp', '#ffc58a', 0.7)}</defs><path d="${hills(0, 1600, 412, 48, 180, 2.8, 470)}" fill="${v('far')}"/><path d="${hills(0, 1600, 444, 26, 110, 0.6, 470)}" fill="${v('mid')}"/>
        ${R(13, (i) => crown(i * 128 - 10, 448 - (i % 3) * 5, 70, 27, 60, 10, tones, 300 + i))}
        ${mirror(bridge, 528, 0.3)}${bridge}
        <path d="M0,470V560Q360,540 752,512Q520,484 300,470ZM1046,512Q1260,470 1600,470V706Q1330,650 1046,512Z" fill="${v('bank')}"/>
        <path d="M1330,600C1346,500 1316,430 1268,340M1338,486C1384,430 1430,380 1470,300M1318,420C1330,350 1340,300 1336,230" fill="none" stroke="${v('trunk')}" stroke-width="24" stroke-linecap="round"/><path d="M1316,604q20,-60 22,-110l14,0q0,60 26,112z" fill="${v('trunk')}"/>
        ${crown(1240, 316, 138, 74, 190, 16, tones, 71)}${crown(1480, 290, 150, 84, 210, 17, tones, 73)}${crown(1350, 208, 160, 82, 230, 17, tones, 79)}${crown(1560, 400, 90, 50, 90, 14, tones, 83)}
        ${lit([[700, 494], [1096, 500], [1190, 520], [1430, 548], [560, 506]].map(([x, y]) => `${glow(x, y - 26, 70)}<path d="M${x - 8},${y - 38}h16v22h-16z" fill="#ffd9a0"/><path d="M${x - 10},${y - 40}h20M${x - 10},${y - 15}h20M${x},${y - 15}v22" stroke="#7a3a3a" stroke-width="3"/>`).join(''))}`;
    },
  },

  // Ink: mountains in mist
  sumi: {
    kanji: '墨', look: 4, focus: 1120, show: 0.5,
    zenith: ['#f1e9d8', '#eadcc4', '#b9b4ab'], horizon: ['#faf5ea', '#f2dcc0', '#d4cec2'], cloud: ['#fffdf7', '#fbeedb', '#e2ddd2'], deep: ['#f7f1e5', '#efdcc2', '#cdc7bb'],
    tones: { a: ['#b9b6ae', '#b5a79a', '#8d8a86'], b: ['#8f8d88', '#8a7d74', '#66645f'], c: ['#5c5a57', '#5a4f49', '#434240'], ink: ['#1e1c1a', '#221c19', '#171615'], mist: ['#f8f3e8', '#f1e0c8', '#cbc5b9'] },
    svg: () => {
      const m = (d: string, t: string, id: string): string => `<linearGradient id="${id}m" x2="0" y2="1"><stop stop-color="${v('mist')}"/><stop offset=".6" stop-color="${v('mist')}"/><stop offset="1" stop-color="${v('mist')}" stop-opacity="0"/></linearGradient><path d="${d}" fill="url(#${id}m)"/><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${v(t)}"/><stop offset=".75" stop-color="${v(t)}" stop-opacity=".18"/><stop offset="1" stop-color="${v(t)}" stop-opacity="0"/></linearGradient><path d="${d}" fill="url(#${id})"/>`;
      return `<filter id="brush" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter><g filter="url(#brush)">
        ${m('M620,470C700,420 730,330 800,300C840,284 850,220 900,190C930,210 940,270 990,290C1040,320 1080,400 1180,470Z', 'a', 'i1')}${m('M1040,490C1100,440 1110,320 1180,230C1200,180 1230,130 1262,118C1300,140 1310,220 1350,270C1400,330 1420,420 1520,490Z', 'b', 'i2')}${m('M860,540C940,500 960,430 1020,400C1050,380 1070,350 1100,344C1150,370 1170,430 1230,460C1270,480 1290,520 1340,540Z', 'b', 'i3')}${m('M1240,600C1300,520 1330,400 1400,330C1440,290 1480,280 1520,250C1560,240 1580,220 1600,210V600Z', 'c', 'i4')}
        <path d="M1600,250C1540,262 1500,300 1452,312M1600,318C1556,316 1530,344 1490,352M1520,278q-20,-34 -60,-36" fill="none" stroke="${v('ink')}" stroke-width="11" stroke-linecap="round"/>
        ${[[1440, 300, 50], [1470, 236, 44], [1500, 340, 48], [1540, 246, 58], [1586, 300, 52], [1570, 356, 40]].map(([x, y, w]) => `<path d="M${x - w},${y + 7}q${w * 0.4},-25 ${w},-25t${w},25q-${w},-11 -${w * 2},0z" fill="${v('ink')}"/>`).join('')}</g>
        <path d="${woods(1010, 1180, 424, 14, 26, 9, 4)}" fill="${v('c')}" opacity=".7"/>
        <g fill="none" stroke="${v('ink')}" stroke-width="3.500" stroke-linecap="round" class="dayonly"><path d="M980,180q13,-11 22,1q11,-12 23,-1M1042,150q10,-8 16,1q9,-9 17,0M930,150q8,-7 13,0q7,-7 14,0"/></g>
        <path d="M800,566q70,22 150,0l-22,20h-104z" fill="${v('ink')}"/><path d="M866,568v-36M858,536q8,-14 17,0z" stroke="${v('ink')}" stroke-width="4" fill="${v('ink')}"/><path d="M884,540L950,590" stroke="${v('ink')}" stroke-width="2.500"/>
        <path d="M740,600h60M770,612h100M960,604h110M900,622h60" stroke="${v('b')}" stroke-width="2.500" stroke-linecap="round" opacity=".6"/>
        <g transform="translate(1376 556)"><rect width="46" height="46" rx="5" fill="#b3261e"/><path d="M10,12h26M10,22h26M23,12v10M23,22q-2,12 -13,15M23,22q2,12 13,15" stroke="#fbf3e4" stroke-width="3.600" fill="none" stroke-linecap="round"/></g>`;
    },
  },

  // Autumn: a pagoda among the maples
  momiji: {
    kanji: '紅葉', focus: 1070, show: 0.3, air: { kind: 'leaf', n: 30, tones: ['#d8432c', '#e8863a', '#f0b24a'] },
    zenith: ['#7fb0d8', '#70507c', '#1c1830'], horizon: ['#fbeed2', '#ff9a5a', '#503450'], cloud: ['#fffaf0', '#ffc090', '#5c4660'], deep: ['#b8843c', '#8a4a38', '#241a30'],
    tones: { far: ['#b8c0b4', '#b07c7c', '#3a2c48'], mid: ['#d8a860', '#b8684c', '#342440'], low: ['#b87838', '#8f4a38', '#281c34'], red: ['#d8432c', '#c03a2c', '#5c2438'], orange: ['#ee8638', '#dc6a34', '#703040'], gold: ['#f7b84a', '#f09a48', '#8a4850'], roof: ['#46525c', '#40344a', '#14111f'], wall: ['#c8503c', '#a8403a', '#42203a'], cream: ['#fff4de', '#ffd4ac', '#7a6480'], trunk: ['#58403a', '#46303a', '#17111f'] },
    svg: () => {
      const tones = ['gold', 'orange', 'red'];
      const floor = (y: number, w: number): string => `<path d="M${1080 - w * 0.52},${y}h${w * 1.04}v-34h-${w * 1.04}z" fill="${v('wall')}"/><path d="M${1080 - w * 0.44},${y - 6}h${w * 0.26}v-22h-${w * 0.26}zM${1080 - w * 0.13},${y - 3}h${w * 0.26}v-26h-${w * 0.26}zM${1080 + w * 0.18},${y - 6}h${w * 0.26}v-22h-${w * 0.26}z" fill="${v('cream')}"/><path d="M${1080 - w},${y - 30}Q${1080 - w * 0.7},${y - 38} ${1080 - w * 0.5},${y - 62}H${1080 + w * 0.5}Q${1080 + w * 0.7},${y - 38} ${1080 + w},${y - 30}Q${1080 + w * 0.94},${y - 22} ${1080 + w * 0.84},${y - 25}H${1080 - w * 0.84}Q${1080 - w * 0.94},${y - 22} ${1080 - w},${y - 30}Z" fill="${v('roof')}"/>`;
      const ys = [520, 460, 402, 346, 292], ws = [132, 120, 108, 96, 84];
      return `<defs>${lamp('lamp', '#ffb45a', 0.6)}</defs><path d="${hills(0, 1600, 396, 64, 200, 2, 480)}" fill="${v('far')}"/><path d="${hills(0, 1600, 440, 40, 140, 5)}" fill="${v('mid')}"/>${R(17, (i) => crown(i * 100, 462 - (i % 4) * 7, 62, 30, 54, 11, tones, 500 + i))}
        <path d="M0,500Q400,476 800,506T1600,494V900H0Z" fill="${v('low')}"/><path d="M1040,550h80L1300,900H860Z" fill="${v('far')}"/><path d="${R(9, (i) => { const y = 566 + i * i * 4.6, w = 44 + (y - 550) * 0.63; return `M${f(1080 - w)},${f(y)}H${f(1080 + w)}`; })}" stroke="${v('low')}" stroke-width="4" opacity=".5"/>${['red', 'orange', 'gold'].map((c, k) => { const q = dice(700 + k); return `<path d="${R(90, () => { const y = q(520, 880), x = q(0, 1600), s = 2 + (y - 500) * 0.014; return `M${f(x - s * 1.6)},${f(y)}a${f(s * 1.6)},${f(s * 0.7)} 0 1 0 ${f(s * 3.2)},0a${f(s * 1.6)},${f(s * 0.7)} 0 1 0 ${f(-s * 3.2)},0`; })}" fill="${v(c)}"/>`; }).join('')}
        ${ys.map((y, i) => floor(y, ws[i])).join('')}<path d="M1076,232v-92h8v92zM1066,214h28M1068,200h24M1069,187h22M1071,174h18" stroke="${v('roof')}" stroke-width="5" fill="${v('roof')}"/><path d="M950,520h260v16h-260zM930,536h300v16h-300z" fill="${v('far')}"/>
        ${lit(glow(1080, 400, 260) + ys.map((y, i) => `<path d="M${1080 - ws[i] * 0.13},${y - 3}h${ws[i] * 0.26}v-26h-${ws[i] * 0.26}z" fill="#ffc870"/>`).join(''))}
        <path d="M1420,620C1428,520 1400,460 1370,390M1426,500C1460,440 1490,410 1510,340" fill="none" stroke="${v('trunk')}" stroke-width="22" stroke-linecap="round"/>${crown(1350, 360, 116, 66, 160, 17, tones, 91)}${crown(1500, 330, 130, 80, 190, 18, tones, 92)}${crown(1424, 262, 120, 62, 150, 17, tones, 93)}
        ${crown(770, 506, 96, 48, 110, 15, tones, 94)}${crown(880, 530, 70, 34, 70, 13, tones, 95)}${crown(1290, 552, 80, 36, 80, 14, tones, 96)}
        ${[940, 1220].map((x) => `<g transform="translate(${x} 640)"><path d="M-22,0h44v-10h-12v-42h-20v42h-12zM-20,-52h40v-6h-40zM-15,-58h30v-24h-30zM-28,-82q18,-4 28,-20q10,16 28,20zM-4,-100h8v-8h-8z" fill="${v('roof')}"/>${lit(glow(0, -70, 90) + '<path d="M-9,-79h18v18h-18z" fill="#ffd98a"/>')}</g>`).join('')}`;
    },
  },
};

/** Round treetops along a line. */
function crownRow(x0: number, x1: number, y: number): string {
  const r = dice(61);
  let d = `M${x0},${y + 10}`;
  for (let x = x0; x < x1;) { const w = r(18, 46); d += `q${f(w / 2)},${f(-r(18, 44))} ${f(w)},0`; x += w; }
  return `${d}V${y + 10}Z`;
}

/** A place's landscape: the still part and the moving part. Its gradients get their own names, so several places can share a page. */
export function draw(id: string): [string, string] {
  parts = '';
  const own = (s: string): string => s.replace(/url\(#/g, `url(#${id}-`).replace(/ id="/g, ` id="${id}-`);
  return [own(LANDS[id].svg()), own(parts)];
}
