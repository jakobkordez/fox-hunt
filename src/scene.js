// Everything you see in 3D: the terrain and what stands on it, and the receiver at the side of the view.

import * as THREE from 'three';
import { CFG, rng } from './config.js';
import {
  GRID, EXT, GN, GN1, GH, groundAt, slopeAt, vegClass, marshAt, fernAt, trails, streams, trees, ferns, reeds,
  fencePosts, fenceRails, cabins, boulders, foxes, finish, beacon, corridors,
} from './world.js';
import { S, player } from './state.js';

export const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const SKY = 0xb7c8cf;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 40, 300);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 700);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0xe6f0f5, 0x3b4a2c, 2.2));
const sun = new THREE.DirectionalLight(0xfff0d0, 1.6);
sun.position.set(200, 300, 120);
scene.add(sun);
const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
const place = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };

// ── ground: tinted by what grows there; steep faces show bare earth, marshes are dark and wet ──
{
  const pos = new Float32Array(GN1 * GN1 * 3), colr = new Float32Array(GN1 * GN1 * 3), idx = new Uint32Array(GN * GN * 6);
  const tint = [new THREE.Color(0x86a04a), new THREE.Color(0x57693b), new THREE.Color(0x44552f)];
  const marsh = new THREE.Color(0x4d6150), fern = new THREE.Color(0x4f7a36), scree = new THREE.Color(0x7d735f), c = new THREE.Color();
  for (let iz = 0; iz < GN1; iz++) for (let ix = 0; ix < GN1; ix++) {
    const i = ix + GN1 * iz, x = -EXT + ix * GRID, z = -EXT + iz * GRID;
    pos[i * 3] = x; pos[i * 3 + 1] = GH[i]; pos[i * 3 + 2] = z;
    c.copy(marshAt(x, z) ? marsh : fernAt(x, z) ? fern : tint[vegClass(x, z)]);
    c.lerp(scree, Math.max(0, Math.min(0.75, (slopeAt(x, z) - 0.38) * 3)));
    c.multiplyScalar(0.93 + rng() * 0.14);
    colr[i * 3] = c.r; colr[i * 3 + 1] = c.g; colr[i * 3 + 2] = c.b;
  }
  let k = 0;
  for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) {
    const a = ix + GN1 * iz, b = a + GN1, d = a + 1, cc = b + 1;
    idx[k++] = a; idx[k++] = b; idx[k++] = d; idx[k++] = b; idx[k++] = cc; idx[k++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, lambert(0xffffff, { vertexColors: true })));
}

// ── trails and streams: ribbons draped on the ground ──
function ribbons(lines, lift, offset) {            // lines: { pts, half, color }
  const pos = [], colr = [], idx = [], c = new THREE.Color();
  for (const { pts, half, color } of lines) {
    const base = pos.length / 3;
    c.set(color);
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, px = -(b.z - a.z) / l * half, pz = (b.x - a.x) / l * half;
      for (const s of [1, 0, -1]) {                 // left edge, centre, right edge
        const x = p.x + px * s, z = p.z + pz * s;
        pos.push(x, groundAt(x, z) + lift, z); colr.push(c.r, c.g, c.b);
      }
      if (i) { const o = base + i * 3; idx.push(o - 3, o - 2, o, o - 2, o + 1, o, o - 2, o - 1, o + 1, o - 1, o + 2, o + 1); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, lambert(0xffffff, { vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset })));
}
ribbons(streams.map(pts => ({ pts, half: 0.75, color: 0x4a7fa8 })), 0.05, -1);
ribbons(trails.map(t => ({ pts: t.pts, half: t.type.half, color: t.type.color })), 0.09, -3);

