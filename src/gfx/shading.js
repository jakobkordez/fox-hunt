// Shader work shared by the ground and everything that grows on it: shade under the canopy,
// crowns lit as one mass, sway in the wind, and a dithered change between a detailed tree and
// its simple stand-in.

import * as THREE from 'three';
import { noise, EXT } from '../config.js';
import { clock, shadowBox, shadeLight, SAMPLES, SUN_DIR, WHOLE_BARK, ATLAS_ROWS, IN_ATLAS } from './stage.js';
import { follow } from './quality.js';
import { NOOKS, DIM, nookUniforms } from './nooks.js';

// Sunlight that comes through leaves: seen against the sun, a leaf glows with what passes through it, which has lost
// its blue. `leafLight` is how much of it there is, for a beech leaf seen straight against the sun: 1 is as much
// light as falls on a leaf that faces the sun. 0 turns it off. What each kind of plant lets through is a share of that.
export const leafLight = { value: 2 };
const LEAF_TINT = 'vec3(0.88, 1.12, 0.4)';        // what a leaf does to the colour of light that goes through it, over its own colour
const DEEP_SHARE = 0.3;                          // what is left on the side of a crown away from the sun, and at the foot of a tuft: the light has been through other leaves before
// The same for the tiles of the tree atlas, in its order: needles, broad leaves, the thick ones of the maple and larch between them, and bark, which lets nothing through.
const NEEDLES = 0.5, BROAD = 1, THICK = 0.8, LARCH = 0.8, BARK = 0;
export const TILE_THROUGH = [NEEDLES, BROAD, BARK, BARK, BARK, BROAD, LARCH, BROAD, NEEDLES, NEEDLES, BARK, NEEDLES, THICK, BROAD, BROAD, BARK];
const tileRow = row => `vec4(${TILE_THROUGH.slice(row * 4, row * 4 + 4).map(v => v.toFixed(2)).join(', ')})`;

export const uCanopy = { value: null };           // how much of the sky the trees close off, over the whole ground: canopy.js paints it once they stand
const uCalm = { value: 0 };
follow(q => { uCalm.value = q.calm; });
export const relief = { value: new THREE.Vector4() };     // strength, from, to (`bark` in quality.js), and how much of it shows out of the sun: plants.js sets it once there is one
const shared = {
  uCalm, uCanopy, uCanopyScale: { value: 1 / (2 * EXT) }, uWind: clock,
  uShadowCentre: { value: shadowBox.centre }, uShadowRight: { value: shadowBox.right }, uShadowUp: { value: shadowBox.up }, uShadowHalf: shadowBox.half, uShadeLight: shadeLight, uLeafLight: leafLight, ...nookUniforms,
};

export const MEADOW = new THREE.Color(0x5d7430);   // open ground, and the grass on it
// How open land differs from place to place, the same for the ground and for what grows there, so that
// what you see far off is what you find when you come near. Each is 0 to 1.
//   mown   cut not long ago: short, even and pale. It ends within a step or two, as a mown strip does
//   long   standing hay
//   dry    straw-coloured grass instead of deep green
//   tawny  (marsh) last year's straw on the tussocks instead of dark, wet ground
const slide = (v, from, to) => { const k = Math.max(0, Math.min(1, (v - from) / (to - from))); return k * k * (3 - 2 * k); };
export const meadowAt = (x, z) => {
  const mown = slide(noise(x / 52 + 21, z / 38 + 77), 0.55, 0.6);
  return { mown, long: slide(noise(x / 19 + 3, z / 19 + 8), 0.42, 0.68) * (1 - mown), dry: slide(noise(x / 27 + 54, z / 27 + 18) * 0.65 + noise(x / 9 + 15, z / 9 + 83) * 0.35, 0.36, 0.62) };
};
export const tawnyAt = (x, z) => slide(noise(x / 13 + 71, z / 13 + 35), 0.3, 0.66);
// What they do to the colour of a meadow; `c` is changed and given back.
const STUBBLE = new THREE.Color(0x7f9246), STRAW = new THREE.Color(0x9a9350), DEEP = new THREE.Color(0x4d7533);
export const meadowTint = (c, { mown, long, dry }) => c.lerp(DEEP, 0.45 * (1 - dry) * (1 - mown)).lerp(STRAW, 0.5 * long + 0.36 * dry * (1 - mown)).lerp(STUBBLE, 0.5 * mown);

