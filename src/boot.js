// Starts the game a part at a time, so that the page can show how far it has got: the browser only
// draws between parts. Also the one place that hears of anything going wrong on the way.
//
// The parts are the first modules main.js would run anyway, in its own order. Keep it so: some
// draw from the world's one random source (`rng`), and a course looks the way it does by who draws first.

import { explain, pictureLost } from './fail.js';

const PARTS = [
  ['Setting the course', () => import('./world.js')],
  ['Painting bark and leaves', () => import('./gfx/textures.js')],
  ['Growing the trees', () => import('./gfx/plants.js')],
  ['Laying the ground', () => import('./gfx/terrain.js')],
  ['Hiding the foxes', () => import('./main.js')],
];
const dots = document.querySelectorAll('#loadDots .chip');
const early = () => pictureLost(false), view = document.getElementById('view');
view.addEventListener('webglcontextlost', early);         // until main.js is there to hear of it
try {
  for (const [i, [name, load]] of PARTS.entries()) {
    document.getElementById('loadStage').textContent = name;
    dots.forEach((dot, k) => { dot.classList.toggle('out', k < i); dot.classList.toggle('now', k === i); });
    await new Promise(done => setTimeout(done));       // not an animation frame: a hidden page has none
    await load();
  }
  view.removeEventListener('webglcontextlost', early);
} catch (error) { explain(error); }
