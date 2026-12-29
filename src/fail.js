// The screen that says the game cannot run, in place of a blank page. It needs nothing but the page itself, its words and where it is.

import { APP } from './config.js';
import { tr } from './i18n.js';

const $ = id => document.getElementById(id);
export function showFailure(title, text, detail = '') {
  $('title').textContent = title;
  $('sub').textContent = '';
  $('failText').textContent = text;
  $('failDetail').textContent = detail;
  for (const pane of document.querySelectorAll('.pane')) pane.hidden = true;
  document.body.classList.remove('menus');         // this screen is solid, and over everything
  $('overlay').dataset.screen = 'failed';
  $('overlay').classList.remove('hide');
  document.querySelector('.onFailed button').focus({ preventScroll: true });       // Enter reloads
}

// The browser can take the picture away: a graphics driver restart, or too many pages with 3D.
// Everything on the graphics card went with it, so the page has to be loaded again.
// `kept`: the run is saved, and comes back with the page (run.js).
export function pictureLost(racing, kept = false) {
  showFailure(tr('The picture was lost'), tr('The browser stopped the game’s 3D graphics. The graphics driver may have restarted, or too many pages were using 3D graphics.') + ' '
    + (kept ? tr('Your run is saved: reload, and it comes back paused.') : racing ? tr('This run is over, but reloading gives you the same course.') : tr('Reload to get the picture back, on the same course.')));
}

// Why the game did not start. A page that cannot have a WebGL 2 context is by far the likeliest
// reason; it is only asked about once something has gone wrong, as asking takes time.
export function explain(error) {
  console.error(error);
  if ($('overlay').dataset.screen === 'failed') return;       // the picture was lost first, and the page says so
  let webgl = null;
  try { webgl = document.createElement('canvas').getContext('webgl2'); } catch { /* none, then */ }
  if (!webgl) showFailure(tr('No 3D graphics'), APP ? tr('Fox Hunt draws its forest with WebGL 2, which this computer could not start. Update the graphics driver, then open the game again.')
    : tr('Fox Hunt draws its forest with WebGL 2, and this browser could not start it. Use a current Chrome, Edge, Firefox or Safari, turn on hardware acceleration in its settings, close other pages with 3D graphics, then reload.'));
  else {
    webgl.getExtension('WEBGL_lose_context')?.loseContext();
    showFailure(tr('The game did not start'), tr('Something went wrong while the forest was being built. Reload to try again.'), String(error?.message ?? error));
  }
}

// A phone or a tablet (boot.js decides): says what the game needs, and gives the address to take to a computer.
// Resolves when they open the game anyway, which holds for this tab until it is closed.
const ANYWAY = 'foxhunt:anyway';
export async function askForComputer() {
  try { if (sessionStorage.getItem(ANYWAY)) return; } catch { /* storage off: ask each time */ }
  const url = new URL(location.href), says = text => { $('linkSays').textContent = text; };
  for (const testers of ['mute', 'test']) if (url.searchParams.has(testers)) url.searchParams.delete(testers);
  const link = $('gameLink').textContent = url.href;
  const failed = () => says(tr('That did not work. Hold a finger on the address to select it.'));
  $('copyLink').hidden = !navigator.clipboard?.writeText;
  $('copyLink').onclick = () => navigator.clipboard.writeText(link).then(() => says(tr('Link copied.')), failed);
  $('sendLink').hidden = !navigator.share;
  $('sendLink').onclick = () => navigator.share({ title: tr('Fox Hunt'), url: link }).catch(error => { if (error.name !== 'AbortError') failed(); });
  $('overlay').dataset.screen = 'touch';
  // Counted as a visit. Only here is the script fetched before the first picture: there may never be one.
  const analytics = import('./analytics.js');
  analytics.then(a => a.countVisit('no-keyboard'), () => {});
  await new Promise(open => { $('openAnyway').onclick = open; });
  try { sessionStorage.setItem(ANYWAY, 'yes'); } catch { /* storage off */ }
  analytics.then(a => a.track('opened-anyway'), () => {});
  $('overlay').dataset.screen = 'loading';
}
