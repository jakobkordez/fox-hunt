// Things people put in the forest: buildings, hunting stands, log stacks, fences, the course's
// tapes, gates and control flags.
// Boulders are here too.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundAt, cabins, outbuildings, stands, logStacks, boulders, fencePosts, fenceRails, foxes, beacon, corridors, trees, trailEdge, stakes, tapes, lines } from '../world.js';
import { scene, place } from './stage.js';
import { rockMap, rockNormal, logMap, logNormal, roofMap, plankMap, logEndMap, oldEndMap, masonryMap, plasterMap, firewoodMap, hayMap, tapeMap, treeAtlas, atlasTile, flagMap } from './textures.js';
import { instances } from './instancing.js';
import { dress, UNDERSIDE } from './shading.js';
import { nooks, DIM } from './contact.js';
import { behindBrush } from './brush.js';
import { FORMAT, VHF, mulberry32, lap } from '../config.js';
import { tr } from '../i18n.js';

// They lie on the ground as it is drawn, which is only made after this file has run (see ahead.js): scene.js then lays them.
const wires = [];
export function layGroundWires(wireGround) { for (const lay of wires.splice(0)) lay(wireGround); }

// A flag, a stand or a stake is not drawn while brush that is too far off to be drawn would hide it. The antenna stays: it reaches up out of the thicket.
const marks = [], SEEN = 400, AGAIN = 2;         // metres: beyond SEEN a flag is less than a pixel; asked again every AGAIN metres you go
let lastX = Infinity, lastZ = Infinity;
export function updateMarks(eye) {
  if (Math.hypot(eye.x - lastX, eye.z - lastZ) < AGAIN) return;
  lastX = eye.x; lastZ = eye.z;
  for (const { p, parts } of marks) {
    const shows = Math.hypot(p.x - eye.x, p.z - eye.z) > SEEN || !behindBrush(eye, p, 1);
    for (const part of parts) part.visible = shows;
  }
}

const matte = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
const add = (group, geo, mat, x, y, z) => {
  const m = place(new THREE.Mesh(geo, mat), x, y, z);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  return m;
};

// Under the eaves of a building, at the foot of its walls and in its porch, part of the sky is hidden (see contact.js). `house` says
// where a part stands: how high the wall under its eaves is, how steeply the roof rises from there, how far its front is from the
// ridge, and how high the roof of a porch before that is (0: none; -1: it is open all round, and dark inside). `at` is the point in
// the building's own frame. A part whose `house` is all noughts has none of this.
function shelter(material) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uNooks = nooks;
    shader.vertexShader = 'attribute vec4 house;\nattribute vec3 at;\nvarying vec4 vHouse;\nvarying vec3 vAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHouse = house; vAt = at;');
    shader.fragmentShader = 'uniform float uNooks;\nvarying vec4 vHouse;\nvarying vec3 vAt;\n' + shader.fragmentShader.replace('#include <aomap_fragment>', /* glsl */`
      #include <aomap_fragment>
      if (vHouse.x > 0.0) {
        float behind = vHouse.z - abs(vAt.z), under = vHouse.x + vHouse.y * behind - vAt.y;      // metres in from the front or back wall, and below the roof
        float downward = smoothstep(0.3, 0.8, -inverseTransformDirection(normal, viewMatrix).y);
        float open = (1.0 - 0.7 * (1.0 - smoothstep(-0.1, 0.7, vAt.y))) * (1.0 - 0.35 * (1.0 - smoothstep(0.0, 2.2, vAt.y)));      // the foot
        float eaves = step(-0.02, under) * (1.0 - smoothstep(0.0, 1.5, under)) * smoothstep(-0.9, -0.5, behind);       // they reach out so far and no farther
        open *= 1.0 - max(0.8 * eaves, 0.8 * downward);
        if (vHouse.w > 0.0 && vAt.z > vHouse.z - 0.1 && vAt.y < vHouse.w) open *= 1.0 - (0.25 + 0.5 * smoothstep(0.8, vHouse.w, vAt.y)) * (1.0 - 0.6 * smoothstep(0.2, 2.2, vAt.z - vHouse.z));       // the porch, darkest at the wall and up under its roof
        if (vHouse.w > 0.0) open *= 1.0 - 0.55 * exp(-2.8 * length(vec2(max(vAt.z - vHouse.z, 0.0), max(vAt.y - 0.3, 0.0))));      // the corner where its floor meets the wall
        if (vHouse.w < 0.0 && under > 0.0) open *= 1.0 - 0.75 * smoothstep(0.0, 1.3, behind);
        float closed = 1.0 - open;${DIM}
      }`);
  };
  return material;
}

// ── building kit ──
// A building is put together from boxes, beams and prisms, then fused into one mesh per material.
// A part's material can also be just a colour, for plain painted things.
const painted = shelter(new THREE.MeshLambertMaterial({ vertexColors: true }));
const m4 = new THREE.Matrix4(), base = new THREE.Matrix4(), v3 = new THREE.Vector3(), q4 = new THREE.Quaternion(), euler = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
function kit() {
  const byMat = new Map();
  let house = [0, 0, 0, 0];
  const lay = (mat, geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo, corners = g.attributes.position.count, own = new Float32Array(corners * 4);
    g.applyMatrix4(m4);
    g.setAttribute('at', g.attributes.position.clone());
    for (let i = 0; i < corners; i++) own.set(house, i * 4);
    g.setAttribute('house', new THREE.BufferAttribute(own, 4));
    g.applyMatrix4(base);
    if (mat.isColor) {                             // plain painted parts differ only in colour, so they share one mesh
      const n = g.attributes.position.count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) mat.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      mat = painted;
    }
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push(g);
  };
  return {
    // everything put after this is placed relative to (x, y, z), turned by `turn`
    // and `under` a roof (`house` in shelter())
    frame(x = 0, y = 0, z = 0, turn = 0, under = [0, 0, 0, 0]) { house = under; base.compose(v3.set(x, y, z), q4.setFromEuler(euler.set(0, turn, 0)), ONE); },
    put(mat, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
      m4.compose(v3.set(x, y, z), q4.setFromEuler(euler.set(rx, ry, rz)), ONE);
      lay(mat, geo);
    },
    beam(mat, a, b, thick) {                       // a square timber from a to b
      const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = dir.length();
      m4.compose(v3.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q4.setFromUnitVectors(UP, dir.normalize()), ONE);
      lay(mat, box(thick, len, thick, 1.4));
    },
    merged: () => [...byMat].map(([mat, list]) => [mat, mergeGeometries(list)]),
  };
}
// A box whose texture repeats every `per` metres on every face, whatever its size.
function box(w, h, d, per = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (per) {
    const uv = g.attributes.uv, faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * faces[i >> 2][0] / per, uv.getY(i) * faces[i >> 2][1] / per);
  }
  return g;
}
// The triangle under a roof: a prism with its ridge along x, w long and d across its foot.
function gable(w, d, rise, per) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]), { depth: w, bevelEnabled: false });
  g.rotateY(Math.PI / 2); g.translate(-w / 2, 0, 0);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / per, uv.getY(i) / per);
  return g;
}

const logs = shelter(new THREE.MeshStandardMaterial({ map: logMap, normalMap: logNormal, roughness: 0.9 }));
const firewood = shelter(new THREE.MeshStandardMaterial({ map: firewoodMap, roughness: 0.9 }));
const planks = shelter(new THREE.MeshStandardMaterial({ map: plankMap, roughness: 0.9 }));
const timber = shelter(new THREE.MeshStandardMaterial({ map: plankMap, roughness: 0.9, color: 0x9a7354 }));     // oiled dark
const shingles = shelter(new THREE.MeshStandardMaterial({ map: roofMap, roughness: 0.85 }));
const stone = shelter(new THREE.MeshStandardMaterial({ map: masonryMap, normalMap: rockNormal, roughness: 0.95 }));
const plaster = shelter(new THREE.MeshStandardMaterial({ map: plasterMap, color: 0xe6e0d0, roughness: 0.95 }));
const straw = shelter(new THREE.MeshStandardMaterial({ map: hayMap, roughness: 1 }));
const logEnds = matte(0xffffff, { map: oldEndMap });
const dark = new THREE.Color(0x3a2a1e), pale = new THREE.Color(0xd8d2c2), shutter = new THREE.Color(0x2f5a3c), batten = new THREE.Color(0x274c32), iron = new THREE.Color(0x1c1c1c), soot = new THREE.Color(0x0c0b0a);
const glass = new THREE.MeshStandardMaterial({ color: 0x1b2730, roughness: 0.08, metalness: 0.2 });

