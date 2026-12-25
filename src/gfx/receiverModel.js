// The 80 m receivers, modelled whole and shown at the side of the view (no hand). There are two to
// carry, and they differ in looks only: the signal, the null and the sense are the same.
//   rod:  a ferrite rod in its tube along the top of the body. The null is along the rod.
//   loop: a shielded loop standing on the body. The null is through the loop, so with the null
//         ahead you look through the ring, and with sense you see it edge on.
// Both have a telescopic sense whip, a gain knob, a fox / finish switch with its lamp and a
// headphone socket on the rear panel, two sense buttons, and a red arrow on the side that is loud
// with sense. `turn` is what turns: rotation.y = 0 is the null axis forward, +90° (left sense
// button) puts the red arrow forward, -90° (right sense button) puts it backward.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG } from '../config.js';
import { S } from '../state.js';
import { camera, place } from './stage.js';
import { receiverPanel, receiverName, hammerMap } from './textures.js';

const holder = new THREE.Group(), turn = new THREE.Group();
const SWEEP = 2.3;                                 // the gain knob turns this far each way, in radians

const plastic = (color, roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
const metal = (color, roughness = 0.3) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 1 });
const printed = map => new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.2 });
const cyl = (r1, r2, h, seg = 16) => new THREE.CylinderGeometry(r1, r2, h, seg);
const rounded = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);
const HALF = Math.PI / 2;
// Lay a texture over a box by the metre, each face from straight on, so a finish is not stretched along the long sides.
function byTheMetre(g, tile) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i) / tile, p.getY(i) / tile);
    else if (ay >= az) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
    else uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
  }
  return g;
}

const rubber = plastic(0x121314, 0.9), red = plastic(0xd82a2a, 0.5), yellow = plastic(0xf2c21c, 0.4), white = plastic(0xf2f2f2, 0.5);
const chrome = metal(0xd5d8db, 0.22), steel = metal(0x9aa0a6, 0.42), copper = metal(0xc0733a, 0.38);
const lampMat = new THREE.MeshBasicMaterial({ color: 0x6dff7a });
const FOX_LAMP = new THREE.Color(0x6dff7a), FINISH_LAMP = new THREE.Color(0xff7ad1);
const arrowG = new THREE.ConeGeometry(0.014, 0.034, 4); arrowG.rotateZ(-HALF);

// A receiver is put together from fixed parts, which end up as one mesh per material, and a few
// moving ones (knob, buttons, switch), which stay meshes of their own.
function kit() {
  const group = new THREE.Group(), byMat = new Map();
  const m4 = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), size = new THREE.Vector3();
  return {
    part(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, scale = [1, 1, 1]) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(m4.compose(at.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), size.set(...scale)));
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(g);
    },
    live(object, x, y, z) { group.add(place(object, x, y, z)); object.traverse(o => { o.receiveShadow = true; }); return object; },
    done() {
      for (const [mat, list] of byMat) { const m = new THREE.Mesh(mergeGeometries(list), mat); m.receiveShadow = true; group.add(m); }
      return group;
    },
  };
}

// A curly headphone lead: a coil wound round a path, straightening out at both ends.
function curly(path, radius, turns, wire) {
  const centre = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p))), steps = turns * 10, out = [];
  const side = new THREE.Vector3(1, 0, 0), n = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = centre.getPoint(t), tan = centre.getTangent(t), a = t * turns * 6.283, r = radius * Math.min(1, t * 14, (1 - t) * 14);
    n.crossVectors(tan, side).normalize(); b.crossVectors(tan, n);
    out.push(p.addScaledVector(n, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r));
  }
  const coil = new THREE.CatmullRomCurve3(out);
  coil.arcLengthDivisions = steps * 4;             // or the tube cuts the corners of the coil
  return new THREE.TubeGeometry(coil, steps * 2, wire, 5);
}

// A pistol grip with finger swells and a flared butt, leaning back, with a wrist cord looped from the butt.
const gripG = new THREE.LatheGeometry([[0, -0.106], [0.017, -0.106], [0.0195, -0.102], [0.019, -0.096],
  ...Array.from({ length: 21 }, (_, i) => [0.0158 + 0.0013 * Math.cos(i / 20 * 4 * 6.283) + 0.0012 * (1 - i / 20), -0.09 + 0.09 * i / 20])]
  .map(([r, y]) => new THREE.Vector2(r, y)), 20);
