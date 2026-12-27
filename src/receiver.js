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

import { CFG, CYCLE, VHF } from './config.js';
import { foxes, beacon } from './world.js';
import { S, player, forward } from './state.js';
import { heardAt, arrivals, beamPattern } from './twoMetres.js';

// The race clock is the audio clock, so the transmitter cycle and the sound never drift apart.
export const clock = () => S.audio ? S.audio.ctx.currentTime : 0;

// The cycle starts with the race, so it goes by the run's time: after a refresh the same fox is on air.
export function activeFox() {
  if (S.onlyFox !== null) return { index: S.onlyFox, remaining: Infinity };
  const t = (((clock() - S.raceStart) % CYCLE) + CYCLE) % CYCLE;
  const index = Math.min(CFG.foxCount - 1, Math.floor(t / CFG.slotSeconds));
  return { index, remaining: CFG.slotSeconds - (t - index * CFG.slotSeconds) };
}

// `s` is the sine of the transmitter's bearing off the rod axis, positive on the red-arrow side.
export const antennaPattern = s => S.sense
  ? Math.hypot((1 + s) / 2, CFG.senseFloor)
  : Math.hypot(Math.abs(s), CFG.nullFloor);

export function rodAxis() {                        // world direction the rod points in
  const [fx, fz] = forward(), c = Math.cos(S.rxAngle), s = Math.sin(S.rxAngle);
  return [fx * c + fz * s, fz * c - fx * s];       // turned +90°: rod points to your left, arrow forward
}

// How well the receiver hears what comes in `a` radians to the right of where you look: for the compass.
export const patternAt = a => VHF ? beamPattern(Math.cos(a)) : antennaPattern(Math.sin(a + S.rxAngle));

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

export function receiverLevel() {
  if (VHF) return beamLevel();
  const src = S.channel === 'beacon' ? beacon : foxes[activeFox().index];
  const dx = src.x - player.x, dz = src.z - player.z;
  const d = Math.max(1, Math.hypot(dx, dz));
  const [ax, az] = rodAxis();
  const s = (ax * dz - az * dx) / d;
  const G = 10 ** (S.gainDb / 20);
  return { level: Math.tanh(G * antennaPattern(s) * CFG.refDistance / d), noise: Math.min(0.2, 0.025 * G), distance: d };
}
