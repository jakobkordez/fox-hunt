// Starts the game a part at a time, so that the page can show how far it has got: the browser only
// draws between parts. Also the one place that hears of anything going wrong on the way.
//
// The parts are the first modules main.js would run anyway, in its own order. Keep it so: some
// draw from the world's one random source (`rng`), and a course looks the way it does by who draws first.

import { tr, translatePage } from './i18n.js';
import { explain, pictureLost, askForComputer } from './fail.js';

translatePage();

// A phone or a tablet by itself cannot play: there are no touch controls. It is told so before any of the work starts.
// The browser does not say whether there is a keyboard, so the pointers have to tell. Turned away is a touch screen
// whose main pointer is a finger (`pointer: coarse`), if
//  · nothing finer is attached (`any-pointer: fine` is a mouse, a trackpad or a pen), or
//  · the whole screen, not the window, is a phone's: under 500 px the short way. Phones with a pen have a fine pointer too.
// So touch laptops, desktops with a touch screen and tablets with a trackpad get in, and so does whatever has no touch at all.
// `hover` is not asked: some Android phones say they have it. Wrong about: a tablet with a keyboard but no trackpad or
// mouse, and a phone with both attached (stopped, though they could play); a tablet with a pen and no keyboard (let in).
const is = query => matchMedia(query).matches;
const onlyTouch = () => navigator.maxTouchPoints > 0 && is('(pointer: coarse)')
  && (!is('(any-pointer: fine)') || Math.min(screen.width, screen.height) < 500);

const PARTS = [
  [tr('Setting the course'), () => import('./world.js')],
  [tr('Painting bark and leaves'), () => import('./gfx/textures.js')],
  [tr('Growing the trees'), () => import('./gfx/plants.js')],
  [tr('Laying the ground'), () => import('./gfx/terrain.js')],
  [tr('Hiding the foxes'), () => import('./main.js')],
];
const dots = document.querySelectorAll('#loadDots .chip');
const early = () => pictureLost(false), view = document.getElementById('view');
view.addEventListener('webglcontextlost', early);         // until main.js is there to hear of it
if (onlyTouch()) await askForComputer();                 // goes on if they open it anyway
try {
  for (const [i, [name, load]] of PARTS.entries()) {
    document.getElementById('loadStage').textContent = name;
    dots.forEach((dot, k) => { dot.classList.toggle('out', k < i); dot.classList.toggle('now', k === i); });
    await new Promise(done => setTimeout(done));       // not an animation frame: a hidden page has none
    await load();
  }
  view.removeEventListener('webglcontextlost', early);
} catch (error) { explain(error); }
