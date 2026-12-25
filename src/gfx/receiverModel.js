// The 80 m receiver, modelled whole and shown at the side of the view (no hand): body with a
// pistol grip, the ferrite rod in its tube along the top (the null axis), a telescopic sense whip,
// gain knob and headphone socket on the rear panel, two sense buttons, and a red arrow on the side
// that is loud with sense. `turn` is what turns: rotation.y = 0 is rod forward, +90° (left sense
// button) puts the red arrow forward, -90° (right sense button) puts it backward.

import * as THREE from 'three';
import { CFG } from '../config.js';
import { S } from '../state.js';
import { camera, place } from './stage.js';

const HOME = [-0.3, -0.17, -0.6];
const holder = new THREE.Group(), turn = new THREE.Group(), knob = new THREE.Group();

const plastic = (color, roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
const mesh = (geo, mat, x, y, z) => { const m = place(new THREE.Mesh(geo, mat), x, y, z); m.receiveShadow = true; return m; };
const cyl = (r1, r2, h, seg = 16) => new THREE.CylinderGeometry(r1, r2, h, seg);
const alongZ = g => { g.rotateX(Math.PI / 2); return g; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

const shell = plastic(0x2b3035), panel = plastic(0x596268, 0.45), rubber = plastic(0x121314, 0.9), tube = plastic(0xd6d2c2, 0.5);
const chrome = new THREE.MeshStandardMaterial({ color: 0xd5d8db, roughness: 0.22, metalness: 1 });
const red = plastic(0xd82a2a, 0.5), yellow = plastic(0xeebb22, 0.4), white = plastic(0xf2f2f2, 0.5);
const arrowG = new THREE.ConeGeometry(0.014, 0.034, 4); arrowG.rotateZ(-Math.PI / 2);

turn.add(
  // body with front and rear panels
  mesh(box(0.06, 0.046, 0.19), shell, 0, 0.023, 0),
  mesh(box(0.054, 0.04, 0.004), panel, 0, 0.023, 0.096),
  mesh(box(0.054, 0.04, 0.004), panel, 0, 0.023, -0.096),
  // ferrite rod in its tube, on two saddles, with end caps
  mesh(alongZ(cyl(0.013, 0.013, 0.25, 20)), tube, 0, 0.064, 0),
  mesh(alongZ(cyl(0.0146, 0.0146, 0.014, 20)), rubber, 0, 0.064, 0.124),
  mesh(alongZ(cyl(0.0146, 0.0146, 0.014, 20)), rubber, 0, 0.064, -0.124),
  mesh(box(0.03, 0.012, 0.014), rubber, 0, 0.05, 0.06),
  mesh(box(0.03, 0.012, 0.014), rubber, 0, 0.05, -0.06),
  // sense whip: base, two telescopic sections and a tip
  mesh(cyl(0.006, 0.007, 0.02), rubber, -0.02, 0.056, -0.08),
  mesh(cyl(0.003, 0.003, 0.12, 8), chrome, -0.02, 0.126, -0.08),
  mesh(cyl(0.002, 0.002, 0.11, 8), chrome, -0.02, 0.24, -0.08),
  mesh(new THREE.SphereGeometry(0.004, 10, 8), chrome, -0.02, 0.297, -0.08),
  // red stripe and arrow: the side that is loud with sense
  mesh(box(0.002, 0.008, 0.1), red, 0.031, 0.028, -0.03),
  mesh(arrowG, red, 0.047, 0.028, -0.03),
  // pistol grip, headphone socket
  mesh(cyl(0.016, 0.018, 0.105), rubber, 0, -0.052, 0.01),
  mesh(alongZ(cyl(0.005, 0.005, 0.012, 10)), chrome, 0.016, 0.012, 0.103));
// headphone lead, curling down out of view
const lead = new THREE.CatmullRomCurve3([[0.016, 0.012, 0.108], [0.02, 0.0, 0.15], [0.03, -0.1, 0.2], [0.02, -0.26, 0.3]].map(p => new THREE.Vector3(...p)));
turn.add(new THREE.Mesh(new THREE.TubeGeometry(lead, 20, 0.0022, 8), rubber));
// gain knob on the rear panel, facing you; its white pointer turns with the gain
knob.add(mesh(alongZ(cyl(0.014, 0.014, 0.012, 20)), rubber, 0, 0, 0), mesh(box(0.003, 0.012, 0.002), white, 0, 0.007, 0.0065));
knob.position.set(-0.012, 0.024, 0.104);
// two sense buttons on top of the body, either side of the rod tube
const buttonL = mesh(cyl(0.007, 0.007, 0.008, 12), yellow, -0.021, 0.05, 0.076);
const buttonR = mesh(cyl(0.007, 0.007, 0.008, 12), yellow, 0.021, 0.05, 0.076);
turn.add(knob, buttonL, buttonR);
holder.add(turn);
holder.position.set(...HOME);
camera.add(holder);

// Each frame: its turn, the stride bob, the gain pointer and the sense buttons.
export function poseReceiver() {
  turn.rotation.y = S.rxAngle;
  holder.position.set(HOME[0] + Math.cos(S.bobT / 2) * 0.006 * S.bobAmp, HOME[1] + Math.abs(Math.sin(S.bobT / 2)) * 0.012 * S.bobAmp, HOME[2]);
  knob.rotation.z = 2.3 - 4.6 * (S.gainDb - CFG.gainMin) / (CFG.gainMax - CFG.gainMin);
  buttonL.position.y = S.senseDir === 1 ? 0.047 : 0.05;
  buttonR.position.y = S.senseDir === -1 ? 0.047 : 0.05;
}
