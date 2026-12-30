// The world as data: terrain, the course, and everything on the map. No rendering here.
// Generation runs once, top to bottom, drawing from the seeded rng, so a seed fixes the course.

/** @import { Place, Round, Hill, Gully, Cabin, Stream, TrailType, Trail, Corridor, Tape, Lines, Block, Outbuilding, HuntingStand, LogStack, Fox, Circle, Tree, Fern, Reed, Pool, Crossing } from './types' */
import { CFG, HALF, EXT, FORMAT, FOX_CODES, FOX_COLORS, rng, noise, steadyNoise, lap, seed, mulberry32 } from './config.js';
import { crosses, stakeBeside, mouthAt } from './corridors.js';
import { heardFrom } from './vhfPath.js';
import { woodsOf, stanceOf, GROWTH, LOW_UP, SUNK } from './woods.js';

// ───────────────────────── Terrain ─────────────────────────
// The land is made of forms of several sizes, one laid on the other (heightAt; how high each is, is in CFG): the lie
// of the land, valleys with broad heights between them, each height with a crest that winds along it, spurs,
// re-entrants, knolls and saddles on their sides, and steps here and there. The large forms are longer one way than the
// other: that way is the land's grain, and each course has its own. The floors of the valleys and some quiet patches stay gentle, for meadows, marshes and buildings.
// The few real hills are separate things set down on it, steep enough that it pays to run round them (and the trails
// do): each a crooked ridge with a second, lower top, and spurs to its sides with re-entrants between them; gullies are cut into it. Bigger hills stand beyond the map as a backdrop.
const smooth = t => t * t * (3 - 2 * t), clamp01 = v => Math.max(0, Math.min(1, v));
const VALLEYS = 385, RISE = 660, STEP = 9;   // metres: about how far apart the valleys are across the grain, how far it is there from the land's bottom to its top, and how high a hillside's steps
/** @type {Hill[]} */ export const hills = [];         // { x, z, r, h, long, turn, limbs, nicks, far }: a hill whose highest top is at x, z and h metres high; r metres is about how far its flanks run out, and how long its ridges are goes by r and `long`. `limbs`, `nicks` and `far`: see below
/** @type {Gully[]} */ export const gullies = [];       // { ax, az, bx, bz, w, depth }: a trench from a to b, w metres from its bed to its rim
{
  const hill = (x, z, r, turn = rng() * Math.PI) => ({ x, z, r, h: r * (0.19 + rng() * 0.1), long: 1.1 + rng() * 0.25, turn });
  const apart = (p, gap) => hills.every(o => Math.hypot(p.x - o.x, p.z - o.z) > p.r + o.r + gap);
  for (let i = 0; i < CFG.hillCount; i++) for (let tries = 0; tries < 80; tries++) {          // on the map, clear of the start
    const p = hill((rng() * 2 - 1) * (HALF - 90), (rng() * 2 - 1) * (HALF - 90), (60 + rng() * 55) * (HALF < 500 ? 0.75 : 1));   // smaller on a small map
    if (Math.hypot(p.x, p.z - (HALF - 100)) < p.r + 110 || !apart(p, 60)) continue;
    hills.push(p);
    break;
  }
  for (let i = 0; i < 7; i++) for (let tries = 0; tries < 80; tries++) {                       // beyond it
    const p = hill((rng() * 2 - 1) * (HALF + 600), (rng() * 2 - 1) * (HALF + 600), 130 + rng() * 110);
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF + p.r * 1.2 + 30 || !apart(p, 20)) continue;
    hills.push(p);
    break;
  }
  for (let i = 0; i < CFG.gullyCount; i++) {
    const x = (rng() * 2 - 1) * (HALF - 140), z = (rng() * 2 - 1) * (HALF - 220), a = rng() * 6.283, l = 150 + rng() * 170;
    gullies.push({ ax: x, az: z, bx: x + Math.cos(a) * l, bz: z + Math.sin(a) * l, w: 20 + rng() * 10, depth: 5 + rng() * 5 });
  }
}
// Each form has a noise of its own that remembers its last cell: mostly the next question is about a place close by.
const foldX = steadyNoise(), foldZ = steadyNoise(), bendX = steadyNoise(), bendZ = steadyNoise(), valley = steadyNoise(), quiet = steadyNoise(), lie = steadyNoise(), rolling = steadyNoise(), spur = steadyNoise(), knoll = steadyNoise(), bump = steadyNoise(), stepped = steadyNoise(), swayX = steadyNoise(), swayZ = steadyNoise(), crest = steadyNoise();
// The grain of the land, from a random source of its own: the way it runs, and where the slow noises begin. A noise has its
// highest and lowest places on the corners of a square net, where they are round: unmoved, every course would have its
// domes at the same places, in rows. The spurs' net is turned with it too: askew to the valleys' it gave more round knolls.
const grain = (() => { const own = mulberry32(seed ^ 0x47726169), a = own() * Math.PI; return { cos: Math.cos(a), sin: Math.sin(a), u: own(), v: own() }; })();
// How high above the valleys the land is here, 0 on their floors and up to 1 on the broad heights between them. (bx, bz) is
// how far heightAt() has moved the place aside. The valleys wind along where a slow noise passes through its middle, and
// that noise is moved aside once more, by a slower one, and drawn out along the grain. A crest winds over the heights in the same way; away from it they fall off.
function broadAt(x, z, bx, bz) {
  const px = x + bx + (swayX(x / 290 + 160, z / 290 + 165) - 0.5) * CFG.sway, pz = z + bz + (swayZ(x / 290 + 170, z / 290 + 175) - 0.5) * CFG.sway;
  const u = (px * grain.cos + pz * grain.sin) / CFG.grain, v = pz * grain.cos - px * grain.sin;
  const side = smooth(Math.min(1, Math.abs(2 * valley(u / VALLEYS + 30 + grain.u, v / VALLEYS + 30 + grain.v) - 1) / 0.7));
  return side * (1 - CFG.crests * Math.abs(2 * crest((x + bx * 1.5) / 190 + 180, (z + bz * 1.5) / 190 + 185) - 1));
}
// The shape of each hill, from a random source of its own. A hill is not one dome but the ridges it is made of (`limbs`), as real hills
// are, with the re-entrants left open between them: a crooked main ridge from the top over a saddle to a second, lower top and on down
// to the foot, a ridge the other way, and spurs to the sides, no two alike. The main ridge sets out towards the highest land near by, so that a hill is
// tied to it by a saddle where there is any. A limb is a straight piece from a to b: [ax, az, bx - ax, bz - az, 1 / its length squared, how high its crest is at a (1 is the
// hill's top), how much higher at b, how wide it is at a, how much wider at b, `lean`: how much wider its flank is on the one side than on the other].
// `nicks`: re-entrants that reach right up to a top, so that the level lines round it are drawn in and do not lie in one another like a target: { x, z: the top; cx, cz: the way
// down; w: half its width; full: how far down it is as deep as it gets; deep: how deep, as a share of the height there }. Two at each top, in the widest gaps between its limbs.
// `far`: beyond this there is nothing of the hill, squared.
const tops = [];                 // a circle round each top, for what keeps off the hills
{
  const own = mulberry32(seed ^ 0x48696c6c), some = (from, to) => from + own() * (to - from);
  for (const k of hills) {
    let way = 0, most = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = k.turn + i / 12 * 6.283, up = broadAt(k.x + Math.cos(a) * k.r * 2.2, k.z + Math.sin(a) * k.r * 2.2, 0, 0);
      if (up > most) { most = up; way = a; }
    }
    const { r } = k, limbs = k.limbs = [], hand = own() < 0.5 ? -1 : 1, lean = hand * some(0.12, 0.3);
    const at = (p, a, d) => ({ x: p.x + Math.cos(a) * d * r * k.long, z: p.z + Math.sin(a) * d * r * k.long });
    const limb = (a, b, ca, cb, wa, wb, tilt = 0) => limbs.push([a.x, a.z, b.x - a.x, b.z - a.z, 1 / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2), ca, cb - ca, wa * r, (wb - wa) * r, tilt]);
    const top = { x: 0, z: 0 }, low = some(0.65, 0.9), dip = low * some(0.78, 0.95), wide = some(0.76, 0.9), bend = hand * some(0.25, 0.6);
    const saddle = at(top, way + bend, some(0.5, 0.63)), second = at(saddle, way - bend * some(0.5, 1), some(0.45, 0.63)), end = at(second, way + some(-0.7, 0.7), some(0.8, 1.17));
    const back = way + Math.PI + some(-0.6, 0.6), shoulder = at(top, back, some(0.63, 0.9)), level = some(0.78, 0.92), foot = at(shoulder, back + hand * some(0.3, 0.8), some(0.8, 1.08));
    limb(top, saddle, 1, dip, wide, wide * 0.8, lean); limb(saddle, second, dip, low, wide * 0.8, wide * 0.8, lean); limb(second, end, low, 0, wide * 0.8, 0.48, lean);
    limb(top, shoulder, 1, level, wide, wide * 0.75, -lean); limb(shoulder, foot, level, 0, wide * 0.75, 0.48, -lean);
    // the spurs: from the top to either side, and one from the second top
    const arm = (from, a, high, long) => limb(from, at(from, a, long), high, 0, some(0.57, 0.71), 0.38);
    arm(top, way + hand * some(1.35, 1.9), some(0.7, 0.85), some(1.17, 1.53)); arm(top, way - hand * some(1.2, 2), some(0.65, 0.85), some(1.08, 1.44));
    arm(second, way + (own() < 0.5 ? -1 : 1) * some(1, 1.7), low * some(0.7, 0.85), some(0.8, 1.17));
    const nicks = k.nicks = [], TURN = 2 * Math.PI;
    for (const p of [top, second]) {
      const ways = [];
      for (const [ax, az, dx, dz] of limbs) if (Math.hypot(ax - p.x, az - p.z) < 1) ways.push(Math.atan2(dz, dx)); else if (Math.hypot(ax + dx - p.x, az + dz - p.z) < 1) ways.push(Math.atan2(-dz, -dx));
      ways.sort((a, b) => a - b);
      const gaps = ways.map((a, i) => ({ a, wide: (ways[i + 1] ?? ways[0] + TURN) - a })).sort((a, b) => b.wide - a.wide);
      for (const g of gaps.slice(0, 2)) { const a = g.a + g.wide * some(0.4, 0.6); nicks.push({ x: p.x, z: p.z, cx: Math.cos(a), cz: Math.sin(a), w: r * some(0.255, 0.345), full: r * 0.25, deep: CFG.nicks * some(0.85, 1.15) }); }
    }
    let far = 0;
    for (const [ax, az, dx, dz, , , , wa, wb, tilt] of limbs) far = Math.max(far, Math.max(Math.hypot(ax, az), Math.hypot(ax + dx, az + dz)) + Math.max(wa, wa + wb) * (1 + Math.abs(tilt)));
    k.fold = Math.min(1, r / 90);
    k.far = (far + CFG.hillFolds * 0.71) ** 2;
    tops.push(k, { x: k.x + second.x, z: k.z + second.z, r: r * low });
  }
}
const RIDGE = 5;                 // so many of the limbs, the first, are the main ridge
// How far up the hill `k` a place is, (px, pz) metres from its top: 0 at its foot and beyond, some 1 on the top. Along the main ridge the highest limb counts;
// where a spur leaves it the two run into each other without a crease. (Rounding off the main ridge too would raise a cone at each of its corners.)
function upHill(k, px, pz) {
  let ridge = 0, sum = 0;
  for (let i = 0; i < k.limbs.length; i++) {
    const l = k.limbs[i], x = px - l[0], z = pz - l[1], s = Math.max(0, Math.min(1, (x * l[2] + z * l[3]) * l[4])), ox = x - l[2] * s, oz = z - l[3] * s, d2 = ox * ox + oz * oz;
    let wide = l[7] + l[8] * s;
    if (l[9]) wide *= 1 + l[9] * (l[2] * z - l[3] * x) * Math.sqrt(l[4] / (d2 + 25));
    const q = 1 - d2 / (wide * wide);
    if (q <= 0) continue;
    const t = q * q * (l[5] + l[6] * smooth(s));
    if (i < RIDGE) ridge = Math.max(ridge, t); else sum += t * t * t * t;
  }
  let up = sum > 0 ? Math.sqrt(Math.sqrt(sum + ridge * ridge * ridge * ridge)) : ridge;
  if (up > 0) for (let i = 0; i < k.nicks.length; i++) {
    const n = k.nicks[i], x = px - n.x, z = pz - n.z, s = x * n.cx + z * n.cz, o = (x * n.cz - z * n.cx) / n.w;
    if (s > 0 && o * o < 1) up *= 1 - n.deep * (1 - o * o) * (1 - o * o) * smooth(Math.min(1, s / n.full));
  }
  return up;
}
// Is this point on a hill, on either of its tops? `margin` widens (or narrows) the hills.
export const onHill = (p, margin = 1) => tops.some(k => Math.hypot(p.x - k.x, p.z - k.z) < k.r * margin);
// The start lies about as high as the land there does, but neither on a valley's floor nor on a height.
const upAtStart = Math.max(0.25, Math.min(0.75, broadAt(0, HALF - 100, 0, 0)));
// Re-entrants up to the round tops of the broad heights, and ways out of round hollows (cutDraws(), below): { x, z, cx, cz: from where, and which way; w: half its width; full, len: metres to
// where it is deepest and to its end; deep }. `drawsBy` has those that reach into each square of CELL metres.
const draws = [], drawsBy = new Map(), CELL = 128;
let lastCell = NaN, drawsHere = null;   // the square last asked about: mostly the next question is about the same one
/** @param {number} x @param {number} z */ export function heightAt(x, z) {
  const bx = (bendX(x / 130 + 20, z / 130 + 60) - 0.5) * 56, bz = (bendZ(x / 130 + 25, z / 130 + 65) - 0.5) * 56;      // no valley's side is straight
  // Round the start, which has its place whatever the land is like, the ground is gentle: out to some 160 m, more one way and less another.
  const sz = z - (HALF - 100), home = x * x + sz * sz > 247 * 247 ? 1 : smooth(clamp01((Math.hypot(x, sz) * (1 + 0.35 * (bx + bz) / 56) - 20) / 140)), up = upAtStart + (broadAt(x, z, bx, bz) - upAtStart) * home;
  // The hills, and how far up one this is: 0 at its foot and beyond, 1 on its top. The place is first moved aside by a slow
  // noise, which bends every line of a hill.
  let hill = 0, onIt = 0, folded = false, fx = 0, fz = 0;
  for (const k of hills) {
    const dx = x - k.x, dz = z - k.z;
    if (dx * dx + dz * dz > k.far) continue;
    if (!folded) { folded = true; fx = (foldX(x / 80 + 140, z / 80 + 145) - 0.5) * CFG.hillFolds; fz = (foldZ(x / 80 + 150, z / 80 + 155) - 0.5) * CFG.hillFolds; }
    const t = upHill(k, dx + fx * k.fold, dz + fz * k.fold);
    hill += k.h * t; onIt = Math.max(onIt, t);
  }
  // The smaller forms leave the valley floors alone, some quiet patches, and, a little, the hills, which are steep already.
  const calm = clamp01((quiet(x / 170 + 70, z / 170 + 75) - 0.3) / 0.25);
  const forms = (0.12 + 0.88 * up) * (0.15 + 0.85 * calm) * home * (1 - 0.25 * Math.min(1, onIt * 2));
  let h = CFG.landRise * smooth(lie((x * grain.cos + z * grain.sin) / CFG.grain / RISE + 10 + grain.u, (z * grain.cos - x * grain.sin) / RISE + 10 + grain.v))  // the lie of the land
    + CFG.valleyDepth * up
    + 9 * rolling(x / 230 + 50, z / 230 + 50)                          // rolling ground
    + forms * (CFG.spurs * (spur((x * grain.cos + z * grain.sin) / 105 + 110, (z * grain.cos - x * grain.sin) / 105 + 115) - 0.5) + CFG.knolls * (knoll(x / 52 + 120, z / 52 + 125) - 0.5))
    + 1.1 * bump(x / 36 + 90, z / 36 + 90);                         // bumps and hollows underfoot
  // Here and there a hillside goes down in steps: the height is held back, and then hurries on.
  const steps = CFG.terraces * home * (1 - Math.min(1, onIt * 3)) * clamp01((stepped(x / 140 + 130, z / 140 + 135) - 0.6) / 0.15);
  if (steps > 0) h -= steps * STEP / 6.283 * Math.sin(h / STEP * 6.283);
  h += hill * home;                                                // one near the start does not reach it
  for (const g of gullies) {
    const dx = g.bx - g.ax, dz = g.bz - g.az, f = Math.max(0, Math.min(1, ((x - g.ax) * dx + (z - g.az) * dz) / (dx * dx + dz * dz)));
    const ox = x - g.ax - dx * f, oz = z - g.az - dz * f;
    if (ox * ox + oz * oz > g.w * g.w * 1.4) continue;               // wider than it can be: `t` would be over 1
    const t = Math.hypot(ox, oz) / (g.w * (0.85 + 0.3 * noise(x / 50 + g.ax, z / 50 + g.az)));
    if (t < 1) h -= g.depth * (1 - t * t) * (1 - t * t) * Math.sin(Math.PI * Math.min(1, 0.08 + f * 0.92));   // shallow where it begins and ends
  }
  if (draws.length) {
    const cell = Math.floor(x / CELL) * 1000 + Math.floor(z / CELL);
    if (cell !== lastCell) { lastCell = cell; drawsHere = drawsBy.get(cell); }
    if (drawsHere) for (let i = 0; i < drawsHere.length; i++) {
      const c = drawsHere[i], dx = x - c.x, dz = z - c.z, s = dx * c.cx + dz * c.cz, o = (dx * c.cz - dz * c.cx) / c.w;
      if (s > 0 && s < c.len && o * o < 1) h -= c.deep * home * (1 - o * o) * (1 - o * o) * smooth(Math.min(1, s / c.full)) * smooth(Math.min(1, (c.len - s) / (c.len - c.full)));
    }
  }
  return h;
}
// Where the land made so far has a round top or a hollow away from the hills: on a net of 25 m, a place with none higher (or lower) within 75 m, and all round it, 80 m away, a real fall (or rise).
// A top gets two re-entrants where it falls the most, which draws the lines round it in at the waist; a hollow gets a way out over the lowest place of its rim.
(function cutDraws() {
  const STEP = 25, AWAY = 80, WAYS = 16, n = 2 * Math.floor(HALF / STEP) + 1, from = -(n - 1) / 2 * STEP, H = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) H[i] = heightAt(from + i % n * STEP, from + Math.floor(i / n) * STEP);
  const outmost = (ix, iz, sign) => {
    for (let a = Math.max(0, iz - 3); a <= Math.min(n - 1, iz + 3); a++) for (let b = Math.max(0, ix - 3); b <= Math.min(n - 1, ix + 3); b++) if (H[a * n + b] * sign > H[iz * n + ix] * sign) return false;
    return true;
  };
  const found = [];
  for (let iz = 2; iz < n - 2; iz++) for (let ix = 2; ix < n - 2; ix++) for (const sign of [1, -1]) {
    const x = from + ix * STEP, z = from + iz * STEP;
    if (!outmost(ix, iz, sign) || onHill({ x, z })) continue;
    const falls = Array.from({ length: WAYS }, (_, i) => sign * (H[iz * n + ix] - heightAt(x + Math.cos(i / WAYS * 6.2832) * AWAY, z + Math.sin(i / WAYS * 6.2832) * AWAY))), least = Math.min(...falls);
    if (least < 1.5) continue;
    const cut = (i, w, full, len, deep) => found.push({ x, z, cx: Math.cos(i / WAYS * 6.2832), cz: Math.sin(i / WAYS * 6.2832), w, full, len, deep });
    if (sign < 0) { cut(falls.indexOf(least), 40, AWAY, 176, Math.min(6, CFG.outlets * least)); continue; }
    const one = falls.indexOf(Math.max(...falls)); let two = -1;
    for (let i = 0; i < WAYS; i++) if (Math.min((i - one + WAYS) % WAYS, (one - i + WAYS) % WAYS) >= 5 && (two < 0 || falls[i] > falls[two])) two = i;
    for (const i of [one, two]) cut(i, 38, 55, 200, Math.min(4, CFG.draws * falls[i]));
  }
  for (const c of found) {
    const ex = c.x + c.cx * c.len, ez = c.z + c.cz * c.len;
    for (let a = Math.floor((Math.min(c.x, ex) - c.w) / CELL); a <= Math.floor((Math.max(c.x, ex) + c.w) / CELL); a++) for (let b = Math.floor((Math.min(c.z, ez) - c.w) / CELL); b <= Math.floor((Math.max(c.z, ez) + c.w) / CELL); b++) {
      const k = a * 1000 + b; if (!drawsBy.has(k)) drawsBy.set(k, []);
      drawsBy.get(k).push(c);
    }
  }
  draws.push(...found);
})();
/** @param {number} x @param {number} z */ export const slopeAt = (x, z) =>
  Math.hypot(heightAt(x + 3, z) - heightAt(x - 3, z), heightAt(x, z + 3) - heightAt(x, z - 3)) / 6;
// How much the ground falls from side to side of a circle: what a building has to stand on.
const fallAt = (x, z, r) => {
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < 8; i++) { const h = heightAt(x + Math.cos(i * 0.7854) * r, z + Math.sin(i * 0.7854) * r); low = Math.min(low, h); high = Math.max(high, h); }
  return high - low;
};

