// The receivers, modelled whole and shown at the side of the view (no hand). On 80 m there are two to
// carry, and they differ in looks only: the signal, the null and the sense are the same.
//   rod:  a ferrite rod in its tube along the top of the body. The null is along the rod.
//   loop: a shielded loop standing on the body. The null is through the loop, so with the null
//         ahead you look through the ring, and with sense you see it edge on.
// Both have a telescopic sense whip, a gain knob, a fox / finish switch with its lamp and a
// headphone socket on the rear panel, two sense buttons, and a red arrow on the side that is loud
// with sense. `turn` is what turns: rotation.y = 0 is the null axis forward, +90° (left sense
// button) puts the red arrow forward, -90° (right sense button) puts it backward.
// On 2 m there is one (`beam`): the same small panel and grip under a boom with three elements of steel tape, held level. It has no
// whip, no sense buttons and no arrow, as it hears best straight ahead, and `turn` stays at 0. Only the band's own are built.
// They show what the player has set (gain, sense, foxes or beacon) and never anything of the signal:
// in Simulation the ears are all there is.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CFG, GAIT_STRIDE, VHF } from '../config.js';
import { EXT, groundAt, poolAt, waterAt } from '../world.js';
import { S, player, keys, tiredness } from '../state.js';
import { camera, ORDER, place } from './stage.js';
import { canopyMap } from './shading.js';
import { receiverSkin, SKIN, skinAt } from './textures.js';

const holder = new THREE.Group(), turn = new THREE.Group();
const SWEEP = 2.3;                                 // the gain knob turns this far each way, in radians
const HALF = Math.PI / 2;

// ── one material for all of a receiver. The picture (its skin) says what is printed, painted and
// worn; each corner of a shape carries a colour, how rough it is and whether it is metal. So a
// receiver is one mesh and a few small ones that move, and both use the same shader.
//
// It is lit as the world is where you stand. The world's shadow map and the shade of the clouds
// reach it as they do everything. What that leaves out is added here:
//   uShade   what the crowns overhead leave of the sky's light, and of the sun's (see shadeHere)
//   uBox …   its own shadow and the dark between its parts, which are far finer than the shadow map.
//            They are worked out from three plain shapes in the receiver's own space (`uOwn` leads there
//            from the camera's): the box of the body, the rod lying on it, the ring standing on it.
// And it is drawn at the very front of the depth range, so it never sinks into a trunk or a bush. ──
const own = {
  uOwn: { value: new THREE.Matrix4() }, uShade: { value: new THREE.Vector2(1, 1) },
  uBoxAt: { value: new THREE.Vector3() }, uBoxHalf: { value: new THREE.Vector3() },
  uRod: { value: new THREE.Vector3() }, uRing: { value: new THREE.Vector4() },      // the rod's height, radius and half length; the ring's middle (y, z), its radius and that of its tube
};
const OWN_SHADE = /* glsl */`
  uniform mat4 uOwn;
  uniform vec2 uShade;
  uniform vec3 uBoxAt, uBoxHalf, uRod;
  uniform vec4 uRing;
  varying vec3 vOwn;
  varying vec2 vSurface;
  // how much of the sun gets past the receiver itself to the point p, the sun being along d
  float ownSun( vec3 p, vec3 d ) {
    vec3 inv = 1.0 / ( d + vec3( 0.00001 ) ), a = - inv * ( p - uBoxAt ), b = abs( inv ) * uBoxHalf, near = a - b, far = a + b;
    float through = min( far.x, min( far.y, far.z ) ) - max( 0.0, max( near.x, max( near.y, near.z ) ) );
    float sun = 1.0 - smoothstep( 0.0, 0.007, through );
    vec2 q = p.xy - vec2( 0.0, uRod.x );
    float t = - dot( q, d.xy ) / max( dot( d.xy, d.xy ), 0.00001 );
    sun *= 1.0 - ( 1.0 - smoothstep( uRod.y - 0.003, uRod.y + 0.0008, length( q + d.xy * t ) ) ) * smoothstep( 0.002, 0.008, t ) * step( abs( p.z + d.z * t ), uRod.z );
    float gap = uRing.y - p.z;
    t = gap / ( abs( d.z ) < 0.0001 ? 0.0001 : d.z );
    sun *= 1.0 - ( 1.0 - smoothstep( uRing.w - 0.002, uRing.w + 0.001, abs( length( p.xy + d.xy * t - vec2( 0.0, uRing.x ) ) - uRing.z ) ) ) * step( 0.0, t ) * smoothstep( 0.008, 0.011, abs( gap ) );
    return sun;
  }
  // how much of the light from all round reaches it, past the body and the rod
  float ownSky( vec3 p, vec3 n ) {
    vec3 v = clamp( p - uBoxAt, - uBoxHalf, uBoxHalf ) + uBoxAt - p;
    float d = max( length( v ), 0.0001 ), shut = clamp( dot( n, v / d ) * 0.6 + 0.4, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.0, 0.05, d ) );
    vec2 w = vec2( 0.0, uRod.x ) - p.xy;
    float e = max( length( w ), 0.0001 );
    shut = 1.0 - ( 1.0 - 0.75 * shut ) * ( 1.0 - 0.8 * clamp( dot( n.xy, w / e ), 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.0, 0.03, e - uRod.y ) ) * step( abs( p.z ), uRod.z ) );
    return 1.0 - shut;
  }`;
