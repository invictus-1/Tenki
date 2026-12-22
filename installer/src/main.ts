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
import '@fontsource/dotgothic16/latin-400.css';
import '@fontsource/shippori-mincho/latin-500.css';
import '../../src/ds/tokens.css';
import '../../src/ds/bundle.css';
import '../../src/view.css';
import './setup.css';
import themes from '../../src/ds/themes.json';
import { ambient } from '../../src/ambient';
import type { SceneState } from '../../src/scene';
import { LANDS } from '../../src/scenes';
import { createView, thumb } from '../../src/view';
import { version as VERSION } from '../../package.json';

type Lang = 'en' | 'ja' | 'zh';
type Screen = 'intro' | 'options' | 'working' | 'done' | 'error';
interface Info { mode: 'install' | 'uninstall'; version: string; theme: string; dir: string; existing_version: string | null; running: boolean; autostart: boolean; desktop: boolean; size_mb: number; has_data: boolean; failed: boolean; }
interface Step { pct: number; key: string; detail: string; }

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
  if (cmd === 'install' || cmd === 'uninstall') {
    const steps: [number, string, string][] = cmd === 'install'
      ? [[0.04, 'target', 'C:\\Users\\you\\AppData\\Local\\Tenki'], [0.15, 'unpacking', '3.4 MB'], [0.45, 'written', 'tenki.exe'], [0.55, 'written', 'uninstall.exe'], [0.65, 'startmenu', ''], [0.8, 'registered', ''], [0.9, 'autostart', ''], [1, 'done', '']]
      : [[0.3, 'removed', 'Tenki.lnk'], [0.5, 'unregistered', ''], [0.7, 'removed', 'C:\\Users\\you\\AppData\\Local\\Tenki'], [0.9, 'kept', ''], [1, 'done', '']];
    return new Promise<void>((done) => steps.forEach(([pct, key, detail], n) => setTimeout(() => { mockStep({ pct, key, detail }); if (pct === 1) done(); }, 150 * (n + 1))));
  }
  return undefined;
}

