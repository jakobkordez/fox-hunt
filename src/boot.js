// Starts the game a part at a time, so that the page can show how far it has got: the browser only
// draws between parts. Also the one place that hears of anything going wrong on the way.
//
// The textures come first: they need nothing of the course, and the graphics card goes on with them, and with the first shaders, while it is set. (In Firefox they are only laid out then, and painted in paint.js.)
// What draws from the world's one random source (`rng`: world.js, then terrain.js) has to stay in the order in which main.js would run
// it by itself: a course looks the way it does by who draws first.

import { MENU } from './config.js';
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
  [MENU ? tr('Growing the trees') : tr('Setting the course'), () => import('./gfx/textures.js'), () => import('./gfx/landMaterials.js'), () => import('./world.js')],
  [tr('Growing the trees'), () => import('./gfx/plants.js'), () => import('./gfx/ahead.js')],
  [tr('Painting bark and leaves'), () => import('./gfx/paint.js')],
  [tr('Laying the ground'), () => import('./gfx/terrain.js')],
  [MENU ? tr('Laying the ground') : tr('Hiding the foxes'), () => import('./gfx/crossings.js'), () => import('./main.js')],
];
const dots = document.querySelectorAll('#loadDots .chip');
const early = () => pictureLost(false), view = document.getElementById('view');
view.addEventListener('webglcontextlost', early);         // until main.js is there to hear of it
if (onlyTouch()) await askForComputer();                 // goes on if they open it anyway
try {
  for (const [i, [name, ...loads]] of PARTS.entries()) {
    document.getElementById('loadStage').textContent = name;
    dots.forEach((dot, k) => { dot.classList.toggle('out', k < i); dot.classList.toggle('now', k === i); });
    for (const load of loads) {
      await new Promise(done => setTimeout(done));     // not an animation frame: a hidden page has none
      await load();
    }
  }
  view.removeEventListener('webglcontextlost', early);
} catch (error) { explain(error); }
