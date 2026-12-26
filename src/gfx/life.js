// Small things that move: leaves coming down in the forest, midges dancing over the marsh pools,
// butterflies in the meadows, a bird of prey circling overhead and now and then a passing flock.
// Looks only: nothing here makes a sound or touches the game. The midges move in their shader; the
// rest is moved by script, a few dozen instances in all.

import * as THREE from 'three';
import { mulberry32 } from '../config.js';
import { groundAt, vegClass, marshAt, trailEdge, streamDist, inBlock, eachTreeNear, pools } from '../world.js';
import { scene, renderer, clock, SUN_DIR } from './stage.js';
import { dress, gustAt, WIND } from './shading.js';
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
    for (let n = 0; n < SWARM; n++) { at.push(x, p.level + 1.6, z); own.push(between(-1, 1), between(-1, 1), between(-1, 1), roll()); }
  }
  midges.geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  midges.geometry.setAttribute('own', new THREE.Float32BufferAttribute(own, 4));
  midges.frustumCulled = false;
  midges.renderOrder = 5;                        // after the water they dance over
  scene.add(midges);
}

function tick(dt) {
  now += dt;
  moveLeaves(dt); moveFlies(dt); moveHawk(dt); moveFlock(dt);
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

// For checks: step(dt) moves everything but the midges (they run on the shaders' clock) on by any
// number of seconds without waiting for them; the rest is what is alive and where.
export const life = {
  step(dt) { for (let left = dt; left > 1e-6; left -= 1 / 30) tick(Math.min(left, 1 / 30)); },
  get counts() { return { leaves: leaves.filter(l => l.alive).length, butterflies: flies.filter(f => f.alive).length, flock: flock.size, swarms: pools.length, midges: pools.length * SWARM }; },
  leaves, butterflies: flies, hawk, flock,
  meshes: { leaves: leafMesh, butterflies: flyMesh, birds: birdMesh, midges },
};
