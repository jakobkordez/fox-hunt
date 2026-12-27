import { existsSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

// The dev server hands out every module by itself, and boot.js only comes to the later ones once the
// earlier have run. Asked for up front, they are all there when their turn comes, as in the build.
const fetchAhead = {
  name: 'fetch-ahead', apply: 'serve',
  transformIndexHtml: () => readdirSync(new URL('./src', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js'))
    .map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', href: '/src/' + f.replaceAll('\\', '/') } })),
};

// The words that show while the game's file is still on its way, in every language, into the script in the head of index.html:
// what has data-t="early" there, and what is asked for with early('…').
const earlyWords = {
  name: 'early-words',
  transformIndexHtml: { order: 'pre', async handler(html) {
    const early = [...html.matchAll(/ data-t="early"[^>]*>([^<]*)</g), ...html.matchAll(/\bearly\('([^']*)'\)/g)].map(m => m[1]), words = {};
    for (const file of readdirSync(new URL('./src/lang', import.meta.url))) {
      const { default: language } = await import(new URL(`./src/lang/${file}`, import.meta.url).href);
      words[file.replace('.js', '')] = Object.fromEntries(early.map(text => [text, language.words[text]]));
    }
    return html.replace('{/* early words */}', () => JSON.stringify(words).replaceAll('<', '\\u003c'));
  } },
};

// The dev server answers a folder with the game's page. A folder of public/ that has a page of its own (ardf/, sl/ardf/) gets
// that page, as on the site: or the start screen's link "What is ARDF?" only loads the game again.
const publicPages = {
  name: 'public-pages', apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const [path, search = ''] = req.url.split('?');
      if (path !== '/' && path.endsWith('/') && !path.includes('..') && existsSync(new URL(`./public${path}index.html`, import.meta.url)))
        req.url = `${path}index.html${search && '?' + search}`;
      next();
    });
  },
};

export default defineConfig({
  plugins: [fetchAhead, earlyWords, publicPages],
  base: './',                    // relative paths, so the build runs from any folder of a static host
  server: { host: '127.0.0.1', port: 5173, strictPort: true,
    hmr: false },                // an edit does not reload the open page: a game in progress is not thrown away. Reload by hand to see a change
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1100,   // the game is one file on purpose, some 1050 kB now: warn only if it grows a lot
    rolldownOptions: { output: { codeSplitting: false } } },            // one file: boot.js imports the game in parts to run them one by one, not to fetch them so
});
