// One case of `npm test`, run in a worker of its own: a worker has its own globals and its own copy
// of every module, so each case gets a world made from scratch. Sends back what it found (see run.js).

import { createHash } from 'node:crypto';
import * as nodeModule from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';
import { streamEnds, banksAtJoins, lowestBanks } from './streams.js';
import { trailsOffGround } from './trails.js';
import { corridorsRun } from './corridors.js';
import { overTrails, treesAsDrawn, wrongReach } from './branches.js';

// What src/config.js reads from the browser. It has to be there before the module is imported.
globalThis.location = { search: workerData.lesson ? '?lesson=1&mute=1' : `?seed=${workerData.seed}&course=${workerData.course}&mode=arcade&mute=1&play=1` };
globalThis.localStorage = { getItem: () => null, setItem() {} };

// What src/world.js is told about its trees while it is being made is noted here, to be held against what the picture is told afterwards (Node from 22.15 on).
const told = globalThis.toldOfTrees = [], woods = `import * as real from '${new URL('../src/woods.js', import.meta.url)}'; export * from '${new URL('../src/woods.js', import.meta.url)}';
  export const woodsOf = land => { const all = real.woodsOf(land); return { ...all, speciesOf: t => { const kind = all.speciesOf(t); globalThis.toldOfTrees?.push([t, kind]); return kind; } }; };`;
nodeModule.registerHooks?.({ resolve: (name, context, next) => name === './woods.js' && context.parentURL?.endsWith('/src/world.js') ? { url: 'data:text/javascript,' + encodeURIComponent(woods), shortCircuit: true } : next(name, context) });

const { CFG, FORMAT, HALF, rng } = await import('../src/config.js');
const world = await import('../src/world.js');
globalThis.toldOfTrees = null;
const { heardFrom } = await import('../src/vhfPath.js');
const next = rng();                                // first thing, before anything here could draw from it

// ── the pieces: everything a seed fixes, each hashed by itself ──
const grid = (step, fn) => {                       // over all the ground there is, the land beyond the map included
  const out = [];
  for (let z = -world.EXT; z <= world.EXT; z += step) for (let x = -world.EXT; x <= world.EXT; x += step) out.push(fn(x, z));
  return out;
};
// Pools are hollows in the ground and always lie in a marsh, so the ground there is a piece of its
// own: a change to the pools then leaves "ground" alone. (The marsh's ragged edge reaches 1.3 r, and
// a pool's hollow some metres beyond its middle.)
const byMarsh = (x, z) => world.marshes.some(m => Math.hypot(x - m.x, z - m.z) < m.r * 1.3 + 8);
const STEP = 7;                                    // not a multiple of the 5 m ground grid, so samples fall all over its cells
const marshGround = [];
for (const m of world.marshes) for (let z = -m.r * 1.3; z <= m.r * 1.3; z += 1.5) for (let x = -m.r * 1.3; x <= m.r * 1.3; x += 1.5) marshGround.push(world.groundAt(m.x + x, m.z + z));

const line = pts => pts.map(p => [p.x, p.z]);
const pieces = {
  hills: world.hills,
  gullies: world.gullies,
  heights: [world.heightRange, ...grid(STEP, world.heightAt)],
  ground: grid(STEP, (x, z) => byMarsh(x, z) ? null : world.groundAt(x, z)),
  'ground in marshes': marshGround,
  start: [world.start, world.startHeading],
  finish: [world.finish],
  beacon: [world.beacon],
  corridors: world.corridors,
  tapes: [...world.stakes, ...world.tapes],
  'lines across': Object.values(world.lines),
  foxes: world.foxes.map(f => ({ x: f.x, z: f.z, code: f.code })),
  'course length': [world.course],
  trails: world.trails.map(t => ({ type: t.type.name, pts: line(t.pts) })),
  streams: world.streams.map(line),
  'stream levels': world.streams.map(s => s.map(p => [p.bed, p.y, p.under, p.ford])),
  crossings: world.crossings,
  marshes: world.marshes,
  pools: world.pools,
  vegetation: grid(STEP, world.vegClass),
  trees: world.trees,
  ferns: world.ferns,
  reeds: world.reeds,
  boulders: world.boulders,
  cabins: world.cabins,
  outbuildings: world.outbuildings,
  footprints: world.blocks,
  stands: world.stands,
  'log stacks': world.logStacks,
  'fence lines': world.fenceLines,
  'fence posts': world.fencePosts,
  'fence rails': world.fenceRails,
  'next rng': [Math.round(next * 1e9)],
};
if (world.circles.length) pieces.circles = world.circles;      // Foxoring's; the other formats have none
// The other data world.js exports: constants, and what is worked out from the pieces above.
const NOT_HASHED = ['BENCH', 'BUILDINGS', 'CHANNEL', 'POOL', 'TRAIL_TYPES', 'GRID', 'EXT', 'GN', 'GN1', 'GH', 'benchCells', 'obstacles'];

