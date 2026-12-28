// Many copies of one shape, grouped by the patch of ground they stand on. One mesh per patch lets
// the renderer skip what is behind you, and cull() take out what is lost in the haze or swap a patch
// between its detailed and its simple version. A big map has some fifteen thousand patches and
// shows a few hundred, so a patch that is not drawn is not in the scene at all: only walking past
// that many hidden things cost more, each frame, than drawing the ones that show.

import * as THREE from 'three';
import { scene, camera, shadowShows, needOf, STEP, TURN } from './stage.js';
import { quality } from './quality.js';

const patches = [], casting = new Set(), dummy = new THREE.Object3D(), tint = new THREE.Color(), middle = new THREE.Vector3();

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
// A patch is only filled when you first come near it (LEAD metres before it shows, a patch a frame):
// most of a big map is never seen in one race. So `set` may be called at any time during the race,
// and the place of a copy must depend on nothing but the item: no random numbers drawn in there.
// A patch is drawn while its centre is between `near` and `far` away, each stretched by the same
// margin for the patch's own size, so a detailed layer ending at X and a simple layer starting at
// X never overlap.
// `at` gives an item's position when it is not the item itself. `shadow` makes the copies cast shadows,
// and can be the material to draw those with.
// `exact` drops the margin: the patch is drawn exactly while its centre is between `near` and `far`,
// for a pair of layers that dissolve into each other across a band they both cover.
// `each(mesh, list, { order, x0, x1, z0, z1 })` is called for every patch once it is filled, to give it something of its own.
// `order` goes with `thin`; the rest is the box its copies stand in.
// A material with a `reach` (see dress() in shading.js) dissolves nearer to you at the lower quality
// levels, and the end of the range where it does so moves with it. If each copy dissolves by its own
// distance (`gone`), a patch is taken out as soon as its nearest copy is past that.
// `thin: [name, order]` lets a patch have fewer copies the farther it is, by the distances of that `name` in quality.js
// (`thin`). `order(item)`, from 0 to 1 and always the same, says which: the highest go first. One comes in as
// you come nearer in quarters, over GROW metres: it is not suddenly there. The material's own shader does that
// (the far trees in plants.js), from what `each` gets of its patch; done here, it would send matrices to the graphics card all the time.
// `order` is when they are drawn (ORDER in stage.js).
// `crowd` has the copies that are out of view left out one by one, and those whose shadow is out of view left out of the shadows
// (arrange(), below): for big patches of things with many triangles, that cast a shadow. Not together with `thin`. Such a shape need not cast with all it has:
// `casts` and `draws` in its `userData` are how far its index goes for the shadow and for the picture (thinLeaves() in plants.js).
// Gives back the patches, for drop().
const LEAD = 12;
export const GROW = 8;
export function instances(geo, mat, items, set, { near = 0, far = 400, size = 160, at = it => it, shadow = false, receive = true, exact = false, thin = null, order = 0, crowd = false, each = null } = {}) {
  const buckets = new Map(), made = [];
  for (const it of items) {
    const p = at(it), cx = Math.floor(p.x / size), cz = Math.floor(p.z / size), key = cx * 65536 + cz, bucket = buckets.get(key);
    if (bucket) bucket.list.push(it); else buckets.set(key, { cx, cz, list: [it] });
  }
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const { center, radius } = geo.boundingSphere;
  const { name = null, end = null } = mat.userData.reach ?? {}, gone = mat.userData.gone ?? Infinity;
  const fill = (patch, list) => {
    if (thin) {                                    // the first to go come last, so that a patch is thinned by drawing fewer of its copies
      const inOrder = list.map(it => [thin[1](it), it]).sort((a, b) => a[0] - b[0]);
      list = inOrder.map(o => o[1]);
      patch.order = inOrder.map(o => o[0]);
    }
    const mesh = new THREE.InstancedMesh(geo, mat, list.length), balls = new Float64Array(list.length * 4);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0, 'XYZ'); dummy.scale.set(1, 1, 1);
    list.forEach((it, n) => {
      if (set(it, dummy, tint)) mesh.setColorAt(n, tint);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      middle.copy(center).applyMatrix4(dummy.matrix).toArray(balls, n * 4);
      balls[n * 4 + 3] = radius * Math.max(dummy.scale.x, dummy.scale.y, dummy.scale.z);
      const { x, z } = dummy.position;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    });
    ballRound(mesh, balls);
    each?.(mesh, list, { order: patch.order, x0, x1, z0, z1 });
    mesh.castShadow = !!shadow; mesh.receiveShadow = receive; mesh.renderOrder = order;
    if (shadow.isMaterial) mesh.customDepthMaterial = shadow;
    if (crowd) {
      Object.assign(patch, { balls, cast: list.length, show: list.length });
      mesh.onBeforeShadow = () => { mesh.count = patch.cast; if (geo.userData.casts) geo.drawRange.count = geo.userData.casts; };
      mesh.onAfterShadow = () => { mesh.count = patch.show; if (geo.userData.casts) geo.drawRange.count = geo.userData.draws; };
    }
    mesh.matrixAutoUpdate = false;                 // it never moves: the copies carry their own places
    Object.assign(patch, { mesh, fill: null, x0, x1, z0, z1 });
  };
  for (const { cx, cz, list } of buckets.values()) {
    const margin = exact ? 0 : size * 0.75;
    const patch = { mesh: null, x: (cx + 0.5) * size, z: (cz + 0.5) * size, near, far, margin, reach: name, end, thin: thin?.[0], order: null, crowd, balls: null, cast: 0, show: 0, at: -1, gone, casts: !!shadow, shown: false, due: 0, x0: 0, x1: 0, z0: 0, z1: 0, fill: () => fill(patch, list) };
    if (!made.length) { patch.fill(); patch.shown = true; scene.add(patch.mesh); if (shadow) casting.add(patch); }       // the first patch is in the scene from the start, so that warmUp() (stage.js) sees one of each kind
    made.push(patch); patches.push(patch);
  }
  return made;
}
// Take patches away for good, with what they have on the graphics card. `own` says that each has a geometry to itself.
export function drop(list, own) {
  for (const p of list) {
    patches.splice(patches.indexOf(p), 1);
    casting.delete(p);
    if (!p.mesh) continue;
    scene.remove(p.mesh); p.mesh.dispose();
    if (own) p.mesh.geometry.dispose();
  }
}

