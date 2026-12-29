// Things people put in the forest: buildings, hunting stands, log stacks, fences, the course's
// tapes, gates and control flags.
// Boulders are here too.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundAt, cabins, outbuildings, stands, logStacks, boulders, fencePosts, fenceRails, foxes, beacon, corridors, trees, trailEdge, stakes, tapes, lines } from '../world.js';
import { scene, place } from './stage.js';
import { later, rockMap, rockNormal, logMap, logNormal, roofMap, plankMap, logEndMap, oldEndMap, masonryMap, plasterMap, firewoodMap, hayMap, hiveFronts, rubbleMap, tapeMap, treeAtlas, atlasTile, flagMap } from './textures.js';
import { instances } from './instancing.js';
import { dress, UNDERSIDE } from './shading.js';
import { nooks, DIM } from './contact.js';
import { behindBrush } from './brush.js';
import { FORMAT, FORMATS, MENU, MENU_FOXES, VHF, mulberry32, lap } from '../config.js';
import { tr } from '../i18n.js';

// They lie on the ground as it is drawn, which is only made after this file has run (see ahead.js): scene.js then lays them.
const wires = [];
export function layGroundWires(wireGround) { for (const lay of wires.splice(0)) lay(wireGround); }

// Behind the menu stands fox 1 of the format and the band chosen there, one of these. On a course's page there are none, and this does nothing.
const onMenu = [];
export function showMenuFox(format, band) { for (const fox of onMenu) fox.g.visible = fox.format === format && fox.band === band; }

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

