// Everything you see in 3D. The pieces live in src/gfx; this file puts the camera where the
// runner's eyes are and draws a frame.

import { groundAt } from './world.js';
import { player } from './state.js';
import { canvas, camera, renderer, scene, sun, shadeLight, clouds, resize, drawFrame, warmUp, warmShadows, reportShaders, firstShaders, countReady, cardDone, drawReady, drawnOf, look } from './gfx/stage.js';
import { animateTerrain, drawSides, wireGround } from './gfx/terrain.js';
import { updateGrass } from './gfx/plants.js';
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
import { follow } from './gfx/quality.js';
import { lap } from './config.js';

layGroundWires(wireGround);
sow(sowed);
// Everything is in the scene now: ask for whatever shaders have not been asked for yet (most are, in gfx/ahead.js).
warmUp();
warmShadows();
follow(drawSides);                               // only now: the shaders for both sides have been asked for, whatever the level
lap(`scene: ${renderer.info.programs.length} shaders asked for`);

export { canvas, resize, reportShaders, firstShaders, countReady, cardDone, drawReady, drawnOf };

// Everything into its place for where you are and look.
export function arrange(seconds = performance.now() / 1000) {
  camera.position.set(player.x, groundAt(player.x, player.z) + 1.7, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  look();
  updateMarks(camera.position);
  updateFloor(player.x, player.z, updateGrass(player.x, player.z));
  updateBanks(player.x, player.z);
  cull(player.x, player.z);
  animateTerrain(seconds);
  updateLife(seconds, player.x, player.z);
  poseReceiver();
}
export function render() {
  const seconds = performance.now() / 1000;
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
