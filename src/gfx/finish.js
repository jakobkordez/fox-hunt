// The last touches, worked out on the finished picture and not in the world.
//
// Sun shafts: when you look towards the sun, light from the sky around it streaks out between the
// trunks and crowns, and the sun itself has a soft glare. The sky is drawn with no alpha (see the
// sky shader), so the picture's alpha says what stands in front of the sky. A quarter-size copy of
// "open sky near the sun" is smeared away from the sun in two passes.
//
// Glow: the brightest parts of the picture (the sky round the sun, lit cloud, a white wall in the
// sun) spill a little light over what is next to them, as they do in a camera or an eye.
//
// Grade: a little more contrast and colour, shade turned slightly cool and sunlight slightly
// warm, and the corners of the picture a touch darker.
//
// All of it is put on in one last draw over the whole picture, which also makes it solid again.
// Costs a copy of the picture, that draw, and seven to ten quarter-size draws a frame. At the lowest
// quality level none of this is done: the picture is only made solid.

import * as THREE from 'three';
import { renderer, camera, SUN_DIR } from './stage.js';
import { quality } from './quality.js';
import { nookDepth } from './contact.js';

const SCALE = 0.25, TAPS = 14, REACH = 0.62, STRENGTH = 0.26;
// How much glow and how much grading, from 0 (none). They can be changed while the game runs.
export const FINISH = { glow: 0.6, grade: 1, get nooks() { return nookDepth.value; }, set nooks(v) { nookDepth.value = v; } };      // `nooks`: see contact.js

const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
quad.frustumCulled = false;
const stage = new THREE.Scene().add(quad), flat = new THREE.Camera();
const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const pass = (uniforms, fragmentShader, more = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...more });

const sunUv = { value: new THREE.Vector2() }, aspect = { value: 1 }, strength = { value: 0 };
const picture = { value: null }, texel = { value: new THREE.Vector2() }, source = { value: null }, stride = { value: 0 }, light = { value: null };

// what is open sky, and how near the sun it is
const openSky = pass({ picture, texel, sunUv, aspect }, /* glsl */`
  uniform sampler2D picture; uniform vec2 texel, sunUv; uniform float aspect; varying vec2 vUv;
  void main() {
    float a = texture2D(picture, vUv + texel * vec2(-1.0, -1.0)).a + texture2D(picture, vUv + texel * vec2(1.0, -1.0)).a
            + texture2D(picture, vUv + texel * vec2(-1.0, 1.0)).a + texture2D(picture, vUv + texel * vec2(1.0, 1.0)).a;
    vec2 d = (vUv - sunUv) * vec2(aspect, 1.0);
    gl_FragColor = vec4(vec3((1.0 - a * 0.25) * exp(-dot(d, d) * 13.0)), 1.0);
  }`);
// smear it away from the sun: each point gathers what lies between it and the sun
const smear = pass({ source, sunUv, stride }, /* glsl */`
  uniform sampler2D source; uniform vec2 sunUv; uniform float stride; varying vec2 vUv;
  void main() {
    float sum = 0.0, weight = 0.0, w = 1.0;
    for (int i = 0; i < ${TAPS}; i++) {
      vec2 uv = mix(vUv, sunUv, float(i) * stride);
      float inside = step(abs(uv.x - 0.5), 0.5) * step(abs(uv.y - 0.5), 0.5);
      sum += texture2D(source, uv).r * w * inside; weight += w; w *= 0.93;
    }
    gl_FragColor = vec4(vec3(sum / weight), 1.0);
  }`);
// what is bright enough to glow
const bright = pass({ picture, texel }, /* glsl */`
  uniform sampler2D picture; uniform vec2 texel; varying vec2 vUv;
  void main() {
    vec3 c = (texture2D(picture, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(picture, vUv + texel * vec2(1.0, -1.0)).rgb
            + texture2D(picture, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(picture, vUv + texel * vec2(1.0, 1.0)).rgb) * 0.25;
    gl_FragColor = vec4(c * smoothstep(0.76, 1.0, max(c.r, max(c.g, c.b))), 1.0);
  }`);
// spread it out: a soft blur along one direction, run both ways and at growing widths
const spread = { value: new THREE.Vector2() };
const blur = pass({ source, spread }, /* glsl */`
  uniform sampler2D source; uniform vec2 spread; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(source, vUv).rgb * 0.227;
    c += (texture2D(source, vUv + spread * 1.385).rgb + texture2D(source, vUv - spread * 1.385).rgb) * 0.316;
    c += (texture2D(source, vUv + spread * 3.231).rgb + texture2D(source, vUv - spread * 3.231).rgb) * 0.0703;
    gl_FragColor = vec4(c, 1.0);
  }`);
