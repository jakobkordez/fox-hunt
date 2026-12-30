// What the ground, the trails and the water are made of. (terrain.js makes the things themselves.)
//
// It stands by itself so that it can run before the course is set: the ground and the trails are there on every course, so their shaders are asked for first of all, and
// the graphics driver builds them while the page works out the world, when it would else have nothing to do. So nothing here may import the world, by way of another
// module either; what comes from it is put into a uniform later (`uSkyline` here, `uCanopy` in shading.js).

import * as THREE from 'three';
import { EXT, FORMAT, lap } from '../config.js';
import { SKY_GLSL, skyUniforms, SUN_DIR, warmEarly } from './stage.js';
import { dress, GUST, uCanopy } from './shading.js';
import { follow } from './quality.js';
import { groundNormal, turfDetail, forestSoil, waterNormal, trailSurface, trailBumps, foamMap, pebbleMap } from './textures.js';

// ── wet earth ──
// A film of water on mud: the trails and the ground of a marsh, and the last of a stream's bank. It throws back the sky, the more the lower you look along it, and the sun where that
// shines on it. It is no mirror and must not pass for one, for in a pool you get your feet wet and here you do not: it lies in patches, bent by every bump under it, has no clouds in it and never
// throws back more than `most`. Nothing is worked out where the land is dry. The levels below `high` go without (`wet` in quality.js). (`ardf.finish.wet` is the knob: 1 as made, 0 the view without it.)
const WET = { most: 0.4, power: 3.2, sun: 2, tight: 90, trees: 18, gone: [24, 46] };      // `power`: how soon it throws back more at a low angle; `sun`: how bright the sun is in it, and how tight; `trees`: metres to where it asks for a wood that hides the sky; `gone`: from where to where it fades out, for afar the bumps are lost and it would lie there like a lake
export const wetShine = { value: 1 };
follow(({ wet }) => { wetShine.value = wet; });
const rgb = c => `vec3(${c.toArray().map(v => v.toFixed(4)).join(', ')})`;
// n: how the wet ground lies, with its bumps. film: how much of it there is. cover: how much of the sky the trees close off here. sunlight: what the shadows and the clouds leave of the sun
const WET_SHINE = /* glsl */`
  uniform float uWetShine;
  vec3 shineOf(vec3 n, float film, float cover, vec3 sunlight) {
    const vec3 SUN = vec3(${SUN_DIR.toArray().map(v => v.toFixed(5)).join(', ')});
    vec3 to = cameraPosition - vCanopyPos, view = normalize(to), back = reflect(-view, n);
    film *= 1.0 - smoothstep(${WET.gone.map(v => v.toFixed(1)).join(', ')}, length(to));
    back.y = abs(back.y);
    float throws = min(${WET.most.toFixed(2)}, 0.02 + 0.98 * pow(1.0 - saturate(dot(view, n)), ${WET.power.toFixed(1)}));
    // the sky there, or the wood that stands before it
    float wood = max(cover, coverAt(vCanopyPos.xz + back.xz * ${WET.trees.toFixed(1)}) * smoothstep(0.75, 0.4, back.y));
    vec3 sky = mix(hazeTowards(back), ${rgb(skyUniforms.zenith.value)}, pow(back.y, 0.4));
    sky = mix(mix(sky, vec3(dot(sky, vec3(0.3, 0.5, 0.2))), 0.65), vec3(0.045, 0.06, 0.03), 0.85 * wood);
    // the sun: where its shadows do not reach, trees towards it stand in for them
    vec3 rel = vCanopyPos - uShadowCentre;
    float beyond = smoothstep(0.75, 0.95, max(abs(dot(rel, uShadowRight)), abs(dot(rel, uShadowUp))) / uShadowHalf);
    float shaded = beyond * smoothstep(0.1, 0.5, max(cover, coverAt(vCanopyPos.xz + SUN.xz * 14.0)));
    float glint = pow(saturate(dot(n, normalize(view + SUN))), ${WET.tight.toFixed(1)}) * ${WET.sun.toFixed(2)};
    return film * (sky * throws + min(sunlight * (glint * throws * (1.0 - shaded)), 1.2));
  }`;

