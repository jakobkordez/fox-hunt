// Things people put in the forest: cabins, fences, the course's tapes, gates and control flags.
// Boulders are here too.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundAt, cabins, boulders, fencePosts, fenceRails, foxes, beacon, corridors } from '../world.js';
import { scene, place } from './stage.js';
import { rockMap, rockNormal, logMap, logNormal, roofMap, flagMap } from './textures.js';
import { instances } from './instancing.js';

const matte = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
const add = (group, geo, mat, x, y, z) => {
  const m = place(new THREE.Mesh(geo, mat), x, y, z);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  return m;
};
const repeated = (tex, x, y) => { const t = tex.clone(); t.repeat.set(x, y); t.needsUpdate = true; return t; };

// ── cabins: log walls on a stone footing, shingle roof with eaves, door, windows, chimney ──
{
  const logs = new THREE.MeshStandardMaterial({ map: repeated(logMap, 2, 1), normalMap: repeated(logNormal, 2, 1), roughness: 0.9 });
  const gable = new THREE.MeshStandardMaterial({ map: repeated(logMap, 1, 0.6), roughness: 0.9 });
  const shingles = new THREE.MeshStandardMaterial({ map: repeated(roofMap, 4, 2), roughness: 0.85 });
  const stone = new THREE.MeshStandardMaterial({ map: rockMap, normalMap: rockNormal, roughness: 0.95 });
  const plank = matte(0x3a2a1e), frame = matte(0xd8d2c2);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2730, roughness: 0.08, metalness: 0.2 });
  const wallG = new THREE.BoxGeometry(6, 3, 4.5), footG = new THREE.BoxGeometry(6.3, 0.9, 4.8);
  const gableG = new THREE.CylinderGeometry(3, 3, 5.98, 3); gableG.rotateY(Math.PI / 2); gableG.rotateZ(Math.PI / 2); gableG.scale(1, 0.45, 1);
  const slabG = new THREE.BoxGeometry(7.2, 0.14, 3.85), ridgeG = new THREE.BoxGeometry(7.2, 0.12, 0.3);
  const pitch = Math.atan2(2.03, 2.6);
  for (const c of cabins) {
    const g = new THREE.Group();
    add(g, footG, stone, 0, -0.15, 0);
    add(g, wallG, logs, 0, 1.5, 0);
    add(g, gableG, gable, 0, 3.675, 0);
    for (const side of [1, -1]) add(g, slabG, shingles, 0, 3.9, side * 1.5).rotation.x = side * pitch;
    add(g, ridgeG, plank, 0, 5.12, 0);
    add(g, new THREE.BoxGeometry(0.7, 1.6, 0.7), stone, 1.8, 4.9, -0.9);
    add(g, new THREE.BoxGeometry(1.2, 2.15, 0.1), frame, 0, 1.08, 2.25);
    add(g, new THREE.BoxGeometry(1, 2, 0.1), plank, 0, 1.0, 2.28);
    for (const [x, z, turn] of [[-1.9, 2.25, 0], [1.9, 2.25, 0], [3, 0, Math.PI / 2], [-3, 0, Math.PI / 2]]) {
      const f = add(g, new THREE.BoxGeometry(1.1, 1, 0.08), frame, x, 1.7, z), p = add(g, new THREE.BoxGeometry(0.9, 0.8, 0.1), glass, x, 1.7, z);
      f.rotation.y = p.rotation.y = turn;
    }
    g.position.set(c.x, groundAt(c.x, c.z), c.z); g.rotation.y = c.rot;
    scene.add(g);
  }
}

