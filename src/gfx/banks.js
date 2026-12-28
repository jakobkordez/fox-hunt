// What grows at the water's edge and nowhere else: rushes and drooping sedge, marsh marigolds, and
// butterbur where trees shade the water. Looks only: you run through it, and it is not on the map.
//
// All four are one shape and one material: three cards that lean out from the middle, some kinds
// nearly upright and some nearly flat. A copy carries which picture it shows and how far it leans.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF, seed, mulberry32, noise, lap } from '../config.js';
import { groundAt, vegClass, marshAt, trailEdge, inBlock, corridorDist, foxes, streams, midstream, pools, POOL } from '../world.js';
import { warmUp } from './stage.js';
import { bankPlants } from './textures.js';
import { dress } from './shading.js';
import { instances, drop } from './instancing.js';

const RUSH = 0, SEDGE = 1, MARIGOLD = 2, BUTTERBUR = 3;
//             width, height, how far the cards lean out (radians), how much it gives in the wind
const KINDS = [[0.62, 0.85, 0.16, 0.16], [0.95, 0.72, 0.42, 0.2], [0.42, 0.36, 0.95, 0.04], [0.62, 0.62, 0.85, 0.07]];

// ── where ──
// Like the forest floor, a square of it is laid the first time you come near: asking what lies at
// every step along every bank of a big map would hold up the start. What grows in a square depends
// only on the square.
const SIZE = 60, FADE = [58, 14], REACH = FADE[0] + FADE[1] / 2;
const beside = new Map();                          // for each square, the stream points and the pools in it
const square = p => { const key = Math.floor(p.x / SIZE) + 1000 * Math.floor(p.z / SIZE); if (!beside.has(key)) beside.set(key, { x: (Math.floor(p.x / SIZE) + 0.5) * SIZE, z: (Math.floor(p.z / SIZE) + 0.5) * SIZE, key, runs: [], pools: [], sowed: [] }); return beside.get(key); };
for (const pts of streams) for (let i = 2; i < Math.min(pts.length - 1, pts.joint ?? Infinity); i++) if (!pts[i].under && !pts[i].ford) square(pts[i]).runs.push([pts[i - 1], pts[i], pts[i + 1]]);      // the end that two streams have in common is planted once
for (const p of pools) square(p).pools.push(p);
// On the earth over a drain, which groundAt() does not know: the places are worked out from the ground as drawn (crossings.js), so scene.js hands them in later.
export function sow(places) { for (const p of places) square(p).sowed.push(p); }