// The wind blows one way and comes in gusts: patches of stronger air some tens of metres across
// that travel over the land at the wind's own speed, with calm between them. gustAt() is how
// strong it is at a place, 0 to 1. The shaders and the things moved by script (falling leaves)
// ask the same question, so here it is twice, in the same numbers.
export const WIND = { x: 0.834, z: 0.552 };        // where it blows to
export const gustAt = (x, z, t) => {
  const v = Math.sin(x * 0.050 + z * 0.033 - t * 0.50) + 0.7 * Math.sin(x * 0.021 - z * 0.062 - t * 0.31 + 1.3) + 0.25 * Math.sin(x * 0.13 + z * 0.07 - t * 1.3);
  const k = Math.max(0, Math.min(1, (v - 0.15) / 1.15));
  return k * k * (3 - 2 * k);
};
export const GUST = /* glsl */`
  const vec2 WIND_TO = vec2(0.834, 0.552);
  float gustAt(vec2 p) {
    return smoothstep(0.15, 1.3, sin(dot(p, vec2(0.050, 0.033)) - uWind * 0.50) + 0.7 * sin(dot(p, vec2(0.021, -0.062)) - uWind * 0.31 + 1.3) + 0.25 * sin(dot(p, vec2(0.13, 0.07)) - uWind * 1.3));
  }
  // The wind's direction as a turned copy of a shape sees it: every tuft and tree has a turn of its
  // own, and without this each would lean a different way.
  vec2 windIn(mat4 m) { return vec2(dot(m[0].xz, WIND_TO), dot(m[2].xz, WIND_TO)) / length(m[0].xyz); }`;

// How far a tree is bent over by the wind `h` metres up it, in its own directions: the whole of it leans and rocks, all the more while a gust passes. Asked for
// the shapes (`sway`) and for their pictures, so that a tree does not stand up straight as it changes over.
const LEANING = /* glsl */`
  vec2 leaning(float h, vec2 root, float gust, mat4 m) {
    float swayH = max(0.0, h - 1.2), swayT = uWind * 0.8 + root.x * 0.05 + root.y * 0.04;
    return (vec2(sin(swayT) + 0.5 * sin(swayT * 2.3 + 1.7), 0.6 * cos(swayT * 0.8)) * (0.6 + 1.3 * gust) + windIn(m) * gust * 1.6) * swayH * swayH * 0.0015;
  }`;
const COVER = /* glsl */`
  uniform sampler2D uCanopy;
  uniform float uCanopyScale;
  float coverAt(vec2 p) { p = p * uCanopyScale + 0.5; return texture2D(uCanopy, p).r * step(abs(p.x - 0.5), 0.5) * step(abs(p.y - 0.5), 0.5); }      // how much of the sky the trees close off there`;

