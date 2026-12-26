// The stage everything is drawn on: renderer, camera, sky, sun with shadows, haze and mist.

import * as THREE from 'three';
import { TEST } from '../config.js';
import { heightRange } from '../world.js';
import { follow, quality } from './quality.js';

export const canvas = document.getElementById('view');
// The picture keeps an alpha channel: the sky is drawn with none, which tells the sun shafts what
// stands in front of it (see finish.js, which also makes the finished picture solid again).
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
// Three.js reads the driver's log of every shader when it is first used, two milliseconds apiece,
// most of the first frame. Only test mode does that; otherwise reportShaders() looks afterwards.
renderer.debug.checkShaderErrors = TEST;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1500);
camera.rotation.order = 'YXZ';
scene.add(camera);

export const clock = { value: 0 };               // seconds, shared by every animated shader
export const place = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };

// ── light: an early-morning sun, 26° up in the south-east: long shadows, warm light, cool shade.
// Sky light comes from above and a little bounces back off the ground. ──
export const SUN_DIR = new THREE.Vector3(0.543, 0.438, 0.717).normalize();   // from the ground towards the sun
const ZENITH = new THREE.Color(0x3a6fb5), SUN_COLOR = new THREE.Color(0xffdfb4);
// Outdoors the sun is several times stronger than the sky, which is what makes shade read as shade.
scene.add(new THREE.HemisphereLight(0xb4cdf6, 0x5c553c, 0.85));
export const sun = new THREE.DirectionalLight(SUN_COLOR, 5.0);
scene.add(sun, sun.target);

// ── haze and mist. Haze thickens with distance and takes its colour from where you look: warm and
// bright towards the sun, cool and blue away from it. It never swallows the land whole: however
// far away, the land keeps a little of its own colour, so far country reads as country and not as
// a bank of fog (the horizon ranges are painted to match). Mist is extra haze that lies in the low
// ground and thins out with height, so hollows are soft and white while the hilltops stand clear. ──
export const HAZE = new THREE.Color(0xbfd0d6);   // the middle of the range: across the sun
export const HAZE_MAX = 0.86;
const HAZE_COOL = new THREE.Color(0xa9c2d8), HAZE_WARM = new THREE.Color(0xf6dfbd), MIST_WHITE = new THREE.Color(0xe9eef0);
const SUN_BEARING = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();
const MIST = { floor: heightRange.min + (heightRange.max - heightRange.min) * 0.1, fall: 1 / 8, thick: 0.0052 };
const HAZE_DENSITY = 0.0041;                     // about a fifth of a tree's colour is left at 300 m
// The haze colour towards (x, z), which need not be a unit vector. The shaders do the same sum.
export function hazeTowards(x, z, out = new THREE.Color()) {
  const s = 0.5 + 0.5 * (x * SUN_BEARING.x + z * SUN_BEARING.y) / Math.max(Math.hypot(x, z), 1e-4);
  return out.copy(HAZE_COOL).lerp(HAZE_WARM, s * s * s);
}
const vec3 = c => `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
const HAZE_GLSL = /* glsl */`
  vec3 hazeTowards( vec3 dir ) {
    float s = 0.5 + 0.5 * dot( dir.xz / max( length( dir.xz ), 0.0001 ), vec2( ${SUN_BEARING.x.toFixed(4)}, ${SUN_BEARING.y.toFixed(4)} ) );
    return mix( ${vec3(HAZE_COOL)}, ${vec3(HAZE_WARM)}, s * s * s );
  }`;
// The one number that differs from course to course is the height of the valley floor. It goes to
// the shaders in the fog's density, which three.js already hands to every material; the real
// density is written into the shader. The browser keeps built shaders by their text, so with the
// height written in instead, every new course had to have all of its shaders built afresh.
scene.fog = new THREE.FogExp2(HAZE, MIST.floor);
{
  // Every material's fog becomes this. It needs to know where each point is, not only how deep
  // into the picture, so the vertex shader passes on the way from the camera to the point.
  const C = THREE.ShaderChunk;
  if (!C.fog_vertex.includes('vFogDepth = - mvPosition.z') || !C.fog_fragment.includes('fogDensity * fogDensity * vFogDepth * vFogDepth')) console.warn('haze: the fog shader has changed');
  C.fog_pars_vertex = /* glsl */`
    #ifdef USE_FOG
      varying float vFogDepth;
      varying vec3 vFogRay;
    #endif`;
  C.fog_vertex = /* glsl */`
    #ifdef USE_FOG
      vFogDepth = - mvPosition.z;
      vFogRay = mvPosition.xyz * mat3( viewMatrix );
    #endif`;
  C.fog_pars_fragment = /* glsl */`
    #ifdef USE_FOG
      uniform vec3 fogColor;
      uniform float fogDensity;
      varying float vFogDepth;
      varying vec3 vFogRay;
      ${HAZE_GLSL}
    #endif`;
  C.fog_fragment = /* glsl */`
    #ifdef USE_FOG
      float fogLength = length( vFogRay );
      vec3 fogDir = vFogRay / max( fogLength, 0.001 );
      float fogHaze = ${(HAZE_DENSITY ** 2).toExponential(4)} * vFogDepth * vFogDepth;
      // mist along the ray: thickest at the valley floor, and the ray climbs out of it or sinks into it
      float fogClimb = fogDir.y * fogLength * ${MIST.fall.toFixed(4)};
      float fogMist = ${MIST.thick.toFixed(4)} * exp( - max( cameraPosition.y - fogDensity, 0.0 ) * ${MIST.fall.toFixed(4)} ) * fogLength
        * ( abs( fogClimb ) < 0.01 ? 1.0 : ( 1.0 - exp( - fogClimb ) ) / fogClimb );
      float fogFactor = 1.0 - exp( - fogHaze - fogMist );
      vec3 fogTint = mix( hazeTowards( fogDir ), ${vec3(MIST_WHITE)}, 0.45 * fogMist / ( fogHaze + fogMist + 0.0001 ) );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor * ${HAZE_MAX} );
    #endif`;
}

