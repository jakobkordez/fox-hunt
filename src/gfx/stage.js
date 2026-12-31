// The stage everything is drawn on: renderer, camera, sky, sun with shadows, haze and mist.

import * as THREE from 'three';
import { TEST, HALF, BEYOND } from '../config.js';
import { follow, quality, shareOf, timesOf } from './quality.js';

export const canvas = document.getElementById('view');
// Out of sight until the first frame: to show the canvas, even an empty one, Firefox waits for the graphics card, and so for all shaders asked for by then: the page stood still for 0.7 s.
canvas.style.visibility = 'hidden';
// The picture keeps an alpha channel: the sky is drawn with none, which tells the sun shafts what
// stands in front of it (see finish.js, which also makes the finished picture solid again). Whether edges are smoothed is quality.js's to say, and holds for as long as the page is there.
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.smooth, alpha: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
// Three.js reads the driver's log of every shader when it is first used, two milliseconds apiece,
// most of the first frame. Only test mode does that; otherwise reportShaders() looks afterwards.
renderer.debug.checkShaderErrors = TEST;
// How many samples a pixel the antialiasing takes: what this machine gives. Asked here, while the graphics card has nothing
// to do: the page waits for the answer until all that was handed to the card before is done.
export const SAMPLES = Math.max(1, renderer.getContext().getParameter(renderer.getContext().SAMPLES) | 0);

const LONGEST = Math.min(renderer.capabilities.maxTextureSize, renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE));       // pixels: the longest side a picture may have here

export const scene = new THREE.Scene();
// It sees as far as from one corner of the course to the opposite one of the land beyond. What lies past its end is cut off by depth, not by distance, so far hills would come and go as you turn.
export const camera = new THREE.PerspectiveCamera(70, 1, 0.1, (HALF + BEYOND) * Math.SQRT2);
camera.rotation.order = 'YXZ';
scene.add(camera);

// The order in which solid things are drawn (`renderOrder`). What is hidden costs next to nothing if what hides it is there first, so it
// goes from near to far: the receiver, the trees, the far trees, all the rest (0), the ground, most of which lies under grass and litter, and last the sky and the hills on the horizon,
// which a wood hides nearly all of; those lie at the very end of what the camera sees (FARTHEST), behind all land. The picture is
// the same in any order. Within one of these, three.js goes by material and then draws the nearest patch first.
export const ORDER = { receiver: -5, poles: -4, trees: -3, farPoles: -2, farTrees: -1, ground: 1, sky: 10, hills: 11 };
export const FARTHEST = 'gl_Position.z = gl_Position.w;';           // for the end of a vertex shader

export const clock = { value: 0 };               // seconds, shared by every animated shader
export const place = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };

// ── light: the sun of a midsummer morning, 26° up and a little north of east (82°), as it stands in Slovenia (46° north) on 21 June at about eight
// by the clock: long shadows, warm light, cool shade.
// Sky light comes from above and a little bounces back off the ground. ──
export const SUN_DIR = new THREE.Vector3(0.891, 0.438, -0.119).normalize();   // from the ground towards the sun
const ZENITH = new THREE.Color(0x3a6fb5), SUN_COLOR = new THREE.Color(0xffdfb4);
// Outdoors the sun is several times stronger than the sky, which is what makes shade read as shade.
scene.add(new THREE.HemisphereLight(0xb4cdf6, 0x5c553c, 0.85));
export const sun = new THREE.DirectionalLight(SUN_COLOR, 5.0);
scene.add(sun, sun.target);
// How much sky light is added where the sun is kept off, in the thickest wood (0: none, 1: as much again); in the
// open it is a tenth of that. Turn this for lighter or darker shade. See the end of dress() in shading.js.
export const shadeLight = { value: 1.2 };

// ── haze and mist. Haze thickens with distance and takes its colour from where you look: pale and
// bright towards the sun, without orange (the owner's wish), cool and blue away from it. It never swallows the land whole: however
// far away, the land keeps a little of its own colour, so far country reads as country and not as
// a bank of fog (the horizon ranges are painted to match). Mist is extra haze that lies in the low
// ground and thins out with height, so hollows are soft and white while the hilltops stand clear. ──
export const HAZE = new THREE.Color(0xbfd0d6);   // the middle of the range: across the sun
export const HAZE_MAX = 0.86;
const HAZE_COOL = new THREE.Color(0xa9c2d8), HAZE_WARM = new THREE.Color(0xe2e5e6), MIST_WHITE = new THREE.Color(0xe9eef0);
const SUN_BEARING = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();
const MIST = { fall: 1 / 8, thick: 0.0017 };
const HAZE_DENSITY = 0.0025;                     // over half of a tree's colour is left at 300 m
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
scene.fog = new THREE.FogExp2(HAZE, 0);
// The stage stands before the land is there, so that its first shaders and the textures are under way while the course is set: how high the land is comes when it is known.
let lowest = 0;
export function setLand({ min, max }, heights) {
  scene.fog.density = min + (max - min) * 0.1;
  lowest = heights.reduce((a, b) => Math.min(a, b)) - 5;      // metres to spare: for channels and pools. (`min` leaves out the land round the course)
}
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

