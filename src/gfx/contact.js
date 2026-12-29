// Nooks: where things meet, part of the sky is hidden, and less of its light gets in. Without that, trees and
// walls look set down on the ground, not rooted in it. It is the sky's light that is dimmed, and in the deepest nooks a part of the
// sun's: right at a trunk's foot, under a bush and under eaves something is in the sun's way at most hours.
//
// Three things say how closed in a point is:
//   · the nook map below, for the ground and all that lies or grows low on it: how closed in the ground is by what stands
//     there. It is a picture of the 120 m round you, seen from above: each trunk, rock and wall is a soft dark spot
//     in it. It is painted again only after you have gone some metres, and lies still on the land, so that nothing crawls;
//   · dress() (shading.js), for the foot of a trunk and what is closed in by its own shape (`closed`);
//   · nestle() (plants.js), for the inside of a crown, and shelter() (props.js), for the walls of a building.

import * as THREE from 'three';
import { HALF, lap } from '../config.js';
import { heightRange, GH, trees, blocks, cabins, stands, logStacks, boulders, fencePosts, ferns, crossings } from '../world.js';
import { renderer, camera, beforeDrawing, setLand } from './stage.js';

setLand(heightRange, GH);                        // here, for this is the first module that knows both the stage and the land

// The one knob for all of it: 1 is as made, 0 none, 0.5 half as strong. `ardf.finish.nooks` is the same number, to be turned while the
// game runs. The crowns have it in their colours and their far pictures: `onNooks` is called to paint those again.
export const nooks = { value: 1 }, onNooks = [];
export function setNooks(v) { nooks.value = v; for (const fn of onNooks) fn(); }
// What the deepest nook loses at 1: of the sky's light, and of the sun's. The sun's share grows with how closed in a point is, so the wide, faint
// spots have next to none of it: it is seen in the open, where the sky's light is a small part of the whole, close to what stands there.
const DEPTH = 0.88, SUN_DEPTH = 0.6;
// GLSL: dims the light three.js has worked out by how closed in a point is (`closed`; under 0 for a place more open than a wood's floor is on the whole).
export const DIM = /* glsl */`
        {
          float skyOpen = max(0.08, 1.0 - uNooks * ${DEPTH.toFixed(2)} * closed);
          reflectedLight.indirectDiffuse *= skyOpen; reflectedLight.indirectSpecular *= skyOpen;
          reflectedLight.directDiffuse *= max(0.2, 1.0 - uNooks * ${SUN_DEPTH.toFixed(2)} * smoothstep(0.15, 0.95, closed));
        }`;
// How far a nook reaches from what stands there, next to what is given for each kind below (1: as given). Round it lies a second one, wider
// and faint: so many times as far, and so much of the first one's depth.
const REACH = 1, WIDE = 3, FAINT = 0.6;

const SPAN = 120, TEXELS = 1024, CELL = 60;       // the map's width in metres and in texels; what stands on the land is kept in squares of CELL metres
const MOVE = 8, SNAP = 16 * SPAN / TEXELS;        // it is painted again after so many metres; it moves in whole texels, also of its smaller copies
const map = new THREE.WebGLRenderTarget(TEXELS, TEXELS, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const uNookMap = { value: map.texture }, uNookAt = { value: new THREE.Vector2(Infinity) };        // the middle of what it shows
export const nookUniforms = { uNookMap, uNookAt, uNooks: nooks };
// For the shaders: how closed in the ground is at a place of the world, next to what a wood's floor is on the whole (by how much of the sky the crowns
// close off, `cover`): darker at the trunks, a little lighter between them. So
// nothing is left of it towards the edge of the map, no ring shows where that ends, and far land is as it was.
const WOOD = 0.28;                                // measured: the mean of the map in a wood
export const NOOKS = /* glsl */`
  uniform sampler2D uNookMap;
  uniform vec2 uNookAt;
  float nookAt( vec2 p, float cover ) {
    vec2 at = ( p - uNookAt ) * ${(1 / SPAN).toFixed(8)};
    return ( 1.0 - texture2D( uNookMap, at + 0.5 ).r - ${WOOD.toFixed(2)} * cover ) * ( 1.0 - smoothstep( 0.3, 0.42, length( at ) ) );
  }`;

// What stands on the land. `how(item, put)` calls put(x, z, how closed in the ground is at its side (0 to 1), how far that reaches, its radius) or, for a
// box, put(…, 0, half its width, half its depth, its turn). It is called when you come near, so it may draw no random numbers.
const cells = new Map();
export function standing(list, how) {
  for (const it of list) {
    const key = Math.floor(it.x / CELL) * 65536 + Math.floor(it.z / CELL), cell = cells.get(key);
    if (cell) cell.what.push(how, it);
    else cells.set(key, { x: (Math.floor(it.x / CELL) + 0.5) * CELL, z: (Math.floor(it.z / CELL) + 0.5) * CELL, what: [how, it], mesh: null });
  }
}
const spots = new THREE.Scene(), flat = new THREE.Camera(), corners = new THREE.InstancedBufferGeometry();
corners.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)).setIndex([0, 1, 2, 0, 2, 3]);
const paint = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uNookAt }, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor,      // what one spot leaves open, the next one takes its share of
  vertexShader: /* glsl */`
    attribute vec4 spot, kind;                    // x, z, half width, half depth; radius, reach, how closed, turn
    uniform vec2 uNookAt;
    varying vec2 vAt;
    varying vec4 vHalf;
    varying float vReach;
    void main() {
      vAt = position.xy * (spot.zw + kind.x + kind.y * ${WIDE.toFixed(2)});
      vHalf = vec4(spot.zw, kind.x, kind.z); vReach = kind.y;
      float c = cos(kind.w), s = sin(kind.w);
      gl_Position = vec4((spot.xy + vec2(vAt.x * c + vAt.y * s, vAt.y * c - vAt.x * s) - uNookAt) * ${(2 / SPAN).toFixed(8)}, 0.0, 1.0);
    }`,
  fragmentShader: /* glsl */`
    varying vec2 vAt;
    varying vec4 vHalf;
    varying float vReach;
    void main() {
      vec2 off = abs(vAt) - vHalf.xy;
      float from = (length(max(off, 0.0)) + min(max(off.x, off.y), 0.0) - vHalf.z) / vReach;
      float k = 1.0 - clamp(from, 0.0, 1.0), far = 1.0 - clamp(from / ${WIDE.toFixed(2)}, 0.0, 1.0);
      gl_FragColor = vec4(vec3(1.0 - (1.0 - vHalf.w * k * k) * (1.0 - vHalf.w * ${FAINT.toFixed(2)} * far * far)), 1.0);
    }`,
});
function lay(cell) {
  const spot = [], kind = [];
  const put = (x, z, closed, reach, r, hw = 0, hd = 0, turn = 0) => { spot.push(x, z, hw, hd); kind.push(r, reach * REACH, closed, turn); };
  for (let i = 0; i < cell.what.length; i += 2) cell.what[i](cell.what[i + 1], put);
  const g = new THREE.InstancedBufferGeometry().copy(corners);
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(spot), 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 4));
  g.instanceCount = spot.length / 4;
  cell.mesh = new THREE.Mesh(g, paint);
  cell.mesh.frustumCulled = false;
  spots.add(cell.mesh);
}
const white = new THREE.Color(1, 1, 1), before = new THREE.Color();
function paintMap() {
  const p = camera.position, { value: middle } = uNookAt;
  if (Math.abs(p.x - middle.x) < MOVE && Math.abs(p.z - middle.y) < MOVE) return;
  middle.set(Math.round(p.x / SNAP) * SNAP, Math.round(p.z / SNAP) * SNAP);
  for (const cell of cells.values()) {
    const shows = Math.max(Math.abs(cell.x - middle.x), Math.abs(cell.z - middle.y)) < (SPAN + CELL) / 2 + 10;       // 10: a thing can reach over the side of its square
    if (shows && !cell.mesh) lay(cell);
    else if (!shows && cell.mesh) { spots.remove(cell.mesh); cell.mesh.geometry.dispose(); cell.mesh = null; }
  }
  const alpha = renderer.getClearAlpha();
  renderer.getClearColor(before);
  renderer.setClearColor(white, 1);
  renderer.setRenderTarget(map);
  renderer.render(spots, flat);
  renderer.setRenderTarget(null);
  renderer.setClearColor(before, alpha);
}
beforeDrawing.push(paintMap);