// The ground mesh is a 5 m grid. groundAt() returns the exact height of that mesh, so the runner,
// trails and objects sit on it without floating or sinking.
export { EXT };
export const GRID = 5, GN = Math.round(2 * EXT / GRID), GN1 = GN + 1;
export const GH = new Float32Array(GN1 * GN1);
let hMin = Infinity, hMax = -Infinity;
// The long loops of this file each stand in a function of their own: as part of the file's own run, which is
// thousands of lines long, the browser is slow to make fast code of them.
(() => { for (let iz = 0; iz < GN1; iz++) for (let ix = 0; ix < GN1; ix++) {
  const x = -EXT + ix * GRID, z = -EXT + iz * GRID, h = heightAt(x, z);
  GH[ix + GN1 * iz] = h;
  if (Math.abs(x) <= HALF && Math.abs(z) <= HALF) { hMin = Math.min(hMin, h); hMax = Math.max(hMax, h); }
} })();
export const heightRange = { min: hMin, max: hMax };
// The ground as the grid has it, before the trails are benched into it.
/** @param {number} x @param {number} z */ export function baseAt(x, z) {
  const gx = Math.max(0, Math.min(GN - 1e-6, (x + EXT) / GRID)), gz = Math.max(0, Math.min(GN - 1e-6, (z + EXT) / GRID));
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz, i = ix + GN1 * iz;
  const ha = GH[i], hd = GH[i + 1], hb = GH[i + GN1], hc = GH[i + GN1 + 1];
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}
// The ground you stand on: the same, with the trails cut level into it (see the end of this file).
let bench = null;
/** @param {number} x @param {number} z */ export function groundAt(x, z) {
  const base = baseAt(x, z);
  return bench ? bench(x, z, base) : base;
}

lap('world: terrain');
// ───────────────────────── Helpers ─────────────────────────
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const within = (x, z, p, r) => (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) < r * r;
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
// The cells are a plain table over the whole ground: these questions are asked some hundred
// thousand times while the world is made, and most of the answers are "nothing here".
class PointIndex {
  constructor(cell = 10) {
    this.cell = cell; this.half = Math.ceil((EXT + 50) / cell); this.n = 2 * this.half;
    this.cells = new Array(this.n * this.n).fill(null); this.last = null;
    this.about = new Uint8Array(this.n * this.n);  // 1 where the cell or one of the eight round it has ever had a point: elsewhere there is nothing to look for at reach 1, and at reach 2 where the four cells across the corners say so
  }
  at(cx, cz) { return cx >= -this.half && cz >= -this.half && cx < this.half && cz < this.half ? (cx + this.half) * this.n + cz + this.half : -1; }
  add(x, z, data) {
    const k = this.at(Math.floor(x / this.cell), Math.floor(z / this.cell));
    if (k < 0) return;
    if (!this.cells[k]) {
      this.cells[k] = [];
      const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const o = this.at(cx + dx, cz + dz); if (o >= 0) this.about[o] = 1; }
    }
    this.cells[k].push({ x, z, data });
  }
  remove(x, z, data) {
    const k = this.at(Math.floor(x / this.cell), Math.floor(z / this.cell));
    if (k >= 0) this.cells[k] = this.cells[k]?.filter(p => p.data !== data || p.x !== x || p.z !== z) ?? null;
  }
  empty(cx, cz) { const k = this.at(cx, cz); return k >= 0 && this.about[k] === 0; }
  nothing(cx, cz, reach) { return reach === 1 ? this.empty(cx, cz) : reach === 2 && this.empty(cx - 1, cz - 1) && this.empty(cx + 1, cz - 1) && this.empty(cx - 1, cz + 1) && this.empty(cx + 1, cz + 1); }
  each(x, z, reach, fn) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    if (this.nothing(cx, cz, reach)) return;
    for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) {
      const k = this.at(cx + dx, cz + dz), cell = k >= 0 ? this.cells[k] : null;
      if (cell) for (let i = 0; i < cell.length; i++) fn(cell[i]);
    }
  }
  // Distance to the nearest point, exact up to reach × cell (Infinity beyond). `pad(data)` is
  // subtracted, e.g. a trail's half-width. The winner's data is left in `last`.
  dist(x, z, reach = 1, pad = null) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    let best = Infinity;
    this.last = null;
    if (this.nothing(cx, cz, reach)) return best;
    for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) {
      const k = this.at(cx + dx, cz + dz), cell = k >= 0 ? this.cells[k] : null;
      if (cell) for (const p of cell) {
        const d = Math.sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)) - (pad ? pad(p.data) : 0);
        if (d < best) { best = d; this.last = p.data; }
      }
    }
    return best;
  }
}

lap('world: helpers');
// ───────────────────────── Start, finish, cabins ─────────────────────────
// The start and the finish line both stand on a trail. The taped corridors, and the beacon at the
// mouth of the finish corridor, are laid out along those trails once the trails exist (below).
/** @type {Place} */ export const start = { x: 0, z: HALF - 100 };
// Classic is held on 2 m too, and there every transmitter has to be heard at the start (IARU part B, 27.3; vhfPath.js). A place where it would not be is no place for one, on either band: a seed gives one course.
// The beacon will stand up to 60 m from the finish, nobody knows where yet, and there are no woods yet either: so all round the finish it has to be heard, and through nothing but forest.
const beaconHeard = FORMAT.firm && heardFrom(start, baseAt, () => true);
const heardRound = p => [[0, 0], [45, 0], [32, 32], [0, 45], [-32, 32], [-45, 0], [-32, -32], [0, -45], [32, -32]].every(([x, z]) => beaconHeard(p.x + x, p.z + z));
/** @type {Place} */ export const finish = pick((p, k) => dist(p, start) > 0.55 * CFG.worldSize * k && slopeAt(p.x, p.z) < 0.22 / k && fallAt(p.x, p.z, 50) < 14 / k && !onHill(p, 1.15) && (!beaconHeard || heardRound(p)));
const courseMarks = [start, finish];             // the beacon joins them when it has a place
const clearOf = (p, d) => courseMarks.every(m => dist(p, m) > d);
// Buildings: a log cabin, a hunting lodge with a porch, an open hay barn. `w` runs along the front,
// `d` from back to front, and `front` is how far the front (porch included) is from the middle.
// Which way each one faces is settled once the trails are known; see "Buildings" below.
export const BUILDINGS = {
  cabin: { w: 6, d: 4.5, front: 2.25 },
  lodge: { w: 7.5, d: 5.5, front: 4.75 },
  barn: { w: 8, d: 4.4, front: 2.2 },
  // These have `walls`, the parts you cannot walk through, each [x, z, w, d] in the building's own frame: between them the way is open.
  hayrack: { w: 6, d: 8, front: 4, walls: [[-2.75, 0, 0.5, 8], [2.75, 0, 0.5, 8]] },                      // a double hayrack (toplar): a rack along either side, and the cart's way between them, from front to back
  church: { w: 6, d: 12, front: 6, walls: [[0, -0.8, 6, 7.2], [0, -4.8, 5.5, 0.8], [0, -5.6, 4, 0.8], [0, 4.4, 3.2, 3.2]] },      // the nave, its three-sided end in two steps, and the bell tower before it with the door
  tower: { w: 5, d: 5, front: 2.5, walls: [[-2.25, -2.25, 0.5, 0.5], [2.25, -2.25, 0.5, 0.5], [-2.25, 2.25, 0.5, 0.5], [2.25, 2.25, 0.5, 0.5], [-0.42, 0.65, 0.96, 1.7]] },      // a lookout tower's four legs, and the foot of its stairs among them
  beehouse: { w: 4.6, d: 2.2, front: 1.1, walls: [[0, 0, 4.6, 2.2]] },                                    // its hives look out of the front
  ruin: { w: 8, d: 6, front: 3, walls: [[0, -2.7, 8, 0.6], [-3.7, 0, 0.6, 4.8], [3.7, -0.9, 0.6, 3], [-2.6, 2.7, 2.8, 0.6], [1.15, 2.7, 2.1, 0.6]] },      // no roof; the doorway is in the front, and the corner to the right of it has fallen in
};
// A point given in a building's own frame (x to its right, z out of the front) as a point in the world.
const local = (c, lx, lz, rot = c.rot) => ({ x: c.x + lx * Math.cos(rot) + lz * Math.sin(rot), z: c.z - lx * Math.sin(rot) + lz * Math.cos(rot) });
/** @type {Cabin[]} */ export const cabins = [];        // { x, z, kind, rot, door, yard? }. After the first CFG.cabinCount come the landmarks (below, after the plants)
for (let i = 0; i < CFG.cabinCount; i++) {
  const c = pick((p, k) => clearOf(p, 120 * k) && !onHill(p, 1.2)
    && cabins.every(o => dist(p, o) > 170 * k) && fallAt(p.x, p.z, 5) < 0.7 / k);
  c.kind = ['cabin', 'lodge', 'barn'][i % 3];
  cabins.push(c);
}

lap('world: start, finish, cabins');
// ───────────────────────── Streams and marshes ─────────────────────────
// A stream starts high and follows the fall line, with a little meander, until it leaves the map,
// joins another stream, or pools in a hollow. Where it pools there is a marsh.
/** @type {Stream[]} */ export const streams = [];       // each: points about 1.5 m apart, running downhill. Once the channels are cut (at the end of this file) every point also has
                                 // `bed` and `y` (the heights of the bed and of the water), `under` (it runs under a trail there) and `ford`
/** @type {Round[]} */ export const marshes = [];       // blobs { x, z, r }
const streamIndex = new PointIndex(10);
function traceStream(src, id) {
  const pts = [{ x: src.x, z: src.z }];
  let x = src.x, z = src.z, dx = 0, dz = 0, low = heightAt(x, z), stall = 0, pooled = false, lost = true;
  for (let i = 0; i < 1600; i++) {
    const gx = heightAt(x + 2, z) - heightAt(x - 2, z), gz = heightAt(x, z + 2) - heightAt(x, z - 2), g = Math.hypot(gx, gz) || 1e-6;
    const wob = (noise(i / 9 + id * 31.7, id * 7.7) - 0.5) * 0.9, c = Math.cos(wob), s = Math.sin(wob);
    dx = dx * 0.55 + (-gx * c + gz * s) / g * 0.45;
    dz = dz * 0.55 + (-gx * s - gz * c) / g * 0.45;
    const l = Math.hypot(dx, dz) || 1;
    x += dx / l * 1.5; z += dz / l * 1.5;
    if (Math.abs(x) > HALF + 30 || Math.abs(z) > HALF + 30) { lost = false; break; }
    const h = heightAt(x, z);
    if (h < low - 0.02) { low = h; stall = 0; } else if (++stall > 14) { pooled = true; lost = false; break; }
    pts.push({ x, z });
    if (streamIndex.dist(x, z) < 3) { lost = false; break; }         // comes to another stream: joinUp() below leads it in
  }
  if (pooled) pts.length = Math.max(1, pts.length - 14);             // drop the wandering tail
  return { pts, pooled, lost };
}
for (let tries = 0; streams.length < CFG.streamCount && tries < 80; tries++) {
  const src = pick((p, k) => heightAt(p.x, p.z) > hMin + (hMax - hMin) * 0.55 * k
    && streams.every(s => dist(p, s[0]) > 160 * k) && dist(p, start) > 40, HALF - 30);
  const { pts, pooled, lost } = traceStream(src, tries);
  if (lost || pts.length < 50) continue;                             // out of steps with no end in sight; or under 75 m: not worth a line on the map
  if (pooled && (!clearOf(pts.at(-1), 45) || cabins.some(c => dist(pts.at(-1), c) <= 45))) continue;       // no room for the marsh it would end in
  if (pts.some(p => !clearOf(p, 25) || cabins.some(c => dist(p, c) < 10))) continue;
  streams.push(pts);
  for (const p of pts) streamIndex.add(p.x, p.z, p);
  const e = pts[pts.length - 1];
  if (pooled) {
    marshes.push({ x: e.x, z: e.z, r: 14 + rng() * 16 });
    pts.endsInMarsh = true;
  }
}
for (let i = 0; i < CFG.extraMarshes; i++) {                         // plus a few on flat, low ground
  const m = pick((p, k) => slopeAt(p.x, p.z) < 0.06 / k && heightAt(p.x, p.z) < hMin + (hMax - hMin) * (1 - 0.6 * k)
    && marshes.every(o => dist(p, o) > 110 * k) && clearOf(p, 45) && cabins.every(c => dist(p, c) > 40));
  m.r = 16 + rng() * 16;
  marshes.push(m);
}
/** @param {number} x @param {number} z @param {number} [reach] @returns {number} */ export const streamDist = (x, z, reach = 1) => streamIndex.dist(x, z, reach);       // exact up to 10 m, or `reach` times that
// Is there open water here to step in? Not where the stream runs under a trail, nor up on the bank
// of a trail that runs close beside it. (The 0.1 is for a stream that falls from one point to the next.)
/** @param {number} x @param {number} z */ export function waterAt(x, z) {
  if (streamIndex.dist(x, z) >= 1.15) return false;
  const p = streamIndex.last;
  return !p.under && groundAt(x, z) < p.y + 0.1;
}
const marshPlaces = Float64Array.from(marshes.flatMap(m => [m.x, m.z, m.r, m.r * m.r * 1.69]));     // the same in one row of numbers: this is asked for every tree, tuft and corner of the ground
/** @param {number} x @param {number} z */ export function marshAt(x, z) {
  for (let i = 0; i < marshPlaces.length; i += 4) {
    const dx = x - marshPlaces[i], dz = z - marshPlaces[i + 1], r = marshPlaces[i + 2], dd = dx * dx + dz * dz;
    if (dd < marshPlaces[i + 3] && Math.sqrt(dd) < r * (0.7 + 0.6 * noise(x / 16 + 7, z / 16 + 3))) return true;   // ragged edge
  }
  return false;
}

lap('world: streams and marshes');
// ───────────────────────── Trails ─────────────────────────
// A minimum spanning tree over the nodes, extra links for loops, and dead-end spurs.
// Three sizes, as on an orienteering map: forest road, path and small path.
/** @type {TrailType[]} */ export const TRAIL_TYPES = [
  { name: 'road',       half: 1.8,  speed: 1.25, color: 0xa39071, dash: [],      line: 5.5 },
  { name: 'path',       half: 0.8,  speed: 1.15, color: 0x8f7650, dash: [13, 6], line: 3.5 },
  { name: 'small path', half: 0.38, speed: 1.07, color: 0x7b6a4a, dash: [5, 5],  line: 2.2 },
];
const majorCount = 2 + cabins.length;            // start, finish and the cabin doors
const trailNodes = [start, finish, ...cabins.map(c => ({ x: c.x, z: c.z }))];    // a building stands in for its door until it has one
for (let i = 0; i < CFG.junctionCount; i++)
  trailNodes.push(pick((p, k) => trailNodes.every(n => dist(p, n) > 110 * k) && !onHill(p, 1.15) && slopeAt(p.x, p.z) < 0.18 / k));