// Two roof slopes over walls w × d whose tops are at y, meeting `rise` higher.
function roof(k, w, d, y, rise, { eave = 0.45, over = 0.6 } = {}) {
  const run = d / 2 + eave, pitch = Math.atan2(rise, d / 2), len = run / Math.cos(pitch) + 0.06;
  for (const s of [1, -1]) k.put(shingles, box(w + 2 * over, 0.14, len, 1.9), 0, y + rise - run / 2 * Math.tan(pitch) + 0.1, s * run / 2, 0, s * pitch);
  k.put(dark, box(w + 2 * over, 0.12, 0.3), 0, y + rise + 0.19, 0);
  for (const s of [1, -1]) for (const e of [1, -1])            // the boards that close the roof's edge over each gable
    k.put(dark, box(0.05, 0.24, len), e * (w / 2 + over + 0.02), y + rise - run / 2 * Math.tan(pitch) + 0.07, s * run / 2, 0, s * pitch);
}
// A window in the wall facing `turn` (0 = front, π/2 = right …), optionally with shutters. The wall
// may face either way: everything stands out on both sides, and one of them is inside.
function windowAt(k, x, y, z, turn, shutters) {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  k.put(pale, box(1.1, 1, 0.08), x, y, z, turn);
  k.put(glass, box(0.9, 0.8, 0.1), x, y, z, turn);
  k.put(pale, box(0.045, 0.8, 0.13), x, y, z, turn); k.put(pale, box(0.9, 0.04, 0.125), x, y + 0.1, z, turn);      // glazing bars
  k.put(pale, box(1.22, 0.06, 0.24), x, y - 0.52, z, turn);                                                         // sill
  if (shutters) for (const s of [-0.78, 0.78]) {
    k.put(shutter, box(0.42, 1, 0.05), x + s * cos, y, z - s * sin, turn);
    for (const h of [-0.32, 0.32]) k.put(batten, box(0.36, 0.08, 0.09), x + s * cos, y + h, z - s * sin, turn);
  }
}
// A boarded door in the front wall, whose face is at z: posts and lintel, the leaf with two
// cross-battens, a handle. `leaf` is what it is made of, w × h its size, and its foot is at y.
function doorAt(k, leaf, y, z, w, h) {
  for (const s of [-1, 1]) k.put(pale, box(0.1, h + 0.1, 0.16), s * (w / 2 + 0.05), y + (h + 0.1) / 2, z);
  k.put(pale, box(w, 0.1, 0.16), 0, y + h + 0.05, z);
  k.put(leaf, box(w, h, 0.1, 1.4), 0, y + h / 2, z);
  for (const f of [0.18, 0.8]) k.put(leaf === shutter ? batten : dark, box(w * 0.9, 0.12, 0.14), 0, y + h * f, z);
  k.put(iron, box(0.05, 0.16, 0.18), w * 0.38, y + 1, z); k.put(iron, box(0.13, 0.03, 0.03), w * 0.34, y + 1.03, z + 0.09);
}
// A chimney of w × h round its middle at (x, y, z), with a stone cap and a dark mouth.
function chimney(k, w, h, x, y, z) {
  k.put(stone, box(w, h, w, 2), x, y, z);
  k.put(stone, box(w + 0.16, 0.1, w + 0.16, 2), x, y + h / 2 + 0.05, z);
  for (const s of [-1, 1]) k.put(stone, box(w * 0.26, 0.22, w * 0.9, 2), x + s * w * 0.32, y + h / 2 + 0.21, z);
  k.put(soot, box(w * 0.4, 0.04, w * 0.86), x, y + h / 2 + 0.12, z);
  k.put(stone, box(w + 0.06, 0.07, w + 0.06, 2), x, y + h / 2 + 0.355, z);
}
// The ends of a wall's logs where they cross at the corners, sticking out past the walls: w × d is
// the building, `rows` logs high, each `pitch` thick, to match the wall's picture.
function crossedLogs(k, w, d, rows, pitch) {
  const r = pitch * 0.46, out = 0.24, own = mulberry32(3307);
  const put = (x, y, z, turn) => {
    const side = new THREE.CylinderGeometry(r, r, out, 7, 1, true).rotateX(Math.PI / 2), uv = side.attributes.uv;
    const row = Math.round(y / pitch - 0.5);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.1 + x * 0.3, (row + 0.3 + 0.4 * Math.abs(uv.getX(i) * 2 - 1)) / 8);      // the same log as in the wall
    k.put(logs, side, x + Math.sin(turn) * out / 2, y, z + Math.cos(turn) * out / 2, turn);
    const end = new THREE.CircleGeometry(r, 7), at = end.attributes.uv, which = Math.floor(own() * 4), roll = own() * 6.283;      // one of four pictures, turned at random
    for (let i = 0; i < at.count; i++) {
      const a = at.getX(i) - 0.5, b = at.getY(i) - 0.5;
      at.setXY(i, (which % 2 + 0.5 + a * Math.cos(roll) - b * Math.sin(roll)) / 2, ((which >> 1) + 0.5 + a * Math.sin(roll) + b * Math.cos(roll)) / 2);
    }
    k.put(logEnds, end, x + Math.sin(turn) * out, y, z + Math.cos(turn) * out, turn);
  };
  for (let n = 0; n < rows; n++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const y = (n + 0.5) * pitch;
    put(sx * w / 2, y, sz * (d / 2 - r), sx * Math.PI / 2);
    put(sx * (w / 2 - r), y, sz * d / 2, sz > 0 ? 0 : Math.PI);
  }
}

