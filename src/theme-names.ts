// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// What the places to look out at are called. English is in the design system (themes.json). Japanese needs none: there
// the name drawn on every card (`kanji` in scenes.ts) is the name.
import type { Lang } from './i18n';

export const THEME_NAMES: Record<string, Record<Exclude<Lang, 'en' | 'ja'>, string>> = {
  abyss: { de: 'Meeresküste', es: 'Orilla del mar', ru: 'Берег моря', zh: '海边', ko: '바닷가' },
  torii: { de: 'Schwebendes Tor', es: 'Puerta flotante', ru: 'Ворота на воде', zh: '水上鸟居', ko: '물 위의 문' },
  fuji: { de: 'Fuji-See', es: 'Lago Fuji', ru: 'Озеро Фудзи', zh: '富士湖', ko: '후지 호수' },
  cyberpunk: { de: 'Neonstadt', es: 'Ciudad de neón', ru: 'Неоновый город', zh: '霓虹都市', ko: '네온 도시' },
  synthwave: { de: 'Outrun', es: 'Outrun', ru: 'Outrun', zh: '疾驰', ko: '질주' },
  aurora: { de: 'Nordlichter', es: 'Aurora boreal', ru: 'Северное сияние', zh: '极光', ko: '북극광' },
  yukiguni: { de: 'Schneeland', es: 'País de nieve', ru: 'Снежная страна', zh: '雪国', ko: '설국' },
  ember: { de: 'Lagerfeuer', es: 'Fogata', ru: 'Костёр', zh: '篝火', ko: '모닥불' },
  pixel: { de: 'Pixeltal', es: 'Valle de píxeles', ru: 'Пиксели', zh: '像素谷', ko: '픽셀 계곡' },
  phosphor: { de: 'Terminal', es: 'Terminal', ru: 'Терминал', zh: '终端', ko: '터미널' },
  daybreak: { de: 'Sommer', es: 'Verano', ru: 'Лето', zh: '夏日', ko: '여름' },
  sakura: { de: 'Kirschblüte', es: 'Cerezos', ru: 'Сакура', zh: '樱花', ko: '벚꽃' },
  momiji: { de: 'Herbst', es: 'Otoño', ru: 'Осень', zh: '红叶', ko: '가을' },
  sumi: { de: 'Tusche', es: 'Tinta', ru: 'Тушь', zh: '水墨', ko: '먹' },
};
/** A place's name, and the drawn one to stand beside it where that says something else. */
export function themeName(id: string, english: string, kanji: string, l: Lang): [name: string, beside: string] {
  if (l === 'ja') return [kanji, ''];
  return [l === 'en' ? english : THEME_NAMES[id]?.[l] ?? english, kanji];
}
