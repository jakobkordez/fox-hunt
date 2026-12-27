// How a fox reaches you on 2 m (144 MHz), where the wave goes by line of sight and reflects off the land. It is
// data only: receiver.js asks `arrivals()` what comes in at a place, and points the beam at it. 80 m knows nothing of this.
//
// A transmitter arrives by several paths, each a direction and a strength:
//   direct       as 1 / distance, less what the land in between shadows and the forest on the way takes
//   reflections  off steep faces of the land, "mirrors": as 1 / the whole way round, less how badly the face is turned
//                for it, how small it is, and the shadow and the forest on each of its two legs
// Everything follows from the seed and the place alone: nothing here is random, nor remembers where you came from.
// The numbers that tune it are `CFG.vhf` (config.js); `npm run bearings` says what they come to.

import { CFG, HALF, noise } from './config.js';
import { groundAt, vegClass, foxes, beacon } from './world.js';

const T = CFG.vhf, WAVE = 2.08;                    // metres: the wavelength at 144 MHz
const SENDER = 2.5, HAND = 1.5;                    // metres over the ground: a transmitter's antenna, and yours
const decibels = db => 10 ** (db / 20);
const clamp01 = v => Math.max(0, Math.min(1, v));

// ── one leg of a way ──
// What the land takes off it, in dB: the loss over a knife edge (ITU-R P.526) at the point of the ground that stands
// highest against the line, measured in Fresnel zones. Nothing with the line well clear, 6 dB where it grazes, some 15 to 25 behind a hill.
// And what the forest takes: so much for every 100 m of it the line goes through. It counts as forest where the line is lower than the crowns.
const STEP = 12, CROWNS = 16;
function loss(ax, az, ah, bx, bz, bh) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(d / STEP));
  let worst = -9, wood = 0;
  for (let i = 1; i < n; i++) {
    const f = i / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, over = groundAt(x, z) - (ah + (bh - ah) * f);
    const v = over * Math.sqrt(2 / (WAVE * d * f * (1 - f)));
    if (v > worst) worst = v;
    if (over > -CROWNS && vegClass(x, z)) wood++;
  }
  const u = worst - 0.1, hill = worst > -0.78 ? 6.9 + 20 * Math.log10(Math.sqrt(u * u + 1) + u) : 0;
  return hill * T.hillShadow + Math.min(T.forestMost, wood / n * d / 100 * T.forestLoss);
}

// ── the faces of the land that can be a mirror ──
// Looked for once a course: on a grid over the map and what lies just beyond it, every place where the ground, taken over
// some 30 m, is steeper than a face has to be. `nx`, `nz`: the way it looks, downhill.
const GRID = 25, SPAN = 16;
let faces = null;
function findFaces() {
  if (faces) return faces;
  faces = [];
  const far = HALF + 150;                            // the land goes on for 250 m past the map
  for (let z = -far; z <= far; z += GRID) for (let x = -far; x <= far; x += GRID) {
    const gx = (groundAt(x + SPAN, z) - groundAt(x - SPAN, z)) / (2 * SPAN), gz = (groundAt(x, z + SPAN) - groundAt(x, z - SPAN)) / (2 * SPAN), slope = Math.hypot(gx, gz);
    if (slope > T.steepFrom) faces.push({ x, z, h: groundAt(x, z) + 4, nx: -gx / slope, nz: -gz / slope, steep: clamp01((slope - T.steepFrom) / (T.steepFull - T.steepFrom)) });
  }
  return faces;
}

// The mirrors of one transmitter: the faces it lights up best, none nearer to another than APART, so that they are
// hillsides and not many pieces of one. `gain` holds all that does not depend on where you stand.
const APART = 90, SURE = 0.3;
const sources = [...foxes, beacon], mirrors = sources.map(() => null);
function* findMirrors(k) {
  if (mirrors[k]) return;
  const s = sources[k], h = groundAt(s.x, s.z) + SENDER, list = [];
  for (const f of findFaces()) {
    const dx = s.x - f.x, dz = s.z - f.z, d = Math.hypot(dx, dz), facing = (f.nx * dx + f.nz * dz) / d;
    if (d > 30 && facing > 0.15) list.push({ f, d, facing, lit: f.steep * Math.min(1, facing * 1.6) / Math.sqrt(d) });
  }
  list.sort((a, b) => b.lit - a.lit);
  const good = [];
  let tried = 0;
  for (const c of list) {                          // the shadow is what costs time: only until there are enough that are surely lit
    if (good.length >= T.mirrors * 2 || tried > T.mirrors * 12) break;
    const near = good.find(g => Math.hypot(g.x - c.f.x, g.z - c.f.z) < APART);
    if (near && near.gain > SURE * c.f.steep) continue;
    const gain = c.f.steep * decibels(-loss(s.x, s.z, h, c.f.x, c.f.z, c.f.h));
    if (++tried % 4 === 0) yield;
    if (!near) good.push({ x: c.f.x, z: c.f.z, h: c.f.h, nx: c.f.nx, nz: c.f.nz, d: c.d, ux: (s.x - c.f.x) / c.d, uz: (s.z - c.f.z) / c.d, gain });
    else if (gain > near.gain) Object.assign(near, { x: c.f.x, z: c.f.z, h: c.f.h, nx: c.f.nx, nz: c.f.nz, d: c.d, ux: (s.x - c.f.x) / c.d, uz: (s.z - c.f.z) / c.d, gain });
  }
  mirrors[k] ??= good.sort((a, b) => b.gain / Math.sqrt(b.d) - a.gain / Math.sqrt(a.d)).slice(0, T.mirrors);
}
const mirrorsOf = k => { if (!mirrors[k]) for (const _ of findMirrors(k)); return mirrors[k]; };
// All of them ahead of time, a little at a time (inSlices in quickest.js): or the first turn of each fox would find its own.
export function* prepare() { findFaces(); yield; for (let k = 0; k < sources.length; k++) { yield* findMirrors(k); yield; } }