// ── plants and fences, instanced ──
// Instances are grouped into square chunks of ground, one mesh per chunk, so the renderer can skip
// what is behind you and render() can hide what is lost in the fog. `far` is how far away the kind
// of thing is still worth drawing; `at` gives an item's position when it is not the item itself.
const CHUNK = 160, chunks = [], dummy = new THREE.Object3D();
function instances(geo, mat, items, set, far = 320, at = it => it) {
  const buckets = new Map(), col = new THREE.Color();
  for (const it of items) {
    const p = at(it), key = Math.floor(p.x / CHUNK) + ',' + Math.floor(p.z / CHUNK);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(it);
  }
  for (const [key, list] of buckets) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, n) => {
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      if (set(it, dummy, col)) mesh.setColorAt(n, col);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    const [cx, cz] = key.split(',').map(Number);
    chunks.push({ mesh, x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK, far: far + CHUNK * 0.75 });
    scene.add(mesh);
  }
}
{
  // trees: forest is open under the canopy, thickets are dense young growth
  const trunkG = new THREE.CylinderGeometry(0.16, 0.24, 3.2, 6); trunkG.translate(0, 1.6, 0);
  const crownG = new THREE.ConeGeometry(1.8, 7.5, 7);            crownG.translate(0, 6.6, 0);
  const stand = (t, d) => { d.position.set(t.x, groundAt(t.x, t.z) - 0.1, t.z); d.rotation.y = t.rot; d.scale.setScalar(t.k); };
  instances(trunkG, lambert(0x5b4632), trees, (t, d) => { stand(t, d); });
  instances(crownG, lambert(0xffffff), trees, (t, d, col) => {
    stand(t, d);
    col.setHSL(0.30 + t.hue * 0.06, 0.42 + t.sat * 0.15, (t.cls === 2 ? 0.15 : 0.20) + t.lit * 0.09);
    return true;
  });
  // ferns: a knee-high rosette of six arching fronds
  const frondPos = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.283 + (i % 2) * 0.3, c = Math.cos(a), s = Math.sin(a), w = 0.1;
    const l = [c * 0.3 - s * w, 0.36, s * 0.3 + c * w], r = [c * 0.3 + s * w, 0.36, s * 0.3 - c * w];
    frondPos.push(0, 0, 0, ...l, ...r, ...l, c * 0.64, 0.2, s * 0.64, ...r);
  }
  const fernG = new THREE.BufferGeometry();
  fernG.setAttribute('position', new THREE.Float32BufferAttribute(frondPos, 3));
  fernG.computeVertexNormals();
  instances(fernG, lambert(0xffffff, { side: THREE.DoubleSide }), ferns, (f, d, col) => {
    d.position.set(f.x, groundAt(f.x, f.z), f.z); d.rotation.y = f.rot; d.scale.setScalar(f.k);
    col.setHSL(0.27 + (f.k % 0.1) * 0.4, 0.55, 0.26 + (f.rot % 1) * 0.1);
    return true;
  }, 150);
  // reeds standing in the marshes
  const reedG = new THREE.ConeGeometry(0.1, 1.2, 4); reedG.translate(0, 0.6, 0);
  instances(reedG, lambert(0xa39b52), reeds, (r, d) => { d.position.set(r.x, groundAt(r.x, r.z) - 0.05, r.z); d.scale.set(r.k, r.k, r.k); }, 200);
  // fences: posts with two rails
  const postG = new THREE.BoxGeometry(0.1, 1.25, 0.1); postG.translate(0, 0.55, 0);
  const railG = new THREE.BoxGeometry(0.04, 0.09, 1);
  const wood = lambert(0x7a6a55);
  instances(postG, wood, fencePosts, (p, d) => { d.position.set(p.x, groundAt(p.x, p.z), p.z); });
  const rails = fenceRails.flatMap(([a, b]) => [0.5, 0.95].map(h => ({ a, b, h })));
  const to = new THREE.Vector3();
  instances(railG, wood, rails, ({ a, b, h }, d) => {
    const ya = groundAt(a.x, a.z) + h, yb = groundAt(b.x, b.z) + h;
    d.position.set((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2);
    d.lookAt(to.set(b.x, yb, b.z));
    d.scale.z = Math.hypot(b.x - a.x, yb - ya, b.z - a.z);
  }, 320, r => r.a);

  // corridor tapes: stakes every 5 m down both sides, red-and-white tape between them
  const stakes = [], tapes = [];
  for (const [a, b] of corridors) {
    const len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, n = Math.round(len / 5);
    for (const side of [-2, 2]) {
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const p = { x: a.x + ux * len * i / n - uz * side, z: a.z + uz * len * i / n + ux * side };
        stakes.push(p);
        if (prev) tapes.push({ a: prev, b: p, red: i % 2 === 0 });
        prev = p;
      }
    }
  }
  const stakeG = new THREE.CylinderGeometry(0.02, 0.02, 1.1, 5); stakeG.translate(0, 0.55, 0);
  instances(stakeG, lambert(0xe8e8e8), stakes, (p, d) => { d.position.set(p.x, groundAt(p.x, p.z), p.z); });
  instances(new THREE.BoxGeometry(0.02, 0.07, 1), lambert(0xffffff), tapes, ({ a, b, red }, d, col) => {
    const ya = groundAt(a.x, a.z) + 1, yb = groundAt(b.x, b.z) + 1;
    d.position.set((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2);
    d.lookAt(to.set(b.x, yb, b.z));
    d.scale.z = Math.hypot(b.x - a.x, yb - ya, b.z - a.z);
    col.set(red ? 0xd62828 : 0xf4f4f4);
    return true;
  }, 320, t => t.a);
}

