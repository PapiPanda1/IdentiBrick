import { defineConfig } from 'vite';

// base './' so the built app also works when loaded from file:// (Electron) or the Android WebView.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', chunkSizeWarningLimit: 2500 },
});