// ── the ground ──
// The ground cover is fibrous close to (thatch, needles), and drifts between lush and dry far off.
export const groundMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: turfDetail, normalMap: groundNormal, normalScale: new THREE.Vector2(0.5, 0.5) });
// Under trees, close to, it is the soil itself: needles or leaves and what lies between them. `soil`: how much of it that
// is (none on open land, some in a marsh), how much of that is leaves, and how near a stream's middle it is (0 from NEAR
// metres on). On a slope the picture is laid along the slope and not from above, which would draw it out downhill; and
// where that is steep the earth shows through, and what fell on it lies in pockets.
export const NEAR = 4;
// Between which distances the ground gets lighter, to stand in for the grass that ends there. Farther out where the grass reaches farther than at `high`, or tufts would stand dark on pale ground.
const uPales = { value: new THREE.Vector2() };
follow(({ grass }) => uPales.value.set(14, 50).multiplyScalar(Math.max(1, grass.reach)));
groundMaterial.onBeforeCompile = shader => {
  Object.assign(shader.uniforms, { uSoil: { value: forestSoil }, uPales, uWetShine: wetShine });
  shader.vertexShader = 'attribute vec4 soil;\nvarying vec4 vSoil;\nvarying vec3 vFacing;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSoil = soil; vFacing = normal;');
  shader.fragmentShader = 'uniform sampler2D uSoil;\nuniform vec2 uPales;\nvarying vec4 vSoil;\nvarying vec3 vFacing;\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.8 * vSoil.x);')).replace('#include <map_fragment>', /* glsl */`
    vec2 wetTilt = vec2(0.0);
    float film = 0.0, marshy = max(-vBeyond, 0.0);      // film: how much of it shines with wet (see WET); marshy: how much of it is marsh
    vec3 plainGround = diffuseColor.rgb, wideTurf = texture2D(map, vMapUv * 0.31 + 0.47).rgb;    diffuseColor.rgb *= 0.34 + texture2D(map, vMapUv).rgb * 0.92 + wideTurf * 0.26;
    diffuseColor.rgb *= 0.86 + 0.2 * smoothstep(uPales.x, uPales.y, distance(vCanopyPos.xz, cameraPosition.xz));   // far off it stands in for the grass, whose tips are lighter
    vec2 soilUv = vCanopyPos.xz * 0.5, soilX = dFdx(soilUv), soilY = dFdy(soilUv);
    float soilFar = length(vViewPosition), bySoil = vSoil.x * (1.0 - smoothstep(9.0, 26.0, soilFar)), heightX = dFdx(vCanopyPos.y), heightY = dFdy(vCanopyPos.y);
    if (bySoil > 0.0) {
      // Laid twice, turned and shifted, in patches, so that no eye finds the repeat.
      const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
      float drift = dressNoise(vCanopyPos.xz * 0.9 + 3.0), other = smoothstep(0.42, 0.58, drift), leafy = smoothstep(0.35, 0.65, vSoil.y + (dressNoise(vCanopyPos.xz * 2.1 + 70.0) - 0.5) * 1.1);
      vec4 lies = mix(textureGrad(uSoil, soilUv, soilX, soilY), textureGrad(uSoil, TURN * soilUv + 0.37, TURN * soilX, TURN * soilY), other);
      vec2 way = vFacing.xz / max(vFacing.y, 0.2);      // downhill, as long as the slope is steep
      float slope = length(way), aslant = smoothstep(0.3, 0.6, slope);
      if (aslant > 0.0) {
        // Moved on by half the height, the picture is as long as the slope, within a tenth up to a slope of 2. Once for
        // slopes that face along x and once along z, each only where its sign is sure.
        vec2 toX = vec2(-0.25 * sign(way.x), 0.0), toZ = vec2(0.0, -0.25 * sign(way.y));
        float turnedTo = smoothstep(-0.25, 0.25, (abs(way.y) - abs(way.x)) / slope + (drift - 0.5) * 0.4);
        lies = mix(lies, mix(textureGrad(uSoil, soilUv + toX * vCanopyPos.y, soilX + toX * heightX, soilY + toX * heightY),
          textureGrad(uSoil, TURN * (soilUv + toZ * vCanopyPos.y) + 0.37, TURN * (soilX + toZ * heightX), TURN * (soilY + toZ * heightY)), turnedTo), aslant);
      }
      vec2 piece = mix(lies.rg, lies.ba, leafy);
      vec3 soilColour = plainGround * piece.x * 1.96 * mix(vec3(0.93, 1.0, 1.12), vec3(1.1, 0.98, 0.8), piece.y) * (0.88 + 0.24 * dressNoise(vCanopyPos.xz * 1.7 + 11.0));
      float steepEarth = smoothstep(0.55, 1.1, slope + (drift - 0.5) * 0.5 - (piece.x - 0.5) * 0.9);
      if (steepEarth > 0.0) {
        vec2 face = vec2(abs(way.x) > abs(way.y) ? vCanopyPos.z : vCanopyPos.x, vCanopyPos.y);
        float clods = dressNoise(face * vec2(7.0, 9.0)) * 0.6 + mix(0.5, dressNoise(face * vec2(23.0, 30.0)), 1.0 - smoothstep(5.0, 14.0, soilFar)) * 0.4;
        float damp = smoothstep(0.5, 0.8, dressNoise(vec2(face.x * 1.6 + drift, face.y * 0.45)));
        soilColour = mix(soilColour, mix(plainGround, vec3(0.27, 0.19, 0.118), 0.6) * (0.35 + 1.3 * clods) * (0.45 + 1.1 * piece.x) * (1.0 - 0.3 * damp), 0.85 * steepEarth);
      }
      float shore = (1.0 - vSoil.z) * ${NEAR.toFixed(1)} + (drift - 0.5) * 0.5;      // metres to the middle of a stream, whose water ends about 1.2 from it: the last of the bank is wet earth
      soilColour = mix(plainGround * (0.2 + 1.3 * piece.x), soilColour, smoothstep(0.8, 1.3, shore)) * (0.65 + 0.35 * smoothstep(1.2, 1.75, shore));
      diffuseColor.rgb = mix(diffuseColor.rgb, soilColour, bySoil);
      // The film: all along the water's edge, in a marsh in soft patches, and thin over what sticks out of it. Its bumps are the lights and darks of the same picture,
      // larger and blurred (the 0.012), which makes them clods and hollows a hand wide: two places beside this one say how it falls away.
      film = 1.0 - smoothstep(1.35, 2.05, shore);
      if (marshy * uWetShine > 0.0) film = max(film, marshy * smoothstep(0.3, 0.75, drift * 0.5 + 0.5 * dressNoise(vCanopyPos.xz * 2.3 + 5.0)));
      film *= uWetShine;
      if (film > 0.0) {
        film *= (1.0 - 0.75 * smoothstep(0.3, 0.6, piece.x)) * bySoil;
        vec4 pick = vec4(1.0 - leafy, 0.0, leafy, 0.0);
        vec2 clod = TURN * soilUv * 0.43, clodX = soilX * 0.43 + vec2(0.012, 0.0), clodY = soilY * 0.43 + vec2(0.0, 0.012);
        wetTilt = dot(textureGrad(uSoil, clod, clodX, clodY), pick) - vec2(dot(textureGrad(uSoil, clod + vec2(0.01, 0.0), clodX, clodY), pick), dot(textureGrad(uSoil, clod + vec2(0.0, 0.01), clodX, clodY), pick));
      }
    }`)
    .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + WET_SHINE)
    .replace('#include <aomap_fragment>', /* glsl */`
    #include <aomap_fragment>
    if (film > 0.0) {
      vec3 lies = normalize(vFacing) + vec3(wetTilt.x, 0.0, wetTilt.y) * 3.0;
      totalEmissiveRadiance += shineOf(normalize(lies), film, cover, directLight.color) * vSoil.w;
    }`);
  if (!shader.fragmentShader.includes('0.8 * vSoil.x')) console.warn('ground: the shader has changed, the forest soil will look embossed');
  landAfar(shader);
  landBeyond(shader);
};
// Beyond the grass and the small things planted round you, the bare ground would show as it is painted for close
// to: a brown floor under trees like pins, a lawn. So it turns into its colour from far off, `afar`: green undergrowth
// in the woods, from 47 m on; the shade between the blades on open land, just as the grass there thins out (`uThins`:
// the tufts of plants.js go between 13 and 50 m, and nearer at the lower quality levels; where they go farther out, at `ultra`, it still begins
// as near and ends half-way to their new end, or the last tufts would stand dark on pale ground). `afar.a` is how much of it is
// woods. Those are mottled by brush and shade, meadows flecked by tufts.
const GRASS_THINS = [20, 48], uThins = { value: new THREE.Vector2() };
follow(({ grass: { reach } }) => uThins.value.set(GRASS_THINS[0] * Math.min(1, reach), GRASS_THINS[1] * (reach > 1 ? (1 + reach) / 2 : reach)));
function landAfar(shader) {
  shader.uniforms.uThins = uThins;
  shader.vertexShader = 'uniform vec2 uThins;\nattribute vec4 afar;\nvarying vec2 vAfar;\n' + shader.vertexShader.replace('#include <project_vertex>', /* glsl */`
    #include <project_vertex>
    float farOff = distance((modelMatrix * vec4(transformed, 1.0)).xz, cameraPosition.xz);
    vAfar = vec2(mix(smoothstep(uThins.x, uThins.y, farOff), smoothstep(47.2, 64.0, farOff), afar.a), afar.a);
    vColor.rgb = mix(vColor.rgb, afar.rgb, vAfar.x);`);
  shader.fragmentShader = 'varying vec2 vAfar;\n' + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
    #include <color_fragment>
    if (vAfar.x > 0.0) {
      vec2 p = vCanopyPos.xz;
      float brush = dressNoise(p * 0.45 + 3.0) * 0.5 + dressNoise(p * 0.13 + 40.0) * 0.5;
      float tufts = dressNoise(p * 1.3 + 11.0) * 0.55 + dressNoise(p * 0.5 + 23.0) * 0.45;
      tufts = mix(0.5, tufts, 1.0 - smoothstep(120.0, 320.0, distance(p, cameraPosition.xz)));      // too fine to see farther off
      // Seen along the ground these make the edges of tufts; seen from across a valley they would be blots. There the grain is
      // finer and calmer, and each part of it goes before it is as small as a pixel.
      float faceOn = smoothstep(0.05, 0.2, dot(normalize(vNormal), normalize(vViewPosition))) * (1.0 - vAfar.y);
      if (faceOn > 0.0) {
        float pixel = max(length(dFdx(p)), length(dFdy(p)));
        float blades = 0.5 + (dressNoise(p * 2.3 + 11.0) - 0.5) * 0.45 * (1.0 - smoothstep(0.15, 0.4, pixel)) + (dressNoise(p * 5.1 + 23.0) - 0.5) * 0.7 * (1.0 - smoothstep(0.07, 0.18, pixel)) + (wideTurf.g - 0.55) * 1.1;
        tufts = mix(tufts, blades, faceOn);
      }
      diffuseColor.rgb *= mix(1.0, mix(0.35 + 1.3 * tufts, 0.4 + 1.2 * brush, vAfar.y), vAfar.x);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.35, 0.92, 0.75), smoothstep(0.55, 0.8, dressNoise(p * vec2(0.31, 0.37) + 57.0)) * (1.0 - vAfar.y) * vAfar.x * (1.0 - 0.85 * faceOn));      // sorrel gone to seed
    }`);
}
// The land beyond the course (`beyond`, see there; 0 on the course's own ground), and the farthest of the course, is woods seen from far off: mottled
// by its crowns, and a little clearer than the haze alone would have it, or nothing of that would show. Then
// (`beyond` 1 to 2) it sinks into the mist, as thick as at the foot of the hills on the horizon behind it (`SINKS`), so that it
// has no edge. The haze is put on the finished colour, the sky's before that: hence the conversion here.
// On the course's own ground the same number says how much of it is marsh (`MARSH`: all of it), which here is less than 0.
export const MARSH = 200;
const SINKS = 0.35;                              // how much more haze there is on the last of the ground: with that of its distance it is then as thick as at the foot of the horizon's hills (`FOOT` in farLand.js)
function landBeyond(shader) {
  shader.vertexShader = 'attribute float beyond;\nvarying float vBeyond;\n' + shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>\n  vBeyond = beyond > 2.5 ? -beyond / ${MARSH}.0 : beyond;`);
  shader.fragmentShader = 'varying float vBeyond;\n' + shader.fragmentShader.replace('#include <fog_fragment>', /* glsl */`
    vec3 clearLand = gl_FragColor.rgb;
    #include <fog_fragment>
    float clearer = max(min(vBeyond, 1.0), smoothstep(300.0, 650.0, fogLength));
    if (clearer > 0.0) {
      float crowns = dressNoise(vCanopyPos.xz * 0.11) * 0.6 + dressNoise(vCanopyPos.xz * 0.027 + 9.0) * 0.4;
      clearLand *= mix(1.0, 0.25 + 1.5 * smoothstep(0.15, 0.85, crowns), vAfar.y);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, clearLand, 0.3 * clearer);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(toneMapping(hazeTowards(fogDir)), 1.0)).rgb, ${SINKS.toFixed(2)} * clamp(vBeyond - 1.0, 0.0, 1.0));
    }`);
}
dress(groundMaterial, { canopy: 'full', patchy: true, closed: '1.0 - vSoil.w', key: 'ground' });
warmEarly(groundMaterial, { afar: [4], beyond: [1, 'bytes'], position: [3], normal: [3], color: [3], soil: [4, 'share'], uv: [2] });