// ── cabins ──
{
  const wallG = new THREE.BoxGeometry(6, 3.6, 4.5), doorG = new THREE.BoxGeometry(1, 2, 0.1);
  const roofG = new THREE.CylinderGeometry(3, 3, 6.8, 3); roofG.rotateY(Math.PI / 2); roofG.rotateZ(Math.PI / 2); roofG.scale(1, 0.45, 1);
  const wall = lambert(0x6f4c30), roof = lambert(0x3b2b24), door = lambert(0x2a1d14);
  for (const c of cabins) {
    const g = new THREE.Group();
    g.add(place(new THREE.Mesh(wallG, wall), 0, 1.2, 0), place(new THREE.Mesh(roofG, roof), 0, 3.675, 0),
      place(new THREE.Mesh(doorG, door), 0, 1.0, 2.26));
    g.position.set(c.x, groundAt(c.x, c.z), c.z); g.rotation.y = c.rot;
    scene.add(g);
  }
}

// ── boulders ──
{
  const g = new THREE.IcosahedronGeometry(1, 1), mat = lambert(0x8b8d88, { flatShading: true });
  for (const b of boulders) {
    const mesh = place(new THREE.Mesh(g, mat), b.x, groundAt(b.x, b.z) + b.r * 0.25, b.z);
    mesh.scale.set(b.r, b.r * 0.8, b.r * 1.1); mesh.rotation.y = b.x;
    scene.add(mesh);
  }
}

// ── controls: orange-and-white prism on a stake with an antenna wire, at every fox and at the
// beacon. The start and the finish line get a gate. ──
{
  const prismG = new THREE.CylinderGeometry(0.2, 0.2, 0.15, 3), stakeG = new THREE.CylinderGeometry(0.015, 0.015, 1, 5);
  const wireG = new THREE.CylinderGeometry(0.008, 0.008, 6, 4), postG = new THREE.CylinderGeometry(0.06, 0.06, 3, 6);
  const white = lambert(0xffffff), orange = lambert(0xff6a00), dark = lambert(0x333333), red = lambert(0xd62828);
  const control = p => {
    const g = new THREE.Group();
    g.add(place(new THREE.Mesh(prismG, white), 0, 1.075, 0), place(new THREE.Mesh(prismG, orange), 0, 0.925, 0),
      place(new THREE.Mesh(stakeG, dark), 0, 0.5, 0), place(new THREE.Mesh(wireG, dark), 0.6, 3, 0));
    g.position.set(p.x, groundAt(p.x, p.z), p.z);
    scene.add(g);
    return g;
  };
  foxes.forEach(control);
  control(beacon);
  const bannerG = new THREE.BoxGeometry(4.6, 0.7, 0.05), blue = lambert(0x1d5fb0);
  corridors.forEach(([a, b], i) => {               // gate across the corridor: start line, finish line
    const p = i ? b : a, g = new THREE.Group();
    g.add(place(new THREE.Mesh(postG, white), -2.2, 1.5, 0), place(new THREE.Mesh(postG, white), 2.2, 1.5, 0),
      place(new THREE.Mesh(bannerG, i ? red : blue), 0, 2.75, 0));
    g.position.set(p.x, groundAt(p.x, p.z), p.z);
    g.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    scene.add(g);
  });
}

