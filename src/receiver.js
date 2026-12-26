// The 80 m receiver, as built: a ferrite rod plus a short whip (the sense antenna).
//  - Rod alone: figure-of-eight. Sharp nulls off both ends of the rod, broad maxima off its sides.
//  - Sense held: the whip is added and the pattern becomes a cardioid, loud towards the side with
//    the red arrow and quiet towards the other side. Broad, so it only tells you which way.
// Field strength falls off as 1/d, and the audio stage saturates, so an overdriven receiver loses
// its null until you back the gain off.

import { CFG, CYCLE } from './config.js';
import { foxes, beacon } from './world.js';
import { S, player, forward } from './state.js';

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

export function receiverLevel() {
  const src = S.channel === 'beacon' ? beacon : foxes[activeFox().index];
  const dx = src.x - player.x, dz = src.z - player.z;
  const d = Math.max(1, Math.hypot(dx, dz));
  const [ax, az] = rodAxis();
  const s = (ax * dz - az * dx) / d;
  const G = 10 ** (S.gainDb / 20);
  return { level: Math.tanh(G * antennaPattern(s) * CFG.refDistance / d), noise: Math.min(0.2, 0.025 * G), distance: d };
}
