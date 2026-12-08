An animated drawing of one weather condition, built from theme colours so it belongs to every theme.

**You provide:** a kind (or a WMO code through `Tenki.kind(weather_code, is_day)`), a size, and a localized label when no condition name is printed beside it.

```js
hero.innerHTML = Tenki.scene(Tenki.kind(61, 1), { size: 96, label: 'Light rain' });
// or declaratively: <div data-tk-scene="rain" data-size="28" data-still></div>, then Tenki.mount(root)
```

| Kind | WMO codes |
|---|---|
| `clear-day` / `clear-night` | 0, 1 |
| `partly-day` / `partly-night` | 2 |
| `cloudy` | 3 |
| `fog` | 45, 48 |
| `drizzle` | 51, 53, 55 |
| `rain` | 61, 63, 65, 80, 81, 82 |
| `sleet` | 56, 57, 66, 67 |
| `snow` | 71, 73, 75, 77, 85, 86 |
| `thunder` | 95, 96, 99 |

- Use 76px in the hero and 28px in lists.
- Only the hero's scene loops. Pass `still` everywhere else: a strip of 24 looping icons is noise and costs battery.
- The loops move only `transform` and `opacity`, and stop under `prefers-reduced-motion`.
- Do not recolour the parts. They read `sun`, `cloud`, `rain`, `snow` and `storm` from the theme.
- Do not place a scene on `accent` or `alert` fills.