const BUILD = {
  // log walls on a stone footing, shingle roof with eaves, a door, four windows, a chimney, a bench
  cabin(k) {
    k.put(stone, box(6.3, 0.9, 4.8, 2), 0, -0.15, 0);
    const walls = box(6, 3, 4.5, 3), top = gable(5.98, 4.5, 1.9, 3), uv = walls.attributes.uv, up = top.attributes.uv;
    for (let i = 0; i < 8; i++) uv.setX(i, uv.getX(i) - 0.383);        // the picture has its streaks below the windows: bring those of the end walls over them
    for (let i = 0; i < up.count; i++) up.setY(i, up.getY(i) + 0.25);  // the gables take the logs from the middle of it, not the damp ones at the foot
    k.put(logs, walls, 0, 1.5, 0);
    k.put(logs, top, 0, 3, 0);
    roof(k, 6, 4.5, 3, 1.9);
    crossedLogs(k, 6, 4.5, 8, 0.375);
    chimney(k, 0.7, 1.6, 1.8, 4.7, -0.9);
    doorAt(k, timber, 0.12, 2.27, 1, 2);
    k.put(stone, box(1.6, 0.6, 0.8, 2), 0, -0.16, 2.65);
    for (const [x, z, turn] of [[-1.9, 2.25, 0], [1.9, 2.25, 0], [3, 0, Math.PI / 2], [-3, 0, Math.PI / 2]]) windowAt(k, x, 1.7, z, turn);
    k.put(dark, box(1.5, 0.06, 0.36), -1.9, 0.5, 2.55);
    for (const x of [-2.5, -1.3]) k.put(dark, box(0.08, 0.5, 0.32), x, 0.25, 2.55);
  },
  // a hunting lodge: plastered ground floor, dark timber above, green shutters, a porch along the front
  lodge(k) {
    k.put(stone, box(7.8, 0.9, 5.8, 2), 0, -0.15, 0);
    const walls = box(7.5, 2.8, 5.5, 5), uv = walls.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 5 / 2.8 * 0.99 + 0.005);      // its picture runs from the ground to the top of the wall
    k.put(plaster, walls, 0, 1.4, 0);
    k.put(timber, box(7.62, 1.2, 5.62, 1.4), 0, 3.4, 0);
    k.put(timber, gable(7.6, 5.62, 2.5, 1.4), 0, 4, 0);
    roof(k, 7.62, 5.62, 4, 2.5, { eave: 0.7, over: 0.7 });
    chimney(k, 0.8, 1.9, -2.2, 5.9, 0.9);
    doorAt(k, shutter, 0.3, 2.78, 1.05, 2.05);
    for (const [x, z, turn] of [[-2.4, 2.75, 0], [2.4, 2.75, 0], [3.75, 0, Math.PI / 2], [-3.75, 0, Math.PI / 2], [-2, -2.75, 0], [2, -2.75, 0]]) windowAt(k, x, 1.75, z, turn, true);
    for (const x of [-3.81, 3.81]) windowAt(k, x, 4.9, 0, Math.PI / 2);
    // the porch: a deck, four posts, a lean-to roof, rails either side of the steps
    k.put(planks, box(7.5, 0.18, 2, 1.4), 0, 0.21, 3.75);
    k.put(stone, box(7.3, 0.8, 1.8, 2), 0, -0.28, 3.75);                          // the deck lies on a low wall, so no daylight shows under it on a slope
    k.put(shingles, box(8.3, 0.1, 2.6, 1.9), 0, 2.78, 3.9, 0, 0.2);
    for (const x of [-3.62, -1.25, 1.25, 3.62]) k.put(timber, box(0.16, 2.3, 0.16, 1.4), x, 1.45, 4.62);
    for (const y of [0.75, 1.2]) {
      for (const x of [-2.44, 2.44]) k.put(timber, box(2.37, 0.08, 0.08), x, y, 4.62);
      for (const x of [-3.62, 3.62]) k.put(timber, box(0.08, 0.08, 1.9), x, y, 3.7);
    }
    k.put(stone, box(2.2, 0.5, 0.5, 2), 0, -0.13, 4.98);
    k.put(dark, box(1.7, 0.06, 0.4), -2.4, 0.75, 3.05);
    for (const x of [-3.1, -1.7]) k.put(dark, box(0.08, 0.45, 0.36), x, 0.52, 3.05);
  },
  // an open hay barn: posts on stone pads, drying rails along both sides hung with hay, a boarded loft
  barn(k) {
    for (const x of [-3.88, 0, 3.88]) {
      for (const z of [-2.08, 2.08]) { k.put(timber, box(0.24, 4.1, 0.24, 1.4), x, 2.05, z); k.put(stone, box(0.5, 0.9, 0.5, 2), x, -0.2, z); }
      k.put(timber, box(0.2, 0.2, 4.4, 1.4), x, 3.95, 0);
    }
    for (const z of [-2.08, 2.08]) {
      for (let y = 0.7; y < 3.8; y += 0.5) k.put(timber, box(8, 0.08, 0.1), 0, y, z);
      for (const x of [-1.94, 1.94]) for (let n = 0; n < 5; n++) {          // hay drying: a swath hung over each rail, one lapping over the next
        const wob = Math.sin(n * 5.1 + x * 3 + z), long = 3.45 + 0.2 * wob;
        k.put(straw, box(long, 0.62 + 0.08 * wob, 0.2, 1.1), x + 0.1 * Math.sin(n * 3.7 + x), 1.05 + n * 0.5, z * 0.89 + 0.03 * wob, 0, -Math.sign(z) * 0.13, 0.012 * wob);
      }
    }
    const heap = new THREE.IcosahedronGeometry(1, 3), hp = heap.attributes.position, huv = heap.attributes.uv;     // and a heap of it on the ground
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i), lump = 1 + 0.09 * Math.sin(x * 7 + z * 3) + 0.06 * Math.sin(z * 9 - x * 4 + y * 5) + 0.09 * Math.sin(x * 23 + z * 17) * Math.sin(y * 19 - z * 13 + x * 5);
      const slump = 1.12 - 0.55 * Math.max(0, y) ** 1.5 + 0.12 * Math.max(0, 0.35 - Math.abs(y));                     // wide at the foot, drawn in towards the top
      hp.setXYZ(i, x * 3.1 * lump * slump, y * 1.75 * lump, z * 1.25 * lump * slump); huv.setXY(i, x * 2.8 + z, y * 1.6 + z * 0.8);
    }
    const hn = heap.attributes.normal;               // lit as one soft heap: the ball's own normals, bent to its new shape, or its triangles would show as facets
    for (let i = 0; i < hn.count; i++) { v3.set(hn.getX(i) / 3.1, hn.getY(i) / 1.5 + 0.25, hn.getZ(i) / 1.25).normalize(); hn.setXYZ(i, v3.x, v3.y, v3.z); }
    k.put(straw, heap, 0, 0, 0);
    k.put(planks, box(8, 0.1, 4.4, 1.4), 0, 4.1, 0);
    k.put(planks, gable(8, 4.4, 1.9, 1.4), 0, 4.15, 0);
    roof(k, 8, 4.4, 4.15, 1.9, { eave: 0.9, over: 0.8 });
  },
  // a lean-to, open at the front, stacked with split firewood
  woodshed(k) {
    k.put(planks, box(3, 1.9, 0.06, 1.4), 0, 0.95, -0.8);
    for (const x of [-1.47, 1.47]) { k.put(planks, box(0.06, 1.9, 1.6, 1.4), x, 0.95, 0); k.put(timber, box(0.12, 2.15, 0.12, 1.4), x, 1.07, 0.8); }
    k.put(shingles, box(3.5, 0.08, 2.3, 1.9), 0, 2.08, 0.05, 0, -0.12);
    k.put(firewood, box(2.7, 1.5, 1.1, 1.05), 0, 0.55, -0.18);
  },
  outhouse(k) {
    k.put(planks, box(1.1, 2, 1.1, 1.4), 0, 1, 0);
    k.put(shingles, box(1.5, 0.07, 1.6, 1.9), 0, 2.1, 0, 0, -0.2);
    k.put(timber, box(0.72, 1.72, 0.05, 1.4), 0, 0.92, 0.56);
    for (const y of [0.4, 1.6]) k.put(dark, box(0.66, 0.09, 0.09), 0, y, 0.56);
    k.put(soot, box(0.15, 0.15, 0.07), 0, 1.3, 0.56, 0, 0, Math.PI / 4);
    k.put(iron, box(0.04, 0.13, 0.12), 0.28, 0.95, 0.56);
  },
  // firewood stacked against the wall under a board
  woodpile(k) {
    k.put(firewood, box(2.6, 1.3, 0.6, 1.05), 0, 0.45, 0);
    k.put(dark, box(2.8, 0.05, 0.8), 0, 1.14, 0, 0, 0.1);
  },
};
// Their walls, eaves and porches, as shelter() wants them.
const ROOFED = { cabin: [3, 1.9 / 2.25, 2.25, 0], lodge: [4, 2.5 / 2.81, 2.76, 2.85], barn: [4.15, 1.9 / 2.2, 2.2, -1], woodshed: [2.05, 0, 0.8, 0], outhouse: [2.1, 0, 0.55, 0], woodpile: [1.14, 0, 0.3, 0] };
cabins.forEach((c, i) => {
  const k = kit(), y = groundAt(c.x, c.z);
  k.frame(0, 0, 0, 0, ROOFED[c.kind]);
  BUILD[c.kind](k);
  for (const o of outbuildings) if (o.home === i) {            // its outbuildings are part of the same few meshes
    const dx = o.x - c.x, dz = o.z - c.z, cos = Math.cos(c.rot), sin = Math.sin(c.rot);
    k.frame(dx * cos - dz * sin, groundAt(o.x, o.z) - y, dx * sin + dz * cos, o.rot - c.rot, ROOFED[o.kind]);
    BUILD[o.kind](k);
  }
  for (const [mat, geo] of k.merged()) {
    const mesh = place(new THREE.Mesh(geo, mat), c.x, y, c.z);
    mesh.rotation.y = c.rot;
    mesh.receiveShadow = true; mesh.castShadow = mat !== glass && mat !== logEnds;      // these lie on something that casts the same shadow
    scene.add(mesh);
  }
});

