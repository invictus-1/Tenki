// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// node scripts/android-icon.mjs: the phone's icon layers from src-tauri/app-icon.svg.
// Android 8 and newer shows an icon as two layers and crops them to the phone's shape (a circle, a rounded square),
// showing only the middle 72 of 108 units. The drawing fills its tile almost to the edge, so as one picture it looked
// zoomed in. So the tile's colour becomes a full background layer, and the drawing without its tile goes in the
// middle, small enough to stay whole even in a circle (its farthest point is 28.4 units from the middle; the circle
// that always shows has a radius of 33).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const res = 'src-tauri/gen/android/app/src/main/res', tmp = mkdtempSync(join(tmpdir(), 'tenki-icon-'));
const tauri = (...a) => execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'icon', ...a], { stdio: 'ignore' });
const png = (svg, sizes) => { tauri(svg, '-o', tmp, ...sizes.flatMap((s) => ['-p', String(s)])); return sizes.map((s) => ({ s, data: readFileSync(join(tmp, `${s}x${s}.png`)) })); };

const svg = readFileSync('src-tauri/app-icon.svg', 'utf8');
const defs = svg.match(/<defs>.*?<\/defs>/s)[0];
const art = svg.slice(svg.indexOf('</defs>') + 7, svg.lastIndexOf('</svg>')).replace(/^<rect[^>]*\/><rect[^>]*\/>/, '');
if (art.includes('<rect')) throw new Error('the tile is still in the drawing');
const k = 1.05, [cx, cy] = [32, 32.5]; // the drawing's middle in its 64-unit tile
const layer = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="432" height="432">${defs}${body}</svg>`;
const front = join(tmp, 'front.svg'), back = join(tmp, 'back.svg');
writeFileSync(front, layer(`<g transform="translate(${54 - cx * k} ${54 - cy * k}) scale(${k})">${art}</g>`));
writeFileSync(back, layer('<rect width="108" height="108" fill="url(#b)"/>'));
const dens = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }, sizes = Object.values(dens);
const fg = png(front, sizes), bg = png(back, sizes);
for (const [d, s] of Object.entries(dens)) {
  writeFileSync(`${res}/mipmap-${d}/ic_launcher_foreground.png`, fg.find((p) => p.s === s).data);
  writeFileSync(`${res}/mipmap-${d}/ic_launcher_background.png`, bg.find((p) => p.s === s).data);
}
console.log(`front and back layers for ${Object.keys(dens).join(', ')} in ${res}`);
