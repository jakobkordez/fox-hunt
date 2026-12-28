// How much the picture may cost. Three levels of detail, the resolution, and an automatic mode that finds
// what a machine can keep up with while you run. Looks only: what you run into, where things are, the map,
// the instruments and the sound are the same whatever is set here.
//
// The levels change the detail and never the number of pixels. That is the resolution's: `full` is every pixel
// of the screen; `reduced` draws fewer, and finish.js enlarges the picture. The player chooses it, and as long as
// the player has not, the automatic mode may reduce it, as its last step below the lowest level.
//
// Everything here changes while the game runs, without building a shader or planting a tree: a level
// only moves the distances at which things thin out or change to their simple versions, the size of
// the shadow map, and which of the finishing passes are drawn.

import { initialQuality, keepQuality, initialResolution, keepResolution, RESOLUTIONS, stored, keep } from '../config.js';

// shadow    metres from you to the edge of the square that has real shadows, and the shadow map's width in texels
// grass     how far it grows (1: 50 m), the share of its tufts drawn, and how much wider each one is to make up for the rest.
//           The brush of a thicket is not grass: it is an obstacle, and always all there
// reach     how far away things are drawn in full, as a share of what `high` does: the trees of open forest and of
//           thickets (from there on they are pictures), what fills the forest at eye level, and ferns.
//           A whole patch of trees changes at once, by the distance to its middle: under 0.58
//           for the forest, 0.57 for thickets or 0.5 for `pole` (the thin young trees), the corner of a patch beside you would be pictures
// thin      far trees that are left out, [full, end, share]: all are drawn up to `full` metres, and fewer and fewer from there to `end`,
//           where `share` of them are left. `poles` are the thin young trees, `trees` all others outside thickets; of these the ones the
//           stands added go first (0.7 leaves about as many as there were before). Trees block you: keep `full` at 45 or more
// leaves    the share of its leaf cards that a tree drawn in full has. What a wood costs is mostly leaves behind leaves: this is the
//           strongest setting for it, about 3 % of a frame in a wood for every 0.1 at `low`. The far trees' pictures are taken with as many (`takePictures` in plants.js)
// alike     which of the measured numbers make a far tree's picture as bright as its shape (`like` in plants.js): they go with the leaves and the shadows of a level
// calm      how soft the cut edges of leaves, grass and ferns may get where they are finer than a pixel (see dress() in shading.js): 0 cuts them sharp, which
//           is grain all over the picture, the more so the bigger the pixels are. It is the widest an edge gets, in alpha. The higher, the calmer and the
//           dearer, for less of what stands behind is hidden: 0.75 costs some 8 % of a frame and 1 some 12 %, for next to no more calm. With the reduced resolution every level has at least `CALM`
// splash    the share of the drops your feet throw up in water
// motes     the share of the specks that light up in the sunbeams of a wood
// glow      the glow round bright things and the sun shafts
// grade     the grading; without it (and the glow) the picture is not copied at all
// mirror    the mirror image in the water, [clouds, steps, wider]: whether the clouds are in it (1 or 0); at how many places the mirrored line of
//           sight is held against the land, and how many times as far off each is as the one before (all of them should reach some 80 m or more, from 2.5)
// bothSides water drawn from below as well as from above (see terrain.js; the trails are one-sided at every level)
const ALL = [Infinity, Infinity, 1];               // none left out
const LEVELS = {
  high:   { shadow: [85, 2048], grass: { reach: 1, share: 1, wide: 1 }, reach: { forest: 1, thicket: 1, pole: 1, under: 1, fern: 1 }, thin: { trees: ALL, poles: ALL }, leaves: 1, alike: 'high', calm: 0, splash: 1, motes: 1, glow: true, grade: true, mirror: [1, 9, 1.62], bothSides: true },
  medium: { shadow: [54, 1280], grass: { reach: 0.76, share: 0.6, wide: 1.2 }, reach: { forest: 0.61, thicket: 0.59, pole: 0.5, under: 0.65, fern: 0.8 }, thin: { trees: [80, 180, 0.6], poles: [60, 110, 0] }, leaves: 0.5, alike: 'medium', calm: 0.75, splash: 1, motes: 0.6, glow: true, grade: true, mirror: [1, 9, 1.62], bothSides: false },
  low:    { shadow: [28, 656], grass: { reach: 0.52, share: 0.4, wide: 1.4 }, reach: { forest: 0.58, thicket: 0.59, pole: 0.5, under: 0.4, fern: 0.55 }, thin: { trees: [48, 100, 0.25], poles: [46, 70, 0] }, leaves: 0.45, alike: 'low', calm: 0.75, splash: 0.5, motes: 0, glow: false, grade: false, mirror: [0, 5, 2.4], bothSides: false },
};
const NAMES = Object.keys(LEVELS);               // from the dearest to the cheapest
export const SHARES = NAMES.map(name => LEVELS[name].grass.share);

// The reduced resolution. A smaller share is faster, and the picture softer: at 0.67 a side less than half the pixels are left.
const SIDE = 0.67;                               // at most this share of the screen's device pixels a side, so that there is something to gain on a small screen too
const MOST = 1.4e6;                              // and at most this many pixels in all, for a 4K screen has 8.3 million, and 0.67 a side would still leave 3.7
const CALM = 0.75;                               // big pixels are what makes grain, so with them all leaves and grass get soft edges, at `high` too
export const shareOf = (width, height) => Math.min(SIDE, Math.sqrt(MOST / (width * height)));     // of the pixels a side, for a screen of this many

