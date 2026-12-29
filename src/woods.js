// Which kind of tree grows where. The one place that says so: src/world.js asks it which trees have low branches, the picture
// (gfx/plants.js, gfx/floor.js, gfx/life.js) which tree to draw and what lies under it, and gfx/terrain.js what colour the ground is.
// Which of its kind's shapes a tree takes, and how it stands, is here too (GROWTH): the trails ask how far its branches reach.
//
// The woods are those of Slovenia. How much of each kind there is, WANTED below; where each grows, the ground says: how poor it is, how
// high it lies on this course, and whether a stream is near. That gives a place its wood (WOODS), and the wood has its kinds, in groups and
// not tree by tree. All of it follows from the seed and the place alone, and nothing here draws from `rng`: no course depends on it.

import { noise, steadyNoise } from './config.js';

// Of a hundred tall trees, over many courses. The shares of the growing stock by the Slovenian Forest Service (zgs.si, "Tree composition": beech 32.9, spruce 30.1, fir 7.4,
// oaks 7.1, pines 5.4, noble broadleaves 5.4, other hardwoods 8.5; larch 1.2 in its report of 2025), a little rounded. They count wood and not trees, as nothing better is at hand.
// Guesses: how the noble broadleaves are shared between maple and ash and the other hardwoods between hornbeam and chestnut (and what is neither), and that birch stands for all soft broadleaves.
// The rest are willows and dead trunks. `npm run kinds` shows what is reached.
export const WANTED = { beech: 32, spruce: 29, fir: 7.5, oak: 7, pine: 5.5, hornbeam: 4.5, chestnut: 3, maple: 4, ash: 2, larch: 1.5, birch: 2 };

export const CONIFERS = new Set(['spruce', 'fir', 'larch', 'pine']);

// The woods, and of a hundred trees in each how many are of which kind. The order counts: kinds that stand beside each other here do so in the wood, in groups some 20 to 50 m across.
// `loose`: how far the groups run into each other. At 0 each is pure to its edge, at 1 every tree goes by itself.
// The woods themselves are those a forester knows (oak with hornbeam, beech with chestnut on sour ground, beech, beech with fir, maple with ash along the water); the numbers are fitted to WANTED.
const WOODS = {
  oak:      { loose: 0.35, of: { maple: 7, hornbeam: 30, oak: 39, beech: 13, ash: 11 } },        // low down on rich ground
  chestnut: { loose: 0.35, of: { beech: 27, chestnut: 42, oak: 13, birch: 9, pine: 9 } },        // low down on poor ground
  stream:   { loose: 0.4,  of: { maple: 33, ash: 57, hornbeam: 6, beech: 4 } },                  // along the streams, but on poor ground
  beech:    { loose: 0.12, of: { maple: 9, beech: 89, spruce: 2 } },                             // on the hillsides
  fir:      { loose: 0.35, of: { maple: 5, beech: 33, fir: 39, spruce: 23 } },                   // where the beech's ground begins to be poor
  spruce:   { loose: 0.12, of: { fir: 3, spruce: 94, birch: 3 } },                               // on poorer ground, and higher up
  larch:    { loose: 0.2,  of: { larch: 34, spruce: 64, birch: 2 } },                            // the same, near the tops
  pine:     { loose: 0.2,  of: { spruce: 15, pine: 72, birch: 13 } },                            // on the poorest
};
for (const wood of Object.values(WOODS)) {         // each kind with the share of the wood that it and those before it have
  let sum = 0;
  wood.upTo = Object.entries(wood.of).map(([kind, share]) => [kind, sum += share / 100]);
}
const BEECHES = (WOODS.fir.of.maple + WOODS.fir.of.beech) / 100;      // the groups of broadleaves among the firs, which come first
// Where one wood ends and the next begins, in shares of the land: the ground from rich (0) to poor (1), the height from the lowest (0) to the highest (1).
const LOW = 0.26, TOP = 0.85;                      // height: below the first, oak and chestnut; above the second, larch among the spruce
const SOUR = 0.5, LEAN = 0.76;                     // ground low down: oak, chestnut, spruce
const MIXED = 0.4, NEEDLES = 0.62;                 // ground above that: beech, fir with beech and spruce, spruce
const POOREST = 0.93;                              // ground anywhere: pine
const CLIMB = 0.25;                                // how much poorer the ground is at the top than at the bottom
const WET = 20;                                    // metres from a stream
// How far a single tree may be off the line between two woods, so that they run into each other: as shares of the land, and as metres at a stream.
const STRAY = 0.14, STRAY_UP = 0.1, STRAY_WET = 10;