const SKY_SHARE = 0.62;                            // the sky's light reaches it twice over, from the lamp the world has and from the picture of the sky glossy things reflect: about what one of them gives
function skinMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true });
  m.onBeforeCompile = shader => {
    const { lights_fragment_begin: lights } = THREE.ShaderChunk, dulled = 'directLight.color *= cloudLight;';
    if (!lights.includes(dulled)) console.warn('receiver: the light shader has changed, it will not shade itself');
    Object.assign(shader.uniforms, own);
    shader.vertexShader = `uniform mat4 uOwn;\nattribute vec2 surface;\nvarying vec2 vSurface;\nvarying vec3 vOwn;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', /* glsl */`
        #include <project_vertex>
        vSurface = surface;
        vOwn = ( uOwn * mvPosition ).xyz;
        gl_Position.z = gl_Position.z * 0.05 - gl_Position.w * 0.95;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${OWN_SHADE}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
      .replace('#include <lights_fragment_begin>', lights.replace(dulled, `${dulled}\ndirectLight.color *= uShade.y * ownSun( vOwn, mat3( uOwn ) * directLight.direction );`))
      .replace('#include <lights_fragment_end>', /* glsl */`
        #include <lights_fragment_end>
        float skyLeft = uShade.x * ownSky( vOwn, mat3( uOwn ) * normal );
        reflectedLight.indirectDiffuse *= skyLeft * ${SKY_SHARE};
        reflectedLight.indirectSpecular *= skyLeft;`);
  };
  m.customProgramCacheKey = () => 'receiver';
  return m;
}
// The shade of the wood where you stand, from the same map the ground and all that grows on it use.
function shadeHere() {
  const { data, width: N } = canopyMap.image, fx = (player.x / (2 * EXT) + 0.5) * N - 0.5, fz = (player.z / (2 * EXT) + 0.5) * N - 0.5;
  const ix = Math.max(0, Math.min(N - 2, Math.floor(fx))), iz = Math.max(0, Math.min(N - 2, Math.floor(fz))), ax = fx - ix, az = fz - iz, i = iz * N + ix;
  const cover = ((data[i] * (1 - ax) + data[i + 1] * ax) * (1 - az) + (data[i + N] * (1 - ax) + data[i + N + 1] * ax) * az) / 255;
  own.uShade.value.set(1 - 0.6 * cover, 1 - 0.5 * cover);
}
const surface = (color, rough, metal = 0) => ({ color: new THREE.Color(color), rough, metal });
const rubber = surface(0x131416, 0.86), red = surface(0xa81e1c, 0.5), yellow = surface(0xc79a18, 0.45), white = surface(0xd8d6cf, 0.55);
const chrome = surface(0xc4c8cc, 0.24, 1), steel = surface(0x868c92, 0.42, 1), dark = surface(0x08090a, 0.7);
const skin = (rough, metal = 0) => surface(0xffffff, rough, metal);      // its colour is in the picture

// ── which piece of the skin a shape wears. All of these take shapes with three corners of their own to a triangle. ──
const loose = g => g.index ? g.toNonIndexed() : g;
const PLAIN = skinAt(SKIN.plain, 0.5, 0.5);
// The six sides of a box, each from straight on; a rounded edge goes with the side it faces most.
function box(g, w, h, d, on) {
  g = loose(g);
  const P = g.attributes.position.array, N = g.attributes.normal.array, uv = g.attributes.uv.array;
  for (let i = 0; i < P.length; i += 9) {
    const nx = N[i] + N[i + 3] + N[i + 6], ny = N[i + 1] + N[i + 4] + N[i + 7], nz = N[i + 2] + N[i + 5] + N[i + 8];
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), side = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    const cell = side === 0 ? (nx > 0 ? on.right : on.left) : side === 1 ? on.top : (nz > 0 ? on.rear : on.front);
    for (let k = i; k < i + 9; k += 3) {
      const x = P[k] / w, y = P[k + 1] / h + 0.5, z = P[k + 2] / d, to = k / 3 * 2;
      const [u, v] = !cell ? PLAIN : side === 0 ? skinAt(cell, 0.5 - Math.sign(nx) * z, y) : side === 1 ? skinAt(cell, 0.5 - z, 0.5 - x) : skinAt(cell, 0.5 + Math.sign(nz) * x, y);
      uv[to] = u; uv[to + 1] = v;
    }
  }
  return g;
}
const rounded = (w, h, d, r, on = {}, steps = 3) => box(new RoundedBoxGeometry(w, h, d, steps, r), w, h, d, on);
// A shape that three.js has already laid out from 0 to 1 both ways. `along` lays its length along the picture.
function wrap(g, cell, along = false) {
  g = loose(g);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...(along ? skinAt(cell, uv.getY(i), uv.getX(i)) : skinAt(cell, uv.getX(i), uv.getY(i))));
  return g;
}
function plain(g) {
  g = loose(g);
  const uv = g.attributes.uv.array;
  for (let i = 0; i < uv.length; i += 2) { uv[i] = PLAIN[0]; uv[i + 1] = PLAIN[1]; }
  return g;
}
const cyl = (r1, r2, h, seg = 16) => plain(new THREE.CylinderGeometry(r1, r2, h, seg));
const turned = (points, seg) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg);
// A knurled rim: ridges all round, each with two faces that catch the light by turns.
function knurled(r1, r2, h, ridges) {
  const g = new THREE.CylinderGeometry(r1, r2, h, ridges * 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) > r1 * 0.5 && Math.round(Math.atan2(p.getX(i), p.getZ(i)) / Math.PI * ridges) & 1) { p.setX(i, p.getX(i) * 0.93); p.setZ(i, p.getZ(i) * 0.93); }
  const out = plain(g);
  out.computeVertexNormals();
  return out;
}

