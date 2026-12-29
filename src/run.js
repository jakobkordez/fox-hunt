// @ts-check
// The run in progress, kept in the browser (`foxhunt:run`) so that a refresh, a crash or a lost picture
// does not end it. Only one is kept, and the first lesson neither makes, takes up nor clears one. What is only for the eye or the ear (bob, breath) is not in it.

/** @import { SavedRun, Place, Fox } from './types' */
import { HALF, LESSON, RACES, FORMATS, FOX_CODES, FOX_COLORS, COURSE_COLOR, PENCIL, seed, formatName, bandName, bandFor, stored, keep, forget } from './config.js';
import { foxes, beacon, finish, corridors, trails } from './world.js';
import { S, player, bearings } from './state.js';
import { clock } from './receiver.js';

const VERSION = 4;              // count up when the shape below changes: older ones are then thrown away
const EVERY = 5;                // seconds between two saves while running

// What course the seed gives today, in one number: a change to the land or to the format gives the same seed another one. A run (or a best, menu.js) from
// before such a change has another number, or none, and is dropped: it would go on in a wood that is no longer there.
export const COURSE_MARK = /** @type {Place[]} */ ([...foxes, beacon, finish, ...corridors.map(c => c.pts.at(-1)), ...trails.map(t => t.pts[t.pts.length >> 1])])
  .flatMap(p => [Math.round(p.x * 10), Math.round(p.z * 10)]).reduce((h, v) => Math.imul(h ^ v, 16777619) >>> 0, 2166136261);

let on = false;                 // whether there is a run here to keep. Once it has ended, leaving the page must not save it again
let last = 0;                   // the run time at the last save
/** @type {string | null} */ let wrote = null;               // what this page last wrote, or took up
export const runTime = () => Math.max(0, clock() - S.raceStart);

// The route: a point every few metres gone, so that a line through them follows a trail's bends. Only the
// result screen shows it. Longer steps than one frame can take (a test that moves you) are not joined by a line.
const STEP = 40;                // between two points, in tenths of a metre
export const GAP = 3 * STEP;    // points further apart than this were not run between
export function record(atOnce = false) {
  if (LESSON) return;
  const r = S.route, n = r.length, x = player.x * 10, z = player.z * 10;
  if (n && !atOnce && Math.hypot(x - r[n - 3], z - r[n - 2]) < STEP) return;
  r.push(Math.round(x), Math.round(z), Math.max(n ? r[n - 1] : 0, Math.round(runTime() * 10)));
}
// Saved as the differences from point to point, which are short to write: some 10 characters a point.
/** @param {number[]} r */ const packed = r => r.map((v, i) => i < 3 ? v : v - r[i - 3]);
/** @param {number[]} d */ const unpacked = d => { const r = [...d]; for (let i = 3; i < r.length; i++) r[i] += r[i - 3]; return r; };
/** @param {any} d @param {number} time */ const soundRoute = (d, time) => {
  if (!Array.isArray(d) || d.length % 3 || !d.every(Number.isInteger)) return false;
  return unpacked(d).every((v, i) => i % 3 < 2 ? Math.abs(v) <= 1e5 : v >= 0 && v <= (time + 1) * 10 && (i < 3 || d[i] >= 0));
};

export function follow() { on = !LESSON; }                  // from Start or Resume on
export function clear() { on = false; if (!LESSON) forget('run'); }

// Says whether the run is safe: false if there is none, or the browser keeps nothing.
export function save() {
  if (!on || (S.state !== 'running' && S.state !== 'paused')) return false;
  last = runTime();
  const text = JSON.stringify({
    version: VERSION, seed, mark: COURSE_MARK, format: formatName, band: bandName, mode: S.mode, time: last,
    player: { x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch },
    stamina: S.stamina, exhausted: S.exhausted, gain: S.gainDb, channel: S.channel,
    assisted: S.assisted, tested: S.tested, punches: S.punches, home: S.home, bearings, route: packed(S.route),
  });
  keep('run', text);
  if (stored('run') !== text) return false;
  wrote = text;
  return true;
}
// Whether another run has been saved over this one, on another page: then this page may not save its own again.
export function giveWay() {
  const now = stored('run');
  if (!on || now === null || now === wrote) return false;
  on = false;
  return true;
}
export function saveNowAndThen() { if (Math.abs(runTime() - last) >= EVERY) save(); }

