// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// Every string: English, Japanese and Chinese here, the other languages in src/lang. `t(key, vars)` fills {placeholders}.
// A key missing in one of them doesn't compile, and scripts/words.test.mjs compares the places and the forms.
import { WORDS as DE } from './lang/de.ts';
import { WORDS as ES } from './lang/es.ts';
import { WORDS as RU } from './lang/ru.ts';
import { WORDS as KO } from './lang/ko.ts';
import type { SetupKey } from './setup-words';

export type Lang = 'en' | 'de' | 'es' | 'ru' | 'zh' | 'ja' | 'ko';
/** As Settings and the setup list them, each by its own name. */
export const LANGS: { id: Lang; tag: string; label: string }[] = [
  { id: 'en', tag: 'en', label: 'English' },
  { id: 'de', tag: 'de', label: 'Deutsch' },
  { id: 'es', tag: 'es', label: 'Español' },
  { id: 'ru', tag: 'ru', label: 'Русский' },
  { id: 'zh', tag: 'zh-Hans', label: '中文' },
  { id: 'ja', tag: 'ja', label: '日本語' },
  { id: 'ko', tag: 'ko', label: '한국어' },
];
/** What a language setting can say: one of them, or the one of the system. */
export type Choice = Lang | 'auto';

/** A text. For something that is counted, one for each form of the language: the number is `{n}`. */
export type Text = string | readonly string[];
/** A problem's place, what happened and what to try. */
export type Words = readonly [place: string, what: string, fix: string];
export type { SetupKey };

