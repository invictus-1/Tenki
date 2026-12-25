<div align="center">

<img src="docs/social.jpg" width="100%" alt="Tenki 天気: the weather, as a window to somewhere beautiful">

### [⬇ Download for Windows](https://github.com/invictus-1/Tenki/releases/latest)

Free · No account · No ads

**Want the whole suite?** [Get Seikatsu](https://github.com/invictus-1/Seikatsu/releases/latest): one installer for every app, and it keeps them up to date.

</div>

Tenki shows your weather as a place. When it rains where you live, it rains on the torii gate. When your sun goes down, the lanterns come on. [Install](#install) · [Build](#build)

<img src="docs/tenki.webp" width="100%" alt="Sliding along the hours while the sun sets and rises over the gate, then changing places">

- 🌅 **A view that follows your sky.** Sunrise, dusk, moon, cloud, rain, snow, fog and lightning, all from your real forecast.
- ⏳ **Slide along the hours.** Move over the temperature curve and the whole scene travels there with you. Click or tap to hold that date and time until the hour passes. Tap again or press Escape to let go.
- 🎯 **Ten forecasts in one.** Tenki blends up to ten weather models and tells you how closely they agree.
- 💨 **Windy days at a glance.** A wind graph runs under the hours, with the speeds at its side, and windy days carry a mark. A dash means there’s no usable gust reading. A measured calm can show 0. Older forecasts may show a dash for zero until they refresh.
- 🌡️ **The temperature in your taskbar.** Close the window and it stays in the corner.
- 🌏 **English, Deutsch, Español, Русский, 中文, 日本語 and 한국어.**
- ⚡ **Light.** A 6 MB download, and it rests when you aren't looking.

## Fourteen places

Each has its own scenery, colours and small moving things: a lighthouse beam, a windmill, falling petals, fireflies. The picture can also stand still, or be switched off.

<img src="docs/themes.webp" width="100%" alt="Floating Gate, Lake Fuji, Seaside, Outrun, Neon City, Northern Lights, Snow Country, Campfire, Pixel Valley, Summer, Blossom by day and by night, Autumn, Ink and Terminal">

| Everything about today | The same view on a phone |
|:---:|:---:|
| <img src="docs/screenshots/details.webp" alt="Days, model agreement, wind, humidity, UV, pressure, rain, moon and daylight"> | <img src="docs/screenshots/phone.webp" alt="Tenki on a phone: rain on blossom, a campfire at night and a summer day"> |

*The weather in these pictures is made up.*

## Install

<img src="docs/screenshots/setup.webp" width="430" align="right" alt="Tenki's setup: the storm clears while it installs">

Run the setup. It installs for your account only, with no administrator. It isn't signed with a paid certificate, so Windows may warn the first time: choose **More info**, then **Run anyway**.

Windows 10 or 11, 64-bit. **On an Android phone** (Android 8 or newer), download `Tenki-<version>.apk` from the same page and open it. Android asks once whether to allow installing apps from your browser.

<br clear="right">

## Good to know

- **Where the weather comes from:** [Open-Meteo](https://open-meteo.com/), free for non-commercial use. Tenki sends it the coordinates of the places you add, and what you type when you search for one. It talks to nobody else, except GitHub when you press **Check for updates** in Settings.
- **How sure is it?** The agreement bar is full when the models say the same. Models that are far off are named.
- **Closing the window** keeps Tenki in the taskbar corner. Right-click it there to quit.
- **Updates.** In Settings, **Check for updates** looks for a newer release. **Update now** downloads and verifies it. Windows checks the suite signature and the signed Tenki filename. Android checks Tenki’s signing certificate and version and asks before installing. Seikatsu can update Tenki on Windows too.
- **On Android**, Tenki excludes its WebView profile from system backup and device transfer. That includes saved places, cached forecasts and preferences stored with them.
- **On Windows**, your places and settings stay on your PC. Removing Tenki keeps them, unless you tick the box.
- **If something goes wrong:** Settings, **Problems** lists what it was and what you can try. It never holds your places or anything you typed, it never leaves your device, and you can empty it or turn it off.

| | |
| --- | --- |
| Look at another hour | move over the curve, or use the arrow keys on it |
| See more hours | drag the curve |
| A day in detail | click the day |
| Preview any weather at any hour | Settings |

## Part of the 生活 Suite

<a href="https://github.com/invictus-1/Seikatsu/releases/latest"><img src="https://raw.githubusercontent.com/invictus-1/Seikatsu/main/docs/banner.svg" width="100%" alt="Seikatsu: one home for the whole suite"></a>

Tenki is one of the apps in the 生活 Suite. [**Seikatsu**](https://github.com/invictus-1/Seikatsu/releases/latest) is the hub: pick the apps you want, install them together, and update them all from one window. [See the whole suite](https://github.com/invictus-1/Seikatsu).

## How the forecast is made

One request per place returns every model's hourly values. `src/blend.ts` combines them:

- **Temperature, wind, humidity, pressure:** the median, so one model that is off can't pull the number.
- **Chance of rain:** the average of the models' own probabilities and the share of models that have rain that hour.
- **Rain amount:** the mean.
- **Condition:** the most common one, checked against the chance of rain.
- **Agreement, 1 to 5:** from how far apart the temperatures are and how evenly the models split on rain.

The models are ECMWF IFS, GFS, ICON, JMA, GEM, ARPEGE, UKMO, CMA, KMA and ACCESS. One without data for a place or hour is left out.

## Build

Needs Rust (stable, MSVC) and Node.

```bash
npm install
npm run tauri dev    # with hot reload
npm test             # the tests
npm run setup        # release/Tenki-Setup-<version>.exe
npm run android      # a debug APK for arm64 phones; "-- install" puts it on a connected phone
npm run android -- release   # the signed release APK in release/ (the key: scripts/make-android-key.ps1, once)
```

- `src/scenes.ts` draws the fourteen places, `scene.ts` the sky and water, `fall.ts` rain, snow and petals, and `view.ts` lights it all for one sun and one weather
- `src/blend.ts` is the forecast, `api.ts` talks to Open-Meteo, `main.ts` is the window, in plain TypeScript
- `src-tauri/src/problem_list.rs` is everything the list of problems can say; `problems.rs` keeps it, `trouble.rs` is its place in Tenki
- `src-tauri/` is the Rust side (Tauri 2), `installer/` the setup, `design/` the design system

`tenki.exe --settings` opens Settings and `--quit` closes a running Tenki. The setup works without a window with `--silent`.

## Licence

Tenki is free software under the [GPLv3](LICENSE) with [additional terms](ADDITIONAL-TERMS.md). Use it, change it and share it. If you share it, include the source code, keep the credits, and don't pass it off as your own. The fonts are under the [SIL Open Font License](OFL.txt). Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).

**Tenki is free, and this page is its only home.** If you paid someone for it, the money didn't go to the people who made it.
