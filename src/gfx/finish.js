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
// Tired: with little stamina left the edges get darker and all colours paler, and the edges swell and ease with
// your breath. The middle never gets darker, for that is where you look for a fox. At the lowest quality level the edges only.
//
// All of it is put on in one last draw over the whole picture, which also makes it solid again.
// Costs a copy of the picture, that draw, and seven to ten quarter-size draws a frame. At the lowest
// quality level only the tired edges are done, by the draw that makes the picture solid, without a copy.
//
// With a lower resolution the world stands in the canvas's lower left corner (`drawn` in stage.js), and the last draw
// enlarges it to the whole canvas (`LARGER`), at every level.

import * as THREE from 'three';
import { canvas, renderer, camera, drawn, askLater, SUN_DIR } from './stage.js';
import { quality } from './quality.js';
import { nooks, setNooks } from './nooks.js';
import { wetShine } from './landMaterials.js';
import { S, tiredness } from '../state.js';

const SCALE = 0.25, TAPS = 14, REACH = 0.62, STRENGTH = 0.26;
// With no stamina left: how much darker the corners are, how much of that comes and goes with the breath, either way, and how much of the colour is gone.
const EDGES = 0.55, PULSE = 0.3, PALE = 0.4;
// How much glow, how much grading and how much of what tiredness does, from 0 (none). They can be changed while the game runs.
export const FINISH = { glow: 0.6, grade: 1, tired: 1, get nooks() { return nooks.value; }, set nooks(v) { setNooks(v); }, get wet() { return wetShine.value; }, set wet(v) { wetShine.value = v; } };      // `nooks`: see contact.js; `wet`: the shine of wet earth, landMaterials.js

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
// The picture enlarged, for the lower resolutions. The browser's own stretching lays a straight line from one pixel to the next, which blurs
// every edge. Here it is a smooth curve through the four nearest each way (Catmull-Rom's), without the four corners, which hardly count,
// and then `SHARPEN` of what tells the point from the mean of these twelve pixels is added again. Both run over beside an edge, which would draw a light rim
// round every trunk against the sky: so nothing gets lighter or darker than the nearest four pixels are.
// The two steps are one sum over the twelve: the inner four are read one by one, the outer ones two at a time by a reading between them, eight readings in all.
const SHARPEN = 0.4;                             // at 0 it is still a little soft; from 0.7 on it is further from the full picture than 0
const LARGER = /* glsl */`
  uniform sampler2D picture; uniform vec2 texel;
  vec3 pair(vec2 from, vec2 next, vec2 share) { float both = share.x + share.y; return texture2D(picture, from + next * (share.y / both)).rgb * both; }      // two neighbours in one reading
  vec3 larger(vec2 uv) {
    vec2 at = uv / texel - 0.5, f = fract(at), g = 1.0 - f, here = (floor(at) + 0.5) * texel, x = vec2(texel.x, 0.0), y = vec2(0.0, texel.y);
    vec2 w0 = -0.5 * f * g * g, w3 = -0.5 * f * f * g, w2 = f * f * (3.0 - 2.0 * f) - w0, w1 = 1.0 - w0 - w2 - w3;       // the shares of four pixels in a row
    float most = ${(1 + SHARPEN).toFixed(3)} / (1.0 - (w0.x + w3.x) * (w0.y + w3.y));
    const float mean = ${(SHARPEN / 12).toFixed(5)};
    vec3 a = texture2D(picture, here).rgb, b = texture2D(picture, here + x).rgb, c = texture2D(picture, here + y).rgb, d = texture2D(picture, here + texel).rgb;
    vec3 sum = a * (most * w1.x * w1.y - mean) + b * (most * w2.x * w1.y - mean) + c * (most * w1.x * w2.y - mean) + d * (most * w2.x * w2.y - mean)
      + pair(here - y, x, most * w0.y * vec2(w1.x, w2.x) - mean) + pair(here + 2.0 * y, x, most * w3.y * vec2(w1.x, w2.x) - mean)
      + pair(here - x, y, most * w0.x * vec2(w1.y, w2.y) - mean) + pair(here + 2.0 * x, y, most * w3.x * vec2(w1.y, w2.y) - mean);
    return clamp(sum, min(min(a, b), min(c, d)), max(max(a, b), max(c, d)));
  }`;

