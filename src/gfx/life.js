// Small things that move: leaves coming down in the forest, midges dancing over the marsh pools,
// butterflies in the meadows, a bird of prey circling overhead and now and then a passing flock;
// water that answers your feet, with drops thrown up and rings spreading; and motes in the light
// that falls through the crowns.
// Looks only: nothing here makes a sound or touches the game. The midges move in their shader; the
// rest is moved by script, a few dozen instances in all.

import * as THREE from 'three';
import { mulberry32 } from '../config.js';
import { EXT, groundAt, vegClass, marshAt, trailEdge, streamDist, inBlock, eachTreeNear, pools, poolAt, streams } from '../world.js';
import { S, player, keys, forward } from '../state.js';
import { surfaceAt } from '../body.js';
import { scene, renderer, clock, SUN_DIR, cloudUniforms } from './stage.js';
import { dress, gustAt, WIND, canopyMap } from './shading.js';
import { quality, follow } from './quality.js';
import { speciesOf } from './plants.js';

const roll = mulberry32(0x6c1fe1ea), between = (a, b) => a + (b - a) * roll();      // never the world's rng: that would change the course
const near = { x: 0, z: 0 };                     // where you are
let now = 0;                                     // seconds, on the same clock as the wind

// Shapes lie flat, point along -z like a runner at yaw 0, and are made of triangles listed as x, y, z.
const shape = points => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(points.flatMap(() => [0, 1, 0]), 3));
  return g;
};
const fan = (points, size = 1) => points.slice(2).flatMap((p, i) => [points[0], p, points[i + 1]].map(([x, z]) => [x * size, 0, z * size]));
const copies = (geometry, material, n) => {
  const mesh = new THREE.InstancedMesh(geometry, material, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;                    // they follow you about, so there is no fixed sphere round them
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
};
const tint = new THREE.Color(), body = new THREE.Object3D(), wing = new THREE.Matrix4(), whole = new THREE.Matrix4();
const nowhere = new THREE.Matrix4().makeScale(0, 0, 0);
const thin = dress(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { canopy: 'full' });       // leaves and butterflies: dark under trees

// ── leaves ── let go by the broadleaves around you, more of them while a gust shakes the tree.
const LEAVES = 24, BROADLEAF = new Set(['beech', 'oak', 'birch', 'willow']);
const leafMesh = copies(shape(fan([[0, -0.075], [0.047, 0], [0, 0.075], [-0.047, 0]])), thin, LEAVES);
const leaves = Array.from({ length: LEAVES }, (_, n) => {
  leafMesh.setColorAt(n, tint.set([0xe6bd45, 0xd19c3c, 0xb4c052, 0xd67d35][n % 4]));
  return { alive: false };
});
leafMesh.receiveShadow = true;
function letGo(leaf) {
  const a = roll() * 6.283, d = between(2.5, 20), x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d;
  let tree = null;
  eachTreeNear(x, z, t => { if (!tree && BROADLEAF.has(speciesOf({ x: t.x, z: t.z, cls: 1, sat: 0.5, hue: 0.5 }))) tree = t; });
  if (!tree || roll() > 0.2 + 0.8 * gustAt(tree.x, tree.z, now)) return;
  const b = roll() * 6.283, out = between(0.8, 2.6);
  Object.assign(leaf, {
    alive: true, x: tree.x + Math.cos(b) * out, z: tree.z + Math.sin(b) * out, y: groundAt(tree.x, tree.z) + between(5, 12),
    age: 0, fall: between(1, 1.5), beat: between(2.2, 3.8), side: roll() * 6.283, spin: between(1.2, 4) * (roll() < 0.5 ? -1 : 1),
  });
}
let due = 0;
function moveLeaves(dt) {
  for (due += dt * 10; due >= 1; due--) { const free = leaves.find(l => !l.alive); if (free) letGo(free); }
  leaves.forEach((l, n) => {
    if (l.alive) {
      l.age += dt;
      const blow = 0.3 + 2.4 * gustAt(l.x, l.z, now), rock = Math.sin(l.age * l.beat), swing = rock * 0.9;
      l.x += (WIND.x * blow + Math.cos(l.side) * swing) * dt;
      l.z += (WIND.z * blow + Math.sin(l.side) * swing) * dt;
      l.y -= l.fall * (0.75 + 0.5 * (1 - rock * rock)) * dt;       // it hangs at the end of each swing and drops through the middle
      if (l.y < groundAt(l.x, l.z) + 0.03 || Math.hypot(l.x - near.x, l.z - near.z) > 40) l.alive = false;
    }
    if (!l.alive) { leafMesh.setMatrixAt(n, nowhere); return; }
    body.position.set(l.x, l.y, l.z); body.rotation.set(l.age * l.spin, l.side + l.age * 0.8, Math.sin(l.age * l.beat) * 0.9); body.scale.setScalar(1);
    body.updateMatrix(); leafMesh.setMatrixAt(n, body.matrix);
  });
  leafMesh.count = leaves.some(l => l.alive) ? LEAVES : 0;
  leafMesh.instanceMatrix.needsUpdate = true;
}

// ── butterflies ── they keep to open, dry ground and wander from one spot to the next.
const FLIES = 7;
const flyMesh = copies(shape(fan([[0, 0], [0.1, -0.5], [0.8, -0.85], [1, -0.6], [0.72, -0.02], [0.78, 0.4], [0.45, 0.72], [0.08, 0.45]], 0.042)), thin, FLIES * 2);
flyMesh.receiveShadow = true;
const flies = Array.from({ length: FLIES }, (_, n) => {
  tint.set([0xf8f6ea, 0xf2e688, 0xf8f6ea, 0xe07a26, 0xf8f6ea, 0xf2e688, 0xe07a26][n]);
  flyMesh.setColorAt(n * 2, tint); flyMesh.setColorAt(n * 2 + 1, tint);
  return { alive: false, wait: 0 };
});
const meadow = (x, z) => vegClass(x, z) === 0 && !marshAt(x, z) && trailEdge(x, z) > 0.5 && streamDist(x, z) > 1.5 && !inBlock(x, z, 0.5);
// Somewhere in the meadow between `from` and `to` metres from you, or null.
function openSpot(from, to) {
  for (let i = 0; i < 6; i++) {
    const a = roll() * 6.283, d = between(from, to), x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d;
    if (meadow(x, z)) return { x, z };
  }
  return null;
}
function moveFlies(dt) {
  flies.forEach((f, n) => {
    if (f.alive && Math.hypot(f.x - near.x, f.z - near.z) > 32) f.alive = false;
    if (!f.alive && (f.wait -= dt) <= 0) {
      const spot = openSpot(8, 28);
      f.wait = 1;
      if (spot) Object.assign(f, spot, { alive: true, age: 0, h: between(0.4, 1.3), turn: 0, yaw: roll() * 6.283, beat: roll() * 6.283, tempo: between(8, 11) });
    }
    if (!f.alive) { flyMesh.setMatrixAt(n * 2, nowhere); flyMesh.setMatrixAt(n * 2 + 1, nowhere); return; }
    f.age += dt;
    if ((f.turn -= dt) <= 0) { f.goal = openSpot(2, 24) ?? { x: f.x, z: f.z }; f.high = between(0.4, 1.3); f.turn = between(2, 5); }
    const want = Math.atan2(f.x - f.goal.x, f.z - f.goal.z) + Math.sin(f.age * 3.1 + n) * 0.9;            // never in a straight line
    f.yaw += Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)) * Math.min(1, dt * 3);
    const pace = 1.3 + 0.5 * Math.sin(f.age * 1.7 + n), x = f.x - Math.sin(f.yaw) * pace * dt, z = f.z - Math.cos(f.yaw) * pace * dt;
    if (meadow(x, z)) { f.x = x; f.z = z; } else { f.yaw += 2.4 * dt * 3; f.turn = Math.min(f.turn, 0.3); }      // the edge of the meadow: turn round
    f.h += (f.high - f.h) * Math.min(1, dt * 0.8);
    f.beat += f.tempo * 6.283 * dt;
    body.position.set(f.x, groundAt(f.x, f.z) + f.h + Math.sin(f.age * 5.3 + n) * 0.07, f.z);
    body.rotation.set(0.25, f.yaw, 0, 'YXZ'); body.scale.setScalar(Math.min(1, f.age)); body.updateMatrix();
    const up = 0.55 + 0.8 * Math.sin(f.beat);
    flyMesh.setMatrixAt(n * 2, whole.multiplyMatrices(body.matrix, wing.makeRotationZ(up)));
    flyMesh.setMatrixAt(n * 2 + 1, whole.multiplyMatrices(body.matrix, wing.makeRotationZ(Math.PI - up)));
  });
  flyMesh.count = flies.some(f => f.alive) ? FLIES * 2 : 0;
  flyMesh.instanceMatrix.needsUpdate = true;
}

