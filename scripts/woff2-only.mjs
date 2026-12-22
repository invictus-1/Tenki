// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// The font packages bring every font as .woff2 and once more as .woff for old browsers. WebView2 and Android 7 take the first.
export const woff2Only = () => ({
  name: 'woff2-only', enforce: 'pre',
  transform: (code, id) => (/@fontsource.*\.css/.test(id) ? { code: code.replace(/,\s*url\([^)]*\.woff\)\s*format\((['"])woff\1\)/g, ''), map: null } : null),
});
