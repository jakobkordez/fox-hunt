// The game as a program for Windows: one window that shows the site's own build (dist/), which lies in the program and is served from app://foxhunt/.
// A scheme of its own, because pages opened from files share no storage, and the public pages link to `/`. The page knows by it that it is in the program (`APP` in src/config.js).

import { app, BrowserWindow, Menu, protocol, session, shell } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';

const HOME = 'app://foxhunt/', SITE = join(import.meta.dirname, app.isPackaged ? 'dist' : '../dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
// The pages may load what came with them and nothing else, so nothing here asks the network (and /ardf/ gets no script to count visits: the console says so there).
// They have scripts and styles in themselves, and the game a worker made from a blob.
const POLICY = "default-src 'self' 'unsafe-inline' blob: data:";

// A second start only shows the window of the first: two games would write over each other's saved run.
if (!app.requestSingleInstanceLock()) app.exit();
app.setAppUserModelId('cc.jkob.foxhunt');                                  // as on the installer's shortcut, or the taskbar shows two programs
app.commandLine.appendSwitch('force_high_performance_gpu');                // of two graphics cards the faster one: a laptop would give a program the other
app.commandLine.appendSwitch('no-proxy-server');                          // or it looks for one in the local network at every start
Menu.setApplicationMenu(null);                                            // and with it go its keys: Ctrl+W would close the window of whoever runs with Ctrl held
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);

async function answer({ url }) {
  try {
    const { host, pathname } = new URL(url), path = decodeURIComponent(pathname);
    const file = join(SITE, path.endsWith('/') ? path + 'index.html' : path);
    if (host === 'foxhunt' && file.startsWith(SITE + sep))                 // %5c..%5c would lead out of it
      return new Response(await readFile(file), { headers: { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'content-security-policy': POLICY } });
  } catch { /* no such file, or no sense in the address */ }
  return new Response('Not found', { status: 404 });
}

let win;
function openWindow() {
  win = new BrowserWindow({
    name: 'game', windowStatePersistence: true,                           // size, place, maximized, full screen; a place that is on no screen any more is not used
    width: 1280, height: 800, minWidth: 800, minHeight: 600, useContentSize: true,       // 800x600 is the smallest the menus are made for
    title: 'Fox Hunt', backgroundColor: '#18191b', show: false,           // the loading screen's ground, and no window before there is something on it
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false, spellcheck: false },      // the spelling checker would fetch dictionaries
  });
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', e => e.preventDefault());                  // the page's is written for search engines
  const page = win.webContents;
  page.on('before-input-event', (e, key) => {
    if (key.key !== 'F11') return;
    e.preventDefault();
    if (key.type === 'keyDown' && !key.isAutoRepeat) win.setFullScreen(!win.isFullScreen());
  });
  // Links to anywhere else open in the system's browser, and nothing but web pages does.
  const outside = url => { if (/^https?:/.test(url)) shell.openExternal(url); };
  page.on('will-frame-navigate', e => { if (!e.url.startsWith(HOME)) { e.preventDefault(); outside(e.url); } });
  page.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  win.loadURL(HOME);
}
app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });

app.whenReady().then(() => {
  const { defaultSession } = session, wanted = name => name === 'pointerLock';
  protocol.handle('app', answer);
  defaultSession.setPermissionRequestHandler((_page, name, reply) => reply(wanted(name)));
  defaultSession.setPermissionCheckHandler((_page, name) => wanted(name));
  openWindow();
});