// What the automatic mode can go to, from the dearest to the cheapest: the levels, and `LAST`, the lowest one with the reduced
// resolution. That one only while the player has chosen no resolution: a choice holds, whatever the mode.
const LAST = 'low-reduced';
let mode = initialQuality, chosen = initialResolution;       // chosen: full | reduced | null
const steps = () => chosen ? NAMES : [...NAMES, LAST];
const levelOf = step => step === LAST ? 'low' : step;
// What it had settled on when the game was last played: a step, and `held` (below).
const [lastStep, lastHeld] = (stored('auto') ?? '').split(' ');
let step = mode !== 'auto' ? mode : steps().includes(lastStep) ? lastStep : lastStep === LAST ? 'low' : 'high';
keepQuality(mode);
if (chosen) keepResolution(chosen);
const isReduced = () => chosen ? chosen === 'reduced' : step === LAST;
// The level's numbers, and `reduced`: whether the resolution is.
const settingsNow = () => { const reduced = isReduced(), own = LEVELS[levelOf(step)]; return { ...own, reduced, calm: reduced ? Math.max(CALM, own.calm) : own.calm }; };
let settings = settingsNow();
const followers = [];
// `fn(settings)` is called now and at every change of level, mode or resolution.
export function follow(fn) { followers.push(fn); fn(settings); }
const go = to => { step = to; settings = settingsNow(); for (const fn of followers) fn(settings); };

// ── the automatic mode ── It goes by how long the last few seconds' frames took, leaving out the
// slowest tenth of them (a hitch is not a slow machine). Where it ends up is remembered, and the next
// race starts there.
// Slow frames need not be the picture's fault: the browser may be held to 30 frames a second (to save
// the battery, say), or the processor be the slow part. The frames alone do not tell; what tells is
// that a lower step is no faster. So once it is at the last step and still slow, it goes to the
// highest one that was as fast as that, and `held` is the time a frame took there: it takes that for
// this machine's full speed from then on. Until it has run clearly faster for a while, at whatever
// step: then nothing holds it any more, and `held` and the times that went with it are forgotten.
const WINDOW = 3000, SETTLE = 2000;              // ms: how long it looks back; what it does not look at after the start and after a change
const SLOW = 25, SLOW_AFTER_TRY = 20;            // ms a frame: slower than this, and it goes down a step. A step gone back up to has to do better
const EASY = 18, EASY_FOR = 45000;               // as fast as a 60 Hz screen shows them, for this long: try the next step up
const SAME = 1.05, WORSE = 1.2;                  // two steps are as fast as each other up to this; at `held`, slower by this is slow
const GAP = 250;                                 // a longer gap than this is a page that was not being drawn
let recent = [], span = 0, settle = SETTLE, sinceLook = 0, easy = 0, better = 0;      // `easy`, `better`: how long it has been at full speed, and clearly faster than `held`
let tried = null;                                // the step it last went back up to
let held = mode === 'auto' && lastHeld > SLOW && lastHeld < GAP ? +lastHeld : 0;       // ms, or 0: not held
let took = {};                                   // how long a frame took at each step when it was left
const failed = new Set();                        // steps that turned out too slow after that: once is enough
function startOver() { recent = []; span = sinceLook = easy = better = 0; settle = SETTLE; }
function restart() { startOver(); tried = null; held = 0; took = {}; failed.clear(); }
const remember = name => keep('auto', held ? `${name} ${held.toFixed(1)}` : name);
function settleOn(name) { startOver(); remember(name); if (name !== step) go(name); }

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
  const all = steps(), at = all.indexOf(step), up = all[at - 1], down = all[at + 1], trying = step === tried;
  if (typical > Math.max(EASY, held * SAME)) easy = 0; else easy += sinceLook;
  if (typical > Math.min(SLOW, held / WORSE)) better = 0; else better += sinceLook;       // (with `held` at 0 it stays at 0)
  sinceLook = 0;
  if (better >= EASY_FOR) { held = better = 0; took = {}; remember(step); }
  if (typical > Math.max(trying ? SLOW_AFTER_TRY : SLOW, held * (trying ? SAME : WORSE))) {
    took[step] = typical;
    if (down) {
      if (trying || held) failed.add(step);      // (held here, and now slower than that: this step was too much after all)
      if (!trying) held = 0;
      settleOn(down);
    } else {
      held = typical;
      settleOn(all.find(name => !failed.has(name) && took[name] <= typical * SAME));
    }
  } else if (easy >= EASY_FOR && up && !failed.has(up)) {
    tried = up;
    settleOn(up);
  }
}

export const quality = {
  get level() { return levelOf(step); },         // high | medium | low: what is drawn now
  get mode() { return mode; },                   // auto, or the level it is held at
  get settings() { return settings; },
  get resolution() { return settings.reduced ? 'reduced' : 'full'; },        // what is drawn now
  get chosen() { return chosen; },               // the resolution the player has chosen, or null: then the automatic mode may reduce it
  // The player's choice. The level stays as it is.
  set resolution(r) {
    if (!RESOLUTIONS.includes(r)) throw new Error(`resolution: ${RESOLUTIONS.join(', ')}; not ${r}`);
    if (r === chosen) return;
    const times = took, others = (chosen === 'reduced') !== (r === 'reduced');
    chosen = r; keepResolution(r); restart();
    if (!others) took = times;                   // the levels' times still hold: they were all measured at `full`
    if (mode === 'auto') remember(levelOf(step));
    go(levelOf(step));
  },
  set(m) {
    if (m !== 'auto' && !LEVELS[m]) throw new Error(`quality: auto, ${NAMES.join(', ')}; not ${m}`);
    mode = m; keepQuality(m); restart(); keep('auto', 'high');       // chosen anew, it looks again from the top
    go(m === 'auto' ? 'high' : m);
  },
  feed,
};