const smooth = t => t * t * (3 - 2 * t), clamp01 = v => Math.max(0, Math.min(1, v)), ramp = (v, from, to) => smooth(clamp01((v - from) / (to - from)));
// A tree's own numbers, from 0 to 1: the same every time, and a different one for each `n`.
export const own = (t, n) => { const v = Math.sin(t.x * (12.9898 + n * 7.31) + t.z * (78.233 - n * 3.17)) * 43758.5453; return v - Math.floor(v); };

// ── how each kind grows ──
// `choose`: which of its shapes (src/gfx/plants.js) a tree takes. `edge` is true at the edge of the forest, `r` is the tree's own number from 0 to 1; with `byPatch` it is one number for a whole
// patch (any number of its own for the species), so that the trees of it inside a patch all have the same shape: a kind that stands among others would otherwise cost two draw calls a patch.
// `lean`: how far it may lean. `tall`: how many times as big as its shape it stands in the wood, on top of its own size, so that a full-grown tree is 18 m high and more, and its shape still 10.5. What you run into
// is a trunk of 0.24 m times the tree's size (world.js), so a shape's trunk has to be thinner by as much as `tall` makes it thicker.
// `low`: how far the wood and the leaves of each shape reach from its stem, in the shape's own metres, up to each of the heights in LOW_UP and down to the one before. Measured from the shapes: `npm test` holds
// them against it, and says what the new numbers are when a shape has changed.
export const LOW_UP = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8];
export const GROWTH = {
  spruce: { tall: 1.6, choose: (edge, r) => edge ? (r < 0.8 ? 'open' : 'old') : r < 0.6 ? 'forest' : r < 0.82 ? 'old' : 'open', lean: 0.04, low: {
    open: [2.3, 2.3, 2.4, 2.2, 2.5, 2.5, 2, 1.9, 2, 1.7, 1.7],
    forest: [0.4, 0.9, 1.3, 1.3, 1.1, 1.1, 1.5, 1.7, 1.8, 1.7, 1.6],
    old: [1.8, 2.4, 2.8, 2.6, 2.3, 2.4, 3, 2.4, 2, 1.7, 1.8] } },
  young: { choose: (edge, r) => r < 0.45 ? 'slim' : 'full', lean: 0.09, low: {
    full: [2.8, 3.1, 2.3, 2.2, 2.4, 2.4, 2.5, 2.3, 2.5, 2.5, 1.4],
    slim: [2.1, 2.2, 2.5, 2.9, 2.8, 1.9, 1.9, 1.7, 2, 1.6, 1.4] } },
  fir: { tall: 1.6, choose: (edge, r) => edge || r > 0.65 ? 'full' : 'forest', lean: 0.03, low: {
    full: [1.1, 1.5, 1.7, 1.5, 1.7, 2, 1.9, 2.1, 2.1, 1.9, 1.9],
    forest: [0.4, 0.3, 1.1, 1.1, 0.7, 1.2, 1.2, 1.2, 1.6, 2, 2] } },
  larch: { tall: 1.55, choose: (edge, r) => edge || r > 0.5 ? 'full' : 'open', lean: 0.05, low: {
    open: [0.4, 0.3, 0.2, 1.1, 0.9, 0.7, 1.3, 1.6, 2.1, 2.2, 2],
    full: [0.4, 0.3, 1.4, 1.7, 1.9, 2.3, 2.6, 2.3, 2.2, 2, 1.6] } },
  pine: { tall: 1.5, choose: (edge, r) => r < 0.4 ? 'flat' : r < 0.7 ? 'umbrella' : 'crooked', lean: 0.13, low: {
    crooked: [0.4, 0.3, 0.3, 0.4, 0.5, 0.5, 0.6, 1.1, 2.3, 2.3, 2.3],
    flat: [0.4, 0.3, 0.2, 0.2, 0.3, 0.8, 0.3, 1, 1, 1.9, 2.5],
    umbrella: [0.5, 0.3, 0.2, 0.3, 0.3, 0.9, 0.6, 0.9, 1.1, 0.8, 2.7] } },
  beech: { tall: 1.5, choose: (edge, r) => edge ? (r < 0.7 ? 'broad' : 'forked') : r < 0.45 ? 'slender' : r < 0.7 ? 'forked' : 'broad', lean: 0.07, low: {
    slender: [0.3, 0.2, 0.2, 0.3, 0.3, 0.3, 0.3, 0.3, 0.2, 1.7, 2.2],
    forked: [0.5, 0.3, 0.3, 0.3, 0.3, 2.5, 3, 3.1, 3.4, 3.7, 4],
    broad: [0.5, 0.2, 0.2, 0.2, 0.2, 1.6, 2.2, 3.3, 3.9, 3.8, 3.7] } },
  oak: { tall: 1.35, choose: (edge, r) => edge || r > 0.6 ? 'wide' : 'tall', lean: 0.06, low: {
    tall: [0.5, 0.3, 0.3, 0.3, 0.4, 0.3, 0.3, 0.2, 3, 4.4, 4.7],
    wide: [0.6, 0.3, 0.4, 0.4, 0.3, 0.4, 2.7, 4.2, 5, 5.2, 5.2] } },
  hornbeam: { tall: 1.25, choose: (edge, r) => edge || r > 0.55 ? 'oval' : 'leaning', byPatch: 41, lean: 0.12, low: {
    leaning: [0.3, 0.4, 0.5, 0.5, 0.5, 0.5, 0.7, 1.8, 2.8, 3.2, 3.5],
    oval: [0.4, 0.3, 0.3, 0.3, 1.9, 2.5, 2.5, 2.9, 2.9, 3.1, 3.1] } },
  maple: { tall: 1.5, choose: (edge, r) => edge || r > 0.55 ? 'dome' : 'tall', byPatch: 42, lean: 0.05, low: {
    tall: [0.4, 0.2, 0.3, 0.3, 0.3, 0.3, 0.3, 0.2, 0.3, 2.8, 3.6],
    dome: [0.5, 0.3, 0.3, 0.3, 0.2, 0.3, 3.1, 3.6, 4, 4, 4] } },
  ash: { tall: 1.6, choose: (edge, r) => edge || r > 0.5 ? 'airy' : 'slim', byPatch: 43, lean: 0.05, low: {
    airy: [0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.4, 0.9, 2.7, 4.1, 4.2],
    slim: [0.4, 0.2, 0.2, 0.2, 0.2, 0.3, 0.3, 0.2, 0.2, 0.8, 3.1] } },
  chestnut: { tall: 1.35, choose: (edge, r) => edge || r > 0.5 ? 'broad' : 'tall', byPatch: 44, lean: 0.08, low: {
    tall: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 2.7, 3.1, 3.4],
    broad: [0.4, 0.3, 0.3, 0.3, 1.8, 3.2, 3.3, 4.4, 4.5, 4.5, 4.2] } },
  birch: { tall: 1.35, choose: (edge, r) => r < 0.3 ? 'twin' : 'single', lean: 0.15, low: {
    single: [0.2, 0.2, 0.2, 1.6, 1.6, 1.6, 1.9, 2.2, 2.3, 2.4, 2.7],
    twin: [0.3, 0.3, 0.4, 0.7, 1.7, 1.8, 2.3, 2.4, 2.4, 2.6, 3] } },
  willow: { tall: 1.1, choose: (edge, r) => r < 0.35 ? 'upright' : 'weeping', lean: 0.2, low: {
    weeping: [0.7, 0.5, 0.5, 2.6, 3.3, 3.4, 3.5, 3.4, 3.5, 3.5, 2.9],
    upright: [0.6, 0.4, 0.4, 0.5, 0.5, 0.5, 2.1, 2.5, 2.8, 2.7, 2.8] } },
  hazel: { choose: (edge, r) => r < 0.45 ? 'low' : 'tall', lean: 0.1, low: {
    tall: [0.5, 1.7, 2.3, 3.2, 3.7, 4.3, 4.5, 4.8, 5, 4.5, 4.2],
    low: [1.5, 2, 2.5, 3, 3.4, 3.8, 3.7, 3.7, 3.7, 3, 0] } },
  pole: { tall: 1.2, lean: 0.07, low: {                                                       // which shape: poleShape()
    leafy: [0.1, 0.2, 0.2, 0.2, 1.3, 1.1, 1.3, 1.2, 1.8, 1.4, 1.5],
    dark: [0.2, 0.9, 0.9, 0.8, 1.1, 1.4, 1.3, 1.5, 1.5, 1.4, 1.3],
    pine: [0.2, 0.2, 0.7, 0.2, 0.2, 0.3, 0.5, 0.9, 1.6, 1.5, 1.9],
    birch: [0.2, 0.2, 0.2, 0.2, 0.8, 1.1, 1.4, 1.4, 1.4, 1.5, 1.7],
    larch: [0.1, 0.8, 0.5, 0.9, 1.2, 1.1, 1.1, 1.2, 1.2, 1.2, 0.9] } },
  snag: { tall: 1.25, choose: (edge, r) => r < 0.4 ? 'broken' : r < 0.75 ? 'spar' : 'stump', lean: 0.24, low: {
    stump: [0.4, 0.3, 0.3, 0.3, 0.3, 0.2, 0, 0, 0, 0, 0],
    broken: [0.5, 0.3, 0.3, 0.3, 0.5, 0.9, 0.4, 0.3, 1.5, 1.2, 1.4],
    spar: [0.5, 0.3, 1.2, 1.5, 1.5, 1.3, 1.2, 1, 1.1, 1.1, 0.9] } },
};
export const PATCH = 100, POLE_PATCH = 40;         // metres: the patches of ground in which the tall trees are drawn (and `byPatch` has one shape), and the poles
export const SUNK = 0.15;                          // how deep a tree's foot is in the ground

