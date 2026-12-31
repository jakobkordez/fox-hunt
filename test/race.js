// npm run race: whole races in a real browser, from the menu to the result and back. `npm test` has no page, so it sees nothing of the menus, the picture and the result.
// Builds the game into a folder of its own, serves it, and drives Chrome or Edge without a window by its debugging port; no package is needed for that, only the browser.
//   npm run race [-- <part of a race's name>] [soft]     `soft`: for a computer without a graphics card, as on GitHub: the shaders are built, but nothing is drawn in 3D (it took over three minutes a race)
//   CHROME=<path>: another browser than the first of `BROWSERS` that is there
// A race: Start on the menu, the clock, every fox, a pause and a reload in the middle, the finish corridor on foot, the result with its map, the analysis, and the menu again.
// Buttons are pressed by real clicks where they stand, so one that is covered or off the screen fails. Any error on the page fails it too.
// The mouse is never held: a browser without a window may still take the computer's own cursor, away from whoever works at it. So the page's request for it is refused, as a browser may do.
// Foxes are not run to: the player is set down beside each. What it costs to run is for `npm run stamina`.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { build } from 'vite';

// On GitHub each has a job of its own: a new one belongs in .github/workflows/ci.yml too.
const RACES = [
  { name: 'sprint, assisted', seed: 336359053, course: 'sprint', mode: 'arcade', title: 'All foxes found' },
  { name: 'classic on 2 m, realistic', seed: 2024, course: 'classic', mode: 'sim', band: '2m', title: 'All foxes found' },
  { name: 'foxoring, in Slovenian', seed: 7, course: 'foxoring', mode: 'arcade', lang: 'sl' },
  { name: 'sprint without a fox', seed: 1001, course: 'sprint', mode: 'sim', foxes: 0, title: 'Not classified' },
];
const BROWSERS = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].flatMap(p => p ? [`${p}/Google/Chrome/Application/chrome.exe`, `${p}/Microsoft/Edge/Application/msedge.exe`] : [])];

const args = process.argv.slice(2), soft = args.includes('soft'), only = args.find(a => a !== 'soft') ?? '';
const PATIENCE = soft ? 180 : 90;            // seconds for one step: a slow computer needs long for the first picture and the quickest way
const began = performance.now(), wait = ms => new Promise(r => setTimeout(r, ms));
const own = mkdtempSync(join(tmpdir(), 'foxhunt-race-')), site = join(own, 'site');

// ── the site ──
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(req.url.split('?')[0])), file = join(site, path.endsWith('/') || path.endsWith('\\') ? path + 'index.html' : path);
  try { const body = readFileSync(file); res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream'); res.end(body); } catch { res.statusCode = 404; res.end(); }
});

// ── the browser ──
async function openBrowser() {
  const path = BROWSERS.find(p => p && existsSync(p));
  if (!path) throw new Error('no Chrome or Edge found: say where it is with CHROME=<path>');
  const child = spawn(path, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(own, 'profile')}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=1280,800',
    ...soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [], ...process.env.CI ? ['--no-sandbox'] : [], 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise((done, fail) => {
    let said = '';
    child.stderr.on('data', d => { said += d; const m = said.match(/DevTools listening on (ws:\S+)/); if (m) done(m[1]); });
    child.on('error', fail); child.on('exit', code => fail(new Error(`the browser ended (${code}): ${said.slice(-500)}`)));
  });
  const socket = new WebSocket(address), asked = new Map(), heard = new Map();
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('no connection to the browser')); });
  let last = 0;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) { heard.get(m.sessionId)?.(m.method, m.params); return; }
    const { done, fail } = asked.get(m.id); asked.delete(m.id);
    if (m.error) fail(new Error(m.error.message)); else done(m.result);
  };
  const send = (method, params = {}, sessionId = undefined) => new Promise((done, fail) => { asked.set(++last, { done, fail }); socket.send(JSON.stringify({ id: last, method, params, sessionId })); });
  return { send, heard, close: async () => { const ended = new Promise(r => child.once('exit', r)); await Promise.race([send('Browser.close').catch(() => {}), wait(3000)]); await Promise.race([ended, wait(3000)]); child.kill(); } };
}

