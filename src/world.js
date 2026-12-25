// The world as data: terrain, the course, and everything on the map. No rendering here.
// Generation runs once, top to bottom, drawing from the seeded rng, so a seed fixes the course.

import { CFG, HALF, FORMAT, FOX_CODES, FOX_COLORS, rng, noise } from './config.js';

// ───────────────────────── Terrain ─────────────────────────
const smooth = t => t * t * (3 - 2 * t);
export function heightAt(x, z) {
  const base = smooth(noise(x / 340 + 10, z / 340 + 10));            // big landforms: flat floors and tops, steep flanks
  const mid = noise(x / 110 + 50, z / 110 + 50);                     // spurs and re-entrants
  const rough = noise(x / 420 + 300, z / 420 + 310);                 // where the ground is rugged
  const ridge = 1 - Math.abs(2 * noise(x / 150 + 70, z / 150 + 75) - 1);   // sharp crests, only in rugged parts
  return CFG.relief * (0.68 * base + 0.16 * mid + 0.22 * rough * rough * ridge * ridge)
    + 3 * noise(x / 28 + 90, z / 28 + 90);
}
export const slopeAt = (x, z) =>
  Math.hypot(heightAt(x + 3, z) - heightAt(x - 3, z), heightAt(x, z + 3) - heightAt(x, z - 3)) / 6;

// The ground mesh is a 5 m grid. groundAt() returns the exact height of that mesh, so the runner,
// trails and objects sit on it without floating or sinking.
export const GRID = 5, EXT = HALF + 150, GN = Math.round(2 * EXT / GRID), GN1 = GN + 1;
export const GH = new Float32Array(GN1 * GN1);
let hMin = Infinity, hMax = -Infinity;
for (let iz = 0; iz < GN1; iz++) for (let ix = 0; ix < GN1; ix++) {
  const x = -EXT + ix * GRID, z = -EXT + iz * GRID, h = heightAt(x, z);
  GH[ix + GN1 * iz] = h;
  if (Math.abs(x) <= HALF && Math.abs(z) <= HALF) { hMin = Math.min(hMin, h); hMax = Math.max(hMax, h); }
}
export const heightRange = { min: hMin, max: hMax };
export function groundAt(x, z) {
  const gx = Math.max(0, Math.min(GN - 1e-6, (x + EXT) / GRID)), gz = Math.max(0, Math.min(GN - 1e-6, (z + EXT) / GRID));
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz, i = ix + GN1 * iz;
  const ha = GH[i], hd = GH[i + 1], hb = GH[i + GN1], hc = GH[i + GN1 + 1];
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}

// ───────────────────────── Helpers ─────────────────────────
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const inside = (v, margin = 15) => Math.max(-HALF + margin, Math.min(HALF - margin, v));

// Rejection sampling. `k` is 1 for the first 1500 tries and then shrinks towards 0, so a rule only
// bends when the course is too tight to keep it.
function pick(ok, span = HALF - 60) {
  let p;
  for (let i = 0; i < 4000; i++) {
    p = { x: (rng() * 2 - 1) * span, z: (rng() * 2 - 1) * span };
    if (ok(p, Math.min(1, 1.6 * (1 - i / 4000)))) break;
  }
  return p;
}

// Points in a grid of cells, for "how far is the nearest trail / stream / fence / tree" queries.
class PointIndex {
  constructor(cell = 10) { this.cell = cell; this.cells = new Map(); this.last = null; }
  key(cx, cz) { return (cx + 500) * 1000 + (cz + 500); }
  add(x, z, data) {
    const k = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, c = []);
    c.push({ x, z, data });
  }
  each(x, z, reach, fn) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++)
      this.cells.get(this.key(cx + dx, cz + dz))?.forEach(fn);
  }
  // Distance to the nearest point, exact up to reach × cell (Infinity beyond). `pad(data)` is
  // subtracted, e.g. a trail's half-width. The winner's data is left in `last`.
  dist(x, z, reach = 1, pad = null) {
    let best = Infinity;
    this.last = null;
    this.each(x, z, reach, p => {
      const d = Math.hypot(p.x - x, p.z - z) - (pad ? pad(p.data) : 0);
      if (d < best) { best = d; this.last = p.data; }
    });
    return best;
  }
}