// How many copies of a patch that is `off` metres away are drawn: those that are not quite gone there or within the next step.
// Gives back how far you can go before that has to be asked again.
const AHEAD = 0.5;
function thinOut(p, [full, end, least], off) {
  const { mesh, order } = p;
  let n = 0;
  while (n < order.length && (order[n] < least || full + (end - full) * (1 - order[n]) / (1 - least) + GROW > off - AHEAD)) n++;
  mesh.count = n;
  return off < full ? full - off + AHEAD : off > end + GROW + AHEAD ? off - end - GROW : AHEAD;
}

// Put the copies of a patch in order: first those whose shadow may fall in view, then the others that are in view themselves, then
// the rest. The shadows are drawn from the first lot, the picture from the first two. Within each lot the nearest come first, for what stands behind a tree that is
// already drawn costs little (RING: metres; those in one ring of it stay as they are). Only what is out of its place is moved and goes to the graphics card.
const RING = 6;
let held = new Float32Array(16 * 64), keys = new Float32Array(64), from = new Uint16Array(64);
function moved(a, n, first, last) {                // the copies first to last of `a`, n numbers each, by `from`
  held.set(a.subarray(first * n, (last + 1) * n));
  for (let i = first; i <= last; i++) { const to = i * n, at = (from[i] - first) * n; for (let k = 0; k < n; k++) a[to + k] = held[at + k]; }
}
function arrange(p) {
  const { mesh, balls } = p, n = balls.length / 4, at = mesh.instanceMatrix, colour = mesh.instanceColor, { x, z } = camera.position;
  const { center: c, radius } = mesh.boundingSphere;
  if (!needOf(c.x, c.y, c.z, radius)) { mesh.visible = mesh.castShadow = false; return; }        // all of it is out of view
  if (keys.length < n) { keys = new Float32Array(2 * n); from = new Uint16Array(2 * n); held = new Float32Array(32 * n); }
  let cast = 0, show = 0, first = -1, last = -1;
  for (let i = 0; i < n; i++) {
    const bx = balls[i * 4], bz = balls[i * 4 + 2], need = needOf(bx, balls[i * 4 + 1], bz, balls[i * 4 + 3]), key = need ? (need === 2 ? 0 : 1e5) + Math.floor(Math.hypot(bx - x, bz - z) / RING) : 1e6;
    if (need === 2) cast++;
    if (need) show++;
    let j = i;                                     // most are in their places already
    while (j > 0 && keys[j - 1] > key) { keys[j] = keys[j - 1]; from[j] = from[j - 1]; j--; }
    keys[j] = key; from[j] = i;
  }
  for (let i = 0; i < n; i++) if (from[i] !== i) { if (first < 0) first = i; last = i; }
  if (first >= 0) {
    moved(balls, 4, first, last);
    for (const a of colour ? [at, colour] : [at]) { moved(a.array, a.itemSize, first, last); a.addUpdateRange(first * a.itemSize, (last - first + 1) * a.itemSize); a.needsUpdate = true; }
  }
  p.cast = cast; mesh.count = p.show = show; mesh.visible = show > 0; mesh.castShadow = cast > 0;
}

