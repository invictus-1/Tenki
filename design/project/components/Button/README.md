A primary action in `accent` or a quiet action with a `line-strong` outline.

**You provide:** a verb-first label in sentence case ("Add place", "場所を追加", "添加地点") and the handler.

- One primary `.tk-btn` per view; everything else is `.tk-btn--quiet`.
- Primary text is `on-accent`. Never white on `accent`: several themes have a light accent.
- 40px tall with a pointer; give it 48px of touch height on Android.
- Pressing scales to 0.97 over 80ms. No hover colour change is needed on touch.
- Labels are two or three words. If Japanese needs more room, let the button grow; do not shrink the type.