// ── the receiver ──
// Modelled whole and shown at the side of the view (no hand): body with a pistol grip, the ferrite
// rod in its tube along the top (the null axis), a telescopic sense whip, gain knob and headphone
// socket on the rear panel, two sense buttons, and a red arrow on the side that is loud with sense.
// `rxTurn` is what turns: rotation.y = 0 is rod forward, +90° (left sense button) puts the red
// arrow forward, -90° (right sense button) puts it backward.
scene.add(camera);
const RX_HOME = [-0.3, -0.17, -0.6];
const rxHolder = new THREE.Group(), rxTurn = new THREE.Group(), rxKnob = new THREE.Group();
let rxButtonL, rxButtonR;
{
  const mesh = (geo, mat, x, y, z) => place(new THREE.Mesh(geo, mat), x, y, z);
  const cyl = (r1, r2, h, seg = 12) => new THREE.CylinderGeometry(r1, r2, h, seg);
  const alongZ = g => { g.rotateX(Math.PI / 2); return g; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const shell = lambert(0x30363b), panel = lambert(0x4d565c), rubber = lambert(0x151617), tube = lambert(0xd9d6c8);
  const chrome = lambert(0xc9ccd0), red = lambert(0xe03030), yellow = lambert(0xf2c230), white = lambert(0xf4f4f4);
  const arrowG = new THREE.ConeGeometry(0.014, 0.034, 4); arrowG.rotateZ(-Math.PI / 2);

  rxTurn.add(
    // body with front and rear panels
    mesh(box(0.06, 0.046, 0.19), shell, 0, 0.023, 0),
    mesh(box(0.054, 0.04, 0.004), panel, 0, 0.023, 0.096),
    mesh(box(0.054, 0.04, 0.004), panel, 0, 0.023, -0.096),
    // ferrite rod in its tube, on two saddles, with end caps
    mesh(alongZ(cyl(0.013, 0.013, 0.25, 14)), tube, 0, 0.064, 0),
    mesh(alongZ(cyl(0.0146, 0.0146, 0.014, 14)), rubber, 0, 0.064, 0.124),
    mesh(alongZ(cyl(0.0146, 0.0146, 0.014, 14)), rubber, 0, 0.064, -0.124),
    mesh(box(0.03, 0.012, 0.014), rubber, 0, 0.05, 0.06),
    mesh(box(0.03, 0.012, 0.014), rubber, 0, 0.05, -0.06),
    // sense whip: base, two telescopic sections and a tip
    mesh(cyl(0.006, 0.007, 0.02), rubber, -0.02, 0.056, -0.08),
    mesh(cyl(0.003, 0.003, 0.12, 6), chrome, -0.02, 0.126, -0.08),
    mesh(cyl(0.002, 0.002, 0.11, 6), chrome, -0.02, 0.24, -0.08),
    mesh(new THREE.SphereGeometry(0.004, 8, 6), chrome, -0.02, 0.297, -0.08),
    // red stripe and arrow: the side that is loud with sense
    mesh(box(0.002, 0.008, 0.1), red, 0.031, 0.028, -0.03),
    mesh(arrowG, red, 0.047, 0.028, -0.03),
    // pistol grip, headphone socket
    mesh(cyl(0.016, 0.018, 0.105), rubber, 0, -0.052, 0.01),
    mesh(alongZ(cyl(0.005, 0.005, 0.012, 8)), chrome, 0.016, 0.012, 0.103));
  // headphone lead, curling down out of view
  const lead = new THREE.CatmullRomCurve3([[0.016, 0.012, 0.108], [0.02, 0.0, 0.15], [0.03, -0.1, 0.2], [0.02, -0.26, 0.3]].map(p => new THREE.Vector3(...p)));
  rxTurn.add(new THREE.Mesh(new THREE.TubeGeometry(lead, 16, 0.0022, 6), rubber));
  // gain knob on the rear panel, facing you; its white pointer turns with the gain
  rxKnob.add(mesh(alongZ(cyl(0.014, 0.014, 0.012, 16)), rubber, 0, 0, 0), mesh(box(0.003, 0.012, 0.002), white, 0, 0.007, 0.0065));
  rxKnob.position.set(-0.012, 0.024, 0.104);
  // two sense buttons on top of the body, either side of the rod tube
  rxButtonL = mesh(cyl(0.007, 0.007, 0.008, 10), yellow, -0.021, 0.05, 0.076);
  rxButtonR = mesh(cyl(0.007, 0.007, 0.008, 10), yellow, 0.021, 0.05, 0.076);
  rxTurn.add(rxKnob, rxButtonL, rxButtonR);
  rxHolder.add(rxTurn);
  rxHolder.position.set(...RX_HOME);
  camera.add(rxHolder);
}

export function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

export function render() {
  camera.position.set(player.x, groundAt(player.x, player.z) + 1.7, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  for (const c of chunks) c.mesh.visible = Math.hypot(c.x - player.x, c.z - player.z) < c.far;
  // receiver: its turn, the stride bob, the gain pointer and the sense buttons
  rxTurn.rotation.y = S.rxAngle;
  rxHolder.position.set(RX_HOME[0] + Math.cos(S.bobT / 2) * 0.006 * S.bobAmp, RX_HOME[1] + Math.abs(Math.sin(S.bobT / 2)) * 0.012 * S.bobAmp, RX_HOME[2]);
  rxKnob.rotation.z = 2.3 - 4.6 * (S.gainDb - CFG.gainMin) / (CFG.gainMax - CFG.gainMin);
  rxButtonL.position.y = S.senseDir === 1 ? 0.047 : 0.05;
  rxButtonR.position.y = S.senseDir === -1 ? 0.047 : 0.05;
  renderer.render(scene, camera);
}
