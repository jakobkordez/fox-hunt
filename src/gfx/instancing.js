// Many copies of one shape, grouped by the patch of ground they stand on. One mesh per patch lets
// the renderer skip what is behind you, and cull() hide what is lost in the haze or swap a patch
// between its detailed and its simple version.

import * as THREE from 'three';
import { scene } from './stage.js';

const patches = [], dummy = new THREE.Object3D(), tint = new THREE.Color();

// `set(item, dummy, tint)` places one copy; return true to use the tint. A patch is drawn while
// its centre is between `near` and `far` away, each stretched by the same margin for the patch's
// own size, so a detailed layer ending at X and a simple layer starting at X never overlap.
// `at` gives an item's position when it is not the item itself. `shadow` makes the copies cast shadows.
// `exact` drops the margin: the patch is drawn exactly while its centre is between `near` and `far`,
// for a pair of layers that dissolve into each other across a band they both cover.
// `each(mesh, list)` is called for every patch once it is filled, to give it something of its own.
export function instances(geo, mat, items, set, { near = 0, far = 400, size = 160, at = it => it, shadow = false, receive = true, exact = false, each = null } = {}) {
  const buckets = new Map();
  for (const it of items) {
    const p = at(it), key = Math.floor(p.x / size) + ',' + Math.floor(p.z / size);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(it);
  }
  for (const [key, list] of buckets) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, n) => {
      dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0, 'XYZ'); dummy.scale.set(1, 1, 1);
      if (set(it, dummy, tint)) mesh.setColorAt(n, tint);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    each?.(mesh, list);
    mesh.castShadow = shadow; mesh.receiveShadow = receive;
    mesh.visible = false;
    const [cx, cz] = key.split(',').map(Number);
    const margin = exact ? 0 : size * 0.75;
    patches.push({ mesh, x: (cx + 0.5) * size, z: (cz + 0.5) * size, near: near ? near + margin : 0, far: far + margin });
    scene.add(mesh);
  }
}

export function cull(x, z) {
  for (const p of patches) {
    const d = Math.hypot(p.x - x, p.z - z);
    p.mesh.visible = d >= p.near && d < p.far;
  }
}