// Seen with tired eyes. Both numbers of `tired` (the edges, the colours) are 0 for as long as you have stamina, and then every pixel stays as it is.
// The dark begins a little over a fifth of the width from the middle and takes in the sides, not the corners alone: the plates of the HUD lie over those.
const tired = { value: new THREE.Vector2() };
const TIRED = /* glsl */`
  uniform vec2 tired; varying vec2 vUv;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  float darker() { vec2 off = (vUv - 0.5) * vec2(1.0, 0.86); return tired.x * smoothstep(0.05, 0.34, dot(off, off)); }
  vec3 wearied(vec3 c) { return (c + (dot(c, LUMA) - c) * tired.y) * (1.0 - darker()); }`;

// The finished picture: the world as drawn, the shafts and the glow added to it, then graded, and seen with tired eyes.
const glow = { value: null }, glowAmount = { value: 0 }, grade = { value: 0 };
const developed = (head, from, uniforms) => pass({ picture, light, strength, glow, glowAmount, grade, tired, ...uniforms }, /* glsl */`
  ${head} uniform sampler2D light, glow; uniform float strength, glowAmount, grade; ${TIRED}
  void main() {
    vec3 c = ${from};
    c += vec3(1.0, 0.84, 0.6) * texture2D(light, vUv).r * strength;
    c = clamp(c, 0.0, 1.0);
    c += texture2D(glow, vUv).rgb * glowAmount * (1.0 - c);       // added so that it never burns out
    vec3 d = mix(c, c * c * (3.0 - 2.0 * c), 0.15);               // contrast
    float lum = dot(d, LUMA);
    d = mix(vec3(lum), d, 1.07);                                  // colour
    d *= mix(vec3(0.965, 1.0, 1.05), vec3(1.035, 1.0, 0.95), smoothstep(0.12, 0.8, lum));     // cool shade, warm light
    vec2 corner = (vUv - 0.5) * vec2(1.0, 0.86);
    d *= 1.0 - 0.2 * smoothstep(0.16, 0.5, dot(corner, corner));
    c = wearied(mix(c, d, grade));
    // a grain too fine to see, so that the sky's slow gradients do not show as bands
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
  }`);
const develop = developed('uniform sampler2D picture;', 'texture2D(picture, vUv).rgb'), developLarger = developed(LARGER, 'larger(vUv)', { texel });
// The same for a level without glow and grading: the picture as it is, but larger (and with the tired edges, as that level has them without this).
const enlarge = pass({ picture, texel, tired }, `${LARGER} ${TIRED} void main() { gl_FragColor = vec4(larger(vUv) * (1.0 - darker()), 1.0); }`);

// Nothing but the last part of that: makes the picture solid, and takes the tired edges off what is there. Without a copy of the picture it cannot make colours paler.
const seal = pass({ tired }, `${TIRED} void main() { gl_FragColor = vec4(vec3(darker()), 1.0); }`, { transparent: true, blending: THREE.CustomBlending,
  blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });

let frame = null, a = null, b = null, c = null, d = null;
const at = new THREE.Vector3(), ahead = new THREE.Vector3();
function fit() {
  const { x: width, y: height } = drawn;
  if (frame && frame.image.width === width && frame.image.height === height) return;
  for (const old of [frame, a, b, c, d]) old?.dispose();
  frame = new THREE.FramebufferTexture(width, height);
  frame.minFilter = frame.magFilter = THREE.LinearFilter;
  const small = () => new THREE.WebGLRenderTarget(Math.max(2, Math.round(width * SCALE)), Math.max(2, Math.round(height * SCALE)), { depthBuffer: false });
  a = small(); b = small(); c = small(); d = small();
  texel.value.set(1 / width, 1 / height);
  aspect.value = width / height;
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
  const now = quality.settings.reduced ? [developLarger, enlarge] : [develop, seal], later = [develop, seal, developLarger, enlarge].filter(m => !now.includes(m));
  for (const material of now) renderer.compile(one(material), flat, stage);
  renderer.setRenderTarget(keep);
  askLater(() => { for (const material of later) renderer.compile(one(material), flat, stage); });
}

// Call after the world has been drawn to the screen.
export function finishFrame() {
  const { glow: glows, grade: grades, reduced } = quality.settings;
  const low = tiredness() * FINISH.tired;
  tired.value.set(EDGES * low * (1 - PULSE * Math.sin(S.breathPhase * 6.283)), PALE * low);        // lungs full: a little lighter
  if (!glows && !grades) {
    if (reduced) { fit(); renderer.copyFramebufferToTexture(frame); picture.value = frame; }
    finish(reduced ? enlarge : seal);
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
  finish(reduced ? developLarger : develop);
}
// The last draw, over the whole canvas.
function finish(material) {
  const keep = renderer.autoClear;
  renderer.setViewport(0, 0, canvas.width, canvas.height);
  renderer.autoClear = false;
  draw(material, null);
  renderer.autoClear = keep;
}
