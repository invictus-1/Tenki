// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Tenki Setup: the installer and uninstaller interface, in front of the app's own view. While it installs, a stormy
// night clears and the sun comes up. While it uninstalls, the day ends.
import '@fontsource/saira/latin-300.css';
import '@fontsource/saira/latin-500.css';
import '@fontsource/saira/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-sans/cyrillic-400.css';
import '@fontsource/ibm-plex-sans/cyrillic-500.css';
import '@fontsource/ibm-plex-sans/cyrillic-600.css';
import '@fontsource/ibm-plex-mono/cyrillic-500.css';
import '@fontsource/dotgothic16/latin-400.css';
import '@fontsource/shippori-mincho/latin-500.css';
import '../../src/ds/tokens.css';
import '../../src/ds/bundle.css';
import '../../src/view.css';
import './setup.css';
import themes from '../../src/ds/themes.json';
import { ambient } from '../../src/ambient';
import { fill, LANGS, num, pct, setLang, systemLang, tag, type Lang } from '../../src/i18n';
import { SETUP as DE } from '../../src/lang/de';
import { SETUP as ES } from '../../src/lang/es';
import { SETUP as KO } from '../../src/lang/ko';
import { SETUP as RU } from '../../src/lang/ru';
import type { SceneState } from '../../src/scene';
import { LANDS } from '../../src/scenes';
import { SETUP } from '../../src/setup-words';
import { themeName } from '../../src/theme-names';
import { createView, thumb } from '../../src/view';
import { version as VERSION } from '../../package.json';

type Screen = 'intro' | 'options' | 'working' | 'done' | 'error';
interface Info { mode: 'install' | 'uninstall'; version: string; theme: string; dir: string; existing_version: string | null; running: boolean; autostart: boolean; desktop: boolean; size_mb: number; has_data: boolean; failed: boolean; }
interface Step { pct: number; key: string; detail: string; }
/** Why it stopped: sentences the page has words for, with a folder or a file in them, and what Windows says about it. */
interface Trouble { said: { key: string; detail: string; example: string }[]; why: string; }

// ---------- the native side (or a stand-in when the page is opened in a browser for design work) ----------
const NATIVE = '__TAURI_INTERNALS__' in window;
const api = {
  async invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
    if (NATIVE) return (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);
    return mock(cmd) as T;
  },
  async onStep(fn: (s: Step) => void): Promise<void> {
    if (NATIVE) await (await import('@tauri-apps/api/event')).listen<Step>('setup-step', (e) => fn(e.payload));
    else mockStep = fn;
  },
  async win(action: 'show' | 'minimize' | 'close'): Promise<void> {
    if (NATIVE) await (await import('@tauri-apps/api/window')).getCurrentWindow()[action]();
  },
  async pickFolder(start: string): Promise<string | null> {
    if (!NATIVE) return null;
    const picked = await (await import('@tauri-apps/plugin-dialog')).open({ directory: true, defaultPath: start });
    return typeof picked === 'string' ? picked : null;
  },
};
let mockStep: (s: Step) => void = () => {};
function mock(cmd: string): unknown {
  const q = new URLSearchParams(location.search);
  if (cmd === 'info') return { mode: q.get('mode') === 'uninstall' ? 'uninstall' : 'install', version: VERSION, theme: q.get('theme') ?? 'torii', dir: 'C:\\Users\\you\\AppData\\Local\\Tenki', existing_version: null, running: false, autostart: true, desktop: false, size_mb: 4, has_data: false, failed: q.has('failed') };
  if (q.has('stop') && cmd !== 'info') return Promise.reject({ said: [{ key: 'replace', detail: 'C:\\Users\\you\\AppData\\Local\\Tenki\\tenki.exe', example: '' }], why: 'Access is denied. (os error 5)' });
  if (cmd === 'install' || cmd === 'uninstall') {
    const steps: [number, string, string][] = cmd === 'install'
      ? [[0.04, 'target', 'C:\\Users\\you\\AppData\\Local\\Tenki'], [0.15, 'unpacking', '3.4'], [0.45, 'written', 'tenki.exe'], [0.55, 'written', 'uninstall.exe'], [0.65, 'startmenu', ''], [0.8, 'registered', ''], [0.9, 'autostart', ''], [1, 'done', '']]
      : [[0.3, 'removed', 'Tenki.lnk'], [0.5, 'unregistered', ''], [0.7, 'removed', 'C:\\Users\\you\\AppData\\Local\\Tenki'], [0.9, 'kept', ''], [1, 'done', '']];
    return new Promise<void>((done) => steps.forEach(([pct, key, detail], n) => setTimeout(() => { mockStep({ pct, key, detail }); if (pct === 1) done(); }, 150 * (n + 1))));
  }
  return undefined;
}

