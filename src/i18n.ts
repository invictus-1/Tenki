// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Every string in English, Japanese and Chinese. `t(key, vars)` fills {placeholders}.
export type Lang = 'en' | 'ja' | 'zh';
export const LANGS: { id: Lang; tag: string; label: string }[] = [
  { id: 'en', tag: 'en', label: 'English' },
  { id: 'ja', tag: 'ja', label: '日本語' },
  { id: 'zh', tag: 'zh-Hans', label: '中文' },
];

const S: Record<string, [string, string, string]> = {
  today: ['Today', '今日', '今天'],
  now: ['Now', '今', '现在'],
  updated: ['Updated {t}', '{t} 更新', '{t} 更新'],
  feels: ['Feels like {v}', '体感 {v}', '体感 {v}'],
  'k.clear': ['Clear', '晴れ', '晴'],
  'k.partly': ['Partly cloudy', '晴れ時々曇り', '多云'],
  'k.cloudy': ['Cloudy', '曇り', '阴'],
  'k.fog': ['Fog', '霧', '雾'],
  'k.drizzle': ['Drizzle', '霧雨', '毛毛雨'],
  'k.rain': ['Rain', '雨', '雨'],
  'k.sleet': ['Sleet', 'みぞれ', '雨夹雪'],
  'k.snow': ['Snow', '雪', '雪'],
  'k.thunder': ['Thunderstorm', '雷雨', '雷雨'],
  until: ['{c} until {t}', '{t}まで{c}', '{c}持续到 {t}'],
  from: ['{c} · {w} from {t}', '{c} · {t}から{w}', '{c} · {t} 起有{w}'],
  backNow: ['Back to now', '今に戻る', '回到现在'],
  minimize: ['Minimize', '最小化', '最小化'],
  maximize: ['Maximize', '最大化', '最大化'],
  pickTheme: ['Pick your view', '景色を選ぶ', '选择风景'],
  moon: ['Moon', '月', '月亮'],
  'moon.0': ['New moon', '新月', '新月'],
  'moon.1': ['Waxing crescent', '三日月', '蛾眉月'],
  'moon.2': ['First quarter', '上弦の月', '上弦月'],
  'moon.3': ['Waxing gibbous', '十三夜月', '盈凸月'],
  'moon.4': ['Full moon', '満月', '满月'],
  'moon.5': ['Waning gibbous', '寝待月', '亏凸月'],
  'moon.6': ['Last quarter', '下弦の月', '下弦月'],
  'moon.7': ['Waning crescent', '有明月', '残月'],
  hourly: ['Hourly', '1時間ごと', '逐小时'],
  feelsLabel: ['Feels like', '体感', '体感'],
  chance: ['{v}% chance', '降水確率 {v}%', '降水概率 {v}%'],
  daylight: ['Daylight', '日照', '白昼'],
  dur: ['{h} h {m} min', '{h}時間{m}分', '{h} 小时 {m} 分'],
  dayChart: ['Temperature and rain', '気温と雨', '气温与降水'],
  daily: ['{n} days', '{n}日間', '{n} 天'],
  agreement: ['Model agreement', 'モデル一致度', '模型一致度'],
  'lv.1': ['Very low', 'とても低い', '很低'],
  'lv.2': ['Low', '低い', '低'],
  'lv.3': ['Medium', '中', '中'],
  'lv.4': ['High', '高い', '高'],
  'lv.5': ['Very high', 'とても高い', '很高'],
  nOfM: ['{a} of {n} models', '{n}モデル中{a}', '{n} 个模型中 {a} 个'],
  tempWithin: ['Temperature within ±{v}°', '気温差 ±{v}° 以内', '温差 ±{v}° 以内'],
  rainIn: ['rain in {a} of {n} models', '{n}モデル中{a}が雨', '{n} 个模型中 {a} 个有雨'],
  wind: ['Wind', '風', '风'],
  gusts: ['gusts {v}', '最大瞬間 {v}', '阵风 {v}'],
  humidity: ['Humidity', '湿度', '湿度'],
  dew: ['Dew point {v}', '露点 {v}', '露点 {v}'],
  uv: ['UV index', 'UV指数', '紫外线指数'],
  'uv.0': ['Low', '弱い', '低'],
  'uv.1': ['Moderate', '中程度', '中等'],
  'uv.2': ['High', '強い', '高'],
  'uv.3': ['Very high', '非常に強い', '很高'],
  'uv.4': ['Extreme', '極端に強い', '极高'],
  peakToday: ['{l}, peak today {v}', '{l}・今日の最大 {v}', '{l}，今日最高 {v}'],
  pressure: ['Pressure', '気圧', '气压'],
  rising: ['Rising', '上昇中', '上升'],
  falling: ['Falling', '下降中', '下降'],
  steady: ['Steady', '安定', '平稳'],
  precip: ['Precipitation', '降水量', '降水量'],
  snowLabel: ['Snowfall', '降雪量', '降雪量'],
  plusRain: ['plus {r} of rain', '雨 {r} も', '另有雨 {r}'],
  dryToday: ['No rain or snow today', '今日は降水なし', '今日无降水'],
  places: ['Places', '場所', '地点'],
  search: ['Search a place', '場所を検索', '搜索地点'],
  noPlaces: ['No places found', '場所が見つかりません', '未找到地点'],
  useLocation: ['Use my location', '現在地を使う', '使用当前位置'],
  currentLocation: ['Current location', '現在地', '当前位置'],
  addPlace: ['Add place', '場所を追加', '添加地点'],
  remove: ['Remove {p}', '{p} を削除', '删除 {p}'],
  settings: ['Settings', '設定', '设置'],
  language: ['Language', '言語', '语言'],
  theme: ['Theme', 'テーマ', '主题'],
  units: ['Units', '単位', '单位'],
  close: ['Close', '閉じる', '关闭'],
  refresh: ['Refresh', '更新', '刷新'],
  retry: ['Try again', '再試行', '重试'],
  offline: ['Showing the forecast from {t}.', '{t} の予報を表示しています。', '显示 {t} 的预报。'],
  retrying: ['Trying again automatically.', '自動で再試行します。', '将自动重试。'],
  'why.network': ['No connection to Open-Meteo', 'Open-Meteo に接続できません', '无法连接 Open-Meteo'],
  'why.timeout': ['Open-Meteo did not answer in time', 'Open-Meteo の応答がありません', 'Open-Meteo 未及时响应'],
  'why.limit': ["Open-Meteo's free request limit was reached", 'Open-Meteo の無料リクエスト上限に達しました', '已达到 Open-Meteo 免费请求上限'],
  'why.http': ['Open-Meteo had a problem ({d})', 'Open-Meteo でエラーが発生しました ({d})', 'Open-Meteo 出现问题 ({d})'],
  'why.data': ['The forecast could not be read', '予報を読み取れませんでした', '无法读取预报'],
  log: ['Connection log', '接続ログ', '连接日志'],
  logEmpty: ['No updates yet.', 'まだ更新はありません。', '尚无更新。'],
  logOk: ['Updated in {s} s', '{s} 秒で更新', '{s} 秒内更新'],
  logNative: ['· via Windows', '· Windows 経由', '· 经由 Windows'],
  failed: ['Could not load the forecast.', '予報を読み込めませんでした。', '无法加载预报。'],
  failedTitle: ['No connection', '接続できません', '无法连接'],
  locDenied: ['Location is unavailable. Search for a place instead.', '現在地を取得できません。場所を検索してください。', '无法获取位置。请搜索地点。'],
  welcome: ['Add a place to see its forecast.', '場所を追加すると予報が表示されます。', '添加地点以查看预报。'],
  loading: ['Loading the forecast', '予報を読み込み中', '正在加载预报'],
  attribution: ['Weather data by Open-Meteo.com', '気象データ提供: Open-Meteo.com', '天气数据来自 Open-Meteo.com'],
  background: ['Background', '背景', '背景'],
  'sky.on': ['Animated', 'アニメーション', '动态'],
  'sky.still': ['Still', '静止', '静态'],
  'sky.off': ['Off', 'オフ', '关闭'],
  autostart: ['Start with Windows', 'Windows 起動時に開始', '开机启动'],
  on: ['On', 'オン', '开'],
  off: ['Off', 'オフ', '关'],
  trayNote: ['Tenki starts in the taskbar corner showing the temperature. Click it to open the app. Closing the window keeps it running there.', 'Tenki はタスクバーの隅で気温を表示して起動します。クリックするとアプリが開きます。ウィンドウを閉じても動き続けます。', 'Tenki 启动后在任务栏角落显示气温，点击即可打开应用。关闭窗口后仍在后台运行。'],
  trayOpen: ['Open Tenki', 'Tenki を開く', '打开 Tenki'],
  preview: ['Scene preview', 'シーンのプレビュー', '场景预览'],
  previewHour: ['Time of day', '時刻', '时间'],
  previewNote: ['See your view in any weather at any hour. The forecast itself does not change.', '好きな天気と時刻で景色を確認できます。予報そのものは変わりません。', '查看任意天气、任意时刻下的风景。预报本身不会改变。'],
  previewOn: ['Preview · back to live', 'プレビュー中 · 現在に戻る', '预览中 · 返回实时'],
  live: ['Back to live', '現在に戻る', '返回实时'],
  leaveAsk: ['Leave Tenki?', 'Tenki を終了しますか？', '要退出 Tenki 吗？'],
  stay: ['Stay', 'とどまる', '留下'],
  leave: ['Leave', '終了', '退出'],
  blendNote: ['Blended from up to {n} forecast models.', '最大{n}の予報モデルを統合。', '融合最多 {n} 个预报模型。'],
};

const DAYS: [string[], string[], string[]] = [
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ['日', '月', '火', '水', '木', '金', '土'],
  ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
];
const COMPASS: [string[], string[], string[]] = [
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  ['北', '北東', '東', '南東', '南', '南西', '西', '北西'],
  ['北', '东北', '东', '东南', '南', '西南', '西', '西北'],
];

let li = 0;
export function setLang(l: Lang): void { li = Math.max(0, LANGS.findIndex((x) => x.id === l)); }
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = S[key]?.[li] ?? key;
  if (vars) for (const k in vars) s = s.replace(`{${k}}`, () => String(vars[k]));
  return s;
}
/** "2026-11-10" -> "Tue" / "火" / "周二" */
export function weekday(date: string): string { return DAYS[li][new Date(`${date}T00:00:00Z`).getUTCDay()]; }
export function compass(deg: number): string { return COMPASS[li][Math.round(deg / 45) % 8]; }
export function systemLang(): Lang {
  const n = (navigator.language || 'en').toLowerCase();
  return n.startsWith('ja') ? 'ja' : n.startsWith('zh') ? 'zh' : 'en';
}
