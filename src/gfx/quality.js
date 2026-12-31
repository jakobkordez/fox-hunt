// How much the picture may cost. Four levels of detail, the resolution, and an automatic mode that finds
// what a machine can keep up with while you run. Looks only: what you run into, where things are, the map,
// the instruments and the sound are the same whatever is set here.
//
// The levels change the detail and not the number of pixels. That is the resolution's: `full` is every pixel of the screen; `increased` draws more, and the
// browser scales the picture down; `reduced` and `half` draw fewer, and finish.js enlarges it. The player chooses it, and
// as long as the player has not, the automatic mode may lower it, as its last steps below the lowest level. It never takes `increased`.
// `ultra` is for strong graphics cards and chosen by hand only: the automatic mode knows nothing of it.
//
// All of that changes while the game runs, without building a shader or planting a tree: a level
// only moves the distances at which things thin out or change to their simple versions, the size of
// the shadow map, and which of the finishing passes are drawn.
//
// One thing is settled when the page loads: whether edges are smoothed (`smooth`; stage.js asks it when it makes the
// renderer). They are, but for a computer that was too slow even at the automatic mode's last step: its next page goes without.

import { initialQuality, keepQuality, askedSmooth, initialResolution, keepResolution, RESOLUTIONS, stored, keep } from '../config.js';

// shadow    metres from you to the edge of the square that has real shadows, and the shadow map's width in texels
// grass     how far it grows (1: 50 m), the share of its tufts drawn, and how much wider each one is to make up for the rest.
//           The brush of a thicket is not grass: it is an obstacle, and always all there. At a reach of 2 the last of it stands 100 m off, which on open land costs some 20 % of a frame at `ultra`; 1.5 costs half of that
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
//           dearer, for less of what stands behind is hidden: 0.75 costs some 8 % of a frame and 1 some 12 %, for next to no more calm. With fewer pixels than the screen's every level has at least `CALM`
// splash    the share of the drops your feet throw up in water
// motes     the share of the specks that light up in the sunbeams of a wood
// glow      the glow round bright things and the sun shafts
// grade     the grading; without it (and the glow) the picture is not copied at all
// mirror    the mirror image in the water, [clouds, steps, wider]: whether the clouds are in it (1 or 0); at how many places the mirrored line of
//           sight is held against the land, and how many times as far off each is as the one before (all of them should reach some 80 m or more, from 2.5)
// wet       the shine of wet earth (landMaterials.js): 1, or 0 for none
// bark      the relief of the bark on trunks near by, [strength, from, to]: whole up to `from` metres from you, gone at `to`, long before a tree turns into its picture, which has none. At a strength of 0 it costs next to nothing, and is not even made
const ALL = [Infinity, Infinity, 1];               // none left out
const HIGH = { shadow: [85, 2048], grass: { reach: 1, share: 1, wide: 1 }, reach: { forest: 1, thicket: 1, pole: 1, under: 1, fern: 1 }, thin: { trees: ALL, poles: ALL }, leaves: 1, alike: 'high', calm: 0, splash: 1, motes: 1, glow: true, grade: true, mirror: [1, 9, 1.62], wet: 1, bark: [1, 6, 18] };
const LEVELS = {
  ultra:  { ...HIGH, shadow: [110, 4096], grass: { reach: 2, share: 1, wide: 1 } },
  high:   HIGH,
  medium: { shadow: [54, 1280], grass: { reach: 0.76, share: 0.6, wide: 1.2 }, reach: { forest: 0.61, thicket: 0.59, pole: 0.5, under: 0.65, fern: 0.8 }, thin: { trees: [80, 180, 0.6], poles: [60, 110, 0] }, leaves: 0.5, alike: 'medium', calm: 0.75, splash: 1, motes: 0.6, glow: true, grade: true, mirror: [1, 9, 1.62], wet: 0, bark: [0, 1, 2] },
  low:    { shadow: [28, 656], grass: { reach: 0.52, share: 0.4, wide: 1.4 }, reach: { forest: 0.58, thicket: 0.59, pole: 0.5, under: 0.4, fern: 0.55 }, thin: { trees: [48, 100, 0.25], poles: [46, 70, 0] }, leaves: 0.45, alike: 'low', calm: 0.75, splash: 0.5, motes: 0, glow: false, grade: false, mirror: [0, 5, 2.4], wet: 0, bark: [0, 1, 2] },
};
const NAMES = Object.keys(LEVELS);               // from the dearest to the cheapest
export const SHARES = [...new Set(NAMES.map(name => LEVELS[name].grass.share))];

