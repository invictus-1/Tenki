A three-way segmented switch between English, 日本語 and 中文.

**You provide:** the current language and a handler that sets `lang` on the root element and swaps the strings.

- Each option is written in its own language and never translated: "日本語" stays "日本語" in the English UI.
- Give each button its own `lang` attribute so its glyphs render with the right regional shapes.
- The selected segment is `accent` with `on-accent` text; the others are `ink-muted`.
- Default to the system language on first run; fall back to English.
- The same `.tk-seg` pattern serves any two-to-four-way choice: °C / °F, km/h / m/s / mph.
