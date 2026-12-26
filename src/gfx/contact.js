// Contact shade: the ground is darker right where something stands on it, because the thing hides
// part of the sky. A soft dark patch lies at the foot of every full-grown tree and under every
// building, stand and log stack. Without it they look set down on the ground, not rooted in it.

import * as THREE from 'three';
import { HALF } from '../config.js';
import { groundAt, trees, blocks } from '../world.js';
import { instances } from './instancing.js';
import { roundShade, boxShade } from './textures.js';

const patch = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const shade = (alphaMap, opacity) => new THREE.MeshBasicMaterial({
  color: 0x05080b, alphaMap, opacity, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
});
const UP = new THREE.Vector3(0, 1, 0), lie = new THREE.Vector3(), turn = new THREE.Quaternion();
// Lay the patch on the slope at (x, z), turned by `rot` about the upright.
function lay(d, x, z, rot = 0) {
  lie.set(groundAt(x - 1, z) - groundAt(x + 1, z), 2, groundAt(x, z - 1) - groundAt(x, z + 1)).normalize();
  d.position.set(x, groundAt(x, z) + 0.05, z);
  d.quaternion.setFromUnitVectors(UP, lie).multiply(turn.setFromAxisAngle(UP, rot));
}

const near = trees.filter(t => t.cls !== 2 && Math.abs(t.x) < HALF + 120 && Math.abs(t.z) < HALF + 120);
instances(patch, shade(roundShade, 0.5), near, (t, d) => {
  const across = t.pole ? 0.9 + 1.2 * t.k : 2.2 + 2.4 * t.k;
  lay(d, t.x, t.z);
  d.scale.set(across, 1, across);
}, { far: 70, size: 60, receive: false });

instances(patch, shade(boxShade, 0.55), blocks, (b, d) => {
  lay(d, b.x, b.z, b.rot);
  d.scale.set(b.hw * 2.6 + 0.5, 1, b.hd * 2.6 + 0.5);
}, { far: 160, size: 120, receive: false });

import { lap } from '../config.js';
lap('contact shade');