// Add any of these to a material:
//   canopy  'full': darker wherever trees stand over it. 'low': the same, but only its lowest few
//           metres (a tree's own trunk and lower boughs; its top is in the sun).
//           Both also take away sky light in the nooks (see contact.js): 'full' where the nook map says so, less the higher above
//           its foot a point is; 'low' at its own foot.
//   small   a tuft or a leaf, for which `canopy` is asked only at its corners: there are many of them, one behind the other.
//   closed  GLSL for how closed in a point is besides, by its own shape: 0 (open) to 1.
//   volume  lit as part of a rounded mass: soft light that wraps round, the far side of a leaf
//           card a little darker instead of lit backwards. 'card' leaves out the darker far
//           side, for a whole tree drawn on a card, which is half see-through where its leaves are thin, and bends with the wind by `leaning` in the material's own shader.
//   leaves  for cut-out leaf cards: their cut edges are smoothed (with the antialiasing the
//           canvas already has), and a card seen edge-on fades out instead of showing as a line.
//   part    leaves within arm's reach of the camera thin out and are gone before they are against
//           it, as if pushed aside: the camera runs through boughs, and one card would fill the
//           picture. For things that use the tree atlas; its bark stays. 'all' is for the
//           thicket's brush, which has a texture of its own: wood and all, a leaf at a time, and
//           only from nearer by, since its leaves are small and it has to stay dense.
//   smooth  only the smoothed cut edges of `leaves`, for blades that are looked down on.
//   sway    bends with the wind, more the higher up it is.
//   fadeOut [distance, band]: dissolves away across `band` metres centred on `distance` from the camera, each copy
//           in a stretch of the band of its own (TURNS), and in steps of the antialiasing's samples: with four of them it
//           is a quarter fainter at each step, all over, with no pattern of dots. With fewer than four it shrinks to nothing instead.
//   fadeOut / fadeIn with `patch`: a pair that swaps two versions of a thing unseen. The
//           distance is to the middle of the `patch`-metre square the thing stands in (the same squares
//           instances() draws by). First the one comes in and then the other goes, in the same steps.
//   patchy  drifts between lush and dry over tens of metres, the same way on everything that has it.
//   reach   the name of a distance in quality.js (`reach`) that the fade shrinks with at the lower
//           quality levels. instances() draws the patches of such a material by the same distance.
//   through  sunlight comes through it when it is seen against the sun (`leafLight`): how much, as a share of a beech leaf's.
//           With `volume` or `part` it goes by the side of the crown, else by the height above the root. What uses the
//           tree atlas (`part: true`) goes by the tile as well; for a 'card' the material's own shader has it in `uLike`,
//           copy by copy, and tells leaves from bark (`leafy`).
// `UNDERSIDE` is a `closed` for rocks and logs: what faces the ground.
// `key` tells apart materials whose own shader changes differ only in their numbers.
// Where a fade begins and how wide it is, kept up with the quality level.
function liveFade([distance, band], reach) {
  const uniform = { value: new THREE.Vector2(distance - band / 2, band) };
  if (reach) follow(q => uniform.value.set((distance - band / 2) * q.reach[reach], band * q.reach[reach]));
  return uniform;
}
const TURNS = 0.3;                                 // the share of the band in which one copy of anything that fades comes or goes: of a `patch` pair, both versions are drawn while it does
const turned = (gone, root) => `clamp((${gone} - fract(sin(dot(${root}, vec2(12.9898, 78.233))) * 43758.5453) * ${(1 - TURNS).toFixed(2)}) / ${TURNS.toFixed(2)}, 0.0, 1.0)`;     // how far a copy at `root` has come with that, 0 to 1
export const UNDERSIDE = '0.6 * (1.0 - smoothstep(-0.8, 0.15, inverseTransformDirection(normal, viewMatrix).y))';
export function dress(material, o = {}) {
  const before = material.onBeforeCompile;
  const fade = o.fadeOut ?? o.fadeIn;
  if (o.leaves || o.smooth || fade) material.alphaToCoverage = true;
  const uFade = fade && liveFade(fade, o.reach), uPatch = { value: o.patch }, uThrough = { value: o.through };
  if (o.fadeOut && !o.patch) material.userData.gone = fade[0] + fade[1] / 2;        // each copy is gone at this distance from you, at full reach
  if (o.reach) material.userData.reach = { name: o.reach, end: o.fadeIn ? 'near' : 'far' };
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, shared);
    if (fade) shader.uniforms.uFade = uFade;       // where it begins, and how wide it is
    if (o.patch) shader.uniforms.uPatch = uPatch;
    if (o.through) shader.uniforms.uThrough = uThrough;
    if (o.relief) Object.assign(shader.uniforms, { uBark: { value: o.relief }, uRelief: relief });
    shader.vertexShader = /* glsl */`
      uniform float uWind;
      ${fade ? 'uniform vec2 uFade;' : ''}
      ${o.patch ? 'uniform float uPatch;' : ''}
      ${GUST}${o.sway || o.volume === 'card' ? LEANING : ''}
      ${o.through ? /* glsl */`
      uniform float uLeafLight, uThrough${o.volume === 'card' ? ', uShadowHalf;\n      uniform vec3 uShadowCentre, uShadowRight, uShadowUp' : ''};
      const vec3 SUN_AT = vec3(${SUN_DIR.toArray().map(v => v.toFixed(5)).join(', ')});
      varying float vThrough${o.volume === 'card' ? ', vSunny' : ''};` : ''}
      varying vec3 vCanopyPos;
      varying float vCanopyH, vFadeD;
      ${o.small ? `varying vec2 vSmall;\n${COVER}${NOOKS}` : ''}
      ${shader.vertexShader}`
      .replace('#include <begin_vertex>', /* glsl */`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 dressRoot = instanceMatrix[3].xyz;
          vFadeD = distance(${o.patch ? '(floor(dressRoot.xz / uPatch) + 0.5) * uPatch' : 'dressRoot.xz'}, cameraPosition.xz);
          ${o.sway ? /* glsl */`
            float swayG = gustAt(dressRoot.xz);
            transformed.xz += leaning(position.y, dressRoot.xz, swayG, instanceMatrix);
            transformed.xz += (0.0028 + 0.0055 * swayG) * max(0.0, position.y - 1.2) * vec2(      // and its leaves shiver
              sin(uWind * 3.1 + position.x * 2.3 + position.y * 1.7 + dressRoot.x), cos(uWind * 2.7 + position.z * 2.1 + dressRoot.z));` : ''}
          ${o.patch ? /* glsl */`
            // How much of a pixel's samples this version fills. The picture comes in first, behind the shape, and only then the
            // shape goes: there is no gap to see through. Each tree has its own stretch of the band for it.
            float changed = ${turned('(vFadeD - uFade.x) / uFade.y', 'dressRoot.xz')};
            vFadeD = floor(min(1.0, ${o.fadeOut ? '2.0 - 2.0 * changed' : '2.0 * changed'}) * ${SAMPLES}.0 + 0.5) / ${SAMPLES}.0;
            if (vFadeD <= 0.0) transformed *= 0.0;` : o.fadeOut ? /* glsl */`
            // It thins out in the same steps, or shrinks where the antialiasing has too few of them: each copy in its own stretch of the band.
            float stays = 1.0 - ${turned('(vFadeD - uFade.x) / uFade.y', 'dressRoot.xz')};
            ${SAMPLES < 4 ? 'vFadeD = 1.0; transformed *= stays;' : `vFadeD = floor(stays * ${SAMPLES}.0 + 0.5) / ${SAMPLES}.0;
            if (vFadeD <= 0.0) transformed *= 0.0;`}` : ''}
        #endif`)
      .replace('#include <project_vertex>', /* glsl */`
        #include <project_vertex>
        vec4 dressAt = vec4(transformed, 1.0);
        vCanopyH = 0.0;
        #ifdef USE_INSTANCING
          dressAt = instanceMatrix * dressAt;
          vCanopyH = dressAt.y - instanceMatrix[3].y;
        #endif
        vCanopyPos = (modelMatrix * dressAt).xyz;
        #ifndef USE_INSTANCING
          if (modelMatrix[3].y != 0.0) vCanopyH = vCanopyPos.y - modelMatrix[3].y;      // a thing in its own place (a boulder), and not a mesh of the land
        #endif
        ${o.small ? 'vSmall.x = coverAt(vCanopyPos.xz); vSmall.y = nookAt(vCanopyPos.xz, vSmall.x) * exp(-1.4 * max(vCanopyH, 0.0));' : ''}
        ${o.through ? /* glsl */`
        // How much sun comes through here: worked out at the corners of a leaf card, for there are few of those and many points between.
        float against = max(0.0, dot(normalize(vCanopyPos - cameraPosition), SUN_AT));
        vThrough = uLeafLight * uThrough * RECIPROCAL_PI * against * against;
        ${o.volume === 'card' ? /* glsl */`
        // A picture takes no shadows. Where the shapes have them, a crown keeps the sun off most of its own leaves and lets less through, and those that its
        // neighbours leave less of the sun than the usual (lets.y, or lets.z seen against the sun, and uShaded, from plants.js) are darker, the others brighter.
        // Beyond the shadows' square a shape has not even its own shade: there it is the brighter for it (uShaded.w), and lets through as much as uWide has for it.
        vec3 fromMiddle = vCanopyPos - uShadowCentre;
        float shadows = 1.0 - smoothstep(0.8, 0.98, max(abs(dot(fromMiddle, uShadowRight)), abs(dot(fromMiddle, uShadowUp))) / uShadowHalf), sunnier = (mix(lets.y, lets.z, smoothstep(0.3, 0.8, against)) - uShaded.x) * shadows;
        vSunny = mix(uShaded.w, 1.0, shadows) + sunnier * uShaded.y;
        vThrough *= mix(uWide[2 * int(lets.x) + 1].w, 0.45 * uLike[2 * int(lets.x)].w, shadows) + sunnier * uShaded.z;` : o.part === true ? /* glsl */`
        vec2 leafTile = floor(vMapUv * ${IN_ATLAS});      // rows count from the bottom
        vThrough *= (${[...Array(ATLAS_ROWS - 1)].map((_, row) => `leafTile.y > ${ATLAS_ROWS - 2 - row}.5 ? ${tileRow(row)} : `).join('')}${tileRow(ATLAS_ROWS - 1)})[int(leafTile.x)];` : ''}
        vThrough *= mix(${DEEP_SHARE.toFixed(2)}, 1.0, ${o.volume || o.part ? 'smoothstep(-0.7, 0.5, dot(normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz), SUN_AT))' : 'smoothstep(0.0, 0.3, vCanopyH)'});` : ''}`);
    let fs = /* glsl */`
      uniform float uNooks, uCalm;
      ${o.small ? 'varying vec2 vSmall;' : COVER + NOOKS}
      uniform float uShadowHalf, uShadeLight;
      uniform vec3 uShadowCentre, uShadowRight, uShadowUp;
      varying vec3 vCanopyPos;
      varying float vCanopyH, vFadeD;
      float dressHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float dressNoise(vec2 p) {
        vec2 i = floor(p), w = fract(p);
        w = w * w * (3.0 - 2.0 * w);
        return mix(mix(dressHash(i), dressHash(i + vec2(1, 0)), w.x), mix(dressHash(i + vec2(0, 1)), dressHash(i + vec2(1, 1)), w.x), w.y);
      }
      // The same for the ground and for what grows on it, so that a meadow drifts between lush
      // and dry in patches tens of metres across, with a finer mottle over that.
      vec3 dressPatch(vec2 p) {
        float dry = smoothstep(0.38, 0.74, dressNoise(p * 0.043) * 0.62 + dressNoise(p * 0.15 + 17.0) * 0.38);
        return mix(vec3(0.9, 1.0, 0.88), vec3(1.2, 1.07, 0.72), dry) * (0.88 + 0.24 * dressNoise(p * 0.55 + 5.0));
      }
      ${shader.fragmentShader}`;
    if (o.fadeOut) fs = fs.replace('#include <alphatest_fragment>', /* glsl */`
      #include <alphatest_fragment>
      diffuseColor.a *= vFadeD;`);
    if (o.patchy) fs = fs.replace('#include <color_fragment>', /* glsl */`
      #include <color_fragment>
      diffuseColor.rgb *= dressPatch(vCanopyPos.xz);`);
    // A card seen edge-on is gone. Not the bark in the trees' atlas, though: whoever looks up along a trunk sees all of it so.
    // And a card of theirs is gone all at once: dimmed little by little, it fell under the cut much sooner from afar, where the coarser copies of the atlas are paler, and conifers,
    // whose boughs you see nearly from the side, lost them there; and where leaves are drawn soft (`uCalm`) it stood there as a pale film like glass.
    if (o.leaves) fs = fs.replace('#include <alphatest_fragment>', /* glsl */`
      {
        vec3 flatNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        float faces = abs(dot(flatNormal, normalize(vViewPosition)));
        ${o.part === true ? 'if (!isBark && faces < 0.25) diffuseColor.a = 0.0;' : 'diffuseColor.a *= smoothstep(0.08, 0.42, faces);'}
      }
      #include <alphatest_fragment>`);
    if (o.part === true) {                         // the trees' leaves and bark
      shader.vertexShader = WHOLE_BARK.vertex(shader.vertexShader);
      fs = 'varying vec3 vTile;\n' + fs.replace('#include <map_fragment>', /* glsl */`
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);${WHOLE_BARK.fragment('sampledDiffuseColor')}
        diffuseColor *= sampledDiffuseColor;`);
    }
    if (o.part) fs = fs.replace('#include <alphatest_fragment>', /* glsl */`
      {
        // Which pieces go is a pattern painted on the leaf, so it stays put on it; but its grain is doubled as
        // the leaf comes nearer, to stay a few pixels wide: at one size on the leaf it would be flakes across the picture.
        float reachD = length(vViewPosition);
        vec2 grainX = dFdx(vMapUv), grainY = dFdy(vMapUv);
        ${o.part === 'all' ? 'bool parts = reachD < 0.95;' : 'bool parts = reachD < 1.6 && !isBark;'}
        if (parts) {
          float grain = exp2(floor(log2(0.35 / sqrt(max(1e-12, abs(grainX.x * grainY.y - grainX.y * grainY.x))))));
          float gone = ${o.part === 'all' ? '(0.95 - reachD) / 0.5' : '(1.6 - reachD) / 1.1'};
          diffuseColor.a *= smoothstep(-0.12, 0.12, dressNoise(vMapUv * grain) - mix(-0.12, 1.12, min(1.0, gone)));
        }
      }
      #include <alphatest_fragment>`);
    // Most of a far tree's picture is pixels partly full of leaves. Each covers as much of the screen as it is full,
    // and is not sharpened to all or nothing: thin crowns would close up, thin trunks go. In quarters, which is
    // what the antialiasing has: for anything between, the graphics card lays a chequered pattern over the tree.
    if (o.volume === 'card') fs = fs.replace('#include <alphatest_fragment>', /* glsl */`
      if (diffuseColor.a < alphaTest) discard;
      diffuseColor.a = floor(diffuseColor.a * ${o.patch ? 'vFadeD * ' : ''}${SAMPLES}.0 + 0.5) / ${SAMPLES}.0;     // quarters with four samples a pixel; with one it is all or nothing
      if (diffuseColor.a <= 0.0) discard;`);
    if (o.volume) fs = fs
      .replace('#include <normal_fragment_begin>', /* glsl */`
        #include <normal_fragment_begin>
        #ifdef DOUBLE_SIDED
          normal *= faceDirection;                    // back to the way the crown faces, whichever side of the card this is
          nonPerturbedNormal = normal;
          ${o.volume === 'card' ? '' : 'if (!gl_FrontFacing) diffuseColor.rgb *= 0.74;'}
        #endif`)
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment
        .replace('saturate( dot( geometryNormal, directLight.direction ) )', 'saturate( dot( geometryNormal, directLight.direction ) * 0.62 + 0.38 )'));
    // Bark that stands out and lies in, near by. The texture says how far the surface leans, along the tile and up it, and which ways those are is worked out from the pixels beside this one, as three.js does it for a
    // normal map without tangents: so it holds on a wrung or fluted trunk too, and where the tile is turned over. Leaves have no more of it than the question whether they are bark.
    // Most trunks stand in the shade of the wood, where light comes from all round and a slope would hardly show: there it goes by the side the sun is on, where the sky is brighter. And the dark clefts of the painting get darker, for little light finds its way in.
    const margin = o.relief?.userData.margin, wider = (1 / (1 - 2 * margin)).toFixed(5);
    if (o.relief) fs = 'uniform mediump sampler2DArray uBark;\nuniform vec4 uRelief;\n' + fs.replace('#include <normal_fragment_maps>', /* glsl */`
      vec3 alongQ = dFdx(vViewPosition), downQ = dFdy(vViewPosition);
      float leans = 0.0;
      if (isBark && uRelief.x > 0.0) {
        float rough = uRelief.x * (1.0 - smoothstep(uRelief.y, uRelief.z, length(vViewPosition)));
        if (rough > 0.0) {
          const vec2 WIDE = vec2(4.0 * ${wider}, ${ATLAS_ROWS}.0);
          vec2 lean = textureGrad(uBark, vec3((vMapUv * ${IN_ATLAS} - floor(vTile.xy + 0.5) - vec2(${margin}, 0.0)) * vec2(${wider}, 1.0), floor(vTile.z - 0.5)), alongX * WIDE, alongY * WIDE).xy * 2.0 - 1.00392;
          vec3 acrossY = cross(normal, downQ), acrossX = cross(alongQ, normal);       // vViewPosition points towards the eye: both are turned round, and so is their product with the ways of the texture below
          vec3 way = acrossY * alongX.x + acrossX * alongY.x, up = acrossY * alongX.y + acrossX * alongY.y;
          float size = max(dot(way, way), dot(up, up));
          if (size > 0.0) {
            vec3 was = normal;
            normal = normalize(normal * sqrt(max(0.05, 1.0 - dot(lean, lean))) + (way * lean.x + up * lean.y) * (rough * inversesqrt(size)));
            leans = dot(normal - was, directionalLights[0].direction) * uRelief.w;
          }
          float smoothly = abs(vTile.z - 2.5) < 1.0 ? 0.3 : 1.0;          // beech and birch have no clefts
          diffuseColor.rgb *= 1.0 + rough * smoothly * clamp(dot(sampledDiffuseColor.rgb, vec3(0.5)) - 0.52, -0.38, 0.25);
        }
      }`).replace('#include <lights_fragment_end>', /* glsl */`
      #include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= max(0.3, 1.0 + leans);`);
    // It is the sun's light as three.js has just left it, with the clouds' shade and the shadows in it, so nothing glows in the shade.
    if (o.through) fs = `varying float vThrough${o.volume === 'card' ? ', vSunny' : ''};\n` + fs.replace('#include <lights_fragment_begin>', /* glsl */`
      #include <lights_fragment_begin>
      ${o.volume === 'card' ? 'reflectedLight.directDiffuse *= vSunny;' : ''}
      reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * (${o.volume === 'card' ? 'leafy * ' : ''}vThrough * ${LEAF_TINT});`);
    if (o.canopy) fs = fs.replace('#include <aomap_fragment>', /* glsl */`
      #include <aomap_fragment>
      float cover = ${o.small ? 'vSmall.x' : 'coverAt(vCanopyPos.xz)'};
      {
        float closed = ${o.canopy === 'low' ? '0.62 * (1.0 - smoothstep(-0.1, 0.8, vCanopyH)) + 0.3 * (1.0 - smoothstep(0.0, 3.5, vCanopyH))' : o.small ? 'vSmall.y' : 'nookAt(vCanopyPos.xz, cover) * exp(-1.4 * max(vCanopyH, 0.0))'};
        ${o.closed ? `closed = 1.0 - (1.0 - closed) * (1.0 - (${o.closed}));` : ''}${DIM}
      }`).replace('#include <opaque_fragment>', /* glsl */`
      #include <opaque_fragment>
      {
        // Where the sun is kept off, light comes in from the sky at the side and off the ground around, most
        // of all in a wood (shadeLight in stage.js), and greens are duller. It goes by how sun and sky share
        // the light at this point, so what the sun shines on stays as it is.
        float fromSun = dot(reflectedLight.directDiffuse, vec3(1.0)), fromSky = dot(reflectedLight.indirectDiffuse, vec3(1.0));
        float inShade = uShadeLight * mix(0.1, 1.0, cover * cover) * (1.0 - smoothstep(0.0, 1.5, fromSun / max(fromSky, 0.00001)));
        gl_FragColor.rgb += reflectedLight.indirectDiffuse * vec3(0.96, 1.0, 1.1) * inShade;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.08, 1.0, 0.86), min(0.3 * inShade, 0.4));
        ${o.canopy === 'low' ? 'cover *= 1.0 - smoothstep(1.5, 7.0, vCanopyH);' : ''}
        // Past the reach of the real shadows, shade stands in for them, broken by patches of sun.
        vec3 rel = vCanopyPos - uShadowCentre;
        float beyond = smoothstep(0.8, 0.98, max(abs(dot(rel, uShadowRight)), abs(dot(rel, uShadowUp))) / uShadowHalf);
        float sunPatch = smoothstep(0.42, 0.72, dressNoise(vCanopyPos.xz * 0.19) * 0.65 + dressNoise(vCanopyPos.xz * 0.47 + 31.0) * 0.35);
        gl_FragColor.rgb *= 1.0 - cover * (0.3 + beyond * 0.36 * (1.0 - 0.75 * sunPatch));
      }`);
    // The edge of a cut-out picture. Drawn sharp, blades and leaves thinner than a pixel come out as whole pixels or not at all, which is grain where
    // the pixels are big (`calm` in quality.js). Calm, the edge gets as wide as the picture's own points lie close here, up to where its alpha
    // is simply how much of the pixel is filled: in steps of the antialiasing's samples, as for the far trees above.
    fs = fs.replace('#include <alphatest_fragment>', /* glsl */`
      #if defined( USE_ALPHATEST ) && defined( ALPHA_TO_COVERAGE ) && defined( USE_MAP )
        if (uCalm > 0.0) {
          vec2 dense = fwidth(vMapUv) * vec2(textureSize(map, 0));      // points of the picture to a pixel
          diffuseColor.a = clamp((diffuseColor.a - alphaTest) / clamp(max(dense.x, dense.y) * 0.5, 0.1, uCalm) + 0.5, 0.0, 1.0);
          diffuseColor.a = floor(diffuseColor.a * ${SAMPLES}.0 + 0.5) / ${SAMPLES}.0;
          if (diffuseColor.a <= 0.0) discard;
          diffuseColor.rgb /= pow(max(sampledDiffuseColor.a, 0.1), 0.6);         // between the leaves the picture is black, and its smaller copies have that mixed in
        } else {
          #include <alphatest_fragment>
        }
      #else
        #include <alphatest_fragment>
      #endif`);
    shader.fragmentShader = fs;
  };
  // Materials that differ only in what is a uniform share one shader. `key` stays, for what `before` puts in the text.
  const text = JSON.stringify({ ...o, reach: undefined, patch: !!o.patch, fadeOut: !!o.fadeOut, fadeIn: !!o.fadeIn, through: !!o.through, relief: !!o.relief }) + (before ? before.toString() : '');
  material.customProgramCacheKey = () => text;
  return material;
}

// What casts the shadow of a thing that dissolves away from the camera (`fadeOut`, with the same `patch` if it has one):
// the shadow dissolves with it, or it would lie on the ground with nothing standing there. The
// shadow is drawn from the sun, so where you are is read off the middle of the square it covers.
export function fadingShadow(map, alphaTest, fade, reach, patch = 0) {
  const m = new THREE.MeshDepthMaterial({ map, alphaTest, side: THREE.DoubleSide }), uFade = liveFade(fade, reach), uPatch = { value: patch };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uShadowCentre: shared.uShadowCentre, uFade, uPatch });
    shader.vertexShader = 'uniform vec3 uShadowCentre;\nuniform vec2 uFade;\nuniform float uPatch;\nvarying float vGone;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      vec2 root = instanceMatrix[3].xz;
      vGone = (distance(uPatch > 0.0 ? (floor(root / uPatch) + 0.5) * uPatch : root, uShadowCentre.xz) - uFade.x) / uFade.y;
      vGone = ${turned('vGone', 'root')};
      if (vGone >= 1.0) transformed *= 0.0;`);
    shader.fragmentShader = 'varying float vGone;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', /* glsl */`
      #include <clipping_planes_fragment>
      if (vGone > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
  };
  return m;
}

