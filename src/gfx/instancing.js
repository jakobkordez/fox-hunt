// Many copies of one shape, grouped by the patch of ground they stand on. One mesh per patch lets
// the renderer skip what is behind you, and cull() take out what is lost in the haze or swap a patch
// between its detailed and its simple version. A big map has some fifteen thousand patches and
// shows a few hundred, so a patch that is not drawn is not in the scene at all: only walking past
// that many hidden things cost more, each frame, than drawing the ones that show.

import * as THREE from 'three';
import { scene, shadowShows } from './stage.js';
import { quality } from './quality.js';

const patches = [], dummy = new THREE.Object3D(), tint = new THREE.Color(), middle = new THREE.Vector3();

// The ball round all the copies of a patch, for skipping it when it is out of view: round the
// middle of the copies, and as big as the farthest one needs. (Three.js can work one out too, just
// as tight, but takes as long over it as over everything else here.)
function ballRound(mesh, balls) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < balls.length; i += 4) for (let k = 0; k < 3; k++) { const v = balls[i + k], r = balls[i + 3]; if (v - r < lo[k]) lo[k] = v - r; if (v + r > hi[k]) hi[k] = v + r; }
  const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2;
  let radius = 0;
  for (let i = 0; i < balls.length; i += 4) {
    const dx = balls[i] - x, dy = balls[i + 1] - y, dz = balls[i + 2] - z;
    radius = Math.max(radius, Math.sqrt(dx * dx + dy * dy + dz * dz) + balls[i + 3]);
  }
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), radius);
}

// `set(item, dummy, tint)` places one copy; return true to use the tint. What it leaves alone stays
// as it was at the start (upright, at scale 1), so it must set the same things for every copy.
// A patch is drawn while its centre is between `near` and `far` away, each stretched by the same
// margin for the patch's own size, so a detailed layer ending at X and a simple layer starting at
// X never overlap.
// `at` gives an item's position when it is not the item itself. `shadow` makes the copies cast shadows,
// and can be the material to draw those with.
// `exact` drops the margin: the patch is drawn exactly while its centre is between `near` and `far`,
// for a pair of layers that dissolve into each other across a band they both cover.
// `each(mesh, list)` is called for every patch once it is filled, to give it something of its own.
// A material with a `reach` (see dress() in shading.js) dissolves nearer to you at the lower quality
// levels, and the end of the range where it does so moves with it.
export function instances(geo, mat, items, set, { near = 0, far = 400, size = 160, at = it => it, shadow = false, receive = true, exact = false, each = null } = {}) {
  const buckets = new Map();
  for (const it of items) {
    const p = at(it), key = Math.floor(p.x / size) + ',' + Math.floor(p.z / size);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(it);
  }
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const { center, radius } = geo.boundingSphere;
  const { name = null, end = null } = mat.userData.reach ?? {};
  let example = true;                              // the first patch is in the scene from the start, so that warmUp() (stage.js) sees one of each kind
  dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0, 'XYZ'); dummy.scale.set(1, 1, 1);
  for (const [key, list] of buckets) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length), balls = new Float64Array(list.length * 4);
    list.forEach((it, n) => {
      if (set(it, dummy, tint)) mesh.setColorAt(n, tint);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      middle.copy(center).applyMatrix4(dummy.matrix).toArray(balls, n * 4);
      balls[n * 4 + 3] = radius * Math.max(dummy.scale.x, dummy.scale.y, dummy.scale.z);
    });
    ballRound(mesh, balls);
    each?.(mesh, list);
    mesh.castShadow = !!shadow; mesh.receiveShadow = receive;
    if (shadow.isMaterial) mesh.customDepthMaterial = shadow;
    mesh.matrixAutoUpdate = false;                 // it never moves: the copies carry their own places
    const [cx, cz] = key.split(',').map(Number);
    const margin = exact ? 0 : size * 0.75;
    patches.push({ mesh, x: (cx + 0.5) * size, z: (cz + 0.5) * size, near, far, margin, reach: name, end, casts: !!shadow, shown: example });
    if (example) scene.add(mesh);
    example = false;
  }
}

// Those that cast shadows are asked every frame whether any of it falls where you look.
export function cull(x, z) {
  const { reach } = quality.settings;
  for (const p of patches) {
    const d = Math.hypot(p.x - x, p.z - z);
    const near = p.end === 'near' ? p.near * reach[p.reach] : p.near, far = p.end === 'far' ? p.far * reach[p.reach] : p.far;
    const show = (!near || d >= near + p.margin) && d < far + p.margin;
    if (show && p.casts) p.mesh.castShadow = shadowShows(p.mesh.boundingSphere);
    if (show === p.shown) continue;
    p.shown = show;
    if (show) scene.add(p.mesh); else scene.remove(p.mesh);
  }
}
