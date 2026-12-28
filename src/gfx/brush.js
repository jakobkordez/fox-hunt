// The brush of a thicket and the foxes in it. A fox may stand in the middle of a thicket, and the brush is taller than its
// flag: left to itself it covers the flag from most sides until you all but step on it. So round a fox none grows close by, and it
// stays below the line from your eyes to the flag for some metres more. It is as slow to run through there as anywhere in a thicket.
//
// Brush is only drawn near you. A flag further off would show right through a thicket, and be covered as you came
// closer: `behindBrush()` tells when what is not drawn would hide it.

import * as THREE from 'three';
import { groundAt, vegClass, foxes } from '../world.js';
import { FORMAT, noise } from '../config.js';

export const BRUSH_FADE = [45, 11];     // the distance at which brush dissolves, and the width of the band it does so in
export const BARE = 3;                  // metres round a fox without any: a bush reaches out some 2 m
// Up to where it is low, and from where it is as tall as anywhere. Less in Foxoring, where the ear has to find the place and not the eye.
const [LOW, TALL] = FORMAT.marker === 'stake' ? [5, 8] : [10, 14];

export const toFox = (x, z) => { let least = Infinity; for (const f of foxes) least = Math.min(least, Math.hypot(f.x - x, f.z - z)); return least; };
// The most a bush may measure at a place. From LOW metres off your eyes look down on a flag's middle at about 0.07 a metre.
const mayBe = (x, z) => { const d = toFox(x, z); return d > TALL ? Infinity : 0.5 + 0.04 * d + 3.5 * THREE.MathUtils.smoothstep(d, LOW, TALL); };
// How tall the bush at a place is. They go by clumps a few metres across; `more` is what a single one has over its clump.
export const clumpHeight = (x, z) => 0.95 + 2.1 * THREE.MathUtils.smoothstep(noise(x / 4.5 + 210, z / 4.5 + 270), 0.3, 0.72);
export const brushHeight = (x, z, more = 0) => Math.min(mayBe(x, z), clumpHeight(x, z) + more);

// Whether brush too far off to be drawn stands between your eyes and a point `up` metres above the ground at `p`.
const HIDES = 4;                        // metres of it: with a bush every two metres or so, hardly a gap is left
export function behindBrush(eye, p, up) {
  const dx = p.x - eye.x, dz = p.z - eye.z, far = Math.hypot(dx, dz), top = groundAt(p.x, p.z) + up;
  let through = 0;
  for (let d = BRUSH_FADE[0]; d < far - BARE; d++) {
    const t = d / far, x = eye.x + dx * t, z = eye.z + dz * t;
    if (vegClass(x, z) === 2 && eye.y + (top - eye.y) * t < groundAt(x, z) + brushHeight(x, z) * 0.85 && ++through >= HIDES) return true;
  }
  return false;
}
