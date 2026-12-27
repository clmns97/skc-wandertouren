import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, because GitHub Pages serves the site from a subfolder
  base: './',
  // MapLibre starts its worker as an ES module
  worker: { format: 'es' },
  // MapLibre alone is about 1 MB and is needed on first paint
  build: { chunkSizeWarningLimit: 1500 },
});