// Every shader more holds up the first picture (most of all in Firefox, by some 0.1 s), so things here share one where they can: what has no picture has this white one, what has no bumps has them with no height, and a few more are drawn as copies or from both sides.
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), NONE = new THREE.Vector2();
white.needsUpdate = true;
const matte = (color, extra) => new THREE.MeshLambertMaterial({ color, map: white, ...extra });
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
  if (material.isMeshStandardMaterial && !material.normalMap) Object.assign(material, { normalMap: white, normalScale: NONE });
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
  let house = [0, 0, 0, 0], endwise = false;
  const lay = (mat, geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo, corners = g.attributes.position.count, own = new Float32Array(corners * 4);
    g.applyMatrix4(m4);
    const at = g.attributes.position.clone();
    if (endwise) for (let i = 0; i < corners; i++) at.setXYZ(i, at.getZ(i), at.getY(i), at.getX(i));
    g.setAttribute('at', at);
    if (mat !== glass) for (let i = 0; i < corners; i++) own.set(house, i * 4);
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
    // and `under` a roof (`house` in shelter()), whose ridge runs along x, or from front to back (`ridgeways`)
    frame(x = 0, y = 0, z = 0, turn = 0, under = [0, 0, 0, 0], ridgeways = false) { house = under; endwise = ridgeways; base.compose(v3.set(x, y, z), q4.setFromEuler(euler.set(0, turn, 0)), ONE); },
    put(mat, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
      m4.compose(v3.set(x, y, z), q4.setFromEuler(euler.set(rx, ry, rz)), ONE);
      lay(mat, geo);
    },
    beam(mat, a, b, thick) {                       // a square timber from a to b
      const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = dir.length();
      m4.compose(v3.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q4.setFromUnitVectors(UP, dir.normalize()), ONE);
      lay(mat, box(thick, len, thick, 1.4));
    },
    board(mat, a, b, thick, high) {                // a board on edge from a to b
      const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = dir.length(), side = new THREE.Vector3().crossVectors(dir.normalize(), UP).normalize();
      m4.makeBasis(side, dir, new THREE.Vector3().crossVectors(side, dir)).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      lay(mat, box(thick, len, high, 1.4));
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
const glass = shelter(new THREE.MeshStandardMaterial({ color: 0x1b2730, map: white, roughness: 0.08, metalness: 0.2 }));      // (its `house` is all noughts, see lay())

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

// ── for the larger ones: parts of any outline ──
// What only a few courses have is painted when the first of them asks for it.
const once = make => { let made; return () => made ??= make(); };
const hives = once(() => shelter(new THREE.MeshStandardMaterial({ map: hiveFronts(), color: 0xd6d6d6, roughness: 0.7 })));
const rubble = once(() => shelter(new THREE.MeshStandardMaterial({ map: rubbleMap(), normalMap: rockNormal, roughness: 0.95 })));
const lime = shelter(new THREE.MeshStandardMaterial({ map: plasterMap, roughness: 0.95 }));      // whitewash
const gold = new THREE.Color(0xc9982a), red = new THREE.Color(0xa02c22);
const OPEN = [40, 0, 99, 0];                       // for shelter(): no eaves near by, only the shade at the foot
// Triangles with their corners one after the other, `at` three numbers each and `uv` two, each face lit flat.
function facets(at, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
// A flat piece of roof or wall between corners given in turn, seen from outside against the clock (a roof's may be in either order), `thick` to the inside: none is only the outer face.
// Its picture repeats every `per` metres and stands upright on the slope, as shingles lie.
function sheet(k, mat, corners, thick = 0, per = 1.9) {
  const P = corners.map(c => new THREE.Vector3(...c)), n = new THREE.Vector3().crossVectors(P[1].clone().sub(P[0]), P[2].clone().sub(P[0])).normalize();
  if (n.y < -1e-3) { P.reverse(); n.negate(); }
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y);
  if (up.lengthSq() < 1e-6) up.set(0, 0, -1);
  const right = new THREE.Vector3().crossVectors(up.normalize(), n), at = [], uv = [];
  const corner = (p, u, v) => { at.push(p.x, p.y, p.z); uv.push(u / per, v / per); };
  const flat = (a, b, c) => { for (const p of [a, b, c]) corner(p, p.dot(right), p.dot(up)); };
  for (let i = 2; i < P.length; i++) flat(P[0], P[i - 1], P[i]);
  if (thick) {
    const low = P.map(p => p.clone().addScaledVector(n, -thick));
    for (let i = 2; i < P.length; i++) flat(low[0], low[i], low[i - 1]);
    P.forEach((a, i) => {
      const j = (i + 1) % P.length, b = P[j], long = a.distanceTo(b);
      corner(low[i], 0, 0); corner(low[j], long, 0); corner(b, long, thick); corner(low[i], 0, 0); corner(b, long, thick); corner(a, 0, thick);
    });
  }
  k.put(mat, facets(at, uv));
}
// Upright walls round an outline of [x, z] corners (against the clock, seen from above), from y0 to y1. The picture runs `share` of its height up them, or repeats every `per` metres.
function wallsRound(k, mat, outline, y0, y1, per, share) {
  const at = [], uv = [];
  let u = 0;
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length], v = u + Math.hypot(bx - ax, bz - az), [low, high] = share ?? [y0 / per, y1 / per];
    at.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
    uv.push(u / per, low, v / per, low, v / per, high, u / per, low, v / per, high, u / per, high);
    u = v;
  });
  k.put(mat, facets(at, uv));
}
// A board or a slab cut to an outline of [x, y] corners, with holes; its front looks along z.
function cut(outline, thick, per = 1.4, holes = []) {
  const shape = new THREE.Shape(outline.map(p => new THREE.Vector2(...p)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(p => new THREE.Vector2(...p))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / per, uv.getY(i) / per);
  return g;
}
// The outline of a round-arched opening w wide and h high, from its right foot over the top to its left; and the frame round one, `t` wide.
const arch = (w, h, x = 0, y = 0, parts = 8) => [[x + w / 2, y], ...Array.from({ length: parts + 1 }, (_, i) => [x + Math.cos(i / parts * Math.PI) * w / 2, y + h - w / 2 + Math.sin(i / parts * Math.PI) * w / 2]), [x - w / 2, y]];
const archFrame = (w, h, t, thick, per) => cut([...arch(w + 2 * t, h + t), ...arch(w, h).reverse()], thick, per);
// A round-arched window with its sill at y in a wall that looks along `turn`, whose face is at (x, z).
function archWindow(k, x, y, z, turn, w, h) {
  const sin = Math.sin(turn), cos = Math.cos(turn), put = (mat, geo, out, up = 0) => k.put(mat, geo, x + sin * out, y + up, z + cos * out, turn);
  put(glass, new THREE.ShapeGeometry(new THREE.Shape(arch(w, h).map(p => new THREE.Vector2(...p)))), 0.015);
  put(pale, archFrame(w, h, 0.13, 0.1), 0.02);
  put(iron, box(0.035, h - 0.02, 0.03), 0.03, h / 2);
  for (let up = 0.36; up < h - 0.2; up += 0.36) put(iron, box(w, 0.03, 0.03), 0.03, up);
  put(pale, box(w + 0.42, 0.09, 0.2), 0.06, -0.045);
}
// A curved timber from a to b in short straight pieces, bent by `bend` metres towards `to`.
function bow(k, mat, a, b, to, bend, thick, parts = 3) {
  const at = t => a.map((v, i) => v + (b[i] - v) * t + to[i] * bend * 4 * t * (1 - t));
  for (let i = 0; i < parts; i++) k.beam(mat, at(i / parts), at((i + 1.06) / parts), thick);
}
// A swath of hay hung over a lat that runs along x through the middle: thickest half-way down, its lower edge ragged.
const SWATH = [[0, 0.07], [0.12, 0], [0.2, -0.4], [0.24, -0.8], [0.13, -1.05], [-0.13, -1], [-0.24, -0.78], [-0.2, -0.4], [-0.12, 0], [0, 0.07]];      // z in metres, y as a share of how far it hangs
function swath(long, drop, own) {
  const RINGS = 6, at = [], normal = [], uv = [], index = [], shift = own() * 3;
  for (let i = 0; i < RINGS; i++) {
    const end = i === 0 || i === RINGS - 1, f = i / (RINGS - 1), x = (f - 0.5) * long + (own() - 0.5) * (end ? 0.08 : 0.14), fat = end ? 0.6 : 0.8 + own() * 0.4, hang = drop * (end ? 0.8 : 0.82 + own() * 0.32);
    SWATH.forEach(([z, y], j) => {
      at.push(end ? x + (own() - 0.5) * 0.14 : x, y > 0 ? y : y * hang, z * fat); uv.push(x / 1.1 + shift, y * drop / 1.1 + shift);
      v3.set(end ? (f - 0.5) * 1.4 : 0, 0.9 + 1.9 * y, z * 6).normalize(); normal.push(v3.x, v3.y, v3.z);
    });
  }
  const n = SWATH.length;
  for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; index.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); }
  for (let j = 1; j < n - 2; j++) index.push(0, j + 1, j, (RINGS - 1) * n, (RINGS - 1) * n + j, (RINGS - 1) * n + j + 1);
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// ── a ruin's walls ──
// Where the faces of single stones are in the rubble's picture, and its two walls: how high each begins in it, 1.5 m of 4.
const BARE = [0, 1], LICHEN = 2, MOSS = 3, WALL = { bare: 0.25, moss: 0.625 };
const face = (which, a, b) => [(which + 0.5 + Math.max(-0.46, Math.min(0.46, a))) / 4, 0.125 + Math.max(-0.115, Math.min(0.115, b / 4))];       // a and b in metres from the middle of the stone's face
// A squared field stone, w x h x d, no two alike, its edges broken off; only a `whole` one has an underside. `moss` is on what looks up.
function fieldStone(w, h, d, own, moss, whole) {
  const half = [w / 2, h / 2, d / 2], cutOff = 0.2 + own() * 0.14, corners = [], bare = own() < 0.3 ? LICHEN : BARE[Math.floor(own() * 2)], at = [], uv = [], normal = [];
  for (let i = 0; i < 8; i++) {
    const sign = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1], off = sign.map((_, a) => (own() - 0.65) * 0.42 * half[a]);
    corners.push([0, 1, 2].map(axis => sign.map((s, a) => s * (half[a] * (a === axis ? 1 : 1 - cutOff) + off[a]))));
  }
  const lay = points => {
    const [a, b, c] = points, n = new THREE.Vector3(...b).sub(v3.set(...a)).cross(new THREE.Vector3(...c).sub(v3.set(...a))).normalize(), mid = [0, 1, 2].map(i => points.reduce((sum, p) => sum + p[i], 0) / points.length);
    if (n.x * mid[0] + n.y * mid[1] + n.z * mid[2] < 0) { points.reverse(); n.negate(); }
    if (n.y < -0.5 && !whole) return;
    const which = moss && n.y > 0.45 ? MOSS : bare, [p, q] = Math.abs(n.y) > 0.6 ? [0, 2] : Math.abs(n.x) > Math.abs(n.z) ? [2, 1] : [0, 1];
    for (let i = 2; i < points.length; i++) for (const c of [points[0], points[i - 1], points[i]]) {
      at.push(...c); uv.push(...face(which, c[p], c[q]));
      const r = Math.hypot(...c); v3.set(c[0] / r + n.x * 1.5, c[1] / r + n.y * 1.5, c[2] / r + n.z * 1.5).normalize(); normal.push(v3.x, v3.y, v3.z);        // rounded, but not to a ball
    }
  };
  for (let axis = 0; axis < 3; axis++) {
    const [b, c] = [0, 1, 2].filter(a => a !== axis), A = 1 << axis, B = 1 << b, C = 1 << c;
    for (const s of [0, A]) lay([s, s | B, s | B | C, s | C].map(i => corners[i][axis]));
    for (const t of [0, B, C, B | C]) lay([corners[t][b], corners[t][c], corners[t | A][c], corners[t | A][b]]);
  }
  for (const three of corners) lay([...three]);
  const g = facets(at, uv);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}
