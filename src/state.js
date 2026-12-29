// @ts-check
// Everything that changes while you play. Modules share it through these objects.

/** @import { State, Player, Bearing } from './types' */
import { CFG, initialMode, initialReceiver, initialTest, initialPitch, initialBob } from './config.js';
import { start, startHeading } from './world.js';

/** @type {State} */
export const S = {
  state: 'menu',         // menu | running | paused | finished | lost (the picture is gone)
  mode: initialMode,     // arcade | sim
  // receiver
  rx: initialReceiver,   // rod | loop: which one you carry on 80 m, a look only
  gainDb: CFG.startGain,
  pitch: initialPitch,   // 2 m: the pitch tone is on
  channel: 'foxes',      // foxes | beacon
  onlyFox: null,         // the first lesson: the one fox that sends, without a pause. null: they take turns
  sense: false,
  senseDir: 0,           // which sense button is held: +1 left (receiver turns left), -1 right, 0 none
  rxAngle: 0,            // how far the receiver is turned right now, -90° … +90° in radians
  // body
  stamina: 1, exhausted: false, breath: 0, breathPhase: 0,
  test: initialTest,            // test mode: endless stamina and a much faster sprint
  tested: false,         // it was on at some point in this run, so the result does not count
  stepDist: 0, bobAmp: 0,
  bob: initialBob,       // the view goes up and down with the steps (scene.js)
  // race
  raceStart: 0, finalTime: 0,
  assisted: false,       // the assists were on at some point in this run, so it counts as Arcade
  left: false,           // this pause came of leaving the page (the window lost focus, or the tab was hidden)
  punches: [],           // { code, t } in the order you found them
  home: false,           // in the finish corridor, and come in at its mouth, by the beacon: only then the finish line counts
  route: [],             // the way you ran, for the map after the finish: x, z, t of one point after the other, in whole tenths of a metre and of a second
  // the big map with a cursor: a bearing waiting to be drawn (Simulation) or lines being rubbed out, and where the cursor is
  placing: null, ghost: null,         // { yaw, color } or { rubs: true }, and { x, z }
  // audio graph, created on the first click
  audio: null, nextBird: 3,
};

/** @type {Player} */ export const player = { x: start.x, z: start.z, yaw: startHeading, pitch: 0 };
/** @type {Set<string>} */ export const keys = new Set();
/** @type {Bearing[]} */ export const bearings = [];      // { x, z, yaw, color, t }: `t` is the run time it was taken at, in seconds (none in a run saved before it had one); the colour says whom it is for (a fox, the beacon, or PENCIL: not said). In Simulation the player gives it, and the game never says if it is right

// How tired you look, 0 to 1: nothing down to `CFG.lowStamina`, all of it with none left, and most of the way there early (0.67 where the stamina is 0.2),
// so that you see it while you can still slow down. It goes by the stamina alone, so it comes and goes without a jump, also where `S.exhausted` ends. The picture's edges and colours (gfx/finish.js) and the receiver's heave (gfx/receiverModel.js) follow it.
export const tiredness = () => { const t = Math.max(0, 1 - S.stamina / CFG.lowStamina); return t * (2 - t); };

/** @returns {[number, number]} */ export const forward = () => [-Math.sin(player.yaw), -Math.cos(player.yaw)];
