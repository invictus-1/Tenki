Tenki (天気) is a weather app for Windows and Android that blends several forecast models from Open-Meteo into one answer and says how sure it is. It speaks English, German, Spanish, Russian, Chinese, Japanese and Korean. This is how to build its screens.

## Principles

- **The number first.** Open on the current temperature, the condition and the next few hours. Everything else is one scroll or one tap away.
- **Say how sure.** A blended forecast always shows its agreement. Never print a single model's value as if it were certain.
- **A place, not a backdrop.** The whole window is a landscape lit by the real sun and weather. Cards are glass in front of it.
- **Nothing that costs a frame.** No image files and no layout animation. Everything that moves on its own (the view, looping icon animations) shares one 30 fps clock; one-off transitions move with `transform` and `opacity`. Nothing draws while nobody is looking.
- **Themes change the mood, never the layout.** Every screen is built from the same tokens in all fourteen places.

## Voice and content

- Write plainly, like a good forecaster: "Rain eases by 16:00", not "Expect precipitation to diminish".
- Sentence case everywhere. No exclamation marks, no emoji; conditions are drawn by `ConditionScene`.
- Lead with the value, then the label: "64% humidity", "12 km/h NE".
- Never address the user as "you" in forecasts. Settings may ("Choose a theme").
- Every string exists in all seven languages (`src/i18n.ts`, `src/lang`). German and Russian are up to 40% longer: if English fits on one line, check that they do too.

| | English | 日本語 | 中文 |
|---|---|---|---|
| Condition | Light rain | 小雨 | 小雨 |
| Feels like | Feels like 16° | 体感 16° | 体感 16° |
| Agreement | High agreement | 一致度 高 | 一致度 高 |
| Updated | Updated 14:05 | 14:05 更新 | 14:05 更新 |
| Empty search | No places found | 場所が見つかりません | 未找到地点 |

### Numbers

- Temperatures: whole degrees with `°` and no unit letter ("18°"). The unit lives in settings.
- Chance of rain: round to the nearest 5%.
- Amounts: rain in mm (one decimal, whole numbers from 10: "2.4 mm", "14 mm") or inches (two decimals: "0.09 in"); snow in cm (same rule) or inches (one decimal). Inches are the default for anyone using °F, with an mm/in switch beside the other units. Show an amount only from 0.1 mm or 0.1 cm; a real amount too small for the unit reads "<0.01 in", never "0.00".
- Mark every amount with its kind: a drop in `rain` for rain, a flake in `snow` for snow. Set the number itself in `ink`, never in the mark colour. A day with both shows both.
- Today's total sits under the condition line in the hero ("5.7 mm today", or "No rain or snow today"), and each day row shows its amount under its chance of rain.
- Wind: whole numbers with a compass point ("12 km/h NE"; 北東 / 东北).
- Time: 24-hour in Japanese and Chinese; follow the system setting in English.
- Day names: "Tue", "火", "周二". Today is "Today", "今日", "今天".
- Show Open-Meteo attribution on the main screen in `caption` and `ink-muted`.

## Colour

A theme is a place. Fourteen of them share one set of token names. `torii` is what the setup shows first and `abyss` is the fallback.

| Theme | Place | Light or dark |
|---|---|---|
| `abyss` | Seaside 海辺, a lighthouse on a headland | dark |
| `torii` | Floating Gate 鳥居, with lanterns on the water at night | dark |
| `fuji` | Lake Fuji 富士, mirrored, with a boat | dark |
| `cyberpunk` | Neon City 電脳, nearly square corners | dark |
| `synthwave` | Outrun 疾走, a striped sun over a grid | dark |
| `aurora` | Northern Lights 極光 over a cabin | dark |
| `yukiguni` | Snow Country 雪国, thatched houses | dark |
| `ember` | Campfire 焚火 | dark |
| `pixel` | Pixel Valley 冒険, pixel lettering | dark |
| `phosphor` | Terminal 端末, all text in the mono face | dark |
| `daybreak` | Summer 夏空, white words on a blue sky | light, dark after sunset |
| `sakura` | Blossom 桜, serif numbers | light, dark after sunset |
| `momiji` | Autumn 紅葉, serif numbers | light, dark after sunset |
| `sumi` | Ink 墨 on paper, serif numbers | light |

The three `-night` entries in the tokens are the colours those light places take after sunset. They are not themes to choose.

- Cards are glass: `.tk-card` is `surface` at 70% with a blur and a 1px edge. Only the words in the hero and the bar stand straight on the view. They use `on` (from `view.css`), with a scrim and a soft halo behind them.
- Use `surface-raised` for menus and the current hour.
- Set text in `ink`; secondary text in `ink-muted`. Both read on `bg`, `surface` and `surface-raised` in every theme.
- Use `accent` for one thing per view: the primary button, the selected item, or the confidence meter. Text on it is `on-accent`, never white.
- `sun`, `cloud`, `rain`, `snow` and `storm` are mark colours for scenes, bars and chart lines. Never set body text in them; put the number beside the mark in `ink` or `ink-muted`.
- `cold` to `warm` is the only gradient: the temperature range bar. Always print both temperatures next to it.
- `alert` with `on-alert` is for official weather warnings and failed requests only.
- Mark controls with `line-strong`, never `line` alone.
- Focus ring: 2px solid `accent`, offset 2px, on every focusable element.

## Type