// Which patches to draw. A patch is looked at again only once you have gone as far as it takes for
// anything about it to change (`due`): there are thousands, and nearly all are a long way from that.
// Those that cast shadows are asked every frame whether any of it falls where you look, a crowd each time you have gone STEP or turned by TURN.
let travelled = 0, atX = NaN, atZ = NaN, reachThen = null;
let round = 0, aspect = 0;                       // how often the crowds have been put in order
const stood = new THREE.Vector3(NaN), faced = new THREE.Vector3(), facing = new THREE.Vector3();
export function cull(x, z) {
  const { reach, thin } = quality.settings, again = reach !== reachThen || !(travelled < 1e6);
  if (again) { travelled = 0; reachThen = reach; } else travelled += Math.hypot(x - atX, z - atZ);
  atX = x; atZ = z;
  let spare = 1;
  for (const p of patches) {
    if (!again && travelled < p.due) continue;
    const d = Math.hypot(p.x - x, p.z - z), k = p.reach ? reach[p.reach] : 1;
    const near = p.near && (p.end === 'near' ? p.near * k : p.near) + p.margin, far = (p.end === 'far' ? p.far * k : p.far) + p.margin;
    let show = (!near || d >= near) && d < far, slack = Math.min(near ? Math.abs(d - near) : Infinity, Math.abs(d - far));
    if (p.fill) {
      if (show) p.fill();
      else if (near && d >= near - LEAD && d < far || d < far + LEAD && (!near || d >= near)) { if (spare) { spare--; p.fill(); } else slack = 0; }
      else slack = Math.min(near ? Math.abs(d - near + LEAD) : Infinity, Math.abs(d - far - LEAD));
    }
    if (show && p.gone < Infinity) {
      const off = Math.hypot(Math.max(p.x0 - x, x - p.x1, 0), Math.max(p.z0 - z, z - p.z1, 0)) - p.gone * k - 0.5;       // half a metre to spare, for a shadow follows you in steps
      show = off < 0; slack = Math.min(slack, Math.abs(off));
    }
    if (show && p.thin) {
      slack = Math.min(slack, thinOut(p, thin[p.thin], Math.hypot(Math.max(p.x0 - x, x - p.x1, 0), Math.max(p.z0 - z, z - p.z1, 0))));
      show = p.mesh.count > 0;
    }
    p.due = travelled + slack - 0.001;
    if (show === p.shown) continue;
    p.shown = show;
    if (show) scene.add(p.mesh); else scene.remove(p.mesh);
    if (p.casts) if (show) { casting.add(p); p.at = -1; } else casting.delete(p);
  }
  facing.setFromMatrixColumn(camera.matrixWorld, 2);
  if (again || !(stood.distanceTo(camera.position) < STEP) || facing.angleTo(faced) > TURN || camera.aspect !== aspect) { round++; aspect = camera.aspect; stood.copy(camera.position); faced.copy(facing); }
  for (const p of casting) {
    if (!p.crowd) p.mesh.castShadow = shadowShows(p.mesh.boundingSphere);
    else if (p.at !== round) { p.at = round; arrange(p); }
  }
}
