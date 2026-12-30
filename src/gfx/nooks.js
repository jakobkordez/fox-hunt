// Nooks, as far as the shaders go: what a material has to have in it to be darker where things meet. What stands on the land, and so how dark it is where,
// is painted by contact.js, which needs the world for it. This needs nothing of it, so that the ground's shader can be asked for before the course is set (landMaterials.js).

import * as THREE from 'three';

// The one knob for all of it: 1 is as made, 0 none, 0.5 half as strong. `ardf.finish.nooks` is the same number, to be turned while the
// game runs. The crowns have it in their colours and their far pictures: `onNooks` is called to paint those again.
export const nooks = { value: 1 }, onNooks = [];
export function setNooks(v) { nooks.value = v; for (const fn of onNooks) fn(); }
// What the deepest nook loses at 1: of the sky's light, and of the sun's. The sun's share grows with how closed in a point is, so the wide, faint
// spots have next to none of it: it is seen in the open, where the sky's light is a small part of the whole, close to what stands there.
const DEPTH = 0.88, SUN_DEPTH = 0.6;
// GLSL: dims the light three.js has worked out by how closed in a point is (`closed`; under 0 for a place more open than a wood's floor is on the whole).
export const DIM = /* glsl */`
        {
          float skyOpen = max(0.08, 1.0 - uNooks * ${DEPTH.toFixed(2)} * closed);
          reflectedLight.indirectDiffuse *= skyOpen; reflectedLight.indirectSpecular *= skyOpen;
          reflectedLight.directDiffuse *= max(0.2, 1.0 - uNooks * ${SUN_DEPTH.toFixed(2)} * smoothstep(0.15, 0.95, closed));
        }`;
export const SPAN = 120, TEXELS = 1024;          // the map's width in metres and in texels
export const nookMap = new THREE.WebGLRenderTarget(TEXELS, TEXELS, { format: THREE.RedFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const uNookMap = { value: nookMap.texture };
export const uNookAt = { value: new THREE.Vector2(Infinity) };        // the middle of what it shows
export const nookUniforms = { uNookMap, uNookAt, uNooks: nooks };
// For the shaders: how closed in the ground is at a place of the world, next to what a wood's floor is on the whole (by how much of the sky the crowns
// close off, `cover`): darker at the trunks, a little lighter between them. So
// nothing is left of it towards the edge of the map, no ring shows where that ends, and far land is as it was.
const WOOD = 0.28;                                // measured: the mean of the map in a wood
export const NOOKS = /* glsl */`
  uniform sampler2D uNookMap;
  uniform vec2 uNookAt;
  float nookAt( vec2 p, float cover ) {
    vec2 at = ( p - uNookAt ) * ${(1 / SPAN).toFixed(8)};
    return ( 1.0 - texture2D( uNookMap, at + 0.5 ).r - ${WOOD.toFixed(2)} * cover ) * ( 1.0 - smoothstep( 0.3, 0.42, length( at ) ) );
  }`;