// Whether the shadow of a thing inside `ball` can fall on anything in the picture: the ball, drawn out
// away from the sun until it is under the lowest ground there is, against the sides of what you see.
// Most of what stands round you throws its shadow somewhere else, and need not be drawn for it.
const seen = new THREE.Frustum(), seenMatrix = new THREE.Matrix4(), BLUR = 1.5;      // metres to spare for a soft edge. (heightRange leaves out the land round the course)
export function look() {                         // call once the camera is where it will be for the frame
  camera.updateWorldMatrix(false, false);
  seen.setFromProjectionMatrix(seenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}
export function shadowShows({ center: { x, y, z }, radius }) {
  const r = radius + BLUR, long = Math.max(0, (y + r - lowest) / SUN_DIR.y);
  for (let i = 0; i < 6; i++) {
    if (i === 4) continue;                       // the far side of the view: the shadows do not reach that far
    const { normal: n, constant } = seen.planes[i], here = n.x * x + n.y * y + n.z * z + constant;
    if (Math.max(here, here - long * (n.x * SUN_DIR.x + n.y * SUN_DIR.y + n.z * SUN_DIR.z)) < -r) return false;
  }
  return true;
}
// The same for one thing among many, and whether it is in the picture itself. 2: its shadow may fall in view (and it may be in view
// too), 1: only it is in view, 0: neither. With enough to spare that it holds until you have gone STEP metres or turned by TURN.
export const STEP = 2, TURN = 0.07;              // metres, radians
export function needOf(x, y, z, radius) {
  const p = camera.position, dx = x - p.x, dy = y - p.y, dz = z - p.z, r = radius + BLUR + STEP + TURN * Math.sqrt(dx * dx + dy * dy + dz * dz);
  const long = Math.max(0, (y + r - lowest) / SUN_DIR.y), wide = shadowBox.half.value + r;
  let casts = Math.abs(dx * lightRight.x + dy * lightRight.y + dz * lightRight.z) < wide && Math.abs(dx * lightUp.x + dy * lightUp.y + dz * lightUp.z) < wide, shows = true;
  for (let i = 0; i < 6; i++) {
    if (i === 4) continue;
    const { normal: n, constant } = seen.planes[i], here = n.x * x + n.y * y + n.z * z + constant;
    if (here < -r) { shows = false; if (here - long * (n.x * SUN_DIR.x + n.y * SUN_DIR.y + n.z * SUN_DIR.z) < -r) return 0; }
  }
  return casts ? 2 : shows ? 1 : 0;
}

// ── clouds, and the shade they throw. The clouds are noise on a flat layer (`cloudCover`): the sky
// draws them, and the shade on the land is the same noise looked up where the line from a point to
// the sun meets the layer, so the ground darkens where you stand when a cloud slides over the sun.
// The layer stands still over the land (but for its drift), so running moves you under it.
//
// The noise is far too dear to work out for every point of every leaf. It is painted once into a
// small picture, and that is what the lit materials read. The picture is fixed to the clouds and
// not to you, so it is painted again only after they and you have moved apart by 150 m. ──
const CLOUD_SCALE = 1 / 450;                     // of the noise, to a metre of land: the biggest clouds are some hundreds of metres across
const CLOUD_DRIFT = new THREE.Vector2(0.004, 0.0015);      // of the noise, a second: 1.9 m/s over the land
const CLOUD_LEAN = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).divideScalar(SUN_DIR.y);      // how far the line to the sun goes sideways for each metre up
const skyCloud = (x, y, z) => new THREE.Vector2(x, z).multiplyScalar(1.3 / (y + 0.12));  // where in the noise you look, in a direction; the sky shader does the same
const CLOUD_SUN = skyCloud(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);
const CLOUD_MEAN = 0.17;                         // the shade there is on average, over all the noise
// How much of the sunlight the thickest cloud takes (a fifth, less what is given back). What the clouds take on average is given back
// everywhere, so the land as a whole is as bright as without them.
export const clouds = { shade: 0.24 };
// `cloudShade`: a cloud need not be thick to dull the sun.
const CLOUD_GLSL = /* glsl */`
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
  float cloudCover(vec2 uv) { return smoothstep(0.52, 0.8, fbm(uv)); }
  float cloudShade(vec2 uv) { return smoothstep(0.0, 0.5, cloudCover(uv)); }
`;
const vec2 = v => `vec2( ${v.x.toFixed(6)}, ${v.y.toFixed(6)} )`;
// Where in the noise a point of the land has its shade from, before the drift (`uCloud.xy`).
const CLOUD_OVER = /* glsl */`
  vec2 cloudOver( vec3 p ) { return ( p.xz - p.y * ${vec2(CLOUD_LEAN)} ) * ${CLOUD_SCALE.toFixed(8)}; }`;
