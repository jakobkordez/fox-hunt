// What is built or lying where water runs: stones along every stream, and at each place a stream
// meets a trail (see the end of world.js) either the two mouths of the drain it runs through, a
// concrete pipe under a road and a slab-roofed stone drain under a path, or the stepping stones
// of a ford.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seed, mulberry32, lap } from '../config.js';
import { groundAt, streams, crossings, CHANNEL } from '../world.js';
import { scene } from './stage.js';
import { rockMap, rockNormal } from './textures.js';
import { dress } from './shading.js';
import { instances } from './instancing.js';

const r = mulberry32((seed ^ 0x57ea3b0d) >>> 0);
const rock = dress(new THREE.MeshStandardMaterial({ map: rockMap, normalMap: rockNormal, roughness: 0.95 }), { canopy: 'full', key: 'rock' });

// ── stones: a lump a metre across before it is scaled, flatter than it is wide ──
const lump = (() => {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, bump = mulberry32(77);
  const knobs = [...Array(7)].map(() => { const a = bump() * 6.283, u = bump() * 2 - 1, s = Math.sqrt(1 - u * u); return [Math.cos(a) * s, u, Math.sin(a) * s, 0.12 + bump() * 0.2]; });
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let k = 0.82;
    for (const [kx, ky, kz, size] of knobs) k += size * Math.max(0, x * kx + y * ky + z * kz) ** 3;
    p.setXYZ(i, x * k, y * k * 0.62, z * k);
  }
  g.computeVertexNormals();
  return g;
})();

const GREY = new THREE.Color(0x9a968c), MOSSY = new THREE.Color(0x6f7f48), WET = new THREE.Color(0x5f5d57);
const stones = [];
// Along a stream: on its bed, where they stand out of the water, and on its banks.
for (const pts of streams) pts.forEach((p, i) => {
  if (p.under || i < 5 || i > pts.length - 6) return;
  const a = pts[i - 1], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
  for (let n = r() < 0.55 ? 1 + Math.floor(r() * 2.4) : 0; n > 0; n--) {
    const side = (r() * 2 - 1) * (CHANNEL.flat + CHANNEL.bank * 0.8), along = (r() - 0.5) * 1.4, size = 0.09 + r() * r() * (p.ford ? 0.12 : 0.36);
    const x = p.x + dx * along - dz * side, z = p.z + dz * along + dx * side;
    stones.push({ x, y: groundAt(x, z) + size * 0.16, z, sx: size * (0.8 + r() * 0.5), sy: size * (0.7 + r() * 0.6), sz: size * (0.8 + r() * 0.5), turn: r() * 6.283, tip: (r() - 0.5) * 0.5, moss: Math.abs(side) > 1.1 ? r() : 0, wet: Math.abs(side) < 1.2 });
  }
});
// A ford: a line of flat-topped stones across the water beside the path, a stride apart.
for (const c of crossings) if (c.kind === 'ford') {
  const water = c.y + CHANNEL.water, [tx, tz] = c.along, off = c.half + 0.55;
  for (let k = -3; k <= 3; k++) {
    const d = k * 0.62 + (r() - 0.5) * 0.12, x = c.x + tx * d - tz * off + (r() - 0.5) * 0.12, z = c.z + tz * d + tx * off + (r() - 0.5) * 0.12;
    if (groundAt(x, z) > water + 0.05) continue;                    // that one would be on the bank
    const size = 0.26 + r() * 0.07;
    stones.push({ x, y: water + 0.07 - size * 0.4, z, sx: size, sy: size * 0.65, sz: size * (0.8 + r() * 0.25), turn: r() * 6.283, tip: 0, moss: 0, wet: false });
  }
}
instances(lump, rock, stones, (s, d, tint) => {
  d.position.set(s.x, s.y, s.z); d.rotation.set(s.tip, s.turn, s.tip * 0.6); d.scale.set(s.sx, s.sy, s.sz);
  tint.copy(s.wet ? WET : GREY).lerp(MOSSY, s.moss * 0.7).multiplyScalar(0.85 + (s.turn % 1) * 0.3);
  return true;
}, { far: 130, size: 80, shadow: true });

// ── drains ──
// Everything of one material is one mesh: there are only a handful of crossings on a map.
const concrete = dress(new THREE.MeshStandardMaterial({ map: rockMap, color: 0xcfcabd, roughness: 1, side: THREE.DoubleSide }), { canopy: 'full', key: 'concrete' });
const dark = new THREE.MeshBasicMaterial({ color: 0x07090a, side: THREE.DoubleSide });
const built = dress(new THREE.MeshStandardMaterial({ map: rockMap, normalMap: rockNormal, color: 0x8d897e, roughness: 0.95 }), { canopy: 'full', key: 'rock' });       // the same shader as the loose stones, darker
const parts = { rock: [], concrete: [], dark: [] };
const box = (w, h, d) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); return g; };
// Put a piece at a mouth: `out` is the way the mouth faces (level), x runs across it and z out of it.
const place = (list, g, at, out, x = 0, y = 0, z = 0, turn = 0) => {
  g.rotateY(turn);
  g.translate(x, y, z);
  g.rotateY(Math.atan2(out[0], out[1]));
  g.translate(at.x, at.y, at.z);
  list.push(g.index ? g.toNonIndexed() : g);
};
for (const c of crossings) if (c.kind !== 'ford') {
  const run = Math.hypot(c.b.x - c.a.x, c.b.z - c.a.z) || 1, ax = (c.b.x - c.a.x) / run, az = (c.b.z - c.a.z) / run;
  for (const [at, out] of [[c.a, [-ax, -az]], [c.b, [ax, az]]]) {
    if (c.kind === 'pipe') {
      // the end of a concrete pipe standing out of the bank, with its wall's thickness and the dark inside it
      const R = 0.36, STICK = 0.45, BACK = 1.3;
      place(parts.concrete, new THREE.CylinderGeometry(R, R, STICK + BACK, 16, 1, true).rotateX(Math.PI / 2), at, out, 0, R * 0.8, (STICK - BACK) / 2);
      place(parts.concrete, new THREE.RingGeometry(R * 0.84, R, 16), at, out, 0, R * 0.8, STICK);
      place(parts.dark, new THREE.CircleGeometry(R * 0.84, 16), at, out, 0, R * 0.8, STICK - 0.3);
      for (const side of [-1, 1]) for (let n = 0; n < 3; n++) {            // rocks packed round it
        const size = 0.2 + r() * 0.16;
        place(parts.rock, lump.clone().scale(size, size * 0.9, size), at, out, side * (R + 0.1 + n * 0.3 + r() * 0.1), 0.05 + (n === 0 ? r() * 0.25 : 0), -0.1 - n * 0.12 + r() * 0.2, r() * 6.283);
      }
    } else {
      // a stone drain: two stones on edge and a slab across them, the dark between
      const GAP = 0.8, HIGH = 0.42;
      for (const side of [-1, 1]) place(parts.rock, box(0.3, HIGH + 0.06, 0.7), at, out, side * (GAP / 2 + 0.13), -0.06, -0.15, (r() - 0.5) * 0.12);
      place(parts.rock, box(GAP + 0.75, 0.17, 0.8), at, out, 0, HIGH - 0.02, -0.14, (r() - 0.5) * 0.08);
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