// How a tree stands: how many times as big as its shape it is, across (`wide`, `deep`) and up (`high`), and how it is tilted, in radians about the x and the z axis. No two of a shape stand alike.
// The poles of a stand have few shapes among them, so each is also stretched its own way: tall and thin or short and broad, wider one way than the other, most nearly upright and a few well out of true.
export function stanceOf(t, kind) {
  const { tall = 1, lean: most } = GROWTH[kind], lean = most * own(t, 3) ** 2, toward = own(t, 4) * 6.283, girth = 0.84 + 0.34 * own(t, 5), size = t.k * tall;
  const stance = { wide: size * girth, high: size * (0.88 + t.sat * 0.28), deep: size * girth, tiltX: Math.cos(toward) * lean, tiltZ: Math.sin(toward) * lean };
  if (kind === 'pole') {
    const bent = 0.02 + 0.2 * own(t, 9) ** 4, wide = 0.72 + 0.44 * own(t, 10), flat = 0.84 + 0.32 * own(t, 11);
    stance.tiltX += Math.cos(t.rot * 7) * bent; stance.tiltZ += Math.sin(t.rot * 7) * bent;
    stance.wide *= wide * flat; stance.deep *= wide / flat; stance.high *= 0.82 + 0.24 * own(t, 12);
  }
  return stance;
}