// Shadows cover a square around you. The square moves in whole shadow-map texels, so the shadows
// do not shimmer as you run. How big it is, and how fine, goes by the quality level.
sun.castShadow = true;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.12;
sun.shadow.radius = 1.6;
const lightRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
const lightUp = new THREE.Vector3().crossVectors(SUN_DIR, lightRight).normalize();
let texel = 1;
const snap = v => Math.round(v / texel) * texel;
// Where the shadows are: the middle of the square and its two axes, for shaders that need to know
// where the shadows stop. They fade out towards the square's edge instead of ending at a line.
export const shadowBox = { centre: sun.target.position, right: lightRight, up: lightUp, half: { value: 0 } };
follow(({ shadow: [half, map] }) => {
  if (half === shadowBox.half.value && map === sun.shadow.mapSize.x) return;
  shadowBox.half.value = half; texel = 2 * half / map;
  sun.shadow.mapSize.set(map, map);                        // the next frame makes the map that size
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 520 });
  sun.shadow.camera.updateProjectionMatrix();
});
{
  const chunk = THREE.ShaderChunk.lights_fragment_begin, call = /getShadow\( directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \] \)/;
  if (!call.test(chunk)) console.warn('shadow fade: the shader has changed, shadows will end at a line');
  THREE.ShaderChunk.lights_fragment_begin = chunk.replace(call, m =>
    `mix( ${m}, 1.0, smoothstep( 0.8, 0.98, 2.0 * max( abs( vDirectionalShadowCoord[ i ].x - 0.5 ), abs( vDirectionalShadowCoord[ i ].y - 0.5 ) ) ) )`);
}
function aimSun(p) {
  sun.target.position.set(0, 0, 0)
    .addScaledVector(lightRight, snap(p.dot(lightRight)))
    .addScaledVector(lightUp, snap(p.dot(lightUp)))
    .addScaledVector(SUN_DIR, p.dot(SUN_DIR));
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 260);
}