const trailEdges = [];
const wayTo = (a, b) => dist(a, b) + 4 * Math.abs(baseAt(a.x, a.z) - baseAt(b.x, b.z));     // how far apart two places are to whoever lays a path: a metre up or down counts as four along
{
  const inTree = new Set([0]);
  while (inTree.size < trailNodes.length) {
    let best = null;
    for (const a of inTree) for (let b = 0; b < trailNodes.length; b++) {
      if (inTree.has(b)) continue;
      const d = wayTo(trailNodes[a], trailNodes[b]);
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
    extra.push({ a, b, d: wayTo(trailNodes[a], trailNodes[b]), type: rng() < 0.4 ? 1 : 2 });
  }
  // Extra links tie the tree into loops. Shortest candidates first, but a link is only worth
  // cutting where the way round by existing trails is at least half as long again.
  extra.sort((p, q) => p.d - q.d);
  const wayRound = (from, to) => {                 // shortest distance along the trails so far
    const best = trailNodes.map(() => Infinity), open = [from];
    best[from] = 0;
    while (open.length) {
      const n = open.pop();
      for (const [m, e] of adj[n]) if (best[n] + e.d < best[m]) { best[m] = best[n] + e.d; open.push(m); }
    }
    return best[to];
  };
  for (let added = 0, i = 0; added < CFG.extraLinks && i < extra.length; i++) {
    const e = extra[i];
    if (e.d > 0.45 * CFG.worldSize || wayRound(e.a, e.b) < 1.5 * e.d) continue;
    trailEdges.push(e); added++;
    adj[e.a].push([e.b, e]); adj[e.b].push([e.a, e]);
  }
}
// Each building turns its back on the widest gap between the trails that reach it, so none of them
// has to come round the house, and they meet a few steps in front of the door.
cabins.forEach((c, i) => {
  const n = 2 + i, to = trailEdges.filter(e => e.a === n || e.b === n)
    .map(e => trailNodes[e.a === n ? e.b : e.a]).map(o => Math.atan2(o.x - c.x, o.z - c.z)).sort((p, q) => p - q);
  let back = 0, widest = -1;
  to.forEach((a, j) => {
    const gap = (j + 1 < to.length ? to[j + 1] : to[0] + 2 * Math.PI) - a;
    if (gap > widest) { widest = gap; back = a + gap / 2; }
  });
  c.rot = back + Math.PI;
  c.door = local(c, 0, BUILDINGS[c.kind].front + 4.5);
  trailNodes[n] = c.door;
});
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
// A path that would cross a hill bends round its foot instead, on the side it was already nearer,
// and one that would pass through a building and its outbuildings goes round those. Then the
// corners are eased and the points spaced a metre apart again. Its first point stays where it is, and so does its last unless
// it is a dead end (`open`): others meet it there. A path that starts on a hill, as a spur of a trail that crosses one may,
// so keeps only as far out from the hill's middle as its end is.
const HOMESTEAD = 13;            // metres round a building that passing trails keep out of
function skirtHills(pts, open) {
  const a = pts[0], b = pts[pts.length - 1], len = dist(a, b) || 1, ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
  let bent = false;
  const round = [...hills.map(k => ({ x: k.x, z: k.z, R: Math.min(k.r * 0.92, dist(a, k) - 0.01, open ? Infinity : dist(b, k) - 0.01) })),
    ...cabins.map(c => {       // its own path starts at the door, so it only has to clear the walls
      const own = Math.min(dist(a, c), dist(b, c));
      return { x: c.x, z: c.z, R: own > HOMESTEAD + 1 ? HOMESTEAD : own - 0.6, small: true };
    })];
  for (const k of round) {
    const R = k.R, cu = (k.x - a.x) * ux + (k.z - a.z) * uz, cv = (k.z - a.z) * ux - (k.x - a.x) * uz;     // the hill, along and across the path
    if (Math.abs(cv) > R + 45 || cu < -R || cu > len + R) continue;
    let side = cv > 0 ? -1 : 1;
    if (k.small) {               // smaller than the path's own wander: only if it really comes through, and on the side it is on
      let near = pts[0], least = dist(near, k);
      for (const p of pts) { const d = dist(p, k); if (d < least) { near = p; least = d; } }
      if (least >= R) continue;
      side = (near.z - a.z) * ux - (near.x - a.x) * uz >= cv ? 1 : -1;
    }
    for (const p of pts) {
      const pu = (p.x - a.x) * ux + (p.z - a.z) * uz, pv = (p.z - a.z) * ux - (p.x - a.x) * uz, du = pu - cu;
      if (Math.abs(du) >= R) continue;
      const clear = cv + side * Math.sqrt(R * R - du * du), nv = side > 0 ? Math.max(pv, clear) : Math.min(pv, clear);
      if (nv !== pv) { p.x = a.x + ux * pu - uz * nv; p.z = a.z + uz * pu + ux * nv; bent = true; }
    }
  }
  return bent ? evenOut(pts) : pts;
}
function evenOut(pts, wide = 7) {          // eases the corners, and spaces the points a metre apart again
  for (let pass = 0; pass < 3; pass++) {
    const was = pts.map(p => ({ x: p.x, z: p.z }));
    for (let i = 1; i < pts.length - 1; i++) {
      const w = Math.min(wide, i, pts.length - 1 - i);
      let x = 0, z = 0;
      for (let j = i - w; j <= i + w; j++) { x += was[j].x; z += was[j].z; }
      pts[i].x = x / (2 * w + 1); pts[i].z = z / (2 * w + 1);
    }
  }
  const out = [pts[0]];
  for (let i = 1, need = 1; i < pts.length; i++) {
    let p = pts[i - 1], seg = dist(p, pts[i]);
    while (seg >= need) {
      p = { x: p.x + (pts[i].x - p.x) * need / seg, z: p.z + (pts[i].z - p.z) * need / seg };
      out.push(p); seg -= need; need = 1;
    }
    need -= seg;
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// No path climbs a slope head-on where it need not: each takes the easiest line it can find within EASY.most metres
// to either side of where it was laid, along the slope and round the knolls rather than over them. It is looked for from
// station to station along the path, among places side by side, and pays for metres, for every climb and fall and far more for
// a steep one, for leaving its line, and for coming near a building, a stream, or a trail that is there already.
let shun = null;                 // what a metre costs more at (x, z), for the landmarks' trails, which come when all else is there; the others ask nothing of the kind
const EASY = { along: 8, across: 4, most: 75, turn: [3, 4, 5], steep: 0.12 };       // `turn`: how sharply a road, a path and a small path may turn aside, in places across to a station along
const laid = new PointIndex(10);
function easeClimb(pts, type, open) {                // `open`: a dead end, which may end to one side of where it was to
  const a = pts[0], b = pts[pts.length - 1], len = dist(a, b), n = Math.round(len / EASY.along), M = Math.round(EASY.most / EASY.across), W = 2 * M + 1, turn = EASY.turn[type], cut = 3 + 4 * TRAIL_TYPES[type].half;
  if (n >= 4) {
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, du = len / n, line = new Float64Array(n + 1);       // how far aside of the straight line it was laid, at every station
    for (let i = 1, j = 0; i < n; i++) {
      while (j < pts.length - 1 && (pts[j].x - a.x) * ux + (pts[j].z - a.z) * uz < i * du) j++;
      line[i] = (pts[j].z - a.z) * ux - (pts[j].x - a.x) * uz;
    }
    const aside = (i, k) => line[i] + (k - M) * EASY.across, at = (i, k) => { const v = line[i] + (k - M) * EASY.across; return { x: a.x + ux * i * du - uz * v, z: a.z + uz * i * du + ux * v, v }; };
    const near = cabins.map(c => { const own = Math.min(dist(a, c), dist(b, c)); return { x: c.x, z: c.z, R: own > HOMESTEAD + 1 ? HOMESTEAD : own - 0.6 }; }), close = [];
    const isIn = (x, z, b, r) => (x - b.x) * (x - b.x) + (z - b.z) * (z - b.z) < r * r;
    const from = new Int8Array((n + 1) * W);
    let cost = new Float64Array(W).fill(Infinity), was = new Float64Array(4 * W), row = new Float64Array(4 * W);      // of the last station and of this one, for every place its x, z, how far aside and how high
    for (let i = 0; i <= n; i++) {
      const next = new Float64Array(W).fill(Infinity), reach = Math.min(M, Math.floor((open ? i : Math.min(i, n - i)) * turn / 1.5));
      for (let k = M - reach; k <= M + reach; k++) {
        const pv = aside(i, k), px = a.x + ux * i * du - uz * pv, pz = a.z + uz * i * du + ux * pv, ph = baseAt(px, pz);
        row[4 * k] = px; row[4 * k + 1] = pz; row[4 * k + 2] = pv; row[4 * k + 3] = ph;
        if (!i) { next[k] = 0; continue; }
        let own = 0.15 * ((k - M) / M) ** 2 * du;
        if (Math.max(Math.abs(px), Math.abs(pz)) > HALF - 12) own += 8 * du;
        close.length = 0;
        for (const b of near) {
          if (isIn(px, pz, b, b.R)) own += 20 * du;
          if (isIn(px, pz, b, b.R + du)) close.push(b);                          // so near a building the way from the last station counts too
        }
        for (const h of tops) if ((px - h.x) * (px - h.x) + (pz - h.z) * (pz - h.z) < h.r * 0.85 * (h.r * 0.85)) own += du;
        own += cut * Math.max(0, Math.abs(baseAt(px - uz * 3, pz + ux * 3) - baseAt(px + uz * 3, pz - ux * 3)) / 6 - 0.25) * du;       // a bench across a steep slope wants high banks
        if (streamDist(px, pz) < 6) own += 0.8 * du;
        if (shun) own += shun(px, pz) * du;
        if (i > 2 && i < n - 2 && laid.dist(px, pz) < 7) own += 0.8 * du;
        for (let o = Math.max(0, k - turn); o <= Math.min(W - 1, k + turn); o++) {
          if (cost[o] === Infinity) continue;
          const dv = pv - was[4 * o + 2], s = Math.sqrt(du * du + dv * dv), g = Math.abs(ph - was[4 * o + 3]) / s;
          let c = cost[o] + own + s * (1 + 12 * g * g + 300 * Math.max(0, g - EASY.steep) ** 2);
          if (close.length) {
            const qx = was[4 * o], qz = was[4 * o + 1];
            for (const b of close) for (const f of [0.25, 0.5, 0.75]) if (isIn(qx + (px - qx) * f, qz + (pz - qz) * f, b, b.R)) c += 5 * du;
          }
          if (c < next[k]) { next[k] = c; from[i * W + k] = o; }
        }
      }
      cost = next; [was, row] = [row, was];
    }
    let k = open ? cost.indexOf(Math.min(...cost)) : M, moved = k !== M;
    const end = moved ? at(n, k) : b, out = [end];
    for (let i = n; i > 0; i--) { k = from[i * W + k]; if (k !== M) moved = true; out.push(i > 1 ? at(i - 1, k) : a); }
    if (moved) {
      const fine = [a];
      for (let i = out.length - 2; i >= 0; i--) {
        const p = fine[fine.length - 1], q = out[i], m = Math.max(1, Math.round(dist(p, q)));
        for (let j = 1; j <= m; j++) fine.push({ x: p.x + (q.x - p.x) * j / m, z: p.z + (q.z - p.z) * j / m });
      }
      pts = evenOut(fine, type ? 4 : 6);
    }
  }
  pts = layAnew(pts, type);
  for (const p of pts) laid.add(p.x, p.z, null);
  return pts;
}
// Where a trail still comes out too steep, it is laid once more over that stretch the way a builder would do it: in
// long legs aslant the slope, with a hairpin where one is needed, wherever that leads. The line easeClimb() finds can
// only go on towards its end, and the corners of a quick zigzag are eased away again; this one is looked for among all
// ways over a net of places, and knows which way it is heading.
const GRADE = { most: [0.27, 0.4, 0.42], over: 10, wall: 0.45, reach: 130, room: 90, cell: 7, spare: 0.03, further: [[[130, 130], [200, 130]], [[60, 130], [130, 200], [260, 200], [400, 200]]], inner: 0.5 };    // the steepest a road, a path and a small path may be over so many metres; how steep the ground between the arms of a bend (pinch()); metres of trail laid anew to either side of a steep stretch, and of land looked at round it
// `further`: other stretches and more land, to try once more where a trail is then still steeper than `most` by more than `spare`, and the second lot where it is so even then; `inner`: the steepest the inner edge of a road's bend may be over 5 m
const HEADINGS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];
const TURNS = [[0, 0], [1, 1], [-1, 1], [2, 5], [-2, 5], [3, 16], [-3, 16], [6, 34], [-6, 34], [7, 38], [-7, 38]];       // by how many headings a trail may turn at a place, and what that costs in metres: the last four are hairpins
function steepest(pts) {                           // the steepest `over` metres of a line: { g, i, j }
  const n = pts.length, along = new Float64Array(n), h = new Float64Array(n), worst = { g: 0, i: 0, j: 0 };
  for (let i = 0; i < n; i++) { h[i] = baseAt(pts[i].x, pts[i].z); if (i) along[i] = along[i - 1] + dist(pts[i - 1], pts[i]); }
  for (let i = 0, j = 0; i < n; i++) {
    while (j < n - 1 && along[j] - along[i] < GRADE.over - 0.01) j++;
    const s = along[j] - along[i];
    if (s < GRADE.over - 0.01) break;
    const g = Math.abs(h[j] - h[i]) / s;
    if (g > worst.g) { worst.g = g; worst.i = i; worst.j = j; }
  }
  return worst;
}
// Does a line come back to within `gap` metres of itself?
const meetsItself = (pts, gap) => pts.some((p, i) => { for (let j = i + 25; j < pts.length; j += 2) if (within(p.x, p.z, pts[j], gap)) return true; return false; });
// How steep the ground is made between the two arms of a bend, at the worst: the trail is level from side to side, so where it
// turns back on itself more tightly than it is wide, and climbs, its inner edge is a wall.
function pinch(pts, half) {
  let worst = 0;
  const wide = 2 * half + 2.7, h = pts.map(p => baseAt(p.x, p.z));
  for (let i = 0; i < pts.length; i++) for (let j = i + 4; j < Math.min(pts.length, i + 26); j++) {
    const d = dist(pts[i], pts[j]);
    if (d < wide && d < 0.7 * (j - i)) worst = Math.max(worst, Math.abs(h[i] - h[j]) / Math.max(d, 1));
  }
  return worst;
}
function layAnew(pts, type) {
  let worst = steepest(pts);
  const again = (reach, room) => {                 // one more try at the stretch round its steepest place: the better line { line, now }, or null
    const from = Math.max(0, worst.i - reach), to = Math.min(pts.length - 1, worst.j + reach), way = hairpins(pts, from, to, type, room);
    let best = null;
    if (way) for (const wide of [6, 4, 2]) {
      const line = evenOut([...pts.slice(0, from), ...way, ...pts.slice(to + 1)].map(p => ({ x: p.x, z: p.z })), wide), now = steepest(line);
      if (pinch(line, TRAIL_TYPES[type].half) > Math.max(GRADE.wall, pinch(pts, TRAIL_TYPES[type].half)) || meetsItself(line, 2 * TRAIL_TYPES[type].half + 4)) continue;
      if (!best || now.g < best.now.g - 0.01) best = { line, now };
      if (now.g <= GRADE.most[type]) break;
    }
    return best && best.now.g <= worst.g - 0.005 ? best : null;
  };
  for (let pass = 0; pass < 4 && worst.g > GRADE.most[type]; pass++) {
    const best = again(GRADE.reach, GRADE.room);
    if (!best) break;
    pts = best.line; worst = best.now;
  }
  for (const ways of GRADE.further) if (worst.g > GRADE.most[type] + GRADE.spare) {
    const best = ways.map(([reach, room]) => again(reach, room)).filter(Boolean).sort((a, b) => a.now.g - b.now.g)[0];
    if (best) { pts = best.line; worst = best.now; }
  }
  return type ? pts : openBends(pts);              // only a road is so wide that it matters
}
// The inner edge of a bend is shorter than its middle, but climbs as much. Its steepest 5 m: { g, i }.
function innerEdge(pts, half) {
  const n = pts.length, h = pts.map(p => baseAt(p.x, p.z)), worst = { g: 0, i: 0 };
  for (const side of [half, -half]) {
    const edge = pts.map((p, i) => { const a = pts[Math.max(0, i - 2)], b = pts[Math.min(n - 1, i + 2)], l = dist(a, b) || 1; return { x: p.x - (b.z - a.z) / l * side, z: p.z + (b.x - a.x) / l * side }; });
    for (let i = 0; i + 5 < n; i++) {
      let long = 0;
      for (let k = i; k < i + 5; k++) long += dist(edge[k], edge[k + 1]);
      const g = Math.abs(h[i + 5] - h[i]) / Math.max(1, long);
      if (g > worst.g) { worst.g = g; worst.i = i + 2; }
    }
  }
  return worst;
}
// A road's bend whose inner edge is too steep is opened: the line is eased over a stretch round it, as little as does it. That makes
// the road shorter and so a little steeper there, which it may be by `spare`.
function openBends(pts) {
  const { half } = TRAIL_TYPES[0], most = Math.max(GRADE.most[0] + GRADE.spare, steepest(pts).g), keepOff = cabins.map(c => Math.min(HOMESTEAD, ...pts.map(p => dist(p, c))));
  let worst = innerEdge(pts, half);
  for (let pass = 0; pass < 6 && worst.g > GRADE.inner; pass++) {
    let best = null;
    for (const [reach, wide] of [[12, 3], [12, 4], [16, 5], [16, 7], [24, 7], [24, 11], [36, 16]]) {
      const from = Math.max(0, worst.i - reach), to = Math.min(pts.length, worst.i + reach + 1), line = evenOut([...pts.slice(0, from), ...evenOut(pts.slice(from, to).map(p => ({ x: p.x, z: p.z })), wide), ...pts.slice(to)], 0);
      if (steepest(line).g > most || pinch(line, half) > GRADE.wall || line.some(p => cabins.some((c, i) => dist(p, c) < keepOff[i] - 0.01))) continue;
      const now = innerEdge(line, half);
      if (now.g < (best?.now ?? worst).g - 0.01) best = { line, now };
      if (now.g <= GRADE.inner) break;
    }
    if (!best) break;
    pts = best.line; worst = best.now;
  }
  return pts;
}
function hairpins(pts, from, to, type, room) {
  const a = pts[from], b = pts[to], len = dist(a, b);
  if (len < 3 * GRADE.cell) return null;
  // The net lies along the line from a to b, so that both are places of it.
  const du = len / Math.round(len / GRADE.cell), ux = (b.x - a.x) / len * du, uz = (b.z - a.z) / len * du, out = Math.ceil(room / du), nu = Math.round(len / du) + 2 * out + 1, nv = 2 * out + 1;
  const px = (u, v) => a.x + ux * (u - out) - uz * (v - out), pz = (u, v) => a.z + uz * (u - out) + ux * (v - out), high = new Float64Array(nu * nv).fill(NaN), dear = new Float64Array(nu * nv), slope = new Float64Array(nu * nv);
  const near = cabins.map(c => { const own = Math.min(dist(a, c), dist(b, c)); return { x: c.x, z: c.z, r: own > HOMESTEAD + 1 ? HOMESTEAD : own - 0.6 }; });
  const look = (u, v) => {                         // the height of a place, and what a metre there costs besides
    const x = px(u, v), z = pz(u, v), k = u + nu * v;
    let own = Math.max(Math.abs(x), Math.abs(z)) > HALF - 12 ? 8 : 0;
    for (const c of near) if (dist(c, { x, z }) < c.r + (c.r === HOMESTEAD ? 2 : 0)) own += 60;
    const gx = (baseAt(x + 3, z) - baseAt(x - 3, z)) / 6, gz = (baseAt(x, z + 3) - baseAt(x, z - 3)) / 6;
    own += (1 + 2 * TRAIL_TYPES[type].half) * Math.max(0, (slope[k] = Math.hypot(gx, gz)) - 0.3);
    if (streamDist(x, z) < 6) own += 1.5;
    if (shun) own += shun(x, z);
    if (Math.abs(u - out) + Math.abs(v - out) > 2 && Math.abs(u - nu + 1 + out) + Math.abs(v - out) > 2 && laid.dist(x, z) < 8) own += 4;
    dear[k] = own;
    return high[k] = baseAt(x, z);
  };
  const S = nu * nv * 16, cost = new Float64Array(S).fill(Infinity), back = new Int32Array(S).fill(-1), done = new Uint8Array(S);
  const heading = (p, q) => { const x = q.x - p.x, z = q.z - p.z; return Math.atan2(z * ux - x * uz, x * ux + z * uz); }, ways = HEADINGS.map(([x, z]) => Math.atan2(z, x));
  const off = (k, angle) => Math.abs(Math.atan2(Math.sin(ways[k] - angle), Math.cos(ways[k] - angle)));
  const first = from > 0 ? heading(pts[Math.max(0, from - 5)], pts[from]) : null, last = to < pts.length - 1 ? heading(pts[to], pts[to + 5] ?? pts[pts.length - 1]) : null;
  const heap = [], keys = [];                      // the cheapest first
  const push = (s, c) => { let i = heap.length; while (i) { const up = (i - 1) >> 1; if (keys[up] <= c) break; heap[i] = heap[up]; keys[i] = keys[up]; i = up; } heap[i] = s; keys[i] = c; };
  const pop = () => {
    const top = heap[0], s = heap.pop(), c = keys.pop(), n = heap.length;
    if (n) { let i = 0; for (;;) { let d = 2 * i + 1; if (d >= n) break; if (d + 1 < n && keys[d + 1] < keys[d]) d++; if (keys[d] >= c) break; heap[i] = heap[d]; keys[i] = keys[d]; i = d; } heap[i] = s; keys[i] = c; }
    return top;
  };
  const eu = nu - 1 - out, ev = out, limit = GRADE.most[type] - 0.03;
  const step = (u, v, d, before, s) => {
    const [su, sv] = HEADINGS[d], u2 = u + su, v2 = v + sv;
    if (u2 < 0 || v2 < 0 || u2 >= nu || v2 >= nv) return;
    const k = u2 + nu * v2, t = 16 * k + d;
    if (done[t]) return;
    const k0 = u + nu * v, h0 = high[k0] === high[k0] ? high[k0] : look(u, v), h2 = high[k] === high[k] ? high[k] : look(u2, v2), l = Math.hypot(su, sv) * du;
    const hm = baseAt(px(u + su / 2, v + sv / 2), pz(u + su / 2, v + sv / 2)), g = Math.max(Math.abs(hm - h0), Math.abs(h2 - hm)) * 2 / l;
    const c = before + l * (1 + dear[k] + 8 * g * g + 900 * Math.max(0, g - limit) ** 2);
    if (c < cost[t]) { cost[t] = c; back[t] = s; push(t, c + Math.hypot(u2 - eu, v2 - ev) * du); }
  };
  for (let d = 0; d < 16; d++) { const o = first === null ? 0 : off(d, first); if (o < 1) step(out, out, d, 20 * o * o, -1); }
  let end = -1;
  while (heap.length) {
    const s = pop();
    if (done[s]) continue;
    done[s] = 1;
    const d = s & 15, k = s >> 4, u = k % nu, v = (k - u) / nu;
    if (u === eu && v === ev) { if (last === null || off(d, last) < 1) { end = s; break; } continue; }
    for (const [turn, price] of TURNS) step(u, v, (d + turn + 16) & 15, cost[s] + price * (Math.abs(turn) > 2 ? 1 + 40 * slope[k] ** 2 * TRAIL_TYPES[type].half ** 0.5 : 1), s);      // sharp turns belong on gentle ground
  }
  if (end < 0) return null;
  const places = [b];
  for (let s = back[end]; s >= 0; s = back[s]) { const k = s >> 4, u = k % nu; places.push({ x: px(u, (k - u) / nu), z: pz(u, (k - u) / nu) }); }
  places.push(a); places.reverse();
  const fine = [a];
  for (let i = 1; i < places.length; i++) {
    const p = places[i - 1], q = places[i], m = Math.max(1, Math.round(dist(p, q)));
    for (let j = 1; j <= m; j++) fine.push({ x: p.x + (q.x - p.x) * j / m, z: p.z + (q.z - p.z) * j / m });
  }
  return fine;
}
const layPath = (a, b, id, type, open = false) => easeClimb(skirtHills(wobblyPath(a, b, id), open), type, open);
// Each: { type, pts, from, to }. Its first point is `from`, and its last `to`; a dead end has no `to`, and its `from` is the trail it branches off (`npm test` asks).
/** @type {Trail[]} */ export const trails = trailEdges.map((e, id) => ({ type: TRAIL_TYPES[e.type], pts: layPath(trailNodes[e.a], trailNodes[e.b], id, e.type), from: trailNodes[e.a], to: trailNodes[e.b] }));
for (let i = 0; i < CFG.spurCount; i++) {        // dead-end small paths branching off the network
  let a, from;
  for (let tries = 0; tries < 20; tries++) {     // not from a building's doorstep
    from = trails[Math.floor(rng() * trails.length)];
    a = from.pts[Math.floor(rng() * from.pts.length)];
    if (cabins.every(c => dist(a, c) > 25)) break;
  }
  const ang = rng() * Math.PI * 2, len = 50 + rng() * 110;
  trails.push({ type: TRAIL_TYPES[2], pts: layPath(a, { x: inside(a.x + Math.cos(ang) * len), z: inside(a.z + Math.sin(ang) * len) }, 100 + i, 2, true), from });
}
for (const c of cabins) {                        // and the few steps from where the trails meet to the door
  const f = BUILDINGS[c.kind].front, pts = [];
  for (let s = 4.5; s >= 0.5; s -= 1) pts.push(local(c, 0, f + s));
  trails.push({ type: TRAIL_TYPES[2], pts, from: c.door });
}
const trailIndex = new PointIndex(10);
for (const { pts, type } of trails) for (const p of pts) trailIndex.add(p.x, p.z, type);
const halfWidth = type => type.half;
// Distance to the edge of the nearest trail (negative = on it).
/** @param {number} x @param {number} z @param {number} [reach] @returns {number} */ export const trailEdge = (x, z, reach = 1) => trailIndex.dist(x, z, reach, halfWidth);
// The trail you are standing on, or null.
/** @param {number} x @param {number} z @returns {TrailType | null} */ export const trailTypeAt = (x, z) => trailIndex.dist(x, z, 1, halfWidth) < 0.45 ? trailIndex.last : null;

lap('world: trails');
// ───────────────────────── Corridors and the beacon ─────────────────────────
// You leave the start along a taped corridor and come in to the finish along another. Both follow
// a trail. The finish beacon stands beside the trail where the finish corridor begins; the
// corridor leads from it to the finish line, where time is taken.
function alongTrail(node, metres) {              // the widest trail out of a node, as far as `metres` along it
  let best = null;
  trailEdges.forEach((e, id) => {
    if (e.a !== node && e.b !== node) return;
    const out = trails[id].pts, end = out.at(e.a === node ? Math.min(metres, out.length - 1) : -Math.min(metres, out.length - 1) - 1);
    const rank = e.type + (slopeAt(end.x, end.z) > 0.3 || marshAt(end.x, end.z) ? 3 : 0);     // and none that ends on a steep slope or in a marsh, if there is another
    if (!best || rank < best.rank) best = { e, id, rank };
  });
  const all = best.e.a === node ? trails[best.id].pts : [...trails[best.id].pts].reverse(), pts = [all[0]];
  for (let i = 1, len = 0; i < all.length - 1 && len < metres; i++) { len += dist(all[i - 1], all[i]); pts.push(all[i]); }
  return { pts, half: trails[best.id].type.half };
}
// Each corridor: `pts` every metre in the direction you run it, and `half`, the trail's half-width.
/** @type {Corridor[]} */ export const corridors = [alongTrail(0, CFG.startCorridor), alongTrail(1, CFG.finishCorridor)];
corridors[1].pts.reverse();
for (const c of corridors) {
  const xs = c.pts.map(p => p.x), zs = c.pts.map(p => p.z);
  c.box = [Math.min(...xs) - 40, Math.max(...xs) + 40, Math.min(...zs) - 40, Math.max(...zs) + 40];
}
// Distance to the centre line of the nearer corridor; Infinity when it is more than 40 m away.
/** @param {number} x @param {number} z */ export function corridorDist(x, z) {
  let best = Infinity;
  for (let i = 0; i < corridors.length; i++) {
    const { pts, box } = corridors[i];
    if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) continue;
    for (const p of pts) best = Math.min(best, (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z));
  }
  return Math.sqrt(best);
}
// Which way you face on the start line: along the corridor (see `forward` in state.js).
export const startHeading = (() => {
  const ahead = corridors[0].pts[Math.min(8, corridors[0].pts.length - 1)];
  return Math.atan2(start.x - ahead.x, start.z - ahead.z);
})();
/** @type {Place} */ export const beacon = (() => {                   // beside the trail, on whichever side is dry
  const { pts: [a, b], half } = corridors[1], len = dist(a, b) || 1, off = half + 1.1;
  const sides = [1, -1].map(s => ({ x: a.x - (b.z - a.z) / len * off * s, z: a.z + (b.x - a.x) / len * off * s }));
  return sides.find(p => streamDist(p.x, p.z) > 3 && !marshAt(p.x, p.z)) ?? sides[0];
})();
courseMarks.push(beacon);
// The tapes as they hang: a stake every 5 m down both sides of a corridor, clear of its trail, and the tape straight from one to the next. Those of the finish corridor begin 3 m
// past the beacon, which stands beside the trail at its entrance (27.8): so its flag, signs and devices are clear of them, seen from every side (27.10), and it can be walked up to from every side.
export const stakes = /** @type {Place[]} */ ([]), tapes = /** @type {Tape[]} */ ([]);
// Across the corridors: the start line, which you stand on at first, the end of the start corridor, and the finish line. Each goes from `a` to `b`, straight across the way
// you run, (ux, uz); `half` is half its length. The banners and posts stand on them (gfx/props.js), and src/corridors.js says what they and the tapes mean to a runner.
export const lines = /** @type {Lines} */ ({});
{
  const bars = (a, b) => corridors.some(c => c.pts.some((q, j) => j && crosses(c.pts[j - 1], q, a, b)));
  const nearest = (a, b) => {                        // how near a piece of tape comes to the way
    const dx = b.x - a.x, dz = b.z - a.z, long = dx * dx + dz * dz || 1;
    return Math.min(...corridors.flatMap(c => c.pts.map(q => { const f = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / long)); return Math.hypot(a.x + dx * f - q.x, a.z + dz * f - q.z); })));
  };
  const ends = corridors.map((corridor, k) => {
    const { pts, half } = corridor, side = Math.max(2, half + 0.9), last = pts.length - 1;
    return [-1, 1].map(s => {
      const stake = i => stakeBeside(corridor, i, s);
      let prev = null, from = 0;
      const first = stakes.length;
      for (let i = k ? mouthAt(pts) : 0; i <= last; i += Math.min(5, Math.max(1, last - i))) {
        let round = [stake(i)];
        if (prev && bars(prev, round[0])) {        // round the outside of a sharp bend it would lie across the way: there it goes round by the fewest stakes more that leave the way its width
          for (let n = 2; n <= i - from; n++) {
            const more = Array.from({ length: n }, (_, k) => stake(from + Math.round((i - from) * (k + 1) / n)));
            if (more.every((p, k) => !bars(more[k - 1] ?? prev, p) && nearest(more[k - 1] ?? prev, p) > side * 0.75)) { round = more; break; }
          }
        }
        for (const p of round) {
          stakes.push(p);
          if (prev && !bars(prev, p)) tapes.push({ a: prev, b: p });      // where that is not to be had, the side stays open
          prev = p;
        }
        from = i;
        if (i === last) break;
      }
      return [stakes[first], prev];
    });
  });
  const across = (p, from, to, half) => {
    const len = dist(from, to) || 1, ux = (to.x - from.x) / len, uz = (to.z - from.z) / len;
    return { x: p.x, z: p.z, ux, uz, half, a: { x: p.x + uz * half, z: p.z - ux * half }, b: { x: p.x - uz * half, z: p.z + ux * half } };
  };
  const [out, home] = corridors.map(c => c.pts), wide = i => Math.max(2.3, dist(...ends[i].map(e => e[1])) / 2);      // from tape to tape, and not less than the banner's 4.6 m
  lines.start = across(out[0], out[0], out[Math.min(2, out.length - 1)], dist(ends[0][0][0], ends[0][1][0]) / 2);
  lines.away = across(out.at(-1), out.at(-4) ?? out[0], out.at(-1), wide(0));
  lines.finish = across(home.at(-1), home.at(-4) ?? home[0], home.at(-1), wide(1));
}

