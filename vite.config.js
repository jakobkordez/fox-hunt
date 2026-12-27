import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

// The dev server hands out every module by itself, and boot.js only comes to the later ones once the
// earlier have run. Asked for up front, they are all there when their turn comes, as in the build.
const fetchAhead = {
  name: 'fetch-ahead', apply: 'serve',
  transformIndexHtml: () => readdirSync(new URL('./src', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js'))
    .map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', href: '/src/' + f.replaceAll('\\', '/') } })),
};

export default defineConfig({
  plugins: [fetchAhead],
  base: './',                    // relative paths, so the build runs from any folder of a static host
  server: { host: '127.0.0.1', port: 5173, strictPort: true,
    hmr: false },                // an edit does not reload the open page: a game in progress is not thrown away. Reload by hand to see a change
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1100,   // the game is one file on purpose, 961 kB now: warn only if it grows a lot
    rolldownOptions: { output: { codeSplitting: false } } },            // one file: boot.js imports the game in parts to run them one by one, not to fetch them so
});