// ── hunting stands: a boarded hide on four splayed legs, a ladder up the back ──
{
  // weathered greyer than the buildings, and shaded by the trees round it also beyond the reach of the shadows
  const planks = dress(new THREE.MeshStandardMaterial({ map: plankMap, roughness: 0.9, color: new THREE.Color(1.12, 1.15, 1.2) }), { canopy: 'low', key: 'prop' });
  const shingles = dress(new THREE.MeshStandardMaterial({ map: roofMap, roughness: 0.85 }), { canopy: 'low', key: 'prop' });
  const k = kit();
  k.frame();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.beam(planks, [sx * 1.05, -0.6, sz * 1.05], [sx * 0.7, 3, sz * 0.7], 0.13);
    k.put(planks, box(0.08, 1.8, 0.08, 1.4), sx * 0.73, 3.9, sz * 0.73);
  }
  for (const s of [-1, 1]) {                                     // a tie and a brace on each of the four sides
    k.beam(planks, [-0.87, 1.5, s * 0.87], [0.87, 1.5, s * 0.87], 0.08); k.beam(planks, [s * 0.87, 1.5, -0.87], [s * 0.87, 1.5, 0.87], 0.08);
    k.beam(planks, [-s * 1.0, 0.1, s * 1.0], [s * 0.73, 2.8, s * 0.73], 0.07); k.beam(planks, [s * 1.0, 0.1, s * 1.0], [s * 0.73, 2.8, -s * 0.73], 0.07);
    k.put(planks, box(0.05, 0.95, 1.5, 1.4), s * 0.75, 3.52, 0); k.put(planks, box(0.05, 0.28, 1.5, 1.4), s * 0.75, 4.62, 0);
    k.put(planks, box(1.5, 0.28, 0.05, 1.4), 0, 4.62, s * 0.75);
    k.beam(planks, [s * 0.28, -0.7, 1.91], [s * 0.28, 3.1, 0.88], 0.07);
  }
  k.put(planks, box(1.75, 0.08, 1.75, 1.4), 0, 3, 0);
  k.put(planks, box(1.5, 0.95, 0.05, 1.4), 0, 3.52, -0.75);
  k.put(planks, box(0.85, 0.95, 0.05, 1.4), -0.33, 3.52, 0.75);  // the way in is beside this board, at the top of the ladder
  for (let n = 1; n <= 9; n++) k.put(planks, box(0.62, 0.05, 0.06), 0, -0.3 + n * 0.34, 1.8 - n * 0.092);
  k.put(shingles, box(2.05, 0.07, 2.15, 1.9), 0, 4.84, 0, 0, 0.12);
  for (const [mat, geo] of k.merged())
    instances(geo, mat, stands, (s, d) => { d.position.set(s.x, groundAt(s.x, s.z), s.z); d.rotation.y = s.rot; }, { far: 420, shadow: true });
}

// Lay a copy on the slope at (x, z), judged over `reach` metres either way, turned by `rot` about its upright, tipped by
// `share` of the slope. Gives back how steep it is.
const slant = new THREE.Vector3(), spin = new THREE.Quaternion();
function lean(d, x, z, rot, reach, share = 1) {
  slant.set(groundAt(x - reach, z) - groundAt(x + reach, z), 2 * reach / share, groundAt(x, z - reach) - groundAt(x, z + reach));
  const steep = Math.hypot(slant.x, slant.z) / (2 * reach);
  slant.normalize();
  d.quaternion.setFromUnitVectors(UP, slant).multiply(spin.setFromAxisAngle(UP, rot));
  return steep;
}

// ── log stacks: felled timber piled beside the trail between stakes, waiting for the truck ──
{
  const bark = dress(matte(0xb8a48c, { map: treeAtlas }), { canopy: 'full', closed: UNDERSIDE, key: 'prop' }), ends = dress(matte(0xffffff, { map: logEndMap }), { canopy: 'full', closed: UNDERSIDE, key: 'prop' });
  for (const big of [true, false]) {
    const k = kit(), r = big ? 0.2 : 0.23, rows = big ? [5, 4, 3] : [4, 3];
    k.frame();
    rows.forEach((count, row) => {
      for (let n = 0; n < count; n++) {
        const wob = Math.sin(row * 7.3 + n * 4.1), rr = r * (0.9 + 0.12 * Math.sin(n * 2.7 + row)), len = 4.25 + 0.2 * wob;
        const x = (n - (count - 1) / 2) * 2 * r, y = r + row * r * 1.72, z = 0.12 * Math.sin(n * 5.3 + row * 2.1);
        const side = new THREE.CylinderGeometry(rr, rr * 0.94, len, 10, 4, true), uv = side.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, Math.abs((uv.getY(i) * 4) % 2 - 1));     // the bark tile mirrored along the log
        k.put(bark, atlasTile(side, 2), x, y, z, 0, Math.PI / 2);
        k.put(ends, new THREE.CircleGeometry(rr, 10), x, y, z + len / 2);
        k.put(ends, new THREE.CircleGeometry(rr * 0.94, 10), x, y, z - len / 2, Math.PI);
      }
    });
    for (const sx of [-1, 1]) for (const z of [-1.3, 1.3]) k.put(bark, atlasTile(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 6, 1, true), 2), sx * (rows[0] * r + 0.06), 0.6, z);
    for (const [mat, geo] of k.merged())
      instances(geo, mat, logStacks.filter(s => s.big === big), (s, d) => {
        d.position.set(s.x, groundAt(s.x, s.z) - 0.04, s.z);
        lean(d, s.x, s.z, s.rot + (Math.floor(s.x) % 2 ? Math.PI : 0), 2.1);      // the logs lie along the ground, and half the stacks show their other end
      }, { far: 300, shadow: true });
  }
}