lap('world: corridors and the beacon');
// ───────────────────────── Vegetation ─────────────────────────
// 0 = open land, 1 = forest, 2 = thicket
const clearings = cabins.map(c => [{ x: c.x, z: c.z }, 17]);         // round where each building was first put (it may be set back a little at the end); the landmarks add theirs
const openPlaces = new Float64Array(3 * (3 + clearings.length + 2)), openUp = () => openPlaces.set([[start, 12], [finish, 12], [beacon, 8], ...clearings].flatMap(([p, r]) => [p.x, p.z, r * r]));      // with room for the church's and the tower's: none is there as long as its radius is 0
openUp();     // in one row of numbers: this is asked for every tree and every corner of the ground, several times over
const vegWide = steadyNoise(), vegFine = steadyNoise();
/** @param {number} x @param {number} z */ export function vegClass(x, z) {
  for (let i = 0; i < openPlaces.length; i += 3) {
    const dx = x - openPlaces[i], dz = z - openPlaces[i + 1];
    if (dx * dx + dz * dz < openPlaces[i + 2]) return 0;
  }
  if (corridorDist(x, z) < 4) return 0;                              // corridors are mown strips
  const v = vegWide(x / 120 + 200, z / 120 + 300) * 0.75 + vegFine(x / 45 + 400, z / 45 + 500) * 0.25;
  return v < 0.33 ? 0 : v > 0.67 ? 2 : 1;
}
// Fern patches: knee-high undergrowth in the forest that slows you a little.
const fernPatch = steadyNoise();
export const fernNoise = (x, z) => fernPatch(x / 60 + 700, z / 60 + 800) > 0.7;
// Which trees grow where, and so what lies on the ground under them: src/woods.js. It asks for the streams as they are when it is asked, so only after "The streams' lines and ends" are its answers the last.
export const { speciesOf, shapeOf, reigning, litterAt } = woodsOf({ baseAt, heights: GH.filter((_, i) => i % 13 === 0), streamDist, marshAt, vegClass });
const LOW_BRANCHES = new Set(['spruce', 'fir', 'larch', 'willow']);      // for branchRoom(), far below, which the landmarks ask before that
/** @param {number} x @param {number} z */ export const fernAt = (x, z) => fernNoise(x, z) && vegClass(x, z) === 1 && !marshAt(x, z);

lap('world: vegetation');
// ───────────────────────── Buildings ─────────────────────────
// What stands around each building, and the footprints you cannot walk through. A footprint is a
// box: { x, z, rot, cos, sin, hw, hd } with half-sizes hw across and hd deep, and r reaching its corners.
/** @type {Block[]} */ export const blocks = [];
/** @type {Outbuilding[]} */ export const outbuildings = [];  // { kind: woodshed | outhouse | woodpile, x, z, rot, home (index into cabins) }
const footprint = (p, rot, w, d) => ({ x: p.x, z: p.z, rot, cos: Math.cos(rot), sin: Math.sin(rot), hw: w / 2, hd: d / 2, r: Math.hypot(w, d) / 2 });
// Most places are far from every building, and this is asked some hundred thousand times: so the squares of 16 m that any footprint comes within ROUND metres of are noted, which
// is as far as a margin of 5.5 m reaches at its corners.
const ROUND = 8, SQUARES = Math.ceil(2 * EXT / 16), byBlock = new Uint8Array(SQUARES * SQUARES), squareOf = v => Math.floor((v + EXT) / 16);
const noteBlock = b => { const r = b.r + ROUND; for (let i = squareOf(b.x - r); i <= squareOf(b.x + r); i++) for (let j = squareOf(b.z - r); j <= squareOf(b.z + r); j++) byBlock[i * SQUARES + j] = 1; };
const addBlock = (p, rot, w, d) => noteBlock(blocks[blocks.push(footprint(p, rot, w, d)) - 1]);
const wallsOf = c => BUILDINGS[c.kind].walls.map(([x, z, w, d]) => footprint(local(c, x, z), c.rot, w, d));
// How far outside the whole of a building p is, what is open between its walls counted as inside.
const outside = (c, p) => { const { w, d } = BUILDINGS[c.kind], cos = Math.cos(c.rot), sin = Math.sin(c.rot), dx = p.x - c.x, dz = p.z - c.z; return Math.max(Math.abs(dx * cos - dz * sin) - w / 2, Math.abs(dx * sin + dz * cos) - d / 2); };
// Is this point inside a footprint, or within `margin` of one?
/** @param {number} x @param {number} z @param {number} [margin] */ export const inBlock = (x, z, margin = 0) => {
  if (margin <= 5.5 && !byBlock[Math.floor((x + EXT) / 16) * SQUARES + Math.floor((z + EXT) / 16)]) return false;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i], dx = x - b.x, dz = z - b.z, far = b.hw + b.hd + 2 * margin;
    if (dx * dx + dz * dz > far * far) continue;   // farther off than its corners are
    if (Math.abs(dx * b.cos - dz * b.sin) < b.hw + margin && Math.abs(dx * b.sin + dz * b.cos) < b.hd + margin) return true;
  }
  return false;
};
cabins.forEach((c, i) => {
  const size = BUILDINGS[c.kind], second = i >= 3, side = rng() < 0.5 ? 1 : -1;      // no two homesteads on a map are alike
  if (c.kind === 'lodge') addBlock(local(c, 0, 1), c.rot, size.w, size.d + 2);       // the porch is part of it
  else addBlock(c, c.rot, size.w, size.d);
  const has = { cabin: second ? ['yard', 'woodpile'] : ['woodshed', 'outhouse'], lodge: second ? ['woodshed', 'outhouse'] : ['yard', 'woodpile', 'outhouse'], barn: second ? ['yard'] : [] }[c.kind];
  const spot = {                 // where it stands in the building's frame, its turn, and its footprint
    woodshed: [side * (size.w / 2 + 3.2), -1, 0, 3, 1.7],
    outhouse: [-side * (size.w / 2 + 3.4), -(size.d / 2 + 2.6), 0, 1.2, 1.2],
    woodpile: [-side * (size.w / 2 + 0.42), -0.3, Math.PI / 2, 2.6, 0.7],            // against the side wall, under the eaves
  };
  for (const kind of has) {
    if (kind === 'yard') { c.yard = { hw: size.w / 2 + 6, back: size.d / 2 + 5, front: size.front + 3 }; continue; }
    const [lx, lz, turn, w, d] = spot[kind], p = local(c, lx, lz);
    if (trailEdge(p.x, p.z) < Math.hypot(w, d) / 2 + 0.8) continue;                  // a trail got there first
    outbuildings.push({ kind, ...p, rot: c.rot + turn, home: i });
    addBlock(p, c.rot + turn, w, d);
  }
});

lap('world: buildings');
// ───────────────────────── Fences ─────────────────────────
// Field fences are straight runs with one corner; a yard fence goes round a building. They break
// where a trail or stream passes (which is also the yard's gate), and you can climb them.
/** @type {Place[][]} */ export const fenceLines = [];    // runs of points 1 m apart, for the map and for distance queries
/** @type {Place[]} */ export const fencePosts = [];    // { x, z }
/** @type {[Place, Place][]} */ export const fenceRails = [];    // [postA, postB]
let fenceIndex = new PointIndex(10);
function setFence(run) {
  if (run.length < 5) return;                      // too short to be a fence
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
function layFence(corners, yard) {
  let run = [];
  const flush = () => { setFence(run); run = []; };
  for (let s = 0; s + 1 < corners.length; s++) {
    const p = corners[s], q = corners[s + 1], n = Math.max(1, Math.round(dist(p, q)));
    for (let j = 0, m = s + 2 === corners.length ? n + 1 : n; j < m; j++) {       // the last stretch runs right to its end
      const x = p.x + (q.x - p.x) * j / n, z = p.z + (q.z - p.z) * j / n;
      if (trailEdge(x, z) < 2 || streamDist(x, z) < 2 || corridorDist(x, z) < 5 || (yard ? inBlock(x, z, 0.5) : cabins.some(cb => Math.hypot(x - cb.x, z - cb.z) < 17))) flush();
      else run.push({ x, z });
    }
  }
  flush();
}
for (const c of cabins) if (c.yard) {
  const { hw, back, front } = c.yard, at = [[hw, front], [hw, -back], [-hw, -back], [-hw, front]].map(([lx, lz]) => local(c, lx, lz));
  at.forEach((p, j) => layFence([p, at[(j + 1) % 4]], true));         // side by side, so every corner gets a post
}
for (let i = 0; i < CFG.fenceCount; i++) {
  const a = pick((p, k) => vegClass(p.x, p.z) !== 2 && dist(p, start) > 30 && dist(p, finish) > 30
    && cabins.every(c => dist(p, c) > 25) && fenceLines.every(l => dist(p, l[0]) > 150 * k), HALF - 40);
  const ang = rng() * Math.PI * 2, bend = (rng() < 0.5 ? 1 : -1) * (0.9 + rng() * 0.7), l1 = 50 + rng() * 90, l2 = 40 + rng() * 80;
  const b = { x: inside(a.x + Math.cos(ang) * l1, 10), z: inside(a.z + Math.sin(ang) * l1, 10) };
  const c = { x: inside(b.x + Math.cos(ang + bend) * l2, 10), z: inside(b.z + Math.sin(ang + bend) * l2, 10) };
  layFence([a, b, c], false);
}
/** @param {number} x @param {number} z */ export const fenceDist = (x, z) => fenceIndex.dist(x, z);

lap('world: fences');
// ───────────────────────── Hunting stands and log stacks ─────────────────────────
// Small things that are on the map and tell you where you are.
/** @type {HuntingStand[]} */ export const stands = [];        // { x, z, rot }: a hide on stilts just inside the forest, looking out over open ground
for (let i = 0; i < FORMAT.stands; i++) {
  let view = 0;
  const p = pick((q, k) => {
    if (vegClass(q.x, q.z) !== 1 || trailEdge(q.x, q.z) < 5 || !clearOf(q, 40) || corridorDist(q.x, q.z) < 12 || slopeAt(q.x, q.z) > 0.2
      || streamDist(q.x, q.z) < 5 || fenceDist(q.x, q.z) < 4 || marshAt(q.x, q.z)
      || cabins.some(c => dist(q, c) < 50) || stands.some(s => dist(q, s) < 140 * k)) return false;
    for (let n = 0; n < 8; n++) {
      const a = n * Math.PI / 4 + 0.3, sx = Math.sin(a), sz = Math.cos(a);
      if (vegClass(q.x + sx * 9, q.z + sz * 9) === 0 && vegClass(q.x + sx * 24, q.z + sz * 24) === 0) { view = a; return true; }
    }
    return false;
  }, HALF - 30);
  stands.push({ ...p, rot: view + Math.PI });                         // its back, where the ladder is, is to the forest
  addBlock(p, view + Math.PI, 2, 2);
}
/** @type {LogStack[]} */ export const logStacks = [];     // { x, z, rot, big }: timber stacked beside a road or path, the logs lying along it
for (let tries = 0; logStacks.length < FORMAT.logStacks && tries < 900; tries++) {
  const t = trails[Math.floor(rng() * trails.length)], j = 10 + Math.floor(rng() * Math.max(1, t.pts.length - 20)), s = rng() < 0.5 ? 1 : -1, big = rng() < 0.5;
  if (t.type.half < 0.7 || t.pts.length < 40) continue;
  const a = t.pts[j - 3], b = t.pts[j + 3], len = dist(a, b) || 1, off = t.type.half + 3.5;    // clear of the bank beside the trail
  const p = { x: t.pts[j].x - (b.z - a.z) / len * s * off, z: t.pts[j].z + (b.x - a.x) / len * s * off };
  if (Math.abs(p.x) > HALF - 20 || Math.abs(p.z) > HALF - 20 || vegClass(p.x, p.z) === 2 || trailEdge(p.x, p.z) < 2.3 || slopeAt(p.x, p.z) > 0.14
    || !clearOf(p, 30) || corridorDist(p.x, p.z) < 8 || streamDist(p.x, p.z) < 5 || fenceDist(p.x, p.z) < 3 || marshAt(p.x, p.z)
    || cabins.some(c => dist(p, c) < 30) || blocks.some(k => dist(p, k) < 12) || logStacks.some(o => dist(p, o) < 90)) continue;
  const rot = Math.atan2(b.x - a.x, b.z - a.z);
  logStacks.push({ ...p, rot, big });
  addBlock(p, rot, big ? 2.3 : 1.9, 4.6);
}

lap('world: hunting stands and log stacks');
// ───────────────────────── Foxes and boulders ─────────────────────────
const REACH = FORMAT.foxOffTrail ? 6 : 2;        // how many cells of 10 m round a place are asked for a trail
const offTrail = (q, k) => { const d = trailEdge(q.x, q.z, REACH); return d > CFG.foxOffTrail[0] && d < CFG.foxOffTrail[1] / k; };
/** @type {Fox[]} */ export const foxes = [];
const foxHeard = FORMAT.firm && heardFrom(start, baseAt, (x, z) => vegClass(x, z) > 0);
const tooClose = p => dist(p, start) <= FORMAT.foxFromStart || dist(p, beacon) <= FORMAT.foxFromBeacon || foxes.some(f => dist(p, f) <= FORMAT.foxApart);
for (let anew = 0; foxes.length < CFG.foxCount;) {
  const far = k => FORMAT.firm ? 1 : k;            // Classic's distances never bend, nor that a fox is heard at the start; the rest does where there is no better place
  // course-setting rules: far enough from the start, the beacon, the finish and each other; a few
  // metres off a trail, as they are usually set; not beside a cabin and not standing in water
  const fits = (q, k) => dist(q, start) > FORMAT.foxFromStart * far(k) && dist(q, beacon) > FORMAT.foxFromBeacon * far(k) && dist(q, finish) > FORMAT.foxFromBeacon * far(k)
    && foxes.every(f => dist(q, f) > FORMAT.foxApart * far(k)) && !onHill(q) && slopeAt(q.x, q.z) < Math.min(0.38, 0.28 / k)
    && offTrail(q, k) && cabins.every(c => dist(q, c) > 40 * k) && blocks.every(b => dist(q, b) > b.r + 8)
    && streamDist(q.x, q.z) > 5 && fenceDist(q.x, q.z) > 5 && !marshAt(q.x, q.z) && (!foxHeard || foxHeard(q.x, q.z)), p = pick(fits);
  // Foxoring's eight fill the land, and so may Classic's five: where they leave no room for the last, all of them are placed anew.
  if (CFG.circle ? tooClose(p) && anew++ < 30 : FORMAT.firm && !fits(p, 1) && (anew++ < 30 || tooClose(p) || !foxHeard(p.x, p.z))) { foxes.length = 0; continue; }
  foxes.push({ ...p, found: false, code: FOX_CODES[foxes.length], color: FOX_COLORS[foxes.length] });
}
// Foxoring: the circle printed on the map for each fox. Its middle is some way off the fox, from a source of its own, and all of it is on the map.
/** @type {Circle[]} */ export const circles = [];
if (CFG.circle) {
  const own = mulberry32(seed ^ 0xf0c5), { radius: r, off: [least, most] } = CFG.circle;
  for (const f of foxes) for (let p; circles.at(-1)?.code !== f.code;) {
    const a = own() * 2 * Math.PI, d = Math.sqrt(least * least + own() * (most * most - least * least));      // each square metre as likely as the next
    p = { x: f.x + Math.cos(a) * d, z: f.z + Math.sin(a) * d, r, code: f.code };
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF - r) circles.push(p);
  }
}
/** @type {Round[]} */ export const boulders = [];
const boulderFits = q => trailEdge(q.x, q.z) > 4 && cabins.every(c => dist(q, c) > 12) && clearOf(q, 10) && corridorDist(q.x, q.z) > 5
  && foxes.every(f => dist(q, f) > 6) && streamDist(q.x, q.z) > 4 && fenceDist(q.x, q.z) > 3 && !inBlock(q.x, q.z, 5);
for (let i = 0; i < CFG.boulderCount; i++) {
  const b = pick(boulderFits, HALF - 20);          // two may overlap: see "Boulders apart"
  b.r = 0.9 + rng() * 1.5;
  boulders.push(b);
}
// round things you cannot run through (buildings are `blocks`; trees are handled by their own index)
/** @type {Round[]} */ export const obstacles = boulders.map(b => ({ x: b.x, z: b.z, r: b.r * 0.95 }));

lap('world: foxes and boulders');
// ───────────────────────── Plants ─────────────────────────
// Forest is open under the canopy; thickets are dense young growth that only slows you.
/** @type {Tree[]} */ export const trees = [];         // { x, z, k (size), cls, rot, hue, sat, lit }, and `pole` for those that make the stands (end of this file)
const treeIndex = new PointIndex(4);
const atFox = (x, z) => { for (const f of foxes) if ((x - f.x) * (x - f.x) + (z - f.z) * (z - f.z) < 9) return true; return false; };
const atBoulder = (x, z) => { for (const o of obstacles) if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < (o.r + 1.5) * (o.r + 1.5)) return true; return false; };
// The trees within some 24 m of a boulder, noted as they are planted: "Boulders apart" asks for them, and to go through all trees again takes long.
const byBoulders = new PointIndex(12), CELLS = Math.ceil(2 * EXT / 12), aboutBoulders = new Uint8Array(CELLS * CELLS);
for (const b of boulders) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) aboutBoulders[(Math.floor((b.x + EXT) / 12) + dx) * CELLS + Math.floor((b.z + EXT) / 12) + dz] = 1;
const planted = t => { trees.push(t); if (aboutBoulders[Math.floor((t.x + EXT) / 12) * CELLS + Math.floor((t.z + EXT) / 12)]) byBoulders.add(t.x, t.z, t); };
(() => { for (let i = 0, ext = EXT - 20, n = Math.round(CFG.treeDensity * 4 * ext * ext); i < n; i++) {   // the forest runs on past the map
  const x = (rng() * 2 - 1) * ext, z = (rng() * 2 - 1) * ext, cls = vegClass(x, z), roll = rng();
  if (cls === 0 || (cls === 1 && roll > CFG.forestFill)) continue;
  if (cls === 1 && treeIndex.dist(x, z) < 1.4) continue;             // trunks leave room to pass between them
  if (marshAt(x, z) && rng() > 0.1) continue;
  if (trailEdge(x, z) < 1.6 || streamDist(x, z) < 2 || fenceDist(x, z) < 1 || corridorDist(x, z) < 3.5 || atFox(x, z)) continue;
  if (atBoulder(x, z) || inBlock(x, z, 1.3)) continue;
  const k = cls === 2 ? 0.38 + rng() * 0.34 : 0.75 + rng() * 0.8;
  planted({ x, z, k, cls, rot: rng() * 6.283, hue: rng(), sat: rng(), lit: rng() });
  if (cls === 1) treeIndex.add(x, z, 0.24 * k + 0.3);                // full-grown trunks block; radius includes you
} })();
// Calls fn({ x, z, data: radius }) for every full-grown tree close to (x, z).
/** @param {number} x @param {number} z @param {(trunk: { x: number, z: number, data: number }) => void} fn */ export const eachTreeNear = (x, z, fn) => treeIndex.each(x, z, 1, fn);

