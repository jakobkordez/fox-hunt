// Sun shafts: when you look towards the sun, light from the sky around it streaks out between the
// trunks and crowns, and the sun itself has a soft glare. It is worked out on the finished picture,
// not in the world. The sky is drawn with no alpha (see the sky shader), so the picture's alpha
// says what stands in front of the sky. A quarter-size copy of "open sky near the sun" is smeared
// away from the sun in two passes and added on top. Costs a copy of the picture and four small
// draws a frame, and nothing at all with the sun behind you.

import * as THREE from 'three';
import { renderer, camera, SUN_DIR } from './stage.js';

const SCALE = 0.25, TAPS = 14, REACH = 0.62, STRENGTH = 0.26;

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
// add it to the picture, warm, and make the picture solid again
const add = pass({ light, strength }, /* glsl */`
  uniform sampler2D light; uniform float strength; varying vec2 vUv;
  void main() {
    float l = texture2D(light, vUv).r;
    gl_FragColor = vec4(vec3(1.0, 0.84, 0.6) * l * strength, 1.0);
  }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });

let frame = null, a = null, b = null;
const size = new THREE.Vector2(), at = new THREE.Vector3(), ahead = new THREE.Vector3();
function fit() {
  renderer.getDrawingBufferSize(size);
  if (frame && frame.image.width === size.x && frame.image.height === size.y) return;
  frame?.dispose(); a?.dispose(); b?.dispose();
  frame = new THREE.FramebufferTexture(size.x, size.y);
  frame.minFilter = frame.magFilter = THREE.LinearFilter;
  const small = () => new THREE.WebGLRenderTarget(Math.max(2, Math.round(size.x * SCALE)), Math.max(2, Math.round(size.y * SCALE)), { depthBuffer: false });
  a = small(); b = small();
  texel.value.set(1 / size.x, 1 / size.y);
  aspect.value = size.x / size.y;
}
function draw(material, target) {
  quad.material = material;
  renderer.setRenderTarget(target);
  renderer.render(stage, flat);
}

// Call after the world has been drawn to the screen.
export function drawShafts() {
  fit();
  // where the sun is on the screen, and how squarely you face it
  at.copy(camera.position).addScaledVector(SUN_DIR, 1000).project(camera);
  const facing = camera.getWorldDirection(ahead).dot(SUN_DIR), off = Math.max(Math.abs(at.x), Math.abs(at.y));
  strength.value = facing <= 0 ? 0 : STRENGTH * THREE.MathUtils.smoothstep(facing, 0.25, 0.65) * (1 - THREE.MathUtils.smoothstep(off, 1.0, 1.7));
  const keep = renderer.autoClear;
  if (strength.value > 0) {
    sunUv.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
    renderer.copyFramebufferToTexture(frame);
    picture.value = frame;
    draw(openSky, a);
    source.value = a.texture; stride.value = REACH / TAPS; draw(smear, b);
    source.value = b.texture; stride.value = REACH / (TAPS * TAPS); draw(smear, a);
  }
  light.value = a.texture;
  renderer.autoClear = false;
  draw(add, null);
  renderer.autoClear = keep;
}
