// @ts-check
// The 80 m receiver, as built: a ferrite rod plus a short whip (the sense antenna).
//  - Rod alone: figure-of-eight. Sharp nulls off both ends of the rod, broad maxima off its sides.
//  - Sense held: the whip is added and the pattern becomes a cardioid, loud towards the side with
//    the red arrow and quiet towards the other side. Broad, so it only tells you which way.
// Field strength falls off as 1/d, and the audio stage saturates, so an overdriven receiver loses
// its null until you back the gain off.
//
// On 2 m there is another receiver: a small beam with one broad lobe forward and no sense buttons, and
// the wave comes by several ways (twoMetres.js). Its audio stage saturates like this one, but its hiss is
// steady and sinks under a carrier.

// In Foxoring all foxes send at once, and are so weak that each is heard only from near (`fieldOf`): what
// comes in is the sum of them, and with none in range there is only the hiss.

/** @import { Place } from './types' */
import { CFG, VHF } from './config.js';
import { foxes, beacon } from './world.js';
import { S, player, forward } from './state.js';
import { heardAt, arrivals, beamPattern } from './twoMetres.js';
import { turnAt } from './analysis.js';

// The race clock is the audio clock, so the transmitter cycle and the sound never drift apart.
export const clock = () => S.audio ? S.audio.ctx.currentTime : 0;

// Foxoring: how strong a fox is `d` metres away, as part of the level at 0 dB; and which one is strongest at a place, whichever way
// you look there. `heard`: whether it can be, turned the right way and with that gain.
const { near, range, heard } = CFG.weak ?? /** @type {any} */ ({});
/** @param {number} d */ export const fieldOf = d => near / d / (1 + (d / range) ** 3);
/** @param {Place} f */ const away = f => Math.max(1, Math.hypot(f.x - player.x, f.z - player.z));
/** @param {Place} place @param {number} gainDb */
export function strongestAt({ x, z }, gainDb) {
  const all = foxes.map(f => Math.max(1, Math.hypot(f.x - x, f.z - z))), least = Math.min(...all);
  return { index: all.indexOf(least), remaining: Infinity, heard: 10 ** (gainDb / 20) * fieldOf(least) >= heard };
}

// The cycle starts with the race, so it goes by the run's time: after a refresh the same fox is on air.
export function activeFox() {
  if (CFG.weak) return strongestAt(player, S.gainDb);
  if (S.onlyFox !== null) return { index: S.onlyFox, remaining: Infinity };
  return turnAt(clock() - S.raceStart, CFG.slotSeconds, CFG.foxCount);
}

// `s` is the sine of the transmitter's bearing off the rod axis, positive on the red-arrow side.
/** @param {number} s */ export const antennaPattern = s => S.sense
  ? Math.hypot((1 + s) / 2, CFG.senseFloor)
  : Math.hypot(Math.abs(s), CFG.nullFloor);

export function rodAxis() {                        // world direction the rod points in
  const [fx, fz] = forward(), c = Math.cos(S.rxAngle), s = Math.sin(S.rxAngle);
  return [fx * c + fz * s, fz * c - fx * s];       // turned +90°: rod points to your left, arrow forward
}

// How well the receiver hears what comes in `a` radians to the right of where you look: for the compass.
/** @param {number} a */ export const patternAt = a => VHF ? beamPattern(Math.cos(a)) : antennaPattern(Math.sin(a + S.rxAngle));

const tuned = () => S.channel === 'beacon' ? foxes.length : activeFox().index;
function beamLevel() {
  const [fx, fz] = forward(), G = 10 ** (S.gainDb / 20), k = tuned(), src = foxes[k] ?? beacon;
  // The carrier is on for a fox's whole turn, so the hiss goes by it and not by the keying. The attenuator sits at the antenna: it takes from
  // the carrier, and so lets the hiss come up, but not from the hiss itself, which the set makes behind it.
  const carrier = G * heardAt(k, player.x, player.z, fx, fz), { hiss, hissHalf } = CFG.vhf;
  return { level: Math.tanh(carrier), carrier, noise: hiss / (1 + (carrier / hissHalf) ** 2), distance: Math.max(1, Math.hypot(src.x - player.x, src.z - player.z)) };
}
// The ways by which what is on air reaches you on 2 m, for test mode's map and the console; none on 80 m.
export const pathsHere = () => VHF ? arrivals(tuned(), player.x, player.z) : [];

// All foxes at once: `levels` is what each comes to. The audio stage saturates on their sum, which so stays under 1, and shares it out among them.
function weakLevels() {
  const [ax, az] = rodAxis(), G = 10 ** (S.gainDb / 20), all = foxes.map(away);
  const parts = foxes.map((f, i) => G * fieldOf(all[i]) * antennaPattern((ax * (f.z - player.z) - az * (f.x - player.x)) / all[i]));
  const sum = parts.reduce((a, b) => a + b), level = Math.tanh(sum);
  return { level, levels: parts.map(p => p / sum * level), noise: hissAt(G), distance: Math.min(...all) };
}
/** @param {number} G */ const hissAt = G => Math.min(0.2, 0.025 * G);

export function receiverLevel() {
  if (VHF) return beamLevel();
  if (CFG.weak && S.channel === 'foxes') return weakLevels();
  const src = S.channel === 'beacon' ? beacon : foxes[activeFox().index];
  const dx = src.x - player.x, dz = src.z - player.z;
  const d = Math.max(1, Math.hypot(dx, dz));
  const [ax, az] = rodAxis();
  const s = (ax * dz - az * dx) / d;
  const G = 10 ** (S.gainDb / 20);
  return { level: Math.tanh(G * antennaPattern(s) * CFG.refDistance / d), noise: hissAt(G), distance: d };
}