// ── the trails: strips told apart by their kind, a road, a path or a small path (`trail`: how far a point is from the middle, across and past a round end; how far along; half the width.
// `land`: how much of it is under trees, how worn it is, how wet) ──
export const trailMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true, transparent: true, depthWrite: false, side: THREE.FrontSide, map: trailSurface, normalMap: trailBumps, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,      // only ever seen from above
});
trailMaterial.onBeforeCompile = shader => {
  shader.uniforms.uWetShine = wetShine;
  const pass = 'varying vec4 vTrail;\nvarying vec3 vLand;\n';
  shader.vertexShader = 'attribute vec4 trail;\nattribute vec3 land;\n' + pass + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vTrail = trail; vLand = land;');
  shader.fragmentShader = pass + shader.fragmentShader
    .replace('#include <map_fragment>', /* glsl */`
      float half_ = vTrail.w, isRoad = step(1.2, half_), isSmall = step(half_, 0.6), isPath = 1.0 - isRoad - isSmall;
      float forest = vLand.x, worn = vLand.y, wet = vLand.z, side = vTrail.x, out_ = length(vTrail.xy);      // out_: metres from the middle, also past a round end
      // The grain lies on the land and not along the trail, so where two trails meet it runs on from one into the other.
      vec4 near = texture2D(map, vMapUv), wide = texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.29 + 0.37);
      float mottle = near.a * 0.4 + wide.a * 0.6, drift = dressNoise(vCanopyPos.xz * 0.23 + 40.0), stretch = dressNoise(vCanopyPos.xz * 0.07 + 9.0);
      float rim = (out_ - half_ - 0.05 + (mottle - 0.5) * (0.62 + 0.1 * isRoad) + (drift - 0.5) * 0.18) / (0.12 * isRoad + 0.14 * isPath + 0.28 * isSmall);
      float on = (1.0 - smoothstep(-1.0, 1.0, rim)) * (1.0 - smoothstep(0.32, 0.45, out_ - half_));
      float close = 1.0 - smoothstep(14.0, 30.0, length(vViewPosition));      // how much of the finest detail to draw

      // the plants beside it: grass in the open, moss and litter under trees
      vec3 green = mix(vColor.rgb, vec3(0.075, 0.115, 0.03), 0.55 * forest);
      float blades = 0.35 + 0.5 * wide.r + 0.45 * near.g + 0.5 * near.b;

      // road: pale stones; two tracks pressed fine and smooth; a strip of grass between them, where it has not been driven off
      float inTrack = (abs(side) - 0.86) / 0.36, track = exp(-inTrack * inTrack) * worn * isRoad;
      float strip = (1.0 - smoothstep(0.16, 0.42, abs(side) + (mottle - 0.5) * 0.75)) * worn * isRoad * smoothstep(0.28, 0.6, stretch * 0.6 + drift * 0.4);
      vec3 gravel = mix(vec3(0.165, 0.135, 0.095), vec3(0.37, 0.315, 0.235), near.r) * (0.86 + 0.28 * wide.a);
      gravel = mix(gravel, vec3(0.33, 0.27, 0.185) * (0.6 + 0.8 * near.g), track * 0.8);
      gravel = mix(gravel, green * blades, strip * 0.85);

      // path: beaten earth, palest where most feet have been
      float inMiddle = side / (half_ * 0.62), middle = exp(-inMiddle * inMiddle);
      vec3 earth = mix(vec3(0.25, 0.178, 0.097), vec3(0.2, 0.14, 0.08), forest) * (0.5 + 0.95 * near.g) * (0.74 + 0.28 * middle + 0.3 * (mottle - 0.5));

      // small path: grass trodden flat and pale, worn through to the earth in places; under trees the litter is parted
      float bare = smoothstep(0.38, 0.68, mottle * 0.6 + drift * 0.45) * middle;
      vec3 trodden = mix(mix(vec3(0.215, 0.215, 0.085), vColor.rgb, 0.3) * blades, earth, max(bare * 0.8, forest * 0.75));

      diffuseColor.rgb = gravel * isRoad + earth * isPath + trodden * isSmall;

      // what falls on it lies longest where nobody treads
      float lies = smoothstep(0.4, 0.7, mottle * 0.8 + 0.42 * smoothstep(0.3, 1.0, out_ / half_) - 0.16 * isRoad) * (0.25 + 0.75 * forest) * smoothstep(0.08, 0.3, near.b);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.34, 0.29, 0.13), vColor.rgb * vec3(1.6, 1.5, 1.2), forest) * (0.2 + 1.25 * near.b), lies * 0.9);

      // roots across a path under trees: in some stretches only, each swelling and thinning and going under here and there
      float root = 0.0, raised = 0.0; vec2 rise = vec2(0.0);      // rise: how fast "raised" grows, across the trail and along it
      float coarse = fwidth(vTrail.z), rooty = smoothstep(0.35, 0.75, forest) * smoothstep(0.46, 0.62, stretch * 0.5 + drift * 0.5) * worn * close * (1.0 - isRoad);
      if (rooty > 0.01) for (int i = 0; i < 3; i++) {
        float cell = floor(vTrail.z / 0.75 - 1.0) + float(i);
        vec2 seed = vec2(cell, half_ * 7.0);
        float turn = dressHash(seed + 1.3) * 20.0, lean = (dressHash(seed + 3.1) - 0.5) * 2.4, along = side * 1.6 + turn;
        float thick = (0.018 + 0.045 * dressHash(seed + 7.7)) * (0.72 + 0.4 * sin(along * 2.3)) * (1.0 - 0.5 * clamp(side / half_ * sign(lean), -0.6, 1.0));
        float from = (vTrail.z - (cell + 0.5 + 0.8 * dressHash(seed)) * 0.75 - lean * side - 0.07 * sin(along * 2.1) - 0.02 * sin(along * 7.0)) / sqrt(1.0 + lean * lean), off = abs(from);
        float broad = max(thick, coarse * 0.8), shown = step(0.42, dressHash(seed + 5.9)) * smoothstep(-0.7, -0.1, sin(along * 1.4)), here = shown * smoothstep(0.0, 0.9, 1.0 - off / broad);
        root = max(root, here * thick / broad);    // far off a root is thinner than a pixel: there it is wider and fainter, and lies flat
        float stands = 1.0 - smoothstep(0.25, 0.8, coarse / thick), up = clamp((1.0 - off / broad) / 0.9, 0.0, 1.0);
        if (here * stands > raised) {
          raised = here * stands;
          rise = -sign(from) * shown * stands * 6.0 * up * (1.0 - up) / (0.9 * broad) * vec2(-lean - 0.235 * cos(along * 2.1) - 0.224 * cos(along * 7.0), 1.0) / sqrt(1.0 + lean * lean);
        }
      }
      root *= rooty; raised *= rooty; rise *= rooty;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.125, 0.085) * (0.6 + 0.8 * near.g), root * 0.75);

      diffuseColor.rgb *= 1.0 - 0.45 * wet;
      float film = wet * uWetShine * smoothstep(0.38, 0.62, mottle * 0.45 + drift * 0.55 + 0.16 * track + 0.1 * middle * isPath) * (1.0 - 0.8 * lies) * (1.0 - 0.8 * strip) * (1.0 - 0.4 * isSmall);      // it stands where the trail is pressed in
      diffuseColor.a *= on * vColor.a * (1.0 - 0.22 * isSmall);`)
    .replace('#include <color_fragment>', '')
    .replace('#include <normal_fragment_maps>', /* glsl */`
      {
        vec4 bumps = texture2D(normalMap, vNormalMapUv) * 2.0 - 1.0;
        float stony = isRoad * (1.0 - 0.75 * track) * (1.0 - strip);
        vec2 tilt = mix(bumps.zw * 0.8, bumps.xy * 0.9, stony);
        normal = normalize(normal + tilt.x * viewMatrix[0].xyz + tilt.y * viewMatrix[2].xyz);      // the texture lies along the world's own x and z
        // The shape of the trail itself: tracks and the tread sink in, roots stand up. Its slope across the trail and along
        // it, in metres a metre, is worked out and not read off the neighbouring pixels: those differ in blocks of two by two,
        // which drew steps along every root.
        float ridge = clamp((abs(side) - 0.1) / 0.4, 0.0, 1.0);
        vec2 shape = 0.022 * rise;
        shape.x += 0.055 * track * 2.0 * inTrack / 0.36 * sign(side) - 0.03 * worn * isRoad * 6.0 * ridge * (1.0 - ridge) / 0.4 * sign(side)
          + (0.05 * isPath + 0.03 * isSmall) * middle * 2.0 * inMiddle / (half_ * 0.62);
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dot(shape, dFdx(vTrail.xz)) * r1 + dot(shape, dFdy(vTrail.xz)) * r2));
      }`)
    .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + WET_SHINE)
    .replace('#include <aomap_fragment>', /* glsl */`
      #include <aomap_fragment>
      if (film > 0.0) totalEmissiveRadiance += shineOf(normalize((vec4(mix(nonPerturbedNormal, normal, 0.8), 0.0) * viewMatrix).xyz), film, cover, directLight.color);`);
  if (!shader.fragmentShader.includes('vec2 shape') || !shader.fragmentShader.includes('isRoad')) console.warn('trails: the shader has changed, they will look flat');
};
dress(trailMaterial, { canopy: 'full', key: 'trail' });
warmEarly(trailMaterial, { position: [3], color: [4], uv: [2], trail: [4], land: [3], normal: [3] });

