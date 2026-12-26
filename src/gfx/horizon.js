// What stands on the horizon beyond the haze: three ranges of hills, each paler and bluer than the
// one in front. They are too far away to walk towards, so they are drawn around the camera like
// the sky, behind everything else. Each range fades into the haze at its foot, which is where the
// real ground has faded into the same haze.

import * as THREE from 'three';
import { noise } from '../config.js';
import { scene, ORDER, FARTHEST, SUN_DIR, hazeTowards, aroundCamera, farClouds, SUN_THROUGH_FAR_CLOUDS } from './stage.js';

const R = 1000, STEPS = 900, DEG = Math.PI / 180;

// `low`…`high` is how far above the horizon the skyline runs, in degrees. `rough` adds the ragged
// edge of treetops. `sharp` turns rounded hills into peaks. `fade` is how much haze lies in front,
// `foot` how far the range sinks into the haze at the horizon (the nearest one is all haze
// there, as is the last of the real ground: see `beyond` in terrain.js). With `valleys` that mist has no level top: it
// lies deep in some places and thin in others, and from a hilltop a low ridge shows in it below the horizon, faintly, since the
// real ground ends in front of them. `away` is how many metres off the range is meant to be, which says
// which clouds stand over it: their shade drifts over the hills as over the land in front. Only
// the nearest range has it: farther off a cloud's shade would be a streak, too narrow for the corners.
function range(order, { low, high, wave, rough, sharp, colour, fade, foot, valleys = false, away = null }) {
  const pos = [], colr = [], bare = [], idx = [], base = new THREE.Color(colour), top = new THREE.Color(), haze = new THREE.Color(), c = new THREE.Color();
  const ring = (f, salt) => (cx, sz) => noise(cx * f + 31.7 * salt, sz * f + 17.3 * salt);   // noise read round a circle joins up with itself
  const broad = ring(wave, order + 1), mid = ring(wave * 2.9, order + 5), fine = ring(wave * 9, order + 9), trees = ring(140, order + 13), mist = ring(4.5, order + 17), wisps = ring(17, order + 21);
  for (let i = 0; i <= STEPS; i++) {
    const a = i / STEPS * 2 * Math.PI, x = Math.cos(a), z = Math.sin(a);
    let n = 0.58 * broad(x, z) + 0.3 * mid(x, z) + 0.12 * fine(x, z);
    if (valleys) n = Math.max(0, Math.min(1, 0.5 + 1.5 * (n - 0.5)));
    if (sharp) n = Math.pow(1 - Math.abs(2 * n - 1), 1.6);
    const skyline = (low + (high - low) * n + rough * (trees(x, z) - 0.5)) * DEG;
    const lit = 0.9 + 0.16 * Math.max(0, x * SUN_DIR.x + z * SUN_DIR.z);       // the side under the sun is a little brighter
    hazeTowards(x, z, haze);                         // and the haze in front of it is the colour of the haze that way
    top.copy(base).lerp(haze, fade);
    // four rows: far below the horizon, just below it (where the land has sunk into the mist), part of the way up, and the skyline
    let rows = [[-0.3, foot], [-0.012, foot], [Math.tan(skyline) * 0.45, foot * 0.4], [Math.tan(skyline), 0]];
    if (valleys) {                                   // and two more: a low ridge standing out of the mist, dark along its top only
      const lies = Math.max(0, Math.min(1, 0.5 + 2.2 * (mist(x, z) - 0.5)));      // how deep the mist lies this way
      const crest = (low + (high - low) * n) * DEG;
      const ridge = Math.min(0.6 * crest, -0.024 + 0.062 * (0.55 * mist(z, x) + 0.45 * wisps(x, z))) + 0.0012 * (trees(z, x) - 0.5);
      rows = [[-0.3, foot], [ridge - 0.028, foot], [ridge, foot * (0.62 + 0.2 * lies)], [ridge + 0.0004, foot * (0.93 + 0.07 * lies)], [(ridge + crest) / 2, foot * (0.3 + 0.35 * lies)], [Math.tan(skyline), foot * 0.12 * lies]];
    }
    for (const [height, sunk] of rows) {
      pos.push(x * R, height * R, z * R);
      c.copy(top).multiplyScalar(lit).lerp(haze, sunk);
      colr.push(c.r, c.g, c.b); bare.push(0.6 * (1 - fade) * (1 - sunk));           // and how much of it is sunlight on the hill, not haze or sky light
    }
    const deep = rows.length;
    if (i) for (let o = i * deep, r = 0; r < deep - 1; r++) idx.push(o - deep + r, o + r, o - deep + 1 + r, o - deep + 1 + r, o + r, o + 1 + r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('bare', new THREE.Float32BufferAttribute(bare, 1));
  g.setIndex(idx);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, side: THREE.DoubleSide });
  const behindAll = shader => { shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n  ${FARTHEST}`); };
  material.onBeforeCompile = !away ? behindAll : shader => {
    behindAll(shader);
    Object.assign(shader.uniforms, farClouds, { uAway: { value: away / R } });
    shader.vertexShader = `uniform float uAway;\nattribute float bare;\n${SUN_THROUGH_FAR_CLOUDS}\n` + shader.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\n  vColor.rgb *= mix( 1.0, sunThroughClouds( cameraPosition + position * uAway ), bare );');
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = ORDER.hills + order;        // after the sky, farthest range first
  scene.add(mesh);
  aroundCamera.push(mesh);
}

range(0, { low: 2.5, high: 11, wave: 2.2, rough: 0, sharp: true, colour: 0x4f6d8f, fade: 0.52, foot: 0.5 });       // mountains
range(1, { low: 1.6, high: 6.5, wave: 3.1, rough: 0.12, sharp: false, colour: 0x38565a, fade: 0.4, foot: 0.55 });   // wooded ridges
range(2, { low: 0.8, high: 3.6, wave: 4.3, rough: 0.3, sharp: false, colour: 0x2a432e, fade: 0.32, foot: 1, valleys: true, away: 2500 });   // the next hills over

import { lap } from '../config.js';
lap('horizon');