// ───────────────────────── Start, finish, cabins ─────────────────────────
// You leave the start line along a taped corridor heading north. The finish beacon stands where
// the finish corridor begins; the corridor leads from it to the finish line, where time is taken.
export const start = { x: 0, z: HALF - 100 };
export const finish = pick((p, k) => dist(p, start) > 0.55 * CFG.worldSize * k && slopeAt(p.x, p.z) < 0.22 / k);
export const beacon = (() => {                   // on the side of the finish that faces the forest, on gentle ground
  const inward = Math.atan2(-finish.x, -finish.z);
  let best = null;
  for (let i = 0; i < 12; i++) {
    const a = inward + (rng() - 0.5) * 1.6;
    const p = { x: finish.x + Math.sin(a) * CFG.finishCorridor, z: finish.z + Math.cos(a) * CFG.finishCorridor };
    const cost = slopeAt(p.x, p.z) + (Math.max(Math.abs(p.x), Math.abs(p.z)) > HALF - 30 ? 9 : 0);
    if (!best || cost < best.cost) best = { ...p, cost };
  }
  return { x: best.x, z: best.z };
})();
export const corridors = [[start, { x: start.x, z: start.z - CFG.startCorridor }], [beacon, finish]];
export function corridorDist(x, z) {             // distance to the centre line of the nearer corridor
  let best = Infinity;
  for (const [a, b] of corridors) {
    const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
}
const courseMarks = [start, finish, beacon];
const clearOf = (p, d) => courseMarks.every(m => dist(p, m) > d);
export const cabins = [];
for (let i = 0; i < CFG.cabinCount; i++) {
  const c = pick((p, k) => clearOf(p, 120 * k) && corridorDist(p.x, p.z) > 30
    && cabins.every(o => dist(p, o) > 170 * k) && slopeAt(p.x, p.z) < 0.1 / k);
  c.rot = rng() * Math.PI * 2;
  c.door = { x: c.x + Math.sin(c.rot) * 7, z: c.z + Math.cos(c.rot) * 7 };
  cabins.push(c);
}

// ───────────────────────── Streams and marshes ─────────────────────────
// A stream starts high and follows the fall line, with a little meander, until it leaves the map,
// joins another stream, or pools in a hollow. Where it pools there is a marsh.
export const streams = [];       // each: points about 1.5 m apart, running downhill
export const marshes = [];       // blobs { x, z, r }
const streamIndex = new PointIndex(10);
function traceStream(src, id) {
  const pts = [{ x: src.x, z: src.z }];
  let x = src.x, z = src.z, dx = 0, dz = 0, low = heightAt(x, z), stall = 0, pooled = false;
  for (let i = 0; i < 800; i++) {
    const gx = heightAt(x + 2, z) - heightAt(x - 2, z), gz = heightAt(x, z + 2) - heightAt(x, z - 2), g = Math.hypot(gx, gz) || 1e-6;
    const wob = (noise(i / 9 + id * 31.7, id * 7.7) - 0.5) * 0.9, c = Math.cos(wob), s = Math.sin(wob);
    dx = dx * 0.55 + (-gx * c + gz * s) / g * 0.45;
    dz = dz * 0.55 + (-gx * s - gz * c) / g * 0.45;
    const l = Math.hypot(dx, dz) || 1;
    x += dx / l * 1.5; z += dz / l * 1.5;
    if (Math.abs(x) > HALF + 30 || Math.abs(z) > HALF + 30) break;
    const h = heightAt(x, z);
    if (h < low - 0.02) { low = h; stall = 0; } else if (++stall > 14) { pooled = true; break; }
    pts.push({ x, z });
    if (streamIndex.dist(x, z) < 3) break;                           // joined another stream
  }
  if (pooled) pts.length = Math.max(1, pts.length - 14);             // drop the wandering tail
  return { pts, pooled };
}
for (let tries = 0; streams.length < CFG.streamCount && tries < 40; tries++) {
  const src = pick((p, k) => heightAt(p.x, p.z) > hMin + (hMax - hMin) * 0.55 * k
    && streams.every(s => dist(p, s[0]) > 160 * k) && dist(p, start) > 40, HALF - 30);
  const { pts, pooled } = traceStream(src, tries);
  if (pts.length < 50) continue;                                     // under 75 m: not worth a line on the map
  if (pts.some(p => !clearOf(p, 25) || cabins.some(c => dist(p, c) < 10))) continue;
  streams.push(pts);
  for (const p of pts) streamIndex.add(p.x, p.z, null);
  const e = pts[pts.length - 1];
  if (pooled && clearOf(e, 45) && cabins.every(c => dist(e, c) > 45))
    marshes.push({ x: e.x, z: e.z, r: 14 + rng() * 16 });
}
for (let i = 0; i < CFG.extraMarshes; i++) {                         // plus a few on flat, low ground
  const m = pick((p, k) => slopeAt(p.x, p.z) < 0.06 / k && heightAt(p.x, p.z) < hMin + (hMax - hMin) * (1 - 0.6 * k)
    && marshes.every(o => dist(p, o) > 110 * k) && clearOf(p, 45) && cabins.every(c => dist(p, c) > 40));
  m.r = 16 + rng() * 16;
  marshes.push(m);
}
export const streamDist = (x, z) => streamIndex.dist(x, z);
export function marshAt(x, z) {
  for (const m of marshes) {
    const d = Math.hypot(x - m.x, z - m.z);
    if (d < m.r * 1.3 && d < m.r * (0.7 + 0.6 * noise(x / 16 + 7, z / 16 + 3))) return true;   // ragged edge
  }
  return false;
}

// ───────────────────────── Trails ─────────────────────────
// A minimum spanning tree over the nodes, extra links for loops, and dead-end spurs.
// Three sizes, as on an orienteering map: forest road, path and small path.
export const TRAIL_TYPES = [
  { name: 'road',       half: 1.8,  speed: 1.25, color: 0xa39071, dash: [],      line: 5.5 },
  { name: 'path',       half: 0.8,  speed: 1.15, color: 0x8f7650, dash: [13, 6], line: 3.5 },
  { name: 'small path', half: 0.38, speed: 1.07, color: 0x7b6a4a, dash: [5, 5],  line: 2.2 },
];
const majorCount = 2 + cabins.length;            // start, finish and the cabin doors
const trailNodes = [start, finish, ...cabins.map(c => c.door)];
for (let i = 0; i < CFG.junctionCount; i++)
  trailNodes.push(pick((p, k) => trailNodes.every(n => dist(p, n) > 110 * k)));
const trailEdges = [];
{
  const inTree = new Set([0]);
  while (inTree.size < trailNodes.length) {
    let best = null;
    for (const a of inTree) for (let b = 0; b < trailNodes.length; b++) {
      if (inTree.has(b)) continue;
      const d = dist(trailNodes[a], trailNodes[b]);
      if (!best || d < best.d) best = { a, b, d };
    }
    inTree.add(best.b); trailEdges.push(best);
  }
  // forest roads: the tree route between the first two cabins, and on a big map the next two as well
  const adj = trailNodes.map(() => []);
  for (const e of trailEdges) { adj[e.a].push([e.b, e]); adj[e.b].push([e.a, e]); }
  const route = (from, to, seen = new Set([from])) => {
    if (from === to) return [];
    for (const [next, e] of adj[from]) {
      if (seen.has(next)) continue;
      seen.add(next);
      const rest = route(next, to, seen);
      if (rest) return [e, ...rest];
    }
    return null;
  };
  const road = new Set([...(cabins.length > 1 ? route(2, 3) : []), ...(cabins.length > 3 ? route(4, 5) : [])]);
  for (const e of trailEdges)
    e.type = road.has(e) ? 0 : (e.a < majorCount || e.b < majorCount || rng() < 0.45) ? 1 : 2;
  const extra = [];
  for (let a = 0; a < trailNodes.length; a++) for (let b = a + 1; b < trailNodes.length; b++) {
    if (trailEdges.some(e => (e.a === a && e.b === b) || (e.a === b && e.b === a))) continue;
    extra.push({ a, b, d: dist(trailNodes[a], trailNodes[b]), type: rng() < 0.4 ? 1 : 2 });
  }
  extra.sort((p, q) => p.d - q.d);
  trailEdges.push(...extra.slice(0, CFG.extraLinks));
}
function wobblyPath(a, b, id) {                  // points every metre, bending away from the straight line
  const len = Math.max(1, dist(a, b)), n = Math.max(2, Math.round(len));
  const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len, amp = Math.min(38, len * 0.15), pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = (noise(t * len / 70 + id * 17.3, id * 5.1 + 0.5) - 0.5) * 2 * amp * Math.sin(Math.PI * t);
    pts.push({ x: a.x + (b.x - a.x) * t + nx * w, z: a.z + (b.z - a.z) * t + nz * w });
  }
  return pts;
}
export const trails = trailEdges.map((e, id) => ({ type: TRAIL_TYPES[e.type], pts: wobblyPath(trailNodes[e.a], trailNodes[e.b], id) }));
for (let i = 0; i < CFG.spurCount; i++) {        // dead-end small paths branching off the network
  const from = trails[Math.floor(rng() * trails.length)].pts;
  const a = from[Math.floor(rng() * from.length)], ang = rng() * Math.PI * 2, len = 50 + rng() * 110;
  trails.push({ type: TRAIL_TYPES[2], pts: wobblyPath(a, { x: inside(a.x + Math.cos(ang) * len), z: inside(a.z + Math.sin(ang) * len) }, 100 + i) });
}
const trailIndex = new PointIndex(10);
for (const { pts, type } of trails) for (const p of pts) trailIndex.add(p.x, p.z, type);
const halfWidth = type => type.half;
// Distance to the edge of the nearest trail (negative = on it).
export const trailEdge = (x, z, reach = 1) => trailIndex.dist(x, z, reach, halfWidth);
// The trail you are standing on, or null.
export const trailTypeAt = (x, z) => trailIndex.dist(x, z, 1, halfWidth) < 0.45 ? trailIndex.last : null;