// ── water ──
// Of the streams and of the marsh pools. From above you see into it, the less the deeper it
// is; the lower you look along it, the more it is a mirror (MIRROR), which bends with its ripples. Nothing is drawn
// twice for that: each point follows its mirrored line of sight over the land (`mirrored` below), and shows the wood or the slope that
// this meets, or else the sky, by the sky's own function, clouds and all. Only the land and the trees are known there: rushes, tufts,
// stones and buildings have no mirror image. Ripples run down a stream in two layers; on a pool two faint ones cross, and
// come and go with the gusts. Where a stream falls faster, and where it comes out of a drain, it breaks white.
const MIRROR = { steep: 0.02, power: 4.2 };       // the share of the light it throws back, seen from straight above, and how soon that grows to all of it at a low angle (5 is clear, flat water; ripples hide some of it)
const RIPPLES = { calm: 0.12, gust: 0.45, trees: 0.6 };      // on a pool: how strong they are in still air, what a gust adds, and how much of them trees overhead keep away
const GLITTER = { most: 1.6, share: 0.55, fine: 0.45, tight: 1600 };        // the sun on the ripples: the brightest a spark can be, how much of the sun's light goes into one, how strong the finest ripples are, which only the sun shows, and how small each spark is
const FIRST = 2.5;                                // metres from the water to the first place where the mirrored line of sight is held against the land; how many follow is `mirror` in quality.js