// ── birds ── half a bird, drawn twice: a broad wing, half the body and tail seen from below, and
// the body from the side so that it does not vanish when seen edge-on. One metre of wing.
const FLOCK = 8;
const birdMesh = copies(shape([
  ...fan([[0, -0.12], [0.06, -0.16], [0.42, -0.24], [0.8, -0.14], [1, 0.06], [0.84, 0.1], [0.45, 0.13], [0.06, 0.12], [0, 0.12]]),
  ...fan([[0, -0.36], [0.05, -0.3], [0.07, -0.1], [0.05, 0.2], [0.13, 0.5], [0, 0.52]]),
  ...[[0, -0.36], [0.05, -0.24], [0.06, 0], [0.015, 0.3], [-0.015, 0.3], [-0.07, 0], [-0.05, -0.24]].slice(2).flatMap((p, i, rest) => [[0, -0.36], p, i ? rest[i - 1] : [0.05, -0.24]].map(([y, z]) => [0, y, z])),
]), new THREE.MeshBasicMaterial({ color: 0x1f1a16, side: THREE.DoubleSide }), 2 + FLOCK * 2);
const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
function setBird(n, up) {                        // wings `up` radians above level; the pose is in `body`
  body.updateMatrix();
  wing.makeRotationZ(up);
  birdMesh.setMatrixAt(n, whole.multiplyMatrices(body.matrix, wing));
  birdMesh.setMatrixAt(n + 1, whole.multiplyMatrices(body.matrix, wing.premultiply(mirror)));
}