// The saved run, whatever course it belongs to; null if there is none or it makes no sense.
// A fox may be found up to a second after the time saved: the first Resume on a fresh page sets the clock back a
// few hundredths, so a run saved right after a find, in that moment, can be younger than the find.
/** @param {number} v @param {number} min @param {number} max */ const within = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
/** @param {any} r @returns {r is SavedRun} */ const sound = r => r?.version === VERSION && within(r.seed, 0, 0xffffffff) && Number.isInteger(r.mark) && RACES.includes(r.format)
  && [undefined, '80m', bandFor(r.format, '2m')].includes(r.band)      // a run on 2 m in Sprint, which once had it, cannot go on: it is dropped. No band: saved before there were two bands, and so on 80 m. The page has taken the band of a run on its own course (config.js)
  && ['arcade', 'sim'].includes(r.mode) && within(r.time, 0, 1e7)
  && within(r.player?.x, -1e4, 1e4) && within(r.player.z, -1e4, 1e4) && Number.isFinite(r.player.yaw) && within(r.player.pitch, -1.2, 1.2)
  && within(r.stamina, 0, 1) && within(r.gain, -95, 45) && ['foxes', 'beacon'].includes(r.channel)
  && [r.exhausted, r.assisted, r.tested].every(v => typeof v === 'boolean')
  && Array.isArray(r.punches) && r.punches.every((/** @type {any} */ p) => FOX_CODES.slice(0, FORMATS[/** @type {SavedRun} */ (r).format].foxes).includes(p?.code) && within(p.t, 0, r.time + 1))
  && new Set(r.punches.map((/** @type {any} */ p) => p.code)).size === r.punches.length
  && [undefined, true, false].includes(r.home)                       // none: saved when the beacon had still to be registered
  && Array.isArray(r.bearings) && r.bearings.every((/** @type {any} */ b) => [b?.x, b?.z, b?.yaw].every(Number.isFinite) && [PENCIL, COURSE_COLOR, ...FOX_COLORS].includes(b.color)      // the colour is the line's number too
    && (b.t === undefined || within(b.t, 0, r.time + 1)))              // none: drawn before lines had a time
  && soundRoute(r.route, r.time);
export function saved() {
  try { const r = JSON.parse(/** @type {string} */ (stored('run'))); return sound(r) ? r : null; } catch { return null; }
}

// At load: takes up the saved run if it is one on this course, as a pause. Says whether it did.
export function restore() {
  if (LESSON) return false;
  const r = saved();
  if (!r) { forget('run'); return false; }
  if (r.seed !== seed || r.format !== formatName) return false;      // it waits for its own course
  if (r.mark !== COURSE_MARK) { forget('run'); return false; }        // which is no longer the one it was run on
  /** @param {number} v */
  const at = v => Math.max(-HALF, Math.min(HALF, v));
  Object.assign(player, { x: at(r.player.x), z: at(r.player.z), yaw: r.player.yaw, pitch: r.player.pitch });
  Object.assign(S, { state: 'paused', mode: r.mode, stamina: r.stamina, exhausted: r.exhausted, gainDb: r.gain, channel: r.channel,
    assisted: r.assisted, tested: r.tested, punches: r.punches, home: r.home ?? false, route: unpacked(r.route) });
  for (const p of r.punches) /** @type {Fox} */ (foxes.find(f => f.code === p.code)).found = true;
  bearings.push(...r.bearings);
  // There is no sound yet, and without it the clock stands at 0: the run began that long before.
  S.raceStart = -r.time;
  last = r.time; on = true; wrote = stored('run');
  return true;
}