lap('world: trees');
/** @type {Fern[]} */ export const ferns = [];         // { x, z, k, rot }, on a jittered grid so a patch reads as a patch
const patchHere = steadyNoise();                 // fernNoise() again, with a memory of its own: the places asked for between these lie elsewhere
(() => { for (let gz = -HALF - 40; gz < HALF + 40; gz += 1.7) for (let gx = -HALF - 40; gx < HALF + 40; gx += 1.7) {
  if (!(patchHere(gx / 60 + 700, gz / 60 + 800) > 0.7)) continue;
  const x = gx + (rng() - 0.5) * 1.6, z = gz + (rng() - 0.5) * 1.6;
  if (!fernAt(x, z) || trailEdge(x, z) < 0.6 || streamDist(x, z) < 1 || inBlock(x, z, 0.3)) continue;
  ferns.push({ x, z, k: 0.7 + rng() * 0.8, rot: rng() * 6.283 });
} })();
lap('world: ferns');
/** @type {Reed[]} */ export const reeds = [];         // { x, z, k } tufts standing in the marshes
for (const m of marshes) for (let i = 0, n = Math.round(m.r * m.r * 0.6); i < n; i++) {
  const a = rng() * 6.283, d = Math.sqrt(rng()) * m.r * 1.3, x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d;
  if (marshAt(x, z) && trailEdge(x, z) > 0.5) reeds.push({ x, z, k: 0.6 + rng() * 0.8 });
}

// A trail that leaves the door at a slant can cut a corner of the building. Then the building, with
// what stands round it, is moved the shortest way that takes its walls off the trail, all of a road's
// width: by a metre or two as a rule. Where there is no such place, off its middle line at least. This comes last because all of the above was measured from where it stood.
{
  const wall = (b, p, sx = 0, sz = 0) => {         // how far outside the footprint p is, were it moved by (sx, sz)
    const dx = p.x - b.x - sx, dz = p.z - b.z - sz;
    return Math.max(Math.abs(dx * b.cos - dz * b.sin) - b.hw, Math.abs(dx * b.sin + dz * b.cos) - b.hd);
  };
  cabins.forEach((c, i) => {
    const near = p => within(p.x, p.z, c, 18), own = blocks.filter(b => within(b.x, b.z, c, 10));
    const fence = fenceLines.flat().filter(near).map(p => [p, 0]);                     // nor into a fence, its own yard's above all
    const offTrails = (wide, most) => {                    // whether there is such a place no further off than `most`; if so, it is there now
      const close = trails.flatMap(t => t.pts.filter(near).map(p => [p, wide ? t.type.half : 0]));
      if (close.every(([p, half]) => own.every(b => wall(b, p) > half))) return true;
      close.push(...fence);
      for (let r = 0.1; r < most; r += 0.1) for (let a = 0; a < 16; a++) {
        const sx = Math.cos(a * Math.PI / 8) * r, sz = Math.sin(a * Math.PI / 8) * r;
        if (close.some(([p, half]) => own.some(b => wall(b, p, sx, sz) < Math.max(0.3, half + 0.1)))) continue;
        for (const o of [c, ...own, ...outbuildings.filter(o => o.home === i)]) { o.x += sx; o.z += sz; }
        own.forEach(noteBlock);
        return true;
      }
      return false;
    };
    if (offTrails(true, 3.5)) return;
    // No room: it may be a dead-end path that happened to end against the building. Such a path stops short of the walls, and one that branched off what is cut away goes with it.
    for (const trail of trails.filter(t => t.from.pts)) {
      const { pts } = trail;
      if (!pts.some(p => own.some(b => wall(b, p) < 0))) continue;
      const into = pts.findIndex(p => own.some(b => wall(b, p) < 0.3));
      const drop = (gone, of) => {
        for (const p of gone) trailIndex.remove(p.x, p.z, of.type);
        for (const t of trails.filter(t => t.from === of && gone.some(p => p.x === t.pts[0].x && p.z === t.pts[0].z))) { trails.splice(trails.indexOf(t), 1); drop(t.pts, t); }
      };
      drop(pts.splice(Math.max(2, into - 2)), trail);
    }
    offTrails(true, 3.5) || offTrails(true, 6) || (FORMAT.firm && offTrails(true, 10)) || offTrails(false, 3.5);       // further only in Classic: one Foxoring course in a hundred would have another building place by it
  });
}

lap('world: plants');
// ───────────────────────── Hayracks ─────────────────────────
// On some of the barns' sites a double hayrack stands instead: on some three maps of four where there is one barn (82 % in Sprint, 64 % in Foxoring), and on one of Classic's two. The barn is
// changed for it only now, so that all else was set down round a barn and stays where it is, the trails to it and its yard too; only the last steps to
// its front are shorter, for it is deeper. Where it would stand in a trail or a fence the barn stays, which is why nine in ten try.
{
  const roll = mulberry32((seed ^ 0x4a7c01) >>> 0)(), barns = cabins.filter(c => c.kind === 'barn');
  for (const c of barns.length > 1 ? roll < 0.5 ? barns : [...barns].reverse() : barns.filter(() => roll < 0.9)) {
    const rack = { x: c.x, z: c.z, rot: c.rot, kind: 'hayrack' }, steps = trails.find(t => t.from === c.door && !t.to), [a] = steps.pts, b = steps.pts.at(-1), len = dist(a, b);
    if (trails.some(t => t !== steps && t.pts.some(p => outside(rack, p) < t.type.half + 0.1)) || fenceLines.some(run => run.some(p => outside(rack, p) < 0.3))) continue;
    const on = s => ({ x: a.x + (b.x - a.x) * s / len, z: a.z + (b.z - a.z) * s / len });
    let far = 0;
    while (far + 0.1 < len && outside(rack, on(far + 0.1)) >= 0.5) far += 0.1;
    if (far < 0.8) continue;
    for (const p of steps.pts) trailIndex.remove(p.x, p.z, steps.type);
    const n = Math.round(far);
    steps.pts.splice(0, Infinity, a, ...Array.from({ length: n }, (_, i) => on(far * (i + 1) / n)));
    for (const p of steps.pts) trailIndex.add(p.x, p.z, steps.type);
    c.kind = 'hayrack';
    blocks.splice(blocks.findIndex(k => k.x === c.x && k.z === c.z), 1, ...wallsOf(c));
    wallsOf(c).forEach(noteBlock);
    break;
  }
}

// ───────────────────────── Landmarks ─────────────────────────
// A church and a lookout tower on heights, each with a trail up to its door, bee houses at the edges of meadows and ruins in the forest: FORMAT.landmarks of them.
// They are set into the land as it is by now and draw from a source of their own, and they keep so far away from
// all that is placed or put right after this that nothing of it moves: only trees and ferns give way to them.
const ruins = [];
let fernGivesWay = () => false;    // whether a fern stood where a landmark, its clearing or its trail is now: asked at the end, where all the ferns are gone through anyway
// In a ruin, or less than 1.3 m outside it: between its walls there would be room for a tree, but none is to stand there.
/** @param {number} x @param {number} z */ export const inRuin = (x, z) => { for (let i = 0; i < ruins.length; i++) if (within(x, z, ruins[i], 8) && outside(ruins[i], { x, z }) < 1.3) return true; return false; };
(() => {
  if (!FORMAT.landmarks) return;
  const own = mulberry32((seed ^ 0x2c9b17) >>> 0), LIMIT = HALF - 45, REACH_UP = 320;
  const CLEARING = { church: 20, tower: 12 };      // metres round them without trees
  const far = (p, list, r) => list.every(o => !within(p.x, p.z, o, r));
  // "Boulders apart", below, moves a boulder that overlaps another or has a low branch in it, by where the trees stand about it: nothing may change there.
  // Near a stream any tree may yet turn out to be a willow, for the streams' lines are not the last ones here (woods.js): so each of them counts as one.
  const branches = (t, r) => streamDist(t.x, t.z, 4) < 40 ? Math.max(3 * t.k, branchRoom(t, r)) : branchRoom(t, r);
  const restless = boulders.filter(b => {
    if (boulders.some(o => o !== b && within(o.x, o.z, b, o.r + b.r))) return true;
    let clear = true;
    byBoulders.each(b.x, b.z, 1, ({ data: t }) => { if (clear && within(t.x, t.z, b, 12) && dist(t, b) < b.r + branches(t, b.r)) clear = false; });
    return !clear;
  });
  // A stream that ends on the map is led on from there, by a way that is clear of trails and trees.
  const ends = streams.filter(pts => Math.max(Math.abs(pts.at(-1).x), Math.abs(pts.at(-1).z)) <= HALF).flatMap(pts => pts.slice(-16).filter((_, i) => i % 5 === 0));
  // Where no trail may be laid: circles, as x, z and the radius squared in one row of numbers, and round the lines.
  const shut = [], keepOff = (list, r) => { for (const p of list) shut.push(p.x, p.z, (typeof r === 'function' ? r(p) : r) ** 2); };
  keepOff(foxes, 26); keepOff(courseMarks, 40); keepOff(restless, 18); keepOff(boulders, 5.5); keepOff(marshes, m => m.r * 1.3 + 8); keepOff(ends, 30); keepOff(stands, 14); keepOff(logStacks, 7); keepOff(cabins, 17);
  const isShut = (x, z) => {
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 14) return true;
    for (let i = 0; i < shut.length; i += 3) { const dx = x - shut[i], dz = z - shut[i + 1]; if (dx * dx + dz * dz < shut[i + 2]) return true; }
    return streamDist(x, z) < 8.5 || fenceDist(x, z) < 3.5 || corridorDist(x, z) < 12;
  };
  // Whether a building and what is cut down `r` metres round it may stand at p.
  const isFree = (p, r, fence) => far(p, cabins, FORMAT.worldSize < 1000 ? 75 : 90) && far(p, foxes, 45) && far(p, courseMarks, 60) && corridorDist(p.x, p.z) > 25 + r / 2 && streamIndex.dist(p.x, p.z, 2) > 12
    && marshes.every(m => !within(p.x, p.z, m, m.r * 1.3 + 8 + r)) && far(p, ends, 30 + r) && fenceIndex.dist(p.x, p.z, 2) > fence && far(p, stands, r + 6) && far(p, logStacks, 14) && far(p, boulders, 13) && far(p, restless, r + 14);
  const fallOf = c => { const { w, d } = BUILDINGS[c.kind], h = [[-1, -1], [0, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([x, z]) => { const p = local(c, x * w / 2, z * d / 2); return baseAt(p.x, p.z); }); return Math.max(...h) - Math.min(...h); };

  // ── heights ──
  // How far a place stands above the land 100 m round it, on a net of 20 m.
  const STEP = 20, over = Math.ceil(HALF / STEP) + 6, n = 2 * over + 1, H = new Float32Array(n * n), ring = [[5, 0], [4, 3], [3, 4], [0, 5], [-3, 4], [-4, 3], [-5, 0], [-4, -3], [-3, -4], [0, -5], [3, -4], [4, -3]].map(([x, z]) => x + n * z);
  for (let i = 0; i < n * n; i++) H[i] = baseAt((i % n - over) * STEP, (Math.floor(i / n) - over) * STEP);
  const heights = [], inner = Math.floor(LIMIT / STEP);
  for (let iz = over - inner; iz <= over + inner; iz++) for (let ix = over - inner; ix <= over + inner; ix++) {
    const i = iz * n + ix, h = H[i];
    let sum = 0;
    for (let k = 0; k < 12; k++) sum += H[i + ring[k]];
    const up = h - sum / 12;
    if (up > 5.5) heights.push({ x: (ix - over) * STEP, z: (iz - over) * STEP, h, up, top: [1, -1, n, -n, n + 1, n - 1, 1 - n, -n - 1].every(d => H[i + d] <= h) });
  }
  // The trail up to a door, from the best place for it to branch off: { pts, from }, or null.
  const layUp = (c, type) => {
    const { front } = BUILDINGS[c.kind], ways = [];
    for (const t of trails) if (t.to || t.from.pts) for (let i = 3; i < t.pts.length - 2; i += 6) {      // not from the last steps to a door
      const p = t.pts[i];
      if (!within(p.x, p.z, c, REACH_UP)) { i += 12; continue; }
      const d = dist(p, c);
      if (d > 24) ways.push({ p, from: t, cost: d + 4 * Math.abs(baseAt(p.x, p.z) - baseAt(c.x, c.z)) });
    }
    ways.sort((a, b) => a.cost - b.cost);
    const tried = [];
    for (const { p: a, from } of ways) {
      if (tried.length === 2) break;
      if (!far(a, tried, 60) || isShut(a.x, a.z)) continue;
      tried.push(a);
      // Its front looks towards where the trail comes from, or as nearly as it stands level.
      const way = Math.atan2(a.x - c.x, a.z - c.z), turns = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4].map(t => ({ rot: way + t, fall: fallOf({ ...c, rot: way + t }) + Math.abs(t) * 0.3 })).sort((p, q) => p.fall - q.fall);
      c.rot = turns[0].rot; c.door = local(c, 0, front + 4.5);
      if (fallOf(c) > 1.1 || isShut(c.door.x, c.door.z) || Math.abs(baseAt(c.door.x, c.door.z) - baseAt(c.x, c.z)) > 1.2) continue;
      const pts = easeClimb(wobblyPath(a, c.door, 300 + cabins.length), type);
      if (steepest(pts).g <= GRADE.most[type] + GRADE.spare && !meetsItself(pts, 2 * TRAIL_TYPES[type].half + 4) && pts.every((p, i) => !isShut(p.x, p.z) && outside(c, p) > 1.5 && (i < 14 || trailIndex.dist(p.x, p.z) > 6))) return { pts, from };
      for (const p of pts) laid.remove(p.x, p.z, null);
    }
    return null;
  };
  const onHeight = (kind, type) => {
    const r = CLEARING[kind], others = cabins.filter(c => c.kind === 'church' || c.kind === 'tower'), apart = FORMAT.worldSize < 1000 ? 160 : 200;
    const list = kind === 'tower' ? heights.filter(p => p.top).sort((p, q) => q.h - p.h)            // the highest there is
      : heights.map(p => ({ ...p, rank: Math.min(p.up, 12) - 5 * fallAtBase(p, 6.5) + 3 * own() })).sort((p, q) => q.rank - p.rank);
    let tries = 0;
    for (const { x, z } of list) {
      const c = { x, z, kind, rot: 0, door: null };
      if (fallAtBase(c, kind === 'church' ? 6.5 : 3.5) > 1.3 || !far(c, others, apart) || !isFree(c, r, 15) || trailIndex.dist(x, z, 2) < 14) continue;
      if (++tries > 6) return false;
      cabins.push(c);                              // the trail goes round it
      const way = layUp(c, type);
      if (!way) { cabins.pop(); continue; }
      const steps = [];
      for (let s = 4.5; s >= 0.5; s -= 1) steps.push(local(c, 0, BUILDINGS[kind].front + s));
      const added = [{ type: TRAIL_TYPES[type], pts: way.pts, from: way.from, to: c.door }, { type: TRAIL_TYPES[2], pts: steps, from: c.door }];
      trails.push(...added); newOnes.push(...added);
      for (const t of added) for (const p of t.pts) { trailIndex.add(p.x, p.z, t.type); newTrails.add(p.x, p.z, t.type); }
      clearings.push([{ x, z }, r]);
      return true;
    }
    return false;
  };
  const fallAtBase = (p, r) => { let low = Infinity, high = -Infinity; for (let i = 0; i < 8; i++) { const h = baseAt(p.x + Math.cos(i * 0.7854) * r, p.z + Math.sin(i * 0.7854) * r); low = Math.min(low, h); high = Math.max(high, h); } return high - low; };
  const newTrails = new PointIndex(10), newOnes = [];

  // ── the edge of a meadow, and the depth of the wood ──
  const somewhere = () => ({ x: (own() * 2 - 1) * LIMIT, z: (own() * 2 - 1) * LIMIT });
  const SUNNY = [0.4, 0.65, 0.15, 0.9, -0.1, 1.15, -0.35, 1.4];       // which way a bee house looks: between south (0) and south-east (0.79), or as near to that as may be
  const beehouse = () => {
    let best = null;
    for (let i = 0; i < 6000 && !(best?.k < 3); i++) {
      const p = somewhere();
      if (vegClass(p.x, p.z) !== 0) continue;
      const trail = trailEdge(p.x, p.z, 5), kind = 'beehouse';
      if (trail < 8 || trail > 40 || fallAtBase(p, 3) > 0.7) continue;
      const is = (c, open, places) => places.every(([x, z]) => { const q = local(c, x, z); return (vegClass(q.x, q.z) === 0) === open; });
      const k = SUNNY.findIndex(rot => is({ ...p, rot }, false, [[0, -7], [-4, -9], [4, -9]]) && is({ ...p, rot }, true, [[-3, 0], [3, 0], [0, 7], [-5, 12], [5, 12], [0, 20]]));
      if (k >= 0 && !(best?.k <= k) && isFree(p, 4, 6)) best = { k, c: { ...p, kind, rot: SUNNY[k] } };
    }
    if (best) cabins.push(best.c);
    return !!best;
  };
  const ruin = () => {
    for (let i = 0; i < 3000; i++) {
      const c = { ...somewhere(), kind: 'ruin', rot: 0 };
      if (vegClass(c.x, c.z) !== 1 || trailIndex.dist(c.x, c.z, 3) < 28 || fallAtBase(c, 5) > 0.9 || !isFree(c, 7, 9)) continue;
      if ([[9, 0], [-9, 0], [0, 9], [0, -9]].some(([x, z]) => vegClass(c.x + x, c.z + z) !== 1)) continue;
      c.rot = own() * 6.283;
      cabins.push(c); ruins.push(c);
      return true;
    }
    return false;
  };

  const build = { church: () => onHeight('church', 1), tower: () => onHeight('tower', 2), beehouse, ruin }, kinds = ['church', 'tower', 'beehouse', 'ruin'];
  for (let i = 3; i > 0; i--) { const j = Math.floor(own() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  shun = (x, z) => isShut(x, z) ? 30 : 0;
  let left = FORMAT.landmarks;
  for (const kind of [...kinds, 'beehouse', 'ruin']) {       // where one finds no place the next has its turn
    if (!left || !build[kind]()) continue;
    left--;
    const c = cabins.at(-1);
    for (const b of wallsOf(c)) { blocks.push(b); noteBlock(b); }
    keepOff([c], kind === 'ruin' ? 28 : 17);     // no trail to the next one comes near a ruin
  }
  shun = null;

  // ── what stood there before ──
  const set = cabins.slice(CFG.cabinCount), cleared = clearings.slice(CFG.cabinCount);
  const M = Math.ceil(EXT / 10) + 1, touched = new Uint8Array(4 * M * M), touch = (p, r) => {        // the squares of 10 m that any of it reaches into: nearly all trees stand in others
    for (let i = Math.floor((p.x - r) / 10); i <= Math.floor((p.x + r) / 10); i++) for (let j = Math.floor((p.z - r) / 10); j <= Math.floor((p.z + r) / 10); j++) touched[(i + M) * 2 * M + j + M] = 1;
  };
  for (const t of newOnes) for (const p of t.pts) touch(p, 3);
  for (const [c, r] of cleared) touch(c, r);
  for (const c of set) touch(c, 9);
  const taken = (p, trail, wall) => newTrails.dist(p.x, p.z, 1, halfWidth) < trail || cleared.some(([c, r]) => within(p.x, p.z, c, r)) || set.some(c => within(p.x, p.z, c, 9) && wall(c, p));
  const givesWay = (p, trail, wall) => touched[(Math.floor(p.x / 10) + M) * 2 * M + Math.floor(p.z / 10) + M] && taken(p, trail, wall), atTree = (c, p) => outside(c, p) < 1.3, atFern = (c, p) => inBlock(p.x, p.z, 0.3);
  let kept = 0;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!givesWay(t, 1.6, atTree)) { if (kept !== i) trees[kept] = t; kept++; continue; }
    if (t.cls === 1) treeIndex.remove(t.x, t.z, 0.24 * t.k + 0.3);
    byBoulders.remove(t.x, t.z, t);
  }
  trees.length = kept;
  fernGivesWay = f => givesWay(f, 0.6, atFern);
  openUp();
})();

lap('world: landmarks');
// ───────────────────────── The course as set ─────────────────────────
// The shortest way round: out of the start corridor, every fox in the best order, the beacon, and
// down the finish corridor. The time limit follows from it.
export const course = (() => {
  let best = Infinity;
  const visit = (at, left, len) => {
    if (len >= best) return;
    if (!left.length) { best = Math.min(best, len + dist(at, beacon)); return; }
    left.forEach((f, i) => visit(f, left.filter((_, j) => j !== i), len + dist(at, f)));
  };
  visit(corridors[0].pts.at(-1), foxes, CFG.startCorridor);
  const length = best + CFG.finishCorridor;
  return { length, limitMin: Math.max(15, Math.ceil(length / CFG.limitPace / 300) * 5) };
})();