function grip(k, x, y, z, band, cord) {
  const LEAN = -0.2, by = y - 0.106 * Math.cos(LEAN), bz = z + 0.106 * Math.sin(-LEAN);     // where the butt ends up
  k.part(gripG, rubber, x, y, z, LEAN, 0, 0, [1, 1, 1.28]);
  k.part(cyl(0.0185, 0.0185, 0.005, 20), band, x, by + 0.011, bz - 0.002, LEAN, 0, 0, [1, 1, 1.28]);
  const loop = new THREE.CatmullRomCurve3([[0, 0.004, 0], [-0.016, -0.03, 0.006], [-0.012, -0.085, 0.02], [0.006, -0.1, 0.026], [0.016, -0.06, 0.018], [0.008, -0.012, 0.004]]
    .map(([px, py, pz]) => new THREE.Vector3(x + px, by + py, bz + pz)), true);
  k.part(new THREE.TubeGeometry(loop, 48, 0.0017, 6, true), cord, 0, 0, 0);
}

// A telescopic whip: a rubber foot, a knurled collar, three sections and a tip, `top` above its foot.
function whip(k, x, y, z, top) {
  k.part(cyl(0.006, 0.0072, 0.018), rubber, x, y + 0.009, z);
  k.part(cyl(0.0046, 0.0046, 0.006, 10), chrome, x, y + 0.021, z);
  let from = y + 0.024;
  for (const [r, share] of [[0.003, 0.4], [0.0022, 0.35], [0.0015, 0.25]]) {
    const len = (top - 0.024) * share;
    k.part(cyl(r, r, len, 8), chrome, x, from + len / 2, z);
    k.part(cyl(r + 0.0007, r + 0.0007, 0.004, 8), steel, x, from + 0.002, z);
    from += len;
  }
  k.part(new THREE.SphereGeometry(0.0038, 10, 8), chrome, x, from, z);
}

// What is on the rear panel, the same on both: the printed plate, the gain knob with its pointer,
// the fox / finish switch, its lamp, and the socket with the headphone lead plugged in. (x, y, z)
// is the middle of the panel and `s` its size against the rod receiver's. The front gets a plate too.
function rearPanel(k, x, y, z, s, tone, ink) {
  const W = 0.052 * s, H = 0.038 * s, spot = (dx, dy) => [0.5 + dx / 0.052, 0.5 - dy / 0.038];
  const KNOB = [-0.011, 0], TOGGLE = [0.014, 0.0095], SOCKET = [0.0095, -0.0105], LAMP = [0.0215, -0.0095];
  const art = { tone, ink, sweep: SWEEP, knob: [...spot(...KNOB), 0.0125 / 0.052], toggle: spot(...TOGGLE), socket: spot(...SOCKET), lamp: spot(...LAMP) };
  k.part(new THREE.PlaneGeometry(W, H), printed(receiverPanel(art)), x, y, z);
  k.part(new THREE.PlaneGeometry(W, H), printed(receiverPanel({ ...art, controls: false })), x, y, -z, 0, Math.PI);
  const here = ([dx, dy], dz = 0) => [x + dx * s, y + dy * s, z + dz];
  // gain knob: a knurled skirt, a bright cap and a white pointer that turns with the gain
  const knob = new THREE.Group();
  const skirt = cyl(0.0125 * s, 0.0135 * s, 0.011, 28).rotateX(HALF), cap = cyl(0.0085 * s, 0.0085 * s, 0.003, 20).rotateX(HALF);
  knob.add(new THREE.Mesh(skirt, rubber), place(new THREE.Mesh(cap, steel), 0, 0, 0.0065),
    place(new THREE.Mesh(new THREE.BoxGeometry(0.003 * s, 0.0055 * s, 0.0016), white), 0, 0.0102 * s, 0.0058));
  k.live(knob, ...here(KNOB, 0.0057));
  // fox / finish switch: a nut and a bat that leans left for the foxes and right for the finish beacon
  k.part(cyl(0.0042 * s, 0.0042 * s, 0.003, 6).rotateX(HALF), steel, ...here(TOGGLE, 0.0015));
  const toggle = new THREE.Group();
  toggle.add(place(new THREE.Mesh(cyl(0.0016 * s, 0.0011 * s, 0.012, 8).rotateX(HALF), chrome), 0, 0, 0.006));
  k.live(toggle, ...here(TOGGLE, 0.002));
  k.live(new THREE.Mesh(new THREE.SphereGeometry(0.0026 * s, 10, 8), lampMat), ...here(LAMP, 0.0008));
  // headphone socket, plug and a curly lead running down out of view
  const [sx, sy, sz] = here(SOCKET);
  k.part(cyl(0.0048 * s, 0.0048 * s, 0.003, 12).rotateX(HALF), chrome, sx, sy, sz + 0.0015);
  k.part(cyl(0.0036, 0.003, 0.016, 10).rotateX(HALF), rubber, sx, sy, sz + 0.011);
  k.part(curly([[sx, sy, sz + 0.018], [sx + 0.004, sy - 0.012, sz + 0.05], [sx + 0.016, sy - 0.1, sz + 0.1], [sx + 0.006, sy - 0.27, sz + 0.2]], 0.0048, 30, 0.0014), rubber, 0, 0, 0);
  return { knob, toggle };
}

