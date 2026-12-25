// The runner's body: movement over the terrain, collisions, footsteps, stamina and breathing.

import { CFG, HALF, GAIT_SPEED, GAIT_EFFORT, GAIT_STRIDE } from './config.js';
import { groundAt, vegClass, trailTypeAt, marshAt, fernAt, streamDist, fenceDist, obstacles, eachTreeNear } from './world.js';
import { S, player, keys, forward } from './state.js';
import { footstep } from './audio.js';

const BREAK_EVEN = 0.45;       // effort above this drains stamina, below it recovers
const clamp01 = v => Math.max(0, Math.min(1, v));

// What is under your feet: how fast it runs, what it costs, and how it sounds.
export function surfaceAt(x, z) {
  const trail = trailTypeAt(x, z);
  if (trail) return { name: trail.half > 1 ? 'gravel' : 'dirt', speed: trail.speed, effort: 0 };
  if (streamDist(x, z) < 0.9) return { name: 'water', speed: 0.7, effort: 0.05 };
  if (marshAt(x, z)) return { name: 'marsh', speed: 0.6, effort: 0.12 };
  const cls = vegClass(x, z);
  if (cls === 2) return { name: 'thicket', speed: 0.6, effort: 0.12 };
  if (fernAt(x, z)) return { name: 'fern', speed: 0.85, effort: 0.05 };
  return cls === 0 ? { name: 'grass', speed: 1.05, effort: 0 } : { name: 'forest', speed: 1, effort: 0 };
}

function pushOut(ox, oz, r) {
  const d = Math.hypot(player.x - ox, player.z - oz);
  if (d < r && d > 1e-6) { player.x = ox + (player.x - ox) / d * r; player.z = oz + (player.z - oz) / d * r; }
}

export function moveBody(dt) {
  const [fx, fz] = forward();
  let mx = 0, mz = 0;
  if (keys.has('KeyW')) { mx += fx; mz += fz; }
  if (keys.has('KeyS')) { mx -= fx; mz -= fz; }
  if (keys.has('KeyD')) { mx -= fz; mz += fx; }
  if (keys.has('KeyA')) { mx += fz; mz -= fx; }
  const len = Math.hypot(mx, mz), moving = len > 0;
  if (S.stamina <= 0) S.exhausted = true; else if (S.stamina > 0.2) S.exhausted = false;
  let gait = 0, grade = 0, ground = null;          // gait: 0 stand, 1 walk (exhausted), 2 run, 3 sprint
  if (moving) {
    mx /= len; mz /= len;
    gait = S.exhausted ? 1 : (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 3 : 2;
    ground = surfaceAt(player.x, player.z);
    grade = groundAt(player.x + mx, player.z + mz) - groundAt(player.x, player.z);
    // climbs slow you, gentle descents help, steep descents have to be taken carefully
    const slope = grade < -0.3 ? Math.max(0.6, 1.12 + (grade + 0.3) * 2) : Math.max(0.45, Math.min(1.12, 1 - 1.8 * grade));
    const climbing = fenceDist(player.x, player.z) < 0.7 ? 0.3 : 1;         // getting over a fence
    const speed = GAIT_SPEED[gait] * ground.speed * slope * climbing;
    const ox = player.x, oz = player.z;
    player.x = Math.max(-HALF, Math.min(HALF, player.x + mx * speed * dt));
    player.z = Math.max(-HALF, Math.min(HALF, player.z + mz * speed * dt));
    for (const o of obstacles) pushOut(o.x, o.z, o.r);
    eachTreeNear(player.x, player.z, t => pushOut(t.x, t.z, t.data));
    const moved = Math.hypot(player.x - ox, player.z - oz);
    S.stepDist += moved; S.bobT += moved * 2.7;
    if (S.stepDist > GAIT_STRIDE[gait]) { S.stepDist = 0; footstep(ground.name, gait === 3); }
  }
  // Effort drives stamina and breathing. A steady run on the flat recovers slowly; sprinting,
  // climbing and rough ground cost; standing, walking and descending recover.
  const effort = !moving ? 0 : Math.max(0.15, GAIT_EFFORT[gait] + CFG.climbEffort * Math.max(0, grade) * GAIT_SPEED[gait] / CFG.runSpeed
    - 0.8 * Math.max(0, -grade) + ground.effort);
  S.stamina = clamp01(S.stamina + (BREAK_EVEN - effort) * (effort < BREAK_EVEN ? CFG.staminaRecover : CFG.staminaDrain) * dt);
  const breathTarget = Math.min(1, effort * 0.55 + (1 - S.stamina) * 0.75);
  S.breath += (breathTarget - S.breath) * Math.min(1, dt / (breathTarget > S.breath ? 1.5 : 4));
  S.bobAmp += ((moving ? (gait === 3 ? 1.5 : 1) : 0) - S.bobAmp) * Math.min(1, dt * 8);
}