export const uSkyline = { value: null };           // how high the land stands, trees and all (terrain.js)
const uMirror = { value: new THREE.Vector3() };
follow(({ mirror }) => { uMirror.value.fromArray(mirror); });
const MIRRORED = /* glsl */`
  uniform sampler2D uSkyline;
  uniform vec3 uMirror;
  // What is seen from 'from' in the direction 'd', which goes up: by what it meets first on its way
  vec3 mirrored(vec3 from, vec3 d, float sunlight, float cloudy) {
    float along = max(length(d.xz), 0.001), climb = d.y / along, far = ${FIRST.toFixed(2)}, seen = 0.0;
    vec2 dir = d.xz / along;
    vec3 land = vec3(0.0), haze = hazeTowards(d);
    float facing = 0.5 - 0.5 * dot(dir, normalize(sunDir.xz));                     // 1: you see the side the sun shines on
    vec3 crowns = mix(vec3(0.04, 0.056, 0.022), vec3(0.095, 0.13, 0.045), facing) * sunlight, slope = vec3(0.1, 0.14, 0.04) * sunlight;
    for (int i = 0; i < int(uMirror.y); i++) {
      vec2 top = texture2D(uSkyline, (from.xz + dir * far) * ${(1 / (2 * EXT)).toFixed(8)} + 0.5).rg;
      float part = (1.0 - seen) * smoothstep(0.0, 0.35 + 0.05 * far, top.x - from.y - climb * far);
      land += part * mix(mix(slope, crowns, top.y), haze * 0.45, 0.86 * (1.0 - exp(-far * far * 1.7e-5 - far * 0.003)));
      seen += part;
      if (seen > 0.98) return land / seen;
      far *= uMirror.z;
    }
    vec3 sky = skyAt(d, 0.0, uMirror.x * cloudy).rgb;
    // the hills on the horizon, pale with haze
    sky = mix(sky, mix(haze, vec3(0.05, 0.085, 0.07), 0.45), 1.0 - smoothstep(0.03, 0.09, climb));
    sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.5, 0.2))), 0.2);                       // brown water dulls the blue of it a little
    return land + (1.0 - seen) * sky;
  }`;