lap('world: the course as set');
// ───────────────────────── The streams' lines and ends ─────────────────────────
export const BENCH = { margin: 0.5, bank: 1.7 };    // metres of level ground beside a trail, and the width of each bank
// A drain leads from one side of a trail to the other, so a stream can neither rise under a road or a
// path nor end there: it is cut back to where it is clear of the trail's bank. This comes after all
// that keeps away from streams has its place, and what comes later asks `laidDist` where the stream
// was laid, so that nothing else about a seed's world moves with it.
const laidIndex = new PointIndex(10);
const laidDist = (x, z) => laidIndex.dist(x, z);
{
  for (const pts of streams) for (const p of pts) laidIndex.add(p.x, p.z, p);
  // On the floor of a gully a stream was laid in steps, from one side to the other and back at every
  // point. Such a stretch is drawn out to the line down its middle; a joint of two streams stays put.
  for (const pts of streams) {
    const sharp = pts.map((b, i) => {              // which way it turns sharply at each point: 1, -1, or 0 where it does not
      const a = pts[i - 1], c = pts[i + 1];
      if (!a || !c) return 0;
      const turn = Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z));
      return Math.abs(turn) > 0.7 ? Math.sign(turn) : 0;
    });
    const steps = new Uint8Array(pts.length), LEAST = 5, ROUND = 5;       // so many turns in a row make a stretch; and so many points before and after it are eased with it
    for (let i = 0; i < pts.length; i++) if (sharp[i]) {
      const from = i;
      while (sharp[i + 1] === -sharp[i]) i++;
      if (i - from + 1 >= LEAST) steps.fill(1, Math.max(1, from - ROUND), Math.min(pts.length - 1, i + ROUND + 1));
    }
    if (!steps.includes(1)) continue;
    let line = pts.map(p => ({ x: p.x, z: p.z }));
    for (let pass = 0; pass < 4; pass++) line = line.map((p, i) => {
      if (!steps[i]) return p;
      const a = line[i - 1], b = line[i + 1];
      return { x: (a.x + 2 * p.x + b.x) / 4, z: (a.z + 2 * p.z + b.z) / 4 };
    });
    const out = [];                                // the points there are closer together now: spaced out again
    for (let i = 0; i < pts.length; i++) {
      if (!steps[i]) { out.push(pts[i]); continue; }
      let to = i;
      while (steps[to]) to++;
      const way = line.slice(i - 1, to + 1), far = [0];
      for (let k = 1; k < way.length; k++) far.push(far[k - 1] + dist(way[k - 1], way[k]));
      const n = Math.max(1, Math.round(far.at(-1) / 1.5));
      for (let m = 1, k = 1; m < n; m++) {
        const s = far.at(-1) * m / n;
        while (far[k] < s) k++;
        const f = (s - far[k - 1]) / (far[k] - far[k - 1]);
        out.push({ x: way[k - 1].x + (way[k].x - way[k - 1].x) * f, z: way[k - 1].z + (way[k].z - way[k - 1].z) * f });
      }
      i = to - 1;
    }
    for (const p of pts) streamIndex.remove(p.x, p.z, p);
    pts.splice(0, pts.length, ...out);
    for (const p of pts) streamIndex.add(p.x, p.z, p);
  }
  const CLEAR = 4;                                 // points: a shorter piece of open water before the next trail goes too
  const edge = p => trailIndex.dist(p.x, p.z, 1, type => type.half < 0.5 ? -Infinity : type.half);       // a small path is forded, and has no bank
  for (const pts of streams) for (const end of [false, true]) {
    const at = i => pts[end ? pts.length - 1 - i : i];
    if (edge(at(0)) > 1.5) continue;
    let cut = 0;
    for (let i = 0; i < pts.length && i < cut + CLEAR; i++) if (edge(at(i)) < BENCH.margin + BENCH.bank) cut = i + 1;
    for (const p of end ? pts.splice(pts.length - cut) : pts.splice(0, cut)) streamIndex.remove(p.x, p.z, p);
  }
}

// ───────────────────────── Stream channels ─────────────────────────
// Streams run in a shallow channel: lower the ground grid near them. Done last, so nothing above
// (which all works from heightAt) is affected; groundAt() and the mesh pick the channel up.
const cut = new Float32Array(GH.length);           // how far each point of the grid has been lowered
{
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

lap('world: stream channels');
// ───────────────────────── Marsh pools ─────────────────────────
// Standing water in the marshes: hollows a few strides across. Each has a level of its own, just
// under the lowest ground around it, so it lies level however the marsh slopes, and its shore is
// wherever the ground rises through that level. Where a stream ends in a marsh it runs into one.
// They are made after the course is set and draw from a source of their own, so nothing else
// about a seed's world depends on them.
/** @type {Pool[]} */ export const pools = [];         // { x, z, rx, rz, cos, sin, level, depth }: an ellipse, the height of its water, and how deep its middle is
export const POOL = { depth: 0.24, under: 0.04, shore: 1.3 };     // how deep the hollow is in its middle, how far the water lies under the lowest ground around, and how far out the shore can be
const poolIndex = new PointIndex(10);
{
  const roll = mulberry32((seed ^ 0x51ed270b) >>> 0);
  const dry = [...boulders, ...foxes, beacon];     // a pool gives way to what was there before it: its water reaches out to about 1.2 (as poolReach() counts), at most
  // Null where the ground around tilts too much to hold water, and where one of those would stand in it.
  const add = (x, z, rx, rz, turn, tilt = 0.3) => {
    const cos = Math.cos(turn), sin = Math.sin(turn);
    let low = Infinity, high = -Infinity;
    for (let s = 0; s < 12; s++) {
      const t = s / 12 * 6.283, px = Math.cos(t) * rx * POOL.shore, pz = Math.sin(t) * rz * POOL.shore, h = baseAt(x + px * cos - pz * sin, z + px * sin + pz * cos);
      low = Math.min(low, h); high = Math.max(high, h);
    }
    if (high - low > tilt) return null;
    if (dry.some(p => {
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz > 40) return false;
      const u = (dx * cos + dz * sin) / rx, v = (dz * cos - dx * sin) / rz;
      return u * u + v * v < 1.2;
    })) return null;
    const pool = { x, z, rx, rz, cos, sin, level: low - POOL.under, depth: POOL.depth };
    pools.push(pool); poolIndex.add(x, z, pool);
    return pool;
  };
  // Lowers the ground along some points as the streams' valleys were, and returns how to undo it.
  const carve = pts => {
    const was = [];
    for (const p of pts) for (let iz = Math.round((p.z + EXT) / GRID) - 1, z1 = iz + 2; iz <= z1; iz++) for (let ix = Math.round((p.x + EXT) / GRID) - 1, x1 = ix + 2; ix <= x1; ix++) {
      const j = ix + GN1 * iz, deep = 0.7 * (1 - Math.hypot(-EXT + ix * GRID - p.x, -EXT + iz * GRID - p.z) / 6);
      if (ix < 0 || iz < 0 || ix > GN || iz > GN || deep <= cut[j]) continue;
      was.push([j, cut[j], GH[j]]);
      GH[j] -= deep - cut[j]; cut[j] = deep;
    }
    return () => { for (const [j, c, h] of was.reverse()) { cut[j] = c; GH[j] = h; } };
  };
  // A stream that found no room for a pool where it ends is led on, or from a little sooner, in a bend
  // to the nearest place in its marsh that has room; failing that it ends in a puddle; and where there is no level place for one either
  // (its marsh is steep, or a trail and a fence shut it in), it ends before the last trail it crosses, or runs on out of its marsh to where the land is level.
  const leadOn = (pts, rx, rz, turn) => {
    const end = (j, more, k, tilt) => {            // the stream up to its point j, then `more`, and a pool at the end of that
      const e = more.at(-1) ?? pts[j], undo = carve(more);
      pts.pool = add(e.x, e.z, rx * k, rz * k, turn, tilt);
      if (!pts.pool) { undo(); return false; }
      for (const p of pts.splice(j + 1)) { streamIndex.remove(p.x, p.z, p); laidIndex.remove(p.x, p.z, p); }
      for (const p of more) { pts.push(p); streamIndex.add(p.x, p.z, p); laidIndex.add(p.x, p.z, p); }
      for (const s of streams) if (s.into === pts) while (s.length > s.joint + 1 && !pts.includes(s.at(-1).on)) { const p = s.pop(); streamIndex.remove(p.x, p.z, p); laidIndex.remove(p.x, p.z, p); }      // what is cut off, another may have shared
      pts.keep = Math.min(pts.keep ?? 0, j);
      return true;
    };
    const room = (e, r, dryLand) => (dryLand || marshAt(e.x, e.z)) && trailEdge(e.x, e.z) > r + 1.5 && !inBlock(e.x, e.z, r) && pools.every(p => dist(p, e) > p.rx * POOL.shore + r);
    const level = (q, r) => { const h = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([x, z]) => baseAt(q.x + x, q.z + z)); return Math.max(...h) - Math.min(...h) < 0.6; };
    let starts = [];                               // from its last point clear of a trail back to the trail before that
    for (let j = pts.length - 1; j > 10 && j > pts.length - 30 && j >= (pts.keep ?? 0); j--) if (trailEdge(pts[j].x, pts[j].z) > 1.5) starts.push(j); else if (starts.length) break;
    const near = new Map(), treesBy = j => { if (!near.has(j)) near.set(j, trees.filter(o => within(o.x, o.z, pts[j], 90))); return near.get(j); };      // on a steep marsh thousands of ways are looked at
    const bend = (reach, further, dryLand) => { for (const k of [0.7, 0.45]) for (const j of starts) for (let far = 4.5; far < reach; far += dryLand ? 3 : 1.5) for (let a = 0; a < 13; a++) {
      const e = pts[j], b = pts[j - 4], way = Math.atan2(e.z - b.z, e.x - b.x), to = way + (a % 2 ? 1 : -1) * Math.ceil(a / 2) * 0.26, r = rx * k * POOL.shore;
      const q = { x: e.x + Math.cos(to) * far, z: e.z + Math.sin(to) * far };
      if (further && !level(q, r) || !room(q, r, dryLand) || pools.some(p => dist(p, q) < p.rx * POOL.shore + r + 6) || heightAt(q.x, q.z) > heightAt(e.x, e.z) + 0.25) continue;
      const n = Math.round(far / 1.5), mx = e.x + Math.cos(way) * far * 0.4, mz = e.z + Math.sin(way) * far * 0.4, more = [];
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; more.push({ x: e.x * u * u + 2 * mx * u * t + q.x * t * t, z: e.z * u * u + 2 * mz * u * t + q.z * t * t }); }
      if (more.some((p, i) => trailEdge(p.x, p.z) < 1.5 || fenceDist(p.x, p.z) < 2 || inBlock(p.x, p.z, 2.5) || corridorDist(p.x, p.z) < 5
        || heightAt(p.x, p.z) > heightAt(e.x, e.z) + 0.4 || i > 2 && streams.some(s => s.some((o, m) => (s !== pts || m < j - 4) && within(p.x, p.z, o, 4)))
        || dry.some(o => within(p.x, p.z, o, 4)) || treesBy(j).some(o => within(p.x, p.z, o, 2)))) continue;
      if (end(j, more, k, 0.6)) return true;
    } return false; };
    const puddle = () => { for (const k of [0.45, 0.3]) for (const j of starts) if (room(pts[j], rx * k * POOL.shore) && end(j, [], k, 0.8)) return true; return false; };
    if (bend(26) || puddle()) return;
    const lastStretch = starts;
    starts = pts.map((p, j) => j).filter(j => j > 10 && j > pts.length - 60 && j >= (pts.keep ?? 0) && trailEdge(pts[j].x, pts[j].z) > 1.5).reverse();
    if (bend(26, true) || puddle()) return;
    starts = lastStretch;
    if (bend(80, true, true) || !pts.keep) return;
    // Another stream joins it so near its end that this end had to stay, and a trail runs just beyond. Then the other gives up points they share, down to the one where they meet.
    starts = pts.map((p, j) => j).filter(j => j >= pts.met && j < pts.keep && trailEdge(pts[j].x, pts[j].z) > 1.5).reverse();
    puddle() || bend(26);
  };
  // Leads a stream into the one it comes to: from its last point, or a little sooner, in a bend to a point of
  // the other that is clear of trails, and on down the other's own line for up to JOINT points, as thin as it is
  // by then (src/gfx/terrain.js fades a stream out at its end). If only a trail lies between them it goes under it.
  const JOINT = 4, CLEAR = BENCH.margin + BENCH.bank;
  const turnAt = (a, b, c) => ((b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)) / (dist(a, b) * dist(b, c));      // the cosine: 1 is straight on
  const joinUp = (pts, but = null, near = 16) => {            // `but`: not into this one. `near`: how far off the other may be
    const last = pts.length - 1, e = pts[last], ways = [], runsInto = s => { while (s && s !== pts) s = s.into; return s === pts; };
    for (const main of streams) if (main !== but && !runsInto(main)) main.forEach((q, k) => {
      const ahead = main[k + 1];
      if (!ahead || !within(q.x, q.z, e, near) || trailEdge(q.x, q.z) < CLEAR) return;
      for (let j = last; j > 10 && j > last - 9 && j >= (pts.keep ?? 0); j--) {
        const a = pts[j], b = pts[j - 3], far = dist(a, q), l = dist(a, b), m = dist(q, ahead), u = [(a.x - b.x) / l, (a.z - b.z) / l], v = [(ahead.x - q.x) / m, (ahead.z - q.z) / m], w = [(q.x - a.x) / far, (q.z - a.z) / far];
        if (far < 1.5 || trailEdge(a.x, a.z) < CLEAR) continue;
        ways.push({ main, k, j, far, u, v, cost: far + (last - j) + 4 * (1 - u[0] * w[0] - u[1] * w[1]) + 10 * (1 - v[0] * w[0] - v[1] * w[1]) });       // short, and with the other's flow
      }
    });
    ways.sort((a, b) => a.cost - b.cost);
    // Wanted: [so many points in common with the other, and no turn from one point to the next sharper than one with this cosine]. A strip of water that turns by
    // more than some 40° in a step folds over itself at the inside of the bend. A trail to go under is worse than any of it.
    for (const under of [false, true]) for (const [least, bend] of [[JOINT, 0.77], [3, 0.77], [2, 0.77], [JOINT, 0.6], [2, 0.6], [1, -1]]) for (const { main, k, j, far, u, v } of ways) {
      const a = pts[j], q = main[k], n = Math.max(1, Math.round(far / 1.5)), more = [], h = far * 0.35;
      for (let i = 1; i < n; i++) {
        const t = i / n, o = 1 - t, c0 = o * o * o, c1 = 3 * o * o * t, c2 = 3 * o * t * t, c3 = t * t * t;
        more.push({ x: a.x * c0 + (a.x + u[0] * h) * c1 + (q.x - v[0] * h) * c2 + q.x * c3, z: a.z * c0 + (a.z + u[1] * h) * c1 + (q.z - v[1] * h) * c2 + q.z * c3 });
      }
      const shared = [];
      for (let i = k; i < main.length && i < k + JOINT && trailEdge(main[i].x, main[i].z) >= CLEAR; i++) {
        const o = main[i], p = shared.at(-1) ?? more.at(-1) ?? a, b = shared.at(-2) ?? more.at(-1) ?? a;
        if (i > k && turnAt(b, p, o) < Math.max(bend, 0.6)) break;
        shared.push(o);
      }
      if (shared.length < least || [a, ...more, q].some((p, i, line) => i < line.length - 1 && turnAt(line[i - 1] ?? pts[j - 1], p, line[i + 1]) < bend)) continue;
      if (more.some(p => !under && trailEdge(p.x, p.z) < CLEAR || fenceDist(p.x, p.z) < 1.5 || inBlock(p.x, p.z, 2) || corridorDist(p.x, p.z) < 4 || heightAt(p.x, p.z) > heightAt(a.x, a.z) + 0.3
        || dry.some(o => within(p.x, p.z, o, 3)) || trees.some(o => within(p.x, p.z, o, 1.9)) || pools.some(o => within(p.x, p.z, o, o.rx * POOL.shore + 2))
        || streams.some(s => s !== pts && s !== main && s.some(o => within(p.x, p.z, o, 3))))) continue;
      for (const p of pts.splice(j + 1)) { streamIndex.remove(p.x, p.z, p); laidIndex.remove(p.x, p.z, p); }
      carve(more);
      pts.joint = pts.length + more.length;        // from here on its points are the other's
      for (const o of shared) more.push({ x: o.x, z: o.z, on: o });
      for (const p of more) { pts.push(p); streamIndex.add(p.x, p.z, p); laidIndex.add(p.x, p.z, p); }
      pts.into = main;
      main.met = Math.max(main.met ?? 0, k);       // the last place another meets it
      main.keep = Math.max(main.keep ?? 0, k + pts.length - pts.joint - 1);      // no pool may cut it off above that point
      return true;
    }
  };
  // One that others come to is led on first: its last points may be cut off by that, and those the others share with it must stay (`keep`).
  const waiting = new Set(streams.filter(pts => { const e = pts.at(-1); return !pts.endsInMarsh && Math.max(Math.abs(e.x), Math.abs(e.z)) <= HALF; }));
  const joinInTurn = (pts, but) => {
    waiting.delete(pts);
    const e = pts.at(-1);
    for (const s of [...waiting]) if (waiting.has(s) && s.slice(-9).some(p => within(p.x, p.z, e, 16))) joinInTurn(s, pts);
    if (!joinUp(pts, but) && but) waiting.add(pts);      // where only the one that comes to it is near, it is asked again after that one
  };
  const comes = [...waiting];
  for (const pts of streams) if (waiting.has(pts)) joinInTurn(pts);
  for (const pts of comes) if (!pts.into) joinUp(pts, null, 24);     // cut back from a trail that runs along just where they meet, both: one course in three hundred
  for (const pts of streams) if (pts.endsInMarsh) {
    const rx = 3.6 + roll() * 1.2, rz = 2.8 + roll() * 0.8, turn = roll() * 3.14, last = pts.length - 1;
    pts.pool = null;
    // Where there is no room at its very end, for a trail or a slope, the stream ends in a pool a
    // little sooner; but not on the other side of a trail, and still in its marsh.
    for (let j = last, dryShod = false; j > last - 14 && j >= (pts.keep ?? 0) && !pts.pool; j--) {
      const e = pts[j], edge = trailEdge(e.x, e.z);
      if (!marshAt(e.x, e.z) || edge < 1.5 && dryShod) break;                                      // a ford or a drain
      if (edge < 1.5) continue;                                                                    // it ends in a ford: it can as well end before it
      dryShod = true;
      const room = Math.min(1, (Math.min(edge, 30) - 1.5) / (rx * POOL.shore));                     // it stops short of a trail
      for (const [k, tilt] of [[1, 0.3], [1, 0.6], [0.7, 0.6], [0.45, 0.6]]) if (!pts.pool && k <= room && !inBlock(e.x, e.z, rx * k * POOL.shore)
        && pools.every(p => dist(p, e) > (p.rx + rx * k) * POOL.shore)) pts.pool = add(e.x, e.z, rx * k, rz * k, turn, tilt);
      if (pts.pool) for (const p of pts.splice(j + 1)) { streamIndex.remove(p.x, p.z, p); laidIndex.remove(p.x, p.z, p); }
    }
    const mouth = pts.at(-1);
    if (!pts.pool && streams.some(s => s !== pts && s.some(p => dist(p, mouth) <= 4))) joinUp(pts);      // it runs into another stream there
    if (!pts.pool && !pts.into) leadOn(pts, rx, rz, turn);
  }
  // Where the hollows of two pools ran into each other, or nearly, the upper one's bank fell away into the lower one, and its water was let down by up to 0.36 m
  // ("room for the water" below): the ground's net then comes up through the water well inside its ellipse, and little of it is left to see. So LAND metres stay between two hollows: a pool that
  // comes nearer to an earlier one is made as much smaller, or left out where less than LEAST of its size would be left. Later ones still ask for all of it, as first laid.
  const LAND = 1, LEAST = 0.7, laid = [...pools], half = (p, ux, uz) => Math.hypot(p.rx * (ux * p.cos + uz * p.sin), p.rz * (uz * p.cos - ux * p.sin)) * POOL.shore;       // how far its hollow reaches that way
  for (const m of marshes) for (let n = Math.round(m.r * 0.8), i = 0; i < n; i++) {
    const a = roll() * 6.283, d = Math.sqrt(roll()) * m.r * 1.1, x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d;
    const rx = 1.9 + roll() * 2.4, rz = 1.5 + roll() * 1.5, turn = roll() * 3.14, reach = rx * POOL.shore;
    if (!marshAt(x, z) || trailEdge(x, z) < reach + 1.5 || streamDist(x, z) < reach + 2.2 || inBlock(x, z, reach + 0.5)) continue;
    if (laid.some(p => (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < (p.rx + rx) * (p.rx + rx) * 1.7)) continue;      // no two run into each other: their levels differ
    const pool = add(x, z, rx, rz, turn);
    if (!pool) continue;
    laid.push(pool);
    const size = pools.reduce((k, p) => { const d = dist(p, pool), ux = (p.x - x) / d, uz = (p.z - z) / d; return p === pool || d > 14 ? k : Math.min(k, (d - LAND - half(p, ux, uz)) / half(pool, ux, uz)); }, 1);
    if (size === 1) continue;
    pools.pop(); poolIndex.remove(x, z, pool);
    if (size > LEAST) add(x, z, rx * size, rz * size, turn);
  }
}
// How far inside a pool (x, z) is: under 1 in the water, 0 at its middle; 9 where there is none.
let poolHere = null;
function poolReach(x, z) {
  let best = 9;
  poolHere = null;
  poolIndex.each(x, z, 1, q => {
    const p = q.data, dx = x - p.x, dz = z - p.z, u = (dx * p.cos + dz * p.sin) / p.rx, v = (dz * p.cos - dx * p.sin) / p.rz, qq = u * u + v * v;
    if (qq < best) { best = qq; poolHere = p; }
  });
  return best;
}
// Whether (x, z) is under a pool's water: the shore is where the ground comes up through its level.
/** @param {number} x @param {number} z */ export function poolAt(x, z) {
  if (poolReach(x, z) >= POOL.shore * POOL.shore) return false;
  const pool = poolHere;
  return groundAt(x, z) < pool.level - 0.02;
}