// ── boulders: lumpy, weathered, mossy on top ──
{
  const mat = new THREE.MeshStandardMaterial({ map: rockMap, normalMap: rockNormal, roughness: 0.95, vertexColors: true });
  const shapes = [1.3, 2.9, 4.7].map(s => {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('normal')), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const lump = 1 + 0.2 * Math.sin(x * 2.3 + s) * Math.sin(y * 1.9 + s * 2) * Math.sin(z * 2.6 + s * 3) + 0.1 * Math.sin(x * 5.1 + s * 4) * Math.sin(z * 4.7 + y * 3.3);
      p.setXYZ(i, x * lump, Math.max(-0.45, y * lump * 0.8), z * lump);
    }
    g.computeVertexNormals();
    const n = g.attributes.normal, c = new Float32Array(p.count * 3), stone = new THREE.Color(0xa9a7a0), moss = new THREE.Color(0x4c5a2c), out = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      out.copy(stone).lerp(moss, Math.max(0, Math.min(0.85, (n.getY(i) - 0.45) * 2.2 + 0.25 * Math.sin(p.getX(i) * 6 + p.getZ(i) * 5))));
      c[i * 3] = out.r; c[i * 3 + 1] = out.g; c[i * 3 + 2] = out.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  });
  boulders.forEach((b, i) => {
    const mesh = place(new THREE.Mesh(shapes[i % shapes.length], mat), b.x, groundAt(b.x, b.z) + b.r * 0.2, b.z);
    mesh.scale.set(b.r, b.r, b.r * 1.1); mesh.rotation.y = b.x;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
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
  const postG = new THREE.CylinderGeometry(0.06, 0.07, 1.3, 6); postG.translate(0, 0.55, 0);
  const railG = new THREE.BoxGeometry(0.045, 0.1, 1.04), wood = matte(0x86796a);
  instances(postG, wood, fencePosts, (p, d) => { d.position.set(p.x, groundAt(p.x, p.z), p.z); d.rotation.y = p.x; }, { far: 300, shadow: true });
  for (const h of [0.5, 0.95])
    instances(railG, wood, fenceRails.map(([a, b]) => ({ a, b })), span(h), { far: 300, shadow: true, at: r => r.a });
}

// ── corridor tapes: stakes every 5 m down both sides of the trail, red-and-white tape sagging between them ──
{
  const stakes = [], tapes = [];
  for (const { pts, half } of corridors) {
    const side = Math.max(2, half + 0.9), last = pts.length - 1;
    for (const s of [-side, side]) {
      let prev = null, n = 0;
      for (let i = 0; i <= last; i += Math.min(5, Math.max(1, last - i))) {
        const a = pts[Math.max(0, i - 2)], b = pts[Math.min(last, i + 2)], len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const p = { x: pts[i].x - (b.z - a.z) / len * s, z: pts[i].z + (b.x - a.x) / len * s };
        stakes.push(p);
        if (prev) tapes.push({ a: prev, b: p, red: n % 2 === 0 });
        prev = p; n++;
        if (i === last) break;
      }
    }
  }
  const stakeG = new THREE.CylinderGeometry(0.018, 0.018, 1.1, 5); stakeG.translate(0, 0.55, 0);
  instances(stakeG, matte(0xdedede), stakes, (p, d) => { d.position.set(p.x, groundAt(p.x, p.z), p.z); }, { far: 250, shadow: true });
  const lay = span(1);
  instances(new THREE.BoxGeometry(0.004, 0.075, 1), matte(0xffffff, { side: THREE.DoubleSide }), tapes, (t, d, tint) => {
    lay(t, d);
    tint.set(t.red ? 0xd42626 : 0xf2f2f2);
    return true;
  }, { far: 250, at: t => t.a });
}

// ── controls: the orange-and-white prism on a stake. Foxes and the beacon also have the
// transmitter box at the foot and its antenna wire going up into the trees. ──
{
  const flag = flagMap.clone(); flag.wrapS = THREE.RepeatWrapping; flag.repeat.set(3, 1); flag.needsUpdate = true;
  const prismG = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 3, 1, true), stakeG = new THREE.CylinderGeometry(0.012, 0.012, 1.15, 5);
  const wireG = new THREE.CylinderGeometry(0.006, 0.006, 7, 4), boxG = new THREE.BoxGeometry(0.26, 0.14, 0.18);
  const cloth = matte(0xffffff, { map: flag, side: THREE.DoubleSide }), steel = matte(0x3a3a3a), olive = matte(0x4a5238);
  for (const p of [...foxes, beacon]) {
    const g = new THREE.Group();
    add(g, prismG, cloth, 0, 1.0, 0);
    add(g, stakeG, steel, 0, 0.575, 0);
    add(g, boxG, olive, 0.3, 0.07, 0.1);
    add(g, wireG, steel, 0.3, 3.6, 0.1).castShadow = false;
    g.position.set(p.x, groundAt(p.x, p.z), p.z); g.rotation.y = p.x;
    scene.add(g);
  }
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
  const postG = new THREE.CylinderGeometry(0.05, 0.05, 3.1, 8), bannerG = new THREE.BoxGeometry(4.5, 0.8, 0.03), pole = matte(0xe6e6e6);
  corridors.forEach(({ pts }, i) => {
    const p = i ? pts.at(-1) : pts[0], g = new THREE.Group();
    const a = i ? pts.at(-4) ?? pts[0] : pts[0], b = i ? pts.at(-1) : pts[Math.min(3, pts.length - 1)];   // the way the trail runs through the gate
    add(g, postG, pole, -2.3, 1.55, 0); add(g, postG, pole, 2.3, 1.55, 0);
    add(g, bannerG, i ? banner('FINISH', '#c22424') : banner('START', '#1d5fb0'), 0, 2.7, 0);
    g.position.set(p.x, groundAt(p.x, p.z), p.z);
    g.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) + (i ? 0 : Math.PI);      // the lettering faces the runner coming up to it
    scene.add(g);
  });
}