// Two sense buttons in black bezels. Returns the caps, which sink when pressed.
function senseButtons(k, x, y, z) {
  const cap = cyl(0.0068, 0.0068, 0.008, 14);
  for (const side of [-1, 1]) k.part(cyl(0.0092, 0.0092, 0.003, 14), rubber, side * x, y + 0.0015, z);
  return { buttonL: k.live(new THREE.Mesh(cap, yellow), -x, y + 0.004, z), buttonR: k.live(new THREE.Mesh(cap, yellow), x, y + 0.004, z), buttonY: y + 0.004 };
}

// The red stripe and arrow on the right side (the side that is loud with sense), and a name plate on each side.
function sides(k, hw, y, len, name) {
  k.part(new THREE.BoxGeometry(0.002, 0.007, len * 0.5), red, hw + 0.001, y - 0.011, -len * 0.14);
  k.part(arrowG, red, hw + 0.016, y - 0.011, -len * 0.14);
  const label = printed(receiverName(name));
  k.part(new THREE.PlaneGeometry(len * 0.62, len * 0.124), label, hw + 0.0004, y + 0.008, len * 0.06, 0, HALF);
  k.part(new THREE.PlaneGeometry(len * 0.7, len * 0.14), label, -hw - 0.0004, y, 0, 0, -HALF);
}

// ── the ferrite-rod receiver: a graphite body in orange rubber end caps, the rod in its tube on two clamps ──
function rodReceiver() {
  const k = kit(), body = plastic(0x2a2f34, 0.62), armour = plastic(0xf27a1a, 0.7), tube = plastic(0xe4dfcc, 0.45);
  k.part(rounded(0.06, 0.046, 0.18, 0.005), body, 0, 0.023, 0);
  for (const z of [-0.0875, 0.0875]) k.part(rounded(0.066, 0.052, 0.021, 0.006), armour, 0, 0.023, z);
  const moving = { ...rearPanel(k, 0, 0.023, 0.0983, 1, '#30363b', '#e8e2d0'), ...senseButtons(k, 0.021, 0.046, 0.066) };
  // the rod: a pale tube with the winding showing in a window, held by two clamps, capped at both ends
  k.part(cyl(0.013, 0.013, 0.238, 22).rotateX(HALF), tube, 0, 0.066, 0);
  k.part(cyl(0.0134, 0.0134, 0.046, 22).rotateX(HALF), copper, 0, 0.066, -0.004);
  for (const z of [-0.029, 0.021]) k.part(cyl(0.0138, 0.0138, 0.004, 22).rotateX(HALF), rubber, 0, 0.066, z);
  for (const z of [-0.064, 0.064]) {
    k.part(cyl(0.0148, 0.0148, 0.012, 22).rotateX(HALF), rubber, 0, 0.066, z);
    k.part(new THREE.BoxGeometry(0.032, 0.014, 0.012), rubber, 0, 0.052, z);
    for (const x of [-0.012, 0.012]) k.part(cyl(0.002, 0.002, 0.002, 8), chrome, x, 0.0595, z);
  }
  for (const z of [-0.123, 0.123]) {
    k.part(cyl(0.0146, 0.0146, 0.016, 22).rotateX(HALF), rubber, 0, 0.066, z);
    k.part(cyl(0.0149, 0.0149, 0.003, 22).rotateX(HALF), armour, 0, 0.066, z - Math.sign(z) * 0.006);
  }
  whip(k, -0.021, 0.046, -0.076, 0.254);
  sides(k, 0.03, 0.023, 0.18, { band: '#f27a1a', ink: '#16181a', name: 'FOX-80', note: ['3.5 MHz', 'ROD'] });
  grip(k, 0, 0.004, 0.014, armour, armour);
  return { group: k.done(), home: [-0.3, -0.17, -0.6], ...moving };
}

