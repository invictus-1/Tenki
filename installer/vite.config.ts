import { defineConfig } from 'vite';

// The installer's interface. It reuses the app's design system, scenes and animated sky from ../src.
export default defineConfig({
  clearScreen: false,
  server: { port: 1432, strictPort: true, fs: { allow: ['..'] } },
  build: { target: 'es2021', outDir: 'dist', emptyOutDir: true },
});