// The bird of prey (an eagle, 2.2 m across, or it would be a mere dot up there) circles round a point
// that itself drifts round you.
const hawk = { bearing: 2.4, x: null, z: 0, y: 0, turn: 0, age: 0 }, CIRCLE = 22, GLIDE = 9;
function moveHawk(dt) {
  hawk.age += dt; hawk.bearing += dt * 0.008; hawk.turn += dt * GLIDE / CIRCLE;
  const x = near.x + Math.cos(hawk.bearing) * 84, z = near.z + Math.sin(hawk.bearing) * 84, off = Math.hypot(x - hawk.x, z - hawk.z);
  const high = () => groundAt(hawk.x, hawk.z) + 59 + 4 * Math.sin(hawk.age * 0.06);
  if (hawk.x === null || off > 150) { hawk.x = x; hawk.z = z; hawk.y = high(); }                            // you have been put somewhere else
  else { const k = Math.min(1, dt * 0.25); hawk.x += (x - hawk.x) * k; hawk.z += (z - hawk.z) * k; hawk.y += (high() - hawk.y) * Math.min(1, dt * 0.3); }
  body.position.set(hawk.x + Math.cos(hawk.turn) * CIRCLE, hawk.y, hawk.z + Math.sin(hawk.turn) * CIRCLE);
  body.rotation.set(0, Math.PI - hawk.turn, -0.32, 'YXZ'); body.scale.setScalar(1.1);
  const beating = Math.max(0, Math.sin(hawk.age * 0.55) - 0.8) * 5;                                           // two slow beats every ten seconds or so
  setBird(0, 0.16 + 0.4 * beating * Math.sin(hawk.age * 9));
}

