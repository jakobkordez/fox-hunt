// What stands on the horizon beyond the haze: low ridges in the mist, two ranges of wooded hills, and the Alps behind them, each paler than what is in front of it.
// They are too far away to walk towards, so they are drawn around the camera like the sky, behind everything else.
// farLand.js makes the land and its light, in a worker beside the page: each course has its own. Here it becomes one mesh, whose colours are finished but for the shade of the clouds.
// The first picture waits for it (`stillRising()`, asked by `whenBuilt()` in src/main.js).

import * as THREE from 'three';
import { seed, lap } from '../config.js';
import { makeFarLand, SECTORS, DIRECTIONS } from './farLand.js';
import FarLandWorker from './farLandWorker.js?worker&inline';
import { scene, ORDER, FARTHEST, SUN_DIR, hazeTowards, aroundCamera, farClouds, SUN_THROUGH_FAR_CLOUDS } from './stage.js';

const R = 1000;
const AWAY = 2500;                               // metres off that the hills are meant to be, which says which clouds stand over them: their shade drifts over the nearest as over the land in front
const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false });
material.onBeforeCompile = shader => {
  Object.assign(shader.uniforms, farClouds, { uAway: { value: AWAY } });
  // `centroid`: many faces are thinner than a pixel, and a colour worked out beside such a face, in the pixel's middle, shows as a bright dot
  const varying = 'centroid varying vec4 vColor;';
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_pars_fragment>', varying);
  shader.vertexShader = `uniform float uAway;\n${SUN_THROUGH_FAR_CLOUDS}\n` + shader.vertexShader
    .replace('#include <color_pars_vertex>', varying)
    .replace('#include <project_vertex>', `#include <project_vertex>\n  ${FARTHEST}`)
    .replace('#include <color_vertex>', '#include <color_vertex>\n  if ( color.a > 0.0 ) vColor.rgb *= mix( 1.0, sunThroughClouds( cameraPosition + position * uAway ), color.a );');
};
const shape = ({ position, colour, index }) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 4, true));
  return g.setIndex(new THREE.BufferAttribute(index, 1));
};
// Until the land has come one empty triangle stands for it, so that the shader is asked for at once.
const mesh = new THREE.Mesh(shape({ position: new Float32Array(9), colour: new Uint16Array(12), index: new Uint32Array(3) }), material);
mesh.scale.setScalar(R);
mesh.frustumCulled = false;
mesh.renderOrder = ORDER.hills;
scene.add(mesh);
aroundCamera.push(mesh);

let starts = null;                               // where each sector begins in the index; null while the land is being made
export const stillRising = () => !starts;
{
  const haze = new Float32Array(DIRECTIONS * 3), colour = new THREE.Color();
  for (let i = 0; i < DIRECTIONS; i++) { const a = i / DIRECTIONS * 2 * Math.PI; hazeTowards(Math.cos(a), Math.sin(a), colour).toArray(haze, i * 3); }
  const wanted = { seed, sun: SUN_DIR.toArray(), haze };
  const take = land => { mesh.geometry.dispose(); mesh.geometry = shape(land); starts = land.starts; lap('horizon: made'); };
  const here = () => { if (!starts) take(makeFarLand(wanted)); };      // where there is no worker
  try {
    const worker = new FarLandWorker();
    worker.onmessage = ({ data }) => { worker.terminate(); take(data); };
    worker.onerror = event => { event.preventDefault(); worker.terminate(); here(); };
    worker.postMessage(wanted);
  } catch { here(); }
}

// Only the sectors in view are drawn: a sixth to two fifths of the circle. `half` is how far the picture reaches to either side of the middle of the view, at any height the hills
// can have (0.3 up, 0.22 down); looking steeply up or down it may be all round.
mesh.onBeforeRender = (_renderer, _scene, camera) => {
  if (!starts) return;
  const e = camera.matrixWorld.elements, down = e[9], level = Math.hypot(e[8], e[10]), wide = camera.aspect * Math.tan(camera.fov * Math.PI / 360) || 9;
  const more = wide * (down > 0 ? 0.3 * down : -0.22 * down) / Math.hypot(1, wide * level), half = more < 1 ? Math.atan(wide * level) + Math.asin(more) : 4;
  const mid = Math.atan2(-e[10], -e[8]), size = 2 * Math.PI / SECTORS;
  let from = Math.floor((mid - half) / size), to = Math.floor((mid + half) / size) + 1;
  if (to - from >= SECTORS) { from = 0; to = SECTORS; }
  const turn = Math.floor(from / SECTORS) * SECTORS;
  mesh.geometry.setDrawRange(starts[from - turn], starts[to - turn] - starts[from - turn]);
};
lap('horizon');
