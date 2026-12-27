// What is built or lying where water runs: stones along every stream, and at each place a stream
// meets a trail (see the end of world.js) either the two mouths of the drain it runs through, a
// concrete pipe under a road and a slab-roofed stone drain under a path, or the stepping stones
// of a ford.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seed, mulberry32, lap } from '../config.js';
import { groundAt, streams, crossings, trailEdge, inBlock, CHANNEL } from '../world.js';
import { scene } from './stage.js';
import { rockMap } from './textures.js';
import { dress, UNDERSIDE } from './shading.js';
import { weather } from './props.js';
import { standing } from './contact.js';
import { instances } from './instancing.js';

const r = mulberry32((seed ^ 0x57ea3b0d) >>> 0);
const rock = dress(weather(new THREE.MeshStandardMaterial({ map: rockMap, color: 0xc8c4b8, roughness: 0.95 }), 0.04, 3), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });       // the boulders' rock and their shader, with finer markings, and damp at the foot. (`weather` does not lay on the `map` by itself: it is named so that the stones' shadows use a shader there is.)

// ── stones: a lump a metre across before it is scaled, flatter than it is wide, with a few faces worn flat ──
const lump = (() => {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, bump = mulberry32(77);
  const knobs = [...Array(7)].map(() => { const a = bump() * 6.283, u = bump() * 2 - 1, s = Math.sqrt(1 - u * u); return [Math.cos(a) * s, u, Math.sin(a) * s, 0.12 + bump() * 0.2]; });
  const flats = [[0.1, 0.98, 0.17, 0.72], [0.8, 0.35, 0.49, 0.74], [-0.62, 0.42, 0.66, 0.7], [-0.72, 0.3, -0.62, 0.78], [0.45, 0.5, -0.74, 0.7]];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let k = 0.82, cut = 9;
    for (const [kx, ky, kz, size] of knobs) k += size * Math.max(0, x * kx + y * ky + z * kz) ** 3;
    for (const [kx, ky, kz, far] of flats) { const d = x * kx + y * ky + z * kz; if (d > 0.1) cut = Math.min(cut, far / d); }
    k = Math.min(k, cut);
    p.setXYZ(i, x * k, y * k * 0.62, z * k);
  }
  // The faces share no corners, so each would be lit as a flat facet: round the light off over them.
  g.computeVertexNormals();
  const n = g.attributes.normal, corner = new Map(), at = i => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`, sum = new THREE.Vector3(), own = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const k = at(i); corner.set(k, (corner.get(k) ?? new THREE.Vector3()).add(own.fromBufferAttribute(n, i))); }
  for (let i = 0; i < p.count; i++) { sum.copy(corner.get(at(i))).normalize().multiplyScalar(2.2).add(own.fromBufferAttribute(n, i)).normalize(); n.setXYZ(i, sum.x, sum.y, sum.z); }
  return g;
})();

const GREY = new THREE.Color(0x9a968c), MOSSY = new THREE.Color(0x6f7f48), WET = new THREE.Color(0x858176);
const stones = [];                               // `y` is the middle of a stone: half of it is in the ground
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
    stones.push({ x, y: water + 0.07 - size * 0.4, z, sx: size, sy: size * 0.82, sz: size * (0.8 + r() * 0.25), turn: r() * 6.283, tip: 0, moss: 0, wet: false });
  }
}
standing(stones, (s, put) => put(s.x, s.z, 0.6, 0.08 + 0.8 * s.sx, 0.8 * s.sx));
instances(lump, rock, stones, (s, d, tint) => {
  d.position.set(s.x, s.y, s.z); d.rotation.set(s.tip, s.turn, s.tip * 0.6); d.scale.set(s.sx, s.sy, s.sz);
  tint.copy(s.wet ? WET : GREY).lerp(MOSSY, s.moss * 0.7).multiplyScalar(0.85 + (s.turn % 1) * 0.3);
  return true;
}, { far: 130, size: 80, shadow: true });

// ── drains ──
// Everything of one material is one mesh: there are only a handful of crossings on a map.
const concrete = dress(new THREE.MeshStandardMaterial({ map: rockMap, color: 0xcfcabd, roughness: 1, side: THREE.DoubleSide }), { canopy: 'full', key: 'concrete' });
const dark = new THREE.MeshBasicMaterial({ color: 0x07090a, side: THREE.DoubleSide });
const built = dress(weather(new THREE.MeshStandardMaterial({ color: 0x7e7d77, roughness: 0.95 })), { canopy: 'full', closed: UNDERSIDE, key: 'boulder' });       // the boulders' rock, with their moss and grain, and their shader
const parts = { rock: [], concrete: [], dark: [] };
// A roughly squared stone standing on y = 0: a box whose corners and edges are knocked about, no two alike.
const hewn = (w, h, d, n = 2) => {               // n: into how many pieces an edge is cut, at the least
  const g = new THREE.BoxGeometry(w, h, d, Math.max(n, Math.round(w / 0.3)), n, n), p = g.attributes.position, one = r() * 100;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), jut = (a, b) => Math.sin(x * 11.3 + one * a) * Math.sin(z * 9.7 + y * 14.1 + one * b);
    const corner = (Math.abs(x) > w * 0.45) + (Math.abs(y) > h * 0.45) + (Math.abs(z) > d * 0.45), k = corner === 3 ? 0.9 : corner === 2 ? 0.96 : 1;
    p.setXYZ(i, x * k + jut(1, 2) * 0.03, y * (corner > 1 ? 0.93 : 1) + jut(3, 1) * h * 0.09 + h / 2, z * k + jut(2, 3) * 0.03);
  }
  return g;
};
// Put a piece at a mouth: `out` is the way the mouth faces (level), x runs across it and z out of it.
const place = (list, g, at, out, x = 0, y = 0, z = 0, turn = 0) => {
  g.rotateY(turn);
  g.translate(x, y, z);
  g.rotateY(Math.atan2(out[0], out[1]));
  g.translate(at.x, at.y, at.z);
  g = g.index ? g.toNonIndexed() : g;
  if (list === parts.rock) g.computeVertexNormals();   // split stone: each face flat
  list.push(g);
};
for (const c of crossings) if (c.kind !== 'ford') {
  for (const at of [c.a, c.b]) if (at) {
    // The mouth stands at the foot of the bank, clear of it. Behind it, as far as the bank does not cover the
    // drain yet, its roof goes on, with rough stones packed down either side of it.
    const { out } = at, high = c.kind === 'pipe' ? 0.68 : 0.5, run = Math.hypot(c.x - at.x, c.z - at.z) || 1;
    const spot = (x, z) => [at.x + out[0] * z + out[1] * x, at.z + out[1] * z - out[0] * x];
    // Each row is a little lower over the bed than the one before it, and lower still where it comes near the trail, which lies no higher than its own level.
    for (let z = -0.74, top = high; z > -4; z -= 0.4) {
      const floor = (c.y - at.y) * Math.min(1, (-0.74 - z) / run);           // the bed falls on its way under the trail, or has come down from there
      const bare = (x, up) => { const [px, pz] = spot(x, z); return groundAt(px, pz) < at.y + floor + up && trailEdge(px, pz) > 0.4; };
      for (const side of [-1, 1]) for (const [x, h] of [[0.48, top], [0.84, top - high * 0.45]])
        if (bare(side * x, h - 0.1)) place(parts.rock, hewn(0.34 + r() * 0.16, h + 0.2, 0.42 + r() * 0.12, 1), at, out, side * (x + r() * 0.1), floor - 0.2 - r() * 0.1, z, (r() - 0.5) * 0.7);
      if (bare(0, top + 0.02)) place(parts.rock, hewn(0.82 + r() * 0.26, top + 0.25, 0.46, 1), at, out, (r() - 0.5) * 0.16, floor - 0.17, z, (r() - 0.5) * 0.2);
      const level = c.level - at.y - floor - 0.14 + Math.max(0, trailEdge(...spot(0, z - 0.4)) - 0.5) * 0.35;
      top = Math.max(0.3, top - 0.14, Math.min(top - 0.05, level));
    }
    if (c.kind === 'pipe') {
      // the end of a concrete pipe standing out of the bank, with its wall's thickness and the dark inside it
      const R = 0.36, STICK = 0.35, BACK = 0.75;
      place(parts.concrete, new THREE.CylinderGeometry(R, R, STICK + BACK, 16, 1, true).rotateX(Math.PI / 2), at, out, 0, R * 0.8, (STICK - BACK) / 2);
      place(parts.concrete, new THREE.RingGeometry(R * 0.84, R, 16), at, out, 0, R * 0.8, STICK);
      place(parts.dark, new THREE.CircleGeometry(R * 0.84, 16), at, out, 0, R * 0.8, STICK - 0.3);
      // set in a low wall of rough stones that holds the bank back: some to either side, some across the top
      for (const side of [-1, 1]) for (let n = 0; n < 2; n++) {
        const w = 0.42 + r() * 0.16, x = side * (R + 0.2 + r() * 0.06);
        place(parts.rock, hewn(w, 0.4, 0.42), at, out, x, -0.06 + n * 0.36, -0.12 - n * 0.06, (r() - 0.5) * 0.2);
      }
      for (const x of [-0.3, 0.3]) place(parts.rock, hewn(0.62, 0.3, 0.44), at, out, x + (r() - 0.5) * 0.08, R * 1.8 - 0.04, -0.16, (r() - 0.5) * 0.16);
    } else {
      // a stone drain: two stones on edge and a slab across them, the dark between
      const GAP = 0.8, HIGH = 0.42;
      for (const side of [-1, 1]) {
        place(parts.rock, hewn(0.32, HIGH + 0.26, 0.7), at, out, side * (GAP / 2 + 0.13), -0.24, -0.15, (r() - 0.5) * 0.12);
        // and a rough stone or two beside them, stepping back into the bank
        place(parts.rock, hewn(0.4 + r() * 0.12, HIGH + 0.2, 0.42), at, out, side * (GAP / 2 + 0.46), -0.28, -0.3 - r() * 0.1, side * 0.25 + (r() - 0.5) * 0.2);
      }
      const slab = 0.58 + r() * 0.2;                               // two flags side by side over the gap, bedded into the bank
      place(parts.rock, hewn(slab, 0.18, 0.86), at, out, (slab - GAP - 0.62) / 2, HIGH - 0.03, -0.2, (r() - 0.5) * 0.06);
      place(parts.rock, hewn(GAP + 0.6 - slab, 0.16, 0.8), at, out, slab / 2 + 0.01, HIGH - 0.03, -0.2, (r() - 0.5) * 0.06);
      for (const x of [-0.42, 0.05, 0.46]) place(parts.rock, hewn(0.36 + r() * 0.12, 0.2, 0.3), at, out, x + (r() - 0.5) * 0.08, HIGH + 0.08, -0.52, (r() - 0.5) * 0.4);
      place(parts.dark, new THREE.PlaneGeometry(GAP, HIGH), at, out, 0, HIGH / 2, -0.4);
      for (const side of [-1, 1]) {
        const size = 0.17 + r() * 0.12;
        place(parts.rock, lump.clone().scale(size, size, size), at, out, side * (GAP / 2 + 0.5 + r() * 0.2), 0.08, 0.05 + r() * 0.2, r() * 6.283);
      }
    }
  }
}
for (const [name, material] of [['rock', built], ['concrete', concrete], ['dark', dark]]) {
  if (!parts[name].length) continue;
  const mesh = new THREE.Mesh(mergeGeometries(parts[name]), material);
  mesh.castShadow = name !== 'dark'; mesh.receiveShadow = name !== 'dark';
  scene.add(mesh);
}

lap('crossings');