// ── boulders: blocks split along flat faces, weathered round at the edges, sunk into the ground ──
// Rock that has lain in the open: moss on top and on the north-west side, which the sun does not
// reach, pale rounds of lichen where it does, and a dark damp foot. It goes by the way a surface
// faces in the world, so copies turned differently each have their moss on the right side.
// The grain is laid on from the three sides of the world and blended, so the shapes need no UVs, no
// seam shows, and two copies of a shape do not have the same markings.
// `foot` is the height in the shape's own measure up to which it is damp, `fine` how much smaller than on a boulder
// all its markings are. A copy with a colour of its own has more moss the greener that is. To be passed to dress(),
// whose noise and world position it uses.
export function weather(material, foot = -1e6, fine = 1) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uFoot: { value: foot }, uFine: { value: fine }, uRock: { value: rockMap } });
    shader.vertexShader = 'varying float vRockY;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockY = position.y;');
    shader.fragmentShader = /* glsl */`
      uniform float uFoot, uFine;
      uniform sampler2D uRock;
      varying float vRockY;
      float rockGrain(vec3 p, vec3 w) {               // 0 to 1, about 0.5 in the middle
        float g = texture2D(uRock, p.zy).g * w.x + texture2D(uRock, p.xz).g * w.y + texture2D(uRock, p.xy).g * w.z;
        return clamp((sqrt(g) - 0.565) * 5.0 + 0.5, 0.0, 1.0);
      }
      ${shader.fragmentShader}`.replace('#include <map_fragment>', '').replace('#include <normal_fragment_maps>', /* glsl */`
      #include <normal_fragment_maps>
      {
        vec3 at = vCanopyPos * uFine, face = inverseTransformDirection(normal, viewMatrix), w = pow(abs(face), vec3(4.0));
        w /= w.x + w.y + w.z;
        float coarse = rockGrain(at * 0.55, w), grain = rockGrain(at * 2.3 + 0.37, w), specks = rockGrain(at * 1.15 + 0.71, w);
        float n = 0.5 + 1.6 * (dressNoise(at.xz * 1.5) * 0.4 + dressNoise(at.xy * 1.5 + 9.0) * 0.3 + dressNoise(at.zy * 1.5 + 21.0) * 0.3 - 0.5);      // broad patches
        float grit = rockGrain(at * 4.1 + at.yzx * vec3(1.7, -1.3, 1.1) + vec3(n, specks, coarse) * 0.5, w);      // the finest, pushed about by the others, or its repeats would show as a weave
        // Cracks: two sets of bent planes through the rock, one lying and one steep, a metre or so apart. Each
        // is wide in places and closes to nothing in others. x: the open crack, y: the hollow either side of it.
        vec2 crack = vec2(0.0);
        for (int i = 0; i < 2; i++) {
          vec3 across = i == 0 ? vec3(0.26, 0.86, 0.17) : vec3(0.52, 0.12, -0.44);
          float bend = (n - 0.5) * 0.17 + (coarse - 0.5) * 0.12 + (grain - 0.5) * 0.035;
          float off = abs(fract(dot(at, across) + bend + 0.31) - 0.5);
          float open = smoothstep(0.42, 0.66, dressNoise(at.xz * 0.9 + at.y * 0.7 + 31.0 * float(i + 1)) + (specks - 0.5) * 0.12);
          if (i == 0) open *= smoothstep(0.85, 0.6, face.y);      // lying cracks show on the sides only: on a flat top they would run in rings
          crack = max(crack, open * vec2(smoothstep(0.006 + 0.016 * open, 0.002, off), smoothstep(0.1, 0.0, off)));
        }
        // bumps: the slope of the grain across the surface, as three.js does for a bump map
        float high = (coarse * 0.04 + grain * 0.018 + grit * 0.008 - crack.y * 0.035) / uFine;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * r1 + dFdy(high) * r2));
        vec3 fine = inverseTransformDirection(normal, viewMatrix);

        float green = 0.0;
        #ifdef USE_COLOR
          green = (diffuseColor.g / diffuseColor.r - 1.0) * 0.9;
        #endif
        diffuseColor.rgb *= (0.7 + 0.6 * coarse) * (0.65 + 0.7 * grain) * (0.85 + 0.3 * n) * mix(1.0, 0.55 + 0.9 * grit, 0.35 + 0.65 * specks);
        diffuseColor.rgb *= 1.0 - 0.38 * crack.y;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.44, 0.34) * (0.7 + 0.6 * grain), smoothstep(0.72, 0.88, specks + crack.y * 0.14) * smoothstep(0.75, 0.4, n) * 0.55);      // lichen
        float shaded = dot(face.xz, vec2(-0.604, -0.797));                         // towards the north-west
        float moss = smoothstep(0.62, 0.78, face.y * 0.46 + fine.y * 0.14 + shaded * 0.3 + n * 0.42 + (specks - 0.5) * 0.16 + (grain - 0.5) * 0.12 + (grit - 0.5) * 0.1 + green + 0.05 + crack.y * 0.16
          + 0.3 * smoothstep(uFoot + 0.2, uFoot - 0.2, vRockY + (n - 0.5) * 0.5 + (specks - 0.5) * 0.3));      // it follows the cracks, and climbs from the turf
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.04, 0.062, 0.012), vec3(0.13, 0.17, 0.035), grain * 0.7 + grit * 0.3), moss * 0.94);
        diffuseColor.rgb *= 1.0 - 0.8 * crack.x;                                     // dark in its depth, moss or no moss
        diffuseColor.rgb *= mix(0.22, 1.0, smoothstep(uFoot - 0.24, uFoot + 0.26, vRockY + (n - 0.5) * 0.25));
      }`);
  };
  return material;
}
{
  const mat = dress(weather(new THREE.MeshStandardMaterial({ color: 0x7e7d77, roughness: 0.95 }), 0.46), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });
  const own = mulberry32(6011), v = new THREE.Vector3();
  // The balls, one fine and, for far away, one coarse, with the triangles sharing their corners so that
  // they shade as one surface. (Three.js has mergeVertices() for this; it took 8 ms of loading.)
  const balls = [8, 3].map(fine => {
    const all = new THREE.IcosahedronGeometry(1, fine).attributes.position, seen = new Map(), corners = [], index = [];
    for (let i = 0; i < all.count; i++) {
      const x = all.getX(i), y = all.getY(i), z = all.getZ(i), key = (Math.round((x + 1) * 5000) * 20000 + Math.round((y + 1) * 5000)) * 20000 + Math.round((z + 1) * 5000);
      if (!seen.has(key)) { seen.set(key, seen.size); corners.push(x, y, z); }
      index.push(seen.get(key));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)); g.setIndex(index);
    return g;
  });
  // Each shape is a ball cut by flat faces: how tall it is, how many faces, how sharp their edges,
  // the lean of its top, and a cleft through some.
  const shapes = [
    { tall: 0.85, faces: 9, edge: 30 },                       // a block
    { tall: 0.7, faces: 15, edge: 16 },                        // a worn dome
    { tall: 1.0, faces: 8, edge: 38, lean: 0.3 },             // a tooth, leaning
    { tall: 0.78, faces: 10, edge: 32, cleft: 0.34 },          // split by frost
    { tall: 0.62, faces: 8, edge: 38, lean: -0.22 },          // a low slab
  ].map(({ tall, faces, edge, lean = 0, cleft = 0 }) => {
    const cuts = [...Array(faces)].map((_, i) => {             // faces spread evenly over its upper half, then nudged: none is undercut
      const y = Math.max(0, 1 - 1.3 * (i + 0.5) / faces + (own() - 0.5) * 0.16), a = i * 2.39996 + (own() - 0.5) * 0.7, s = Math.sqrt(Math.max(0, 1 - y * y));
      return { n: new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s).normalize(), h: 0.74 + own() * 0.24 };
    });
    const split = own() * 6.283, cx = Math.cos(split), cz = Math.sin(split), wave = own() * 6.283;
    return balls.map(ball => {
      const g = ball.clone(), p = g.attributes.position;
      let wide = 0, rings = 0, top = 0;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        let sum = 0;
        for (const { n, h } of cuts) sum += Math.max(0, (v.x * n.x + Math.max(0, v.y) * n.y + v.z * n.z) / h) ** edge;
        let r = Math.min(1.5, sum ** (-1 / edge));               // no face closes it from below
        r *= 1 + 0.035 * Math.sin(v.x * 5.1 + wave) * Math.sin(v.y * 4.3 + wave * 2) + 0.018 * Math.sin(v.x * 13 + v.y * 9) * Math.sin(v.z * 12 - v.y * 7 + wave);
        if (cleft) r *= 1 - cleft * Math.exp(-(((v.x * cx + v.z * cz) - 0.2 - 0.12 * v.y) ** 2) / 0.009) * Math.max(0, Math.min(1, v.y * 1.6 + 0.5));
        if (v.y < 0) { const out = Math.max(0.05, 1 - v.y * v.y) ** -0.56; v.x *= out; v.z *= out; }      // widest below the ground: it is the top of something bigger
        v.multiplyScalar(r);
        if (Math.abs(v.y) < 0.25) { wide += Math.hypot(v.x, v.z); rings++; }
        top = Math.max(top, v.y);
        p.setXYZ(i, v.x + lean * Math.max(0, v.y) ** 1.5, v.y, v.z);
      }
      const across = rings / wide;                               // as wide as the round you cannot run through
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * across, p.getY(i) * (p.getY(i) > 0 ? tall / top : 0.75) + 0.2, p.getZ(i) * across);
      g.computeVertexNormals();
      return g;
    });
  });
  boulders.forEach((b, i) => {
    const rock = place(new THREE.LOD(), b.x, groundAt(b.x, b.z), b.z);
    shapes[i % shapes.length].forEach((g, far) => {
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      rock.addLevel(mesh, far ? 100 : 0, 0.05);
    });
    // It tips with less than half the slope and is sunk for the rest: the hill lies against its upper side, and its lower side is
    // in the ground. More of its broad foot shows there, so it is made narrower for that, or it would reach farther out than it should.
    const steep = lean(rock, b.x, b.z, b.x, b.r, 0.4), wide = b.r * (0.975 - 0.13 * steep);
    rock.position.y -= steep * b.r * 0.6;
    rock.scale.set(wide, b.r, wide * 1.05);
    scene.add(rock);
  });
}