// ───────────────────────── Vegetation ─────────────────────────
// 0 = open land, 1 = forest, 2 = thicket
export function vegClass(x, z) {
  if (Math.hypot(x - start.x, z - start.z) < 12 || Math.hypot(x - finish.x, z - finish.z) < 12) return 0;
  if (corridorDist(x, z) < 4 || Math.hypot(x - beacon.x, z - beacon.z) < 8) return 0;   // corridors are mown strips
  for (const c of cabins) if (Math.hypot(x - c.x, z - c.z) < 17) return 0;
  const v = noise(x / 120 + 200, z / 120 + 300) * 0.75 + noise(x / 45 + 400, z / 45 + 500) * 0.25;
  return v < 0.33 ? 0 : v > 0.67 ? 2 : 1;
}
// Fern patches: knee-high undergrowth in the forest that slows you a little.
export const fernNoise = (x, z) => noise(x / 60 + 700, z / 60 + 800) > 0.7;
export const fernAt = (x, z) => fernNoise(x, z) && vegClass(x, z) === 1 && !marshAt(x, z);

// ───────────────────────── Fences ─────────────────────────
// Straight runs with one corner. They break where a trail or stream passes, and you can climb them.
export const fenceLines = [];    // runs of points 1 m apart, for the map and for distance queries
export const fencePosts = [];    // { x, z }
export const fenceRails = [];    // [postA, postB]
const fenceIndex = new PointIndex(10);
for (let i = 0; i < CFG.fenceCount; i++) {
  const a = pick((p, k) => vegClass(p.x, p.z) !== 2 && dist(p, start) > 30 && dist(p, finish) > 30
    && cabins.every(c => dist(p, c) > 25) && fenceLines.every(l => dist(p, l[0]) > 150 * k), HALF - 40);
  const ang = rng() * Math.PI * 2, bend = (rng() < 0.5 ? 1 : -1) * (0.9 + rng() * 0.7), l1 = 50 + rng() * 90, l2 = 40 + rng() * 80;
  const b = { x: inside(a.x + Math.cos(ang) * l1, 10), z: inside(a.z + Math.sin(ang) * l1, 10) };
  const c = { x: inside(b.x + Math.cos(ang + bend) * l2, 10), z: inside(b.z + Math.sin(ang + bend) * l2, 10) };
  let run = [];
  const flush = () => {
    if (run.length > 4) {
      fenceLines.push(run);
      let prev = null;
      run.forEach((p, j) => {
        fenceIndex.add(p.x, p.z, null);
        if (j % 3 && j !== run.length - 1) return;
        fencePosts.push(p);
        if (prev) fenceRails.push([prev, p]);
        prev = p;
      });
    }
    run = [];
  };
  for (const [p, q] of [[a, b], [b, c]]) {
    const n = Math.max(1, Math.round(dist(p, q)));
    for (let j = 0; j < n; j++) {
      const x = p.x + (q.x - p.x) * j / n, z = p.z + (q.z - p.z) * j / n;
      if (trailEdge(x, z) < 2 || streamDist(x, z) < 2 || corridorDist(x, z) < 5 || cabins.some(cb => Math.hypot(x - cb.x, z - cb.z) < 7)) flush();
      else run.push({ x, z });
    }
  }
  flush();
}
export const fenceDist = (x, z) => fenceIndex.dist(x, z);

