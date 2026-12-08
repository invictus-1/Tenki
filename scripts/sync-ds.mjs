// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Copies the design system into src/ds: compiles tokens.json to tokens.css the way the design-system page does,
// and copies the component stylesheet and the scene script. Run by `npm run dev` and `npm run build`.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'design', 'project');
const out = join(root, 'src', 'ds');
mkdirSync(out, { recursive: true });

const t = JSON.parse(readFileSync(join(src, 'tokens.json'), 'utf8'));
const ids = t.color.themes.map((x) => x.id);
const themed = [...t.color.tokens, ...(t.shadow?.tokens ?? [])];
const val = (k, id) => (typeof k.value === 'string' ? k.value : (k.value[id] ?? k.value[ids[0]]));
let css = `/* ${t.name} — generated from tokens.json by scripts/sync-ds.mjs. Do not edit. */\n`;
ids.forEach((id, i) => {
  css += `${i ? `[data-theme="${id}"]` : `:root, [data-theme="${id}"]`} { ${themed.map((k) => `--${k.name}: ${val(k, id)}`).join('; ')}; }\n`;
});
css += `:root { ${[...t.spacing.tokens, ...t.radius.tokens].map((k) => `--${k.name}: ${k.value}`).join('; ')}; ${Object.entries(t.type.families).map(([k, v]) => `--font-${k}: ${v}`).join('; ')}; }\n`;
for (const g of t.type.groups) for (const s of g.styles) {
  css += `.${s.name} { font-family: var(--font-${s.family ?? g.family}); font-size: ${s.fontSize}; line-height: ${s.lineHeight}; font-weight: ${s.fontWeight};${s.letterSpacing ? ` letter-spacing: ${s.letterSpacing};` : ''} }\n`;
}
writeFileSync(join(out, 'tokens.css'), css);
copyFileSync(join(src, 'components', 'bundle.css'), join(out, 'bundle.css'));
copyFileSync(join(src, 'components', 'bundle.js'), join(out, 'bundle.js'));
writeFileSync(join(out, 'themes.json'), JSON.stringify(t.color.themes));
console.log(`design system synced: ${ids.length} themes`);