// ── the loop receiver: a hammered-blue box with bright end plates and the loop standing in a foot on top ──
function loopReceiver() {
  const k = kit(), body = new THREE.MeshStandardMaterial({ color: 0x2c5f9e, map: hammerMap, roughness: 0.42, metalness: 0.35 });
  const alloy = metal(0xc9cdd1, 0.36), R = 0.1, LOOP_Z = -0.014, cy = 0.058 + R;
  k.part(byTheMetre(rounded(0.052, 0.04, 0.16, 0.0035), 0.035), body, 0, 0.02, 0);
  for (const z of [-0.081, 0.081]) k.part(rounded(0.055, 0.043, 0.005, 0.002), alloy, 0, 0.02, z);
  const moving = { ...rearPanel(k, 0, 0.02, 0.0838, 0.86, '#d4d7da', '#1d3f6e'), ...senseButtons(k, 0.016, 0.04, 0.058) };
  // the loop: an alloy tube ring in a clamped foot, its shield broken at the top under a sleeve, a
  // red band on the side that is loud with sense
  k.part(new THREE.TorusGeometry(R, 0.0062, 12, 80), alloy, 0, cy, LOOP_Z);
  k.part(new THREE.TorusGeometry(R, 0.0069, 10, 10, 0.44), red, 0, cy, LOOP_Z, 0, 0, -0.22);
  k.part(cyl(0.0088, 0.0088, 0.04, 14).rotateZ(HALF), rubber, 0, cy + R, LOOP_Z);
  k.part(rounded(0.05, 0.024, 0.028, 0.004), rubber, 0, 0.05, LOOP_Z);
  for (const x of [-0.016, 0.016]) k.part(cyl(0.0026, 0.0026, 0.003, 8).rotateX(HALF), chrome, x, 0.05, LOOP_Z + 0.0145);
  for (const side of [-1, 1]) k.part(new THREE.TorusGeometry(R, 0.0072, 8, 4, 0.05), steel, 0, cy, LOOP_Z, 0, 0, -HALF + side * 0.29 - 0.025);
  whip(k, -0.017, 0.04, 0.03, 0.262);
  sides(k, 0.026, 0.02, 0.16, { band: '#d4d7da', ink: '#1d3f6e', name: 'LOOP-80', note: ['3.5 MHz', 'LOOP'] });
  grip(k, 0, 0.003, 0.012, alloy, plastic(0x2c5f9e, 0.8));
  return { group: k.done(), home: [-0.3, -0.205, -0.6], ...moving };
}

const models = { rod: rodReceiver(), loop: loopReceiver() };
for (const m of Object.values(models)) turn.add(m.group);
holder.add(turn);
camera.add(holder);

// Each frame: which receiver is out, its turn, the stride bob, the gain pointer, the fox / finish
// switch with its lamp, and the sense buttons.
export function poseReceiver() {
  const m = models[S.rx] ?? models.rod, finish = S.channel === 'beacon';
  for (const other of Object.values(models)) other.group.visible = other === m;
  turn.rotation.y = S.rxAngle;
  holder.position.set(m.home[0] + Math.cos(S.bobT / 2) * 0.006 * S.bobAmp, m.home[1] + Math.abs(Math.sin(S.bobT / 2)) * 0.012 * S.bobAmp, m.home[2]);
  m.knob.rotation.z = SWEEP - 2 * SWEEP * (S.gainDb - CFG.gainMin) / (CFG.gainMax - CFG.gainMin);
  m.toggle.rotation.y += ((finish ? 0.5 : -0.5) - m.toggle.rotation.y) * 0.35;
  lampMat.color.copy(finish ? FINISH_LAMP : FOX_LAMP);
  m.buttonL.position.y = m.buttonY - (S.senseDir === 1 ? 0.003 : 0);
  m.buttonR.position.y = m.buttonY - (S.senseDir === -1 ? 0.003 : 0);
}