// `land` is what src/world.js knows: baseAt(x, z) and `heights`, a list of heights from all over it; streamDist(x, z, reach); marshAt(x, z); vegClass(x, z).
export function woodsOf({ baseAt, heights, streamDist, marshAt, vegClass }) {
  // How much of the land lies lower than this, 0 to 1. By that and not by metres: on one course half of the land lies in the lowest fifth of its heights, on another in the highest third.
  const sorted = Float32Array.from(heights).sort(), low = sorted[0], step = (sorted.at(-1) - low) / 64;
  const below = Float32Array.from({ length: 66 }, (_, i) => { let from = 0, to = sorted.length; while (from < to) { const m = (from + to) >> 1; if (sorted[m] < low + i * step) from = m + 1; else to = m; } return from / sorted.length; });
  const upAt = h => { const f = Math.max(0, Math.min(64, (h - low) / step)), i = Math.floor(f); return below[i] + (below[i + 1] - below[i]) * (f - i); };
  // Noises are made even (`smooth` does that for them), so that a tenth of the numbers is a tenth of the land.
  const soil = steadyNoise(), wander = steadyNoise(), group = steadyNoise();
  let poor = 0, up = 0;                            // what groundOf() found: the ground, and the height
  function groundOf(x, z) {
    up = upAt(baseAt(x, z)) + (wander(x / 140 + 600, z / 140 + 650) - 0.5) * 0.3;       // the line between two woods does not keep to one height
    poor = smooth(soil(x / 90 + 900, z / 90 + 950)) + CLIMB * (up - 0.5);
  }
  // The wood at a place, for a tree that strays so far (-0.5 to 0.5 each); 0, 0 for the wood that reigns there.
  function woodAt(x, z, stray, strayUp) {
    groundOf(x, z);
    const p = poor + STRAY * stray, h = up + STRAY_UP * strayUp;
    if (p > POOREST) return WOODS.pine;
    if (p < NEEDLES && streamDist(x, z, 2) < WET + STRAY_WET * (stray - 0.5)) return WOODS.stream;
    if (h < LOW) return p < SOUR ? WOODS.oak : p < LEAN ? WOODS.chestnut : WOODS.spruce;
    if (p < MIXED) return WOODS.beech;
    if (p < NEEDLES) return WOODS.fir;
    return h > TOP ? WOODS.larch : WOODS.spruce;
  }
  function kindIn(wood, x, z, stray) {
    let q = smooth(group(x / 52 + 500, z / 52 + 550)) + wood.loose * stray;
    if (q < 0) q = -q; else if (q > 1) q = 2 - q;
    const { upTo } = wood;
    for (let i = 0; i < upTo.length - 1; i++) if (q < upTo[i][1]) return upTo[i][0];
    return upTo.at(-1)[0];
  }
  // The kind of a tree: `t` has x and z, `cls` (2 in a thicket) and `pole`. Where nothing else is said about it, it is a tall one.
  function speciesOf(t) {
    const { x, z } = t;
    if (t.cls === 2) {
      const patch = noise(x / 55 + 300, z / 55 + 350), roll = own(t, 0);
      return patch > 0.6 ? 'hazel' : roll < (patch < 0.4 ? 0.3 : 0.06) ? 'birch' : 'young';
    }
    if (!t.pole) {
      const roll = own(t, 0);
      if (roll > 0.982) return 'snag';
      if (roll < 0.7 && (streamDist(x, z) < 10 || marshAt(x, z))) return 'willow';
    }
    return kindIn(woodAt(x, z, own(t, 20) - 0.5, own(t, 21) - 0.5), x, z, own(t, 22) - 0.5);
  }
  // What a wood looks like as a whole, where one answer has to do for a piece of it: the kind that reigns at its middle, and whether its broadleaves are birches.
  const reigning = (x, z) => { const wood = woodAt(x, z, 0, 0); return { kind: kindIn(wood, x, z, 0), birches: wood.of.birch > 0 && !(wood.of.beech > 0) }; };
  // Which shape a pole takes, a patch of ground decides as a whole, by the wood at its middle: no patch shows both spruce and larch, nor both beech
  // and birch, so five shapes take no more draw calls than three did. The odd birch among beeches is drawn as one of them, and an oak, hornbeam, maple, ash or chestnut always is.
  const poleShapes = new Map();
  function poleShape(t, kind) {
    if (kind === 'pine') return 'pine';
    const cx = Math.floor(t.x / POLE_PATCH), cz = Math.floor(t.z / POLE_PATCH), key = cx + ',' + cz;
    if (!poleShapes.has(key)) {
      const wood = reigning((cx + 0.5) * POLE_PATCH, (cz + 0.5) * POLE_PATCH);
      poleShapes.set(key, [wood.kind === 'larch' ? 'larch' : 'dark', wood.birches ? 'birch' : 'leafy']);
    }
    return poleShapes.get(key)[CONIFERS.has(kind) ? 0 : 1];
  }
  // A tree stands at the edge when there is open land within a few steps of it.
  const atEdge = ({ cls, x, z }) => cls === 1 && (vegClass(x + 9, z) === 0 || vegClass(x - 9, z) === 0 || vegClass(x, z + 9) === 0 || vegClass(x, z - 9) === 0);
  // A tree's species and which of its shapes it takes. A pole is a `pole` here, whatever its species.
  function shapeOf(t) {
    const kind = speciesOf(t), { choose, byPatch } = GROWTH[kind];
    if (t.pole) return ['pole', poleShape(t, kind)];
    return [kind, choose(atEdge(t), byPatch ? own({ x: Math.floor(t.x / PATCH) + 0.5, z: Math.floor(t.z / PATCH) + 0.5 }, byPatch) : own(t, 1))];
  }
  // What lies on the ground: 1 leaves, 0 the needles of spruce and fir, -1 those of pine. Leaves end where the broadleaves do; where they stand among fir and spruce, it goes by the groups.
  const EASE = 0.06;                               // half as wide as the way from one to the other, as a share of the land
  function litterAt(x, z) {
    groundOf(x, z);
    if (poor <= MIXED - EASE) return 1;
    if (poor >= LEAN + EASE) return -ramp(poor, POOREST - EASE, POOREST + EASE);
    const under = 1 - ramp(poor, LEAN - EASE, LEAN + EASE), hill = ramp(up, LOW - 0.05, LOW + 0.05);
    if (!hill) return under;
    let above = 1 - ramp(poor, MIXED - EASE, NEEDLES + EASE);
    const mixed = ramp(poor, MIXED - EASE, MIXED) * (1 - ramp(poor, NEEDLES, NEEDLES + EASE));
    if (mixed) above += 0.8 * mixed * (1 - ramp(smooth(group(x / 52 + 500, z / 52 + 550)), BEECHES - 0.18, BEECHES + 0.18) - above);
    return under + (above - under) * hill;
  }
  return { speciesOf, shapeOf, reigning, litterAt };
}