// ---------- words ----------
const WORDS: Record<Lang, Record<string, string>> = { ...SETUP, de: DE, es: ES, ru: RU, ko: KO };
let lang: Lang = systemLang();
setLang(lang);
const t = (key: string, vars?: Record<string, string | number>): string => fill(lang, WORDS[lang][key] ?? key, vars);
const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- state ----------
let info: Info = { mode: 'install', version: '', theme: 'abyss', dir: '', existing_version: null, running: false, autostart: true, desktop: false, size_mb: 0, has_data: false, failed: false };
let screen: Screen = 'intro';
let theme = 'torii', pickedTheme = false, pickedLang = false; // with settings from before, only what was clicked is passed on; a language never clicked stays the one of Windows
const opts = { dir: '', autostart: true, desktop: false, removeData: false };
let target = 0, shown = 0, steps: Step[] = [], finished = false, trouble: Trouble = { said: [], why: '' }, left: string[] = [];

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const THEMES = (themes as { id: string; name: string; night?: string }[]).filter((x) => !x.night);
const NIGHTS = new Set((themes as { night?: string }[]).map((x) => x.night));
const view = createView($('view'));

// ---------- the view ----------
const CALM: SceneState = { sun: 0.4, across: 0.66, cover: 0.2, rain: 0, snow: 0, fog: 0, storm: 0 };
function look(state: Partial<SceneState>, speed = 1): void {
  const s = { ...CALM, ...state };
  document.documentElement.dataset.theme = s.sun < -0.03 && NIGHTS.has(theme) ? `${theme}-night` : theme;
  view.theme(theme);
  view.set(s, true, speed);
}

// The first page shows off: each place at its best hour, then in other weather and light.
const SHOW: Partial<SceneState>[] = [{}, { cover: 0.95, rain: 0.85, storm: 0.4, fog: 0.15 }, { sun: -0.5 }, { cover: 0.85, snow: 1, fog: 0.15 }, { sun: 0.6, cover: 0.45 }];
let showAt = 0, showTimer = 0;
const showNow = (): void => look({ sun: LANDS[theme].show, ...SHOW[showAt % SHOW.length] });
function cycle(on: boolean): void {
  clearInterval(showTimer);
  if (!on) return;
  showAt = 0; showNow();
  showTimer = window.setInterval(() => { showAt++; showNow(); }, 6500);
}
/** The sky at a point of the install: the storm, its end, sunrise, a clear day. */
function skyAt(p: number): Partial<SceneState> {
  const ease = (a: number, b: number): number => { const f = Math.min(1, Math.max(0, (p - a) / (b - a))); return f * f * (3 - 2 * f); };
  if (info.mode === 'uninstall') return { sun: 0.6 - 1.2 * p, across: 0.6 + 0.16 * p, cover: 0.2 + 0.25 * ease(0.2, 0.6) };
  const wet = 1 - ease(0.2, 0.62);
  return { sun: -0.34 + 1.04 * ease(0.1, 1), across: 0.74 - 0.12 * p, cover: 0.22 + 0.76 * wet, rain: wet, storm: 1 - ease(0.1, 0.5), fog: 0.2 * wet };
}

// ---------- render ----------
const icon = (d: string): string => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
function renderTop(): void {
  $('top').innerHTML = `<span class="brand label" data-tauri-drag-region><svg class="logo" width="22" height="22" viewBox="2 5 60 54" aria-hidden="true"><path class="logo-canopy" d="M4 37C8 7 55 7 60 37Q50 30 41 37Q32 30 23 37Q14 30 4 37"/><path class="logo-panel" d="M22 37Q23 18 32 14Q41 18 42 37Q32 30 22 37"/><path class="logo-handle" d="M32 13V48C32 57 20 57 20 49"/><circle class="logo-knob" cx="32" cy="11" r="3"/></svg>Tenki Setup</span>
    <div class="langs" role="group" aria-label="${t('language')}">${LANGS.map((l) => `<button data-act="lang" data-val="${l.id}" lang="${l.tag}" aria-pressed="${l.id === lang}">${l.label}</button>`).join('')}</div>
    <button class="win-btn" data-act="minimize" aria-label="${t('minimize')}">${icon('<path d="M3 8h10"/>')}</button>
    <button class="win-btn" data-act="quit" aria-label="${t('close')}">${icon('<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>')}</button>`;
}