// ── fences: weathered posts with two rails ──
const to = new THREE.Vector3();
const span = h => ({ a, b }, d) => {             // lay a unit-length bar from a to b, h above the ground
  const ya = groundAt(a.x, a.z) + h, yb = groundAt(b.x, b.z) + h;
  d.position.set((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2);
  d.lookAt(to.set(b.x, yb, b.z));
  d.scale.z = Math.hypot(b.x - a.x, yb - ya, b.z - a.z);
};
{
  // Split posts, each leaning its own way with its top cut on a slant, and sawn rails with the grain along them.
  const postG = new THREE.CylinderGeometry(0.058, 0.07, 1.4, 6, 1).translate(0, 0.5, 0), railG = new THREE.BoxGeometry(0.045, 0.1, 1.04);
  for (let p = postG.attributes.position, i = 0; i < p.count; i++) if (p.getY(i) > 1) p.setY(i, p.getY(i) + p.getX(i) * 0.7);
  for (let uv = postG.attributes.uv, i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i));
  for (let { uv, position: p } = railG.attributes, i = 0; i < uv.count; i++) uv.setXY(i, 0.02 + 0.085 * (p.getX(i) / 0.045 + p.getY(i) / 0.1 + 1) / 2, p.getZ(i) * 2);     // within one board of the picture
  // bare wood goes silver-grey in the weather, so the picture's brown is taken out and it is lightened
  const wood = dress(matte(new THREE.Color(2.0, 2.15, 2.35), { map: plankMap }), { canopy: 'full', closed: UNDERSIDE, key: 'prop' });
  const chance = (p, n) => { const v = Math.sin(p.x * 12.9898 + p.z * 78.233 + n * 37.7) * 43758.5453; return v - Math.floor(v); };      // the same for a post whenever it is asked
  const age = (p, n, tint) => { const k = 0.74 + 0.36 * chance(p, n); tint.setRGB(k, k * (0.97 + 0.03 * chance(p, n + 1)), k * (0.92 + 0.1 * chance(p, n + 2))); return true; };
  instances(postG, wood, fencePosts, (p, d, tint) => {
    d.position.set(p.x, groundAt(p.x, p.z) - 0.07 * chance(p, 1), p.z);
    d.rotation.set((chance(p, 2) - 0.5) * 0.12, p.x * 7, (chance(p, 3) - 0.5) * 0.12);
    return age(p, 4, tint);
  }, { far: 300, shadow: true });
  for (const h of [0.5, 0.95]) {
    const lay = span(h);
    instances(railG, wood, fenceRails.map(([a, b]) => ({ a, b })), (rail, d, tint) => {
      lay(rail, d);
      d.position.y += (chance(rail.a, h) - 0.5) * 0.05;
      return age(rail.a, h + 8, tint);
    }, { far: 300, shadow: true, at: rail => rail.a });
  }
}

// ── corridor tapes: stakes every 5 m down both sides of the trail, red-and-white tape sagging between them ──
{
  const stakeG = new THREE.CylinderGeometry(0.018, 0.018, 1.1, 5); stakeG.translate(0, 0.55, 0);
  instances(stakeG, matte(0xdedede), stakes, (p, d) => { d.position.set(p.x, groundAt(p.x, p.z), p.z); }, { far: 250, shadow: true });
  // The tape: a strip five metres long before it is fitted between two stakes, hanging down in the
  // middle and turned over once along the way, as tape does.
  const lay = span(1), tapeG = new THREE.PlaneGeometry(1, 0.075, 10, 1).rotateY(Math.PI / 2);
  for (let { position: p, uv } = tapeG.attributes, i = 0; i < p.count; i++) {
    const z = p.getZ(i), y = p.getY(i), twist = 0.9 * Math.sin((z + 0.5) * Math.PI) * Math.sin(z * 5);
    p.setXYZ(i, y * Math.sin(twist), y * Math.cos(twist) - 0.11 * (1 - 4 * z * z), z);
    uv.setX(i, uv.getX(i) * 5);
  }
  tapeG.computeVertexNormals();
  const cloth = matte(0xffffff, { map: tapeMap, side: THREE.DoubleSide });
  instances(tapeG, cloth, tapes, lay, { far: 250, at: t => t.a });
  const over = [2.4, 2.85].map(h => ({ ...lines.away, lay: span(h) }));                  // overhead, between the two posts at the end of the start corridor (see below)
  instances(tapeG, cloth, over, (t, d) => t.lay(t, d), { far: 250, at: t => t.a });
}