// The lower resolutions. A smaller share is faster, and the picture softer: at 0.67 a side less than half the pixels are left, at 0.5 a quarter.
const SIDE = { reduced: 0.67, half: 0.5 };       // at most this share of the screen's device pixels a side, so that there is something to gain on a small screen too
const MOST = 1.4e6;                              // and at `reduced` at most this many pixels in all, for a 4K screen has 8.3 million, and 0.67 a side would still leave 3.7; at `half` as many fewer as its side is smaller
const CALM = 0.75;                               // big pixels are what makes grain, so with them all leaves and grass get soft edges, at `high` too
export function shareOf(width, height) {          // of the pixels a side, for a screen of this many
  if (!settings.reduced) return 1;
  const side = SIDE[settings.resolution];
  return Math.min(side, Math.sqrt(MOST * (side / SIDE.reduced) ** 2 / (width * height)));
}

// `increased` draws more pixels than the screen has: the canvas is larger than it is on the page. Never more in all than a 4K screen has of its own (8.3 million, some 270 MB with
// four samples each): there it draws what `full` does, whose pixels are fine enough, and what lies between gets less than `TWICE` times as many. `longest`: the longest side the graphics card can draw.
const TWICE = 2;                                 // pixels drawn for each one of the screen
const MOST_DRAWN = 3840 * 2160;
export const timesOf = (width, height, pixels, longest) => Math.max(1, Math.min(Math.sqrt(Math.min(pixels, MOST_DRAWN / (width * height))), longest / Math.max(width, height)));     // times the screen's pixels a side

// What the automatic mode can go to, from the dearest to the cheapest: the levels but `ultra`, and below them the lowest one with fewer and
// fewer pixels. Those only while the player has chosen no resolution: a choice holds, whatever the mode.
// `PLAIN` is the lowest level at half the pixels and without smoothed edges. It is no step to go to, for smoothing is settled when a page loads: what is
// remembered at the end of `HALF` is that the next page shall have it, and such a page has nothing else (see feed()).
const FEWER = { 'low-reduced': 'reduced', 'low-half': 'half' }, HALF = 'low-half', PLAIN = 'low-plain', BY_ITSELF = NAMES.filter(name => name !== 'ultra');
let mode = initialQuality, chosen = initialResolution;       // chosen: increased | full | reduced | half | null
const steps = () => chosen ? BY_ITSELF : [...BY_ITSELF, ...Object.keys(FEWER)];
const levelOf = step => LEVELS[step] ? step : 'low';
// What it had settled on when the game was last played: a step, and after it the time of `held` and the word `once` (both below), if there is any.
const [lastStep, ...lastWords] = (stored('auto') ?? '').split(' '), lastHeld = parseFloat(lastWords[0]);
let step = mode !== 'auto' ? mode : steps().includes(lastStep) ? lastStep
  : lastStep === PLAIN && !chosen ? (askedSmooth ? HALF : PLAIN) : [PLAIN, ...Object.keys(FEWER)].includes(lastStep) ? 'low' : 'high';