export const flow = { value: 0 };                 // seconds, for the ripples
const uFoam = { value: foamMap }, uPebbles = { value: pebbleMap };
// Drawn from above only, as nobody sees it from below. (See-through and two-sided it would be drawn twice a frame, with twice the shaders.)
// Streams and pools share one shader, and `uRuns` says which of the two it draws: 1 a stream, 0 a pool. So whatever goes into a shader's text must be the same for both, the side they are seen from too.
// (The streams' `normalScale` is less than 0: their ripples were chosen on the back of their strips, where three.js turns the bumps round.)
function water(running) {
  const uRuns = { value: running ? 1 : 0 };
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, depthWrite: false, roughness: running ? 0.07 : 0.09, metalness: 0,
    normalMap: waterNormal, normalScale: running ? new THREE.Vector2(-0.65, -0.65) : new THREE.Vector2(0.22, 0.22),
    polygonOffset: !running, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  m.customProgramCacheKey = () => 'water';
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uRuns, uFlow: flow, uWind: flow, uCanopy, uFoam, uPebbles, uSkyline, uMirror }, skyUniforms);
    shader.vertexShader = 'attribute vec4 water;\nvarying vec4 vBody;\nvarying vec2 vWater, vOver, vAir;\nuniform float uWind;\n' + GUST + '\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBody = water; vWater = uv; vOver = position.xz; vAir = vec2(position.y, gustAt(position.xz));');
    shader.fragmentShader = 'uniform float uRuns, uFlow;\nuniform sampler2D uCanopy, uFoam, uPebbles;\nvarying vec4 vBody;                            // how deep it is (1: as deep as a stream gets), how white, how stony its bed, how near a pool (see `still`)\nvarying vec2 vWater, vOver, vAir;                // vAir: the height of the water, and the wind over it\n' + shader.fragmentShader
      .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + SKY_GLSL + MIRRORED)
      .replace('#include <normal_fragment_maps>', `bool runs = uRuns > 0.5;
        float over = texture2D(uCanopy, vOver * ${(1 / (2 * EXT)).toFixed(8)} + 0.5).r;       // how much of the sky the trees close off
        ` + THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', /* glsl */`
        vec3 mapN;
        if (runs) {
          mapN = texture2D(normalMap, vWater * vec2(1.0, 0.55) + vec2(0.0, -uFlow * 0.3)).xyz + texture2D(normalMap, vWater * vec2(2.3, 1.2) + vec2(0.37, -uFlow * 0.52)).xyz - 1.0;
          mapN.xy *= 1.0 - 0.66 * min(vBody.w, 1.0);                        // and they die down before a pool
        } else {
          mapN = texture2D(normalMap, vWater * 0.8 + vec2(0.021, 0.013) * uFlow).xyz + texture2D(normalMap, vWater.yx * 1.5 + vec2(-0.017, 0.026) * uFlow).xyz - 1.0;
          mapN.xy *= (${RIPPLES.calm.toFixed(2)} + ${RIPPLES.gust.toFixed(2)} * vAir.y) * (1.0 - ${RIPPLES.trees.toFixed(2)} * over);
        }`) + /* glsl */`
        float surface = 1.0;                                                  // how much of a mirror there is at all: none at the water's edge, nor on foam
        float film = 1.0;                                                     // 0 where it is no water but the wet margin of the bank
        {
          float down = abs(dot(normalize(vViewPosition), normal));          // 1 looking straight down into it
          float white = 0.0, edge = vColor.a, rim = edge, body;              // body: how much of the light is lost in it on the way straight down
          if (runs) {
            float threads = texture2D(uFoam, vWater * vec2(1.9, 0.6) + vec2(0.0, -uFlow * 0.6)).r;
            // the water's edge runs in and out a little, and outside it the bank is dark with wet
            float ragged = 0.5 * (texture2D(uFoam, vOver * 0.4).r - 0.5) + 0.3 * (texture2D(uFoam, vOver * 1.3 + 0.3).r - 0.5);
            film = smoothstep(0.28, 0.74, edge + ragged);
            edge = 1.0;
            // the bed, seen through the ripples: pebbles where the stream is quick, silt where it is slow
            vec3 bed = texture2D(uPebbles, vOver * 0.85 + mapN.xy * 0.05 * vBody.x).rgb * vec3(0.4, 0.42, 0.31);
            bed = mix(vec3(0.085, 0.072, 0.04), bed, vBody.z);
            // and the light that the ripples gather on it, in a net that keeps shifting
            float net = texture2D(uFoam, vOver * 0.55 + vec2(0.05, 0.03) * uFlow).r * texture2D(uFoam, vOver.yx * 0.7 - vec2(0.03, 0.045) * uFlow).r;
            bed *= 0.8 + 3.0 * net * net * vBody.x;
            float calm = min(vBody.w, 1.0);
            diffuseColor.rgb = mix(bed, diffuseColor.rgb, max(calm, 1.0 - exp(-1.0 * vBody.x * vBody.x / max(down, 0.2))));
            if (vBody.y > 0.0) {                      // broken water: froth of large and small flecks that run with the stream, gathered in places that stay where they are
              float froth = 0.5 * threads + 0.5 * texture2D(uFoam, vWater * vec2(3.4, 1.7) + vec2(0.4 + 0.12 * threads, -uFlow * 1.4)).r;
              float here = vBody.y * (0.3 + 0.8 * smoothstep(-0.2, 0.35, ragged));
              white = smoothstep(1.0 - here, 1.7 - 0.85 * here, froth) * smoothstep(0.0, 0.3, vBody.y) * film * 0.8;
            }
            body = 0.8;
          } else {
            // the bed of a pool: silt, with stones and dead leaves showing in it here and there, and brown dark over it as it gets deeper
            vec3 bed = mix(vec3(0.13, 0.1, 0.05), texture2D(uPebbles, vOver * 1.1 + mapN.xy * 0.05).rgb * vec3(0.44, 0.38, 0.22), 0.12 + 0.4 * smoothstep(0.4, 0.7, texture2D(uFoam, vOver * 0.13).r));
            diffuseColor.rgb = mix(bed, diffuseColor.rgb, 1.0 - exp(-1.3 * vBody.x * vBody.x / max(down, 0.66)));
            body = mix(0.35, 0.9, smoothstep(0.0, 0.6, vBody.x));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.78, 0.78), white);
          // seen aslant, the bed lies behind more water; never as much more as above it, since the line of sight bends down
          diffuseColor.a = opacity * edge * mix(1.0 - pow(1.0 - body, 1.0 / sqrt(1.0 - 0.565 * (1.0 - down * down))), 1.0, white);
          surface = edge * film * (1.0 - white);
          if (runs) {
            diffuseColor.rgb = mix(vec3(0.03, 0.024, 0.014), diffuseColor.rgb, film);
            diffuseColor.a = mix(0.6 * opacity * smoothstep(0.0, 0.4, rim) * (1.0 - smoothstep(0.3, 0.9, vBody.w)), diffuseColor.a, film);
            float thin = 1.0 - smoothstep(1.05, 1.9, vBody.w + 0.35 * (texture2D(uFoam, vOver * 0.3).r - 0.5)); diffuseColor.a *= thin; surface *= thin;       // over the pool it thins out, and the pool's own water takes its place
          }
        }`)
      // the sky's light on what is in the water, but not three.js's own mirror image of the sky: that is worked out here
      .replace('#include <lights_fragment_maps>', 'irradiance += getIBLIrradiance( geometryNormal );')
      .replace('#include <lights_fragment_end>', /* glsl */`
        #include <lights_fragment_end>
        {
          vec3 back = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;    // the mirrored line of sight, in the world
          back.y = abs(back.y);                                                        // the far side of a ripple mirrors no ground: another ripple is in front of it
          float shade = 1.0 - 0.4 * over;                                              // as on the ground beside it (see dress())
          float mirror = surface * (${MIRROR.steep.toFixed(3)} + ${(1 - MIRROR.steep).toFixed(3)} * pow(1.0 - saturate(dot(geometryViewDir, normal)), ${MIRROR.power.toFixed(2)}));
          float solid = mirror + (1.0 - mirror) * diffuseColor.a, deep = (1.0 - mirror) * diffuseColor.a / max(solid, 0.001);
          // the sun, broken into sparks by ripples too fine to bend anything else, and gone where a shadow or a cloud lies on the water. (Past the
          // reach of the shadows: where trees stand towards the sun.) None is brighter than so much, so that they do not run together in the glow.
          vec3 spark = vec3(0.0);
          if (dot(back, sunDir) > 0.75) {
            vec2 fine = ${GLITTER.fine.toFixed(2)} * (0.5 + vAir.y) * (1.0 - 0.5 * over) * (texture2D(normalMap, vOver * 0.9 + vec2(0.05, -0.03) * uFlow).xy + texture2D(normalMap, vOver.yx * 1.3 + vec2(0.04, 0.06) * uFlow).xy - 1.0);
            vec3 sunward = normalize(back + 2.0 * vec3(back.y * fine.x, -dot(back.xz, fine), back.y * fine.y));      // a ripple tips it up and down more than sideways: so the sparks lie in a path towards the sun
            spark = directLight.color * ${GLITTER.share.toFixed(2)} * exp((dot(sunward, sunDir) - 1.0) * ${GLITTER.tight.toFixed(1)});
            spark *= 1.0 - smoothstep(0.1, 0.5, max(over, texture2D(uCanopy, (vOver + sunDir.xz * 14.0) * ${(1 / (2 * EXT)).toFixed(8)} + 0.5).r)) * smoothstep(40.0, 80.0, length(vViewPosition));
            spark /= 1.0 + max(spark.r, max(spark.g, spark.b)) * ${(1 / GLITTER.most).toFixed(3)};
          }
          reflectedLight.directDiffuse *= shade * deep; reflectedLight.indirectDiffuse *= shade * deep;
          reflectedLight.directSpecular = spark * surface / max(solid, 0.001);
          reflectedLight.indirectSpecular = mirror > 0.004 ? mirrored(vec3(vOver.x, vAir.x, vOver.y), normalize(back), cloudLight, smoothstep(0.03, 0.07, mirror)) * mirror / max(solid, 0.001) : vec3(0.0);
          diffuseColor.a = solid;
        }`);
    if (!shader.fragmentShader.includes('uFlow * 0.52') || !shader.fragmentShader.includes('float mirror = surface')) console.warn('water: the shader has changed, it will not run or mirror as it should');
  };
  return m;
}
export const streamMaterial = water(true), waterMaterial = water(false);
streamMaterial.userData.rare = waterMaterial.userData.rare = true;      // where none of it is in the first view, the picture does not wait for it (firstShaders() in stage.js)
if (FORMAT.streams) warmEarly(streamMaterial, { position: [3], color: [4], uv: [2], water: [4], normal: [3] });

lap('shaders of the land asked for');