// ---------- words ----------
const S: Record<string, [string, string, string]> = {
  tagline: ['Every model, one forecast.', 'すべてのモデルを、ひとつの予報に。', '汇集所有模型，成就一个预报。'],
  version: ['Version {v} · {s} MB', 'バージョン {v} · {s} MB', '版本 {v} · {s} MB'],
  update: ['Updates {a} to {v}', '{a} から {v} に更新', '从 {a} 更新到 {v}'],
  install: ['Install', 'インストール', '安装'],
  updateBtn: ['Update', '更新', '更新'],
  reinstall: ['Reinstall', '再インストール', '重新安装'],
  options: ['Options', 'オプション', '选项'],
  back: ['Back', '戻る', '返回'],
  theme: ['Theme', 'テーマ', '主题'],
  folder: ['Install folder', 'インストール先', '安装位置'],
  browse: ['Browse', '参照', '浏览'],
  autostart: ['Start with Windows', 'Windows 起動時に開始', '开机启动'],
  autostartSub: ['Sits in the taskbar corner showing the temperature.', 'タスクバーの隅に気温を表示します。', '在任务栏角落显示气温。'],
  desktop: ['Desktop shortcut', 'デスクトップにショートカット', '桌面快捷方式'],
  installing: ['Installing', 'インストール中', '正在安装'],
  removing: ['Removing', '削除中', '正在移除'],
  ready: ['Tenki is ready.', 'Tenki の準備ができました。', 'Tenki 已就绪。'],
  readySub: ['Clear skies. Add a place and look outside.', '快晴です。場所を追加すると予報が表示されます。', '晴空万里。添加地点以查看预报。'],
  open: ['Open Tenki', 'Tenki を開く', '打开 Tenki'],
  close: ['Close', '閉じる', '关闭'],
  minimize: ['Minimize', '最小化', '最小化'],
  removeTitle: ['Remove Tenki?', 'Tenki を削除しますか？', '要移除 Tenki 吗？'],
  removeFrom: ['It will be removed from {d}.', '{d} から削除されます。', '将从 {d} 移除。'],
  removeData: ['Also delete settings and saved places', '設定と保存した場所も削除する', '同时删除设置和已保存的地点'],
  removeDataSub: ['Leave this off to keep them for a later install.', 'オフのままにすると、次回のインストール用に残ります。', '保持关闭可保留它们供以后安装使用。'],
  remove: ['Remove', '削除', '移除'],
  cancel: ['Cancel', 'キャンセル', '取消'],
  removed: ['Tenki has been removed.', 'Tenki を削除しました。', 'Tenki 已移除。'],
  removedSub: ['Thanks for trying it.', 'ご利用ありがとうございました。', '感谢使用。'],
  leftPlaces: ["Your settings and saved places are still there. Tenki's data folder was only a link, and the folder it leads to was left alone.", '設定と保存した場所はまだ残っています。Tenki のデータフォルダーは別のフォルダーへのリンクで、リンク先はそのままにしました。', '设置和已保存的地点仍然存在。Tenki 的数据文件夹只是一个链接，它指向的文件夹没有改动。'],
  leftProblems: ["Tenki's list of problems couldn't be deleted. It has no places in it.", 'Tenki の問題の記録を削除できませんでした。場所は含まれていません。', '无法删除 Tenki 的问题记录。其中不含任何地点。'],
  leftUninstaller: ['Only the uninstaller is left in the folder. You can delete that folder yourself.', 'フォルダーにはアンインストーラーだけが残っています。フォルダーはご自分で削除できます。', '文件夹中只剩下卸载程序，您可以自行删除该文件夹。'],
  updateFailed: ["The update didn't finish. You can try it again here.", 'アップデートを完了できませんでした。ここでもう一度お試しいただけます。', '更新未能完成。您可以在此重试。'],
  failed: ['Setup could not finish', 'セットアップを完了できませんでした', '安装未能完成'],
  failedSub: ['How far it got is in %TEMP%\\tenki-setup.log.', 'どこまで進んだかは %TEMP%\\tenki-setup.log にあります。', '进行到哪一步，见 %TEMP%\\tenki-setup.log。'],
  's.target': ['Installing to {d}', 'インストール先: {d}', '安装到 {d}'],
  's.closing': ['Closing the running Tenki', '実行中の Tenki を終了しています', '正在关闭运行中的 Tenki'],
  's.unpacking': ['Unpacking Tenki ({d})', 'Tenki を展開しています ({d})', '正在解压 Tenki ({d})'],
  's.written': ['{d} written', '{d} を書き込みました', '已写入 {d}'],
  's.startmenu': ['Start menu shortcut added', 'スタートメニューに追加しました', '已添加开始菜单快捷方式'],
  's.desktop': ['Desktop shortcut added', 'デスクトップに追加しました', '已添加桌面快捷方式'],
  's.registered': ['Registered with Windows', 'Windows に登録しました', '已在 Windows 中注册'],
  's.autostart': ['Set to start with Windows', 'Windows 起動時に開始するよう設定しました', '已设置开机启动'],
  's.removed': ['Removed {d}', '{d} を削除しました', '已移除 {d}'],
  's.unregistered': ['Removed from Windows apps and sign-in', 'Windows のアプリ一覧と起動項目から削除しました', '已从 Windows 应用列表和启动项中移除'],
  's.kept': ['Kept settings and saved places', '設定と保存した場所は残しました', '已保留设置和已保存的地点'],
  's.done': ['Done', '完了', '完成'],
};
const LANGS: { id: Lang; tag: string; label: string }[] = [{ id: 'en', tag: 'en', label: 'EN' }, { id: 'ja', tag: 'ja', label: '日本語' }, { id: 'zh', tag: 'zh-Hans', label: '中文' }];
let lang: Lang = ((): Lang => { const n = navigator.language.toLowerCase(); return n.startsWith('ja') ? 'ja' : n.startsWith('zh') ? 'zh' : 'en'; })();
function t(key: string, vars?: Record<string, string | number>): string {
  let s = S[key]?.[LANGS.findIndex((l) => l.id === lang)] ?? key;
  if (vars) for (const k in vars) s = s.replace(`{${k}}`, () => String(vars[k]));
  return s;
}
const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- state ----------
let info: Info = { mode: 'install', version: '', theme: 'abyss', dir: '', existing_version: null, running: false, autostart: true, desktop: false, size_mb: 0, has_data: false, failed: false };
let screen: Screen = 'intro';
let theme = 'torii', pickedTheme = false, pickedLang = false; // with settings from before, only what was clicked is passed on
const opts = { dir: '', autostart: true, desktop: false, removeData: false };
let target = 0, shown = 0, steps: Step[] = [], finished = false, error = '', left: string[] = [];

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
    <div class="langs" role="group" aria-label="Language">${LANGS.map((l) => `<button data-act="lang" data-val="${l.id}" lang="${l.tag}" aria-pressed="${l.id === lang}">${l.label}</button>`).join('')}</div>
    <button class="win-btn" data-act="minimize" aria-label="${t('minimize')}">${icon('<path d="M3 8h10"/>')}</button>
    <button class="win-btn" data-act="quit" aria-label="${t('close')}">${icon('<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>')}</button>`;
}

function renderFoot(): void {
  const show = info.mode === 'install' && (screen === 'intro' || screen === 'options'), at = THEMES.find((x) => x.id === theme)!;
  $('foot').hidden = !show;
  if (!show) return;
  if (!$('foot').childElementCount) $('foot').innerHTML = `<p id="picked"></p><div class="strip" role="group">${THEMES.map((x) => `<button class="sw" data-act="theme" data-val="${x.id}" aria-label="${x.name}" title="${x.name}">${thumb(x.id)}</button>`).join('')}</div>`;
  $('foot').lastElementChild!.setAttribute('aria-label', t('theme'));
  $('picked').innerHTML = `<b class="label">${at.name}</b> <span lang="ja">${LANDS[theme].kanji}</span>`;
  for (const b of document.querySelectorAll<HTMLElement>('.sw')) b.setAttribute('aria-pressed', String(b.dataset.val === theme && (!info.has_data || pickedTheme)));
}

const toggle = (key: 'autostart' | 'desktop' | 'removeData', title: string, sub = ''): string =>
  `<button class="opt" role="switch" data-act="toggle" data-val="${key}" aria-checked="${opts[key]}"><span><span class="label">${title}</span>${sub ? `<span class="caption tk-muted">${sub}</span>` : ''}</span><i class="knob"></i></button>`;

const installWord = (): string => (!info.existing_version ? 'install' : info.existing_version === info.version ? 'reinstall' : 'updateBtn');

function renderStage(): void {
  const st = $('stage'), uninstall = info.mode === 'uninstall';
  const hero = (title: string, sub: string, big = false): string => `<h1 class="name${big ? ' name--big' : ''}">${title}</h1><p class="tagline">${sub}</p>`;
  if (screen === 'intro' && !uninstall) {
    const line = info.existing_version && info.existing_version !== info.version ? t('update', { a: info.existing_version, v: info.version }) : t('version', { v: info.version, s: info.size_mb.toFixed(1) });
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
      <h1 id="pct" class="temp-hero pct" role="progressbar" aria-valuemin="0" aria-valuemax="100">0%</h1>
      <p class="heading">${t(uninstall ? 'removing' : 'installing')}</p>
      <div class="track"><i id="fill"></i></div>
      <p id="step" class="data-sm step"></p></section>`;
    paintProgress();
  } else if (screen === 'done') {
    st.innerHTML = `<section class="pane">${hero(t(uninstall ? 'removed' : 'ready'), left.length ? left.map((k) => t(k)).join(' ') : t(uninstall ? 'removedSub' : 'readySub'))}
      <div class="actions">${uninstall ? '' : `<button class="tk-btn big" data-act="launch">${t('open')}</button>`}<button class="tk-btn tk-btn--quiet big" data-act="quit">${t('close')}</button></div></section>`;
  } else {
    st.innerHTML = `<section class="pane"><div class="tk-alert" role="alert"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" d="M10 1.5 19 17.5H1zM9 7v5h2V7zm0 6.5v2h2v-2z"/></svg><div><p class="label">${t('failed')}</p><p class="body">${esc(error)}</p></div></div>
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
  const fill = document.getElementById('fill'), pct = $('pct');
  if (!fill) return;
  fill.style.transform = `scaleX(${shown.toFixed(4)})`;
  const whole = `${Math.round(shown * 100)}%`;
  if (pct.textContent !== whole) { pct.textContent = whole; pct.setAttribute('aria-valuenow', whole.slice(0, -1)); }
  // The real work takes well under a second, so the step shown follows the eased progress, not the latest event.
  const at = [...steps].reverse().find((s) => s.pct <= shown + 0.02) ?? steps[0];
  $('step').textContent = at ? t(`s.${at.key}`, { d: at.detail }) : '';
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
    const said = await api.invoke<string[] | null>(cmd, cmd === 'install' ? { opts: { dir: opts.dir, autostart: opts.autostart, desktop: opts.desktop, theme: !info.has_data || pickedTheme ? theme : '', lang: !info.has_data || pickedLang ? lang : '' } } : { removeData: opts.removeData });
    left = said ?? [];
    target = 1; finished = true;
  } catch (e) { error = String(e); go('error'); }
}

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const val = el.dataset.val ?? '';
  const dir = document.getElementById('dir') as HTMLInputElement | null;
  if (dir) opts.dir = dir.value;
  switch (el.dataset.act) {
    case 'lang': lang = val as Lang; pickedLang = true; document.documentElement.lang = LANGS.find((l) => l.id === lang)!.tag; render(); break;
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
  document.documentElement.lang = LANGS.find((l) => l.id === lang)!.tag;
  ambient.start(false);
  if (info.mode === 'uninstall') look(skyAt(0)); else cycle(true);
  render();
  requestAnimationFrame(() => void api.win('show'));
})();