const CLOUD_TEXELS = 256, CLOUD_SPAN = 16 / 3;   // the picture's width in texels, and in units of the noise: 2400 m of land, 9.4 m a texel
const cloudMap = new THREE.WebGLRenderTarget(CLOUD_TEXELS, CLOUD_TEXELS, { depthBuffer: false });
const cloudShift = { value: new THREE.Vector2() };          // what the drift, and where you are, add to where the sky looks in the noise
const uCloudMap = { value: cloudMap.texture }, uCloud = { value: new THREE.Vector4() };      // where the picture lies, how deep the shade is, what is given back
export const cloudUniforms = { uCloudMap, uCloud };
// For the shaders: how strong the sun is at a point of the world, about 1.
export const SUN_THROUGH_CLOUDS = /* glsl */`
  uniform sampler2D uCloudMap;
  uniform vec4 uCloud;
  ${CLOUD_OVER}
  float sunThroughClouds( vec3 p ) { return uCloud.w - uCloud.z * texture2D( uCloudMap, cloudOver( p ) * ${(1 / CLOUD_SPAN).toFixed(6)} + uCloud.xy ).r; }`;
// The same without the picture, for things farther off than it reaches (the horizon, corner by corner).
export const farClouds = { uCloudDrift: { value: new THREE.Vector2() }, uCloud };
export const SUN_THROUGH_FAR_CLOUDS = /* glsl */`
  uniform vec2 uCloudDrift;
  uniform vec4 uCloud;
  ${CLOUD_GLSL}
  ${CLOUD_OVER}
  float sunThroughClouds( vec3 p ) { return uCloud.w - uCloud.z * cloudShade( cloudOver( p ) + uCloudDrift ); }`;
{
  // Into every lit material there is or will be: the sun's light is dulled before its shadows are
  // put in, so where trees keep the sun off anyway, nothing changes.
  const C = THREE.ShaderChunk, start = 'IncidentLight directLight;', light = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (!C.lights_fragment_begin.includes(start) || !C.lights_fragment_begin.includes(light)) console.warn('cloud shade: the shader has changed, there will be none');
  C.lights_pars_begin += SUN_THROUGH_CLOUDS;
  C.lights_fragment_begin = C.lights_fragment_begin
    .replace(start, `${start}\nfloat cloudLight = sunThroughClouds( cameraPosition + geometryPosition * mat3( viewMatrix ) );`)
    .replace(light, `${light}\ndirectLight.color *= cloudLight;`);
  // Three.js gives each material a copy of its uniforms. These two have to be the same ones for all.
  const { clone } = THREE.UniformsUtils;
  THREE.UniformsUtils.clone = from => Object.assign(clone(from), 'directionalLights' in from ? cloudUniforms : null);
}
const cloudQuad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uMiddle: { value: new THREE.Vector2(Infinity) } },
  vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy * 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
  fragmentShader: `uniform vec2 uMiddle; varying vec2 vAt; ${CLOUD_GLSL} void main() { gl_FragColor = vec4( vec3( cloudShade( uMiddle + vAt * ${CLOUD_SPAN.toFixed(6)} ) ), 1.0 ); }`,
}));
cloudQuad.frustumCulled = false;
const cloudScene = new THREE.Scene().add(cloudQuad), flatCamera = new THREE.Camera(), overhead = new THREE.Vector2();
function warmClouds() {
  renderer.setRenderTarget(cloudMap);
  renderer.compile(cloudScene, flatCamera);
  renderer.setRenderTarget(null);
}
function moveClouds(seconds) {
  const p = camera.position, drift = farClouds.uCloudDrift.value.copy(CLOUD_DRIFT).multiplyScalar(seconds).add(CLOUD_SUN);
  cloudShift.value.set(p.x, p.z).addScaledVector(CLOUD_LEAN, -p.y).multiplyScalar(CLOUD_SCALE);
  overhead.copy(cloudShift.value).add(drift);                                    // where in the noise the sun is, for you
  cloudShift.value.addScaledVector(CLOUD_DRIFT, seconds);
  const { value: middle } = cloudQuad.material.uniforms.uMiddle;
  if (!(middle.distanceTo(overhead) < CLOUD_SPAN / 16)) {
    middle.copy(overhead);
    renderer.setRenderTarget(cloudMap);
    renderer.render(cloudScene, flatCamera);
    renderer.setRenderTarget(null);
  }
  uCloud.value.set((drift.x - middle.x) / CLOUD_SPAN + 0.5, (drift.y - middle.y) / CLOUD_SPAN + 0.5, clouds.shade, 1 + clouds.shade * CLOUD_MEAN);
}