// Now and then a small flock crosses, and is gone.
const flock = { size: 0, wait: between(8, 20), birds: Array.from({ length: FLOCK }, () => ({})) }, CROSSING = 12, PACE = 11;
function moveFlock(dt) {
  if (!flock.size) {
    if ((flock.wait -= dt) > 0) return;
    const a = roll() * 6.283, dx = Math.cos(a), dz = Math.sin(a), aside = between(20, 60) * (roll() < 0.5 ? -1 : 1), back = PACE * CROSSING / 2;
    Object.assign(flock, { size: 5 + Math.floor(roll() * 4), age: 0, dx, dz, x: near.x - dz * aside - dx * back, z: near.z + dx * aside - dz * back, high: between(15, 25) });
    flock.y = groundAt(flock.x, flock.z) + flock.high;
    flock.birds.forEach(b => Object.assign(b, { along: between(-4, 4), across: between(-3.5, 3.5), up: between(-1.2, 1.2), beat: roll() * 6.283, tempo: between(6.5, 8.5) }));
  }
  flock.age += dt;
  if (flock.age > CROSSING) { flock.size = 0; flock.wait = between(25, 50) - CROSSING; return; }
  flock.x += flock.dx * PACE * dt; flock.z += flock.dz * PACE * dt;
  flock.y += (groundAt(flock.x, flock.z) + flock.high - flock.y) * Math.min(1, dt * 0.7);
  for (let n = 0; n < flock.size; n++) {
    const b = flock.birds[n], bound = Math.sin(flock.age * 4.5 + b.beat), along = b.along + Math.sin(flock.age * 0.9 + b.beat) * 0.8, across = b.across + Math.sin(flock.age * 0.7 + b.beat * 2) * 0.8;
    body.position.set(flock.x + flock.dx * along - flock.dz * across, flock.y + b.up + bound * 0.25, flock.z + flock.dz * along + flock.dx * across);
    body.rotation.set(0, Math.atan2(-flock.dx, -flock.dz), 0, 'YXZ');
    body.scale.setScalar(0.18 * Math.min(1, flock.age, CROSSING - flock.age));
    setBird(2 + n * 2, bound > -0.6 ? 0.1 + 0.85 * Math.sin(flock.age * b.tempo * 6.283 + b.beat) : -0.9);      // a burst of beats, then a moment with the wings shut
  }
}

