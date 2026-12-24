// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The seven languages in the real app and in the setup's page: does it start in each, is the choice kept, and does everything
// fit, on a PC, on a narrow phone and with texts that are 40 % longer? With a made-up week, a data folder of its own
// and no internet. Run it on a desktop nobody sees:
//   python Security/fast/desk.py node scripts/languages-e2e.mjs <tenki.exe> <the setup's built page> <an empty folder> [<folder for pictures>] [start,pages,long,setup]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

const [exe, setupPage, work, pictures = path.join(work, 'pictures'), parts = 'start,pages,long,setup'] = process.argv.slice(2);
const part = (name) => parts.split(',').includes(name);
fs.mkdirSync(pictures, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 20000) => { const end = Date.now() + ms; let v; while (!(v = await f()) && Date.now() < end) await wait(100); return v; };
let n = 0, failed = 0;
const ok = (name, good, more = '') => { n++; if (!good) failed++; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : more); };
const LANGS = { en: 'en', de: 'de', es: 'es', ru: 'ru', zh: 'zh-Hans', ja: 'ja', ko: 'ko' };
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

/** Starts a program that draws pages and takes hold of its page. */
async function open(file, args, env, port, mine) {
  const child = spawn(file, args, { env: { ...process.env, ...env }, stdio: 'ignore' }), gone = new Promise((r) => child.on('exit', r));
  const page = await until(async () => { try { return (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.includes(mine)); } catch { return null; } }, 90000);
  if (!page) { child.kill(); throw new Error('no window'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), errors = [];
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.method === 'Fetch.requestPaused') return void send('Fetch.failRequest', { requestId: d.params.requestId, errorReason: 'InternetDisconnected' });
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    waiting.get(d.id)?.(d); waiting.delete(d.id);
  };
  const js = async (expression) => { const r = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] }); await send('Runtime.enable');
  return {
    send, js, errors,
    size: (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }),
    shot: async (name) => fs.writeFileSync(path.join(pictures, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64')),
    end: async () => { await Promise.race([send('Browser.close'), wait(1000)]); await Promise.race([gone, wait(4000)]); child.kill(); await gone; },
  };
}

/** In the page: every text that is cut off, sticks out, stands on another one, or breaks a button in two. */
function misfits() {
  const found = [], root = [...document.querySelectorAll('.sheet')].find((s) => s.offsetParent !== null || getComputedStyle(s).position === 'fixed') ?? document.body;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), seen = [];
  while (walk.nextNode()) {
    const node = walk.currentNode, el = node.parentElement, s = node.textContent.trim();
    if (!s || el.closest('.sr, svg, script, style, .ribbon, .pills, [hidden], textarea') || !el.checkVisibility()) continue;
    const range = document.createRange(); range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1), say = (what) => found.push(`${what}: ${s.slice(0, 40)}`);
    if (!rects.length) continue;
    const strip = el.closest('.welcome-themes'); // slides sideways
    if (!strip && rects.some((r) => r.left < -1 || r.right > innerWidth + 1)) say('sticks out');
    for (let a = el; a && a !== strip && a !== document.documentElement; a = a.parentElement) {
      const o = getComputedStyle(a), b = a.getBoundingClientRect();
      if (/hidden|clip/.test(o.overflowX) && rects.some((r) => r.right > b.right + 1 || r.left < b.left - 1)) { say(`cut off in ${a.className || a.id}`); break; }
      if (o.overflowY === 'hidden' && a.id !== 'app' && a !== document.body && rects.some((r) => r.top > b.bottom - 4)) { say(`below the edge of ${a.className || a.id}`); break; }
    }
    const key = el.closest('.tk-btn, .tk-seg button, .langs button');
    if (key && new Set(rects.map((r) => Math.round(r.top / 8))).size > 1) say('two lines on a button');
    if (key) { const b = key.getBoundingClientRect(); if (rects.some((r) => r.left < b.left + 1 || r.right > b.right - 1)) say('wider than its button'); }
    // Of a line only its letters: the big typefaces have a lot of air above and below them.
    const tall = parseFloat(getComputedStyle(el).fontSize) * 0.45;
    seen.push([s, el, rects.map((r) => ({ left: r.left, right: r.right, top: (r.top + r.bottom) / 2 - tall, bottom: (r.top + r.bottom) / 2 + tall }))]);
  }
  for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
    const [a, , ra] = seen[i], [b, , rb] = seen[j];
    if (seen[i][1].closest('.bar, #bar') !== seen[j][1].closest('.bar, #bar')) continue; // the page scrolls under the bar
    if (ra.some((x) => rb.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) found.push(`on each other: ${a.slice(0, 30)} | ${b.slice(0, 30)}`);
  }
  for (const [s, el, rects] of seen) {
    const art = el.closest('.tile:not(.tile-sun)')?.querySelector(':scope > svg')?.getBoundingClientRect();
    if (art && rects.some((r) => Math.min(r.right, art.right) - Math.max(r.left, art.left) > 6 && Math.min(r.bottom, art.bottom) - Math.max(r.top, art.top) > 6)) found.push(`on the drawing: ${s.slice(0, 40)}`);
  }
  return [...new Set(found)];
}
/** In the page: every text 40 % longer. Names stay: places, the languages, Tenki. */
function lengthen() {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode, el = node.parentElement, s = node.textContent.trim();
    if (!/\p{L}{3}/u.test(s) || s.includes('+++') || /Akariville|^Tenki/.test(s) || el.closest('svg, script, style, .langs [lang], .ribbon, .pills, [lang="ja"], textarea')) continue;
    const more = Math.ceil(s.length * 0.4);
    node.textContent = node.textContent.trimEnd() + (s.length < 14 ? 'n'.repeat(more) : ' ' + 'lang '.repeat(Math.ceil(more / 5)).trim());
  }
}
const fits = async (w, name) => { const bad = await w.js(`(${misfits})()`); ok(`${name}: everything fits`, !bad.length, bad.join('\n       ')); };

