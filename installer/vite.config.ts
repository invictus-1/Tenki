import { defineConfig } from 'vite';
// @ts-expect-error plain JavaScript, shared with the setup's page
import { woff2Only } from '../scripts/woff2-only.mjs';

// The installer's interface. It reuses the app's design system, scenes and animated sky from ../src.
export default defineConfig({
  plugins: [woff2Only()],
  clearScreen: false,
  server: { port: 1432, strictPort: true, fs: { allow: ['..'] } },
  build: { target: 'es2021', outDir: 'dist', emptyOutDir: true },
});
