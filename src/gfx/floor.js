// What lies on the forest floor: dead branches, leaves and needles in drifts, moss, cones and
// mushrooms. Looks only: you run over all of it, it makes no sound and is not on the map.
//
// It is far too much to lay out for the whole map at load (looking at every few metres of a Classic
// map takes over a tenth of a second), and it is only seen from close by. So the ground is divided
// into squares, and a square is laid the first time you come near it, one a frame. What lies there
// depends only on the square, so it is the same whichever way you come. From then on instances()
// has it, until you have gone far away: then the square is dropped, and laid again if you come back.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF, seed, mulberry32, noise } from '../config.js';
import { groundAt, vegClass, marshAt, trailEdge, streamDist, poolAt, inBlock, trees, foxes } from '../world.js';
import { warmUp } from './stage.js';
import { treeAtlas, atlasTile, floorScatter } from './textures.js';
import { instances, drop } from './instancing.js';
import { dress } from './shading.js';
import { speciesOf, stem, paint } from './plants.js';

const rnd = mulberry32(0xf1002);                 // shapes only; never the world's rng: that would change the course
const plain = hex => { const k = new THREE.Color(hex); return out => out.copy(k); };

// Each layer: how big its squares are, and at which distance and across what band it dissolves.
const WOOD = { size: 70, fade: [42, 14] }, CARDS = { size: 28, fade: [16, 7] }, SMALL = { size: 24, fade: [12, 5] };
for (const layer of [WOOD, CARDS, SMALL]) layer.reach = layer.fade[0] + layer.fade[1] / 2 + layer.size * 0.71;    // a square whose middle is farther than this has nothing to show
// A square is one draw a layer, whatever lies in it: a copy carries a number that picks its tile, or its
// shape out of several that are all in the geometry (the others shrink to nothing).
const withShader = (material, edit) => { const dressed = material.onBeforeCompile; material.onBeforeCompile = (shader, renderer) => { dressed(shader, renderer); shader.vertexShader = edit(shader.vertexShader); }; return material; };
const woody = (fade, key) => dress(new THREE.MeshLambertMaterial({ map: treeAtlas, vertexColors: true }), { canopy: 'full', fadeOut: fade, key });
WOOD.material = woody(WOOD.fade, 'branch');
SMALL.material = withShader(woody(SMALL.fade, 'small things'), text => 'attribute float shape, wanted;\n' + text.replace('#include <project_vertex>', 'if (shape != wanted) transformed *= 0.0;\n#include <project_vertex>'));
CARDS.material = withShader(dress(new THREE.MeshLambertMaterial({ map: floorScatter, alphaTest: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { canopy: 'full', small: true, smooth: true, fadeOut: CARDS.fade, key: 'litter' }),
  text => 'attribute float wanted;\n' + text.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = (vec2(mod(wanted, 2.0), wanted < 2.0 ? 1.0 : 0.0) + uv) * 0.5;'));
{                                                // where a leaf ends, the picture runs into the black of its empty parts: give most of the light back, or each has a dark outline
  const before = CARDS.material.onBeforeCompile;
  CARDS.material.onBeforeCompile = (shader, renderer) => { before(shader, renderer); shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb /= mix(1.0, max(diffuseColor.a, 0.25), 0.7);'); };
}

// ── shapes ──
// A fallen branch, along x, forked, one twig raised a little, with a few loose twigs beside it. It lies
// in its own plane, so turned over it is another branch.
const grey = plain(0x857665), dark = plain(0x65574a);
const twig = (from, to, r0, r1, shade = grey, sides = 3) => stem(from, to, r0, r1, shade, { span: 99, sides });
const branch = mergeGeometries([
  twig([-1.25, 0, 0], [0.1, 0.03, 0.09], 0.05, 0.036, grey, 4), twig([0.1, 0.03, 0.09], [1.3, 0, -0.16], 0.036, 0.01),
  twig([-0.45, 0.02, 0.05], [0.25, 0.05, 0.62], 0.026, 0.008), twig([0.15, 0.03, 0.09], [0.75, 0.02, 0.5], 0.022, 0.007), twig([0.5, 0.02, 0.02], [0.95, 0.16, -0.5], 0.022, 0.006),
  twig([-0.5, 0, -0.55], [0.2, 0.02, -0.75], 0.014, 0.006, dark), twig([0.75, 0, 0.85], [1.3, 0.02, 0.55], 0.013, 0.006, dark),
]);
const card = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

// A few cones under one tree. A spruce's are long and pale brown, a pine's short and round.
const cones = (length, width, count, from, to) => mergeGeometries([...Array(count)].map(() => {
  const g = atlasTile(new THREE.SphereGeometry(0.5, 5, 3), 2), a = rnd() * 6.283, d = 0.25 + rnd() * 0.75, k = 0.8 + rnd() * 0.4;
  g.scale(width * k, length * k, width * k);
  paint(g, (out, x, y, z) => out.set(from).lerp(new THREE.Color(to), Math.max(0, Math.min(1, z / width / k + 0.5))));      // dark underneath once it lies down
  return g.rotateX(-Math.PI / 2).rotateY(rnd() * 6.283).translate(Math.cos(a) * d, width * k * 0.4, Math.sin(a) * d);
}));
// Three mushrooms of different ages from one spot.
const mushrooms = mergeGeometries([[0, 0, 0.16, 0.085], [0.13, 0.07, 0.11, 0.06], [-0.06, 0.14, 0.08, 0.042]].flatMap(([x, z, h, r]) => {
  const cap = atlasTile(new THREE.SphereGeometry(r, 7, 2, 0, 6.283, 0, 1.75), 2), brown = new THREE.Color(0x86603f), pale = new THREE.Color(0xc2a67f);
  return [
    twig([x, -0.03, z], [x * 1.15, h, z * 1.15], r * 0.38, r * 0.27, plain(0xe6dcc4), 4),
    paint(cap, (out, px, py) => out.copy(pale).lerp(brown, Math.max(0, Math.min(1, py / r * 2)))).scale(1, 0.72, 1).translate(x * 1.15, h * 0.93, z * 1.15),
  ];
}));

// ── laying them down ──
// Clear of trails, water, marsh, buildings and the mown corridors, with `room` metres to spare all
// round. A branch is asked about at both its ends too, and does not lie through a fox; litter may lie
// under one, as a bare ring in the leaves would give the fox away.
const forest = (x, z) => vegClass(x, z) === 1 && !marshAt(x, z) && !poolAt(x, z);
const free = (x, z, room) => forest(x, z) && forest(x + room, z) && forest(x - room, z) && forest(x, z + room) && forest(x, z - room)
  && trailEdge(x, z, 2) > room + 0.3 && streamDist(x, z) > room + 2.2 && !inBlock(x, z, room + 0.2);
const freeAlong = (x, z, turn, half, room) => free(x, z, room) && [1, -1].every(s => free(x + s * Math.cos(turn) * half, z - s * Math.sin(turn) * half, room)) && !foxes.some(f => Math.hypot(f.x - x, f.z - z) < half + room);

const up = new THREE.Vector3(0, 1, 0), slope = new THREE.Vector3(), about = new THREE.Quaternion();
// Lay a copy on the slope at (x, z), turned by `turn`, `lift` metres off the ground.
function lay(d, it, lift) {
  const { x, z } = it, e = 0.6;
  slope.set(groundAt(x - e, z) - groundAt(x + e, z), 2 * e, groundAt(x, z - e) - groundAt(x, z + e)).normalize();
  d.position.set(x, groundAt(x, z) + lift, z);
  d.quaternion.setFromUnitVectors(up, slope).multiply(about.setFromAxisAngle(up, it.turn));
}
// The trees of each square, for what lies at the foot of one.
function treesBySquare(size) {
  const by = new Map();
  for (const t of trees) {
    if (t.cls !== 1 || Math.abs(t.x) > HALF + 40 || Math.abs(t.z) > HALF + 40) continue;
    const key = Math.floor(t.x / size) + 1000 * Math.floor(t.z / size);
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(t);
  }
  return (cx, cz) => by.get(cx + 1000 * cz) ?? [];
}
const near = (t, r, from, to) => { const a = r() * 6.283, d = from + r() * (to - from); return { x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, turn: r() * 6.283, size: r(), hue: r() }; };
const random = (cx, cz, salt) => mulberry32((seed ^ salt ^ Math.imul(cx + 4096, 73856093) ^ Math.imul(cz + 4096, 19349663)) >>> 0);
// `wanted` of an item is its tile or its shape, where the layer has several.
const put = (layer, cx, cz, geometry, items, set) => {
  const middle = { x: (cx + 0.5) * layer.size, z: (cz + 0.5) * layer.size };                    // one patch a square, also for what reaches over its edge
  const choose = (mesh, list) => {
    mesh.geometry = new THREE.BufferGeometry().copy(geometry);
    mesh.geometry.setAttribute('wanted', new THREE.InstancedBufferAttribute(Float32Array.from(list, it => it.wanted), 1));
  };
  return !items.length ? [] : instances(geometry, layer.material, items, set, { far: layer.reach, exact: true, size: layer.size, at: () => middle, each: items[0].wanted === undefined ? null : choose });
};

// Dead branches: one every few metres, more of them in one place than in another.
WOOD.lay = (cx, cz) => {
  const r = random(cx, cz, 0x3a7c), list = [], CELL = 3.8, n = Math.floor(WOOD.size / CELL);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const it = { x: (cx + (i + r()) / n) * WOOD.size, z: (cz + (j + r()) / n) * WOOD.size, turn: r() * 6.283, size: r(), hue: r(), over: r() < 0.5 }, roll = r();
    const k = it.k = 0.55 + it.size * it.size * 0.9;
    if (roll < 0.3 + 0.7 * noise(it.x / 17 + 210, it.z / 17 + 270) && freeAlong(it.x, it.z, it.turn, 1.3 * k, 0.9 * k)) list.push(it);
  }
  return put(WOOD, cx, cz, branch, list, (it, d, tint) => {
    lay(d, it, 0.03 * it.k);
    if (it.over) d.quaternion.multiply(about.setFromAxisAngle(slope.set(1, 0, 0), Math.PI));
    d.scale.setScalar(it.k);
    tint.setRGB(1, 1, 1).lerp(MOSSY, it.hue * it.hue).multiplyScalar(0.7 + ((it.hue * 7.3) % 1) * 0.5);      // old ones are green, and some are bleached
    return true;
  });
};
const MOSSY = new THREE.Color(0x9cc46a);

// Drifts of whatever the trees let fall, thickest under the tree it fell from; and moss round the foot of some.
const TILES = { beech: 0, birch: 0, oak: 1, spruce: 2, fir: 2, pine: 2, larch: 2 };
CARDS.trees = treesBySquare(CARDS.size);
CARDS.lay = (cx, cz) => {
  const r = random(cx, cz, 0x51f3), list = [];
  for (const t of CARDS.trees(cx, cz)) {
    const wanted = TILES[speciesOf(t)];
    if (wanted === undefined) continue;
    for (let i = 0; i < (t.pole ? 1 : 6); i++) list.push({ ...near(t, r, 0.7, 4), wanted });      // a young pole sheds little
    if (!t.pole && r() < 0.6) for (let i = 0; i < 3; i++) list.push({ ...near(t, r, 0.25, 0.6), wanted: 3 });
  }
  const n = Math.round(CARDS.size / 1.3);           // and between the trees, whatever grows thereabouts
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const it = { x: (cx + (i + r()) / n) * CARDS.size, z: (cz + (j + r()) / n) * CARDS.size, turn: r() * 6.283, size: r(), hue: r() };
    if (r() < 0.75) list.push({ ...it, wanted: TILES[speciesOf({ x: it.x, z: it.z, cls: 1, sat: 0.5, hue: 0.5 })] ?? 0 });
  }
  return put(CARDS, cx, cz, card, list.filter(it => free(it.x, it.z, 0.9)), (it, d, tint) => {
    lay(d, it, 0.015 + it.hue * 0.02);
    const across = it.wanted === 3 ? 0.6 + it.size * 0.7 : 1 + it.size * 0.7;
    d.scale.set(across, 1, across);
    tint.setHSL(0.09, 0.12, 0.7 + it.hue * 0.28);
    return true;
  });
};

// Cones under the conifers that shed them whole (a fir's fall apart on the tree), and mushrooms at the foot of a few trees.
const SHAPES = { spruce: 0, pine: 1, mushrooms: 2 };
const smallThings = mergeGeometries([cones(0.15, 0.05, 4, 0x4a3524, 0xa87b50), cones(0.075, 0.055, 5, 0x3d2e22, 0x94704e), mushrooms]
  .map((g, i) => g.setAttribute('shape', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1))));
SMALL.trees = treesBySquare(SMALL.size);
SMALL.lay = (cx, cz) => {
  const r = random(cx, cz, 0x7d19), list = [];
  for (const t of SMALL.trees(cx, cz)) {
    if (t.pole) continue;                          // too young to bear any
    const kind = speciesOf(t);
    if (kind in SHAPES) for (let i = 0; i < 2; i++) list.push({ ...near(t, r, 0.9, 3.4), wanted: SHAPES[kind] });
    if (r() < 0.16) list.push({ ...near(t, r, 0.55, 1.5), wanted: SHAPES.mushrooms });
  }
  return put(SMALL, cx, cz, smallThings, list.filter(it => free(it.x, it.z, 1.2)), (it, d, tint) => {
    lay(d, it, 0);
    d.scale.setScalar(0.8 + it.size * 0.5);
    tint.setHSL(0.08, 0.25, 0.66 + it.hue * 0.3);
    return true;
  });
};

// Lay the squares that have come within reach, one a layer a frame. One that is still a few metres
// out of reach waits for a frame in which nothing else is being laid or planted (`busy`).
const layers = [WOOD, CARDS, SMALL], EARLY = 4, FORGET = 60;         // metres
for (const layer of layers) layer.laid = new Map();
export function updateFloor(x, z, busy) {
  for (const { size, reach, laid, lay } of layers) {
    const cx0 = Math.floor(x / size), cz0 = Math.floor(z / size), n = Math.ceil(reach / size), away = (cx, cz) => Math.hypot((cx + 0.5) * size - x, (cz + 0.5) * size - z);
    search: for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
      const cx = cx0 + dx, cz = cz0 + dz, key = cx + 1000 * cz;
      if (laid.has(key)) continue;
      const far = away(cx, cz);
      if (far > reach + EARLY || (busy && far > reach)) continue;
      laid.set(key, { cx, cz, patches: lay(cx, cz) });
      busy = true;
      for (const [old, square] of laid) if (away(square.cx, square.cz) > reach + FORGET) { drop(square.patches, 'wanted' in (square.patches[0]?.mesh.geometry.attributes ?? {})); laid.delete(old); }
      break search;
    }
  }
  return busy;
}

// None of it is there until the game runs: ask for its shaders now.
{
  const tint = new THREE.Color();
  warmUp([[branch, WOOD], [smallThings, SMALL], [card, CARDS]].map(([geometry, { material }]) => {
    const one = new THREE.InstancedMesh(geometry, material, 1);
    one.setColorAt(0, tint);
    one.receiveShadow = true;
    return one;
  }));
}

import { lap } from '../config.js';
lap('forest floor');