const smooth = askedSmooth ?? step !== PLAIN;
keepQuality(mode);
if (chosen) keepResolution(chosen);
// The level's numbers, the resolution, `reduced`: whether that is less than the screen's, and `pixels`: how many are drawn for each one of the screen where it is not (`timesOf()`).
function settingsNow() {
  const resolution = chosen ?? (step === PLAIN ? 'half' : FEWER[step] ?? 'full'), reduced = resolution in SIDE, own = LEVELS[levelOf(step)];
  return { ...own, resolution, reduced, pixels: resolution === 'increased' ? TWICE : 1, calm: reduced ? Math.max(CALM, own.calm) : own.calm };
}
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
//
// Where the last step is still slow and none above it was as fast, the picture is what is too dear, and what is left to save is the
// smoothing of edges: the next page shall be `PLAIN`. If the step above has not been timed on this page (one that began at the
// last step, or ran well there for a while), it is tried first: else a browser held to 30 frames would lose its smooth edges for nothing.
// A plain page stays as it is. It cannot tell what smoothing would cost, only that there is time to spare: after a while at
// full speed the next page is to try `HALF` with smooth edges, once. `once` is remembered with whatever comes after that. If that page is
// too slow as well, the next is plain and stays so: from page to page nothing swings to and fro. Only a page that has run at full speed a step above
// `HALF` has done away with `once`, and so has any choice in the settings.
const WINDOW = 3000, SETTLE = 2000;              // ms: how long it looks back; what it does not look at after the start and after a change
const SLOW = 25, SLOW_AFTER_TRY = 20;            // ms a frame: slower than this, and it goes down a step. A step gone back up to has to do better, and so has `HALF` when it is tried `once`
const EASY = 18, EASY_FOR = 45000;               // as fast as a 60 Hz screen shows them, for this long: try the next step up
const SAME = 1.05, WORSE = 1.2;                  // two steps are as fast as each other up to this; at `held`, slower by this is slow
const GAP = 250;                                 // a longer gap than this is a page that was not being drawn
let recent = [], span = 0, settle = SETTLE, sinceLook = 0, easy = 0, better = 0;      // `easy`, `better`: how long it has been at full speed, and clearly faster than `held`
let tried = null;                                // the step it last went back up to
let held = mode === 'auto' && step !== PLAIN && step !== 'low-reduced' && lastHeld > SLOW && lastHeld < GAP ? lastHeld : 0;       // ms, or 0: not held. (At `low-reduced` it may be from when that was the last step: `HALF` has to be timed)
let once = mode === 'auto' && !chosen && lastWords.includes('once');       // whether a page has gone from plain to smooth edges again
let took = {};                                   // how long a frame took at each step when it was left
const failed = new Set();                        // steps that turned out too slow after that: once is enough
function startOver() { recent = []; span = sinceLook = easy = better = 0; settle = SETTLE; }
function restart() { startOver(); tried = null; held = 0; once = false; took = {}; failed.clear(); }
const remember = name => keep('auto', name + (held ? ` ${held.toFixed(1)}` : '') + (once ? ' once' : ''));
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
  const all = steps(), at = all.indexOf(step), up = all[at - 1], down = all[at + 1], trying = step === tried || (once && step === HALF);
  if (typical > Math.max(EASY, held * SAME)) easy = 0; else easy += sinceLook;
  if (typical > Math.min(SLOW, held / WORSE)) better = 0; else better += sinceLook;       // (with `held` at 0 it stays at 0)
  sinceLook = 0;
  if (step === PLAIN) {
    if (easy >= EASY_FOR && !once) { once = true; remember(HALF); }
    return;
  }
  if (better >= EASY_FOR) { held = better = 0; took = {}; remember(step); }
  if (typical > Math.max(trying ? SLOW_AFTER_TRY : SLOW, held * (trying ? SAME : WORSE))) {
    const again = took[step];
    took[step] = typical;
    if (down) {
      if (trying || held) failed.add(step);      // (held here, and now slower than that: this step was too much after all)
      if (!trying || down === HALF) held = 0;    // (`HALF` is then the faster one, and has to be fast enough by itself)
      settleOn(down);
    } else {
      const asFast = all.find(name => !failed.has(name) && took[name] <= typical * SAME);
      if (step !== HALF || asFast !== HALF) { held = typical; settleOn(asFast); }
      else if (!again) startOver();              // a second look, before anything is made of it: it may just have become slower, and what it was before be mixed in
      else if (took[up]) { held = 0; startOver(); remember(PLAIN); }        // for the next page: this one goes on as it is
      else { held = typical; tried = up; settleOn(up); }
    }
  } else if (easy >= EASY_FOR && up && !failed.has(up)) {
    if (step !== HALF && !held) once = false;
    tried = up;
    settleOn(up);
  } else if (step === HALF && !failed.has(up)) took = {};       // it runs well here: if that ends, the times from the way down say nothing about it
}

export const quality = {
  get level() { return levelOf(step); },         // ultra | high | medium | low: what is drawn now
  get mode() { return mode; },                   // auto, or the level it is held at
  get settings() { return settings; },
  get resolution() { return settings.resolution; },        // increased | full | reduced | half: what is drawn now
  get chosen() { return chosen; },               // the resolution the player has chosen, or null: then the automatic mode may lower it
  smooth,                                        // whether this page's edges are smoothed; stage.js makes the renderer by it
  // Whether the next page's will be. Nothing is said of an address with ?smooth.
  get smoothNext() { return mode !== 'auto' || !!chosen || (stored('auto') ?? '').split(' ')[0] !== PLAIN; },
  // The player's choice. The level stays as it is.
  set resolution(r) {
    if (!RESOLUTIONS.includes(r)) throw new Error(`resolution: ${RESOLUTIONS.join(', ')}; not ${r}`);
    if (r === chosen) return;
    const times = took, others = (chosen ?? 'full') !== r;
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
