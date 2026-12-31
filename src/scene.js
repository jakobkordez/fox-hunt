// Everything you see in 3D. The pieces live in src/gfx; this file puts the camera where the
// runner's eyes are and draws a frame.

import { groundAt } from './world.js';
import { S, player } from './state.js';
import { strideNow } from './body.js';
import { canvas, camera, renderer, scene, sun, shadeLight, clouds, resize, drawFrame, warmUp, warmShadows, reportShaders, firstShaders, countReady, cardDone, drawReady, drawnOf, buildRest, look } from './gfx/stage.js';
import { animateTerrain, wireGround } from './gfx/terrain.js';
import { updateGrass, grassToCome } from './gfx/plants.js';
import { updateFloor } from './gfx/floor.js';
import { layGroundWires, updateMarks } from './gfx/props.js';
import './gfx/horizon.js';
import './gfx/contact.js';
import { sowed } from './gfx/crossings.js';
import { updateBanks, sow } from './gfx/banks.js';
import { updateLife, life } from './gfx/life.js';
import { poseReceiver } from './gfx/receiverModel.js';
import { cull } from './gfx/instancing.js';
import { finishFrame } from './gfx/finish.js';
import { MENU, MENU_VIEW, lap } from './config.js';

layGroundWires(wireGround);
sow(sowed);
// Everything is in the scene now: ask for whatever shaders have not been asked for yet (most are, in gfx/ahead.js).
warmUp();
warmShadows();
lap(`scene: ${renderer.info.programs.length} shaders asked for`);

export { canvas, resize, reportShaders, firstShaders, countReady, cardDone, drawReady, drawnOf, buildRest, grassToCome };

// ── the view bob: your eyes go down as a foot lands and up between, with the receiver and the footsteps. Up and down only: a turn, a
// tilt or a step aside would move what is far away, and a direction is judged by that. It is the same on all ground: the lurch in brush
// and water is the receiver's alone. Moved on in update(), only read in arrange().
const EYES = MENU ? MENU_VIEW.eyes : 1.7, BOB = [0, 0.017, 0.0225, 0.026];         // metres above the ground, and metres each way standing, at a walk, a run and a sprint, before the easing: it leaves 1.1, 1.8 and 2.2 cm
const EASE = 5.5, REST = 22;                       // it follows the steps by the metre, or slow ground would make more of it, and comes to rest by the second
let bob = 0, stepped = 0, moved = 0;
export function moveEyes(dt) {
  if (!(dt > 0)) return;
  if (S.stepDist >= stepped) moved = S.stepDist - stepped;       // at the end of a step the count starts over: then about as far as the frame before
  stepped = S.stepDist;
  const { gait, rise } = strideNow(), goes = moved > 1e-4;       // against a trunk or a tape you stand, whatever is pressed
  bob += ((goes ? rise * BOB[gait] : 0) - bob) * (1 - Math.exp(goes ? -EASE * moved : -REST * dt));
  if (!goes && Math.abs(bob) < 1e-5) bob = 0;              // standing, it is EYES to the last digit
}

// The picture's own clock, in seconds: that of the page, less the time it was held. While it is held (in a pause) wind, clouds, water and all that flies stand still, however
// often the picture is drawn, and afterwards they go on from there, without a jump.
let heldAt = null, late = 0;
const secondsNow = () => (heldAt ?? performance.now() / 1000) - late;
export function holdClock(on) {
  if (on === (heldAt !== null)) return;
  const now = performance.now() / 1000;
  if (on) heldAt = now; else { late += now - heldAt; heldAt = null; }
}

// Everything into its place for where you are and look.
export function arrange(seconds = secondsNow()) {
  camera.position.set(player.x, groundAt(player.x, player.z) + EYES, player.z);
  updateMarks(camera.position);                    // before the bob, or a flag just hidden by brush would come and go with the steps
  if (S.bob) camera.position.y += bob;
  camera.rotation.set(player.pitch, player.yaw, 0);
  look();
  updateFloor(player.x, player.z, updateGrass(player.x, player.z));
  updateBanks(player.x, player.z);
  cull(player.x, player.z);
  animateTerrain(seconds);
  updateLife(seconds, player.x, player.z);
  poseReceiver();
}
export function render() {
  const seconds = secondsNow();
  arrange(seconds);
  drawFrame(seconds);
  cost = { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
  finishFrame();
}

// For checks: what the last frame cost in triangles and draw calls, and the stage itself.
let cost = { triangles: 0, calls: 0 };
export const renderStats = () => cost;
export const stage = { scene, camera, renderer, sun, shadeLight, clouds };
export { life };