// Ten made-up days: rain soon, snow tomorrow, a storm later.
function week() {
  const start = new Date(); start.setUTCHours(0, 0, 0, 0);
  const now = new Date().getUTCHours(), hours = [], days = [], kinds = ['rain', 'snow', 'thunder', 'partly', 'clear', 'sleet', 'fog', 'drizzle', 'cloudy', 'clear'];
  for (let d = 0; d < 10; d++) {
    const date = new Date(+start + d * 864e5).toISOString().slice(0, 10), full = kinds[d], lit = (k, h) => (k === 'clear' || k === 'partly' ? `${k}-${h > 5 && h < 20 ? 'day' : 'night'}` : k);
    for (let h = 0; h < 24; h++) {
      const wet = d === 0 && h < now + 3 ? 0 : ['rain', 'snow', 'thunder', 'sleet', 'drizzle'].includes(full) ? 60 : 0;
      hours.push({ time: `${date}T${String(h).padStart(2, '0')}:00`, temp: -2 + 5 * Math.sin(((h - 9) / 24) * 2 * Math.PI), feels: -12, pop: wet, precip: wet ? 1.2 : 0, snow: full === 'snow' ? 1 : 0, kind: d === 0 && h < now + 3 ? lit('partly', h) : lit(full, h), isDay: h > 5 && h < 20, wind: d === 2 ? 62 : 14, gust: d === 2 ? 104 : 31, dir: 220, hum: 78, dew: -11, pres: 1013 + h, uv: 7, spread: 2.4, has: 255, wet: wet ? 7 : 0, dev: [0, 1, -1, 3.5, 0, 1, -4, 0, null, null], hasGust: true });
    }
    days.push({ date, lo: -13, hi: 3, pop: 60, precip: 12.4, rain: 12.4, snow: d === 1 ? 6.5 : 0, kind: lit(full, 12), uv: 9, sunrise: `${date}T06:00`, sunset: `${date}T19:47`, from: d * 24, to: d * 24 + 24 });
  }
  return { v: 3, fetchedAt: Date.now(), offset: 0, tz: 'UTC', hours, days };
}

// ---------- the app ----------
const app = async (folder, system) => {
  const port = await freePort();
  const w = await open(exe, [], { TENKI_TEST_INSTANCE: '1', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --lang=${system}`, WEBVIEW2_USER_DATA_FOLDER: path.join(work, folder) }, port, 'tauri.localhost');
  w.loaded = async (more = 'true') => { if (!(await until(() => w.js(`location.host === 'tauri.localhost' && document.readyState === 'complete' && !!document.querySelector('[data-act]') && ${more}`).catch(() => false), 60000))) throw new Error('the page did not load'); };
  w.load = async (fc, set) => {
    const put = { 'tenki.fc.1': fc, 'tenki.places': [{ id: '1', name: 'Akariville', region: 'Made up', lat: 1, lon: 1 }], 'tenki.active': '1', 'tenki.updates': [{ at: Date.now() - 9e5, ok: true, ms: 1240, route: 'native' }, { at: Date.now() - 6e6, ok: false, ms: 9000, route: 'web', kind: 'timeout' }, { at: Date.now() - 9e6, ok: false, ms: 300, route: 'web', kind: 'http', status: 503 }], 'tenki.settings': { theme: 'abyss', temp: 'c', wind: 'kmh', precip: 'mm', sky: 'still', ...set } };
    await w.js(`for (const [k, v] of Object.entries(${JSON.stringify(put)})) localStorage.setItem(k, JSON.stringify(v)); window.before = true; setTimeout(() => location.reload(), 50); 1`);
    await w.loaded("!window.before && !!document.getElementById('strip')"); await w.js('document.fonts.ready.then(() => 1)'); await wait(700);
  };
  w.click = async (sel) => { if (!(await until(() => w.js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.checkVisibility()); b?.click(); return !!b; })()`), 5000))) throw new Error(`nothing to click: ${sel}`); await wait(650); };
  await w.loaded();
  return w;
};
const said = (w) => w.js('document.documentElement.lang');