// ───────────────────────── Foxes and boulders ─────────────────────────
export const foxes = [];
while (foxes.length < CFG.foxCount) {
  // course-setting rules: far enough from the start, the beacon, the finish and each other; and
  // hidden, so not beside a trail or a cabin, and not standing in water
  const p = pick((q, k) => dist(q, start) > FORMAT.foxFromStart * k && dist(q, beacon) > FORMAT.foxFromBeacon * k
    && dist(q, finish) > FORMAT.foxFromBeacon * k && foxes.every(f => dist(q, f) > FORMAT.foxApart * k)
    && trailEdge(q.x, q.z, 2) > 15 * k && cabins.every(c => dist(q, c) > 40 * k)
    && streamDist(q.x, q.z) > 5 && fenceDist(q.x, q.z) > 5 && !marshAt(q.x, q.z));
  foxes.push({ ...p, found: false, code: FOX_CODES[foxes.length], color: FOX_COLORS[foxes.length] });
}
export const boulders = [];
for (let i = 0; i < CFG.boulderCount; i++) {
  const b = pick(q => trailEdge(q.x, q.z) > 4 && cabins.every(c => dist(q, c) > 12) && clearOf(q, 10) && corridorDist(q.x, q.z) > 5
    && foxes.every(f => dist(q, f) > 6) && streamDist(q.x, q.z) > 4 && fenceDist(q.x, q.z) > 3, HALF - 20);
  b.r = 0.9 + rng() * 1.5;
  boulders.push(b);
}
// things you cannot run through: cabins and boulders (trees are handled by their own index)
export const obstacles = [...cabins.map(c => ({ x: c.x, z: c.z, r: 4.4 })), ...boulders.map(b => ({ x: b.x, z: b.z, r: b.r * 0.95 }))];