// Numbers are rounded to a thousandth (1 mm, for lengths) before they are hashed, so that harmless
// floating-point noise between machines or versions of Node does not count as a change. (A number that
// lies right on the edge between two thousandths can still tip over: with noise around 1e-12 that is
// very unlikely, with 1e-9 it happens to about one number in the whole test.)
const problems = [], hashes = {};
for (const [name, items] of Object.entries(pieces)) {
  let bad = 0;
  const text = JSON.stringify(items, (key, v) => {
    if (typeof v !== 'number') return v === undefined ? 'undefined' : v;
    if (!Number.isFinite(v)) { bad++; return String(v); }
    return Math.round(v * 1000) || 0;              // || 0: no minus zero
  });
  if (bad) problems.push({ rule: 'finite', text: `${bad} NaN or infinite numbers in ${name}` });
  hashes[name] = { count: items.length, hash: createHash('sha256').update(text).digest('hex').slice(0, 16) };
}
const place = p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`;
for (const name of ['start', 'finish', 'beacon', 'foxes']) hashes[name].at = pieces[name].filter(p => typeof p === 'object').map(place).join('  ');   // for people to read

// ── rules every course keeps ──
const { foxes, start, finish, beacon, trailEdge, groundAt } = world;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const onMap = p => Math.abs(p.x) <= HALF && Math.abs(p.z) <= HALF;
const rule = (name, ok, text) => { if (!ok) problems.push({ rule: name, text }); };
rule('as many foxes as the format has', foxes.length === CFG.foxCount && foxes.length === (workerData.lesson ? 3 : workerData.course === 'foxoring' ? 8 : 5), `${foxes.length} foxes`);
rule('start on map', onMap(start), `start at ${place(start)}`);
rule('finish on map', onMap(finish), `finish at ${place(finish)}`);
foxes.forEach((f, i) => {
  rule('foxes on map', onMap(f), `${f.code} at ${place(f)}`);
  const edge = trailEdge(f.x, f.z, 2);
  rule('foxes off trails', edge > 0, `${f.code} stands on a trail, ${(-edge).toFixed(1)} m in from its edge`);
  for (const g of foxes.slice(i + 1)) {            // the generator's own rule, which it may bend on a course too tight to keep it
    const d = dist(f, g);
    rule('foxes apart', d > FORMAT.foxApart, `${f.code} and ${g.code} are ${d.toFixed(1)} m apart, less than ${FORMAT.foxApart} m`);
  }
});
// Classic, IARU part B, 20.3: all transmitters, the finish beacon among them, 400 m apart and 750 m from the start. The generator never bends that (`firm`).
// And 27.3: each is clearly heard at the start on 2 m, by its straight way alone (src/vhfPath.js).
if (FORMAT.firm) {
  const all = [...foxes.map(f => [f.code, f]), ['the beacon', beacon]], heard = heardFrom(start, groundAt, (x, z) => world.vegClass(x, z) > 0, 0);
  all.forEach(([name, p], i) => {
    rule('750 m from the start', dist(p, start) >= 750, `${name} is ${dist(p, start).toFixed(1)} m from the start`);
    rule('heard at the start on 2 m', heard(p.x, p.z), `${name} at ${place(p)} is not clearly heard at the start`);
    for (const [other, q] of all.slice(i + 1)) rule('400 m apart', dist(p, q) >= 400, `${name} and ${other} are ${dist(p, q).toFixed(1)} m apart`);
  });
}
// Foxoring: a circle on the map for each fox, which is in it but never in its middle, and is heard there (CFG.weak); 250 m apart and from the start, as in the rules.
rule('a circle for each fox', world.circles.length === (workerData.course === 'foxoring' ? foxes.length : 0), `${world.circles.length} circles`);
world.circles.forEach((c, i) => {
  const f = foxes[i], d = dist(c, f);
  rule('circles hold their fox', c.code === f.code && d < c.r && d <= 30, `${f.code} is ${d.toFixed(1)} m from the middle of its circle`);
  rule('no fox in the middle of its circle', d > 5, `${f.code} is ${d.toFixed(1)} m from the middle of its circle`);
  rule('circles on map', Math.abs(c.x) + c.r <= HALF && Math.abs(c.z) + c.r <= HALF, `the circle of ${f.code} at ${place(c)} runs off the map`);
  rule('foxes far from the start', dist(f, start) > FORMAT.foxFromStart && dist(f, beacon) > FORMAT.foxFromBeacon, `${f.code} is ${dist(f, start).toFixed(1)} m from the start and ${dist(f, beacon).toFixed(1)} m from the beacon`);
});
// Nothing that was set down before the marsh pools stands in one.
for (const [name, list] of Object.entries({ boulder: world.boulders, fern: world.ferns, fox: foxes, beacon: [beacon], start: [start], finish: [finish] }))
  for (const p of list) rule('nothing in a pool', !world.poolAt(p.x, p.z), `${name} in a pool at ${place(p)}`);
for (const b of world.blocks) for (const s of [-1, 0, 1]) for (const t of [-1, 0, 1]) {      // corners, walls and middle
  const lx = s * b.hw, lz = t * b.hd, x = b.x + lx * b.cos + lz * b.sin, z = b.z - lx * b.sin + lz * b.cos;
  rule('nothing in a pool', !world.poolAt(x, z), `a building or stand in a pool at ${place({ x, z })}`);
}
for (const t of world.trails) for (const p of t.pts) rule('trails outside walls', !world.inBlock(p.x, p.z), `a ${t.type.name} runs through a wall at ${place(p)}`);
for (const t of world.trails) for (const p of t.pts) if (world.cabins.some(c => dist(c, p) < 18)) rule('trails clear of walls', !world.inBlock(p.x, p.z, t.type.half - 0.01), `a ${t.type.name} runs under a wall at ${place(p)}`);
for (const p of world.fencePosts) rule('fences outside walls', !world.inBlock(p.x, p.z), `a fence post in a wall at ${place(p)}`);
world.boulders.forEach((a, i) => { for (const b of world.boulders.slice(i + 1)) rule('boulders apart', dist(a, b) >= a.r + b.r, `two boulders overlap at ${place(a)}`); });
world.boulders.forEach((b, i) => rule('boulders solid', dist(b, world.obstacles[i]) < 1e-9, `what blocks you is not where the boulder at ${place(b)} is`));
// A fence stops at the shore of a pool: no post in the water, and no rail across it.
for (const p of world.fencePosts) rule('fences out of pools', !world.poolAt(p.x, p.z), `a fence post in a pool at ${place(p)}`);
for (const [a, b] of world.fenceRails) for (let t = 1; t < 16; t++) {
  const p = { x: a.x + (b.x - a.x) * t / 16, z: a.z + (b.z - a.z) * t / 16 };
  if (world.poolAt(p.x, p.z)) { rule('fences out of pools', false, `a fence rail over a pool at ${place(p)}`); break; }
}
// The landmarks: what each needs of the land where it stands ("Landmarks" in src/world.js). They come after the older buildings, which are as many as the format has.
{
  const set = world.cabins.slice(CFG.cabinCount), count = kind => world.cabins.filter(c => c.kind === kind).length, local = (c, x, z) => ({ x: c.x + x * Math.cos(c.rot) + z * Math.sin(c.rot), z: c.z - x * Math.sin(c.rot) + z * Math.cos(c.rot) });
  rule('landmarks in number', set.length <= FORMAT.landmarks && (!workerData.lesson || !set.length && !count('hayrack')), `${set.length} landmarks`);
  rule('landmarks in number', count('church') <= 1 && count('tower') <= 1, `${count('church')} churches and ${count('tower')} towers`);
  const outsideOf = (c, p) => { const { w, d } = world.BUILDINGS[c.kind], x = p.x - c.x, z = p.z - c.z; return Math.max(Math.abs(x * Math.cos(c.rot) - z * Math.sin(c.rot)) - w / 2, Math.abs(x * Math.sin(c.rot) + z * Math.cos(c.rot)) - d / 2); };
  for (const c of world.cabins) if (c.kind === 'hayrack') {
    rule('hayracks open', !world.inBlock(c.x, c.z) && world.trails.every(t => t.pts.every(p => outsideOf(c, p) > 0)), `the way through the hayrack at ${place(c)} is shut, or a trail runs in it`);
    const steps = world.trails.find(t => t.from === c.door && !t.to);
    rule('hayracks open', outsideOf(c, steps.pts.at(-1)) >= 0.49, `the last steps to the hayrack at ${place(c)} end ${outsideOf(c, steps.pts.at(-1)).toFixed(2)} m before it`);
  }
  for (const c of set) {
    const at = `the ${c.kind} at ${place(c)}`, { w, d, front, walls } = world.BUILDINGS[c.kind], outside = p => outsideOf(c, p);
    rule('landmarks in place', ['church', 'tower', 'beehouse', 'ruin'].includes(c.kind), `${at} is no landmark`);
    rule('landmarks in place', foxes.every(f => dist(f, c) >= 45) && [start, finish, beacon].every(p => dist(p, c) >= 60) && world.corridorDist(c.x, c.z) >= 25, `${at} is too close to a fox, the start, the finish or a corridor`);
    rule('landmarks in place', world.cabins.every(o => o === c || dist(o, c) >= 70), `${at} is too close to another building`);
    for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2, 0, d / 2]) { const p = local(c, x, z); rule('landmarks dry', world.streamDist(p.x, p.z) > 4 && !world.marshAt(p.x, p.z) && !world.poolAt(p.x, p.z), `${at} stands in water`); }
    rule('landmarks solid', walls.every(([x, z]) => { const p = local(c, x, z); return world.inBlock(p.x, p.z); }), `you can run through the walls of ${at}`);
    rule('no tree in a landmark', world.trees.every(t => outside(t) >= 1.3), `a tree stands in ${at}`);
    rule('nothing in a landmark', world.boulders.every(b => outside(b) > b.r + 1) && world.pools.every(p => outside(p) > Math.max(p.rx, p.rz) + 1), `a boulder or a pool lies in ${at}`);
    if (c.kind === 'ruin') {
      rule('ruins in the forest', world.vegClass(c.x, c.z) === 1 && trailEdge(c.x, c.z, 4) >= 25, `${at} is not in the forest, or ${trailEdge(c.x, c.z, 4).toFixed(1)} m from a trail`);
      rule('ruins in the forest', world.trees.filter(t => dist(t, c) < 25).length >= 8, `no trees round ${at}`);
    } else if (c.kind === 'beehouse') {
      const edge = trailEdge(c.x, c.z, 5), behind = local(c, 0, -7), before = local(c, 0, 12);
      rule('bee houses at a meadow', world.vegClass(c.x, c.z) === 0 && world.vegClass(before.x, before.z) === 0 && world.vegClass(behind.x, behind.z) !== 0, `${at} does not look out of the wood over a meadow`);
      rule('bee houses at a meadow', edge >= 8 && edge <= 40, `${at} is ${edge.toFixed(1)} m from a trail`);
      rule('bee houses at a meadow', Math.cos(c.rot - Math.PI / 8) > 0.5, `${at} looks away from the sun`);
    } else {
      const to = world.trails.find(t => t.to === c.door), steps = world.trails.find(t => t.from === c.door && !t.to), ring = Array.from({ length: 16 }, (_, i) => world.baseAt(c.x + 100 * Math.cos(i * Math.PI / 8), c.z + 100 * Math.sin(i * Math.PI / 8)));
      rule('a trail to the door', to && steps && dist(to.pts.at(-1), local(c, 0, front + 4.5)) < 0.02 && dist(steps.pts.at(-1), local(c, 0, front + 0.5)) < 0.02, `no trail leads to the door of ${at}`);
      if (to) rule('a trail to the door', foxes.every(f => to.pts.every(p => dist(f, p) >= 25)), `the trail to ${at} runs past a fox`);
      if (to) for (let i = 10; i < to.pts.length; i++) rule('a trail to the door', Math.abs(world.baseAt(to.pts[i].x, to.pts[i].z) - world.baseAt(to.pts[i - 10].x, to.pts[i - 10].z)) < 4.6, `the trail to ${at} is too steep at ${place(to.pts[i])}`);
      const up = world.baseAt(c.x, c.z) - ring.reduce((a, b) => a + b) / 16;
      rule('churches and towers on heights', up > 4, `${at} stands only ${up.toFixed(1)} m above the land round it`);
    }
  }
}
// Trees keep clear of what you run on, look for or walk round; and wherever one was added for a stand, you fit between it and the next.
let narrowest = Infinity;
for (const t of world.trees) {
  const at = `a tree at ${place(t)}`, { x, z } = t;
  rule('trees clear', world.vegClass(x, z) !== 0, `${at} on open land, or at the start, the finish or in a corridor`);
  rule('trees clear', trailEdge(x, z) >= 1.6 && world.streamDist(x, z) >= 1.8 && world.corridorDist(x, z) >= 3.5, `${at} on a trail, a stream or a corridor`);
  rule('trees clear', foxes.every(f => dist(f, t) >= 3) && dist(beacon, t) >= 3, `${at} at a flag`);
  if (t.pole === undefined) continue;
  rule('stands clear', !world.poolAt(x, z) && !world.marshAt(x, z) && !world.inBlock(x, z, 0.9) && world.boulders.every(b => dist(b, t) > b.r + 1), `${at} in a marsh, a wall or a boulder`);
  const rock = world.boulders.find(b => dist(b, t) < b.r + world.branchRoom(t, b.r) - 1e-6);
  rule('no low branch in a boulder', !rock, `${at} is too close to the boulder at ${rock && place(rock)}`);
  let own = 0;
  world.eachTreeNear(x, z, o => { if (o.x === x && o.z === z) own = o.data; });
  world.eachTreeNear(x, z, o => { if (o.x !== x || o.z !== z) narrowest = Math.min(narrowest, dist(o, t) - own - o.data); });
}
// Which kind a tree is, hangs on the streams: asked before those have their last lines, the answer could be another than the one it is drawn by, and low boughs would end up in boulders.
for (const [t, kind] of told) rule('a tree stays of its kind', world.speciesOf(t) === kind, `a ${kind} at ${place(t)} is drawn as ${world.speciesOf(t)}`);
rule('room between trunks', narrowest > 0.39, `only ${narrowest.toFixed(2)} m to spare between two trunks, once you are taken off`);
// No branch in a runner's way: over a trail all is free up to over your head, as the trees are drawn (see branches.js). And their low branches are as long as src/world.js takes them to be.
const standing = await treesAsDrawn();
if (standing) {
  for (const { tree, inside, at } of overTrails(world, standing)) rule('no branch in a trail', false, `a ${world.speciesOf(tree)} at ${place(tree)} hangs ${inside.toFixed(2)} m into a trail or a corridor at ${place(at)}`);
  if (workerData.course === 'classic') for (const { kind, shape, now } of await wrongReach(standing, world.shapeOf)) rule('low branches as measured', false, `the ${kind} shape ${shape} has another reach than in GROWTH, src/woods.js: now [${now.join(', ')}]`);
}
// A stream is open water or it runs under a trail; what counts as water to step in is never the dry trail above or beside it.
for (const pts of world.streams) pts.forEach((p, i) => {
  if (!p.under) rule('streams open', groundAt(p.x, p.z) < p.y + 0.1, `the ground is ${(groundAt(p.x, p.z) - p.y).toFixed(2)} m above the water at ${place(p)}`);
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = dist(a, b) || 1;
  for (const s of [-1, -0.5, 0.5, 1]) {
    const x = p.x - (b.z - a.z) / l * s, z = p.z + (b.x - a.x) / l * s;
    if (world.waterAt(x, z) && world.trailTypeAt(x, z)) rule('trails dry', groundAt(x, z) < Math.max(a.y, p.y) + 0.25, `a trail counts as stream at ${place({ x, z })}`);
  }
});
// A stream winds, but it does not go down in steps: sharp turns to one side and the other, point after point.
for (const pts of world.streams) for (let i = 1, side = 0, steps = 0; i < pts.length - 1; i++) {
  const a = pts[i - 1], b = pts[i], c = pts[i + 1], turn = Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z));
  const now = Math.abs(turn) > Math.PI / 4 ? Math.sign(turn) : 0;
  steps = now ? now === -side ? steps + 1 : 1 : 0; side = now;
  rule('streams smooth', steps < 8, `a stream runs in steps at ${place(b)}`);
}
// Where a stream goes under a trail there is a drain, with open water at both its ends.
for (const pts of world.streams) for (let i = 0; i < pts.length; i++) if (pts[i].under) {
  const from = i;
  while (pts[i + 1]?.under) i++;
  rule('streams drained', from > 0 && i < pts.length - 1 && pts.slice(from, i + 1).some(p => world.crossings.some(c => c.kind !== 'ford' && c.x === p.x && c.z === p.z)), `a stream vanishes under a trail at ${place(pts[from])}`);
}
// A stream ends in a pool, off the map, or in the channel of another stream with its water level with that one's; and on its way there the water never rises.
for (const { kind, off, step, at, rises } of streamEnds(world, HALF)) {
  rule('streams end in water', kind !== 'nowhere', `a stream ends nowhere at ${at}, ${off.toFixed(1)} m from the next one`);
  if (kind === 'join') rule('streams end in water', off < 0.3 && Math.abs(step) < 0.01, `a stream ends ${off.toFixed(2)} m from the line of the one it joins and ${step.toFixed(2)} m above its water at ${at}`);
  for (const r of rises) rule('water runs down', false, `the water of a stream rises by ${r.by.toFixed(3)} m at ${r.at}`);
}
// The trails are one net. Each begins, and ends unless it is a dead end, at a place others meet it: a junction, or for a spur the line of the trail it
// branches off. And whoever goes along them comes to all of them.
{
  const toLine = (p, pts) => {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(a.x + dx * f - p.x, a.z + dz * f - p.z));
    }
    return best;
  };
  const NEAR = 0.02, { trails } = world, reached = new Set([trails[0]]);
  for (const t of trails) for (const [p, to] of [[t.pts[0], t.from], [t.pts.at(-1), t.to]]) if (to) {
    const off = to.pts ? toLine(p, to.pts) : dist(p, to);
    rule('trails hang together', off < NEAR, `an end of a ${t.type.name} at ${place(p)} is ${off.toFixed(2)} m off the ${to.pts ? 'trail it branches off' : 'junction it should be at'}`);
  }
  const touch = (a, b) => [a.pts[0], a.pts.at(-1)].some(p => toLine(p, b.pts) < NEAR);
  for (const t of reached) for (const o of trails) if (!reached.has(o) && (touch(t, o) || touch(o, t))) reached.add(o);
  for (const t of trails) rule('trails hang together', reached.has(t), `no trail leads to the ${t.type.name} that starts at ${place(t.pts[0])}`);
}
// The trails as drawn lie on the ground as drawn (see trails.js).
const FLOATS = 0.08, lies = await trailsOffGround(world);
if (lies) rule('no trail floats', Math.abs(lies.off) <= FLOATS, `a trail is ${Math.abs(lies.off).toFixed(2)} m ${lies.off < 0 ? 'under' : 'above'} the ground at ${place(lies)}`);
// A pool's water has thinned out before the ground as drawn comes up through it, or that cuts it off along straight edges.
if (lies) rule('no pool has a cut shore', lies.cut.shows <= 0.2, `the ground cuts off a pool where ${Math.round(100 * lies.cut.shows)} % of its water still shows, at ${place(lies.cut)}`);
// Inside a bend the ground goes over from the height of one arm of the trail to that of the other as a bank, not as a step ("inside a bend" in src/world.js):
// it is measured every 0.1 m across the trail and its banks, where the trail bends tightly, but not in a stream's channel, whose own banks are steeper.
const CLIFF = 0.4, water = world.streams.flat();
for (const { pts, type } of world.trails) for (let i = 4; i < pts.length - 4; i++) {
  const a = pts[i - 1], b = pts[i + 1], p = pts[i], l = dist(a, b) || 1, wide = type.half + 2.4;
  if (dist(pts[i - 4], pts[i + 4]) > 6.5 || water.some(q => dist(p, q) < wide + 4)) continue;
  for (let s = -wide, was = NaN; s <= wide; s += 0.1) {
    const x = p.x - (b.z - a.z) / l * s, z = p.z + (b.x - a.x) / l * s, h = groundAt(x, z);
    rule('no cliff in a bend', !(Math.abs(h - was) > CLIFF), `the ground beside a ${type.name} steps by ${Math.abs(h - was).toFixed(2)} m at ${place({ x, z })}`);
    was = h;
  }
}
// The ground beside a stream, as drawn, is above its water (src/world.js makes room for 8 cm), near a join of two streams too, and so it is round a pool (room for 6 cm).
const BANK = 0.05, RIM = 0.03;
if (lies) for (const { over, at, join } of banksAtJoins(world, lies.groundAsDrawn)) rule('no water over its bank at a join', over >= BANK, `the bank at ${at} is ${over.toFixed(2)} m above the water, near the join at ${join}`);
if (lies) for (const { over, at, water } of lowestBanks(world, lies.groundAsDrawn)) rule('no water over its bank', over >= (water === 'pool' ? RIM : BANK), `the ground at ${at} is ${over.toFixed(2)} m above the water of a ${water}`);
// A drain's mouths are clear of earth: there, and a step out from it, the ground as drawn is down on the stream's bed.
const bedNear = (x, z) => {
  let best = { d: Infinity, bed: 0 };
  for (const pts of world.streams) for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, f = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(a.x + dx * f - x, a.z + dz * f - z);
    if (d < best.d) best = { d, bed: a.bed + (b.bed - a.bed) * f };
  }
  return best.bed;
};
if (lies) for (const c of world.crossings) if (c.kind !== 'ford') for (const m of [c.a, c.b]) if (m) for (const step of [0, 0.2, 0.4]) {
  const x = m.x + m.out[0] * step, z = m.z + m.out[1] * step, high = lies.groundAsDrawn(x, z) - bedNear(x, z);
  rule('no drain is buried', high < 0.1, `the ground is ${high.toFixed(2)} m above the bed at the mouth of the ${c.kind} drain at ${place(m)}`);
}
// The start corridor can be run out of, the finish corridor run through, and nobody is shut in between the tapes (see corridors.js).
for (const text of await corridorsRun(world, CFG)) rule('corridors can be run', false, text);
// New world data must not slip past this test unseen.
const used = new Set([...Object.values(pieces), world.stakes, world.tapes, world.lines, world.start, world.finish, world.beacon, world.startHeading, world.course, world.heightRange, world.trails, world.streams, world.foxes, world.circles]);
for (const [name, v] of Object.entries(world))
  rule('all data covered', typeof v === 'function' || used.has(v) || NOT_HASHED.includes(name), `world.js exports \`${name}\`, which no piece hashes: add it to pieces (or NOT_HASHED) in test/worldCase.js`);

parentPort.postMessage({ hashes, problems });