// A receiver is put together from fixed parts, which end up as one mesh, and a few that move (knob,
// switch, buttons, strap), which are made the same way and are a mesh each.
const at = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), size = new THREE.Vector3(), forNormals = new THREE.Matrix3();
function kit(material) {
  const list = [];
  return {
    part(geo, { color, rough, metal }, x, y, z, rx = 0, ry = 0, rz = 0, scale = [1, 1, 1]) {
      list.push({ from: geo.attributes, wear: [color.r, color.g, color.b, rough, metal], m: new THREE.Matrix4().compose(at.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), size.set(...scale)) });
    },
    // All the parts in one go, straight into the finished arrays: three.js's own merging takes several times as long.
    mesh() {
      const count = list.reduce((n, p) => n + p.from.position.count, 0), position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3), uv = new Float32Array(count * 2), surface = new Float32Array(count * 2);
      let at = 0;
      for (const { from, wear: [r, g, b, rough, metal], m } of list) {
        const P = from.position.array, N = from.normal.array, n = from.position.count, M = m.elements, K = forNormals.getNormalMatrix(m).elements;
        uv.set(from.uv.array, at * 2);
        for (let i = 0, o = at * 3, w = at * 2; i < n * 3; i += 3, o += 3, w += 2) {
          const x = P[i], y = P[i + 1], z = P[i + 2], a = N[i], h = N[i + 1], c = N[i + 2];
          position[o] = M[0] * x + M[4] * y + M[8] * z + M[12]; position[o + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; position[o + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
          const nx = K[0] * a + K[3] * h + K[6] * c, ny = K[1] * a + K[4] * h + K[7] * c, nz = K[2] * a + K[5] * h + K[8] * c, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          normal[o] = nx * l; normal[o + 1] = ny * l; normal[o + 2] = nz * l;
          color[o] = r; color[o + 1] = g; color[o + 2] = b; surface[w] = rough; surface[w + 1] = metal;
        }
        at += n;
      }
      const g = new THREE.BufferGeometry(), give = (name, array, per) => g.setAttribute(name, new THREE.BufferAttribute(array, per));
      give('position', position, 3); give('normal', normal, 3); give('color', color, 3); give('uv', uv, 2); give('surface', surface, 2);
      const mesh = new THREE.Mesh(g, material);
      mesh.receiveShadow = true; mesh.renderOrder = ORDER.receiver;
      return mesh;
    },
  };
}

// The curly headphone lead: a coil wound round a path from its plug down out of view, straightening out at both ends.
const leadG = (() => {
  const radius = 0.0048, turns = 30, steps = turns * 10, out = [];
  const centre = new THREE.CatmullRomCurve3([[0, 0, 0], [0.004, -0.012, 0.032], [0.016, -0.1, 0.082], [0.006, -0.27, 0.182]].map(p => new THREE.Vector3(...p)));
  const side = new THREE.Vector3(1, 0, 0), n = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = centre.getPoint(t), tan = centre.getTangent(t), a = t * turns * 6.283, r = radius * Math.min(1, t * 14, (1 - t) * 14);
    n.crossVectors(tan, side).normalize(); b.crossVectors(tan, n);
    out.push(p.addScaledVector(n, Math.cos(a) * r).addScaledVector(b, Math.sin(a) * r));
  }
  const coil = new THREE.CatmullRomCurve3(out);
  coil.arcLengthDivisions = steps * 4;             // or the tube cuts the corners of the coil
  return plain(new THREE.TubeGeometry(coil, steps * 2, 0.0014, 5));
})();