function renderFoot(): void {
  const show = info.mode === 'install' && (screen === 'intro' || screen === 'options'), at = THEMES.find((x) => x.id === theme)!;
  $('foot').hidden = !show;
  if (!show) return;
  if (!$('foot').childElementCount) $('foot').innerHTML = `<p id="picked"></p><div class="strip" role="group">${THEMES.map((x) => `<button class="sw" data-act="theme" data-val="${x.id}" >${thumb(x.id)}</button>`).join('')}</div>`;
  $('foot').lastElementChild!.setAttribute('aria-label', t('theme'));
  const named = (x: { id: string; name: string }): [string, string] => themeName(x.id, x.name, LANDS[x.id].kanji, lang), [name, beside] = named(at);
  $('picked').innerHTML = `<b class="label">${name}</b>${beside ? ` <span lang="ja">${beside}</span>` : ''}`;
  document.querySelectorAll<HTMLElement>('.sw').forEach((b, n) => { b.title = named(THEMES[n])[0]; b.setAttribute('aria-label', b.title); });
  for (const b of document.querySelectorAll<HTMLElement>('.sw')) b.setAttribute('aria-pressed', String(b.dataset.val === theme && (!info.has_data || pickedTheme)));
}

const toggle = (key: 'autostart' | 'desktop' | 'removeData', title: string, sub = ''): string =>
  `<button class="opt" role="switch" data-act="toggle" data-val="${key}" aria-checked="${opts[key]}"><span><span class="label">${title}</span>${sub ? `<span class="caption tk-muted">${sub}</span>` : ''}</span><i class="knob"></i></button>`;

/** What went wrong, a sentence each. */
const troubleText = (): string => [...(trouble.said.length ? trouble.said : [{ key: 'other', detail: '', example: '' }]).map((s) => t(`e.${s.key}`, { d: s.detail, x: s.example })), trouble.why].filter(Boolean).map((s) => `<span>${esc(s)}</span>`).join('<br>');

const installWord = (): string => (!info.existing_version ? 'install' : info.existing_version === info.version ? 'reinstall' : 'updateBtn');

function renderStage(): void {
  const st = $('stage'), uninstall = info.mode === 'uninstall';
  const hero = (title: string, sub: string, big = false): string => `<h1 class="name${big ? ' name--big' : ''}">${title}</h1><p class="tagline">${sub}</p>`;
  if (screen === 'intro' && !uninstall) {
    const line = info.existing_version && info.existing_version !== info.version ? t('update', { a: info.existing_version, v: info.version }) : t('version', { v: info.version, s: num(info.size_mb, 1) });
    st.innerHTML = `<section class="pane">${hero('Tenki <span lang="ja">天気</span>', t('tagline'), true)}
      <div class="actions"><button class="tk-btn big" data-act="install">${t(installWord())}</button><button class="tk-btn tk-btn--quiet big" data-act="options">${t('options')}</button></div>
      <p class="data-sm line"${info.failed ? ' role="alert"' : ''}>${esc(info.failed ? t('updateFailed') : line)}</p></section>`;
  } else if (screen === 'intro') {
    st.innerHTML = `<section class="pane">${hero(t('removeTitle'), esc(t('removeFrom', { d: info.dir })))}
      <div class="tk-card opts">${toggle('removeData', t('removeData'), t('removeDataSub'))}</div>
      <div class="actions"><button class="tk-btn big" data-act="uninstall">${t('remove')}</button><button class="tk-btn tk-btn--quiet big" data-act="quit">${t('cancel')}</button></div></section>`;
  } else if (screen === 'options') {
    st.innerHTML = `<section class="pane"><h1 class="title">${t('options')}</h1>
      <div class="tk-card opts">
        <label class="field"><span class="label tk-muted">${t('folder')}</span><span class="row"><span class="tk-input"><input id="dir" value="${esc(opts.dir)}" spellcheck="false" autocomplete="off"></span><button class="tk-btn tk-btn--quiet" data-act="browse">${t('browse')}</button></span></label>
        ${toggle('autostart', t('autostart'), t('autostartSub'))}
        ${toggle('desktop', t('desktop'))}
      </div>
      <div class="actions"><button class="tk-btn tk-btn--quiet big" data-act="back">${t('back')}</button><button class="tk-btn big" data-act="install">${t(installWord())}</button></div></section>`;
  } else if (screen === 'working') {
    st.innerHTML = `<section class="pane">
      <h1 id="pct" class="temp-hero pct" role="progressbar" aria-valuemin="0" aria-valuemax="100">${pct(0)}</h1>
      <p class="heading">${t(uninstall ? 'removing' : 'installing')}</p>
      <div class="track"><i id="fill"></i></div>
      <p id="step" class="data-sm step"></p></section>`;
    paintProgress();
  } else if (screen === 'done') {
    st.innerHTML = `<section class="pane">${hero(t(uninstall ? 'removed' : 'ready'), left.length ? left.map((k) => t(k)).join(' ') : t(uninstall ? 'removedSub' : 'readySub'))}
      <div class="actions">${uninstall ? '' : `<button class="tk-btn big" data-act="launch">${t('open')}</button>`}<button class="tk-btn tk-btn--quiet big" data-act="quit">${t('close')}</button></div></section>`;
  } else {
    st.innerHTML = `<section class="pane"><div class="tk-alert" role="alert"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" d="M10 1.5 19 17.5H1zM9 7v5h2V7zm0 6.5v2h2v-2z"/></svg><div><p class="label">${t('failed')}</p><p class="body">${troubleText()}</p></div></div>
      <p class="caption line">${esc(t('failedSub'))}</p><div class="actions"><button class="tk-btn tk-btn--quiet big" data-act="quit">${t('close')}</button></div></section>`;
  }
}
function render(): void { renderTop(); renderFoot(); renderStage(); }

