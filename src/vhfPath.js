// @ts-check
// What a 2 m transmitter loses on its way: over the distance, over the land and through the forest. Here by itself because two ask for it:
// twoMetres.js for what the receiver hears, and world.js while it sets a Classic course, for every transmitter has to be heard at the start.
// What of it comes from a source, and what is a guess: docs/two-metres.md. The numbers are `CFG.vhf` (config.js).

/** @import { Place } from './types' */
import { CFG } from './config.js';

const T = CFG.vhf;
export const WAVE = 2.08;                          // metres: the wavelength at 144 MHz
export const SENDER = 2.5, HAND = 1.5;             // metres over the ground: a transmitter's antenna, and yours
/** @param {number} db */ export const decibels = db => 10 ** (db / 20);

// How the wave thins out with distance: as 1 / distance close by and far off, and faster in between, where the ground takes its part.
const NEAR = 20, FAR = 300, STEEPER = T.fall / (20 * Math.log10(2));
/** @param {number} d */ export const thins = d => d <= NEAR ? 1 / d : d <= FAR ? (NEAR / d) ** STEEPER / NEAR : (NEAR / FAR) ** STEEPER / NEAR * FAR / d;
export const FULL = CFG.refDistance * decibels(T.power);      // the field 1 m off, where 1 is what just reaches full volume at 0 dB

// ── one leg of a way ──
// What the land takes off it, in dB: the loss over a knife edge (ITU-R P.526) at the point of the ground that stands
// highest against the line, measured in Fresnel zones. Nothing with the line well clear, 6 dB where it grazes, some 15 to 25 behind a hill.
// And what the forest takes (ITU-R P.833, one end in woodland): much in its first 100 m, then less and less, as the wave finds its way over the crowns.
// It counts as forest where the line is lower than the crowns. `ground(x, z)`: its height; `wooded(x, z)`: whether trees stand there.
const STEP = 12, CROWNS = 16;
/** @typedef {(x: number, z: number) => number} Heights @typedef {(x: number, z: number) => boolean} Yes @typedef {(x: number, z: number) => boolean | number} Wooded */
/** @param {Heights} ground @param {Wooded} wooded @returns {(ax: number, az: number, ah: number, bx: number, bz: number, bh: number) => number} */
export const losses = (ground, wooded) => (ax, az, ah, bx, bz, bh) => {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(d / STEP));
  let worst = -9, wood = 0;
  for (let i = 1; i < n; i++) {
    const f = i / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, over = ground(x, z) - (ah + (bh - ah) * f);
    const v = over * Math.sqrt(2 / (WAVE * d * f * (1 - f)));
    if (v > worst) worst = v;
    if (over > -CROWNS && wooded(x, z)) wood++;
  }
  const u = worst - 0.1, hill = worst > -0.78 ? 6.9 + 20 * Math.log10(Math.sqrt(u * u + 1) + u) : 0;
  return hill * T.hillShadow + T.forestMost * (1 - Math.exp(-wood / n * d / 100 * T.forestLoss / T.forestMost));
};

// IARU part B, 27.3: "All transmitters including the beacon(s) shall be clearly audible during the whole competition from the start point, using a receiver of average sensitivity."
// Whether one at (x, z) is, by its straight way alone and with the attenuator all the way out, and `spare` dB to spare.
/** @param {Place} start @param {Heights} ground @param {Wooded} wooded @param {number} [spare] @returns {Yes} */
export function heardFrom(start, ground, wooded, spare = T.spare) {
  const loss = losses(ground, wooded), ear = ground(start.x, start.z) + HAND, least = T.clear * decibels(spare - T.gain[1]);
  return (x, z) => FULL * thins(Math.hypot(x - start.x, z - start.z)) * decibels(-loss(x, z, ground(x, z) + SENDER, start.x, start.z, ear)) >= least;
}