// The wrist strap: flat webbing in a loop, hanging from its own origin and turned a little, so that you see its width.
const strapG = (() => {
  const path = new THREE.CatmullRomCurve3([[0, 0], [-0.006, -0.016], [-0.019, -0.05], [-0.017, -0.088], [0.001, -0.105], [0.018, -0.086], [0.018, -0.048], [0.006, -0.016]].map(([x, y]) => new THREE.Vector3(x, y, 0)), true);
  const N = 44, W = 0.0048, T = 0.0007, position = [], uv = [], ring = [];
  for (let i = 0; i <= N; i++) {
    const p = path.getPoint(i / N), t = path.getTangent(i / N);
    ring.push([[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([out, side]) => [p.x + t.y * T * out, p.y - t.x * T * out, W * side]));
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const a = ring[i][k], b = ring[i][(k + 1) % 4], c = ring[i + 1][(k + 1) % 4], d = ring[i + 1][k], [v0, v1] = k % 2 ? [0.5, 0.5] : k ? [1, 0] : [0, 1];
    position.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const [u, v] of [[i, v0], [i, v1], [i + 1, v1], [i, v0], [i + 1, v1], [i + 1, v0]]) uv.push(...skinAt(SKIN.strap, u / N, v));
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
})();

// A pistol grip with finger swells and a flared butt, leaning back, under a collar. Returns where the strap hangs from its butt.
const gripG = wrap(turned([[0, -0.106], [0.017, -0.106], [0.0195, -0.102], [0.019, -0.096],
  ...Array.from({ length: 21 }, (_, i) => [0.0158 + 0.0013 * Math.cos(i / 20 * 4 * 6.283) + 0.0012 * (1 - i / 20), -0.09 + 0.09 * i / 20])], 20), SKIN.grip);
function grip(k, x, y, z, band) {
  const LEAN = -0.2, by = y - 0.106 * Math.cos(LEAN), bz = z + 0.106 * Math.sin(-LEAN);     // where the butt ends up
  k.part(gripG, skin(0.8), x, y, z, LEAN, 0, 0, [1, 1, 1.28]);
  k.part(rounded(0.04, 0.007, 0.05, 0.0025, {}, 2), rubber, x, y - 0.004, z);
  k.part(cyl(0.0185, 0.0185, 0.005, 20), band, x, by + 0.011, bz - 0.002, LEAN, 0, 0, [1, 1, 1.28]);
  k.part(cyl(0.0055, 0.0045, 0.006, 10), steel, x, by - 0.001, bz);
  return [x, by - 0.003, bz];
}

// A telescopic whip: a rubber foot, a knurled collar, three sections and a tip, `top` above its foot.
function whip(k, x, y, z, top) {
  k.part(cyl(0.006, 0.0072, 0.018), rubber, x, y + 0.009, z);
  k.part(knurled(0.0048, 0.0048, 0.006, 12), chrome, x, y + 0.021, z);
  let from = y + 0.024;
  for (const [r, share] of [[0.003, 0.4], [0.0022, 0.35], [0.0015, 0.25]]) {
    const len = (top - 0.024) * share;
    k.part(cyl(r, r, len, 8), chrome, x, from + len / 2, z);
    k.part(cyl(r + 0.0007, r + 0.0007, 0.004, 8), steel, x, from + 0.002, z);
    from += len;
  }
  k.part(plain(new THREE.SphereGeometry(0.0038, 10, 8)), chrome, x, from, z);
}

// A socket-head screw standing out along +z.
const headG = cyl(0.0021, 0.0023, 0.0014, 12).rotateX(HALF), socketG = cyl(0.0011, 0.0011, 0.0003, 6).rotateX(HALF);
function screw(k, x, y, z, s = 1) {
  k.part(headG, steel, x, y, z + 0.0006, 0, 0, 0, [s, s, 1]);
  k.part(socketG, dark, x, y, z + 0.0013, 0, 0, 0, [s, s, 1]);
}

// What is on the rear panel, the same on both: the printed plate, the gain knob with its pointer,
// the fox / finish switch, its lamp, and the socket with the headphone lead plugged in. (x, y, z)
// is the middle of the panel and `s` its size against the rod receiver's. The front gets a plate too, as far the other side of `middle`.
const spot = (dx, dy) => [0.5 + dx / 0.052, 0.5 - dy / 0.038];
const KNOB = [-0.011, 0.001], TOGGLE = [0.014, 0.0085], SOCKET = [0.0105, -0.0085], LAMP = [0.0212, 0.0005];
const PRINT = { sweep: SWEEP, knob: [...spot(...KNOB), 0.0125 / 0.052], toggle: spot(...TOGGLE), socket: spot(...SOCKET), lamp: spot(...LAMP) };
const capG = plain(turned([[0.0096, 0], [0.0096, 0.0032], [0.0088, 0.004], [0, 0.004]], 24));
const dialG = (() => {                             // the flat of the cap, its printed line towards the pointer
  const g = loose(new THREE.CircleGeometry(0.0088, 24)), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, ...skinAt(SKIN.dial, uv.getX(i), uv.getY(i)));
  return g;
})();
function rearPanel(k, make, x, y, z, s, middle = 0) {
  const W = 0.052 * s, H = 0.038 * s, here = ([dx, dy], dz = 0) => [x + dx * s, y + dy * s, z + dz];
  k.part(box(new THREE.BoxGeometry(W, H, 0.0016), W, H, 0.0016, { rear: SKIN.rear }), skin(0.5, 0.25), x, y, z);
  k.part(box(new THREE.BoxGeometry(W * 0.92, H * 0.92, 0.0012), W * 0.92, H * 0.92, 0.0012, { front: SKIN.front }), skin(0.5, 0.25), x, y, 2 * middle - z);
  z += 0.0008;
  for (const dx of [-0.0232, 0.0232]) for (const dy of [-0.0162, 0.0162]) screw(k, ...here([dx, dy]), 0.72 * s);
  // gain knob: a knurled skirt, a bright cap and a white pointer that turns with the gain
  const knob = make();
  knob.part(cyl(0.0136 * s, 0.0136 * s, 0.002, 28).rotateX(HALF), rubber, 0, 0, -0.0045);
  knob.part(knurled(0.0122 * s, 0.0134 * s, 0.0105, 20).rotateX(HALF), rubber, 0, 0, 0.0005);
  knob.part(capG, steel, 0, 0, 0.0055, HALF, 0, 0, [s, 1, s]);
  knob.part(dialG, skin(0.34, 0.9), 0, 0, 0.0096, 0, 0, 0, [s, s, 1]);
  knob.part(plain(loose(new THREE.BoxGeometry(0.0026 * s, 0.0042 * s, 0.0105))), white, 0, 0.0112 * s, 0.0009);
  // fox / finish switch: a nut and a bat that leans left for the foxes and right for the finish beacon
  k.part(cyl(0.0052 * s, 0.0052 * s, 0.0008, 16).rotateX(HALF), chrome, ...here(TOGGLE, 0.0004));
  k.part(cyl(0.0042 * s, 0.0042 * s, 0.003, 6).rotateX(HALF), steel, ...here(TOGGLE, 0.0018));
  const toggle = make();
  toggle.part(cyl(0.0019 * s, 0.0012 * s, 0.0125, 10).rotateX(HALF), chrome, 0, 0, 0.0062);
  toggle.part(plain(new THREE.SphereGeometry(0.0019 * s, 10, 6)), chrome, 0, 0, 0.0124);
  // its lamp: a small lens in a rim, green for the foxes and pink for the finish beacon
  k.part(cyl(0.0034 * s, 0.0034 * s, 0.0012, 14).rotateX(HALF), steel, ...here(LAMP, 0.0004));
  const lamp = make(lampMat);
  lamp.part(plain(new THREE.SphereGeometry(0.0024 * s, 12, 8)), surface(0xffffff, 0.25), 0, 0, 0);
  // headphone socket, plug and lead
  const [sx, sy, sz] = here(SOCKET);
  k.part(cyl(0.0048 * s, 0.0048 * s, 0.003, 12).rotateX(HALF), chrome, sx, sy, sz + 0.0015);
  k.part(knurled(0.0037, 0.0037, 0.009, 9).rotateX(HALF), rubber, sx, sy, sz + 0.0075);
  k.part(cyl(0.0021, 0.0033, 0.007, 10).rotateX(HALF), rubber, sx, sy, sz + 0.0155);
  k.part(leadG, rubber, sx, sy, sz + 0.018);
  return { knob: [knob, here(KNOB, 0.0057)], toggle: [toggle, here(TOGGLE, 0.0022)], lamp: [lamp, here(LAMP, 0.0012)] };
}