function go(next: Screen): void {
  screen = next;
  cycle(next === 'intro' && info.mode === 'install');
  if (next === 'done') look(skyAt(1));
  if (next === 'error') look({ sun: 0.1, cover: 0.9, fog: 0.8 });
  renderFoot(); renderStage();
}

// ---------- progress: eased so the sky has time to clear, never faster than full in 6 s ----------
function paintProgress(): void {
  const bar = document.getElementById('fill'), big = $('pct');
  if (!bar) return;
  bar.style.transform = `scaleX(${shown.toFixed(4)})`;
  const done = Math.round(shown * 100), whole = pct(done);
  if (big.textContent !== whole) { big.textContent = whole; big.setAttribute('aria-valuenow', String(done)); }
  // The real work takes well under a second, so the step shown follows the eased progress, not the latest event.
  const at = [...steps].reverse().find((s) => s.pct <= shown + 0.02) ?? steps[0];
  $('step').textContent = at ? t(`s.${at.key}`, { d: at.key === 'unpacking' ? `${num(+at.detail, 1)} ${lang === 'ru' ? 'МБ' : 'MB'}` : at.detail }) : '';
  look(skyAt(shown), 2);
}
let prev = 0;
function tickProgress(now: number): void {
  if (screen !== 'working') return;
  shown = Math.min(target, shown + (now - prev) / 6000); prev = now;
  paintProgress();
  if (shown >= 1 && finished) { window.setTimeout(() => go('done'), 500); return; }
  requestAnimationFrame(tickProgress);
}
async function run(cmd: 'install' | 'uninstall'): Promise<void> {
  target = 0; shown = 0; finished = false; steps = [];
  go('working');
  prev = performance.now(); requestAnimationFrame(tickProgress);
  try {
    const said = await api.invoke<string[] | null>(cmd, cmd === 'install' ? { opts: { dir: opts.dir, autostart: opts.autostart, desktop: opts.desktop, theme: !info.has_data || pickedTheme ? theme : '', lang: pickedLang ? lang : '' } } : { removeData: opts.removeData });
    left = said ?? [];
    target = 1; finished = true;
  } catch (e) { trouble = e && typeof e === 'object' && 'said' in e ? (e as Trouble) : { said: [], why: String(e) }; go('error'); }
}

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const val = el.dataset.val ?? '';
  const dir = document.getElementById('dir') as HTMLInputElement | null;
  if (dir) opts.dir = dir.value;
  switch (el.dataset.act) {
    case 'lang': lang = val as Lang; pickedLang = true; setLang(lang); document.documentElement.lang = tag(); render(); break;
    case 'theme': theme = val; pickedTheme = true; renderFoot(); cycle(screen === 'intro'); if (screen === 'options') look({ sun: LANDS[theme].show }); break;
    case 'toggle': { const k = val as 'autostart' | 'desktop' | 'removeData'; opts[k] = !opts[k]; el.setAttribute('aria-checked', String(opts[k])); break; }
    case 'options': go('options'); break;
    case 'back': go('intro'); break;
    case 'browse': void api.pickFolder(opts.dir).then((p) => { if (p) { opts.dir = /[\\/]tenki$/i.test(p) ? p : `${p.replace(/[\\/]+$/, '')}\\Tenki`; if (dir) dir.value = opts.dir; } }); break;
    case 'install': void run('install'); break;
    case 'uninstall': void run('uninstall'); break;
    case 'launch': void api.invoke('launch_app', { dir: opts.dir }); break;
    case 'minimize': void api.win('minimize'); break;
    case 'quit': if (screen !== 'working') void api.invoke('quit'); break;
  }
});

// ---------- start ----------
void (async () => {
  await api.onStep((s) => { target = Math.max(target, Math.min(s.pct, 0.999)); steps.push(s); });
  info = await api.invoke<Info>('info');
  theme = info.theme; opts.dir = info.dir; opts.autostart = info.autostart; opts.desktop = info.desktop;
  document.documentElement.lang = tag();
  ambient.start(false);
  if (info.mode === 'uninstall') look(skyAt(0)); else cycle(true);
  render();
  requestAnimationFrame(() => void api.win('show'));
})();
