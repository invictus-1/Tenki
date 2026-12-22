import { defineConfig } from 'vite';
// @ts-expect-error plain JavaScript, shared with the setup's page
import { woff2Only } from './scripts/woff2-only.mjs';

// Tauri expects a fixed dev port. TAURI_DEV_HOST is set by `tauri android dev` so a phone can reach the dev server.
const host = process.env.TAURI_DEV_HOST;
export default defineConfig({
  plugins: [woff2Only()],
  clearScreen: false,
  server: {
    port: 1430, strictPort: true, host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1431 } : undefined,
    watch: { ignored: ['**/src-tauri/**', '**/design/**', '**/dist/**', '**/release/**'] },
  },
  build: { target: 'es2021', outDir: 'dist', emptyOutDir: true },
});