// ───────────────────────── Plants ─────────────────────────
// Forest is open under the canopy; thickets are dense young growth that only slows you.
export const trees = [];         // { x, z, k (size), cls, rot, hue, sat, lit }
const treeIndex = new PointIndex(4);
for (let i = 0, ext = HALF + 130, n = Math.round(CFG.treeDensity * 4 * ext * ext); i < n; i++) {
  const x = (rng() * 2 - 1) * ext, z = (rng() * 2 - 1) * ext, cls = vegClass(x, z), roll = rng();
  if (cls === 0 || (cls === 1 && roll > 0.32)) continue;
  if (marshAt(x, z) && rng() > 0.1) continue;
  if (trailEdge(x, z) < 1.6 || streamDist(x, z) < 2 || fenceDist(x, z) < 1 || corridorDist(x, z) < 3.5 || foxes.some(f => Math.hypot(x - f.x, z - f.z) < 3)) continue;
  if (obstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.r + 1.5)) continue;
  const k = cls === 2 ? 0.38 + rng() * 0.34 : 0.75 + rng() * 0.8;
  trees.push({ x, z, k, cls, rot: rng() * 6.283, hue: rng(), sat: rng(), lit: rng() });
  if (cls === 1) treeIndex.add(x, z, 0.24 * k + 0.3);                // full-grown trunks block; radius includes you
}
// Calls fn({ x, z, data: radius }) for every full-grown tree close to (x, z).
export const eachTreeNear = (x, z, fn) => treeIndex.each(x, z, 1, fn);

