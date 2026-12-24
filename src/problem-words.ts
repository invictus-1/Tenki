// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The problems of src-tauri/src/problem_list.rs in Japanese and Chinese, by number: where, what happened, what to try.
// The other languages are in src/lang; English comes from there. The report stays in English, so that whoever helps can read it.
import type { Lang, Words } from './i18n';
import { PROBLEMS as DE } from './lang/de.ts';
import { PROBLEMS as ES } from './lang/es.ts';
import { PROBLEMS as RU } from './lang/ru.ts';
import { PROBLEMS as KO } from './lang/ko.ts';

export const PROBLEMS: Record<number, { ja: Words; zh: Words }> = {
  1: {
    ja: ['Tenki の内部', '起こるはずのない問題が発生しました。', '何度も起こる場合は、下のレポートをコピーして、Tenki のことを相談している相手に送ってください。'],
    zh: ['Tenki 内部', '发生了不应出现的故障。', '如果反复出现，请复制下方的报告，发给帮你处理 Tenki 的人。'],
  },
  2: {
    ja: ['前回 Tenki を使ったとき', '正しく終了しませんでした。異常終了したか、タスクマネージャーなど外部から終了されました。', '何度も起こる場合は、同じころの他の記録を確認してください。'],
    zh: ['上次使用 Tenki 时', '没有正常关闭。可能是崩溃了，也可能是从外部被结束，例如在任务管理器中。', '如果反复出现，请查看同一时间前后的其他记录。'],
  },
  3: {
    ja: ['Tenki のウィンドウ', 'ウィンドウの一部が動かなくなりました。', 'Tenki を完全に終了し（Windows ではタスクバーの隅のアイコンから）、もう一度開いてください。'],
    zh: ['Tenki 的窗口', '窗口的一部分停止了工作。', '完全退出 Tenki（在 Windows 上从任务栏角落的图标退出），然后重新打开。'],
  },
  10: {
    ja: ['予報の取得', 'Open-Meteo に接続できませんでした。', 'インターネット接続を確認してください。Tenki は自動で再試行します。'],
    zh: ['获取预报', '无法连接 Open-Meteo。', '请检查网络连接。Tenki 会自动重试。'],
  },
  11: {
    ja: ['予報の取得', 'Open-Meteo が時間内に応答しませんでした。', '接続が遅いのかもしれません。Tenki は自動で再試行します。'],
    zh: ['获取预报', 'Open-Meteo 未及时响应。', '网络可能较慢。Tenki 会自动重试。'],
  },
  12: {
    ja: ['予報の取得', 'Open-Meteo の無料リクエスト上限に達しました。', '1時間ほど、または明日まで待ってください。'],
    zh: ['获取预报', '已达到 Open-Meteo 的免费请求上限。', '请等一小时，或等到明天。'],
  },
  13: {
    ja: ['予報の取得', 'Open-Meteo でエラーが発生しました。', 'たいていはすぐに直ります。Tenki は自動で再試行します。'],
    zh: ['获取预报', 'Open-Meteo 出现了问题。', '通常很快就会恢复。Tenki 会自动重试。'],
  },
  14: {
    ja: ['予報の取得', '受け取った内容を予報として読み取れませんでした。', '直らない場合は、新しい Tenki がないか確認してください。'],
    zh: ['获取预报', '收到的内容不是 Tenki 能读取的预报。', '如果一直如此，请查看是否有新版 Tenki。'],
  },
  15: {
    ja: ['予報の取得', 'Tenki のウィンドウが接続できなかったため、Windows 経由で予報を取得しました。', '何もする必要はありません。毎回起こる場合は、Tenki を終了して開き直してください。'],
    zh: ['获取预报', 'Tenki 的窗口没有连接，因此改为通过 Windows 获取了预报。', '无需处理。如果每次都这样，请退出 Tenki 后重新打开。'],
  },
  16: {
    ja: ['予報の取得', 'Open-Meteo で使えなくなった予報モデルがあります。Tenki はそれを除いて続けます。', '新しい Tenki がないか確認してください。'],
    zh: ['获取预报', 'Open-Meteo 不再提供其中一个预报模型。Tenki 会在没有它的情况下继续。', '请查看是否有新版 Tenki。'],
  },
  20: {
    ja: ['タスクバーの隅のアイコン', '更新できなかったため、古い気温が表示されているかもしれません。', 'Tenki を終了して、もう一度開いてください。'],
    zh: ['任务栏角落的图标', '无法更新，可能仍显示旧的气温。', '退出 Tenki 后重新打开。'],
  },
  21: {
    ja: ['Windows 起動時に開始', '設定を切り替えられませんでした。', 'Windows の設定の「スタートアップ」を確認してください。ウイルス対策ソフトが止めたのかもしれません。'],
    zh: ['开机启动', '无法更改此开关。', '请查看 Windows 设置中的“启动”。可能是杀毒软件阻止了它。'],
  },
  30: {
    ja: ['保存', '設定または予報を保存できませんでした。', 'ディスクの空き容量を確認してください。'],
    zh: ['保存', '无法保存设置或预报。', '请检查磁盘是否已满。'],
  },
  31: {
    ja: ['空の描画', 'グラフィックカードで描画できなかったため、背景は無地のままです。', 'グラフィックドライバーを更新するか、設定で背景をオフにしてください。'],
    zh: ['绘制天空', '显卡无法绘制，因此背景保持纯色。', '请更新显卡驱动，或在设置中关闭背景。'],
  },
  40: {
    ja: ['アップデートの確認', 'GitHub に接続できなかったか、その応答を読み取れませんでした。', 'インターネット接続を確認して、しばらくしてからもう一度お試しください。'],
    zh: ['检查更新', '无法连接 GitHub，或无法读取它的回应。', '请检查网络连接，稍后再试。'],
  },
  41: {
    ja: ['アップデートのダウンロード', 'ダウンロードが止まったか、保存できませんでした。', 'もう一度お試しください。何度も起こる場合は、リリースページから Tenki をダウンロードしてください。'],
    zh: ['下载更新', '下载中断，或无法保存。', '请再试一次。如果反复出现，请从发布页面下载 Tenki。'],
  },
  42: {
    ja: ['アップデートの検証', 'ダウンロードしたセットアップがチェックサムまたは生活 Suite の署名と一致しなかったため、実行しませんでした。', 'もう一度お試しください。何度も起こる場合は、Tenki のことを相談している相手に伝えてください。'],
    zh: ['核对更新', '下载的安装程序与校验值或生活 Suite 的签名不符，因此没有运行。', '请再试一次。如果反复出现，请告诉帮你处理 Tenki 的人。'],
  },
  43: {
    ja: ['アップデートの開始', 'ダウンロードしたセットアップを起動できませんでした。', 'ウイルス対策ソフトが止めたのかもしれません。代わりにリリースページから Tenki をダウンロードしてください。'],
    zh: ['开始更新', '无法启动下载的安装程序。', '可能是杀毒软件阻止了它。请改从发布页面下载 Tenki。'],
  },
};

const MORE = { de: DE, es: ES, ru: RU, ko: KO };
/** What a problem is called in the chosen language; nothing in English, or for a number this version doesn't know. */
export const problemWords = (l: Lang, code: number): Words | undefined =>
  (l === 'en' ? undefined : l === 'ja' || l === 'zh' ? PROBLEMS[code]?.[l] : MORE[l][code]);