// A first start, in the language of the system.
if (part('start')) for (const [system, want] of [['de-AT', 'de'], ['ru', 'ru'], ['pt-BR', 'en']]) {
  const w = await app(`first ${system}`, system), is = await w.js('navigator.language');
  ok(`a first start with ${system} (the page is told ${is}) speaks ${want}`, (await said(w)) === want, await said(w));
  await w.js("localStorage.setItem('tenki.settings', JSON.stringify({ lang: 'xx', theme: 7 })); setTimeout(() => location.reload(), 50); 1"); await wait(600); await w.loaded();
  ok('a damaged setting means the same', (await said(w)) === want, await said(w));
  if (system === 'de-AT') {
    await w.load(week(), { lang: 'auto' }); await w.click('[data-act="settings"]');
    ok('and Settings shows it', await w.js(`document.querySelector('[data-key="lang"][data-val="auto"]').getAttribute('aria-pressed') === 'true'`));
    await w.click('[data-key="lang"][data-val="ko"]');
    ok('another one changes everything at once', (await said(w)) === 'ko' && (await w.js("document.querySelector('.sheet h2').textContent")) === '설정');
    await wait(500); await w.end();
    const again = await app(`first ${system}`, system);
    ok('and is still there after a new start', (await said(again)) === 'ko', await said(again));
    await again.load(week(), { lang: 'auto' }); ok('the first choice goes back to the system', (await said(again)) === 'de', await said(again));
    await again.end();
  } else await w.end();
}

if (part('pages') || part('long')) {
const w = await app(`all ${parts}`, 'en-US');
const english = {};
if (part('pages')) for (const [lang, tag] of Object.entries(LANGS)) {
  for (const [where, width, tall] of [['', 1100, 780], [' phone', 360, 740]]) {
    const pic = (page) => w.shot(`tenki ${lang} ${page}${where}`), name = `${lang}${where}`;
    await w.size(width, tall, !!where); await w.load(week(), { lang });
    if (!where) ok(`${lang} starts`, (await said(w)) === tag, await said(w));
    await wait(500); await fits(w, `${name} main`); await pic('main');
    await w.js("document.querySelector('#tiles, .tiles').scrollIntoView({ block: 'end' }); 1"); await wait(300); await pic('tiles');
    await w.js("document.querySelectorAll('.day')[1].click(); document.querySelector('.day-detail').scrollIntoView({ block: 'center' }); 1"); await wait(700); await fits(w, `${name} an open day`); await pic('day');
    await w.click('[data-act="places"]'); await fits(w, `${name} places`); await pic('places'); await w.click('.sheet [data-act="close"]');
    if (where) await w.size(width, 3000, true);
    else await w.size(width, 2300);
    await w.click('[data-act="settings"]'); await wait(300); await fits(w, `${name} settings`); await pic('settings');
    if (!where) {
      const words = await w.js("[...document.querySelectorAll('.sheet .label, .sheet .caption, .sheet button')].map((x) => x.innerText.trim()).filter((s) => /[a-z]{3}/i.test(s))");
      if (lang === 'en') Object.assign(english, Object.fromEntries(words.map((s) => [s, 1])));
      else { const left = words.filter((s) => english[s] && !/^(English|Deutsch|Español|Terminal|Outrun|Still$|Updates|Tenki|km\/h|mph|hPa|Wind)/.test(s)); ok(`${lang}: no English left in Settings`, !left.length, left.join(' | ')); }
    }
    await w.click('[data-act="problems"]'); await fits(w, `${name} problems`); await pic('problems'); await w.click('.sheet [data-act="close"]');
    await w.js(`document.querySelector('.sheet [data-act="close"]')?.click(); 1`); await wait(200);
    // Without a place, as at the very first start.
    await w.size(width, tall, !!where); await w.js("localStorage.removeItem('tenki.places'); localStorage.removeItem('tenki.active'); window.before = true; setTimeout(() => location.reload(), 50); 1");
    await w.loaded('!window.before'); await wait(1200); await fits(w, `${name} welcome`); await pic('welcome');
  }
}
// Made-up texts, 40 % longer than the English ones, and than the German ones on the PC.
if (part('long')) for (const [lang, where, width, tall] of [['en', '', 1100, 1500], ['en', ' phone', 360, 2600], ['de', '', 1100, 1500]]) {
  await w.size(width, tall, !!where); await w.load(week(), { lang });
  const long = async (page) => { await w.js(`(${lengthen})(); 1`); await wait(150); await w.shot(`tenki ${lang} long ${page}${where}`); await fits(w, `${lang} 40 % longer${where} ${page}`); };
  await long('main'); await w.load(week(), { lang }); await w.size(width, 3400, !!where);
  await w.click('[data-act="settings"]'); await long('settings');
  await w.click('[data-act="problems"]'); await long('problems');
  await w.js(`document.querySelector('.sheet [data-act="close"]')?.click(); 1`); await wait(300); await w.js(`document.querySelector('.sheet [data-act="close"]')?.click(); 1`); await wait(200);
  await w.click('[data-act="places"]'); await long('places');
}
// The four places with a typeface of their own.
await w.size(1100, 900);
if (part('long')) for (const theme of ['sumi', 'pixel', 'phosphor']) for (const lang of ['ru', 'zh', 'ko']) { await w.load(week(), { lang, theme }); await w.shot(`tenki ${lang} main ${theme}`); await fits(w, `${lang} in ${theme}`); }
ok('no errors in the app', !w.errors.length, w.errors.join('\n'));
await w.end();
}