export const ferns = [];         // { x, z, k, rot }, on a jittered grid so a patch reads as a patch
for (let gz = -HALF - 40; gz < HALF + 40; gz += 1.7) for (let gx = -HALF - 40; gx < HALF + 40; gx += 1.7) {
  if (!fernNoise(gx, gz)) continue;
  const x = gx + (rng() - 0.5) * 1.6, z = gz + (rng() - 0.5) * 1.6;
  if (!fernAt(x, z) || trailEdge(x, z) < 0.6 || streamDist(x, z) < 1) continue;
  ferns.push({ x, z, k: 0.7 + rng() * 0.8, rot: rng() * 6.283 });
}
export const reeds = [];         // { x, z, k } tufts standing in the marshes
for (const m of marshes) for (let i = 0, n = Math.round(m.r * m.r * 0.6); i < n; i++) {
  const a = rng() * 6.283, d = Math.sqrt(rng()) * m.r * 1.3, x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d;
  if (marshAt(x, z) && trailEdge(x, z) > 0.5) reeds.push({ x, z, k: 0.6 + rng() * 0.8 });
}

// ───────────────────────── The course as set ─────────────────────────
// The shortest way round: out of the start corridor, every fox in the best order, the beacon, and
// down the finish corridor. The time limit follows from it.
export const course = (() => {
  let best = Infinity;
  const visit = (at, left, len) => {
    if (!left.length) { best = Math.min(best, len + dist(at, beacon)); return; }
    left.forEach((f, i) => visit(f, left.filter((_, j) => j !== i), len + dist(at, f)));
  };
  visit(corridors[0][1], foxes, CFG.startCorridor);
  const length = best + CFG.finishCorridor;
  return { length, limitMin: Math.max(15, Math.ceil(length / CFG.limitPace / 300) * 5) };
})();

// ───────────────────────── Stream channels ─────────────────────────
// Streams run in a shallow channel: lower the ground grid near them. Done last, so nothing above
// (which all works from heightAt) is affected; groundAt() and the mesh pick the channel up.
{
  const cut = new Float32Array(GH.length);
  for (const pts of streams) for (let i = 0; i < pts.length; i += 2) {
    const p = pts[i], ix0 = Math.round((p.x + EXT) / GRID), iz0 = Math.round((p.z + EXT) / GRID);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const ix = ix0 + dx, iz = iz0 + dz;
      if (ix < 0 || iz < 0 || ix > GN || iz > GN) continue;
      const d = Math.hypot(-EXT + ix * GRID - p.x, -EXT + iz * GRID - p.z), j = ix + GN1 * iz;
      cut[j] = Math.max(cut[j], 0.7 * Math.max(0, 1 - d / 6));
    }
  }
  for (let i = 0; i < GH.length; i++) GH[i] -= cut[i];
}
