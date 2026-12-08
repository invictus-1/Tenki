One measurement in a card: an upper-case label, a large value with its unit, and a short line of context.

**You provide:** the label, value, unit and one context line (direction, trend or a plain-word level).

- Use for wind, humidity, UV index, pressure, visibility, sunrise and sunset, air quality.
- The value is `temp-lg`; the label is `data-sm` in `ink-muted`; the context is `caption`.
- The context line says what the number means ("Moderate until 15:00"), never repeats it.
- Lay tiles out with `.tk-metrics`: two columns on phones, four on desktop.
- Do not colour the value by severity. If a value is dangerous it gets an `AlertBanner`.