// A wall broken off at the top, along x from 0 to `long`, laid in the frame it is in. `high(u)` is how high about it stands at u metres along; `hole` a window [from, to, foot, top].
// It is made of upright strips a stone wide, each broken off at a height of its own, with stones loose on top. `mossy` says on which side (front, back) moss grows.
const ROW = 0.375;                                 // metres: a quarter of the picture's height, so that no strip runs over its edge
function brokenWall(k, long, thick, high, own, mossy, hole) {
  const n = Math.max(3, Math.round(long / 0.36)), edge = [...Array(n + 1)].map((_, i) => i / n * long + (i && i < n ? (own() - 0.5) * 0.14 : 0));
  const strips = [...Array(n)].map((_, i) => {
    const mid = (edge[i] + edge[i + 1]) / 2, off = (own() - 0.5) * 0.26, tilt = (own() - 0.5) * 0.2, tops = [high(edge[i]) + off + tilt, high(edge[i + 1]) + off - tilt].map(y => Math.max(0.2, y));
    const spans = [[-1.125, -1.125, ...tops]];     // each: its foot at the left and the right, its top at the left and the right
    if (hole && mid > hole[0] && mid < hole[1]) spans.splice(0, 1, [-1.125, -1.125, hole[2], hole[2]], [hole[3], hole[3], ...tops]);
    return spans;
  });
  const at = [], uv = [], bulge = (u, y) => 0.03 * Math.sin(u * 2.3 + y * 1.7) + 0.022 * Math.sin(u * 5.1 - y * 3.9);       // no wall of field stones is flat
  const corner = (u, y, s, a, b) => { at.push(u, y, s * thick / 2 + bulge(u + s, y)); uv.push(a, b); };
  const quad = (a, b, c, d) => { for (const p of [a, b, c, a, c, d]) corner(...p); };
  const under = (list, line) => list.flatMap((p, i) => {         // what of an outline of [u, y] corners lies under a slanting line
    const q = list[(i + 1) % list.length], a = line(p[0]) - p[1], b = line(q[0]) - q[1];
    return [...(a >= 0 ? [p] : []), ...(a >= 0 !== b >= 0 ? [[p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]] : [])];
  });
  const inPicture = (y, row, from) => from + 0.001 + (((row % 4) + 4) % 4 + (y - row * ROW) / ROW) / 4 * 0.373;      // 0.001: a pixel, so that nothing of what lies beside it shows
  strips.forEach((spans, i) => {
    const [l, r] = [edge[i], edge[i + 1]], next = strips[i + 1] ?? [], before = strips[i - 1] ?? [];
    for (const [fl, fr, tl, tr] of spans) {
      for (let row = Math.floor(fl / ROW + 0.01); row * ROW < Math.max(tl, tr) - 0.01; row = Math.max(0, row + 1)) {
        const y0 = Math.max(row * ROW, fl), y1 = Math.max(0, (row + 1) * ROW), piece = under([[l, y0], [r, y0], [r, y1], [l, y1]], u => tl + (tr - tl) * (u - l) / (r - l));
        for (const [s, where] of [[1, mossy[0]], [-1, mossy[1]]]) for (let q = 2; q < piece.length; q++)
          for (const [u, y] of s > 0 ? [piece[0], piece[q - 1], piece[q]] : [piece[0], piece[q], piece[q - 1]]) corner(u, y, s, u / 4 + (s > 0 ? 0 : 0.43), inPicture(y, row, where ? WALL.moss : WALL.bare));
      }
      const top = tl === hole?.[2] ? LICHEN : MOSS;      // a window's foot, or the open top
      const f = (u, y, s) => [u, y, s, ...face(top, u - (l + r) / 2, s * thick / 2)];
      quad(f(l, tl, 1), f(r, tr, 1), f(r, tr, -1), f(l, tl, -1));
      if (fl > 0) { const g = (u, y, s) => [u, y, s, ...face(0, u - (l + r) / 2, s * thick / 2)]; quad(g(l, fl, -1), g(r, fr, -1), g(r, fr, 1), g(l, fl, 1)); }      // over a window
    }
    // the ends of a strip, where its neighbour does not cover them
    for (const [u, side, other, s] of [[r, spans.map(q => [q[1], q[3]]), next.map(q => [q[0], q[2]]), 1], [l, spans.map(q => [q[0], q[2]]), before.map(q => [q[1], q[3]]), -1]]) {
      const cuts = [...side.flat(), ...other.flat(), ...Array.from({ length: 14 }, (_, q) => (q - 3) * ROW)].sort((a, b) => a - b), inside = (list, y) => list.some(([a, b]) => y > a && y < b);
      for (let q = 1; q < cuts.length; q++) {
        const [y0, y1] = [cuts[q - 1], cuts[q]], mid = (y0 + y1) / 2;
        if (y1 - y0 < 1e-4 || !inside(side, mid) || inside(other, mid)) continue;
        const row = Math.floor(mid / ROW), v = y => inPicture(y, row, WALL.bare), a = [u, y0, s, 0.1, v(y0)], b = [u, y0, -s, 0.1 + thick / 4, v(y0)];
        quad(a, b, [u, y1, -s, 0.1 + thick / 4, v(y1)], [u, y1, s, 0.1, v(y1)]);
      }
    }
  });
  k.put(rubble(), facets(at, uv));
  strips.forEach((spans, i) => {                   // loose stones along the top, so that it does not end in steps
    const [, , tl, tr] = spans.at(-1), wide = edge[i + 1] - edge[i], y = (tl + tr) / 2;
    if (own() < 0.36) return;
    const h = 0.14 + own() * 0.2;
    k.put(rubble(), fieldStone(wide * (0.85 + own() * 0.5), h, thick * (0.55 + own() * 0.4), own, own() < 0.75, true), (edge[i] + edge[i + 1]) / 2 + (own() - 0.5) * 0.1, y + h * 0.08, (own() - 0.5) * 0.1, (own() - 0.5) * 0.7, 0, Math.atan2(tr - tl, wide) * 0.6 + (own() - 0.5) * 0.24);
  });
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
  // a double hayrack (toplar): two racks of lats hung with hay under one roof, a cart's way between them, a boarded loft over it whose gables are
  // carved, and small hips at the ridge's ends that keep the rain off them. The way is clear up to 2.6 m.
  hayrack(k) {
    const own = mulberry32(1936), HALF = 2.75, POSTS = [-3.85, -1.28, 1.28, 3.85], RISE = 1.09, top = x => 7.86 - RISE * Math.abs(x);       // top: the upper side of the roof
    for (const s of [-1, 1]) {
      const x = s * HALF;
      for (const z of POSTS) {
        k.put(stone, box(0.5, 1.7, 0.5, 2), x, -0.43, z); k.put(planks, box(0.26, 4.1, 0.26, 1.4), x, 2.45, z);
        bow(k, timber, [s * 2.64, 2.66, z], [s * 1.35, 3.42, z], [-s * 0.5, 0.86, 0], -0.13, 0.17);                                          // the curved braces under each tie beam
      }
      k.board(planks, [x, 4.6, -4.8], [x, 4.6, 4.8], 0.24, 0.24);                                                                           // the plate the rafters stand on
      for (const e of [-1, 1]) { bow(k, timber, [x, 3.5, e * 3.9], [x, 4.52, e * 4.72], [0, 0.6, -e * 0.8], -0.1, 0.13); bow(k, timber, [x, 3.55, e * 3.74], [x, 4.52, e * 2.7], [0, 0.6, e * 0.8], -0.1, 0.13); }
      for (let i = 0; i < 9; i++) k.board(planks, [x, 0.72 + i * 0.44, -4.15], [x, 0.72 + i * 0.44, 4.15], 0.08, 0.1);
    }
    for (const z of POSTS) k.board(planks, [-3.05, 3.52, z], [3.05, 3.52, z], 0.2, 0.2);
    k.put(planks, box(5.3, 0.08, 8.1, 1.4), 0, 3.66, 0);
    // hay, by the bay: from which lat to which it hangs; the other lats are bare
    for (const [s, bays] of [[1, [[1, 8], [4, 8], [7, 8]]], [-1, [[1, 4], [1, 8], [5, 8]]]]) bays.forEach(([from, to], b) => {
      for (let i = from; i <= to; i++) k.put(straw, swath(2.27 - own() * 0.12, 0.6, own), s * HALF, 0.72 + i * 0.44, (POSTS[b] + POSTS[b + 1]) / 2 + (own() - 0.5) * 0.06, Math.PI / 2);
    });
    const heap = new THREE.IcosahedronGeometry(1, 2), at = heap.attributes.position, uv = heap.attributes.uv;                               // and the loft is full of it
    for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i), lump = 1 + 0.07 * Math.sin(x * 9 + z * 5) + 0.06 * Math.sin(z * 11 - y * 7); at.setXYZ(i, x * 2.35 * lump, Math.max(0, y) * 1.7 * lump, z * 3.75); uv.setXY(i, x * 2.4 + z, y * 1.6 + z * 1.3); }
    k.frame(0, 0, 0, 0, [4.7, 1.09, 2.88, -1], true); k.put(straw, heap, 0, 3.7, 0); k.frame(0, 0, 0, 0, ROOFED.hayrack, true);                 // darker the further in
    // the gables: crosses between two rails, and over them boards with pointed feet, an arched hatch and hearts sawn out of them
    const feet = [], N = 20;
    for (let i = 0; i <= N; i++) { const x = -2.42 + i * 4.84 / N; feet.push([x, 5.02]); if (i < N) feet.push([x + 2.42 / N, 4.88]); }
    const heart = (x, y, r) => [[0, -1.1], [0.95, 0.05], [0.9, 0.62], [0.5, 0.85], [0, 0.45], [-0.5, 0.85], [-0.9, 0.62], [-0.95, 0.05]].map(([a, b]) => [x + a * r, y + b * r]);
    const boards = [...feet, [0.27, 7.35], [-0.27, 7.35]], holes = [arch(0.8, 1.05, 0, 5.35), heart(-1.05, 5.6, 0.17), heart(1.05, 5.6, 0.17), heart(0, 6.78, 0.13)];
    for (const e of [-1, 1]) {
      const z = e * 3.86;
      k.put(planks, cut(boards, 0.05, 1.4, holes), 0, 0, e * 3.99);
      for (const y of [3.84, 4.86]) k.board(timber, [-2.62, y, z], [2.62, y, z], 0.14, 0.14);
      for (const x of [-1.31, 0, 1.31]) k.put(timber, box(0.13, 1, 0.13, 1.4), x, 4.35, z);
      for (let b = 0; b < 4; b++) for (const s of [-1, 1]) k.beam(timber, [(b - 1.5) * 1.31 - s * 0.6, 3.92, z + s * 0.03], [(b - 1.5) * 1.31 + s * 0.6, 4.78, z + s * 0.03], 0.09);
    }
    // the roof
    const E = 5, IN = 3.75, xe = 3.8, xh = 1.35;
    for (const s of [-1, 1]) {
      sheet(k, shingles, [[s * xe, top(xe), -E], [s * xe, top(xe), E], [s * xh, top(xh), E], [0, top(0), IN], [0, top(0), -IN], [s * xh, top(xh), -E]], 0.14);
      sheet(k, shingles, [[-xh, top(xh), s * E], [xh, top(xh), s * E], [0, top(0), s * IN]], 0.14);
      for (const e of [-1, 1]) k.board(dark, [s * xe, top(xe) - 0.1, e * (E + 0.03)], [s * xh, top(xh) - 0.1, e * (E + 0.03)], 0.05, 0.26);
    }
    k.board(dark, [0, top(0) + 0.03, -IN - 0.1], [0, top(0) + 0.03, IN + 0.1], 0.26, 0.1);
  },
  // a village church: a whitewashed nave with a three-sided end, and before it the bell tower with the door, sound openings and a slender spire
  church(k) {
    const nave = [[-3, 2.8], [3, 2.8], [3, -4.4], [1.5, -6], [-1.5, -6], [-3, -4.4]], wider = o => nave.map(([x, z]) => [x * (1 + o / 3), z < 0 ? z - o * (z < -5 ? 1 : 0.45) : z]);
    const EAVES = 4.6, SLOPE = 1.2, RIDGE = EAVES + 3 * SLOPE + 0.2, end = -3;
    wallsRound(k, stone, wider(0.12), -1.5, 0.5, 2);
    sheet(k, stone, wider(0.12).map(([x, z]) => [x, 0.5, z]), 0, 2);
    wallsRound(k, lime, nave, 0.45, EAVES, 5, [0.02, 0.99]);
    wallsRound(k, pale, wider(0.09), EAVES - 0.42, EAVES - 0.12, 2); sheet(k, pale, wider(0.09).map(([x, z]) => [x, EAVES - 0.12, z]));
    sheet(k, lime, [[-3, EAVES, 2.8], [3, EAVES, 2.8], [0, EAVES + 3 * SLOPE, 2.8]], 0, 5);
    const xe = 3.42, ye = RIDGE - xe * SLOPE, e1 = -4.57, e2 = [1.67, -6.42], front = 3.05, peak = [0, RIDGE, end];
    for (const s of [-1, 1]) {
      sheet(k, shingles, [[s * xe, ye, front], [0, RIDGE, front], peak, [s * xe, ye, e1]], 0.14);
      sheet(k, shingles, [[s * xe, ye, e1], [s * e2[0], ye, e2[1]], peak], 0.14);
      k.board(dark, [s * xe, ye - 0.08, front + 0.03], [0, RIDGE - 0.08, front + 0.03], 0.05, 0.24);
      for (const z of [1.3, -1.1, -3.4]) archWindow(k, s * 3, 1.95, z, s * Math.PI / 2, 0.72, 1.6);
      archWindow(k, s * 2.25, 1.95, -5.2, s * Math.atan2(0.73, -0.684), 0.6, 1.45);
    }
    sheet(k, shingles, [[-e2[0], ye, e2[1]], [e2[0], ye, e2[1]], peak], 0.14);
    k.board(dark, [0, RIDGE + 0.03, front], [0, RIDGE + 0.03, end], 0.26, 0.1);

    const T = 1.6, TOP = 10.4, square = r => [[-r, r], [r, r], [r, -r], [-r, -r]], ring = (mat, r, y0, y1) => { wallsRound(k, mat, square(r), y0, y1, 2); sheet(k, mat, square(r).map(([x, z]) => [x, y1, z])); };
    for (let side = 0; side < 4; side++) {         // the tower, one side after the other
      const turn = side * Math.PI / 2;
      k.frame(0, 0, 4.4, turn, [TOP, 0, T, 0]);
      const wall = (y0, y1, v0, v1) => k.put(lime, facets([-T, y0, T, T, y0, T, T, y1, T, -T, y0, T, T, y1, T, -T, y1, T], [0, v0, 0.64, v0, 0.64, v1, 0, v0, 0.64, v1, 0, v1].map((v, i) => i % 2 ? v : v + side * 0.27)));
      wall(0.45, 2.6, 0.02, 0.45); wall(2.6, TOP, 0.45, 0.99);
      // a sound opening with its louvres, and below it a slit
      k.put(soot, new THREE.ShapeGeometry(new THREE.Shape(arch(0.95, 1.75).map(p => new THREE.Vector2(...p)))), 0, 7.95, T + 0.012);
      k.put(pale, archFrame(0.95, 1.75, 0.14, 0.12), 0, 7.95, T + 0.02);
      for (let i = 0; i < 6; i++) k.put(dark, box(i === 5 ? 0.76 : 0.95, 0.035, 0.17), 0, 8.06 + i * 0.27, T + 0.03, 0, 0.75);
      k.put(pale, box(1.35, 0.09, 0.24), 0, 7.9, T + 0.07);
      if (side !== 2) archWindow(k, 0, 5.45, T, 0, 0.36, 0.95);
      // the spire: from the square to eight sides, and up to a point
      k.frame(0, 0, 4.4, turn);
      const R = 1.98, Y = TOP + 0.1, r = 0.86, y = 12, o = r * 0.4142, tip = [0, 16.1, 0];
      sheet(k, shingles, [[-R, Y, R], [R, Y, R], [o, y, r], [-o, y, r]]);
      sheet(k, shingles, [[R, Y, R], [r, y, o], [o, y, r]]);
      sheet(k, shingles, [[-o, y, r], [o, y, r], tip]);
      sheet(k, shingles, [[o, y, r], [r, y, o], tip]);
      k.put(dark, box(2 * R, 0.1, 0.1), 0, Y, R - 0.05);
    }
    k.frame(0, 0, 4.4, 0, [TOP, 0, T, 0]);
    ring(stone, T + 0.12, -1.5, 0.5);
    ring(pale, T + 0.08, 4.95, 5.1); ring(pale, T + 0.08, 7.3, 7.45);
    ring(pale, T + 0.12, TOP - 0.34, TOP - 0.16); ring(pale, T + 0.26, TOP - 0.16, TOP + 0.08);
    k.put(gold, new THREE.SphereGeometry(0.21, 12, 8), 0, 16.18, 0);
    k.put(gold, box(0.07, 1.05, 0.07), 0, 16.85, 0); k.put(gold, box(0.62, 0.07, 0.07), 0, 17.02, 0);
    // the door
    k.put(stone, archFrame(1.3, 2.45, 0.24, 0.3, 2), 0, 0.14, T + 0.03);
    k.put(timber, cut(arch(1.32, 2.46), 0.08), 0, 0.14, T + 0.05);
    for (const y of [0.6, 1.75]) k.put(iron, box(1.22, 0.07, 0.03), 0, y, T + 0.1);
    k.put(iron, box(0.02, 2.4, 0.03), 0, 1.36, T + 0.08); k.put(iron, box(0.05, 0.18, 0.08), 0.12, 1.2, T + 0.12);
    k.put(stone, box(2.1, 1.1, 0.5, 2), 0, -0.41, T + 0.2);
  },
  // a lookout tower: four legs that lean in, braced on each side of every storey but the lowest, where you walk through; stairs that go to and fro
  // inside, and a railed platform under a small roof. A gate shuts the stairs, for nobody can climb them.
  // It is 25 m high, to stand out over the woods round it: with 19 m it was seen from half as much of the open land 150 to 350 m away.
  tower(k) {
    const FLOORS = [3.4, 6.3, 9.2, 12.1, 15, 17.9, 20.8], TOP = FLOORS.at(-1), at = y => 2.25 - 0.0325 * y, RUN = 0.95, LANE = 0.42;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.put(stone, box(0.62, 1.5, 0.62, 2), sx * 2.25, -0.53, sz * 2.25);
      k.beam(planks, [sx * at(0), 0, sz * at(0)], [sx * at(TOP), TOP, sz * at(TOP)], 0.32);
      k.put(timber, box(0.17, 2.5, 0.17, 1.4), sx * 2.02, TOP + 1.25, sz * 2.02);
    }
    // on each side, given by a direction along it (a) and one out of it: a tie under every floor and two crossed braces between two of them
    for (const turn of [0, 1, 2, 3]) {
      k.frame(0, 0, 0, turn * Math.PI / 2, OPEN);
      FLOORS.forEach((y, i) => {
        const r = at(y - 0.15);
        k.beam(planks, [-r - 0.2, y - 0.16, r], [r + 0.2, y - 0.16, r], 0.2);
        if (!i) { for (const s of [-1, 1]) k.beam(planks, [s * at(2), 2, at(2)], [s * (at(3.2) - 1.25), 3.2, at(3.2)], 0.15); return; }
        const low = FLOORS[i - 1], a = at(low + 0.1), b = at(y - 0.3);
        for (const s of [-1, 1]) k.beam(planks, [-s * a, low + 0.1, a + s * 0.07], [s * b, y - 0.3, b + s * 0.07], 0.13);
      });
      k.put(planks, box(4.5, 0.72, 0.05, 1.4), 0, TOP + 0.5, 2.18);                                                                              // the railing: boards, and a rail over them
      k.board(timber, [-2.25, TOP + 1.12, 2.18], [2.25, TOP + 1.12, 2.18], 0.14, 0.1);
      for (const x of [-0.75, 0.75]) k.put(timber, box(0.12, 1.1, 0.12, 1.4), x, TOP + 0.55, 2.12);
      k.beam(timber, [-1.45, TOP + 2.32, 2.02], [-2.02, TOP + 1.7, 2.02], 0.1); k.beam(timber, [1.45, TOP + 2.32, 2.02], [2.02, TOP + 1.7, 2.02], 0.1);
      k.board(timber, [-2.15, TOP + 2.42, 2.02], [2.15, TOP + 2.42, 2.02], 0.16, 0.16);
      k.beam(timber, [0, TOP - 1.04, at(TOP - 1)], [0, TOP - 0.14, 2.1], 0.14);
      sheet(k, shingles, [[-2.72, TOP + 2.32, 2.72], [2.72, TOP + 2.32, 2.72], [0, TOP + 4, 0]], 0.1);
      k.board(dark, [-2.74, TOP + 2.27, 2.74], [2.74, TOP + 2.27, 2.74], 0.05, 0.16);
    }
    k.frame(0, 0, 0, 0, OPEN);
    k.put(dark, box(0.12, 0.6, 0.12), 0, TOP + 4.05, 0);
    for (const s of [-1, 1]) k.board(timber, [s * 1.5, TOP - 0.14, -2.2], [s * 1.5, TOP - 0.14, 2.2], 0.18, 0.2);
    // the platform, open where the stairs come up; seen from behind the gate they go up away from you first
    const hole = { x0: -LANE - 0.42, x1: 0, z0: -RUN, z1: 0.55 }, deck = (x0, x1, z0, z1) => k.put(planks, box(x1 - x0, 0.08, z1 - z0, 1.4), (x0 + x1) / 2, TOP, (z0 + z1) / 2);
    deck(-2.25, hole.x0, -2.25, 2.25); deck(hole.x1, 2.25, -2.25, 2.25); deck(hole.x0, hole.x1, -2.25, hole.z0); deck(hole.x0, hole.x1, hole.z1, 2.25);
    let from = 0.1, z0 = RUN + 0.35;
    FLOORS.forEach((y, i) => {
      const s = i % 2 ? 1 : -1, x = s * LANE, z1 = s * RUN, steps = Math.round((y - from) / 0.27);
      for (const e of [-1, 1]) {
        k.board(timber, [x + e * 0.38, from, z0], [x + e * 0.38, y - 0.05, z1], 0.06, 0.24);
        k.beam(timber, [x + e * 0.38, from + 1, z0], [x + e * 0.38, y + 0.95, z1], 0.06);
        for (const f of [0.02, 0.5, 0.98]) k.put(timber, box(0.06, 1, 0.06), x + e * 0.38, from + (y - from) * f + 0.48, z0 + (z1 - z0) * f);
      }
      for (let n = 1; n < steps; n++) k.put(planks, box(0.72, 0.045, 0.25, 1.4), x, from + (y - from) * n / steps, z0 + (z1 - z0) * n / steps);
      if (y < TOP) {                                // the landing at its head, where the next one starts
        const out = at(y) - 0.05, w = at(y) - 0.1;
        k.put(planks, box(2 * w, 0.07, out - RUN + 0.15, 1.4), 0, y, s * (out + RUN - 0.15) / 2);
        k.put(timber, box(2 * w, 0.14, 0.12), 0, y - 0.1, s * (RUN - 0.06));
        for (const up of [0.55, 1.02]) k.put(timber, box(2 * w, 0.07, 0.06), 0, y + up, s * at(y + up));
      }
      from = y; z0 = z1;
    });
    k.put(stone, box(1.1, 1, 0.6, 2), -LANE, -0.4, RUN + 0.42);
    // the gate, with a notice on it
    const g = RUN + 0.42;
    for (const s of [-1, 1]) k.put(timber, box(0.12, 1.75, 0.12, 1.4), -LANE + s * 0.46, 0.85, g);
    for (let i = 0; i < 6; i++) k.put(planks, box(0.115, 1.35, 0.03, 1.4), -LANE - 0.33 + i * 0.132, 0.88, g + 0.03);
    for (const y of [0.45, 1.3]) k.put(timber, box(0.8, 0.09, 0.05), -LANE, y, g);
    k.put(pale, box(0.42, 0.3, 0.02), -LANE, 1.12, g + 0.06); k.put(red, box(0.32, 0.06, 0.02), -LANE, 1.12, g + 0.07);
  },
  // a bee house (čebelnjak): a wooden hut whose front is three rows of painted hives, its roof drawn far over them
  beehouse(k) {
    const W = 4.5, top = z => z > -0.2 ? 3.42 - 0.6 * (z + 0.2) : 3.42 + 0.95 * (z + 0.2);
    k.put(stone, box(4.6, 1.4, 2.2, 2), 0, -0.26, 0);
    k.frame(0, 0.2, 0, 0, ROOFED.beehouse);        // high enough for you to pass under its eaves, also where the ground rises before it
    k.put(planks, box(W, 2.2, 0.06, 1.4), 0, 1.32, -1);
    for (const s of [-1, 1]) {
      sheet(k, planks, (s > 0 ? [1.02, -1.02] : [-1.02, 1.02]).map(z => [s * W / 2, 0.22, z]).concat((s > 0 ? [-1.02, -0.2, 1.02] : [1.02, -0.2, -1.02]).map(z => [s * W / 2, top(z) - 0.12, z])), 0.06, 1.4);
      for (const z of [-1, 1.02]) k.put(timber, box(0.16, top(z) - 0.32, 0.16, 1.4), s * (W / 2 - 0.05), (top(z) + 0.1) / 2, z);
      k.beam(timber, [s * (W / 2 - 0.02), 1.55, 1.06], [s * (W / 2 - 0.02), top(1.75) - 0.24, 1.75], 0.09);                                            // struts under the long eaves
      k.beam(timber, [s * (W / 2 - 0.02), top(0.9) - 0.19, 0.9], [s * (W / 2 - 0.02), top(2) - 0.19, 2], 0.1);
    }
    // the side door, and a window at the back
    k.put(timber, box(0.06, 1.8, 0.85, 1.4), W / 2 + 0.03, 1.15, -0.35); for (const y of [0.55, 1.75]) k.put(dark, box(0.05, 0.1, 0.78), W / 2 + 0.06, y, -0.35);
    for (const z of [-0.81, 0.11]) k.put(pale, box(0.08, 1.95, 0.08), W / 2 + 0.03, 1.2, z); k.put(pale, box(0.08, 0.08, 1), W / 2 + 0.03, 2.1, -0.35); k.put(iron, box(0.09, 0.14, 0.04), W / 2 + 0.06, 1.15, -0.02);
    windowAt(k, -0.6, 1.5, -1.02, Math.PI);
    // the front: a sill, the hives, a carved board over them
    k.board(timber, [-W / 2, 0.33, 1], [W / 2, 0.33, 1], 0.2, 0.16);
    k.put(planks, box(W - 0.1, 2.35, 0.05, 1.4), 0, 1.36, 0.93);
    const flaps = [0xc23a28, 0xe4b322, 0x3167ad, 0xece4cd, 0x3f8048].map(c => new THREE.Color(c));
    for (let n = 0; n < 30; n++) {
      const col = n % 10, row = Math.floor(n / 10), x = (col - 4.5) * 0.425, y = 0.66 + row * 0.51, hive = box(0.4, 0.48, 0.12), uv = hive.attributes.uv, [a, b] = [(n * 7 + row) % 30 % 6, Math.floor((n * 7 + row) % 30 / 6)];
      for (let i = 0; i < uv.count; i++) { const front = i >= 16 && i < 20; uv.setXY(i, (a + (front ? 0.01 + 0.98 * uv.getX(i) : 0.03)) / 6, 1 - (b + (front ? 0.99 - 0.98 * uv.getY(i) : 0.5)) / 5); }
      k.put(hives(), hive, x, y, 1.02);
      k.put(flaps[(col * 2 + row * 3) % 5], box(0.3, 0.025, 0.12), x, y - 0.165, 1.13, 0, 0.2);
    }
    for (const y of [0.915, 1.425]) k.put(dark, box(W - 0.2, 0.03, 0.14), 0, y, 1.02);
    const teeth = [[-2.2, 0.28], [-2.2, 0]];
    for (let i = 0; i < 22; i++) { const x = -2.2 + i * 0.2; teeth.push([x + 0.05, -0.09], [x + 0.15, -0.09], [x + 0.2, 0]); }
    k.put(batten, cut([...teeth, [2.2, 0.28]], 0.04), 0, 2.13, 1.1);
    const y = z => top(z), O = 2.75, F = 2.1, B = -1.55;
    sheet(k, shingles, [[-O, y(F), F], [O, y(F), F], [O, y(-0.2), -0.2], [-O, y(-0.2), -0.2]], 0.1);
    sheet(k, shingles, [[-O, y(B), B], [O, y(B), B], [O, y(-0.2), -0.2], [-O, y(-0.2), -0.2]], 0.1);
    k.put(dark, box(2 * O, 0.09, 0.24), 0, y(-0.2) + 0.03, -0.2);
    for (const s of [-1, 1]) for (const z of [F, B]) k.board(dark, [s * (O + 0.02), y(z) - 0.06, z], [s * (O + 0.02), y(-0.2) - 0.06, -0.2], 0.05, 0.2);
  },
  // what is left of a farmhouse: field-stone walls without a roof, broken off at all heights; one gable still stands, and a corner has fallen in
  ruin(k, c) {
    const own = mulberry32(1866), cos = Math.cos(c.rot), sin = Math.sin(c.rot), y0 = groundAt(c.x, c.z);
    const shady = (x, z) => -(x * cos + z * sin) - (-x * sin + z * cos) > 0.35;                                                          // does a wall that looks along (x, z) look north-west in the world?
    const ease = (u, ...at) => { for (let i = 2; i < at.length; i += 2) if (u <= at[i]) return at[i - 1] + (at[i + 1] - at[i - 1]) * (u - at[i - 2]) / (at[i] - at[i - 2]); return at.at(-1); };      // straight between [where, how high, …]
    const wall = (x, z, turn, long, high, hole) => { const nx = Math.sin(turn), nz = Math.cos(turn); k.frame(x, 0, z, turn, OPEN); brokenWall(k, long, 0.6, high, own, [shady(nx, nz), shady(-nx, -nz)], hole); };
    wall(-4, -2.7, 0, 8, u => ease(u, 0, 2.7, 1.2, 2.45, 2.6, 2.6, 4.6, 2.35, 5.6, 1.5, 7, 1.9, 8, 1.7), [2.7, 3.6, 0.95, 1.95]);
    wall(-3.7, 2.4, Math.PI / 2, 4.8, u => ease(u, 0, 2.7, 1.2, 3.5, 2.1, 4.3, 2.7, 4, 3.1, 3.1, 4.8, 2.6), [1.9, 2.7, 1, 2.05]);
    wall(3.7, 0.6, Math.PI / 2, 3, u => ease(u, 0, 0.45, 0.8, 0.9, 1.8, 1.1, 3, 1.6));
    wall(-4, 2.7, 0, 2.8, u => ease(u, 0, 2.7, 1.2, 2.2, 2.8, 2.3));
    wall(0.1, 2.7, 0, 2.1, u => ease(u, 0, 2.25, 0.7, 2, 1.3, 1.1, 2.1, 0.5));
    k.frame(0, 0, 0, 0, OPEN);
    k.board(planks, [-1.6, 2.26, 2.72], [0.5, 2.22, 2.72], 0.34, 0.24);                                                              // the beam over the door
    k.beam(planks, [-3.3, 1.35, -2.33], [1.3, 0.02, -2.34], 0.16);                                                                         // and one from the roof, come down along the back wall
    // stones where they fell: thick where the walls are gone, low where you may walk
    const lie = (x, z, size) => { const w = size * (0.8 + own() * 0.5), h = size * (0.5 + own() * 0.3), y = groundAt(c.x + x * cos + z * sin, c.z - x * sin + z * cos) - y0; k.put(rubble(), fieldStone(w, h, size * (0.7 + own() * 0.4), own, own() < 0.6), x, y + h * 0.22, z, own() * 6.3, (own() - 0.5) * 0.4, (own() - 0.5) * 0.4); };
    for (const [x, z, many, wide, deep, size] of [[3.2, 1.6, 9, 1.4, 1.6, 0.24], [3.6, 0.75, 4, 0.5, 0.35, 0.42], [2.35, 2.75, 3, 0.35, 0.5, 0.42], [1.4, 3.16, 3, 1.6, 0.2, 0.34], [-2.6, 3.14, 4, 2.4, 0.2, 0.32], [4.12, -1, 4, 0.2, 2.6, 0.34], [3.24, -1, 3, 0.2, 2.2, 0.3], [0.8, -2.26, 4, 4, 0.18, 0.32], [-4.14, 0, 3, 0.2, 4, 0.3], [2, -3.14, 3, 3, 0.2, 0.32]])
      for (let i = 0; i < many; i++) lie(x + (own() - 0.5) * wide, z + (own() - 0.5) * deep, size * (0.75 + own() * 0.5));
  },
};
// Their walls, eaves and porches, as shelter() wants them.
const ROOFED = { cabin: [3, 1.9 / 2.25, 2.25, 0], lodge: [4, 2.5 / 2.81, 2.76, 2.85], barn: [4.15, 1.9 / 2.2, 2.2, -1], woodshed: [2.05, 0, 0.8, 0], outhouse: [2.1, 0, 0.55, 0], woodpile: [1.14, 0, 0.3, 0],
  hayrack: [4.7, 1.09, 2.88, 0], church: [4.6, 1.2, 3, 0], tower: OPEN, beehouse: [2.82, 0.586, 1.1, 0], ruin: OPEN };
