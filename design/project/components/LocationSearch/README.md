A search field with a result list for finding and saving places.

**You provide:** the query handler (Open-Meteo geocoding, with `language` set to the UI language) and the results: name, local-script name where it differs, and region or country.

- The field has a `line-strong` border on `surface`; focus adds the 2px `accent` ring.
- Results open on `surface-raised` with the `sheet` shadow. The highlighted row takes `surface`.
- Wait 250ms after the last keystroke before searching, and start at two characters (one for CJK input).
- Show the name in the UI language first, the local-script name second in `ink-muted`.
- Empty state is one line in `ink-muted`: "No places found".
- "Use my location" is a `Button` above the field, not a result row.