// ── what comes in ──
// What the land and the forest take changes slowly from place to place, and is dear to work out. So it is worked out at the corners of
// a net CELL metres wide, kept there, and read between them: the same at a place whichever way you came to it, and smooth as you go.
const CELL = 6, KEEP = 24;                         // KEEP: the corners remembered for each transmitter
const corners = sources.map(() => new Map());
function corner(k, i, j) {
  const kept = corners[k], key = i * 65536 + j, known = kept.get(key);
  if (known) return known;
  const s = sources[k], x = i * CELL, z = j * CELL, h = groundAt(x, z) + HAND, list = mirrorsOf(k), out = new Float32Array(list.length + 1);
  out[0] = loss(s.x, s.z, groundAt(s.x, s.z) + SENDER, x, z, h);
  list.forEach((m, n) => {                         // one that faces away from here has no part in it
    out[n + 1] = m.nx * (x - m.x) + m.nz * (z - m.z) > -2 * CELL ? loss(m.x, m.z, m.h, x, z, h) : 99;
  });
  if (kept.size >= KEEP) kept.delete(kept.keys().next().value);
  kept.set(key, out);
  return out;
}
// The paths of transmitter `k` (0 to 4 a fox, 5 the beacon) at a place. `ux`, `uz`: where it comes from; `power`: 1 is what
// just reaches full volume at 0 dB of gain; `x`, `z`: the fox, or the place that reflects it.
let was = null;
export function arrivals(k, x, z) {
  if (was && was.k === k && was.x === x && was.z === z) return was.paths;
  const s = sources[k], list = mirrorsOf(k), i = Math.floor(x / CELL), j = Math.floor(z / CELL), u = x / CELL - i, v = z / CELL - j;
  const a = corner(k, i, j), b = corner(k, i + 1, j), c = corner(k, i, j + 1), e = corner(k, i + 1, j + 1);
  const taken = n => (a[n] * (1 - u) + b[n] * u) * (1 - v) + (c[n] * (1 - u) + e[n] * u) * v;
  const dx = s.x - x, dz = s.z - z, d = Math.max(1, Math.hypot(dx, dz));
  const FULL = CFG.refDistance * decibels(T.power);
  const paths = [{ kind: 'direct', ux: dx / d, uz: dz / d, x: s.x, z: s.z, loss: taken(0), power: (FULL / d) ** 2 * 10 ** (-taken(0) / 10) }];
  list.forEach((m, n) => {
    const mx = m.x - x, mz = m.z - z, r = Math.max(12, Math.hypot(mx, mz)), ox = -mx / r, oz = -mz / r;      // o: from the face to you
    if (m.nx * ox + m.nz * oz <= 0.05) return;
    // Half-way between the way in and the way out is where a mirror would have to look. A hillside is no flat one: it still does well some way off that.
    const hx = m.ux + ox, hz = m.uz + oz, size = Math.hypot(hx, hz) || 1, off = 1 - Math.max(0, (hx * m.nx + hz * m.nz) / size);
    // As much of the wave as falls on the face: all of it while the face covers the first Fresnel zone.
    const zone = Math.PI * WAVE * m.d * r / (m.d + r), whole = Math.min(1, T.faceSize ** 2 / zone);
    const amplitude = T.reflect * m.gain * whole * Math.exp(-off * T.mirrorTurn) * FULL / (m.d + r) * decibels(-taken(n + 1));
    if (amplitude > 1e-5) paths.push({ kind: 'reflection', ux: -ox, uz: -oz, x: m.x, z: m.z, loss: taken(n + 1), power: amplitude * amplitude });
  });
  was = { k, x, z, paths };
  return paths;
}

// ── the antenna: a small beam, three elements held level. `cos` is that of the angle off the way it points ──
// One broad lobe (some 65° wide at half the power), a back lobe 17 dB down, and sides that are weak but no null to go by.
const SHARP = 4.2, BACK = 0.14, SIDES = 0.07;
export function beamPattern(cos) {
  const ahead = ((1 + cos) / 2) ** SHARP, behind = cos < 0 ? BACK * cos * cos : 0;
  return Math.sqrt(ahead * ahead + behind * behind + SIDES * SIDES) / Math.sqrt(1 + SIDES * SIDES);
}

// What the beam hears at (x, z) pointed along (fx, fz): the powers of all the paths, each by the pattern in its direction.
// Where some of like strength come in together the level goes up and down over a few metres, and is steady where one rules.
export function heardAt(k, x, z, fx, fz) {
  let sum = 0, squares = 0;
  for (const p of arrivals(k, x, z)) { const w = p.power * beamPattern(fx * p.ux + fz * p.uz) ** 2; sum += w; squares += w * w; }
  const mixed = 1 - squares / (sum * sum);         // 0 for one path, 0.5 for two alike
  const ripple = T.ripple * Math.min(1, 2 * mixed) * (2 * noise(x / 3.5 + 1700 + k * 40, z / 3.5 + 1750) - 1);
  return Math.sqrt(sum) * decibels(ripple);
}