const S = {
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
  chance: ['{v} chance', '降水確率 {v}', '降水概率 {v}'],
  daylight: ['Daylight', '昼の長さ', '白昼'],
  dur: ['{h} h {m} min', '{h}時間{m}分', '{h} 小时 {m} 分'],
  dayChart: ['Temperature and rain', '気温と雨', '气温与降水'],
  daily: [['{n} day', '{n} days'], '{n}日間', '{n} 天'],
  agreement: ['Model agreement', 'モデルの一致度', '模型一致度'],
  'lv.1': ['Very low', 'とても低い', '很低'],
  'lv.2': ['Low', '低い', '低'],
  'lv.3': ['Medium', '中程度', '中等'],
  'lv.4': ['High', '高い', '高'],
  'lv.5': ['Very high', 'とても高い', '很高'],
  nOfM: [['{a} of {n} model', '{a} of {n} models'], '{n}モデル中{a}', '{n} 个模型中 {a} 个'],
  tempWithin: ['Temperature within ±{v}°', '気温差 ±{v}° 以内', '温差 ±{v}° 以内'],
  rainIn: [['rain or snow in {a} of {n} model', 'rain or snow in {a} of {n} models'], '{n}モデル中{a}が雨か雪', '{n} 个模型中 {a} 个有雨或雪'],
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
  steady: ['Steady', '横ばい', '平稳'],
  precip: ['Precipitation', '降水量', '降水量'],
  snowLabel: ['Snowfall', '降雪量', '降雪量'],
  plusRain: ['plus {r} of rain', 'ほかに雨 {r}', '另有雨 {r}'],
  wetToday: ['{v} today', '今日 {v}', '今天 {v}'],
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
  langAuto: ['Same as Windows', 'Windows の設定に合わせる', '与 Windows 相同'],
  langAutoPhone: ['Same as the phone', '本体の設定に合わせる', '与手机相同'],
  theme: ['Theme', 'テーマ', '主题'],
  units: ['Units', '単位', '单位'],
  'u.kmh': ['km/h', 'km/h', 'km/h'],
  'u.ms': ['m/s', 'm/s', 'm/s'],
  'u.mph': ['mph', 'mph', 'mph'],
  'u.mm': ['mm', 'mm', 'mm'],
  'u.cm': ['cm', 'cm', 'cm'],
  'u.in': ['in', 'in', 'in'],
  'u.hpa': ['hPa', 'hPa', 'hPa'],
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
  problems: ['Problems', '問題の記録', '问题记录'],
  problemsOpen: ['Show the list', '一覧を表示', '显示列表'],
  problemsNote: ['What went wrong, in which part of Tenki and when, with something to try.', 'いつ、Tenki のどの部分で、何がうまくいかなかったか、そして試せること。', '出了什么问题、发生在 Tenki 的哪个部分、何时发生，以及可以尝试的办法。'],
  problemsIntro: ["When something goes wrong, Tenki writes down what it was, in which part of Tenki, and when, so it's easier to fix. It never writes down your places or anything you typed. The list stays on this device, and entries older than 30 days are removed.", '問題が起きると、直しやすいように、何が、Tenki のどの部分で、いつ起きたかを記録します。場所や入力した内容は決して記録しません。一覧はこの端末だけに保存され、30日を過ぎた記録は削除されます。', '出现问题时，Tenki 会记下出了什么问题、发生在 Tenki 的哪个部分以及时间，方便修复。它绝不会记录你的地点或你输入的任何内容。列表只保存在此设备上，超过 30 天的记录会被删除。'],
  problemsNone: ['The list is empty.', '記録はありません。', '列表为空。'],
  problemsOff: ['Recording is off.', '記録はオフです。', '记录已关闭。'],
  problemsAdmin: ['Tenki runs as administrator now, so it keeps no list. Quit it and open it the normal way.', 'Tenki が管理者として実行されているため、記録していません。終了してから通常どおり開いてください。', 'Tenki 正以管理员身份运行，因此不保留列表。请退出后以普通方式打开。'],
  problemsStuck: ["That didn't work, so nothing has changed. Another program may be using the file with the list. Wait a moment and try again.", 'うまくいかなかったため、何も変わっていません。別のプログラムが一覧のファイルを使用している可能性があります。少し待ってからもう一度お試しください。', '操作未成功，因此没有任何更改。可能有其他程序正在使用列表文件。请稍候再试。'],
  times: [['{n} time', '{n} times'], '{n}回', '{n} 次'],
  report: ['Report', 'レポート', '报告'],
  reportNote: ['This is all that gets copied. Tenki never sends it: paste it wherever you ask for help.', 'コピーされるのはこれだけです。Tenki が送信することはありません。相談するときに貼り付けてください。', '复制的内容仅此而已。Tenki 绝不会发送它：请在寻求帮助时自行粘贴。'],
  copyReport: ['Copy report', 'レポートをコピー', '复制报告'],
  copied: ['Copied.', 'コピーしました。', '已复制。'],
  copyFailed: ["Couldn't copy it. Select the text above instead.", 'コピーできませんでした。上の文字を選択してコピーしてください。', '无法复制。请改为选择上方的文字。'],
  deleteAll: ['Delete all', 'すべて削除', '全部删除'],
  keepList: ['Keep a list of problems', '問題を記録する', '记录出现的问题'],
  keepListNote: ['Turning it off also deletes the list.', 'オフにすると一覧も削除されます。', '关闭后也会删除列表。'],
  endedBadly: ["Tenki didn't close properly last time.", '前回、Tenki は正しく終了しませんでした。', '上次 Tenki 没有正常关闭。'],
  showMe: ['Show me', '見る', '查看'],
  failed: ['Could not load the forecast.', '予報を読み込めませんでした。', '无法加载预报。'],
  locDenied: ['Location is unavailable. Search for a place instead.', '現在地を取得できません。場所を検索してください。', '无法获取位置。请搜索地点。'],
  welcome: ['Add a place to see its forecast.', '場所を追加すると予報が表示されます。', '添加地点以查看预报。'],
  loading: ['Loading the forecast', '予報を読み込み中', '正在加载预报'],
  attribution: ['Weather data by Open-Meteo.com', '気象データ提供: Open-Meteo.com', '天气数据来自 Open-Meteo.com'],
  background: ['Background', '背景', '背景'],
  'sky.on': ['Animated', 'アニメーション', '动态'],
  'sky.still': ['Still', '静止', '静态'],
  'sky.off': ['Off', 'オフ', '关闭'],
  autostart: ['Start with Windows', 'Windows 起動時に開始', '开机启动'],
  updates: ['Updates', 'アップデート', '更新'],
  updCheck: ['Check for updates', 'アップデートを確認', '检查更新'],
  updChecking: ['Checking…', '確認しています…', '正在检查…'],
  updNewest: ['Tenki {v} is the newest version.', 'Tenki {v} は最新版です。', 'Tenki {v} 已是最新版本。'],
  updOut: ['Tenki {v} is out. This is {c}.', 'Tenki {v} が公開されています。この Tenki は {c} です。', 'Tenki {v} 已发布。当前为 {c}。'],
  updNow: ['Update now', '今すぐアップデート', '立即更新'],
  updWhatsNew: ["What's new", '新機能', '新内容'],
  updGetting: ['Downloading… {p}', 'ダウンロードしています… {p}', '正在下载… {p}'],
  updStarting: ['Tenki closes, updates and opens again. Your places and settings stay.', 'Tenki は一度閉じて、アップデート後にまた開きます。場所と設定はそのままです。', 'Tenki 将关闭、更新并重新打开。地点和设置会保留。'],
  updPhone: ['Android asks before it installs. Your places and settings stay.', 'インストールの前に Android が確認します。場所と設定はそのままです。', '安装前 Android 会先询问。地点和设置会保留。'],
  updNote: ['Only when you press it: Tenki asks GitHub for its newest version, and checks the download against the 生活 Suite signature before running it.', '押したときだけ、Tenki は GitHub に最新版を問い合わせます。ダウンロードしたものは、実行する前に生活 Suite の署名で確認します。', '只有在你点击时，Tenki 才会向 GitHub 查询最新版本，并在运行前用生活 Suite 的签名核对下载内容。'],
  updNotePhone: ['Only when you press it: Tenki asks GitHub for its newest version, and checks that the download is Tenki, signed with its own key, before Android installs it.', '押したときだけ、Tenki は GitHub に最新版を問い合わせます。Android がインストールする前に、ダウンロードしたものが Tenki 自身の鍵で署名された Tenki であることを確認します。', '只有在你点击时，Tenki 才会向 GitHub 查询最新版本，并在 Android 安装前核对下载内容是用 Tenki 自己的密钥签名的 Tenki。'],
  'upd.offline': ["Couldn't reach GitHub. Check the internet connection and try again.", 'GitHub に接続できませんでした。インターネット接続を確認して、もう一度お試しください。', '无法连接 GitHub。请检查网络连接后重试。'],
  'upd.working': ['An update is already under way.', 'すでにアップデート中です。', '更新已在进行中。'],
  'upd.busy': ['GitHub is busy right now. Try again in a few minutes.', 'GitHub が混み合っています。数分後にもう一度お試しください。', 'GitHub 暂时繁忙。请几分钟后再试。'],
  'upd.github': ["GitHub's answer couldn't be read. Try again later.", 'GitHub の応答を読み取れませんでした。しばらくしてからもう一度お試しください。', '无法读取 GitHub 的回应。请稍后再试。'],
  'upd.none': ['No setup has been published for this version yet. Try again later.', 'このバージョンのセットアップはまだ公開されていません。しばらくしてからもう一度お試しください。', '此版本的安装程序尚未发布。请稍后再试。'],
  'upd.newest': ['Tenki is already up to date.', 'Tenki はすでに最新です。', 'Tenki 已是最新。'],
  'upd.damaged': ['The download was damaged, so it wasn\'t run. Try again.', 'ダウンロードが壊れていたため、実行しませんでした。もう一度お試しください。', '下载内容已损坏，因此没有运行。请再试一次。'],
  'upd.unsigned': ["The update couldn't be checked against the 生活 Suite signature, so it wasn't run.", '生活 Suite の署名で確認できなかったため、アップデートは実行しませんでした。', '无法用生活 Suite 的签名核对此更新，因此没有运行。'],
  'upd.save': ["The update couldn't be saved. Check that the disk isn't full.", 'アップデートを保存できませんでした。ディスクの空き容量を確認してください。', '无法保存更新。请检查磁盘是否已满。'],
  'upd.key': ["The download isn't Tenki signed with its own key, so it wasn't installed.", 'ダウンロードしたものは Tenki 自身の鍵で署名された Tenki ではないため、インストールしませんでした。', '下载内容不是用 Tenki 自己的密钥签名的 Tenki，因此没有安装。'],
  'upd.install': ["Android couldn't install the update. Try again, or download it from the release page.", 'Android がアップデートをインストールできませんでした。もう一度お試しいただくか、リリースページからダウンロードしてください。', 'Android 无法安装此更新。请再试一次，或从发布页面下载。'],
  'upd.cancelled': ['The update was cancelled. Nothing changed.', 'アップデートは取り消されました。何も変わっていません。', '更新已取消。没有任何更改。'],
  'upd.start': ["The setup couldn't be started. An antivirus may have stopped it.", 'セットアップを起動できませんでした。ウイルス対策ソフトが止めたのかもしれません。', '无法启动安装程序。可能是杀毒软件阻止了它。'],
  'updPhone.none': ['No phone file has been published for this version yet. Try again later.', 'このバージョンのスマートフォン用ファイルはまだ公開されていません。しばらくしてからもう一度お試しください。', '此版本的手机安装包尚未发布。请稍后再试。'],
  'updPhone.unsigned': ["The update has no checksum to check it with, so it wasn't installed.", '確認用のチェックサムがないため、アップデートはインストールしませんでした。', '此更新没有可供核对的校验值，因此没有安装。'],
  'updPhone.damaged': ["The download was damaged, so it wasn't installed. Try again.", 'ダウンロードが壊れていたため、インストールしませんでした。もう一度お試しください。', '下载内容已损坏，因此没有安装。请再试一次。'],
  'updPhone.save': ["The update couldn't be saved. Check that the phone isn't full.", 'アップデートを保存できませんでした。スマートフォンの空き容量を確認してください。', '无法保存更新。请检查手机存储空间是否已满。'],
  'updPhone.start': ["Android didn't install the update. Try again, or download it from the release page.", 'Android がアップデートをインストールしませんでした。もう一度お試しいただくか、リリースページからダウンロードしてください。', 'Android 没有安装此更新。请重试，或从发布页面下载。'],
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
  stay: ['Stay', 'キャンセル', '取消'],
  leave: ['Leave', '終了', '退出'],
  blendNote: [['Blended from up to {n} forecast model.', 'Blended from up to {n} forecast models.'], '最大{n}の予報モデルを統合。', '融合最多 {n} 个预报模型。'],
} satisfies Record<string, [en: Text, ja: Text, zh: Text]>;
export type Key = keyof typeof S;