// ---------- the setup's page, with a made-up other half ----------
if (part('setup')) {
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => {
  const f = path.join(setupPage, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(path.resolve(setupPage)) || !fs.existsSync(f)) return void r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const at = `http://127.0.0.1:${server.address().port}/`, port = await freePort();
const edge = ['ProgramFiles(x86)', 'ProgramFiles'].map((v) => path.join(process.env[v] ?? '', 'Microsoft/Edge/Application/msedge.exe')).find((f) => fs.existsSync(f));
const s = await open(edge, ['--headless=new', '--no-first-run', '--accept-lang=es-MX', `--user-data-dir=${path.join(work, 'edge')}`, `--remote-debugging-port=${port}`, at], {}, port, at);
await s.size(980, 640);
const go = async (query, lang) => {
  await s.send('Page.navigate', { url: at + query });
  if (!(await until(() => s.js(`location.search === ${JSON.stringify(query)} && document.querySelectorAll('.langs button').length === 7`).catch(() => false)))) throw new Error('the setup page did not load');
  if (lang) await s.js(`document.querySelector('.langs [data-val="${lang}"]').click(); 1`);
  await s.js('document.fonts.ready.then(() => 1)'); await wait(500);
};
await go(''); ok('the setup starts in the language of Windows', (await said(s)) === (await s.js('navigator.language.slice(0, 2)')) && (await said(s)) === 'es', `${await said(s)}, ${await s.js('navigator.language')}`);
const act = async (a) => { await s.js(`document.querySelector('#stage [data-act="${a}"]').click(); 1`); await wait(500); };
for (const [lang, tag] of Object.entries(LANGS)) {
  const look = async (page) => { await s.shot(`tenki ${lang} setup ${page}`); await fits(s, `${lang} setup ${page}`); };
  await go('', lang); ok(`${lang} setup`, (await said(s)) === tag); await look('start');
  await act('options'); await look('options');
  await act('install'); await wait(1200); await look('working');
  if (lang === 'de') { await until(() => s.js(`!!document.querySelector('[data-act="launch"]')`), 15000); await wait(400); await look('ready'); }
  await go('?mode=uninstall', lang); await look('uninstall');
  await go('?stop=1', lang); await act('install'); await look('stopped');
  await go('?failed=1', lang); await look('update stopped');
}
for (const [query, page, then] of [['', 'start'], ['?a', 'options', 'options'], ['?mode=uninstall', 'uninstall'], ['?stop=1', 'stopped', 'install']]) {
  await go(query, 'en'); if (then) await act(then);
  await s.js(`(${lengthen})(); 1`); await wait(150); await s.shot(`tenki en long setup ${page}`); await fits(s, `en 40 % longer setup ${page}`);
}
ok('no errors in the setup', !s.errors.length, s.errors.join('\n'));
await s.end(); server.close();
}
console.log(`${n - failed} of ${n} passed`);
process.exit(failed ? 1 : 0);