// ── controls: how the foxes and the beacon are marked, and their transmitters with the antennas. By the rules of IARU Region 1, part B, of 2026:
//   flag   Classic, the lesson and every beacon: the orange-and-white prism on a stake (27.9, S6.5, F27.9), and beside it a stand with the registering devices.
//   stand  Sprint's foxes: no flag; the stand of the registering devices has red and white stripes (S6.5), within a metre of the antenna (S6.5).
//   stake  Foxoring's foxes: no flag; a small transmitter with a vertical antenna of some 30 cm (FT2.6), and the registering devices within a metre of it (F27.9).
//          Only one device is bright, red as such devices are, and small: the receiver finds the place, the eye the last metres (seen from some 10 m, not from 30).
// Registering devices: two at every fox (27.11: "at least two"). The appendices for Sprint and Foxoring do not replace that point, and S6.5 gives no number for the foxes.
// The beacon has two in Sprint (S6.5) and in Foxoring (27.11), and one in Classic, where the beacons of both bands share one (27.8).
// Numbers: each transmitter shows its code number, and by itself a sign for the band (27.12), on all four sides of its stake. They are there in Simulation too: whoever is near
// enough to read one is about to find that fox, and then the numbered box beside the clock lights up for it in both modes. The beacon's says MO, which is what it sends.
// The antenna of the others is vertical on 80 m, a wire going up into the trees (T2.6; Sprint's rules give no length), and on 2 m horizontally polarised, 2 to 3 m
// above the ground (T2.8) and as strong to all sides (T2.5): here a turnstile, two crossed dipoles of a metre each, on a thin mast. In Sprint four ground wires lie
// evenly round the foot of the vertical one (S6.6).
// The rules do not say what a registering device looks like, how high its stand is, which antenna it is on 2 m, what the signs look like or how the band is written ("80 m"
// or "3.5 MHz"), nor how many ground wires there are and how long: those are choices. Left out: the beacons of the other band (27.8), and the ground wires of Classic's foxes, of which the rules say nothing. ──
{
  const flag = flagMap.clone(); flag.wrapS = THREE.RepeatWrapping; flag.repeat.set(3, 1); flag.needsUpdate = true;
  const prismG = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 3, 1, true), wireG = new THREE.CylinderGeometry(0.006, 0.006, 7, 4);
  const cloth = matte(0xffffff, { map: flag, side: THREE.DoubleSide }), steel = matte(0x3a3a3a);
  // The transmitter: a case with a lid, two straps and a carrying handle, its antenna lead, and the
  // stake. All of it dark, so that it is not seen from far off; only the dipoles of 2 m are bare metal, or they would not read at 10 m.
  const olive = new THREE.Color(0x4a5238), strap = new THREE.Color(0x23271c), metal = new THREE.Color(0x3a3a3a), hole = new THREE.Color(0x0c0c0c);
  // The registering device: a flat box on a plate, with the hole the runner's chip goes into. `y` is the top of what it is on, `x` how far beside its middle.
  const device = (gear, y, body = strap, x = 0) => {
    gear.put(metal, box(0.09, 0.008, 0.13), x, y + 0.004, 0);
    gear.put(body, box(0.06, 0.026, 0.1), x, y + 0.021, 0);
    gear.put(hole, new THREE.CylinderGeometry(0.011, 0.011, 0.002, 8), x, y + 0.035, 0.025);
  };
  const pair = (gear, y, x = 0.046, first = strap, second = strap) => { device(gear, y, first, -x); device(gear, y, second, x); };
  const flagStake = gear => gear.put(metal, new THREE.CylinderGeometry(0.012, 0.012, 1.25, 5), 0, 0.525, 0);
  const stripes = [new THREE.Color(0xc22424), new THREE.Color(0xe6e6e6)], STRIPE = 0.12;
  const stand = gear => {                          // 0.96 m high, and on into the ground, as it may stand on a slope
    for (let i = 0; i < 9; i++) gear.put(stripes[i % 2], new THREE.CylinderGeometry(0.025, 0.025, STRIPE, 8), 0, 0.96 - STRIPE * (i + 0.5), 0);
    pair(gear, 0.96);
  };
  const wood = new THREE.Color(0x5b4c38);
  const desk = two => {                            // a flag's devices, on a stake of their own
    const gear = kit();
    gear.frame();
    gear.put(wood, box(0.035, 1.05, 0.035), 0, 0.175, 0);
    (two ? pair : device)(gear, 0.7);               // low enough to read the number over it
    return gear.merged()[0][1];
  };
  const transmitter = foot => {
    const gear = kit();
    gear.frame();
    foot(gear);
    gear.frame(0.3, 0, 0.1);
    gear.put(olive, box(0.26, 0.2, 0.18), 0, 0.01, 0);
    gear.put(olive, box(0.272, 0.03, 0.192), 0, 0.125, 0);
    gear.put(strap, box(0.262, 0.008, 0.182), 0, 0.107, 0);
    for (const x of [-0.08, 0.08]) gear.put(strap, box(0.022, 0.2, 0.198), x, 0.045, 0);
    gear.beam(strap, [-0.04, 0.14, 0], [-0.04, 0.165, 0], 0.012); gear.beam(strap, [0.04, 0.14, 0], [0.04, 0.165, 0], 0.012); gear.beam(strap, [-0.046, 0.17, 0], [0.046, 0.17, 0], 0.012);
    if (VHF) {                                     // the mast behind the case, its cable, and the two dipoles with a gap in the middle of each
      const top = 2.5, z = -0.12, tube = new THREE.Color(0x9da1a4);     // as high as the receiver takes it to be: SENDER in twoMetres.js
      gear.put(new THREE.Color(0x5c5f61), new THREE.CylinderGeometry(0.01, 0.013, top + 0.25, 6), 0, (top - 0.25) / 2, z);
      gear.beam(strap, [0, 0.03, -0.08], [0, 0.2, z + 0.014], 0.007); gear.beam(strap, [0, 0.2, z + 0.014], [0, top, z + 0.012], 0.007);
      gear.put(strap, box(0.05, 0.05, 0.05), 0, top, z);
      for (const turn of [0, 1, 2, 3]) {
        const a = (turn + 0.5) * Math.PI / 2, x = Math.cos(a), out = Math.sin(a);
        gear.beam(tube, [x * 0.02, top, z + out * 0.02], [x * 0.5, top, z + out * 0.5], 0.014);
      }
    }
    return gear.merged()[0][1];
  };
  // Foxoring's: a wooden stake 0.7 m high with a red device (a choice: the rules say nothing of either), and apart from it the transmitter, which stands on its own ground.
  const low = () => {
    const gear = kit();
    gear.frame();
    gear.put(wood, box(0.024, 0.9, 0.024), 0, 0.25, 0);               // thin: that makes up for what the second device and the sleeves add to be seen from afar
    pair(gear, 0.7, 0.036, new THREE.Color(0xc22424), olive);      // only one of them red: two would be seen from farther off
    return gear.merged()[0][1];
  };
  const small = () => {
    const gear = kit();
    gear.frame();
    gear.put(olive, box(0.13, 0.11, 0.08), 0, 0.025, 0);                 // 3 cm of it in the ground
    gear.put(strap, box(0.136, 0.012, 0.086), 0, 0.074, 0);
    gear.put(metal, new THREE.CylinderGeometry(0.0015, 0.0025, 0.3, 4), 0.04, 0.23, 0);
    return gear.merged()[0][1];
  };
  const flagged = transmitter(flagStake), marker = FORMAT.marker ?? 'flag', hidden = marker === 'stake';
  // The signs: one picture for all, in squares of 128: 1 to 8, then MO, the band (two squares wide) and an empty one. It has one ground colour throughout, so that from far off, where
  // it is drawn very small, no sign takes on a neighbour's. Black on white; in Foxoring pale on the brown of the stake, for there nothing may catch the eye from afar.
  const c = document.createElement('canvas'), ctx = c.getContext('2d'), CELL = 128; c.width = 8 * CELL; c.height = 2 * CELL;
  ctx.fillStyle = hidden ? '#5b4c38' : '#eeeeea'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = hidden ? '#c9c2ae' : '#111'; ctx.textAlign = 'center';
  const write = (text, size, col, row, wide) => { ctx.font = `bold ${size}px system-ui, sans-serif`; ctx.fillText(text, (col + wide / 2) * CELL, (row + 0.5) * CELL + size * 0.36, wide * CELL - 14); };
  for (let i = 0; i < 8; i++) write(i + 1, 140, i, 0, 1);
  write('MO', 100, 0, 1, 1); write(VHF ? '2 m' : '80 m', 116, 1, 1, 2);
  const picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8;
  const signs = matte(0xffffff, { map: picture });
  // Two sleeves of four sides round a stake, the number (`which`: 8 for MO) and under it the band. `w` is how wide, `y` where the upper one ends.
  const sleeve = (w, h, y, col, row, wide) => {
    const g = new THREE.BoxGeometry(w, h, w).translate(0, y - h / 2, 0), { uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) {
      const lid = i >= 8 && i < 16;                // top and bottom: the empty square
      uv.setXY(i, (lid ? 5.5 : col + uv.getX(i) * wide) / 8, lid ? 0.25 : (1 - row + uv.getY(i)) / 2);
    }
    return g;
  };
  const plates = (which, w, y) => mergeGeometries([sleeve(w, w, y, which % 8, which >> 3, 1), sleeve(w, w / 2, y - w - 0.012, 1, 1, 2)]);
  // Sprint's ground wires: four, a quarter turn apart round the foot of the antenna at x, z, lying on the ground as it is drawn. They are three metres long, all four shorter
  // where one would come onto a trail, and turned together to where they have most room for that and keep clearest of trunks and boulders.
  const radials = (p, turn, x, z, wireGround) => {
    const c = Math.cos(turn), s = Math.sin(turn), ax = p.x + x * c + z * s, az = p.z - x * s + z * c, y = groundAt(p.x, p.z), LONG = 3, STEP = 0.25;
    const near = [...trees.map(t => ({ x: t.x, z: t.z, r: 0.25 })), ...boulders, { x: p.x, z: p.z, r: 0.03 }].filter(o => Math.hypot(o.x - ax, o.z - az) < LONG + 1 + o.r);
    let first = 0, long = 0, most = -Infinity;
    for (let a = 0; a < Math.PI / 2; a += Math.PI / 36) {
      const ways = [0, 1, 2, 3].map(k => [Math.cos(a + k * Math.PI / 2), Math.sin(a + k * Math.PI / 2)]);
      let reach = 0.5, room = 0.5;
      while (reach < LONG && ways.every(([dx, dz]) => trailEdge(ax + dx * (reach + STEP), az + dz * (reach + STEP)) > 0.1)) reach += STEP;
      for (const [dx, dz] of ways) for (const o of near) {
        const along = Math.max(0, Math.min(reach, (o.x - ax) * dx + (o.z - az) * dz));
        room = Math.min(room, Math.hypot(ax + dx * along - o.x, az + dz * along - o.z) - o.r);
      }
      if (reach + 2 * room > most) { most = reach + 2 * room; first = a; long = reach; }
    }
    const gear = kit(), lie = wireGround.get(p);
    gear.frame();
    for (let k = 0; k < 4; k++) {
      const a = first + turn + k * Math.PI / 2;    // in the group's own frame, which is turned
      let last = null;
      for (let d = 0; d <= long; d += STEP) {
        const lx = x + Math.cos(a) * d, lz = z + Math.sin(a) * d, point = [lx, lie(p.x + lx * c + lz * s, p.z - lx * s + lz * c) - y + 0.012, lz];
        if (last) gear.beam(metal, last, point, 0.008);
        last = point;
      }
    }
    return gear.merged()[0][1];
  };
  const foxG = marker === 'stand' ? transmitter(stand) : marker === 'stake' ? low() : flagged, smallG = marker === 'stake' && small();
  const desks = { true: desk(true), false: desk(false) };
  [...foxes, beacon].forEach((p, i) => {
    const g = new THREE.Group(), mark = p === beacon ? 'flag' : marker, y = groundAt(p.x, p.z), turn = p.x, c = Math.cos(turn), s = Math.sin(turn);
    const level = (x, z) => groundAt(p.x + x * c + z * s, p.z - x * s + z * c) - y;
    if (mark === 'flag') add(g, prismG, cloth, 0, 1.0, 0);
    add(g, mark === 'flag' ? flagged : foxG, painted, 0, 0, 0);
    add(g, plates(p === beacon ? 8 : i, mark === 'stake' ? 0.06 : 0.11, mark === 'stake' ? 0.66 : mark === 'stand' ? 0.86 : 0.74), signs, 0, 0, 0);
    if (mark === 'flag') add(g, desks[p !== beacon || !!FORMAT.marker], painted, -0.45, level(-0.45, 0.1), 0.1);      // one device only at Classic's beacon and the lesson's, the two formats without a `marker`
    if (marker === 'stand' && !VHF) wires.push(lies => { add(g, radials(p, turn, 0.3, 0.1, lies), painted, 0, 0, 0).castShadow = false; });
    if (mark === 'stake') {
      const x = 0.55, z = 0.2;
      add(g, smallG, painted, x, level(x, z), z);
    } else if (!VHF) add(g, wireG, steel, 0.3, 3.6, 0.1).castShadow = false;
    marks.push({ p, parts: g.children.filter(part => part.geometry !== wireG) });
    g.position.set(p.x, y, p.z); g.rotation.y = turn;
    scene.add(g);
  });
}