- **Saira** (`display`) for temperatures, place names and titles. **IBM Plex Sans** (`sans`) for text. **IBM Plex Mono** (`mono`) for aligned numbers and upper-case tags.
- **DotGothic16** and **Shippori Mincho** replace `display` in the pixel place and in the three paper ones. Ship only the Latin subsets. IBM Plex also ships its Cyrillic subset. Japanese, Chinese and Korean come from system fonts through `sans-ja`, `sans-zh` and `sans-ko`; set `lang="ja"`, `lang="zh-Hans"` or `lang="ko"` on the root and the stylesheet swaps the stack, so Han characters get the right regional shapes.
- `temp-hero` appears once per screen. Use `temp-lg` for tile values, `title` for the place name, `heading` for the condition line.
- Set anything that lines up in a column in `data`. `data-sm` is for upper-case Latin tags (model names, axis ticks); never set CJK in it.
- Nothing smaller than `caption` (12px) for Japanese or Chinese.

## Space, shape, depth

- Screen gutter `space-4` on phones, `space-6` on desktop. Cards are padded `space-4` and separated by `space-3` to `space-6`.
- Touch targets are at least `space-12` (48px) tall on Android, 40px with a pointer.
- Cards and sheets use `radius-lg`; buttons, inputs and banners `radius-md`; bars and chips `radius-sm`; switches `radius-full`.
- Cards never cast a shadow. Only sheets and menus take `sheet`.
- Apply `glow` to the hero temperature, primary buttons and the selected swatch. It is `none` in the plain themes, so apply it unconditionally.

## The view

- `scene.ts` paints sky and water, `scenes.ts` the place as one 1600 by 900 drawing, `fall.ts` what falls or drifts in front. `view.ts` lights them together.
- A drawing names its colours with a day, a dusk and a night tone. The sun's height mixes them, cloud dulls them, snow whitens the ground.
- The subject stands right of the middle and the words at the left. The horizon is at 47% of the window, 53% on a phone.
- The sun crosses the sky between today's sunrise and sunset. Changes ease, also while sliding along the hours.
- Anything that moves in a drawing goes into `live()`, on its own layer, so the still part is never painted again.
- "Still" holds one frame and "Off" removes the view. Settings can preview any weather at any hour.
- A new place needs: tokens that pass contrast, a kanji, its best sun height for the small picture (`show`), and a look by day, at dusk, at night, in rain, in snow and at phone size.

## Navigation

- Back closes the top layer: an open sheet first, then an open day. On Android, back on the main screen asks "Leave Tenki?" with Stay and Leave; a second back leaves.
- Pulling down at the top of the forecast refreshes it. A small glass disc follows the finger, turns `accent` when far enough, and spins while loading.

## Motion

- Animate only `transform` and `opacity`; a chart may also wipe in once with `clip-path`.
- Arrival is choreographed: when a place opens, blocks rise in one after another (560ms, 60 to 80ms apart), the hero scene pops, the temperature counts up, range bars and rain bars grow, the agreement meter lights segment by segment and charts wipe in. After a swipe the blocks slide in from that side instead.
- A few things stay alive: the hero scene floats, the wind vane sways harder in stronger wind, the sun on its path pulses, and the sky leans a little toward the pointer.
- Cards lift 3px and take an `accent`-tinted edge under the pointer. Never replay the arrival on a background refresh; only tick the temperature to its new value.
- Press: 80ms ease-out, scale to 0.97. State changes: 160ms ease-out. Sheets: 240ms ease-out, slide plus fade.
- One scene loops at a time: the hero's. Every other `ConditionScene` is `still`.
- Offer three background settings: animated, still, off.
- Budget: a web view otherwise draws at the display's rate (about 240 frames a second on a 160 Hz monitor), and every frame redraws the glass blur. So loops never run free: they are paused and stepped by the shared 30 fps clock. Canvases render below screen resolution (the sky at most about 400,000 pixels) and the browser scales them up.
- Rest: when the window is closed to the tray or minimised, the web view is told it is hidden and draws nothing; on Windows, after 20 seconds out of focus everything freezes on its current frame and resumes on the next mouse move, click or key. Keep glass blur at 16px for cards and 20px for sheets: larger radii cost more on every frame.
- Honour `prefers-reduced-motion`: the stylesheet stops every scene and the sky holds one still frame; keep fades, drop slides.
- The first frame is the cached forecast. Never show a spinner over data that exists; mark it "Updated 14:05" and refresh in place.

## Iconography

- Weather is drawn by `ConditionScene` (`Tenki.scene`), eleven kinds mapped from WMO codes by `Tenki.kind`. Do not use emoji or a second weather icon set.
- Interface icons (search, settings, location, warning) are simple 20px line icons, 2px round strokes, in `ink-muted`, or `on-alert` on a banner. No icon set ships with this system yet; Lucide matches the stroke and is the suggested source.
- The logo is the Blue umbrella: a blue umbrella with a gold handle. The app icon is `assets/Logos/tenki-icon.svg`, in fixed colours. Inside the app the umbrella is drawn inline in theme tokens (canopy `accent`, middle panel `on` at half strength, handle and tip `sun`) to the left of the name "Tenki" in `title`.

## Layout

- The bar is the title bar: logo, places, refresh, settings, window buttons. On a phone it is a menu, refresh and settings.
- First screen: the hero over the view, then the hour curve, then the days. Below: agreement and the tiles.
- Moving along the hour curve shows that hour in the hero, the tiles and the view. "Back to now" returns.
- From 720px the days stand side by side. Below that they are rows.
- Large windows scale the whole interface up: 1.15 times from 1900px wide, 1.35 from 2400px, 1.6 from 3000px.