// The finished picture: the world as drawn, the shafts and the glow added to it, then graded.
const glow = { value: null }, glowAmount = { value: 0 }, grade = { value: 0 };
const develop = pass({ picture, light, strength, glow, glowAmount, grade }, /* glsl */`
  uniform sampler2D picture, light, glow; uniform float strength, glowAmount, grade; varying vec2 vUv;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  void main() {
    vec3 c = texture2D(picture, vUv).rgb;
    c += vec3(1.0, 0.84, 0.6) * texture2D(light, vUv).r * strength;
    c = clamp(c, 0.0, 1.0);
    c += texture2D(glow, vUv).rgb * glowAmount * (1.0 - c);       // added so that it never burns out
    vec3 d = mix(c, c * c * (3.0 - 2.0 * c), 0.15);               // contrast
    float lum = dot(d, LUMA);
    d = mix(vec3(lum), d, 1.07);                                  // colour
    d *= mix(vec3(0.965, 1.0, 1.05), vec3(1.035, 1.0, 0.95), smoothstep(0.12, 0.8, lum));     // cool shade, warm light
    vec2 corner = (vUv - 0.5) * vec2(1.0, 0.86);
    d *= 1.0 - 0.2 * smoothstep(0.16, 0.5, dot(corner, corner));
    c = mix(c, d, grade);
    // a grain too fine to see, so that the sky's slow gradients do not show as bands
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
  }`);

// Nothing but the last part of that: leaves the colours alone and makes the picture solid.
const seal = pass({}, 'void main() { gl_FragColor = vec4(1.0); }', { transparent: true, blending: THREE.CustomBlending,
  blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });

let frame = null, a = null, b = null, c = null, d = null;
const size = new THREE.Vector2(), at = new THREE.Vector3(), ahead = new THREE.Vector3();
function fit() {
  renderer.getDrawingBufferSize(size);
  if (frame && frame.image.width === size.x && frame.image.height === size.y) return;
  for (const old of [frame, a, b, c, d]) old?.dispose();
  frame = new THREE.FramebufferTexture(size.x, size.y);
  frame.minFilter = frame.magFilter = THREE.LinearFilter;
  const small = () => new THREE.WebGLRenderTarget(Math.max(2, Math.round(size.x * SCALE)), Math.max(2, Math.round(size.y * SCALE)), { depthBuffer: false });
  a = small(); b = small(); c = small(); d = small();
  texel.value.set(1 / size.x, 1 / size.y);
  aspect.value = size.x / size.y;
}
function draw(material, target) {
  quad.material = material;
  renderer.setRenderTarget(target);
  renderer.render(stage, flat);
}

// Ask for these passes' shaders ahead of the first frame (see warmUp in stage.js). A shader is
// built for where its picture goes, so each is asked for with its own target set.
export function warmFinish() {
  fit();
  const keep = renderer.getRenderTarget(), one = material => { const mesh = new THREE.Mesh(quad.geometry, material); return { traverse: fn => fn(mesh), traverseVisible() {} }; };
  renderer.setRenderTarget(a);
  for (const material of [openSky, smear, bright, blur]) renderer.compile(one(material), flat, stage);
  renderer.setRenderTarget(null);
  for (const material of [develop, seal]) renderer.compile(one(material), flat, stage);
  renderer.setRenderTarget(keep);
}

// Call after the world has been drawn to the screen.
export function finishFrame() {
  const { glow: glows, grade: grades } = quality.settings, keep = renderer.autoClear;
  if (!glows && !grades) {
    renderer.autoClear = false;
    draw(seal, null);
    renderer.autoClear = keep;
    return;
  }
  fit();
  // where the sun is on the screen, and how squarely you face it
  at.copy(camera.position).addScaledVector(SUN_DIR, 1000).project(camera);
  const facing = camera.getWorldDirection(ahead).dot(SUN_DIR), off = Math.max(Math.abs(at.x), Math.abs(at.y));
  strength.value = facing <= 0 || !glows ? 0 : STRENGTH * THREE.MathUtils.smoothstep(facing, 0.25, 0.65) * (1 - THREE.MathUtils.smoothstep(off, 1.0, 1.7));
  renderer.copyFramebufferToTexture(frame);
  picture.value = frame;
  if (strength.value > 0) {
    sunUv.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
    draw(openSky, a);
    source.value = a.texture; stride.value = REACH / TAPS; draw(smear, b);
    source.value = b.texture; stride.value = REACH / (TAPS * TAPS); draw(smear, a);
  }
  light.value = a.texture;
  glowAmount.value = glows ? FINISH.glow : 0; grade.value = grades ? FINISH.grade : 0;
  if (glowAmount.value > 0) {
    draw(bright, c);
    for (const width of [1, 2.4, 5]) {               // in 192nds of the picture's height, whatever its size
      source.value = c.texture; spread.value.set(width / 192 / aspect.value, 0); draw(blur, d);
      source.value = d.texture; spread.value.set(0, width / 192); draw(blur, c);
    }
  }
  glow.value = c.texture;
  renderer.autoClear = false;
  draw(develop, null);
  renderer.autoClear = keep;
}
