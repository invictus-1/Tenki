The language of the app: the system's, or English, Deutsch, Español, Русский, 中文, 日本語 and 한국어.

**You provide:** the current language and a handler that sets `lang` on the root element and swaps the strings.

- Each option is written in its own language and never translated: "日本語" stays "日本語" in the English UI.
- Give each button its own `lang` attribute so its glyphs render with the right regional shapes.
- The selected segment is `accent` with `on-accent` text; the others are `ink-muted`.
- Default to the system language on first run; fall back to English.
- Eight choices don't fit in a row, so `.tk-seg.langs` is three by three, also on a phone: the system's language takes the first two places. Its corners are `radius-lg` and `radius-md`, not round.
- The same `.tk-seg` pattern serves any two-to-four-way choice: °C / °F, km/h / m/s / mph.