// ── gates: a banner between two posts across each corridor, at the start line and the finish line ──
{
  const banner = (text, colour) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = colour; ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 64px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 52);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return matte(0xffffff, { map: t });
  };
  // The cloth: a front and a back, so that the lettering reads from both sides, hanging in shallow
  // folds between its two ends and drawn in a little where it is not tied.
  const sheet = new THREE.PlaneGeometry(4.5, 0.8, 24, 2), cloth = mergeGeometries([sheet, sheet.clone().rotateY(Math.PI)]);
  for (let p = cloth.attributes.position, i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), slack = 1 - (x / 2.25) ** 2;
    p.setXYZ(i, x, y - 0.05 * slack + (y < -0.1 ? 0.025 * Math.cos(x * 5.6) * slack : 0), slack * (0.05 * Math.sin(x * 2.9 + 0.6) + 0.02 * Math.sin(x * 7.3 + y * 2)) * (0.9 - y * 0.8) + (i < p.count / 2 ? 0.004 : -0.004));
  }
  cloth.computeVertexNormals();
  const white = new THREE.Color(0xe6e6e6), rope = new THREE.Color(0xb9b29a), peg = new THREE.Color(0x4a3a28);
  // The end of the start corridor (26.9: "clearly marked"; it does not say how): two posts of the same kind in red and white, as wide apart as the line there,
  // and two lengths of the corridors' own tape between them overhead. No banner, as there is nothing to say, and no flag, which would mean a transmitter.
  {
    const { x, z, ux, uz, half } = lines.away, frame = kit(), g = new THREE.Group(), turn = Math.atan2(ux, uz), y0 = groundAt(x, z), red = new THREE.Color(0xc22424);
    frame.frame();
    for (const s of [-1, 1]) {
      const px = s * half, foot = groundAt(x + px * Math.cos(turn), z - px * Math.sin(turn)) - y0;
      frame.put(white, new THREE.CylinderGeometry(0.055, 0.06, 3.3, 8), px, foot + 1.35, 0);
      for (const y of [0.9, 1.7, 2.5]) frame.put(red, new THREE.CylinderGeometry(0.063, 0.065, 0.4, 8, 1, true), px, foot + y, 0);
    }
    add(g, frame.merged()[0][1], painted, 0, 0, 0);
    g.position.set(x, y0, z); g.rotation.y = turn;
    scene.add(g);
  }
  corridors.forEach(({ pts }, i) => {
    const p = i ? pts.at(-1) : pts[0], g = new THREE.Group();
    const a = i ? pts.at(-4) ?? pts[0] : pts[0], b = i ? pts.at(-1) : pts[Math.min(3, pts.length - 1)];   // the way the trail runs through the gate
    const turn = Math.atan2(b.x - a.x, b.z - a.z) + (i ? 0 : Math.PI);      // the lettering faces the runner coming up to it
    const y0 = groundAt(p.x, p.z), ground = (x, z) => groundAt(p.x + x * Math.cos(turn) + z * Math.sin(turn), p.z - x * Math.sin(turn) + z * Math.cos(turn)) - y0;
    const frame = kit();
    frame.frame();
    for (const s of [-1, 1]) {                                 // each post stands on its own ground, tied back by two ropes
      const foot = ground(s * 2.3, 0) - 0.3;
      frame.put(white, new THREE.CylinderGeometry(0.045, 0.05, 3.14 - foot, 8), s * 2.3, (3.14 + foot) / 2, 0);
      for (const y of [2.36, 3.04]) frame.put(rope, new THREE.CylinderGeometry(0.056, 0.056, 0.05, 8, 1, true), s * 2.3, y, 0);
      for (const z of [-1.3, 1.3]) {
        const x = s * 3.15, y = ground(x, z);
        frame.beam(rope, [s * 2.3, 3.02, 0], [x, y + 0.06, z], 0.012);
        frame.beam(peg, [x - s * 0.02, y + 0.14, z * 0.985], [x + s * 0.02, y - 0.1, z * 1.015], 0.035);
      }
    }
    add(g, frame.merged()[0][1], painted, 0, 0, 0);
    add(g, cloth, i ? banner(tr('FINISH'), '#c22424') : banner(tr('START'), '#1d5fb0'), 0, 2.7, 0);
    g.position.set(p.x, y0, p.z);
    g.rotation.y = turn;
    scene.add(g);
  });
}

lap('props');