lap('world: marsh pools');
// ───────────────────────── Trail benches, stream beds and crossings ─────────────────────────
// A trail across a hillside is cut level into it: flat from side to side, with a bank up on one
// side and down on the other. Along its length it still climbs and falls with the ground.
//
// Inside its shallow valley a stream runs in a channel of its own: a level bed between earth
// banks, falling steadily downstream, with the water lying in it.
//
// Where the two meet, a road or a path keeps its level and crosses on a bank of earth, and the
// stream goes under it: through a pipe under a road, through a drain roofed with stone slabs under
// a path. A small path gives way instead and goes down through the water: a ford.
//
// The marsh pools are hollowed out here too. All of it is done last, like the stream valleys:
// groundAt() and the ground mesh pick it up.
export const CHANNEL = { flat: 0.7, bank: 1.4, depth: 0.45, water: 0.16 };   // half the bed's width, the width of each bank, how deep it is cut, how deep the water lies in it
export const benchCells = new Uint8Array(GN * GN);  // 1 for every cell of the ground grid that a bench or a channel reaches into
/** @type {Crossing[]} */ export const crossings = [];     // { kind: 'pipe' | 'slab' | 'ford', x, y, z, a, b (where the stream goes in and comes out, for a drain, and the way `out` of it; null where the stream rises right at the trail), dir (downstream), along (the trail's direction), level (the trail's height) }
{
  const TRAIL = 0, SMALL = 1, STREAM = 2;
  const lines = trails.map(t => ({ kind: t.type.half < 0.5 ? SMALL : TRAIL, type: t.type, pts: t.pts, flat: t.type.half + BENCH.margin, bank: BENCH.bank, h: t.pts.map(p => baseAt(p.x, p.z)) }));
  const index = new PointIndex(4);
  const enter = (line, t) => line.pts.forEach((p, i) => {
    index.add(p.x, p.z, { t, i });
    const reach = line.flat + line.bank * (line.wide ? 2 : 1) + 0.2, cell = v => Math.floor((v + EXT) / GRID);
    for (let iz = cell(p.z - reach); iz <= cell(p.z + reach); iz++) for (let ix = cell(p.x - reach); ix <= cell(p.x + reach); ix++)
      if (ix >= 0 && iz >= 0 && ix < GN && iz < GN) benchCells[ix + GN * iz] = 1;
  });
  lines.forEach(enter);
  const poolCells = new Uint8Array(GN * GN);       // the cells a pool reaches into: the only ones where one is looked for
  for (const p of pools) {
    const reach = Math.max(p.rx, p.rz) * POOL.shore + 0.3, cell = v => Math.floor((v + EXT) / GRID);
    for (let iz = cell(p.z - reach); iz <= cell(p.z + reach); iz++) for (let ix = cell(p.x - reach); ix <= cell(p.x + reach); ix++)
      if (ix >= 0 && iz >= 0 && ix < GN && iz < GN) benchCells[ix + GN * iz] = poolCells[ix + GN * iz] = 1;
  }
  // The point of a line nearest to (x, z), looking at the two stretches that meet at its point i.
  const near = { d: 0, level: 0, at: 0 };
  const nearest = (line, i, x, z) => {
    const { pts, h } = line;
    near.d = Infinity;
    for (let j = Math.max(0, i - 1); j <= i && j < pts.length - 1; j++) {
      const a = pts[j], b = pts[j + 1], dx = b.x - a.x, dz = b.z - a.z;
      const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const dd = Math.hypot(x - a.x - dx * f, z - a.z - dz * f);
      if (dd < near.d) { near.d = dd; near.level = h[j] + (h[j + 1] - h[j]) * f; near.at = j + f; }
    }
    return near;
  };

  // ── each stream's bed, and where it meets a trail ──
  const COVER = { road: 0.85, path: 0.66 };         // how far a trail's surface is above the bed of the drain under it
  // The trail whose bench is nearest: how far outside its level top (x, z) is. Where a small path
  // meets a road or a path and the stream passes under the larger one, it is the larger one, however
  // near the small path is: the ground there is the larger one's (see `closed` below).
  const trailOver = (x, z) => {
    let best = null, large = null;
    index.each(x, z, 2, q => {
      const line = lines[q.data.t];
      if (line.kind === STREAM) return;             // the one it joins
      const n = nearest(line, q.data.i, x, z), out = n.d - line.flat;
      if (!best || out < best.out) best = { out, line, level: n.level, at: n.at };
      if (line.kind === TRAIL && (!large || out < large.out)) large = { out, line, level: n.level, at: n.at };
    });
    if (large && large.out < large.line.bank / 2) best = large;
    if (best) best.large = large ? large.out : Infinity;
    return best;
  };
  const drains = [], dugs = [], most = new Map();   // `most`: how high the water may stand at a point, where a low bank has set that (see "room for the water")
  // The heights of a stream's bed and water. Worked out again for a stream whose water has to lie lower.
  const lies = new Map();                          // for each stream: `natural` (how low the land and the trails put its bed), `banks`, `ramps`
  const setLevels = pts => {
    const n = pts.length, { natural: lowest, banks, ramps } = lies.get(pts), joint = pts.into ? pts.joint : n, mouth = pts[joint]?.on, left = [];      // `left`: how far it is from each point to the joint
    for (let i = joint, far = 0; i >= 0 && pts.into; i--) { if (i < joint) far += dist(pts[i], pts[i + 1]); left[i] = far; }
    let bed = Infinity, y = Infinity;
    pts.forEach((p, i) => {
      const ramp = ramps[i];
      let natural = lowest[i];
      if (left[i] < 5) natural = Math.min(natural, mouth.bed + 0.3 * left[i]);        // down to the other's bed over its last metres
      if (most.has(p)) natural = Math.min(natural, most.get(p) - CHANNEL.water * ramp);
      // Always downhill, the bed and the water: where the bed is level and the water gets deeper, as it does below the source, the bed goes down and not the water up.
      y = Math.min(y, Math.min(bed, natural) + CHANNEL.water * ramp);
      bed = Math.min(bed, natural, y - CHANNEL.water * ramp);
      p.bed = bed; p.y = y;
      if (mouth) { if (i >= joint) { p.bed = p.on.bed; p.y = p.on.y; } else if (p.y < mouth.y || pts.into.pool && poolReach(p.x, p.z) < POOL.shore * POOL.shore && poolHere === pts.into.pool) { p.y = mouth.y; p.bed = Math.min(p.bed, p.y - CHANNEL.water * ramp); } }      // the other's water backs up into it, as a pool's does
    });
    if (pts.pool) {
      // The pool backs up into the end of the channel, so its water can be no higher than the
      // banks there, or it would stand above the ground beside the stream.
      const pool = pts.pool, inPool = p => poolReach(p.x, p.z) < POOL.shore * POOL.shore && poolHere === pool;
      for (let i = n - 1; i >= 0 && (inPool(pts[i]) || pts[i].y < pool.level); i--) if (!inPool(pts[i])) pool.level = Math.min(pool.level, Math.max(banks[i] - POOL.under, pts[i].y));
      for (const p of pts) {
        if (inPool(p)) { p.bed = Math.min(p.bed, pool.level - CHANNEL.water); p.y = pool.level; }
        else if (p.y < pool.level) p.y = pool.level;
      }
      pool.depth = Math.max(POOL.depth, pool.level - 0.03 - pts[n - 1].bed);      // as deep in its middle as the bed that runs into it
    }
  };
  const dig = pts => {
    const n = pts.length, lowest = [], banks = [], ramps = [];      // `banks`: the lower of the two banks at each point, as the land lies
    pts.forEach((p, i) => {
      const ramp = Math.min(1, i / 6, pts.pool || pts.into ? 1 : (n - 1 - i) / 6), over = trailOver(p.x, p.z);        // a stream starts without a channel, and ends without one unless it runs into a pool or another stream
      // The bed is cut below the lower of its two banks, so that on a hillside the water still lies between them.
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = -(b.z - a.z) / l * (CHANNEL.flat + CHANNEL.bank), sz = (b.x - a.x) / l * (CHANNEL.flat + CHANNEL.bank);
      banks.push(Math.min(baseAt(p.x + sx, p.z + sz), baseAt(p.x - sx, p.z - sz)));
      let natural = Math.min(baseAt(p.x, p.z), banks[i]) - CHANNEL.depth * ramp;
      p.under = p.ford = false; p.out = over ? over.out : Infinity; p.trail = null;
      if (over && over.out < over.line.bank) {
        p.trail = over;
        if (over.line.kind === TRAIL) { natural = Math.min(natural, over.level - COVER[over.line.type.name]); p.under = over.out < over.line.bank / 2; }
        else p.ford = over.out < 0.6;
      }
      lowest.push(natural); ramps.push(ramp);
    });
    lies.set(pts, { natural: lowest, banks, ramps });
    setLevels(pts);
    // A stream that winds under a trail and straight back is under it all the way.
    for (const flag of ['under', 'ford']) pts.forEach((p, i) => {
      if (!p[flag] && pts.slice(Math.max(0, i - 3), i).some(q => q[flag]) && pts.slice(i + 1, i + 4).some(q => q[flag] === true)) p[flag] = 'between';
    });
    for (let i = 0; i < n; i++) {
      const flag = pts[i].under ? 'under' : pts[i].ford ? 'ford' : null;
      if (!flag) continue;
      let last = i;
      while (last + 1 < n && pts[last + 1][flag] && !(flag === 'ford' && pts[last + 1].under)) last++;       // a ford ends where a drain begins
      const run = pts.slice(i, last + 1);
      if (run.every(p => p[flag] !== true)) { i = last; continue; }      // the rest of that ford, past the drain
      const middle = run.filter(p => p[flag] === true).reduce((best, p) => p.out < best.out ? p : best), from = pts[Math.max(0, i - 1)], to = pts[Math.min(n - 1, last + 1)];
      const flow = Math.hypot(to.x - from.x, to.z - from.z) || 1, line = middle.trail.line, at = Math.min(line.pts.length - 2, Math.floor(middle.trail.at));
      const t0 = line.pts[at], t1 = line.pts[at + 1], tl = Math.hypot(t1.x - t0.x, t1.z - t0.z) || 1;
      const record = { x: middle.x, y: middle.bed, z: middle.z, dir: [(to.x - from.x) / flow, (to.z - from.z) / flow], along: [(t1.x - t0.x) / tl, (t1.z - t0.z) / tl], level: middle.trail.level, half: line.type.half };
      if (flag === 'ford') { const c = { kind: 'ford', ...record }; crossings.push(c); dugs.push([c, middle]); }
      else if (i > 0 && last < n - 1) {
        const c = { kind: line.type.name === 'road' ? 'pipe' : 'slab', ...record, a: null, b: null };      // its mouths are set below, once the ground is what it will be
        crossings.push(c); drains.push([c, pts, i, last]); dugs.push([c, middle]);
      }
      i = last;
    }
    // At a ford the banks are trodden down: twice as wide, so the path can get down them.
    const wide = pts.map((p, i) => 1 + Math.max(0, ...pts.slice(Math.max(0, i - 4), i + 5).map((q, k) => q.ford ? 1 - Math.abs(Math.max(0, i - 4) + k - i) / 5 : 0)));
    lines.push({ kind: STREAM, pts, flat: CHANNEL.flat, bank: CHANNEL.bank, wide, h: pts.map(p => p.bed) });
    enter(lines[lines.length - 1], lines.length - 1);
  };
  const dug = new Set(), inTurn = pts => { if (dug.has(pts)) return; dug.add(pts); if (pts.into) inTurn(pts.into); dig(pts); };       // a stream after the one it joins, whose level it meets
  streams.forEach(inTurn);

  // ── inside a bend ──
  // Between the two arms of a bend the nearest point of the trail leaps from one arm to the other, and on a slope the ground would leap with it: a cliff
  // of a metre and more right beside the trail. So there the ground goes over from the height of one arm to that of the other: it takes the mean
  // of all points of the trail that are hardly further off than the nearest. How much of that counts, goes by how much nearer another part of the trail is
  // than it would be if the trail ran straight: nothing at all along a straight one or an easy bend, which stay as they are, and all of it half way between two arms.
  const BEND = { near: 0.4, more: 0.8, from: 0.25, full: 0.5, apart: [0.3, 1.2], arc: 40, tight: 0.85 };      // how many metres further off than the nearest a point still counts, and how many more for each metre the nearest is off; the share it begins at and is whole at; how far along the trail another part begins; how much of the trail is looked at; and a piece whose ends are nearer than this share of its length is a bend
  const smooth = f => f <= 0 ? 0 : f >= 1 ? 1 : f * f * (3 - 2 * f);
  for (const line of lines) if (line.kind !== STREAM) {
    const { pts } = line, n = pts.length, wide = 2 * (line.flat + line.bank) + 1, along = line.along = new Float64Array(n);
    for (let i = 1; i < n; i++) along[i] = along[i - 1] + dist(pts[i - 1], pts[i]);
    const bent = line.bent = new Uint8Array(n);    // the points between or beside the arms of a tight bend
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n && along[j] - along[i] < BEND.arc; j++) {
      const d = dist(pts[i], pts[j]);
      if (d < wide && d < BEND.tight * (along[j] - along[i])) for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, j + 2); k++) bent[k] = 1;
    }
  }
  const inBend = ({ pts, h, along }, { d, level, at }, x, z) => {
    const i = Math.floor(at), here = along[i] + (i + 1 < pts.length ? (along[i + 1] - along[i]) * (at - i) : 0);
    let share = 0, sum = 0, high = 0;
    const reach = BEND.near + BEND.more * d;
    for (const way of [-1, 1]) for (let j = way < 0 ? i : i + 1; j >= 0 && j < pts.length; j += way) {
      const far = Math.abs(along[j] - here);
      if (far > BEND.arc) break;
      const p = pts[j], q = pts[j + 1], dj = Math.hypot(p.x - x, p.z - z), straight = Math.sqrt(d * d + far * far);
      if (far > BEND.apart[0]) share = Math.max(share, (straight - dj) / (straight - d) * Math.min(1, (far - BEND.apart[0]) / (BEND.apart[1] - BEND.apart[0])));
      if (q && dj < d + reach + 1.5) for (let k = 0; k < 1; k += 0.25) {      // every quarter of a metre, or the mean would go in steps
        const w = smooth(1 - (Math.hypot(p.x + (q.x - p.x) * k - x, p.z + (q.z - p.z) * k - z) - d) / reach);
        sum += w; high += w * (h[j] + (h[j + 1] - h[j]) * k);
      }
    }
    const f = smooth((share - BEND.from) / (BEND.full - BEND.from));
    return f && sum ? level + (high / sum - level) * f : level;
  };

  const seenT = [], seenI = [], seenD = [], seenW = [], seenH = [];         // the nearest point of each line close by
  const OUT = POOL.shore * POOL.shore;             // poolReach() counts in squares
  bench = (x, z, base) => {
    const cx = Math.floor((x + EXT) / GRID), cz = Math.floor((z + EXT) / GRID);
    if (cx < 0 || cz < 0 || cx >= GN || cz >= GN || !benchCells[cx + GN * cz]) return base;
    let n = 0;
    index.each(x, z, 1, p => {
      const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z), t = p.data.t;
      let k = 0;
      while (k < n && seenT[k] !== t) k++;
      if (k === n) { seenT[n] = t; seenD[n] = Infinity; n++; }
      if (d < seenD[k]) { seenD[k] = d; seenI[k] = p.data.i; }
    });
    // How strongly each line pulls the ground to its own height here: fully on its level part,
    // less and less across its bank.
    let trail = 0, stream = 0;
    for (let k = 0; k < n; k++) {
      const line = lines[seenT[k]], { d, level, at } = nearest(line, seenI[k], x, z);
      let bank = line.bank, w = 0;
      if (line.wide) { const j = Math.min(line.wide.length - 2, Math.floor(at)); bank *= line.wide[j] + (line.wide[j + 1] - line.wide[j]) * (at - j); }
      if (d < line.flat + bank) { const s = d <= line.flat ? 1 : 1 - (d - line.flat) / bank; w = s * s * (3 - 2 * s); }
      seenW[k] = w; seenH[k] = w && line.bent?.[seenI[k]] ? inBend(line, near, x, z) : level;
      if (line.kind === TRAIL && w > trail) trail = w; else if (line.kind === STREAM && w > stream) stream = w;
    }
    // Where a stream meets a road or a path, the upper half of the trail's bank is the trail's and
    // the stream keeps its channel through the lower half. A small path has no say against a stream.
    const s = Math.max(0, Math.min(1, trail * 2 - 1)), closed = s * s * (3 - 2 * s), open = stream * (1 - closed);
    let sumW = 0, sumH = 0, top = 0;
    for (let k = 0; k < n; k++) {
      const w = seenW[k] * (lines[seenT[k]].kind === STREAM ? 1 - closed : 1 - open);
      sumW += w; sumH += w * seenH[k];
      if (w > top) top = w;
    }
    const ground = sumW ? base + (sumH / sumW - base) * top : base;
    if (!poolCells[cx + GN * cz]) return ground;
    const in1 = poolReach(x, z);                   // a pool is a hollow: deepest in its middle, and all of it under its water
    if (in1 >= OUT) return ground;
    const floor = poolHere.level - 0.03 - poolHere.depth * Math.max(0, 1 - in1);
    if (in1 <= 1) return Math.min(ground, floor);
    const t = (in1 - 1) / (OUT - 1);               // outside it the hollow runs out into the land as it lies
    return Math.min(ground, floor + (ground - floor) * t * t * (3 - 2 * t));
  };

  // ── the drains' mouths ──
  // The ground is drawn in cells of a quarter of the grid (src/gfx/terrain.js), so the foot of a trail's bank
  // reaches further out than groundAt() has it. A mouth stands where the ground as drawn is down on the
  // stream's bed, for the width of the opening and a step out from it; the drain is as long as that takes.
  const CELL = GRID / 4, cornerAt = (i, j) => groundAt(-EXT + i * CELL, -EXT + j * CELL);
  const asDrawn = (x, z, corner = cornerAt) => {
    const gx = (x + EXT) / CELL, gz = (z + EXT) / CELL, i = Math.floor(gx), j = Math.floor(gz), u = gx - i, w = gz - j, b = corner(i, j + 1), d = corner(i + 1, j);
    if (u + w <= 1) { const a = corner(i, j); return a + (d - a) * u + (b - a) * w; }
    const c = corner(i + 1, j + 1);
    return c + (b - c) * (1 - u) + (d - c) * (1 - w);
  };

  // ── room for the water ──
  // The land beside a stream can lie lower than the two banks its bed was cut by, and a little lower again as it is drawn, between the points of its
  // net; where two streams meet, the water of the lower one stands in the end of the other, and a pool below them in both, higher than their own banks
  // would have it; and the land round a pool was only asked at twelve places. So the banks are measured here as they are drawn, along every stream and round
  // every pool, and where one is not BRIM above the water, all the water that stands there is let down: the bed of the stream it is held up by is cut
  // deeper from that point on, or its pool lies lower. A channel or a pool gets no wider by it, so nothing that stands beside one is touched.
  const BRIM = 0.08, POOL_BRIM = 0.06, BESIDE = [CHANNEL.flat + CHANNEL.bank, 2.5, 3], SAG = [0.36, 0.2, 0.07];       // metres: how high the ground stands at least over the water of a stream and of a pool, and how far out from the stream's middle that is asked
  const letDown = (pts, i, to) => {                // the water of a stream at its point i is to be no higher than `to`, so none that it runs into may be either
    if (pts.into && i >= pts.joint) return letDown(pts.into, pts.into.indexOf(pts[i].on), to);
    most.set(pts[i], Math.min(to, most.get(pts[i]) ?? Infinity));
    if (pts.into && pts[pts.joint].y > to) letDown(pts.into, pts.into.indexOf(pts[pts.joint].on), to);
    if (pts.pool) pts.pool.level = Math.min(pts.pool.level, to);
  };
  const midChannel = (x, z) => {                   // how far it is to the middle of the nearest stream, to its line and not only its points
    let least = streamDist(x, z);
    if (least > 5) return least;
    for (const pts of streams) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], ax = x - a.x, az = z - a.z;
      if (ax * ax + az * az > 25) continue;
      const dx = b.x - a.x, dz = b.z - a.z, f = Math.max(0, Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
      least = Math.min(least, Math.hypot(ax - dx * f, az - dz * f));
    }
    return least;
  };
  const cellOf = (x, z) => Math.floor((x + EXT) / GRID) + GN * Math.floor((z + EXT) / GRID), beside = [];      // beside: every place that is measured, { x, z, cell, out, and pts, i or pool }
  // Most banks are high enough by far, and to ask the ground as drawn is dear. So where there is nothing but the one channel, the land as it lay tells first: as drawn
  // it can be lower by no more than SAG of the channel's depth, for the corners of its net are up to 1.8 m apart. That stays true when the bed is let down.
  const joints = streams.filter(pts => pts.into).map(pts => pts[pts.joint]);
  // Whether another stream, or a stretch of the same one further on, runs close by, whose channel may cut into the bank: asked for four points at a time, and more closely for a tight bend.
  const besideAnother = pts => {
    const inReach = (p, r, k, more) => { let n = 0; streamIndex.each(p.x, p.z, 1, q => { if (within(q.x, q.z, p, r)) n++; }); for (let m = Math.max(0, k - more); m <= k + more && m < pts.length; m++) if (within(pts[m].x, pts[m].z, p, r)) n--; return n > 0; };
    const wide = pts.map((p, i) => i % 4 === 0 && inReach(p, 9.2, i, 9));
    return i => { if (wide[i - i % 4] || wide[i - i % 4 + 4]) return true; for (let k = 5; k < 10; k++) for (const o of [pts[i - k], pts[i + k]]) if (o && within(o.x, o.z, pts[i], 6.2)) return true; return false; };
  };
  for (const pts of streams) { const near = besideAnother(pts); for (let i = 0, n = pts.into ? pts.joint : pts.length; i < n - 0.5; i += 0.5) {      // at every point, and half-way to the next
    const p = pts[Math.floor(i)], q = pts[Math.ceil(i)], a = pts[Math.max(0, Math.ceil(i) - 1)], b = pts[Math.min(pts.length - 1, Math.floor(i) + 1)], l = dist(a, b) || 1, y = (p.y + q.y) / 2, bed = Math.min(p.bed, q.bed);
    if (p.under || q.under) continue;
    const alone = Math.min(p.out, q.out) > 4 && !(pts.pool && p.y < pts.pool.level + 0.01) && !joints.some(o => within(p.x, p.z, o, 20)) && !near(Math.floor(i));
    BESIDE.forEach((out, k) => { for (const side of [-out, out]) {
      const x = (p.x + q.x) / 2 - (b.z - a.z) / l * side, z = (p.z + q.z) / 2 + (b.x - a.x) / l * side, land = alone ? baseAt(x, z) : 0;
      if (!alone || land - SAG[k] * (land - bed) < y + BRIM) beside.push({ x, z, cell: cellOf(x, z), out, pts, i, pool: null });
    } });
  } }
  // Round a pool, in each direction, it is the highest of the ground from the furthest line of its shore to a metre beyond that keeps the water in.
  for (const pool of pools) for (let s = 0; s < 48; s++) {
    const ex = Math.cos(s / 48 * 6.283) * pool.rx, ez = Math.sin(s / 48 * 6.283) * pool.rz, l = Math.hypot(ex, ez), over = [0, 0.5, 1].map(further => { const k = POOL.shore + further / l; return { x: pool.x + (ex * pool.cos - ez * pool.sin) * k, z: pool.z + (ex * pool.sin + ez * pool.cos) * k }; });
    beside.push({ ...over[0], cell: cellOf(over[0].x, over[0].z), out: BESIDE[0], pts: null, i: 0, pool, over });
  }
  // Not in another channel, or in that of the stream that runs into the pool, and for a stream not in the hollow of a pool. Asked only where the ground is low.
  const counts = q => q.counts ??= (q.pool !== null || poolReach(q.x, q.z) >= OUT) && midChannel(q.x, q.z) > q.out - 0.02;
  const nextTo = q => q.next ??= q.over.map(o => poolReach(o.x, o.z) < OUT && poolHere !== q.pool ? poolHere : null).find(p => p) ?? false;      // another pool, whose hollow begins there: their water may be one, and level
  let again = beside;
  for (let round = 0; round < 20 && again.length; round++) {       // the ground beside a deeper bed is a little lower again
    const seen = new Map(), levels = pools.map(p => p.level), low = [];
    const ground = (i, j) => { const k = i + 65536 * j; let h = seen.get(k); if (h === undefined) seen.set(k, h = cornerAt(i, j)); return h; };
    for (const q of again) {
      if (q.pool) {
        const spare = Math.max(...q.over.map(o => asDrawn(o.x, o.z, ground))) - q.pool.level - POOL_BRIM;
        if (spare < -0.005 && counts(q) && !(nextTo(q) && q.next.level >= q.pool.level)) low.push([q, q.next ? Math.max(spare, q.next.level - q.pool.level) : spare]);
        continue;
      }
      const spare = asDrawn(q.x, q.z, ground) - ((q.pts[Math.floor(q.i)].y + q.pts[Math.ceil(q.i)].y) / 2 + BRIM);
      if (spare < -0.005 && counts(q)) low.push([q, spare]);
    }
    if (!low.length) break;
    for (const [{ pool, pts, i }, spare] of low) if (pool) pool.level = Math.min(pool.level, levels[pools.indexOf(pool)] + spare); else for (const k of new Set([Math.floor(i), Math.ceil(i)])) letDown(pts, k, pts[k].y + spare);
    const cells = new Set(), stir = (p, r) => { for (const x of [-r, -r / 3, r / 3, r]) for (const z of [-r, -r / 3, r / 3, r]) cells.add(cellOf(p.x + x, p.z + z)); };       // where the ground or the water is another now
    const done = new Set(), inTurn = pts => {
      if (done.has(pts)) return;
      done.add(pts);
      if (pts.into) inTurn(pts.into);
      const was = pts.map(p => p.bed + p.y);
      setLevels(pts);
      pts.forEach((p, i) => { if (Math.abs(p.bed + p.y - was[i]) > 1e-4) stir(p, 6); });
      lines.find(l => l.pts === pts).h = pts.map(p => p.bed);
    };
    streams.forEach(inTurn);
    pools.forEach((p, i) => { if (p.level !== levels[i]) stir(p, Math.max(p.rx, p.rz) * POOL.shore + 1.3); });
    again = beside.filter(q => cells.has(q.cell));
  }
  for (const [c, p] of dugs) c.y = p.bed;

  for (const [c, pts, first, last] of drains) for (const [name, from, way] of [['a', first, -1], ['b', last, 1]]) {
    const line = [];                               // the stream from the last point under the trail outwards, every 0.1 m
    for (let i = from; line.length < 50 && pts[i + way] && (i === from || !pts[i].under); i += way) {
      const p = pts[i], q = pts[i + way], l = dist(p, q) || 1, steps = Math.max(1, Math.round(l / 0.1));
      for (let k = 0; k < steps; k++) { const f = k / steps; line.push({ x: p.x + (q.x - p.x) * f, y: p.bed + (q.bed - p.bed) * f, z: p.z + (q.z - p.z) * f, out: [(q.x - p.x) / l, (q.z - p.z) / l] }); }
    }
    const search = across => {
      const over = line.map(({ x, y, z, out: [ox, oz] }) => Math.max(...across.map(s => asDrawn(x - oz * s, z + ox * s) - y)));      // how high the ground stands in the opening
      let best = 0, least = Infinity;
      for (let k = 0; k < line.length - 4 && least > 0.04; k++) {
        const high = Math.max(over[k], over[k + 2], over[k + 4], (over[Math.max(0, k - 3)] ?? 0) - 0.15);
        if (high < least - 0.005) { least = high; best = k; }
      }
      return [best, least];
    };
    let [best, least] = search([-0.3, 0, 0.3]);
    if (least > 0.1) [best, least] = search([0]);  // a trail's bank runs close beside the stream: clear in its middle has to do
    const m = line[best], ahead = line[Math.min(line.length - 1, best + 8)], back = line[Math.max(0, best - 5)], l = Math.hypot(ahead.x - back.x, ahead.z - back.z) || 1;
    c[name] = least > 0.1 ? null : { x: m.x, y: m.y, z: m.z, out: [(ahead.x - back.x) / l, (ahead.z - back.z) / l] };       // `out`: the way it faces. Null: there is no open water at that end, because the stream rises right at the trail
  }
}
// Is (x, z) in the water where two streams join, or on the land between them just above that? This comes to a point: a ridge thinner than the
// net the ground is drawn by, so what would stand on it seems to stand over the water. (streamDist() alone does not tell: the edge of the one is there the middle of the other.)
const joins = streams.filter(pts => pts.into).map(pts => { const k = pts.into.indexOf(pts[pts.joint].on), near = (line, i) => line.slice(Math.max(0, i - 12), i + 12); return { at: pts[pts.joint], lines: [near(pts, pts.joint), near(pts.into, k)] }; });
/** @param {number} x @param {number} z */ export function midstream(x, z) {
  return joins.some(({ at, lines }) => within(x, z, at, 20) && (lines.some(line => line.some(p => within(x, z, p, 1.4))) || lines.every(line => line.some(p => within(x, z, p, 2.4)))));
}
// Ferns were planted before the pools were made: none stands in the water, nor where a stream was led to another since. (Trees may, a few to a marsh.)
{
  let kept = 0;
  for (const f of ferns) if (!fernGivesWay(f) && !poolAt(f.x, f.z) && !(midstream(f.x, f.z) && streamDist(f.x, f.z) < 1)) ferns[kept++] = f;
  ferns.length = kept;
}
lap('world: trail benches');
// ───────────────────────── Stands ─────────────────────────
// The trees above stand about as far apart everywhere. These grow between them and make stands of the forest,
// some tens of metres across: high forest with a few more tall trees, dense wood of thin young poles, and
// here and there a gap where nothing is added. They come last and draw from a source of their own, so
// nothing else about a seed's world depends on them.
const between = (v, from, to) => Math.max(0, Math.min(1, (v - from) / (to - from)));
// How far beyond a boulder's r a trunk has to stand, for its low branches not to run into the stone. The numbers come from the
// shapes in src/gfx/plants.js: spruce, fir and larch, willows by the water and the young trees of a thicket have branches down to
// the height of a boulder; the other kinds of the first planting do not.
export function branchRoom(t, r) {
  if (t.pole !== undefined) return 1.5 + 1.5 * t.k * between(r, 0.9, 1.9);          // of the stands: any of them may have low branches, but they pass over a small boulder
  if (t.cls === 2) return 3 * t.k;
  if (r < 1.4) return 0;
  return LOW_BRANCHES.has(speciesOf(t)) ? 3 * t.k : 0;
}
// How far a place is on the way from a gap (0) by way of high forest to the thick of the poles (1).
const standWide = steadyNoise(), standFine = steadyNoise();
export const standAt = (x, z) => standWide(x / 44 + 1300, z / 44 + 1350) * 0.72 + standFine(x / 17 + 1400, z / 17 + 1450) * 0.28;
(() => {
  const own = mulberry32((seed ^ 0x57a2d5) >>> 0), { cell, poles, few, tall } = CFG.stands, ROOM = 0.4, LAND = HALF + 90;      // past the map only as far as you look into the wood from its edge
  const rocks = new PointIndex(8);
  for (const b of boulders) rocks.add(b.x, b.z, b);
  for (let gz = -LAND; gz < LAND; gz += cell) for (let gx = -LAND; gx < LAND; gx += cell) {
    const x = gx + own() * cell, z = gz + own() * cell, roll = own(), size = own(), rot = own() * 6.283, hue = own(), sat = own(), lit = own();
    const stand = standAt(x, z), open = between(stand, 0.3, 0.38), young = few * open + (poles - few) * between(stand, 0.44, 0.62), pole = roll < young;
    if (!pole && roll > young + tall * open) continue;
    if (Math.max(Math.abs(x), Math.abs(z)) > LAND - 40 * lit) continue;               // it thins out there, and does not end in a line
    if (vegClass(x, z) !== 1 || marshAt(x, z) || poolAt(x, z)) continue;
    const k = pole ? 0.6 + size * 0.4 : 0.8 + size * 0.5, r = (pole ? 0.15 : 0.24) * k + 0.3;
    let room = true;                               // for you between any two trunks, and ROOM to spare
    treeIndex.each(x, z, 1, o => { const gap = r + o.data + ROOM; if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < gap * gap) room = false; });
    if (!room) continue;
    if (trailEdge(x, z) < 1.6 || laidDist(x, z) < 2 || fenceDist(x, z) < 1 || corridorDist(x, z) < 3.5 || atFox(x, z)) continue;
    if (atBoulder(x, z) || inBlock(x, z, 1.3) || inRuin(x, z)) continue;
    const tree = { x, z, k, cls: 1, rot, hue, sat, lit, pole };
    rocks.each(x, z, 1, ({ data: b }) => { if (within(x, z, b, b.r + branchRoom(tree, b.r))) room = false; });
    if (!room) continue;
    planted(tree);
    treeIndex.add(x, z, r);
  }
})();
lap('world: stands');
// ───────────────────────── Boulders apart ─────────────────────────
// Where two boulders overlap, the smaller is moved away from the other, as straight as it can be, to a
// place that would have done for it from the start, clear of the trees and pools that have come since.
// One with no such place near by is left out. Done last and without a random number, so nothing else about a seed's world depends on it.
const gone = [];
const apart = (a, b) => (a.r + b.r) * 1.35 + 0.3;      // a rock is drawn up to 1.35 r wide
const drawnDry = (q, r) => [0, 1, 2, 3, 4, 5, 6, 7, 8].every(i => { const out = i && r * 1.35, t = i * Math.PI / 4; return poolReach(q.x + Math.cos(t) * out, q.z + Math.sin(t) * out) >= POOL.shore * POOL.shore; });
const roomFor = (q, b) => boulderFits(q) && Math.max(Math.abs(q.x), Math.abs(q.z)) < HALF - 20 && boulders.every(o => o === b || dist(o, q) >= apart(o, b) - 1e-6) && drawnDry(q, b.r);
for (const a of boulders) for (const b of boulders) if (a !== b && !gone.includes(a) && !gone.includes(b) && b.r <= a.r && dist(a, b) < a.r + b.r) {
  const way = Math.atan2(b.z - a.z, b.x - a.x);
  const fits = q => roomFor(q, b) && !trees.some(t => within(q.x, q.z, t, b.r * 0.95 + 1.1));           // room for you between it and any trunk
  let to = null;
  for (let turn = 0; turn < 13 && !to; turn++) for (let far = 0; far < 5 && !to; far += 0.25) {       // straight away, or up to a right angle to either side
    const t = way + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * Math.PI / 12, q = { x: a.x + Math.cos(t) * (apart(a, b) + far), z: a.z + Math.sin(t) * (apart(a, b) + far) };
    if (fits(q)) to = q;
  }
  if (!to) { gone.push(b); continue; }
  const o = obstacles[boulders.indexOf(b)];
  o.x = b.x = to.x; o.z = b.z = to.z;
}
const leaveOut = b => { const i = boulders.indexOf(b); boulders.splice(i, 1); obstacles.splice(i, 1); };      // the ones after it then take each other's shapes (src/gfx/props.js)
gone.forEach(leaveOut);
// A first tree cannot give way to a boulder, for all else hangs on it. So a boulder that the low branches of one would run
// into is moved, to the nearest place that is clear of them and otherwise as good as above; or, where the trees are too close for that, to the clearest within 5 m.
// One that was moved above in among the trees of the stands, and finds no place clear of those, is left out too.
{
  const stuck = [];
  boulders.forEach((b, i) => {
    const near = [];                               // the trees that could matter to it, here or up to 5 m from here
    byBoulders.each(b.x, b.z, 1, ({ data: t }) => { if (within(t.x, t.z, b, 12)) near.push({ x: t.x, z: t.z, stands: t.pole !== undefined, room: branchRoom(t, b.r) }); });
    // Metres left over beside the tree that reaches nearest; never too close to one of the stands, which kept clear of boulders themselves.
    const spare = (q, trunk) => {
      let least = Infinity;
      for (const t of near) { const left = dist(q, t) - b.r - Math.max(t.room, trunk); if (left < 0 && t.stands) return -Infinity; if (left < least) least = left; }
      return least;
    };
    let most = spare(b, 0), to = null;
    for (let far = 0.25; far <= 5 && most < 0; far += 0.25) for (let turn = 0; turn < 16 && most < 0; turn++) {
      const t = turn * Math.PI / 8, q = { x: b.x + Math.cos(t) * far, z: b.z + Math.sin(t) * far }, left = spare(q, 1.1);      // 1.1: room for you, as above
      if (left > -Infinity && left >= Math.min(0, most + 0.1) && roomFor(q, b)) { most = left; to = q; }
    }
    if (to) { const o = obstacles[i]; o.x = b.x = to.x; o.z = b.z = to.z; } else if (most === -Infinity) stuck.push(b);
  });
  stuck.forEach(leaveOut);
}
lap('world: boulders apart');
// ───────────────────────── Trees by the streams ─────────────────────────
// The first trees kept clear of the streams as they were laid. Where one was drawn out to a smoother line since, a tree may stand
// on its bank: it is taken away, last of all, so that nothing else about a seed's world depends on it.
{
  let kept = 0;
  for (const t of trees) if (streamDist(t.x, t.z) >= 1.8) trees[kept++] = t; else if (t.cls === 1) treeIndex.remove(t.x, t.z, (t.pole ? 0.15 : 0.24) * t.k + 0.3);
  trees.length = kept;
}
lap('world: trees by the streams');
// ───────────────────────── Fences at the pools ─────────────────────────
// The fences were laid before there were pools. One that meets a pool's water ends a metre short of it
// and goes on at the far shore. This comes last: all that was planted asked where the fences first ran.
{
  const laid = fenceLines.splice(0);
  fencePosts.length = fenceRails.length = 0;
  fenceIndex = new PointIndex(10);
  for (const run of laid) {
    const wet = [];                                // where its line runs through water, or a rail would hang over it
    const look = (a, b) => { for (let t = 0; t <= 1; t += 1 / 16) { const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; if (poolAt(x, z)) wet.push({ x, z }); } };
    run.forEach((p, j) => { if (j) look(run[j - 1], p); if (j % 3 === 0) look(p, run[Math.min(j + 3, run.length - 1)]); });
    let from = 0;
    run.forEach((p, j) => { if (wet.some(w => within(w.x, w.z, p, 1))) { setFence(run.slice(from, j)); from = j + 1; } });
    setFence(from ? run.slice(from) : run);
  }
}
lap('world: fences at the pools');
// ───────────────────────── Trails clear of branches ─────────────────────────
// Trees were planted by where their trunks stand, 1.6 m or more from a trail's edge. Some kinds have branches from the ground up that reach further than that (spruces at the forest's
// edge, firs, hazels), and any tree below a trail holds its higher ones out over it. Such a tree is moved to the nearest place where it leaves the trail free from your knees to over
// your head, as good as the one it had and in the same wood, so that it stays of its kind; or it is taken away where there is none. Its shape goes by the place too, so a step may do that gives it
// a higher crown: those stay as near as they were, and close over the trail. Last of all, so that nothing else about a seed's world depends on it.
(() => {
  const KNEE = 0.3, OVERHEAD = 2.4, SIDE = 0.2, STEEP = 1.2;       // metres: above the trail, from and to; free beside it; and no slope is steeper
  const rocks = new PointIndex(8), radius = t => (t.pole ? 0.15 : 0.24) * t.k + 0.3;
  for (const b of boulders) rocks.add(b.x, b.z, b);
  // Whether the low branches of a tree would hang into a trail, or between the tapes of a corridor. They are taken for equally long all round, at each height.
  const overTrail = t => {
    const edge = trailEdge(t.x, t.z);
    if (edge > (t.pole || t.cls === 2 ? 5 : 10)) return false;               // none has low branches as long as that. (The corridors follow trails)
    const [kind, shape] = shapeOf(t), { wide, high, deep, tiltX, tiltZ } = stanceOf(t, kind), low = GROWTH[kind].low[shape], across = Math.max(wide, deep), tilt = Math.hypot(tiltX, tiltZ);
    const reach = (from, to) => {                  // of its branches at the heights in between
      let far = 0;
      for (let i = 0; i < low.length && (i === 0 || LOW_UP[i - 1] * high < to); i++) if (LOW_UP[i] * high > from && low[i] > far) far = low[i];
      return far * across + tilt * to + SIDE;
    };
    const most = reach(0, OVERHEAD + SUNK + STEEP * (edge + 2)), taped = corridorDist(t.x, t.z) < most + 3;       // how the ground lies is asked only where it can matter: that takes long
    if (edge > most && !taped) return false;
    const foot = groundAt(t.x, t.z) - SUNK;
    const over = (x, z, half) => {
      const free = Math.hypot(x - t.x, z - t.z) - half;
      if (free > most) return false;
      const up = groundAt(x, z) - foot;
      return free < reach(up + KNEE, up + OVERHEAD);
    };
    let hit = false;
    trailIndex.each(t.x, t.z, 1, ({ x, z, data }) => { hit ||= over(x, z, data.half); });
    return hit || taped && corridors.some(({ pts, half }) => pts.some(p => over(p.x, p.z, Math.max(2, half + 0.9))));
  };
  // A place that would have done for it when it was planted.
  const isFree = (q, t) => {
    const { x, z } = q, r = radius(t);
    if (vegClass(x, z) !== t.cls || trailEdge(x, z) < 1.6 || laidDist(x, z) < 2 || streamDist(x, z) < 2 || fenceDist(x, z) < 1 || corridorDist(x, z) < 3.5 || atFox(x, z) || atBoulder(x, z) || inBlock(x, z, 1.3) || inRuin(x, z)
      || poolAt(x, z) || marshAt(x, z) && !marshAt(t.x, t.z) || speciesOf(q) !== speciesOf(t)) return false;
    let room = true;
    if (t.cls === 1) treeIndex.each(x, z, 1, o => { if ((o.x !== t.x || o.z !== t.z) && within(x, z, o, r + o.data + 0.4)) room = false; });
    rocks.each(x, z, 1, ({ data: b }) => { if (within(x, z, b, b.r + branchRoom(q, b.r))) room = false; });
    return room;
  };
  let kept = 0;
  for (const t of trees) {
    if (overTrail(t)) {
      let near = null, to = null;                  // the point of a trail that is nearest: away from there
      trailIndex.each(t.x, t.z, 1, p => { const d = Math.hypot(p.x - t.x, p.z - t.z) - p.data.half; if (!near || d < near.d) near = { x: p.x, z: p.z, d }; });
      const way = Math.atan2(t.z - near.z, t.x - near.x);
      for (const far of [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5, 4]) for (let turn = 0; turn < 7 && !to; turn++) {       // straight away, or up to a right angle to either side
        const a = way + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * Math.PI / 6, q = { ...t, x: t.x + Math.cos(a) * far, z: t.z + Math.sin(a) * far };
        if (isFree(q, t) && !overTrail(q)) to = q;
      }
      if (t.cls === 1) treeIndex.remove(t.x, t.z, radius(t));
      if (!to) continue;
      t.x = to.x; t.z = to.z;
      if (t.cls === 1) treeIndex.add(t.x, t.z, radius(t));
    }
    trees[kept++] = t;
  }
  trees.length = kept;
})();
lap('world: trails clear of branches');