// A page with a storage of its own, so that no race sees the saves of another.
async function openPage(browser) {
  const { browserContextId } = await browser.send('Target.createBrowserContext'), { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true }), send = (method, params) => browser.send(method, params, sessionId), errors = [];
  browser.heard.set(sessionId, (method, p) => {
    if (method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(p.type)) errors.push('console: ' + p.args.map(a => a.description ?? a.value).join(' '));
    if (method === 'Log.entryAdded' && p.entry.level === 'error') errors.push(`${p.entry.text} ${p.entry.url ?? ''}`);
  });
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable'].map(m => send(m)));
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('foxhunt:quality', 'low'); localStorage.setItem('foxhunt:resolution', 'reduced'); } catch {}
    Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('refused in the test', 'NotAllowedError'));
    ${soft ? `for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) WebGL2RenderingContext.prototype[name] = () => {};` : ''}` });
  const ask = async text => {
    const { result, exceptionDetails: bad } = await send('Runtime.evaluate', { expression: text, awaitPromise: true, returnByValue: true });
    if (bad) throw new Error(bad.exception?.description ?? bad.text);
    return result.value;
  };
  // Waits until `text` holds. While a page gives way to the next there is nobody to ask: that is no error.
  const until = async (what, text) => {
    for (const end = performance.now() + PATIENCE * 1000; ;) {
      if (await ask(text).catch(() => false)) return;
      if (errors.length) throw new Error(`waiting for ${what}`);
      if (performance.now() > end) throw new Error(`waited ${PATIENCE} s for ${what}; the screen is "${await ask(`document.querySelector('#overlay')?.dataset.screen`).catch(() => '?')}"`);
      await wait(50);
    }
  };
  const screen = name => until(`the screen "${name}"`, `document.querySelector('#overlay')?.dataset.screen === '${name}' && !document.querySelector('#overlay').hidden && !!window.ardf`);
  // A real click in the middle of the one such button that is seen.
  const click = async selector => {
    const at = await ask(`(() => {
      const seen = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.checkVisibility({ visibilityProperty: true }));
      if (seen.length !== 1) return seen.length + ' of them are seen';
      seen[0].scrollIntoView({ block: 'nearest' });
      const r = seen[0].getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, on = document.elementFromPoint(x, y);
      return seen[0].disabled ? 'it is disabled' : seen[0].contains(on) ? { x, y } : 'covered by ' + (on?.id || on?.tagName);
    })()`);
    if (typeof at === 'string') throw new Error(`cannot click ${selector}: ${at}`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...at, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
  };
  const key = async (code, name = code) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, code, key: name, windowsVirtualKeyCode: { Escape: 27, Tab: 9 }[code] }); };
  return { send, ask, until, screen, click, key, errors };
}

// ── one race ──
const same = (what, is, wanted) => { if (JSON.stringify(is) !== JSON.stringify(wanted)) throw new Error(`${what}: ${JSON.stringify(is)}, not ${JSON.stringify(wanted)}`); };
async function race(browser, home, { seed, course, mode, band, lang, foxes, title }) {
  const page = await openPage(browser), { ask, until, screen, click, key } = page;
  const find = (from, to) => ask(`(() => { const { world, player, update } = ardf;
    for (const f of world.foxes.slice(${from}, ${to})) { player.x = f.x + 0.6; player.z = f.z; update(1 / 60); }
    return ardf.S.punches.length; })()`);
  try {
    await page.send('Page.navigate', { url: `${home}?seed=${seed}&course=${course}&mode=${mode}&mute=1${band ? `&band=${band}` : ''}${lang ? `&lang=${lang}` : ''}` });
    await screen('menu');
    await click('[data-start]');
    await screen('ready');
    same('the course', await ask(`[new URLSearchParams(location.search).get('seed'), new URLSearchParams(location.search).get('course')]`), [String(seed), course]);
    await click('[data-start]');
    await until('the race to run', `ardf.S.state === 'running' && !!ardf.S.audio && ardf.S.audio.ctx.currentTime > 0`);
    same('the mode', await ask('ardf.S.mode'), mode);

    // Half the foxes, then a pause and a reload: the run has to come back as it was. (The clock begins a moment after the click: a fox found before 0 would make the saved run unsound, and nobody can.)
    await until('half a second of the race to pass', 'ardf.S.audio.ctx.currentTime - ardf.S.raceStart > 0.5');
    const all = await ask('ardf.world.foxes.length'), want = foxes ?? all, half = want >> 1;
    same('foxes found', await find(0, half), half);
    if (await ask(`ardf.S.state === 'running'`)) await key('Escape');
    await screen('paused');
    await page.send('Page.reload');
    await until('the page to load again', `!!window.ardf && ardf.S.audio === null`);
    await screen('paused');
    same('foxes found after the reload', await ask('ardf.S.punches.length'), half);
    // In a pause the picture is drawn until it is finished, and after that only when something in it has changed.
    const still = `(async () => { const { info } = ardf.stage.renderer, was = info.render.frame; await new Promise(r => setTimeout(r, 300)); return info.render.frame === was; })()`;
    await until('the drawing to stop in the pause', still);
    const drawn = await ask('ardf.stage.renderer.info.render.frame');
    await ask('ardf.S.bob = !ardf.S.bob');
    await until('the picture to be drawn again after a change', `ardf.stage.renderer.info.render.frame > ${drawn}`);
    await until('the drawing to stop again', still);
    await click('[data-start]');
    await until('the race to go on', `ardf.S.state === 'running'`);
    const before = await ask('ardf.stage.renderer.info.render.frame');
    await until('the race to be drawn', `ardf.stage.renderer.info.render.frame > ${before}`);
    same('foxes found', await find(half, want), want);

    // Down the finish corridor on foot: in at its mouth, and over the line
    const left = await ask(`(() => { const { world, player, keys, update, S } = ardf, { pts } = world.corridors[1], line = world.lines.finish, way = [...pts, { x: line.x + line.ux * 2, z: line.z + line.uz * 2 }];
      player.x = way[0].x; player.z = way[0].z; keys.add('KeyW');
      let i = 1, steps = 0;
      for (; i < way.length && steps < 60 * 90 && S.state === 'running'; steps++) {
        if (Math.hypot(way[i].x - player.x, way[i].z - player.z) < 0.5) { i++; continue; }
        player.yaw = Math.atan2(-(way[i].x - player.x), -(way[i].z - player.z)); update(1 / 60);
      }
      keys.clear();
      return { state: S.state, home: S.home, along: i + ' of ' + way.length }; })()`);
    if (left.state !== 'finished') throw new Error(`the finish line did not end the race: ${JSON.stringify(left)}`);

    await screen('finished');
    if (title) same('the title', await ask(`document.querySelector('#title').textContent`), title);
    same('foxes on the result', await ask(`document.querySelector('#result b').textContent`), `${want} / ${all}`);
    same('rows of the table', await ask(`document.querySelectorAll('#splits tr').length`), all + 1);
    same('a best kept', await ask(`Object.keys(localStorage).filter(k => k.startsWith('foxhunt:${course}:${seed}:${mode}')).length`), want ? 1 : 0);
    same('the run cleared', await ask(`localStorage.getItem('foxhunt:run')`), null);
    await until('the map with the route', `(() => { const c = document.querySelector('#routeMap'), g = c.width > 100 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return !!g && new Set(Array.from({ length: 2000 }, (_, i) => g[i * 4 * Math.floor(g.length / 8000)])).size > 5; })()`);
    await until('the quickest way', `!document.querySelector('#quickestButton').disabled && !!ardf.quickest`);
    same('foxes on the quickest way', await ask('ardf.quickest.order.length'), all);
    await click('#reviewButton');
    await screen('review');
    await key('Escape');
    await screen('finished');
    await click('.side [data-new]');
    await screen('menu');
    if (page.errors.length) throw new Error('errors on the page');
    return [];
  } catch (error) { return [error.message, ...page.errors]; }
}

// ── all of them ──
let failed = 0, browser = null;
try {
  await build({ logLevel: 'error', build: { outDir: site, emptyOutDir: true } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  browser = await openBrowser();
  const queue = RACES.filter(r => r.name.includes(only)), home = `http://127.0.0.1:${server.address().port}/`;
  if (!queue.length) throw new Error(`no race is called "${only}"`);
  await Promise.all(Array.from({ length: 2 }, async () => {
    for (let r; (r = queue.shift());) {
      const from = performance.now(), wrong = await race(browser, home, r);
      if (wrong.length) failed++;
      console.log([`${wrong.length ? 'FAIL' : 'ok  '}  ${r.name}, ${((performance.now() - from) / 1000).toFixed(1)} s`, ...wrong].join('\n        '));
    }
  }));
} catch (error) { failed++; console.log(`FAIL  ${error.stack ?? error}`); }
await browser?.close();
server.close(); server.closeAllConnections();
try { rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the browser still holds a file: it is in the system's folder for such things */ }
console.log(`\n${failed ? `${failed} failed.` : 'Every race went from the menu to the result and back.'} ${((performance.now() - began) / 1000).toFixed(1)} s`);
process.exitCode = failed ? 1 : 0;
