// What is built or lying where water runs: stones along every stream, and at each place a stream
// meets a trail (see the end of world.js) either the two mouths of the drain it runs through, a
// concrete pipe under a road and a slab-roofed stone drain under a path, or the stepping stones
// of a ford.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seed, mulberry32, lap } from '../config.js';
import { groundAt, streams, crossings, trailEdge, inBlock, CHANNEL, GRID, EXT } from '../world.js';
import { scene, camera, beforeDrawing, shadowShows } from './stage.js';
import { rockMap } from './textures.js';
import { dress, UNDERSIDE } from './shading.js';
import { weather } from './props.js';
import { standing } from './contact.js';
import { instances } from './instancing.js';

const r = mulberry32((seed ^ 0x57ea3b0d) >>> 0);
const rock = dress(weather(new THREE.MeshStandardMaterial({ map: rockMap, color: 0xc8c4b8, roughness: 0.95 }), 0.04, 3), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });       // the boulders' rock and their shader, with finer markings, and damp at the foot. (`weather` does not lay on the `map` by itself: it is named so that the stones' shadows use a shader there is.)

// ── stones: a lump a metre across before it is scaled, flatter than it is wide, with a few faces worn flat ──
const swell = (() => {                           // how far out its face is, by the way you look from its middle
  const bump = mulberry32(77);
  const knobs = [...Array(7)].map(() => { const a = bump() * 6.283, u = bump() * 2 - 1, s = Math.sqrt(1 - u * u); return [Math.cos(a) * s, u, Math.sin(a) * s, 0.12 + bump() * 0.2]; });
  const flats = [[0.1, 0.98, 0.17, 0.72], [0.8, 0.35, 0.49, 0.74], [-0.62, 0.42, 0.66, 0.7], [-0.72, 0.3, -0.62, 0.78], [0.45, 0.5, -0.74, 0.7]];
  return (x, y, z) => {
    let k = 0.82, cut = 9;
    for (const [kx, ky, kz, size] of knobs) k += size * Math.max(0, x * kx + y * ky + z * kz) ** 3;
    for (const [kx, ky, kz, far] of flats) { const d = x * kx + y * ky + z * kz; if (d > 0.1) cut = Math.min(cut, far / d); }
    return Math.min(k, cut);
  };
})();
const FLAT = 0.62;
// In full, 80 faces: the stepping stones of a ford, which you stand on and see from right above.
const full = (() => {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = swell(x, y, z);
    p.setXYZ(i, x * k, y * k * FLAT, z * k);
  }
  // The faces share no corners, so each would be lit as a flat facet: round the light off over them.
  g.computeVertexNormals();
  const n = g.attributes.normal, corner = new Map(), at = i => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`, sum = new THREE.Vector3(), own = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const k = at(i); corner.set(k, (corner.get(k) ?? new THREE.Vector3()).add(own.fromBufferAttribute(n, i))); }
  for (let i = 0; i < p.count; i++) { sum.copy(corner.get(at(i))).normalize().multiplyScalar(2.2).add(own.fromBufferAttribute(n, i)).normalize(); n.setXYZ(i, sum.x, sum.y, sum.z); }
  return g;
})();
// Built of few faces: a top, and rings of corners round it from the top down, each corner a [turn, up]: how far round it is (0 to 1) and how
// high (radians). `grow` makes up for what flat faces cut off a round stone. There is no underside. Its light is that of the swelling itself (`normal`), so it looks as round as one of many faces.
const stoneOf = (rings, grow = 1) => {
  const pos = [], nor = [], v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), own = new THREE.Vector3(), way = new THREE.Vector3();
  const face = to => { const k = swell(to.x, to.y, to.z) * grow; return new THREE.Vector3(to.x * k, to.y * k * FLAT, to.z * k); };
  const normal = to => {                         // from its face a little to all sides, which rounds off the edges of what is worn flat
    a.set(-to.z, 0, to.x); if (a.lengthSq() < 0.01) a.set(1, 0, 0);
    b.crossVectors(a.normalize(), to).normalize();
    const at = (u, w) => face(v.copy(to).addScaledVector(a, u).addScaledVector(b, w).normalize()), du = at(0.3, 0).sub(at(-0.3, 0)), dw = at(0, 0.3).sub(at(0, -0.3)), n = du.cross(dw).normalize();
    return n.dot(to) < 0 ? n.negate() : n;
  };
  const tri = (...to) => {
    const [p, q, r] = to.map(face);
    own.crossVectors(q.clone().sub(p), r.clone().sub(p)).normalize();
    if (own.dot(way.copy(p).add(q).add(r)) < 0) { own.negate(); to.reverse(); }
    for (const d of to) { pos.push(...face(d)); nor.push(...normal(d).multiplyScalar(2.2).add(own).normalize()); }
  };
  const top = new THREE.Vector3(0.05, 1, 0.03).normalize();
  const corners = rings.map(ring => ring.map(([turn, up]) => { const t = turn * 6.283185; return new THREE.Vector3(Math.cos(t) * Math.cos(up), Math.sin(up), Math.sin(t) * Math.cos(up)); }));
  corners[0].forEach((d, i) => tri(top, d, corners[0][(i + 1) % corners[0].length]));
  for (let j = 1; j < rings.length; j++) {       // between two rings: on from corner to corner, always on the ring that is behind
    const A = corners[j - 1], B = corners[j], turn = (ring, i) => ring[i % ring.length][0] + Math.floor(i / ring.length);
    for (let i = 0, k = 0; i < A.length || k < B.length;) {
      if (k >= B.length || (i < A.length && turn(rings[j - 1], i + 1) <= turn(rings[j], k + 1) + 1e-9)) { tri(A[i % A.length], A[(i + 1) % A.length], B[k % B.length]); i++; }
      else { tri(B[k % B.length], B[(k + 1) % B.length], A[i % A.length]); k++; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => i % 3 ? [] : [pos[i], pos[i + 2]]), 2));
};
const ring = (up, n, from = 0) => [...Array(n)].map((_, i) => [(i + from) / n, up]);
// Along the streams, 33 faces. The corners were fitted by trial to the full stone, so that the outline is nearly the same
// from above and from the side. The lowest ring is in the ground, or under the water.
const lump = stoneOf([
  [[0.01, 0.93], [0.25, 0.58], [0.44, 0.97], [0.62, 0.95], [0.77, 0.84]],
  [[0.01, -0.1], [0.13, -0.07], [0.27, -0.07], [0.44, -0.55], [0.5, -0.21], [0.63, -0.04], [0.74, 0.04], [0.84, -0.29], [0.92, 0.06]],
  ring(-0.9, 5),
], 1.03);
// For those that lie bedded in the earth of a drain's mouth, 34 faces, of which the earth hides some more.
const cobble = stoneOf([ring(0.8, 5), ring(0.12, 8, 0.5), ring(-0.75, 8, 1)]);

const GREY = new THREE.Color(0x9a968c), MOSSY = new THREE.Color(0x6f7f48), WET = new THREE.Color(0x858176);
const stones = [], steps = [];                   // along the streams, and in the fords. `y` is the middle of a stone: half of it is in the ground
// Along a stream: on its bed, where they stand out of the water, and on its banks.
for (const pts of streams) pts.forEach((p, i) => {
  if (p.under || i < 5 || i > pts.length - 6) return;
  const a = pts[i - 1], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
  for (let n = r() < 0.55 ? 1 + Math.floor(r() * 2.4) : 0; n > 0; n--) {
    const side = (r() * 2 - 1) * (CHANNEL.flat + CHANNEL.bank * 0.8), along = (r() - 0.5) * 1.4, size = 0.09 + r() * r() * (p.ford ? 0.12 : 0.36);
    const x = p.x + dx * along - dz * side, z = p.z + dz * along + dx * side;
    stones.push({ x, y: groundAt(x, z) + size * 0.02, z, sx: size * (0.8 + r() * 0.5), sy: size * (0.7 + r() * 0.6), sz: size * (0.8 + r() * 0.5), turn: r() * 6.283, tip: (r() - 0.5) * 0.5, moss: Math.abs(side) > 1.1 ? r() : 0, wet: Math.abs(side) < 1.2 });
  }
});
// Round its head, where it comes out of the ground: a half ring of old, mossy ones above it.
const r2 = mulberry32((seed ^ 0x2c91e6a7) >>> 0);
for (const pts of streams) {
  const [, a, b] = pts, down = Math.atan2(b.z - a.z, b.x - a.x);
  for (let n = 0; n < 9; n++) {
    const turn = down + Math.PI + (n / 8 - 0.5) * 4 + (r2() - 0.5) * 0.3, d = 0.55 + r2() * 0.5, size = 0.16 + r2() * r2() * 0.34, x = a.x + Math.cos(turn) * d, z = a.z + Math.sin(turn) * d;
    if (trailEdge(x, z) < size + 0.4 || inBlock(x, z, size + 0.4)) continue;
    stones.push({ x, y: groundAt(x, z), z, sx: size * (0.8 + r2() * 0.5), sy: size * (0.7 + r2() * 0.5), sz: size * (0.8 + r2() * 0.5), turn: r2() * 6.283, tip: (r2() - 0.5) * 0.5, moss: 0.4 + r2() * 0.6, wet: d < 0.7 });
  }
}
// A ford: a line of flat-topped stones across the water beside the path, a stride apart.
// Each stands as high out of the water as it is just there: a stream can fall by a hand's width from one stone's place to the next.
const waterLevel = (x, z) => {
  let y = 0, near = Infinity;
  for (const pts of streams) for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z;
    if (Math.abs(a.x - x) + Math.abs(a.z - z) > 8) continue;
    const f = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(a.x + dx * f - x, a.z + dz * f - z);
    if (d < near) { near = d; y = a.y + (b.y - a.y) * f; }
  }
  return y;
};
for (const c of crossings) if (c.kind === 'ford') {
  const [tx, tz] = c.along, off = c.half + 0.55;
  for (let k = -3; k <= 3; k++) {
    const d = k * 0.62 + (r() - 0.5) * 0.12, x = c.x + tx * d - tz * off + (r() - 0.5) * 0.12, z = c.z + tz * d + tx * off + (r() - 0.5) * 0.12;
    const water = waterLevel(x, z);
    if (groundAt(x, z) > water + 0.05) continue;                    // that one would be on the bank
    const size = 0.26 + r() * 0.07;
    steps.push({ x, y: water + 0.07 - size * 0.4, z, sx: size, sy: size * 0.82, sz: size * (0.8 + r() * 0.25), turn: r() * 6.283, tip: 0, moss: 0, wet: false });
  }
}
standing([...stones, ...steps], (s, put) => put(s.x, s.z, 0.6, 0.08 + 0.8 * s.sx, 0.8 * s.sx));
const lay = (s, d, tint) => {
  d.position.set(s.x, s.y, s.z); d.rotation.set(s.tip, s.turn, s.tip * 0.6); d.scale.set(s.sx, s.sy, s.sz);
  tint.copy(s.wet ? WET : GREY).lerp(MOSSY, s.moss * 0.7).multiplyScalar(0.85 + (s.turn % 1) * 0.3);
  return true;
};
instances(lump, rock, stones, lay, { far: 90, size: 80, shadow: true });
instances(full, rock, steps, lay, { far: 130, size: 80, shadow: true });

// ── drains ──
// Everything of one material is one mesh, whose index holds the crossings near you (at the end of this file).
const concrete = dress(new THREE.MeshStandardMaterial({ map: rockMap, color: 0xcfcabd, roughness: 1, side: THREE.DoubleSide }), { canopy: 'full', key: 'concrete' });
const dark = new THREE.MeshBasicMaterial({ color: 0x07090a, side: THREE.DoubleSide });
const built = dress(weather(new THREE.MeshStandardMaterial({ color: 0x7e7d77, roughness: 0.95 })), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });       // the boulders' rock, with their moss and grain, and their shader
const parts = { rock: [], concrete: [], dark: [], earth: [] };
const drains = [], ends = { rock: [], concrete: [], dark: [], earth: [] };      // `ends`: how much of each list there is once each of `drains` is built, in corners of triangles
const sizeOf = list => list.reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count), 0);
export const sowed = [];                         // places for plants on the earth over the drains, for banks.js
let own = r;                                     // each crossing's own random source, set below
const vary = (v, by) => v + (own() - 0.5) * 2 * by;
// A roughly squared stone standing on y = 0: a box whose corners and edges are knocked about, no two alike.
const hewn = (w, h, d, n = 1) => {               // n: into how many pieces its depth is cut
  const g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 0.36)), 1, n), p = g.attributes.position, one = own() * 100;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), jut = (a, b) => Math.sin(x * 11.3 + one * a) * Math.sin(z * 9.7 + y * 14.1 + one * b);
    const corner = (Math.abs(x) > w * 0.45) + (Math.abs(y) > h * 0.45) + (Math.abs(z) > d * 0.45), k = corner === 3 ? 0.9 : corner === 2 ? 0.96 : 1;
    p.setXYZ(i, x * k + jut(1, 2) * 0.03, y * (corner > 1 ? 0.93 : 1) + jut(3, 1) * h * 0.09 + h / 2, z * k + jut(2, 3) * 0.03);
  }
  return g;
};
// The faces of a piece that can be seen: not those with all three corners in the earth, whose height at a place of the mouth `earth` gives
// (metres over the mouth's floor), and with `lies` not its underside either.
const SUNK = 0.03;
const bare = (g, earth, spotOf, lies) => {
  const { position: p, normal: n } = g.attributes, keep = [];
  for (let i = 0; i < p.count; i += 3) if (!(lies && n.getY(i) < -0.7) && [i, i + 1, i + 2].some(k => p.getY(k) > earth(...spotOf(p.getX(k), p.getZ(k))) - SUNK)) keep.push(i, i + 1, i + 2);
  const cut = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) { const a = g.attributes[name]; cut.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap(k => Array.from({ length: a.itemSize }, (_, c) => a.getComponent(k, c))), a.itemSize)); }
  return cut;
};
// Put a piece at a mouth: `out` is the way the mouth faces (level), x runs across it and z out of it.
const place = (list, g, at, out, earth, x = 0, y = 0, z = 0, turn = 0, roll = 0, lies = false) => {
  if (roll) g.rotateZ(roll);
  g.rotateY(turn);
  g.translate(x, y, z);
  g = g.index ? g.toNonIndexed() : g;
  if (list === parts.rock) g.computeVertexNormals();   // split stone: each face flat
  if (earth) g = bare(g, earth, (px, pz) => [px, pz], lies);
  g.rotateY(Math.atan2(out[0], out[1]));
  list.push(g.translate(at.x, at.y, at.z));
};
// A stone as it was picked up, lying in the earth of a mouth: a stone like the stream's, turned and tipped its own way.
const bed = (size, at, spot, x, y, z, earth) => {
  const [px, pz] = spot(x, z), [ox, oz] = at.out, g = cobble.clone();
  g.scale(size * vary(0.62, 0.1), size * vary(0.66, 0.16), size * vary(0.5, 0.08)).rotateX(vary(0, 0.2)).rotateZ(vary(0, 0.2)).rotateY(own() * 6.283).translate(0, y, 0);
  parts.rock.push(bare(g, earth, (dx, dz) => [x + dx * oz - dz * ox, z + dx * ox + dz * oz]).translate(px, at.y, pz));
};
// The height of the ground as it is drawn near a stream, in cells of a quarter of the grid (src/gfx/terrain.js).
const CELL = GRID / 4, corner = (i, j) => groundAt(-EXT + i * CELL, -EXT + j * CELL);
const asDrawn = (x, z) => {
  const gx = (x + EXT) / CELL, gz = (z + EXT) / CELL, i = Math.floor(gx), j = Math.floor(gz), u = gx - i, w = gz - j, b = corner(i, j + 1), d = corner(i + 1, j);
  if (u + w <= 1) { const a = corner(i, j); return a + (d - a) * u + (b - a) * w; }
  const c = corner(i + 1, j + 1);
  return c + (b - c) * (1 - u) + (d - c) * (1 - w);
};
// The earth that fills the cut behind a mouth is a piece of the ground: the ground's own material, and the colour, soil
// and light of the ground's corners round about.
const ground = scene.children.find(o => o.isMesh && o.geometry.attributes.soil && o.geometry.attributes.afar);
const BANK = 0.56, DAMP = 0.6;                   // `soil.z`, how near a stream: under BANK there is no gravel of its bed in the ground's colour; at DAMP the ground's shader has it wet, as a bank's foot
const LOOKS = [['color', 3], ['soil', 4], ['afar', 4], ['normal', 3]];
const cornersNear = at => {
  const { position: { array: p } } = ground.geometry.attributes, near = [];
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - at.x) < 8 && Math.abs(p[i + 2] - at.z) < 8) near.push(i / 3);
  return near;
};
// The drain's line from its mouth inwards, a step of 0.1 m at a time: where it is, which way across it, the water's level, and
// whether the stream's water is drawn there (it is, up to the trail's bank: what lies over the drain has to hide it).
const STRIDE = 0.1, LONGEST = 8;
const lineOf = (at, way) => {
  let pts = null, i = 0, near = Infinity;
  for (const line of streams) line.forEach((p, k) => { const q = line[k + way], d = q ? segment(p, q, at).d : Infinity; if (d < near) { near = d; pts = line; i = k; } });
  const line = [], f = segment(pts[i], pts[i + way], at).f;
  let from = f;
  for (let left = 0; pts[i + way] && line.length <= LONGEST / STRIDE; i += way, from = 0) {
    const p = pts[i], q = pts[i + way], l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    let s = from * l + left;
    for (; s < l && line.length <= LONGEST / STRIDE; s += STRIDE) line.push({ x: p.x + (q.x - p.x) * s / l, z: p.z + (q.z - p.z) * s / l, y: p.y + (q.y - p.y) * s / l, open: !p.under || !q.under });
    left = s - l;
  }
  line.forEach((p, k) => {
    const a = line[Math.max(0, k - 8)], b = line[Math.min(line.length - 1, k + 8)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, turn = Math.min(1, Math.max(0, (k - 5) / 8));      // by the wall it lies as the wall does
    const ox = at.out[0] * (1 - turn) + (a.x - b.x) / l * turn, oz = at.out[1] * (1 - turn) + (a.z - b.z) / l * turn, m = Math.hypot(ox, oz) || 1;
    p.out = [ox / m, oz / m];
  });
  return line;
};
const segment = (p, q, at) => {
  const dx = q.x - p.x, dz = q.z - p.z, f = Math.max(0, Math.min(1, ((at.x - p.x) * dx + (at.z - p.z) * dz) / (dx * dx + dz * dz || 1)));
  return { f, d: Math.hypot(p.x + dx * f - at.x, p.z + dz * f - at.z) };
};
// Behind a mouth the cut is filled as far back as the trail, or to where the bank is higher than the drain and no water shows:
// level across its middle, falling to both sides and round the ends of the wall. `front` is the line it starts at, `top` its height there.
// Gives back the height of its surface, for the stones that lie in it.
const ROWS = 0.45, COLUMNS = [-3.2, -2.3, -1.65, -1.2, -0.9, -0.66, -0.25, 0.2, 0.66, 0.95, 1.25, 1.7, 2.3, 3.2];
const fill = (at, line, spot, front, top) => {
  const water = z => line[Math.max(0, Math.min(line.length - 1, Math.round(-z / STRIDE)))].y - at.y, first = Math.round(-front / STRIDE) + 5;
  let end = front - 0.5, covered = false;
  for (let k = first; k < line.length && trailEdge(line[k].x, line[k].z) > 0.45; k++) {
    const z = -k * STRIDE, land = Math.min(...[-0.7, 0, 0.7].map(x => asDrawn(...spot(x, z)))) - at.y;
    if (!covered || (line[k].open && land < water(z) + 0.06)) end = z;
    covered ||= land > top + 0.05;
  }
  const back = asDrawn(...spot(0, end)) - at.y - 0.02, one = own() * 100;
  const height = (x, z) => {
    const [px, pz] = spot(x, z), side = Math.max(0, Math.abs(x) - 0.65), t = Math.max(0, Math.min(1, (front - z) / (front - end))), land = asDrawn(px, pz) - at.y, edge = trailEdge(px, pz);
    const lumps = 0.045 * (Math.sin(px * 2.7 + one) + Math.sin(pz * 3.1 + px * 1.3 + one * 2)) * Math.min(1, 4 * t * (1 - t) + side);
    const y = Math.max(top + (back - top) * t + lumps, z < front ? water(z) + 0.1 : 0) - side * side / (side + 0.8) * 0.75 - Math.max(0, z - front) * 1.5 - Math.max(0, end - z) * 0.6;
    return Math.max(land - 0.25, Math.min(y, land - 0.12 + Math.max(0, edge - 0.45) * 0.9));       // it never comes near a trail
  };
  const rows = [front + 0.75, front + 0.35, front], n = Math.max(1, Math.round((front - end) / ROWS));
  for (let i = 1; i <= n; i++) rows.push(front + (end - front) * i / n);
  rows.push(end - 0.4);
  const W = COLUMNS.length, spots = [], idx = [];
  for (const [j, z] of rows.entries()) for (const [i, x] of COLUMNS.entries()) {
    const free = j > 3 && j < rows.length - 1 && i > 0 && i < W - 1, u = free ? vary(x, 0.07) : x, v = free ? vary(z, 0.09) : z, [px, pz] = spot(u, v), y = height(u, v) + at.y;
    spots.push({ x: px, y, z: pz, over: y - asDrawn(px, pz) });
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < W - 1; i++) {
    if (j < 2 && Math.abs(COLUMNS[i] + COLUMNS[i + 1]) < 1.3) continue;      // the opening
    const a = i + W * j, b = a + 1, c = a + W, d = c + 1;
    for (const three of [[a, b, c], [b, d, c]]) if (three.some(k => spots[k].over > 0)) idx.push(...three);
  }
  height.end = end;
  if (!idx.length) return height;
  const g = new THREE.BufferGeometry(), near = cornersNear(at), from = ground.geometry.attributes;
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap(s => [s.x, s.y, s.z]), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const normal = g.attributes.normal, looks = Object.fromEntries(LOOKS.map(([name, size]) => [name, new Float32Array(spots.length * size)])), sum = new THREE.Vector3();
  spots.forEach((s, n) => {
    // Where it runs out it looks like the ground it runs into; but as soon as it covers that, like the banks beside the stream: under it the
    // land has the pale gravel of the stream's bed, right up to the trail.
    const raised = Math.max(0, Math.min(1, s.over / 0.25)), covers = Math.max(0, Math.min(1, s.over / 0.06));
    let all = 0;
    const weights = near.map(k => {
      const x = from.position.getX(k) - s.x, z = from.position.getZ(k) - s.z, d = x * x + z * z, dry = Math.max(0, Math.min(1, (BANK - from.soil.getZ(k)) / 0.06));
      const w = Math.exp(-d / 0.6) * (1 - covers) + (Math.exp(-d / 2.5) * dry + 1e-6) * covers + 1e-9;
      all += w;
      return w;
    });
    for (const [name, size] of LOOKS) for (let c = 0; c < size; c++) looks[name][n * size + c] = near.reduce((v, k, i) => v + weights[i] * from[name].getComponent(k, c), 0) / all;
    looks.soil[n * 4 + 2] += (DAMP - looks.soil[n * 4 + 2]) * covers;
    for (let c = 0; c < 3; c++) looks.color[n * 3 + c] *= 1 - 0.14 * raised;       // damp, and in the shade of the cut
    looks.soil[n * 4 + 3] *= 1 - 0.14 * raised;
    sum.fromArray(looks.normal, n * 3).lerp(new THREE.Vector3().fromBufferAttribute(normal, n), raised).normalize().toArray(looks.normal, n * 3);
  });
  for (const [name, size] of LOOKS) g.setAttribute(name, new THREE.BufferAttribute(looks[name], size));
  g.setAttribute('beyond', new THREE.BufferAttribute(new Float32Array(spots.length), 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(spots.flatMap(s => [s.x / 5, s.z / 5]), 2));       // 5: the ground's TILE
  parts.earth.push(g);
  return height;
};
for (const c of crossings) if (c.kind !== 'ford') {
  own = mulberry32((seed ^ Math.imul(Math.round(c.x * 10), 0x9e3779b1) ^ Math.imul(Math.round(c.z * 10), 0x85ebca6b)) >>> 0);
  for (const [at, way] of [[c.a, 1], [c.b, -1]]) if (at) {
    // The mouth stands at the foot of the bank, clear of it: a low wall round the opening, and behind it earth over the drain.
    const { out } = at, pipe = c.kind === 'pipe', line = lineOf(at, way);
    const spot = (x, z) => {                         // x across the drain, z out of its mouth, and behind the mouth along its line
      if (z >= 0) return [at.x + out[0] * z + out[1] * x, at.z + out[1] * z - out[0] * x];
      const k = Math.min(line.length - 1.001, -z / STRIDE), a = line[Math.floor(k)], b = line[Math.floor(k) + 1], f = k % 1;
      return [a.x + (b.x - a.x) * f + a.out[1] * x, a.z + (b.z - a.z) * f - a.out[0] * x];
    };
    // Where neither the trail nor the banks lie as high as the drain is, it would stand out of the land as a hump: there it is a smaller one.
    const beside = Math.max(c.level, [-2.2, 2.2].reduce((sum, x) => sum + asDrawn(...spot(x, -0.6)) / 2, 0)) - at.y, water = line[0].y - at.y;
    const low = Math.min(1, pipe ? Math.max(0.8, beside / 0.8, (water + 0.3) / 0.59) : Math.max(0.8, beside / 0.62, (water + 0.17) / 0.42));       // but never so small that the water fills it
    const top = (pipe ? 0.68 : 0.52) * low, front = pipe ? -0.25 : -0.4, height = fill(at, line, spot, front, top), half = pipe ? 0.36 : 0.4;
    const earth = (x, z) => { const [px, pz] = spot(x, z), land = asDrawn(px, pz) - at.y; return z > front && Math.abs(x) < 0.95 ? land : Math.max(height(x, z), land); };      // before the wall the earth leaves the opening free
    const more = own() < 0.5 ? -1 : 1;               // one side has the bigger stones
    if (pipe) {
      // the end of a concrete pipe standing out of the bank, with its wall's thickness and the dark inside it
      const R = half * low, STICK = 0.35, BACK = 0.25, thin = half - R;
      place(parts.concrete, new THREE.CylinderGeometry(R, R, STICK + BACK, 16, 1, true).rotateX(Math.PI / 2), at, out, earth, 0, R * 0.8, (STICK - BACK) / 2);
      place(parts.concrete, new THREE.RingGeometry(R * 0.84, R, 16), at, out, earth, 0, R * 0.8, STICK);
      place(parts.dark, new THREE.CircleGeometry(R * 0.93, 8), at, out, null, 0, R * 0.8, STICK - 0.3 + 0.9 * (1 - low));      // its corners are in the pipe's wall. Nearer the mouth in a small one, or you would see only water in it from above
      // set in a wall of fitted stones that holds the bank back: two unequal ones on either side, the lower one the longer on one side
      // and the higher one on the other, and across the top a long one and a short one
      for (const side of [-1, 1]) {
        const h = low * (side === more ? vary(0.44, 0.03) : vary(0.27, 0.03)), w = vary(0.5, 0.06) + thin, v = vary(0.42, 0.06) + thin;
        place(parts.rock, hewn(w, h + 0.2, 0.44), at, out, earth, side * (0.32 - thin + w / 2), -0.2, vary(-0.1, 0.03), vary(0, 0.1));
        place(parts.rock, hewn(v, 0.66 * low - h, 0.42), at, out, earth, side * (0.28 - thin + v / 2), h - 0.03, vary(-0.15, 0.03), vary(0, 0.12), vary(0, 0.05));
      }
      const long = vary(0.78, 0.08);
      place(parts.rock, hewn(long, vary(0.22, 0.02) * low, 0.46, 2), at, out, earth, more * (long / 2 - 0.62), 0.57 * low, -0.16, vary(0, 0.05), vary(0, 0.04), true);
      place(parts.rock, hewn(1.2 - long, vary(0.17, 0.02) * low, 0.4), at, out, earth, more * (long / 2 - 0.02), 0.57 * low, -0.19, vary(0, 0.12), vary(0, 0.06), true);
    } else {
      // a stone drain: two stones on edge and a slab across them, the dark between
      const HIGH = 0.42 * low, reach = vary(1.42, 0.08);
      for (const side of [-1, 1]) place(parts.rock, hewn(vary(0.32, 0.05), HIGH + 0.26, 0.7), at, out, earth, side * (half + 0.13), -0.24, -0.15, vary(0, 0.06));
      place(parts.rock, hewn(reach, vary(0.19, 0.02), 0.72, 2), at, out, earth, vary(0, 0.08), HIGH - 0.03, vary(-0.16, 0.03), vary(0, 0.05), vary(0, 0.03));
      place(parts.dark, new THREE.PlaneGeometry(half * 2, HIGH), at, out, null, 0, HIGH / 2, -0.4);
    }
    const lies = (x, z) => { const [px, pz] = spot(x, z); return Math.max(height(x, z), asDrawn(px, pz) - at.y); };
    // At each end the wall runs out in a stone or two that lean back into the bank, lower and further aside.
    for (const side of [-1, 1]) for (let k = 0; k < (side === more ? 2 : 1); k++) {
      const x = side * (half + (pipe ? 0.6 : 0.42) + k * 0.42), z = vary(-0.12 - k * 0.14, 0.07), size = vary(0.62 - k * 0.14, 0.08);
      bed(size, at, spot, x, Math.min(0.36 * low, lies(x, z)) - size * 0.14, z, lies);
    }
    // And a few lie in the slope above, near the opening, each sunk into the earth by its own depth.
    const laid = [];
    for (let k = 0; k < 14 && laid.length < 4; k++) {
      const x = vary(0, 1.3), z = -0.7 - own() * own() * 1.3, size = 0.28 + own() * own() * 0.42, [px, pz] = spot(x, z);
      if (trailEdge(px, pz) < size * 0.7 + 0.5 || laid.some(o => Math.hypot(o.x - x, o.z - z) < (o.size + size) * 0.55)) continue;
      laid.push({ x, z, size });
      bed(size, at, spot, x, lies(x, z) - size * own() * 0.26, z, lies);
    }
    // What grows on it: banks.js plants these, of the kind that grows on the banks there.
    const sown = mulberry32((seed ^ Math.imul(Math.round(at.x * 10), 0x5bd1e995) ^ Math.imul(Math.round(at.z * 10), 0x1b873593)) >>> 0);
    for (let k = 0; k < 16; k++) {
      const x = (sown() * 2 - 1) * 1.7, z = front - 0.45 - sown() * Math.max(0.3, front - height.end - 0.4), size = sown() * 0.35, turn = sown() * 6.283, hue = sown(), roll = sown(), [px, pz] = spot(x, z), y = lies(x, z) + at.y;
      if (y < asDrawn(px, pz) + 0.02 || trailEdge(px, pz) < 0.8 || laid.some(o => Math.hypot(o.x - x, o.z - z) < o.size * 0.5 + 0.12)) continue;
      sowed.push({ x: px, y: y - 0.05, z: pz, size, turn, hue, roll });
    }
  }
  for (const [name, list] of Object.entries(parts)) ends[name].push(sizeOf(list));
  drains.push(c);
}
// Of each mesh only the crossings within REACH are drawn: the others are left out of its index, looked at again after STRIDEN metres.
const REACH = 200, STRIDEN = 15, AROUND = 7;      // AROUND: no crossing's parts are farther than that from its mouths' middle
const meshes = [];
for (const [name, material] of [['rock', built], ['concrete', concrete], ['dark', dark], ['earth', ground.material]]) {
  if (!parts[name].length) continue;
  const g = mergeGeometries(parts[name]), all = Uint32Array.from(g.index?.array ?? g.attributes.position.array.subarray(0, g.attributes.position.count), (v, i) => g.index ? v : i);
  g.setIndex(new THREE.BufferAttribute(all.slice(), 1));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material), casts = name === 'rock' || name === 'concrete';
  mesh.castShadow = casts; mesh.receiveShadow = name !== 'dark';
  scene.add(mesh);
  meshes.push({ mesh, all, ends: ends[name], casts });
}
const balls = drains.map(({ a, b }) => {
  const m = [a, b].filter(at => at), middle = m.reduce((v, at) => v.add(new THREE.Vector3(at.x, at.y, at.z).divideScalar(m.length)), new THREE.Vector3());
  return new THREE.Sphere(middle, Math.max(0, ...m.map(at => middle.distanceTo(at))) + AROUND);
});
let atX = Infinity, atZ = Infinity;
beforeDrawing.push(() => {
  const { x, z } = camera.position;
  if (!(Math.hypot(x - atX, z - atZ) < STRIDEN)) {
    atX = x; atZ = z;
    for (const { mesh, all, ends } of meshes) {
      const g = mesh.geometry, near = new THREE.Sphere().makeEmpty();
      let n = 0;
      balls.forEach((ball, i) => {
        const from = ends[i - 1] ?? 0;
        if (ends[i] === from || Math.hypot(ball.center.x - x, ball.center.z - z) > REACH + STRIDEN) return;
        g.index.array.set(all.subarray(from, ends[i]), n);
        n += ends[i] - from; near.union(ball);
      });
      g.index.needsUpdate = true;
      g.setDrawRange(0, n || 3);
      if (n) g.boundingSphere = near;
      mesh.visible = n > 0;
    }
  }
  for (const { mesh, casts } of meshes) if (casts && mesh.visible) mesh.castShadow = shadowShows(mesh.geometry.boundingSphere);
});

lap('crossings');