const EDGE = HALF + 120, onMap = t => Math.abs(t.x) < EDGE && Math.abs(t.z) < EDGE;
standing(trees.filter(onMap), (t, put) => {
  if (t.cls === 2) put(t.x, t.z, 0.6, 1.5 * t.k, 0.3 * t.k);           // boughs down to the ground
  else if (t.pole) put(t.x, t.z, 0.75, 0.35 + 0.55 * t.k, 0.09);
  else put(t.x, t.z, 0.9, 0.5 + 1.1 * t.k, 0.3 * t.k);
});
standing(ferns, (f, put) => put(f.x, f.z, 0.45, 0.6 * f.k, 0.12 * f.k));
standing(boulders, (b, put) => put(b.x, b.z, 0.95, 0.35 + 0.6 * b.r, 0.92 * b.r));
standing(fencePosts, (p, put) => put(p.x, p.z, 0.85, 0.45, 0.06));
standing(crossings.flatMap(c => [c.a, c.b]).filter(at => at), (at, put) => put(at.x + at.out[0] * 0.1, at.z + at.out[1] * 0.1, 0.8, 0.7, 0.3));       // the mouths of drains
{
  const same = (list, b) => list.some(o => Math.abs(o.x - b.x) < 0.01 && Math.abs(o.z - b.z) < 0.01);
  // Buildings you can see through: how closed in the ground is at the side of each of their parts, and how far that reaches. A leg stands there like a tree's trunk; under a hayrack's loft it is a little dark all over.
  const LIGHT = { hayrack: [0.75, 1.1], tower: [0.85, 0.5], ruin: [0.95, 1.3] }, parts = new Map();
  for (const c of cabins) if (LIGHT[c.kind]) for (const b of blocks) if (Math.hypot(b.x - c.x, b.z - c.z) < 5) parts.set(b, LIGHT[c.kind]);
  standing([...parts.keys()], (b, put) => put(b.x, b.z, ...parts.get(b), 0, b.hw, b.hd, b.rot));
  standing(cabins.filter(c => c.kind === 'hayrack'), (c, put) => put(c.x, c.z, 0.5, 1, 0, 2.3, 3.7, c.rot));
  standing(blocks.filter(b => !same(stands, b) && !parts.has(b)), (b, put) => same(logStacks, b) ? put(b.x, b.z, 0.95, 0.9, 0, b.hw, b.hd, b.rot) : put(b.x, b.z, 0.95, 1.8, 0, b.hw, b.hd, b.rot));
  standing(stands, (s, put) => put(s.x, s.z, 0.35, 1.2, 0, 0.8, 0.8, s.rot));        // it is up in the air: light comes in on all sides
}

// Its shader is asked for now.
renderer.setRenderTarget(map);
renderer.compile(new THREE.Scene().add(new THREE.Mesh(corners, paint)), flat);
renderer.setRenderTarget(null);
lap('nook map');