// ── midges ── a swarm over every marsh pool. Their colour is between the bright sky and the dark
// ground, so they show against both; towards the sun they light up.
const swarmOver = new Map();                     // pool → the spot its swarm dances over
const SWARM = 60, seen = { value: 1 }, buffer = new THREE.Vector2();
const midges = pools.length && new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uClock: clock, uHeight: seen, uSun: { value: SUN_DIR } },
  vertexShader: /* glsl */`
    uniform float uClock, uHeight;
    uniform vec3 uSun;
    attribute vec4 own;
    varying float vSun, vShow;
    void main() {
      // the swarm sways as one; in it each midge loops about a spot of its own and jerks up and down
      float t = uClock * (0.8 + 0.4 * own.w) + own.w * 90.0, s = uClock * 0.4 + position.x;
      vec3 at = position + vec3(sin(s), 0.25 * sin(s * 1.7), cos(s * 0.8)) * 0.35;
      at += (own.xyz * 0.55 + 0.45 * vec3(sin(t * 2.3 + own.y * 9.0), sin(t * 3.7 + own.x * 9.0), cos(t * 1.9 + own.z * 9.0))) * vec3(0.95, 0.55, 0.95);
      vec4 view = viewMatrix * vec4(at, 1.0);
      gl_Position = projectionMatrix * view;
      vec3 ray = at - cameraPosition;
      float far = length(ray), real = 0.022 * projectionMatrix[1][1] * 0.5 * uHeight / max(far, 0.3);          // its size in pixels
      gl_PointSize = clamp(real, 2.0, 9.0);
      vShow = min(1.0, real / 2.0 + 0.2) * (1.0 - smoothstep(20.0, 35.0, far));                               // smaller than a pixel or so: fainter instead
      vSun = pow(max(dot(ray / far, uSun), 0.0), 3.0);
      if (far > 35.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    }`,
  fragmentShader: /* glsl */`
    varying float vSun, vShow;
    void main() {
      float edge = 1.0 - smoothstep(0.25, 0.5, length(gl_PointCoord - 0.5));
      gl_FragColor = vec4(mix(vec3(0.3, 0.27, 0.21), vec3(3.0, 2.2, 1.2), vSun), edge * vShow * 0.85);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
if (midges) {
  const at = [], own = [];
  for (const p of pools) {
    const a = roll() * 6.283, x = p.x + Math.cos(a) * p.rz * 0.3, z = p.z + Math.sin(a) * p.rz * 0.3;
    swarmOver.set(p, { x, z });
    for (let n = 0; n < SWARM; n++) { at.push(x, p.level + 1.6, z); own.push(between(-1, 1), between(-1, 1), between(-1, 1), roll()); }
  }
  midges.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  midges.geometry.setAttribute('own', new THREE.Float32BufferAttribute(own, 4));
  midges.frustumCulled = false;
  midges.renderOrder = 5;                        // after the water they dance over
  scene.add(midges);
}

// ── water underfoot ── Each step in a stream, a ford or a pool throws a few drops forward and up,
// and leaves a ring spreading behind you; marsh ground gives a little mud. An insect touches a pool
// now and then. The steps are the ones body.js counts (`S.stepDist` starts over at each).
const treesOver = (x, z) => {                    // how much of the sky the trees close off here, 0 to 1
  const { data, width } = canopyMap.image, i = Math.floor((x / EXT + 1) / 2 * width), j = Math.floor((z / EXT + 1) / 2 * width);
  return i >= 0 && j >= 0 && i < width && j < width ? data[j * width + i] / 255 : 0;
};
const lightAt = (x, z) => 1 - 0.6 * treesOver(x, z);
// The open water at (x, z): its level and which way it runs, or null.
function waterHere(x, z) {
  let best = 1.3 * 1.3, here = null;
  for (const pts of streams) for (let i = 0; i < pts.length; i++) {
    const p = pts[i], d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (d < best && !p.under) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      best = d; here = { y: p.y, fx: (b.x - a.x) / l * 0.5, fz: (b.z - a.z) / l * 0.5 };
    }
  }
  if (here || !poolAt(x, z)) return here;
  let pool = null, least = Infinity;
  for (const p of pools) { const d = Math.hypot(p.x - x, p.z - z); if (d < least) { least = d; pool = p; } }
  return { y: pool.level, fx: 0, fz: 0 };
}
// Quads placed by two attributes of four numbers each instead of a matrix; what they mean is up to the shader.
function quads(n, vertexShader, fragmentShader) {
  const g = new THREE.InstancedBufferGeometry(), at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), own = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('at', at.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('own', own.setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader, fragmentShader }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;                          // after the water, before the midges
  scene.add(mesh);
  // draw the ones that are alive: `put(thing, at, own, offset)` writes one
  return { mesh, show(things, put) {
    let n = 0;
    for (const it of things) if (it.alive) put(it, at.array, own.array, 4 * n++);
    g.instanceCount = n; mesh.visible = n > 0;
    if (n) at.needsUpdate = own.needsUpdate = true;
  } };
}
// A drop is drawn as a streak along the way it goes. own: its velocity, and how light it is (below 0: mud).
const dropQuads = quads(72, /* glsl */`
  attribute vec4 at, own;
  varying vec2 vAt; varying float vLight;
  void main() {
    vAt = position.xy; vLight = own.w;
    vec4 view = viewMatrix * vec4(at.xyz, 1.0);
    vec2 go = (viewMatrix * vec4(own.xyz, 0.0)).xy;
    float speed = length(go);
    vec2 along = speed > 0.01 ? go / speed : vec2(0.0, 1.0);
    view.xy += along * position.y * (at.w + speed * 0.007) + vec2(-along.y, along.x) * position.x * at.w;
    gl_Position = projectionMatrix * view;
  }`, /* glsl */`
  varying vec2 vAt; varying float vLight;
  void main() {
    float r = dot(vAt, vAt);
    if (r > 1.0) discard;
    // a drop of water shows the sky in its upper half and the dark bank in its lower; mud is only dark
    vec3 water = mix(vec3(0.16, 0.2, 0.2), vec3(0.72, 0.82, 0.92), smoothstep(-0.5, 0.5, vAt.y)) * vLight;
    gl_FragColor = vec4(vLight < 0.0 ? vec3(0.05, 0.04, 0.027) : water, (1.0 - r * r) * (vLight < 0.0 ? 0.95 : 0.65));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`);
// A ring lies on the water. at: its middle and how wide it has got; own: its strength, the light on it, the width of its waves.
const ringQuads = quads(28, /* glsl */`
  attribute vec4 at, own;
  varying vec2 vAt, vEye; varying vec4 vOwn;
  void main() {
    float reach = at.w + own.z * 1.5;
    vAt = position.xy * reach / own.z; vOwn = vec4(own.xyz, at.w / own.z);        // in widths of a wave
    vec3 p = at.xyz + vec3(position.x, 0.0, position.y) * reach;
    vEye = cameraPosition.xz - p.xz;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`, /* glsl */`
  varying vec2 vAt, vEye; varying vec4 vOwn;
  void main() {
    // two or three small waves; the sides that lean to you show the dark water, the others the sky
    float r = length(vAt), off = r - vOwn.w, slope = cos(off * 5.0) * exp(-off * off * 1.8);
    float to = dot(vAt / max(r, 0.001), normalize(vEye)), lean = slope * (abs(to) * 0.75 + 0.25) * (to < 0.0 ? -1.0 : 1.0);
    vec3 c = lean > 0.0 ? vec3(0.62, 0.73, 0.82) * vOwn.y : vec3(0.012, 0.018, 0.016);
    gl_FragColor = vec4(c, min(1.0, abs(lean)) * vOwn.x * (0.75 + 0.25 * sin(atan(vAt.y, vAt.x) * 3.0 + vOwn.w)));      // no ring on running water is even all the way round
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`);
const drops = Array.from({ length: 72 }, () => ({ alive: false })), rings = Array.from({ length: 28 }, () => ({ alive: false }));
// `wide`: how far it gets, in metres. `strong`: how plain it is, 0 to 1.
function ring(x, z, water, wide, strong, life) {
  const it = rings.find(q => !q.alive);
  if (it) Object.assign(it, water, { alive: true, x, z, y: water.y + 0.012, wide, strong, life, age: 0, light: lightAt(x, z) });
}
function splash(x, z, dx, dz, hard, water) {     // `water` null: mud
  const y = water ? water.y : groundAt(x, z), n = Math.round((water ? 13 + 12 * hard : 6) * quality.settings.splash), light = water ? 0.8 * lightAt(x, z) : -1;
  for (let i = 0; i < n; i++) {
    const it = drops.find(q => !q.alive);
    if (!it) return;
    const go = water ? between(1.2, 5 + 1.8 * hard) : between(0.8, 3), aside = between(-1.3, 1.3);
    Object.assign(it, { alive: true, age: 0, water, light: light * between(0.8, 1.15), size: water ? 0.0035 + 0.0085 * roll() ** 2 : between(0.007, 0.018),
      x: x + between(-0.12, 0.12), z: z + between(-0.12, 0.12), y: y + 0.03,
      vx: dx * go - dz * aside, vz: dz * go + dx * aside, vy: water ? 1.3 + (2.2 + 1.2 * hard) * roll() ** 1.4 : between(1.3, 2.7) });
  }
}
const step = { dist: 0, x: player.x, z: player.z, side: 1, still: 0 };
function moveWater(dt) {
  const moved = Math.hypot(player.x - step.x, player.z - step.z);
  if (S.stepDist < step.dist && moved > 0.05) {  // a foot came down
    const [fx, fz] = forward(), dx = moved < 5 ? (player.x - step.x) / moved : fx, dz = moved < 5 ? (player.z - step.z) / moved : fz;
    step.side = -step.side;
    const x = player.x + dx * 0.4 - dz * 0.14 * step.side, z = player.z + dz * 0.4 + dx * 0.14 * step.side;
    const under = surfaceAt(x, z).name, hard = S.exhausted ? 0 : keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 0.5;
    const water = under === 'water' ? waterHere(x, z) : null;
    if (water) { splash(x, z, dx, dz, hard, water); ring(x, z, water, 0.8 + 0.5 * hard, 0.5 + 0.25 * hard, 1.7); }
    else if (under === 'marsh') splash(x, z, dx, dz, hard, null);
    step.still = 1.5;
  }
  if (S.stepDist < step.dist || moved > 5) { step.x = player.x; step.z = player.z; }
  step.dist = S.stepDist;
  // standing in it: a slow ring now and then
  if ((step.still -= dt) <= 0) {
    step.still = between(3, 5.5);
    const water = surfaceAt(player.x, player.z).name === 'water' ? waterHere(player.x, player.z) : null;
    if (water) ring(player.x, player.z, water, 1.5, 0.35, 3.2);
  }
  // on the pools, under the midges: two or three a minute each
  for (const [p, spot] of swarmOver) if (Math.hypot(p.x - near.x, p.z - near.z) < 32 && roll() < dt * 2.5 / 60) {
    const x = spot.x + between(-0.8, 0.8), z = spot.z + between(-0.8, 0.8);
    if (poolAt(x, z)) ring(x, z, { y: p.level, fx: 0, fz: 0 }, between(0.35, 0.6), 0.45, 1.9);
  }
  for (const d of drops) if (d.alive) {
    d.age += dt; d.vy -= 9.8 * dt;
    d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
    if (d.y < (d.water ? d.water.y : groundAt(d.x, d.z)) || d.age > 0.8) {
      d.alive = false;
      if (d.water && roll() < 0.22 && surfaceAt(d.x, d.z).name === 'water') ring(d.x, d.z, d.water, 0.22, 0.4, 0.7);       // where it falls back in
    }
  }
  for (const q of rings) if (q.alive) { q.age += dt; q.x += q.fx * dt; q.z += q.fz * dt; if (q.age > q.life) q.alive = false; }
  dropQuads.show(drops, (d, at, own, o) => { at[o] = d.x; at[o + 1] = d.y; at[o + 2] = d.z; at[o + 3] = d.size; own[o] = d.vx; own[o + 1] = d.vy; own[o + 2] = d.vz; own[o + 3] = d.light; });
  ringQuads.show(rings, (q, at, own, o) => {
    const t = q.age / q.life, out = 1 - (1 - t) * (1 - t);                                  // fast at first, then slower
    at[o] = q.x; at[o + 1] = q.y; at[o + 2] = q.z; at[o + 3] = 0.05 + q.wide * out;
    own[o] = q.strong * Math.min(1, q.age * 12) * (1 - t) ** 1.3; own[o + 1] = q.light; own[o + 2] = 0.05 + 0.1 * q.wide * (0.4 + 0.6 * out);
  });
}

// ── motes ── Pollen, dust and tiny insects in the air of a wood. You see one only while the sun is
// on it, and mostly when you look towards the sun. They fill a box that goes with you, but each stays
// where it is in the world (one that leaves the box on one side comes in on the other, where none
// shows). The shadow map says which are in a sunbeam, the canopy map which are in a wood at all.
const MOTES = 1800, BOX = [15, 5.5, 15], drift = { value: new THREE.Vector3() };
const motes = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, lights: true,                 // `lights`: for the shadow map
  uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.lights]), ...cloudUniforms, uClock: clock, uHeight: seen, uDrift: drift, uSun: { value: SUN_DIR }, uCanopy: { value: canopyMap } },
  vertexShader: /* glsl */`
    #include <common>
    #include <shadowmap_pars_vertex>
    uniform float uClock, uHeight;
    uniform vec3 uDrift, uSun;
    uniform sampler2D uCanopy;
    attribute vec4 own;
    varying float vShow;
    void main() {
      const vec3 BOX = vec3(${BOX.map(v => v.toFixed(1)).join(', ')});
      vec3 at = position * BOX + uDrift * (0.7 + 0.6 * own.x) + 0.22 * vec3(sin(uClock * (0.3 + 0.4 * own.y) + own.z * 40.0), 0.6 * sin(uClock * (0.4 + 0.3 * own.z) + own.y * 40.0), cos(uClock * (0.35 + 0.3 * own.w) + own.x * 40.0));
      vec3 middle = cameraPosition + vec3(0.0, 0.7, 0.0);
      vec3 off = mod(at - middle + BOX * 0.5, BOX) - BOX * 0.5;
      at = middle + off;
      vec3 ray = at - cameraPosition;
      float far = length(ray), real = (0.005 + 0.009 * own.w * own.w) * projectionMatrix[1][1] * 0.5 * uHeight / max(far, 0.3);          // its size in pixels
      gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      gl_PointSize = clamp(real, 1.8, 5.0) + 1.0;
      vec2 edge = 1.0 - smoothstep(0.32, 0.48, abs(off.xz) / BOX.xz);
      float cover = texture2D(uCanopy, at.xz * ${(1 / (2 * EXT)).toExponential(6)} + 0.5).r;
      float towards = max(dot(ray / far, uSun), 0.0);
      vShow = smoothstep(0.1, 0.4, cover) * edge.x * edge.y * (1.0 - smoothstep(0.36, 0.5, abs(off.y) / BOX.y))
        * smoothstep(0.9, 2.0, far) * min(1.0, real / 1.8 + 0.35)                      // never on your nose; smaller than a pixel or so: fainter instead
        * (0.08 + 1.3 * towards * towards * towards) * (0.75 + 0.35 * sin(uClock * (1.5 + 2.0 * own.x) + own.w * 50.0));      // it turns, and glints
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(at, 1.0);
      #endif
      if (vShow < 0.01) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    }`,
  fragmentShader: /* glsl */`
    #include <common>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>
    varying float vShow;
    void main() {
      float lit = 1.0;
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        DirectionalLightShadow s = directionalLightShadows[0];
        lit = getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[0]);
      #endif
      float a = (1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5))) * vShow * lit;
      if (a < 0.01) discard;
      gl_FragColor = vec4(vec3(2.2, 1.75, 1.05), min(a, 0.9));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
{
  const at = [], own = [];
  for (let n = 0; n < MOTES; n++) { at.push(roll(), roll(), roll()); own.push(roll(), roll(), roll(), roll()); }
  motes.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  motes.geometry.setAttribute('own', new THREE.Float32BufferAttribute(own, 4));
  motes.frustumCulled = false;
  motes.renderOrder = 6;
  scene.add(motes);
}
follow(({ motes: share }) => { motes.geometry.setDrawRange(0, Math.round(MOTES * share)); });
function moveMotes(dt) {
  const blow = 0.1 + 0.5 * gustAt(near.x, near.z, now);        // the wood takes most of the wind
  drift.value.x += WIND.x * blow * dt; drift.value.z += WIND.z * blow * dt; drift.value.y -= 0.02 * dt;
  motes.visible = quality.settings.motes > 0 && treesNear();
}
// Whether there are trees enough about for any mote to show.
function treesNear() {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (treesOver(near.x + dx * 6, near.z + dz * 6) > 0.1) return true;
  return false;
}

function tick(dt) {
  now += dt;
  moveLeaves(dt); moveFlies(dt); moveHawk(dt); moveFlock(dt); moveWater(dt); moveMotes(dt);
  birdMesh.count = 2 + flock.size * 2;
  birdMesh.instanceMatrix.needsUpdate = true;
}

// Called for every frame, with the wall clock and where you are.
let last = null;
export function updateLife(seconds, x, z) {
  const dt = last === null ? 0 : Math.max(0, Math.min(0.1, seconds - last));
  last = seconds; now = seconds - dt; near.x = x; near.z = z;
  seen.value = renderer.getDrawingBufferSize(buffer).y;
  tick(dt);
}

// For checks: step(dt) moves everything but the midges and the motes' own wandering (the shaders' clock) on by any
// number of seconds without waiting for them; the rest is what is alive and where.
export const life = {
  step(dt) { for (let left = dt; left > 1e-6; left -= 1 / 30) tick(Math.min(left, 1 / 30)); },
  get counts() { return { leaves: leaves.filter(l => l.alive).length, butterflies: flies.filter(f => f.alive).length, flock: flock.size, drops: drops.filter(d => d.alive).length, rings: rings.filter(q => q.alive).length, swarms: pools.length, midges: pools.length * SWARM }; },
  leaves, butterflies: flies, hawk, flock, drops, rings,
  meshes: { leaves: leafMesh, butterflies: flyMesh, birds: birdMesh, midges, drops: dropQuads.mesh, rings: ringQuads.mesh, motes },
};
