// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

/// <reference types="vite/client" />
import type { Kind } from './blend';

declare global {
  interface Window {
    /** Assigned by src/ds/bundle.js (the design system's scene script). */
    Tenki: {
      scene(kind: Kind, props?: { size?: number; label?: string; still?: boolean }): string;
      setTheme(id: string): void;
    };
  }
}
export {};