// ── sky: a gradient from haze at the horizon to blue overhead, the sun, and drifting clouds ──
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { zenith: { value: ZENITH }, sunDir: { value: SUN_DIR }, sunColor: { value: SUN_COLOR }, time: clock },
  vertexShader: /* glsl */`
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 zenith, sunDir, sunColor;
    uniform float time;
    varying vec3 vDir;
    ${HAZE_GLSL}
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + 17.0; a *= 0.5; }
      return v;
    }
    void main() {
      vec3 d = normalize(vDir);
      float up = max(d.y, 0.0), s = max(dot(d, sunDir), 0.0);
      vec3 haze = hazeTowards(d);
      // overhead the sky is deep blue, paler on the sun's side; the haze colour holds only near the horizon
      vec3 col = mix(haze, mix(zenith, vec3(0.36, 0.56, 0.86), s * s), pow(up, 0.4));
      // the sun: its disc, the glare round it, and a warm glow that reaches down into the haze
      col += sunColor * (pow(s, 1100.0) * 8.0 + pow(s, 70.0) * 0.3 + pow(s, 9.0) * 0.1);
      col += vec3(1.0, 0.7, 0.4) * pow(s, 3.0) * 0.1 * (1.0 - up) * (1.0 - up);
      // clouds: noise on a flat layer overhead, thinning into the haze towards the horizon
      vec2 uv = d.xz / (d.y + 0.12) * 1.3 + vec2(time * 0.004, time * 0.0015);
      float c = smoothstep(0.52, 0.8, fbm(uv)) * smoothstep(0.02, 0.22, d.y);
      float lit = 0.7 + 0.3 * smoothstep(0.45, 0.9, fbm(uv + sunDir.xz * 0.08));
      vec3 cloud = mix(haze, vec3(1.0, 0.97, 0.92), 0.72) * lit + sunColor * pow(s, 5.0) * 0.25;   // brighter and warmer near the sun
      col = mix(col, cloud, c * 0.85);
      if (d.y < 0.0) col = haze;
      gl_FragColor = vec4(col, d.y < 0.0 ? 1.0 : c * 0.75);   // alpha: how much stands between you and the open sky
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
sky.frustumCulled = false;
sky.renderOrder = -10;
scene.add(sky);
export const aroundCamera = [sky];           // things so far away that they move with you

// Glossy things (water, the receiver's metal) reflect the sky.
{
  const pmrem = new THREE.PMREMGenerator(renderer), probe = new THREE.Scene();
  probe.add(new THREE.Mesh(sky.geometry, skyMat));
  scene.environment = pmrem.fromScene(probe, 0, 1, 2000).texture;
  scene.environmentIntensity = 0.7;
  pmrem.dispose();
}

// Shaders are built by the graphics driver, and that is the slowest single part of loading: a
// quarter of a second for the fifty or so the game uses. The driver can build them in the
// background, so each is asked for as soon as something that needs it exists, and they are built
// while the rest of the world is still being made instead of all holding up the first frame.
// One example of each kind of thing is enough; `more` is for kinds that are only made later.
const asked = new Set();
export function warmUp(more = []) {
  const examples = [];
  const see = o => {
    if (!(o.isMesh || o.isPoints) || !o.material || Array.isArray(o.material)) return;
    const g = o.geometry, key = o.material.uuid + (o.isInstancedMesh ? 'i' : '') + (o.instanceColor ? 'c' : '') + Object.keys(g.attributes) + (g.attributes.color?.itemSize ?? '');
    if (!asked.has(key)) { asked.add(key); examples.push(o); }
  };
  scene.traverse(see);
  more.forEach(see);
  if (!examples.length) return;
  renderer.compile({ traverse: fn => examples.forEach(fn), traverseVisible() {} }, camera, scene);
  renderer.getContext().flush();                 // hand the work to the driver now, not at the first frame
}

// The shadows are drawn with shaders of their own, which Three.js makes the first time a thing
// casts one. Ask for the same ones ahead: what must match is the side, the cut-out picture and how
// the thing is drawn. They are made for a picture of their own, in which there is no haze.
const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
const cast = new Set(), elsewhere = new THREE.WebGLRenderTarget(1, 1);
export function warmShadows(more = []) {
  const examples = [], see = o => {
    const m = o.material;
    if (!o.isMesh || !o.castShadow) return;
    const key = [o.customDepthMaterial?.uuid, m.side, !!m.map, m.alphaTest > 0, !!o.isInstancedMesh, !!o.instanceColor, !!o.geometry.attributes.normal].join();
    if (cast.has(key)) return;
    cast.add(key);
    const depth = o.customDepthMaterial ?? new THREE.MeshDepthMaterial({ side: SHADOW_SIDE[m.side], map: m.map, alphaTest: m.alphaToCoverage ? 0.5 : m.alphaTest });
    examples.push(Object.create(o, { material: { value: depth } }));
  };
  scene.traverse(see);
  more.forEach(see);
  if (!examples.length) return;
  const { fog } = scene, target = renderer.getRenderTarget();
  scene.fog = null;
  renderer.setRenderTarget(elsewhere);
  renderer.compile({ traverse: fn => examples.forEach(fn), traverseVisible() {} }, camera, scene);
  renderer.setRenderTarget(target);
  scene.fog = fog;
  renderer.getContext().flush();
}
// Say so if a shader did not build. Call once the game is on the screen: asking earlier would wait for the driver.
export function reportShaders() {
  const gl = renderer.getContext();
  for (const { program, name, cacheKey } of renderer.info.programs) if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    console.error('shader did not build:', name || cacheKey.slice(0, 80), gl.getProgramInfoLog(program), '(load with ?test=1 for the whole log)');
}

// How many device pixels to a CSS pixel: what the screen has, within what the quality level allows.
function fitPixels() {
  const [most, millions] = quality.settings.pixels, ratio = Math.min(devicePixelRatio, most, Math.sqrt(millions * 1e6 / (innerWidth * innerHeight)));
  if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
}
follow(fitPixels);
export function resize() {
  fitPixels();
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}

// Call after the camera has been placed for the frame.
export function drawFrame(seconds) {
  clock.value = seconds;
  for (const far of aroundCamera) far.position.copy(camera.position);
  aimSun(camera.position);
  renderer.render(scene, camera);
}