const DAYS: Record<Lang, string[]> = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  es: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  zh: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],
  ja: ['日', '月', '火', '水', '木', '金', '土'],
  ko: ['일', '월', '화', '수', '목', '금', '토'],
};
const COMPASS: Record<Lang, string[]> = {
  en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  de: ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'],
  es: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
  ru: ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'],
  zh: ['北', '东北', '东', '东南', '南', '西南', '西', '西北'],
  ja: ['北', '北東', '東', '南東', '南', '南西', '西', '北西'],
  ko: ['북', '북동', '동', '남동', '남', '남서', '서', '북서'],
};

const pick = (n: 0 | 1 | 2): Record<string, Text> => Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[n]]));
export const TABLES: Record<Lang, Record<string, Text>> = /* @__PURE__ */ (() => ({ en: pick(0), ja: pick(1), zh: pick(2), de: DE, es: ES, ru: RU, ko: KO }))(); // pure: the setup leaves it out

/** How many forms a counted thing has. */
export const forms = (l: Lang): number => (l === 'ru' ? 3 : l === 'zh' || l === 'ja' || l === 'ko' ? 1 : 2);
/** Which of them belongs to `n`: Russian says 1 день, 2 дня, 5 дней, 11 дней, 21 день. */
export function form(l: Lang, n: number): number {
  if (l === 'ru') return n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 1 : 2;
  return forms(l) === 1 || n === 1 ? 0 : 1;
}
/** Puts `vars` where {name} stands, in the form for `vars.n`. */
export function fill(l: Lang, text: Text, vars: Record<string, string | number> = {}): string {
  const s = typeof text === 'string' ? text : text[Math.min(form(l, Number(vars.n)), text.length - 1)];
  return s.replace(/\{(\w+)\}/g, (all, k: string) => (vars[k] === undefined ? all : String(vars[k])));
}