const free = (x, z) => Math.abs(x) < HALF + 60 && Math.abs(z) < HALF + 60 && trailEdge(x, z) > 0.8 && corridorDist(x, z) > 4 && !inBlock(x, z, 0.7) && !foxes.some(f => Math.hypot(f.x - x, f.z - z) < 2.5);
const kindAt = (x, z, roll) => {
  const what = noise(x / 11 + 23, z / 11 + 400);
  return vegClass(x, z) !== 0 ? (what > 0.52 ? BUTTERBUR : roll < 0.07 ? MARIGOLD : SEDGE) : what > 0.6 ? SEDGE : what > 0.4 || marshAt(x, z) ? RUSH : MARIGOLD;
};
function growing({ key, runs, pools, sowed }) {
  const r = mulberry32((seed ^ 0x3b9d1f27 ^ Math.imul(key + 4096, 73856093)) >>> 0), plants = [];
  // `y` is the level of the water there. Rushes and sedge may stand in its edge, the others only beside it.
  const plant = (kind, x, z, y, size = r()) => {
    const turn = r() * 6.283, hue = r();
    if (!free(x, z) || midstream(x, z)) return;
    const ground = groundAt(x, z);
    if (y - ground <= (kind < 2 ? 0.07 : -0.02)) plants.push({ kind, x, y: ground - 0.03, z, size, turn, hue });
  };
  for (const [a, p, b] of runs) {
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    const bend = ((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) / (l * l / 4);      // how sharply it turns here, more than 0 towards the side (nx, nz)
    for (const side of [-1, 1]) {
      const along = (r() - 0.5) * 1.5, off = side * (1.2 + r() * r() * 1.2), x = p.x + nx * off + nz * along, z = p.z + nz * off - nx * along, roll = r();
      // In drifts with bare bank between them: thick on the inside of a bend and where the bank is flat, none where it is cut steep.
      const slope = (groundAt(p.x + nx * side * 2.1, p.z + nz * side * 2.1) - groundAt(p.x + nx * side * 0.9, p.z + nz * side * 0.9)) / 1.2;
      const thick = Math.max(0.15, (noise(x / 6 + 310, z / 6 + side * 9 + 170) - 0.25) * 2.6 + Math.max(-0.3, Math.min(0.4, bend * side * 1.6))) * Math.max(0, Math.min(1, 1.6 - slope * 1.4));
      if (roll > thick) continue;
      // One kind for some metres at a time, in a clump: large in its middle, small and scattered at its rim, longer along the water than across.
      const kind = kindAt(x, z, roll);
      for (let n = 0, many = 4 + Math.floor(r() * 4 + Math.min(1, thick) * 5); n < many; n++) {
        const t = r() * 6.283, d = n ? 0.25 + r() * 0.75 : 0, u = Math.cos(t) * d * 0.95, v = Math.sin(t) * d * 0.55;
        plant(kind, x + nz * u + nx * v, z - nx * u + nz * v, p.y, Math.max(0, 1 - d * 0.9 + (r() - 0.5) * 0.4) - 0.25);
      }
    }
  }
  // Round a pool, in the sedge that grows in all the marsh: a few marigolds and clumps of rush at its shore.
  for (const p of pools) for (let n = 0; n < 14; n++) {
    const t = r() * 6.283, k = 1.02 + r() * (POOL.shore - 0.98), ex = Math.cos(t) * p.rx * k, ez = Math.sin(t) * p.rz * k;
    plant(noise(p.x + ex * 0.3, p.z + ez * 0.3) > 0.5 ? MARIGOLD : RUSH, p.x + ex * p.cos - ez * p.sin, p.z + ex * p.sin + ez * p.cos, p.level);
  }
  for (const p of sowed) plants.push({ ...p, kind: kindAt(p.x, p.z, p.roll) });
  return plants;
}

// ── how ──
const shape = (() => {
  const g = mergeGeometries([0, 1, 2].map(i => {
    const a = i * 2.094, card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(a), out = new Float32Array(8);
    for (let k = 0; k < 4; k++) { out[k * 2] = Math.sin(a); out[k * 2 + 1] = Math.cos(a); }
    return card.setAttribute('lean', new THREE.BufferAttribute(out, 2));
  }));
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);      // lit like the ground under it
  return g;
})();
const material = dress(new THREE.MeshLambertMaterial({ map: bankPlants, alphaTest: 0.4, side: THREE.DoubleSide }), { canopy: 'full', small: true, smooth: true, fadeOut: FADE, reach: 'fern', through: 0.6, key: 'bank' });
const dressed = material.onBeforeCompile;
material.onBeforeCompile = (shader, renderer) => {
  dressed(shader, renderer);
  shader.vertexShader = 'attribute vec2 lean;\nattribute vec3 kind;                              // which picture, how far it leans, how much it gives in the wind\n' + shader.vertexShader
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = (vec2(mod(kind.x, 2.0), kind.x < 2.0 ? 1.0 : 0.0) + uv) * 0.5;')
    .replace('#include <project_vertex>', /* glsl */`
      if (transformed.y > 0.0) {                     // the top of a card: at 1, or lower while the plant shrinks away (see dress())
        float tall = transformed.y;
        transformed.xz += lean * sin(kind.y) * tall;
        transformed.y = cos(kind.y) * tall;
        transformed.xz += windIn(instanceMatrix) * tall * kind.z * (0.25 * sin(uWind * 1.7 + instanceMatrix[3].x + instanceMatrix[3].z) + 1.3 * gustAt(instanceMatrix[3].xz));
      }
      #include <project_vertex>`);
};
const withKinds = list => new THREE.BufferGeometry().copy(shape).setAttribute('kind', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap(p => [p.kind, KINDS[p.kind][2], KINDS[p.kind][3]])), 3));
const lay = bed => {
  const list = growing(bed);
  bed.laid = !list.length ? [] : instances(shape, material, list, (p, d, tint) => {
    const [w, h] = KINDS[p.kind], k = 0.7 + p.size * 0.6;
    d.position.set(p.x, p.y, p.z); d.rotation.y = p.turn; d.scale.set(w * k, h * k, w * k);
    tint.setHSL(0.16 + p.hue * 0.08, 0.16, (p.kind === BUTTERBUR ? 0.58 : 0.72) + p.hue * 0.22);
    return true;
  }, { far: REACH, size: SIZE, at: () => bed, each: mesh => { mesh.geometry = withKinds(list); } });        // one patch a square, also for what reaches over its edge
};
// Lay one of the squares that have come within reach, a little before anything in it shows, and drop those you have left far behind.
export function updateBanks(x, z) {
  for (const bed of beside.values()) {
    const far = Math.hypot(bed.x - x, bed.z - z) - REACH - SIZE * 0.75;
    if (!bed.laid && far < 4) { lay(bed); return; }
    if (bed.laid && far > 60) { drop(bed.laid, true); bed.laid = null; }
  }
}

// None of it is there until the game runs: ask for its shader now.
{
  const one = new THREE.InstancedMesh(withKinds([{ kind: 0 }]), material, 1);
  one.setColorAt(0, new THREE.Color());
  one.receiveShadow = true;
  warmUp([one]);
}

lap('plants of the banks');
