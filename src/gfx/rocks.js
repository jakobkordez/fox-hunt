// What the stones and drains of crossings.js are made of. Apart from it, for they are only laid once the ground is there, and
// their shaders are asked for before (ahead.js).

import * as THREE from 'three';
import { streams, crossings } from '../world.js';
import { rockMap } from './textures.js';
import { dress, UNDERSIDE } from './shading.js';
import { weather } from './props.js';
import { warmUp, warmShadows } from './stage.js';

export const rock = dress(weather(new THREE.MeshStandardMaterial({ map: rockMap, color: 0xc8c4b8, roughness: 0.95 }), 0.04, 3), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });       // the boulders' rock and their shader, with finer markings, and damp at the foot. (`weather` does not lay on the `map` by itself: it is named so that the stones' shadows use a shader there is.)
export const concrete = dress(new THREE.MeshStandardMaterial({ map: rockMap, color: 0xcfcabd, roughness: 1, side: THREE.DoubleSide }), { canopy: 'full', key: 'concrete' });
export const dark = new THREE.MeshBasicMaterial({ color: 0x07090a, side: THREE.DoubleSide });
export const built = dress(weather(new THREE.MeshStandardMaterial({ color: 0x7e7d77, roughness: 0.95 })), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });       // the boulders' rock, with their moss and grain
built.userData.rare = concrete.userData.rare = dark.userData.rare = true;      // hardly ever in the first picture (warmUp() in stage.js)

// One of each that this course has.
{
  const stone = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(), rock, 1), some = [], mouth = new THREE.CylinderGeometry().toNonIndexed(), pipes = crossings.some(c => c.kind === 'pipe'), drains = crossings.some(c => c.kind !== 'ford');
  stone.setColorAt(0, new THREE.Color());
  if (streams.length) some.push(stone);
  if (pipes) some.push(new THREE.Mesh(mouth, concrete));
  for (const one of some) one.castShadow = one.receiveShadow = true;
  if (drains) some.push(new THREE.Mesh(mouth, dark));
  warmUp(some);
  warmShadows(some);
}