/** `de-AT` is German, `zh-TW` the Chinese there is, `pt-BR` English. */
export function langOf(tag: string): Lang {
  const first = tag.toLowerCase().split(/[-_]/)[0];
  return LANGS.find((l) => l.id === first)?.id ?? 'en';
}
export const systemLang = (): Lang => langOf(navigator.language || 'en');

let now: Lang = 'en';
export const lang = (): Lang => now;
/** Anything it doesn't know means the language of the system. */
export function setLang(choice: string): void { now = LANGS.find((x) => x.id === choice)?.id ?? systemLang(); }
export const tag = (): string => LANGS.find((l) => l.id === now)!.tag;
export function t(key: string, vars?: Record<string, string | number>): string {
  const text = TABLES[now][key];
  return text === undefined ? key : fill(now, text, vars);
}

/** "2026-11-10" -> "Tue" / "Di" / "周二" */
export function weekday(date: string): string { return DAYS[now][new Date(`${date}T00:00:00Z`).getUTCDay()]; }
export function compass(deg: number): string { return COMPASS[now][Math.round(deg / 45) % 8]; }

// ---------- numbers and dates, the way each language writes them ----------
const COMMA = new Set<Lang>(['de', 'es', 'ru']);
/** With a fixed number of decimals: "2.5" or "2,5". */
export const num = (n: number, decimals: number): string => { const s = n.toFixed(decimals); return COMMA.has(now) ? s.replace('.', ',') : s; };
/** "60%" or "60 %", which never breaks in two. */
export const pct = (n: number): string => (COMMA.has(now) ? `${n}\u00a0%` : `${n}%`);
/** 24 December: "12/24", "24.12.", "24/12". `pad` for lists that stand below each other. */
export function dayMonth(month: number, day: number, pad = false): string {
  const two = (n: number): string => String(n).padStart(2, '0'), m = pad ? two(month) : month, d = pad ? two(day) : day;
  switch (now) {
    case 'de': return `${d}.${m}.`;
    case 'es': return `${d}/${m}`;
    case 'ru': return `${d}.${two(month)}`; // 5.1 would be a number
    case 'ko': return `${m}.${d}.`;
    default: return `${m}/${d}`;
  }
}