// Two sense buttons in black bezels: dished caps, which sink when pressed.
const buttonG = plain(turned([[0.0068, -0.004], [0.0068, 0.0035], [0.0061, 0.0042], [0.0042, 0.0037], [0, 0.0034]], 18));
const bezelG = plain(turned([[0.0098, 0], [0.0098, 0.0022], [0.0086, 0.0034], [0.0074, 0.0034]], 18));
function senseButtons(k, make, x, y, z) {
  const button = () => { const b = make(); b.part(buttonG, yellow, 0, 0, 0); return b; };
  for (const side of [-1, 1]) k.part(bezelG, rubber, side * x, y, z);
  return { buttonL: [button(), [-x, y + 0.004, z]], buttonR: [button(), [x, y + 0.004, z]] };
}

// The arrow on the right side, the side that is loud with sense: a moulded one that stands out from
// the red line painted along the body, its flat face tipped up to you.
const arrowG = (() => {
  const s = new THREE.Shape([[-0.002, -0.0034], [0.0085, -0.0034], [0.0085, -0.0095], [0.0235, 0], [0.0085, 0.0095], [0.0085, 0.0034], [-0.002, 0.0034]].map(p => new THREE.Vector2(...p)));
  return plain(new THREE.ExtrudeGeometry(s, { depth: 0.0032, bevelThickness: 0.0009, bevelSize: 0.0009, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -0.0016));
})();
const arrow = (k, x, y, z) => k.part(arrowG, red, x, y, z, -0.85);

const lampMat = skinMaterial(null);
const FOX_LAMP = new THREE.Color(0x3fae4e), FINISH_LAMP = new THREE.Color(0xc2468f);

// Put a receiver together: `build` makes its parts and says which of them move, and where they sit.
// `shades` are the shapes it throws its own shadow with: the body's middle and half size (a little inside its
// faces, which must not shade themselves), the rod and the ring (a radius below nothing for none).
function receiver(print, build) {
  const map = receiverSkin({ ...PRINT, ...print }), material = skinMaterial(map);
  lampMat.map ??= map;                             // of which it wears only the white corner
  const k = kit(material), group = new THREE.Group(), { home, strap, shades, ...moving } = build(k, (other = material) => kit(other));
  const webbing = kit(material), out = { group, home, shades };
  webbing.part(strapG, skin(0.85), 0, 0, 0, 0, 0.75);
  webbing.part(rounded(0.008, 0.006, 0.0115, 0.0015, {}, 1), rubber, 0, -0.013, 0, 0, 0.75);
  group.add(k.mesh());
  for (const [name, [parts, where]] of Object.entries({ ...moving, strap: [webbing, strap] })) group.add(out[name] = place(parts.mesh(), ...where));
  out.buttonY = out.buttonL?.position.y;              // the beam has no buttons
  turn.add(group);
  return out;
}

// ── the ferrite-rod receiver: a graphite body between orange end pieces, the rod in its tube on two clamps ──
const rod = () => receiver({ salt: 4137, body: '#2b3035', cap: '#b9581a', bare: '#a39a8c', panel: '#2d3237', ink: '#d9d3c2', label: '#c4611d', print: '#141618', tracer: '#c4611d', name: 'FOX-80', kind: 'FERRITE ROD' }, (k, make) => {
  const orange = surface(0xb9581a, 0.62);
  k.part(rounded(0.06, 0.046, 0.18, 0.004, SKIN), skin(0.58), 0, 0.023, 0);
  for (const z of [-0.0875, 0.0875]) k.part(rounded(0.066, 0.052, 0.021, 0.0055, { right: SKIN.cap, left: SKIN.cap, top: SKIN.cap, rear: SKIN.cap, front: SKIN.cap }), skin(0.66), 0, 0.023, z);
  const moving = { ...rearPanel(k, make, 0, 0.023, 0.0982, 1), ...senseButtons(k, make, 0.021, 0.046, 0.066) };
  // the rod: a pale tube with the winding showing in a window, held by two clamps, capped at both ends
  const lying = (r, h) => new THREE.CylinderGeometry(r, r, h, 24, 1, true);
  k.part(wrap(lying(0.013, 0.238), SKIN.tube, true), skin(0.5), 0, 0.066, 0, HALF);
  k.part(wrap(lying(0.0134, 0.046), SKIN.winding, true), skin(0.38, 0.55), 0, 0.066, -0.004, HALF);
  for (const z of [-0.029, 0.021]) k.part(cyl(0.0139, 0.0139, 0.004, 24), rubber, 0, 0.066, z, HALF);
  for (const z of [-0.064, 0.064]) {
    k.part(cyl(0.0152, 0.0152, 0.012, 24), rubber, 0, 0.066, z, HALF);
    k.part(rounded(0.036, 0.013, 0.013, 0.002, {}, 2), rubber, 0, 0.0525, z);
    for (const x of [-0.0145, 0.0145]) k.part(cyl(0.0021, 0.0023, 0.002, 10), chrome, x, 0.0597, z);
  }
  const end = turned([[0.0131, 0], [0.0147, 0.0008], [0.0151, 0.003], [0.0151, 0.0045], [0.0143, 0.0052], [0.0143, 0.0062], [0.0151, 0.0069], [0.0151, 0.014], [0.0138, 0.0166], [0, 0.0168]], 24);
  for (const side of [-1, 1]) {
    k.part(plain(end), rubber, 0, 0.066, side * 0.1145, side * HALF);
    k.part(cyl(0.0136, 0.0136, 0.005, 24), orange, 0, 0.066, side * 0.1115, HALF);
  }
  whip(k, -0.021, 0.046, -0.076, 0.254);
  arrow(k, 0.03, 0.012, -0.025);
  return { ...moving, strap: grip(k, 0, 0.004, 0.014, orange), home: [-0.3, -0.17, -0.6],
    shades: { box: [0, 0.023, 0, 0.0285, 0.0215, 0.096], rod: [0.066, 0.0128, 0.129], ring: [0, 9, 0, -9] } };
});

// ── the loop receiver: a hammered-blue box with bright end plates and the loop standing in a foot on top ──
const loop = () => receiver({ salt: 7213, body: '#27568c', cap: '#b9bdc1', bare: '#9da3a8', panel: '#bfc3c6', ink: '#1b3a66', label: '#c9ccce', print: '#1b3a66', tracer: '#3a74b8', name: 'LOOP-80', kind: 'SHIELDED LOOP', hammered: true }, (k, make) => {
  const R = 0.1, LOOP_Z = -0.014, cy = 0.058 + R, alloy = surface(0xaeb3b8, 0.38, 1);
  k.part(rounded(0.052, 0.04, 0.16, 0.0032, SKIN), skin(0.44, 0.3), 0, 0.02, 0);
  for (const z of [-0.081, 0.081]) k.part(rounded(0.0555, 0.0435, 0.005, 0.0018, { rear: SKIN.cap, front: SKIN.cap }), skin(0.42, 0.85), 0, 0.02, z);
  const moving = { ...rearPanel(k, make, 0, 0.02, 0.0838, 0.86), ...senseButtons(k, make, 0.016, 0.04, 0.058) };
  // the loop: an alloy tube ring in a clamped foot, its shield broken at the top under a sleeve, a
  // red band on the side that is loud with sense
  k.part(wrap(new THREE.TorusGeometry(R, 0.0062, 12, 80), SKIN.ring), skin(0.36, 0.9), 0, cy, LOOP_Z);
  k.part(plain(new THREE.TorusGeometry(R, 0.0069, 12, 10, 0.44)), red, 0, cy, LOOP_Z, 0, 0, -0.22);
  k.part(plain(new THREE.TorusGeometry(R, 0.0083, 12, 8, 0.4)), rubber, 0, cy, LOOP_Z, 0, 0, HALF - 0.2);
  for (const side of [-1, 1]) {
    k.part(plain(new THREE.TorusGeometry(R, 0.0091, 10, 2, 0.05)), rubber, 0, cy, LOOP_Z, 0, 0, HALF + side * 0.17 - 0.025);
    k.part(plain(new THREE.TorusGeometry(R, 0.0074, 10, 5, 0.16)), rubber, 0, cy, LOOP_Z, 0, 0, -HALF + side * 0.31 - 0.08);
  }
  k.part(rounded(0.054, 0.022, 0.028, 0.004), rubber, 0, 0.0505, LOOP_Z);
  k.part(rounded(0.062, 0.004, 0.034, 0.0015, {}, 2), alloy, 0, 0.0415, LOOP_Z);
  for (const x of [-0.018, 0.018]) screw(k, x, 0.0505, LOOP_Z + 0.014, 1.5);
  whip(k, -0.017, 0.04, 0.03, 0.262);
  arrow(k, 0.026, 0.0105, -0.0224);
  return { ...moving, strap: grip(k, 0, 0.003, 0.012, alloy), home: [-0.3, -0.205, -0.6],
    shades: { box: [0, 0.02, 0, 0.0245, 0.0185, 0.081], rod: [9, -9, 0], ring: [cy, LOOP_Z, R, 0.0062] } };
});

// ── the 2 m receiver: an olive box under an alloy boom, with a reflector, a driven element and a director of yellow
// steel tape across it. In life they are a metre wide and the boom is 0.7 m long: here just over half of that, or they would fence
// the view off. Its middle (0, 0, 0) is under the middle of the boom, so that the boom can be the `rod` that throws a shadow. ──
const beam = () => receiver({ salt: 2411, body: '#46503a', cap: '#2a2d2c', bare: '#a7a392', panel: '#2b2f2b', ink: '#ddd8c4', label: '#d2b53a', print: '#17190f', tracer: '#d2b53a', name: 'BEAM-2', kind: '3 ELEMENTS',
  band: '2 m  144.5 MHz', range: '144.5 – 144.9 MHz', dial: ['ATT', '80', '0', -1], sense: false }, (k, make) => {
  const alloy = surface(0xaeb3b8, 0.38, 1), tape = surface(0xe0b92a, 0.45), TIP = 0.55, BACK = 0.15, BOOM = 0.062;
  k.part(rounded(0.056, 0.042, 0.15, 0.0045, SKIN), skin(0.6), 0, 0.021, BACK);
  for (const z of [-0.073, 0.073]) k.part(rounded(0.061, 0.047, 0.014, 0.0045, { rear: SKIN.cap, front: SKIN.cap, right: SKIN.cap, left: SKIN.cap, top: SKIN.cap }), skin(0.68), 0, 0.021, BACK + z);
  const moving = rearPanel(k, make, 0, 0.021, BACK + 0.0808, 0.92, BACK);
  // the boom on two clamps, with a stopper at each end
  k.part(cyl(0.0075, 0.0075, 0.47, 18), alloy, 0, BOOM, 0, HALF);
  for (const z of [-0.236, 0.236]) k.part(cyl(0.0084, 0.0084, 0.01, 18), rubber, 0, BOOM, z, HALF);
  for (const z of [0.1, 0.2]) { k.part(rounded(0.024, 0.022, 0.014, 0.003, {}, 2), rubber, 0, 0.053, z); for (const x of [-0.008, 0.008]) k.part(cyl(0.0019, 0.0021, 0.002, 10), chrome, x, 0.0648, z); }
  // the elements: tape in two halves, each hanging a little towards its end, its face tipped up to you, in a block on the boom
  for (const [z, half, split] of [[0.055, 0.27, 0], [-0.075, 0.255, 0.004], [-0.222, 0.235, 0]]) {
    k.part(rounded(0.05, 0.011, 0.02, 0.003, {}, 2), rubber, 0, BOOM + 0.01, z);
    for (const side of [-1, 1]) {
      const long = half - split, drop = -side * 0.035;
      k.part(plain(new THREE.BoxGeometry(long, 0.0012, 0.0135).rotateX(TIP)), tape, side * (split + long / 2), BOOM + 0.0175 - long / 2 * 0.035, z, 0, 0, drop);
      k.part(rounded(0.012, 0.0034, 0.0155, 0.0014, {}, 1).rotateX(TIP), red, side * (half - 0.004), BOOM + 0.0175 - long * 0.035, z, 0, 0, drop);
      k.part(cyl(0.0022, 0.0024, 0.0016, 10), chrome, side * 0.017, BOOM + 0.0178, z);
    }
  }
  // the feed line from the driven element back along the boom to the box
  k.part(cyl(0.0021, 0.0021, 0.17, 8), dark, 0.0085, BOOM - 0.0025, 0.008, HALF);
  return { ...moving, strap: grip(k, 0, 0.003, BACK + 0.005, alloy), home: [-0.3, -0.225, -0.74],
    shades: { box: [0, 0.021, BACK, 0.0265, 0.0195, 0.073], rod: [BOOM, 0.0073, 0.235], ring: [0, 9, 0, -9] } };
});

const models = VHF ? { beam: beam() } : { rod: rod(), loop: loop() };
holder.add(turn);
camera.add(holder);

// ── how it moves in the arm that carries it. For the eye only: the antenna's direction is
// `player.yaw` and S.rxAngle, whatever the model does (src/receiver.js), so the model may never look
// as if it pointed elsewhere. All that turns it sideways is LAG.yaw, a degree and a half at the most
// and gone a third of a second after you stop. The rest is a shift, a tilt, or a roll about the rod.
const LAG = { yaw: 0.026, shift: 0.007, bank: 0.045, lift: 0.005 };       // radians, metres, radians, metres
const HEAVE = 1.25;           // how much further it goes up and down with your breath when you have no stamina left: 1.25 is 2.25 times as far
const STEP = { up: 0.0045, side: 0.0035, roll: 0.009, tip: 0.007 };       // each way, at a steady run (sprinting is half as much again)
// Something carried on a spring: it is drawn to `target`, and `soft` over 1 comes in without swinging past.
const spring = (stiff, soft) => ({ x: 0, v: 0, step(target, dt) {
  const n = Math.ceil(dt * 60 - 0.01), h = dt / n;           // a slow frame in small steps, or a stiff spring would run away
  for (let i = 0; i < n; i++) { this.v += ((target - this.x) * stiff * stiff - this.v * 2 * soft * stiff) * h; this.x += this.v * h; }
} });
const yawLag = spring(17, 1), pitchLag = spring(17, 1), heave = spring(13, 0.6), swing = spring(7, 0.22), bat = { rod: -0.5, loop: -0.5, beam: -0.5 };
let was = null, foot = 1, stepped = 0, wading = 0;
const stride = { up: 0, side: 0 };
export function moveReceiver(dt) {
  if (!(dt > 0)) return;
  const height = groundAt(player.x, player.z), climb = was ? (height - was.height) / dt : 0;
  const now = { yaw: player.yaw, pitch: player.pitch, height, climb: Math.max(-3, Math.min(3, climb)) };
  was ??= now;
  // turning: it comes a little after you, the more the faster, but never by more than LAG
  yawLag.step(Math.tanh((now.yaw - was.yaw) / dt / 4), dt);
  pitchLag.step(Math.tanh((now.pitch - was.pitch) / dt / 4), dt);
  // a step down or up in the ground, a bank or a landing, tugs at it
  heave.v -= Math.max(-0.09, Math.min(0.09, (now.climb - was.climb) * 0.09));
  heave.step(0, dt);
  was = now;
  // the stride: down as a foot lands, up between, and over to the side of that foot. It goes by the
  // same count of metres that sounds the footsteps, so the eye and the ear agree
  if (S.stepDist < stepped) foot = -foot;
  stepped = S.stepDist;
  const gait = S.exhausted ? 1 : keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 2;
  const along = Math.min(1, S.stepDist / (GAIT_STRIDE[gait] * (S.test && gait === 3 ? CFG.testSprint / CFG.sprintSpeed : 1)));
  wading += ((waterAt(player.x, player.z) || poolAt(player.x, player.z) ? 1 : 0) - wading) * Math.min(1, dt * 5);
  const amount = S.bobAmp * (1 + 0.6 * wading), ease = Math.min(1, dt * 22);
  stride.up += (-Math.cos((along - 0.12) * 6.283) * amount - stride.up) * ease;
  stride.side += (Math.cos(along * 3.1416) * foot * amount - stride.side) * ease;
  swing.step(-0.35 * yawLag.x + 0.1 * stride.side, dt);
  for (const name in bat) bat[name] += ((S.channel === 'beacon' ? 0.5 : -0.5) - bat[name]) * Math.min(1, dt * 24);
}

// Each frame: which receiver is out, its turn, where the arm holds it, the gain pointer, the fox /
// finish switch with its lamp, the sense buttons, and the light.
export function poseReceiver() {
  const name = VHF ? 'beam' : S.rx in models ? S.rx : 'rod', m = models[name];
  for (const other of Object.values(models)) other.group.visible = other === m;
  turn.rotation.y = S.rxAngle;
  const breath = Math.sin(S.breathPhase * 6.283) * (0.0005 + 0.002 * S.breath) * (1 + HEAVE * tiredness());
  holder.position.set(m.home[0] + LAG.shift * yawLag.x + STEP.side * stride.side, m.home[1] - LAG.lift * pitchLag.x + STEP.up * stride.up + heave.x + breath, m.home[2]);
  holder.rotation.set(STEP.tip * stride.up, -LAG.yaw * yawLag.x, LAG.bank * yawLag.x - STEP.roll * stride.side);
  m.strap.rotation.z = swing.x;
  m.knob.rotation.z = SWEEP - 2 * SWEEP * (S.gainDb - CFG.gainMin) / (CFG.gainMax - CFG.gainMin);
  m.toggle.rotation.y = bat[name];
  lampMat.color.copy(S.channel === 'beacon' ? FINISH_LAMP : FOX_LAMP);
  if (m.buttonL) {
    m.buttonL.position.y = m.buttonY - (S.senseDir === 1 ? 0.003 : 0);
    m.buttonR.position.y = m.buttonY - (S.senseDir === -1 ? 0.003 : 0);
  }
  const { box: [bx, by, bz, hx, hy, hz], rod: bar, ring } = m.shades;
  own.uBoxAt.value.set(bx, by, bz); own.uBoxHalf.value.set(hx, hy, hz); own.uRod.value.set(...bar); own.uRing.value.set(...ring);
  shadeHere();
  holder.updateMatrix(); turn.updateMatrix();
  own.uOwn.value.multiplyMatrices(holder.matrix, turn.matrix).invert();
}