const ENDWISE = new Set(['hayrack', 'church']);    // their ridge runs from front to back
cabins.forEach((c, i) => {
  const k = kit(), y = groundAt(c.x, c.z);
  k.frame(0, 0, 0, 0, ROOFED[c.kind], ENDWISE.has(c.kind));
  BUILD[c.kind](k, c);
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
  planks.userData.rare = shingles.userData.rare = true;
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
      instances(geo, mat, logStacks.filter(s => s.big === big), (s, d, tint) => {
        d.position.set(s.x, groundAt(s.x, s.z) - 0.04, s.z);
        lean(d, s.x, s.z, s.rot + (Math.floor(s.x) % 2 ? Math.PI : 0), 2.1);      // the logs lie along the ground, and half the stacks show their other end
        tint.setRGB(1, 1, 1);
        return true;                               // the wood of the fences has a colour for each copy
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
export function weather(material, foot = -1e6, fine = 1, grey = 1) {      // `grey`: green over red where a copy's colour asks for no moss
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uFoot: { value: foot }, uFine: { value: fine }, uGrey: { value: grey }, uRock: { value: rockMap } });
    shader.vertexShader = 'varying float vRockY;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockY = position.y;');
    shader.fragmentShader = /* glsl */`
      uniform float uFoot, uFine, uGrey;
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
          green = (diffuseColor.g / diffuseColor.r - uGrey) * 0.9;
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
  const stone = new THREE.Color(0x7e7d77), mat = dress(weather(new THREE.MeshStandardMaterial({ map: rockMap, color: stone, roughness: 0.95 }), 0.46, 1, stone.g / stone.r), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });
  const own = mulberry32(6011), v = new THREE.Vector3(), plain = new THREE.Color(1, 1, 1);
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
      const mesh = new THREE.InstancedMesh(g, mat, 1);
      mesh.castShadow = mesh.receiveShadow = true;
      rock.addLevel(mesh, far ? 100 : 0, 0.05);
    });
    // It tips with less than half the slope and is sunk for the rest: the hill lies against its upper side, and its lower side is
    // in the ground. More of its broad foot shows there, so it is made narrower for that, or it would reach farther out than it should.
    const steep = lean(rock, b.x, b.z, b.x, b.r, 0.4), wide = b.r * (0.975 - 0.13 * steep);
    rock.position.y -= steep * b.r * 0.6;
    rock.scale.set(wide, b.r, wide * 1.05);
    rock.updateMatrixWorld();
    // Drawn as one copy with a colour, like the stones at the streams, for the same shader. A copy carries its own place, so the mesh itself stays at the middle of the world.
    for (const { object: mesh } of rock.levels) { mesh.setMatrixAt(0, rock.matrixWorld); mesh.setColorAt(0, plain); mesh.matrixWorld.identity(); mesh.matrixWorldAutoUpdate = false; }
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

// ── corridor tapes: stakes every 5 m down both sides of the trail, red-and-white tape sagging between them. None of what belongs to a course stands in the menu's picture ──
if (!MENU) {
  const stakeG = new THREE.CylinderGeometry(0.018, 0.018, 1.1, 5); stakeG.translate(0, 0.55, 0);
  instances(stakeG, matte(0xdedede, { side: THREE.DoubleSide, shadowSide: THREE.BackSide }), stakes, (p, d) => { d.position.set(p.x, groundAt(p.x, p.z), p.z); }, { far: 250, shadow: true });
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
  const flag = flagMap.clone(); flag.wrapS = THREE.RepeatWrapping; flag.repeat.set(3, 1); later(() => { flag.needsUpdate = true; });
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
  const transmitter = (foot, vhf) => {
    const gear = kit();
    gear.frame();
    foot(gear);
    gear.frame(0.3, 0, 0.1);
    gear.put(olive, box(0.26, 0.2, 0.18), 0, 0.01, 0);
    gear.put(olive, box(0.272, 0.03, 0.192), 0, 0.125, 0);
    gear.put(strap, box(0.262, 0.008, 0.182), 0, 0.107, 0);
    for (const x of [-0.08, 0.08]) gear.put(strap, box(0.022, 0.2, 0.198), x, 0.045, 0);
    gear.beam(strap, [-0.04, 0.14, 0], [-0.04, 0.165, 0], 0.012); gear.beam(strap, [0.04, 0.14, 0], [0.04, 0.165, 0], 0.012); gear.beam(strap, [-0.046, 0.17, 0], [0.046, 0.17, 0], 0.012);
    if (vhf) {                                     // the mast behind the case, its cable, and the two dipoles with a gap in the middle of each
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
  // The signs: one picture for all of a course, in squares of 128: 1 to 8, then MO, the band (two squares wide) and an empty one. It has one ground colour throughout, so that from far off, where
  // it is drawn very small, no sign takes on a neighbour's. Black on white; in Foxoring (`hidden`) pale on the brown of the stake, for there nothing may catch the eye from afar.
  const signsOf = (hidden, vhf) => {
    const c = document.createElement('canvas'), ctx = c.getContext('2d'), CELL = 128; c.width = 8 * CELL; c.height = 2 * CELL;
    ctx.fillStyle = hidden ? '#5b4c38' : '#eeeeea'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = hidden ? '#c9c2ae' : '#111'; ctx.textAlign = 'center';
    const write = (text, size, col, row, wide) => { ctx.font = `bold ${size}px system-ui, sans-serif`; ctx.fillText(text, (col + wide / 2) * CELL, (row + 0.5) * CELL + size * 0.36, wide * CELL - 14); };
    for (let i = 0; i < 8; i++) write(i + 1, 140, i, 0, 1);
    write('MO', 100, 0, 1, 1); write(vhf ? '2 m' : '80 m', 116, 1, 1, 2);
    const picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8;
    return matte(0xffffff, { map: picture });
  };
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
  const desks = { true: desk(true), false: desk(false) };
  // All that marks the transmitters of a format (its `marker`) on a band: gives a function that sets one up at p, `turn`ed, with the code number `which` (8: MO, the beacon).
  const controls = (marker = 'flag', vhf) => {
    const flagged = transmitter(flagStake, vhf), signs = signsOf(marker === 'stake', vhf);
    const foxG = marker === 'stand' ? transmitter(stand, vhf) : marker === 'stake' ? low() : flagged, smallG = marker === 'stake' && small();
    return (p, which, turn) => {
      const g = new THREE.Group(), isFox = which < 8, mark = isFox ? marker : 'flag', y = groundAt(p.x, p.z), c = Math.cos(turn), s = Math.sin(turn);
      const level = (x, z) => groundAt(p.x + x * c + z * s, p.z - x * s + z * c) - y;
      if (mark === 'flag') { const one = place(new THREE.InstancedMesh(prismG, cloth, 1), 0, 1.0, 0); one.setMatrixAt(0, one.matrix); one.castShadow = one.receiveShadow = true; g.add(one); }
      add(g, mark === 'flag' ? flagged : foxG, painted, 0, 0, 0);
      add(g, plates(which, mark === 'stake' ? 0.06 : 0.11, mark === 'stake' ? 0.66 : mark === 'stand' ? 0.86 : 0.74), signs, 0, 0, 0);
      if (mark === 'flag') add(g, desks[isFox || marker !== 'flag'], painted, -0.45, level(-0.45, 0.1), 0.1);      // one device only at Classic's beacon and the lesson's, the two formats that mark their foxes with flags
      if (marker === 'stand' && !vhf) wires.push(lies => { add(g, radials(p, turn, 0.3, 0.1, lies), painted, 0, 0, 0).castShadow = false; });
      if (mark === 'stake') {
        const x = 0.55, z = 0.2;
        add(g, smallG, painted, x, level(x, z), z);
      } else if (!vhf) add(g, wireG, steel, 0.3, 3.6, 0.1).castShadow = false;
      marks.push({ p, parts: g.children.filter(part => part.geometry !== wireG) });
      g.position.set(p.x, y, p.z); g.rotation.y = turn;
      scene.add(g);
      return g;
    };
  };
  if (!MENU) {
    const setUp = controls(FORMAT.marker, VHF);
    [...foxes, beacon].forEach((p, i) => setUp(p, p === beacon ? 8 : i, p.x));
  } else for (const p of MENU_FOXES) {             // all of them from the start, so that none has to wait for anything when it is chosen
    const g = controls(FORMATS[p.format].marker, p.band === '2m')(p, 0, p.turn);
    g.visible = false;
    onMenu.push({ ...p, g });
  }
}

// ── gates: a banner between two posts across each corridor, at the start line and the finish line ──
if (!MENU) {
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
