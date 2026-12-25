import { defineConfig } from 'vite';

export default defineConfig({
  base: './',                    // relative paths, so the build runs from any folder of a static host
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },   // Three.js alone is about 500 kB
});