// ── sky: a gradient from haze at the horizon to blue overhead, the sun, and drifting clouds ──
// `skyAt`: the colour of the sky in a direction, and how much cloud there is. The sky is drawn with it and so is its mirror image in
// the water (terrain.js), which leaves out the sun's disc (`disc` 0) and may leave out the clouds (`cloudy` 0). It calls
// hazeTowards(), which every material with fog has; one without puts HAZE_GLSL in front.
export const skyUniforms = { zenith: { value: ZENITH }, sunDir: { value: SUN_DIR }, sunColor: { value: SUN_COLOR }, cloudShift };
export const SKY_GLSL = /* glsl */`
    uniform vec3 zenith, sunDir, sunColor;
    uniform vec2 cloudShift;
    ${CLOUD_GLSL}
    vec4 skyAt(vec3 d, float disc, float cloudy) {
      float up = max(d.y, 0.0), s = max(dot(d, sunDir), 0.0);
      vec3 haze = hazeTowards(d);
      if (d.y < 0.0) return vec4(haze, 1.0);
      // overhead the sky is deep blue, paler on the sun's side; the haze colour holds only near the horizon
      vec3 col = mix(haze, mix(zenith, vec3(0.36, 0.56, 0.86), s * s), pow(up, 0.4));
      // the sun: its disc, the glare round it, and a faint glow that reaches down into the haze
      col += sunColor * (pow(s, 1100.0) * 8.0 * disc + pow(s, 70.0) * 0.3 + pow(s, 9.0) * 0.1);
      col += vec3(1.0, 0.92, 0.8) * pow(s, 3.0) * 0.05 * (1.0 - up) * (1.0 - up);
      // clouds: noise on a flat layer overhead, thinning into the haze towards the horizon
      float c = cloudy * smoothstep(0.02, 0.22, d.y);
      if (c > 0.0) {
        vec2 uv = d.xz / (d.y + 0.12) * 1.3 + cloudShift;
        c *= cloudCover(uv);
        if (c > 0.0) {
          float lit = 0.7 + 0.3 * smoothstep(0.45, 0.9, fbm(uv + sunDir.xz * 0.08));
          vec3 cloud = mix(haze, vec3(1.0, 0.97, 0.92), 0.72) * lit + sunColor * pow(s, 5.0) * 0.25;   // brighter and warmer near the sun
          col = mix(col, cloud, c * 0.85);
        }
      }
      return vec4(col, c);
    }`;
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: skyUniforms,
  vertexShader: /* glsl */`
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      ${FARTHEST}
    }`,
  fragmentShader: /* glsl */`
    varying vec3 vDir;
    ${HAZE_GLSL}
    ${SKY_GLSL}
    void main() {
      vec3 d = normalize(vDir);
      vec4 seen = skyAt(d, 1.0, 1.0);
      gl_FragColor = vec4(seen.rgb, d.y < 0.0 ? 1.0 : seen.a * 0.75);   // alpha: how much stands between you and the open sky
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
sky.frustumCulled = false;
sky.renderOrder = ORDER.sky;
scene.add(sky);
export const aroundCamera = [sky];           // things so far away that they move with you

// Glossy things (water, the receiver's metal) reflect the sky: a picture of it, blurred step by step for the rougher ones.
// It takes three shaders, one of them slow to build, and nobody needs it before something is drawn. So its shaders are asked for here, and it is made with
// the first thing drawn: the driver has built them by then. (Made sooner, it held up the page in Firefox until every shader asked for by then was built.)
const pmrem = new THREE.PMREMGenerator(renderer), skyRoom = new THREE.Scene().add(new THREE.Mesh(sky.geometry, skyMat));
{
  const target = new THREE.WebGLCubeRenderTarget(16, { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace });
  const ask = thing => { renderer.setRenderTarget(target); renderer.compile(thing, flatCamera); renderer.setRenderTarget(null); };
  ask(skyRoom);
  // Three.js has no call for the other two: let it go through the motions, and compile where it would draw. If its insides
  // have changed they are not asked for ahead, and loading waits for them as it used to.
  const draws = pmrem._cubeMapGenerator, { render } = draws ?? {};
  if (render && pmrem._setSize && pmrem._applyPMREM && pmrem._allocateTarget && pmrem._getSourceTarget) {
    const seen = new Set();
    draws.render = (to, level, material) => { if (!seen.has(material)) { seen.add(material); ask(new THREE.Scene().add(new THREE.Mesh(new THREE.BoxGeometry(), material))); } };
    pmrem._setSize(256);
    pmrem._getSourceTarget(true);
    const unmade = pmrem._allocateTarget();
    pmrem._applyPMREM(unmade);
    scene.environment = unmade.texture;            // a stand-in until reflectSky() has the real one: of the same kind and size, which is all of it that goes into a shader
    draws.render = render;
  } else console.warn('sky reflection: three.js has changed, its shaders are not asked for ahead');
  target.dispose();
}
let reflected = false;
function reflectSky() {
  reflected = true;
  scene.environment = pmrem.fromScene(skyRoom, 0, 1, 2000).texture;
  scene.environmentIntensity = 0.7;
  pmrem.dispose();
}

// What the far trees' pictures are taken with (takePictures in plants.js, which puts the real atlas in). It is here so that its
// shader, too, is built while the textures are painted; the pictures cannot be taken before it is there.
// Bark has no holes, but it is in one atlas with the leaves (textures.js: the tiles in BARK_TILES, counted from the top left, ATLAS_ROWS rows of four). From afar the coarser copies of that are used, which have the see-through tiles
// beside it mixed into its edges, and a pixel at the edge of a triangle may even look a little beyond the tile: cut as leaves are, a trunk had a gap at every join of its bark.
// So bark is always whole, and has its colour from within its own tile. Which tile it is, each corner says (`vTile`: column, row from the bottom, and for bark which of BARK_TILES it is, from 1, or 0): it is the same at all three.
export const ATLAS_ROWS = 4, BARK_TILES = [2, 3, 4, 10, 15], IN_ATLAS = `vec2(4.0, ${ATLAS_ROWS}.0)`;
export const tileAt = (u, v) => Math.floor(u * 4) + 4 * (ATLAS_ROWS - 1 - Math.floor(v * ATLAS_ROWS));        // the tile at a place of the texture
export const WHOLE_BARK = {
  vertex: text => 'varying vec3 vTile;\n' + text.replace('#include <uv_vertex>', /* glsl */`#include <uv_vertex>
    vTile.xy = floor(vMapUv * ${IN_ATLAS});
    vTile.z = ${BARK_TILES.map((n, i) => `vTile.xy == vec2(${n % 4}.0, ${ATLAS_ROWS - 1 - Math.floor(n / 4)}.0) ? ${i + 1}.0 : `).join('')}0.0;`),
  // `seen`: what the texture has at this point
  fragment: seen => /* glsl */`
    bool isBark = vTile.z > 0.5;
    vec2 alongX = dFdx(vMapUv), alongY = dFdy(vMapUv);
    if (isBark && ${seen}.a < 0.99) {
      ${seen} = textureGrad(map, (clamp(vMapUv * ${IN_ATLAS}, floor(vTile.xy + 0.5) + 0.03, floor(vTile.xy + 0.5) + 0.97)) / ${IN_ATLAS}, alongX, alongY);
      ${seen} = vec4(${seen}.rgb / max(${seen}.a, 0.1), 1.0);
    }`,
};
// `cutAfar`: how the leaves are cut out, as on a tree so far off that `x` times (as a power of two) coarser copies of their texture are used: less is left of thin ones there.
export const cutAfar = { value: new THREE.Vector3() };
export const pictureMaterial = new THREE.MeshBasicMaterial({ map: new THREE.DataTexture(new Uint8Array(4), 1, 1), vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
pictureMaterial.onBeforeCompile = shader => {        // as on the tree itself (`volume` and `leaves` in shading.js) the far side of a leaf card is darker, and one seen edge-on is gone
  shader.vertexShader = 'varying vec3 vAt;\n' + WHOLE_BARK.vertex(shader.vertexShader).replace('#include <project_vertex>', '#include <project_vertex>\n  vAt = mvPosition.xyz;');
  shader.uniforms.cutAfar = cutAfar;
  shader.fragmentShader = 'varying vec3 vAt, vTile;\nuniform vec3 cutAfar;\n' + shader.fragmentShader
    .replace('#include <map_fragment>', `
  vec4 seen = texture2D(map, vMapUv, cutAfar.x);${WHOLE_BARK.fragment('seen')}
  diffuseColor *= seen;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
  if (!gl_FrontFacing) diffuseColor.rgb *= 0.74;
  if (!isBark && abs(normalize(cross(dFdx(vAt), dFdy(vAt))).z) < 0.25) diffuseColor.a = 0.0;`)
    .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < alphaTest + min(cutAfar.z, cutAfar.y * fwidth(diffuseColor.a))) discard;');
};
{
  const leaf = new THREE.PlaneGeometry(), target = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace });
  leaf.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  renderer.setRenderTarget(target);
  renderer.compile(new THREE.Scene().add(new THREE.InstancedMesh(leaf, pictureMaterial, 1)), flatCamera);
  renderer.setRenderTarget(null);
  target.dispose();
}

// Shaders are built by the graphics driver, and that is the slowest single part of loading: a
// quarter of a second for the fifty or so the game uses. The driver can build them in the
// background, so each is asked for as soon as something that needs it exists, and they are built
// while the rest of the world is still being made instead of all holding up the first frame.
// One example of each kind of thing is enough; `more` is for kinds that are only made later.
warmClouds();
renderer.getContext().flush();
// In Firefox, which builds them one after the other (below), those of `more`, and of a material with `userData.rare`, `wait` until it is known whether the first picture shows such a thing: firstShaders() asks for them if it does, and else buildRest(), after it.
const asked = new Set(), kinds = [], held = [];     // kinds: those not drawn yet, for drawReady(); held: those not asked for yet
const kindOf = ({ material, geometry: g, isInstancedMesh, instanceColor }) => material.uuid + (isInstancedMesh ? 'i' : '') + (instanceColor ? 'c' : '') + Object.keys(g.attributes) + (g.attributes.color?.itemSize ?? '');
const programFor = new Map();                      // the shader of each kind: a material that is on things of two kinds has two, and itself only knows the last
const isKind = o => (o.isMesh || o.isPoints) && o.material && !Array.isArray(o.material);
export function warmUp(more = [], wait = !canAsk) {
  drawReady();
  if (!scene.environment) reflectSky();         // before the first is asked for: whether there is a reflection goes into the shaders. (Only if there is no stand-in for it.)
  const examples = [];
  const seeFor = list => o => {
    if (!isKind(o)) return;
    const key = kindOf(o);
    if (!asked.has(key)) { asked.add(key); (wait && o.material.userData.rare ? held : list).push(o); }
  };
  scene.traverse(seeFor(examples));
  more.forEach(seeFor(wait ? held : examples));
  build(examples);
  kinds.push(...examples);
}
function build(examples) {
  if (!examples.length) return;
  renderer.compile({ traverse: fn => examples.forEach(o => { fn(o); programFor.set(kindOf(o), renderer.properties.get(o.material).currentProgram); }), traverseVisible() {} }, camera, scene);
  renderer.getContext().flush();                 // hand the work to the driver now, not at the first frame
}
// The same for a kind of thing that takes long to make: ask as soon as its material is there, with a triangle that has the same
// `attributes` in the same order ({ name: [numbers a corner, as bytes from 0 to 1] }), so that warmUp() takes the real one for one it has met.
export function warmFor(material, attributes) { warmUp([triangleFor(material, attributes)], !canAsk && !!material.userData.rare); }
function triangleFor(material, attributes) {
  const g = new THREE.BufferGeometry();
  for (const [name, [size, bytes]] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(new (bytes ? Uint8Array : Float32Array)(3 * size), size, bytes === 'share'));
  g.attributes.position.array.set([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  return new THREE.Mesh(g, material);
}
// The same before the course is set (landMaterials.js). It holds nothing back (`rare`) and draws nothing.
export function warmEarly(material, attributes) {
  if (!scene.environment) return;                // no stand-in for the sky's reflection: then the shader is asked for with the thing itself
  const example = triangleFor(material, attributes);
  asked.add(kindOf(example));
  build([example]);
  kinds.push(example);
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
// What the first picture needs of the shaders asked for: all but those of things that are not in view. Call it with everything in its place for that picture.
const corner = new THREE.Vector3(), cornerIn = ({ geometry: { attributes: { position } }, matrixWorld }, { planes }) => {      // whether a corner of it is in view, with 3 m to spare
  for (let i = 0; i < position.count; i++) {
    corner.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
    if (planes.every(plane => plane.distanceToPoint(corner) > -3)) return true;
  }
  return false;
};
const programOf = o => programFor.get(kindOf(o)) ?? renderer.properties.get(o.material).currentProgram;
export function firstShaders() {
  scene.updateMatrixWorld();
  const seen = new Set(), later = new Set(), shown = new Set(), view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  scene.traverseVisible(o => { if ((o.isMesh || o.isPoints) && !Array.isArray(o.material) && (!o.frustumCulled || view.intersectsObject(o))) shown.add(o); });
  // All the water of a course is one mesh or two, which every view meets somewhere. Where none of it is in this one, it is left out until its shader is there.
  if (!canAsk) for (const o of shown) if (o.material.userData.rare && !o.isInstancedMesh && !cornerIn(o, view)) { shown.delete(o); if (held.some(h => h.material === o.material)) { o.visible = false; unseen.push(o); } }
  const wanted = new Set([...shown].map(kindOf)), now = held.filter(o => wanted.has(kindOf(o)));
  for (const o of now) held.splice(held.indexOf(o), 1);
  build(now);
  kinds.push(...now);
  for (const o of shown) seen.add(programOf(o));
  for (const o of kinds) { const program = programOf(o); if (!seen.has(program)) later.add(program); }
  return renderer.info.programs.filter(program => !later.has(program));
}
// Firefox has no KHR_parallel_shader_compile: it builds the shaders one after the other, beside the page, and cannot say which are ready. Whoever asks about one, or draws
// with it, waits for all that have been asked for (some 5 s). So there, once all are asked for, one mark goes into the card's work, which it reaches when they are built.
// (Not a mark after each lot: when some dozen are waiting, Firefox holds up the page at the next flush().)
export const canAsk = renderer.extensions.has('KHR_parallel_shader_compile');
let mark = null, allBuilt = canAsk;
function stillBuilding() {
  const gl = renderer.getContext();
  if (!mark) { mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return true; }
  if (gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
  gl.deleteSync(mark);
  allBuilt = true;
  return false;
}
// Asks for the shaders that were held back, one after the other, once the first picture is up: each takes Firefox some 0.1 s, in which it draws nothing. Says whether there are any left; call it again until there are none.
let underway = null;
const unseen = [], rest = [];                      // what is hidden until its shader is there; calls that ask for others
export const askLater = ask => { if (canAsk) ask(); else rest.push(ask); };
export function buildRest() {
  if (underway && stillBuilding()) return true;
  if (underway?.isObject3D) kinds.push(underway);
  underway = held.shift() ?? rest.shift();
  if (!underway) { for (const o of unseen.splice(0)) o.visible = true; return false; }
  if (underway.isObject3D) build([underway]); else underway();
  mark = null;
  return stillBuilding();
}
// How many of these are ready to draw with. Asking that does not wait for one. Three.js looks up the uniforms of each here, which would otherwise come in the
// frame that first draws with it, for some milliseconds a call, so that the page lives on: call it again, but not in the same
// breath. In a browser that cannot say what is ready none is touched before all are built.
const known = new Set();
export function countReady(programs, ms = 8) {
  if (renderer.getContext().isContextLost()) return programs.length;       // nothing more will come
  if (!allBuilt && stillBuilding()) return 0;
  const end = performance.now() + ms;
  for (const program of programs) if (!known.has(program) && performance.now() < end && program.isReady()) { program.getUniforms(); known.add(program); }
  return programs.filter(program => known.has(program)).length;
}
// Says whether the graphics card is through with all it has been given up to now; `ask` begins anew. After 10 s it is taken to be.
let fence = null, askedAt = 0;
export function cardDone(ask = false) {
  const gl = renderer.getContext();
  if (ask) { gl.deleteSync(fence); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); askedAt = performance.now(); gl.flush(); return false; }
  return !fence || gl.isContextLost() || performance.now() - askedAt > 10000 || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
}
// Draws up to `most` of the kinds of things whose shader is ready into a corner of the picture, which is hidden while loading, and drawn over later.
// The browser and the driver do part of their work only at a shader's first draw (some 35 ms each, on a computer that has not met it before), but not on
// the page's thread: so while the world is still being made, that is done for the shaders there are. What is not in the first
// picture goes on after it, one a frame, and is done before you come to the thing itself. Nothing is drawn while the card is still at the last ones.
// Where nobody can say what is ready, nothing is drawn while the world is being made (`most` is not given then).
export function drawReady(most = Infinity) {
  if (!kinds.length || most === Infinity && !canAsk || !cardDone()) return;
  countReady(kinds.map(programOf), 30);
  const some = kinds.filter(o => known.has(programOf(o))).slice(0, most);
  if (!some.length) return;
  for (const o of some) kinds.splice(kinds.indexOf(o), 1);
  drawInCorner(some);
  cardDone(true);
}
// How many of these programs are ready and have drawn once, or need not (what they are for is not one of the `kinds`): for the loading screen's count.
export function drawnOf(programs) {
  const waiting = new Set(kinds.map(programOf));
  return programs.filter(program => known.has(program) && !waiting.has(program)).length;
}
const DRAWN = 1;                                   // a layer of their own (layer 0 is the game's)
function drawInCorner(some) {
  if (!reflected) reflectSky();
  const were = some.map(o => [o, o.parent, o.visible, o.frustumCulled]), view = renderer.getViewport(new THREE.Vector4());
  const lights = scene.children.filter(o => o.isLight);
  for (const o of lights) o.layers.enable(DRAWN);
  for (const o of some) { if (!o.parent) scene.add(o); o.visible = true; o.frustumCulled = false; o.layers.enable(DRAWN); }
  camera.layers.set(DRAWN);
  renderer.setViewport(0, 0, 4, 4);
  renderer.render(scene, camera);
  renderer.setViewport(view);
  camera.layers.set(0);
  for (const [o, parent, visible, culled] of were) { o.layers.disable(DRAWN); o.visible = visible; o.frustumCulled = culled; if (!parent) scene.remove(o); }
  for (const o of lights) o.layers.disable(DRAWN);
}
// Say so if a shader did not build. Call once the game is on the screen: asking earlier would wait for the driver.
export function reportShaders() {
  const gl = renderer.getContext();
  if (gl.isContextLost()) return;                    // a lost picture says no to every question
  for (const { program, name, cacheKey } of renderer.info.programs) if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    console.error('shader did not build:', name || cacheKey.slice(0, 80), gl.getProgramInfoLog(program), '(load with ?test=1 for the whole log)');
}

// The canvas has the screen's own pixels, one for one, so the browser never stretches it; only the resolution `increased` gives it more (`pixels` in quality.js), and the browser
// scales it down. So three.js counts in the canvas's pixels here: its own pixel ratio stays 1. With a lower resolution the world is drawn into the canvas's lower left corner,
// `drawn` pixels wide and high, and finish.js enlarges that to the whole of it. Whoever asks how large the picture is, asks `drawn`.
export const drawn = new THREE.Vector2(1, 1);
function fitDrawn() {
  const { width, height } = canvas, share = shareOf(width, height);
  drawn.set(Math.max(1, Math.round(width * share)), Math.max(1, Math.round(height * share)));
}
follow(fitDrawn);
let unfit = false;                                 // whether the canvas may need another size: it gets it with the next frame, for a new size empties it, and while the shaders are still building the page would wait
follow(() => { unfit = true; });
export function resize() {
  unfit = false;
  // Its size on the page, which with a pixel ratio of 1.25 or 1.5 may lie between two whole CSS pixels: innerWidth is only the whole ones.
  const box = canvas.getBoundingClientRect(), wide = Math.max(1, Math.round((box.width || innerWidth) * devicePixelRatio)), high = Math.max(1, Math.round((box.height || innerHeight) * devicePixelRatio));
  const { pixels, reduced } = quality.settings, times = reduced ? 1 : timesOf(wide, high, pixels, LONGEST), width = Math.round(wide * times), height = Math.round(high * times);
  if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);       // the same size again would still be a new picture, and the page would wait for the graphics card
  fitDrawn();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
resize();                                          // now, while the card has nothing to do

export const beforeDrawing = [];                 // called for every frame once the camera is in its place: for pictures that go with where you are
// Call after the camera has been placed for the frame.
export function drawFrame(seconds) {
  if (!reflected) reflectSky();
  if (canvas.style.visibility) canvas.style.visibility = '';
  if (unfit) resize();
  clock.value = seconds;
  for (const far of aroundCamera) far.position.copy(camera.position);
  aimSun(camera.position);
  moveClouds(seconds);
  for (const fn of beforeDrawing) fn();
  renderer.setViewport(0, 0, drawn.x, drawn.y);
  renderer.render(scene, camera);
}
