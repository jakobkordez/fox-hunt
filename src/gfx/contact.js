// Nooks: where things meet, part of the sky is hidden, and less of its light gets in. Without that, trees and
// walls look set down on the ground, not rooted in it. Only the sky's light is dimmed: what the sun shines on stays as it is.
//
// Three things say how closed in a point is:
//   · the nook map below, for the ground and all that lies or grows low on it: how closed in the ground is by what stands
//     there. It is a picture of the 120 m round you, seen from above: each trunk, rock and wall is a soft dark spot
//     in it. It is painted again only after you have gone some metres, and lies still on the land, so that nothing crawls;
//   · dress() (shading.js), for the foot of a trunk and what is closed in by its own shape (`closed`);
//   · nestle() (plants.js), for the inside of a crown, and shelter() (props.js), for the walls of a building.

import * as THREE from 'three';
import { HALF, lap } from '../config.js';
import { trees, blocks, cabins, outbuildings, stands, logStacks, boulders, fencePosts, ferns, crossings } from '../world.js';
import { renderer, camera, beforeDrawing } from './stage.js';

// How much of the sky's light the deepest nook loses (0: none, and no nook is seen; 1: all of it). `ardf.finish.nooks`
// is the same number, to try others while the game runs.
export const nookDepth = { value: 0.65 };
// How far it reaches from what stands there, next to what is given for each kind below (1: as given).
const REACH = 1;

const SPAN = 120, TEXELS = 1024, CELL = 60;       // the map's width in metres and in texels; what stands on the land is kept in squares of CELL metres
const MOVE = 8, SNAP = 16 * SPAN / TEXELS;        // it is painted again after so many metres; it moves in whole texels, also of its smaller copies
const map = new THREE.WebGLRenderTarget(TEXELS, TEXELS, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const uNookMap = { value: map.texture }, uNookAt = { value: new THREE.Vector2(Infinity) };        // the middle of what it shows
export const nookUniforms = { uNookMap, uNookAt, uNookDepth: nookDepth };
// For the shaders: how closed in the ground is at a place of the world, 0 to 1. Towards the edge of the map it turns into
// what a wood has on the whole, by how much of the sky its crowns close off (`cover`), so that no ring shows where the map ends.
const WOOD = 0.08;                                // measured: the mean of the map in a wood
export const NOOKS = /* glsl */`
  uniform sampler2D uNookMap;
  uniform vec2 uNookAt;
  uniform float uNookDepth;
  float nookAt( vec2 p, float cover ) {
    vec2 at = ( p - uNookAt ) * ${(1 / SPAN).toFixed(8)};
    return mix( 1.0 - texture2D( uNookMap, at + 0.5 ).r, ${WOOD.toFixed(2)} * cover, smoothstep( 0.3, 0.42, length( at ) ) );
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
      vAt = position.xy * (spot.zw + kind.x + kind.y);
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
      float k = 1.0 - clamp((length(max(off, 0.0)) + min(max(off.x, off.y), 0.0) - vHalf.z) / vReach, 0.0, 1.0);
      gl_FragColor = vec4(vec3(vHalf.w * k * k), 1.0);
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
standing(fencePosts, (p, put) => put(p.x, p.z, 0.6, 0.4, 0.06));
standing(crossings.flatMap(c => [c.a, c.b]).filter(at => at), (at, put) => put(at.x + at.out[0] * 0.1, at.z + at.out[1] * 0.1, 0.8, 0.7, 0.3));       // the mouths of drains
{
  const same = (list, b) => list.some(o => Math.abs(o.x - b.x) < 0.01 && Math.abs(o.z - b.z) < 0.01);
  standing(blocks.filter(b => !same(stands, b)), (b, put) => same(logStacks, b) ? put(b.x, b.z, 0.95, 0.9, 0, b.hw, b.hd, b.rot) : put(b.x, b.z, 0.95, 1.8, 0, b.hw, b.hd, b.rot));
  standing(stands, (s, put) => put(s.x, s.z, 0.35, 1.2, 0, 0.8, 0.8, s.rot));        // it is up in the air: light comes in on all sides
}

// Its shader is asked for now.
renderer.setRenderTarget(map);
renderer.compile(new THREE.Scene().add(new THREE.Mesh(corners, paint)), flat);
renderer.setRenderTarget(null);
lap('nook map');
