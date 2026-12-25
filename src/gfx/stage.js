// The stage everything is drawn on: renderer, camera, sky, sun with shadows, and haze.

import * as THREE from 'three';

export const canvas = document.getElementById('view');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1500);
camera.rotation.order = 'YXZ';
scene.add(camera);

export const clock = { value: 0 };               // seconds, shared by every animated shader
export const place = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };

// ── light: a mid-morning sun from the south-east, sky light from above, bounce from the ground ──
export const SUN_DIR = new THREE.Vector3(0.5, 0.56, 0.66).normalize();   // from the ground towards the sun
export const HAZE = new THREE.Color(0xbfd0d6);
const ZENITH = new THREE.Color(0x3d74b8), SUN_COLOR = new THREE.Color(0xfff0d8);
scene.fog = new THREE.FogExp2(HAZE, 0.0041);     // about a fifth of a tree's colour is left at 300 m
// Haze never swallows the land whole: however far away, it keeps a little of its own colour, so
// far country reads as country and not as a bank of fog. The horizon ranges are painted to match.
export const HAZE_MAX = 0.86;
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
  'mix( gl_FragColor.rgb, fogColor, fogFactor )', `mix( gl_FragColor.rgb, fogColor, fogFactor * ${HAZE_MAX} )`);
// Outdoors the sun is several times stronger than the sky, which is what makes shade read as shade.
scene.add(new THREE.HemisphereLight(0xbcd3f5, 0x5c553c, 0.85));
export const sun = new THREE.DirectionalLight(SUN_COLOR, 4.2);
scene.add(sun, sun.target);

// Shadows cover a square around you. The square moves in whole shadow-map texels, so the shadows
// do not shimmer as you run.
const SHADOW_HALF = 85, SHADOW_MAP = 2048;
sun.castShadow = true;
sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 520 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.12;
sun.shadow.radius = 1.6;
const lightRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize();
const lightUp = new THREE.Vector3().crossVectors(SUN_DIR, lightRight).normalize();
const texel = 2 * SHADOW_HALF / SHADOW_MAP, snap = v => Math.round(v / texel) * texel;
// Where the shadows are: the middle of the square and its two axes, for shaders that need to know
// where the shadows stop. They fade out towards the square's edge instead of ending at a line.
export const shadowBox = { centre: sun.target.position, right: lightRight, up: lightUp, half: SHADOW_HALF };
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
  uniforms: { haze: { value: HAZE }, zenith: { value: ZENITH }, sunDir: { value: SUN_DIR }, sunColor: { value: SUN_COLOR }, time: clock },
  vertexShader: /* glsl */`
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 haze, zenith, sunDir, sunColor;
    uniform float time;
    varying vec3 vDir;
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
      float up = max(d.y, 0.0);
      vec3 col = mix(haze, zenith, pow(up, 0.55));
      float s = max(dot(d, sunDir), 0.0);
      col += sunColor * (pow(s, 900.0) * 6.0 + pow(s, 40.0) * 0.22 + pow(s, 6.0) * 0.1);
      // clouds: noise on a flat layer overhead, thinning into the haze towards the horizon
      vec2 uv = d.xz / (d.y + 0.12) * 1.3 + vec2(time * 0.004, time * 0.0015);
      float c = smoothstep(0.5, 0.78, fbm(uv)) * smoothstep(0.02, 0.22, d.y);
      float lit = 0.72 + 0.28 * smoothstep(0.45, 0.9, fbm(uv + sunDir.xz * 0.08));
      col = mix(col, mix(haze, vec3(1.0), 0.75) * lit, c * 0.85);
      if (d.y < 0.0) col = haze;
      gl_FragColor = vec4(col, 1.0);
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

export function resize() {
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
