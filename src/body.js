// @ts-check
// The runner's body: movement over the terrain, collisions, footsteps, stamina and breathing.

/** @import { Block, Place, Surface } from './types' */
import { CFG, HALF, GAIT_SPEED, GAIT_EFFORT, GAIT_STRIDE } from './config.js';
import { groundAt, vegClass, trailTypeAt, marshAt, fernAt, waterAt, poolAt, fenceDist, obstacles, blocks, eachTreeNear } from './world.js';
import { S, player, keys, forward } from './state.js';
import { footstep } from './audio.js';

const BREAK_EVEN = 0.45;       // effort above this drains stamina, below it recovers
/** @param {number} v */ const clamp01 = v => Math.max(0, Math.min(1, v));

// The gait while you move: 1 walk (exhausted), 2 run, 3 sprint. And the metres of a step in it: the sprint of test mode takes longer ones, not more.
export const gaitNow = () => S.exhausted ? 1 : (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 3 : 2;
/** @param {number} gait */ const strideOf = gait => GAIT_STRIDE[gait] * (S.test && gait === 3 ? CFG.testSprint / CFG.sprintSpeed : 1);
// The stride, for what bobs with it (the receiver, the view). `along`: how far through a step you are, 0 as one foot lands to 1 as the other does.
// `rise`: -1 just after a foot has landed, 1 between two. It goes by the count of metres that sounds the footsteps, so the eye and the ear agree.
export function strideNow() {
  const gait = gaitNow(), along = Math.min(1, S.stepDist / strideOf(gait));
  return { gait, along, rise: -Math.cos((along - 0.12) * 6.283) };
}

// What is under your feet: how fast it runs, what it costs, and how it sounds.
/** @param {number} x @param {number} z @returns {Surface} */
export function surfaceAt(x, z) {
  if (waterAt(x, z)) return { name: 'water', speed: 0.7, effort: 0.05 };      // a ford is water too; a drain under a trail is not
  const trail = trailTypeAt(x, z);
  if (trail) return { name: trail.half > 1 ? 'gravel' : 'dirt', speed: trail.speed, effort: 0 };
  const pool = poolAt(x, z);                    // a pool's rim can lie just past its marsh's ragged edge: it is water all the same
  if (pool || marshAt(x, z)) return pool ? { name: 'water', speed: 0.55, effort: 0.12 } : { name: 'marsh', speed: 0.6, effort: 0.12 };      // a pool is as slow as the marsh it lies in
  const cls = vegClass(x, z);
  if (cls === 2) return { name: 'thicket', speed: 0.6, effort: 0.12 };
  if (fernAt(x, z)) return { name: 'fern', speed: 0.85, effort: 0.05 };
  return cls === 0 ? { name: 'grass', speed: 1.05, effort: 0 } : { name: 'forest', speed: 1, effort: 0 };
}

/** @param {number} ox @param {number} oz @param {number} r */
function pushOut(ox, oz, r) {
  const d = Math.hypot(player.x - ox, player.z - oz);
  if (d < r && d > 1e-6) { player.x = ox + (player.x - ox) / d * r; player.z = oz + (player.z - oz) / d * r; }
}

// The same for a building's footprint: you slide along its walls and round its corners.
const REACH = 0.3;             // how close your middle gets to a wall
/** @param {Block} b */
function pushOutBox(b) {
  const dx = player.x - b.x, dz = player.z - b.z;
  if (Math.abs(dx) > b.r + REACH || Math.abs(dz) > b.r + REACH) return;
  let lx = dx * b.cos - dz * b.sin, lz = dx * b.sin + dz * b.cos;
  const ox = Math.abs(lx) - b.hw, oz = Math.abs(lz) - b.hd;          // how far outside each pair of walls
  if (ox >= REACH || oz >= REACH) return;
  if (ox > 0 && oz > 0) {                                             // off a corner: keep clear of its point
    const d = Math.hypot(ox, oz);
    if (d >= REACH) return;
    lx = Math.sign(lx) * (b.hw + ox / d * REACH); lz = Math.sign(lz) * (b.hd + oz / d * REACH);
  } else if (ox > oz) lx = (lx < 0 ? -1 : 1) * (b.hw + REACH);        // out through the nearest wall
  else lz = (lz < 0 ? -1 : 1) * (b.hd + REACH);
  player.x = b.x + lx * b.cos + lz * b.sin; player.z = b.z - lx * b.sin + lz * b.cos;
}

// After the finish nobody moves on: you stand there and get your strength back, or the picture behind the result would stay as pale as you came in.
/** @param {number} dt */ export const rest = dt => { S.stamina = clamp01(S.stamina + BREAK_EVEN * CFG.staminaRecover * dt); };

// `hold` has the last word on where the step ends: in a race the tapes of the corridors (corridors.js).
/** @param {number} dt @param {(body: Place) => void} [hold] */
export function moveBody(dt, hold) {
  const [fx, fz] = forward();
  let mx = 0, mz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) { mx += fx; mz += fz; }         // both at once count once, or a diagonal would lean forward
  if (keys.has('KeyS') || keys.has('ArrowDown')) { mx -= fx; mz -= fz; }
  if (keys.has('KeyD')) { mx -= fz; mz += fx; }
  if (keys.has('KeyA')) { mx += fz; mz -= fx; }
  const len = Math.hypot(mx, mz), moving = len > 0;
  if (S.stamina <= 0) S.exhausted = true; else if (S.stamina > 0.2) S.exhausted = false;
  let gait = 0, grade = 0, slope = 1, /** @type {Surface} */ ground = /** @type {any} */ (null);          // gait: 0 stand, 1 walk (exhausted), 2 run, 3 sprint
  if (moving) {
    mx /= len; mz /= len;
    gait = gaitNow();
    ground = surfaceAt(player.x, player.z);
    grade = groundAt(player.x + mx, player.z + mz) - groundAt(player.x, player.z);
    // climbs slow you, gentle descents help, steep descents have to be taken carefully
    slope = grade < -0.3 ? Math.max(0.6, 1.12 + (grade + 0.3) * 2) : Math.max(0.45, Math.min(1.12, 1 - 1.8 * grade));
    const climbing = fenceDist(player.x, player.z) < 0.7 ? 0.3 : 1;         // getting over a fence
    const speed = (S.test && gait === 3 ? CFG.testSprint : GAIT_SPEED[gait]) * ground.speed * slope * climbing;
    const ox = player.x, oz = player.z;
    player.x = Math.max(-HALF, Math.min(HALF, player.x + mx * speed * dt));
    player.z = Math.max(-HALF, Math.min(HALF, player.z + mz * speed * dt));
    for (const o of obstacles) pushOut(o.x, o.z, o.r);
    for (const b of blocks) pushOutBox(b);
    eachTreeNear(player.x, player.z, t => pushOut(t.x, t.z, t.data));
    hold?.(player);
    const moved = Math.hypot(player.x - ox, player.z - oz);
    S.stepDist += moved;
    if (S.stepDist > strideOf(gait)) { S.stepDist = 0; footstep(ground.name, gait === 3); }
  }
  // Effort drives stamina and breathing. A steady run on the flat recovers (standing still four times as fast); sprinting,
  // climbing and rough ground cost; standing, walking and descending recover. A climb is paid for at the
  // pace it is run at, slowed by the hill, so that a metre of height costs about the same on a steep hill
  // as on a fair one; and at a walk it costs nothing, so that the exhausted get their breath back on any slope.
  const climb = gait > 1 ? Math.max(0, grade) * slope * GAIT_SPEED[gait] / CFG.runSpeed : 0;
  const effort = !moving ? 0 : Math.max(0.15, GAIT_EFFORT[gait] + CFG.climbEffort * climb
    - 0.8 * Math.max(0, -grade) + ground.effort);
  // What a run gives back beyond its effort: all of it on the flat and downhill, less where the ground asks for more, and none from break-even on, so
  // what costs stamina costs what it did. It is no part of the effort, for the breath goes by that.
  const spare = BREAK_EVEN - effort, more = gait === 2 && spare > 0 ? CFG.runRecover * Math.min(1, spare / (BREAK_EVEN - GAIT_EFFORT[2])) : 0;
  S.stamina = clamp01(S.stamina + (spare * (spare > 0 ? CFG.staminaRecover : CFG.staminaDrain) + more) * dt);
  if (S.test) { S.stamina = 1; S.exhausted = false; S.tested = true; }
  const breathTarget = Math.min(1, effort * 0.55 + (1 - S.stamina) * 0.75);
  S.breath += (breathTarget - S.breath) * Math.min(1, dt / (breathTarget > S.breath ? 1.5 : 4));
  const rough = moving && (ground.name === 'thicket' || ground.name === 'marsh') ? 1.7 : 1;      // you lurch when you push through brush or wade
  S.bobAmp += ((moving ? (gait === 3 ? 1.5 : 1) * rough : 0) - S.bobAmp) * Math.min(1, dt * 8);
}
