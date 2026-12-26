// How much the picture may cost. Three levels, and an automatic mode that finds the one a machine
// can keep up with while you run. Looks only: what you run into, where things are, the map, the
// instruments and the sound are the same at every level.
//
// Everything here changes while the game runs, without building a shader or planting a tree: a level
// only moves the distances at which things thin out or change to their simple versions, the size of
// the shadow map, the number of pixels, and which of the finishing passes are drawn.

import { initialQuality, keepQuality } from '../config.js';

// pixels    at most this many device pixels to a CSS pixel, and this many million in all (the browser stretches the picture)
// shadow    metres from you to the edge of the square that has real shadows, and the shadow map's width in texels
// grass     how far it grows (1: 50 m), the share of its tufts drawn, and how much wider each one is to make up for the rest.
//           The brush of a thicket is not grass: it is an obstacle, and always all there
// reach     how far away things are drawn in full, as a share of what `high` does: the trees of open forest and of
//           thickets (from there on they are pictures), what fills the forest at eye level, and ferns.
//           A whole patch of trees changes at once, by the distance to its middle: much under half
//           for the forest, or 0.6 for thickets, and the corner of a patch beside you would be pictures
// splash    the share of the drops your feet throw up in water
// motes     the share of the specks that light up in the sunbeams of a wood
// glow      the glow round bright things and the sun shafts
// grade     the grading; without it (and the glow) the picture is not copied at all
// bothSides water drawn from below as well as from above (see terrain.js; the trails are one-sided at every level)
const LEVELS = {
  high:   { pixels: [1.5, Infinity], shadow: [85, 2048], grass: { reach: 1, share: 1, wide: 1 }, reach: { forest: 1, thicket: 1, under: 1, fern: 1 }, splash: 1, motes: 1, glow: true, grade: true, bothSides: true },
  medium: { pixels: [1.25, 1.5], shadow: [60, 1408], grass: { reach: 0.76, share: 0.6, wide: 1.2 }, reach: { forest: 0.7, thicket: 0.75, under: 0.75, fern: 0.8 }, splash: 1, motes: 0.6, glow: true, grade: true, bothSides: false },
  low:    { pixels: [1, 0.8], shadow: [38, 896], grass: { reach: 0.52, share: 0.4, wide: 1.4 }, reach: { forest: 0.5, thicket: 0.6, under: 0.5, fern: 0.55 }, splash: 0.5, motes: 0, glow: false, grade: false, bothSides: false },
};
const NAMES = Object.keys(LEVELS);               // from the dearest to the cheapest
export const SHARES = NAMES.map(name => LEVELS[name].grass.share);

let mode = initialQuality, level = mode === 'auto' ? 'high' : mode;
keepQuality(mode);
const followers = [];
// `fn(settings)` is called now and at every change of level or mode.
export function follow(fn) { followers.push(fn); fn(LEVELS[level]); }
const go = name => { level = name; for (const fn of followers) fn(LEVELS[level]); };

// ── the automatic mode ── It goes by how long the last few seconds' frames took, leaving out the
// slowest tenth of them (a hitch is not a slow machine).
const WINDOW = 3000, SETTLE = 2000;              // ms: how long it looks back; what it does not look at after the start and after a change
const SLOW = 25, SLOW_AFTER_TRY = 20;            // ms a frame: slower than this, and it goes down a level. A level gone back up to has to do better
const EASY = 18, EASY_FOR = 45000;               // as fast as a 60 Hz screen shows them, for this long: try the next level up
const GAP = 250;                                 // a longer gap than this is a page that was not being drawn
let recent = [], span = 0, settle = SETTLE, sinceLook = 0, easy = 0;
let tried = null;                                // the level it last went back up to
const failed = new Set();                        // levels that turned out too slow after that: once is enough
function startOver() { recent = []; span = sinceLook = easy = 0; settle = SETTLE; }
function restart() { startOver(); tried = null; failed.clear(); }

// Give it every frame of the race: how many ms since the one before.
function feed(ms, hidden = document.hidden) {
  if (mode !== 'auto') return;
  if (hidden) { startOver(); return; }
  if (!(ms > 0) || ms > GAP) return;
  if (settle > 0) { settle -= ms; return; }
  recent.push(ms); span += ms; sinceLook += ms;
  while (span - recent[0] >= WINDOW) span -= recent.shift();
  if (span < WINDOW || sinceLook < 250) return;
  const sorted = [...recent].sort((a, b) => a - b).slice(0, Math.ceil(recent.length * 0.9)), typical = sorted.reduce((a, b) => a + b) / sorted.length;
  const at = NAMES.indexOf(level), up = NAMES[at - 1], down = NAMES[at + 1];
  if (typical > EASY) easy = 0; else easy += sinceLook;
  sinceLook = 0;
  if (typical > (level === tried ? SLOW_AFTER_TRY : SLOW) && down) {
    if (level === tried) failed.add(level);
    startOver(); go(down);
  } else if (easy >= EASY_FOR && up && !failed.has(up)) {
    tried = up;
    startOver(); go(up);
  }
}

export const quality = {
  get level() { return level; },                 // high | medium | low: what is drawn now
  get mode() { return mode; },                   // auto, or the level it is held at
  get settings() { return LEVELS[level]; },
  set(m) {
    if (m !== 'auto' && !LEVELS[m]) throw new Error(`quality: auto, ${NAMES.join(', ')}; not ${m}`);
    mode = m; keepQuality(m); restart();
    go(m === 'auto' ? 'high' : m);
  },
  feed,
};
