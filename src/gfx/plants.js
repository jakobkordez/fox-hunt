// Everything that grows: ten kinds of tree and shrub, most in several shapes, each with a detailed
// and a simple version; ferns, marsh sedge, and the grass that is planted around you as you move.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF, seed, mulberry32, noise } from '../config.js';
import { groundAt, heightRange, vegClass, marshAt, fernNoise, soilAt, trailEdge, streamDist, midstream, trees, eachTreeNear, foxes, ferns, reeds, inBlock, poolAt } from '../world.js';
import { scene, ORDER, SAMPLES, clock, renderer, camera, drawn, beforeDrawing, warmUp, warmShadows, shadowShows, pictureMaterial, cutAfar, SUN_DIR } from './stage.js';
import { treeAtlas, atlasTile, BOUGH_FOOT, grassTuft, meadowPlants, MEADOW_TILES, MEADOW_GRID, sedgeTuft, herbTop, brushTuft, BRUSH_TILES, fernFrond } from './textures.js';
import { instances, GROW } from './instancing.js';
import { standing, nooks, onNooks } from './contact.js';
import { dress, leafLight, TILE_THROUGH, fadingShadow, MEADOW, meadowAt, meadowTint, tawnyAt } from './shading.js';
import { follow, quality, SHARES } from './quality.js';
import { BRUSH_FADE, BARE, toFox, clumpHeight, brushHeight } from './brush.js';

let rnd = mulberry32(4711);                      // shapes only; nothing here affects the course
// A shape drawn from a random source of its own, so that changing it leaves the others alone. `took` is how
// many numbers it once drew from the common source: they are still taken, for the shapes made after it. `size` brings it to the height it should have: it has to stay
// 10.5 m at most, or it is drawn, and casts its shadow, from farther off, and its picture costs more.
const apart = (source, took, size, build) => () => {
  const common = rnd;
  for (let i = 0; i < took; i++) common();
  rnd = mulberry32(source);
  const geo = build().scale(size, size, size);
  rnd = common;
  return geo;
};
const col = hex => new THREE.Color(hex);

// Give a geometry one colour per vertex, from a function of the vertex position.
export function paint(geo, shade) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), out = new THREE.Color();
  for (let i = 0; i < p.count; i++) { shade(out, p.getX(i), p.getY(i), p.getZ(i)); c[i * 3] = out.r; c[i * 3 + 1] = out.g; c[i * 3 + 2] = out.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}
const flatTint = (geo, hex) => { const k = col(hex); return paint(geo, out => out.copy(k)); };

// ───────────────────────── Tree shapes ─────────────────────────
// All are about 10.5 m tall at scale 1, standing on y = 0. Most species come in two or three
// shapes: one grown in the open, one drawn up tall in the crowd, one old or odd.
// A round stem from one point to another. It carries a bark tile once every `span` metres, turned
// over each time so the joins match; or, given `v`, the part of the tile from v[0] to v[1]. Which
// tile it is goes with the colour of the bark (`shade.tile`), if it is not the furrowed one.
const UP = new THREE.Vector3(0, 1, 0);
export function stem(from, to, r0, r1, shade, { tile = shade.tile ?? 2, span = 2, sides = 7, v = null } = {}) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), len = a.distanceTo(b);
  const rings = Math.max(1, Math.round(len / span)), g = new THREE.CylinderGeometry(r1, r0, len, sides, rings, true);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const f = p.getY(i) / len + 0.5; uv.setY(i, v ? v[0] + (v[1] - v[0]) * f : Math.round(f * rings) % 2); }
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.sub(a).normalize()));
  g.translate(a.x, a.y, a.z);
  return paint(atlasTile(g, tile), shade);
}
// A root of a thick tree: out from the foot at a low angle as far as it would show on level ground, then steeply down, so
// that its end is in the ground on the steepest slope a tree stands on. It is open underneath, where nobody sees it.
function root(c, s, from, knee, to, thick, shade) {
  const ends = [[from, 0.3, thick * 0.4], [knee, 0.08, thick * 0.32], [to, -1.3, 0]], p = [], n = [], uv = [], index = [];
  ends.forEach(([out, y, r], ring) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 3 - 0.5) * 4.4, side = Math.sin(a), up = Math.cos(a), lie = ring === 2 ? 0.9 : ring * 0.5;        // which way is outward turns over the bend
      p.push(c * (out + up * r * lie) - s * side * r, y + up * r * (1 - lie * 0.5), s * (out + up * r * lie) + c * side * r);
      n.push(c * up * lie - s * side, up * (1 - lie * 0.5), s * up * lie + c * side); uv.push(i / 3, 1 - ring / 2);
      if (ring && i < 3) { const b = ring * 4 + i; index.push(b - 4, b - 3, b); if (ring === 1) index.push(b - 3, b + 1, b); }
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.setIndex(index); g.normalizeNormals();
  return paint(atlasTile(g, shade.tile ?? 2), shade);
}
// A trunk widens into the ground, and a thick one shows a few roots. Both go on far below it, for the lower side on a slope.
function trunk(height, rBase, rTop, shade, span = 2, rooted = rBase >= 0.19) {
  if (!rooted) return stem([0, 0, 0], [0, height, 0], rBase, rTop, shade, { span });
  const waist = rBase + (rTop - rBase) * 0.95 / height, parts = [];        // the foot curves out below a metre, in two steps
  const low = y => (0.95 - y) / Math.min(span, 2);                         // the bark runs on over the joins
  parts.push(stem([0, 0.95, 0], [0, height, 0], waist, rTop, shade, { span }),
    stem([0, 0.25, 0], [0, 0.95, 0], rBase * 1.2, waist, shade, { span: 99, v: [low(0.25), 0] }),
    stem([0, -1.3, 0], [0, 0.25, 0], rBase * 2.2, rBase * 1.2, shade, { span: 99, v: [1, low(0.25)] }));
  for (let i = 0; i < 3 && rBase >= 0.24; i++) {
    const a = (i + rnd() * 0.7) / 3 * 6.283, c = Math.cos(a), s = Math.sin(a), from = rBase * 0.9, long = rBase * (3.2 + rnd() * 1.4) - from;
    parts.push(root(c, s, from, from + long * 0.3, from + long * 0.54, rBase, shade));
  }
  return mergeGeometries(parts);
}
const limb = (from, to, r0, r1, shade, sides = 5) => stem(from, to, r0, r1, shade, { span: 99, sides });
const SMOOTH = 3, PLATES = 10;                    // the tiles with the other two kinds of bark
const barked = (tile, shade) => Object.assign(shade, { tile });
const plain = (hex, tile) => { const k = col(hex); return barked(tile, out => out.copy(k)); };

// A conifer: tiers of boughs round a straight trunk, each tier a cone with a ragged hanging rim.
// `spread` is the width of the lowest tier, `taper` how much narrower the top one is and `power`
// how late the narrowing starts; `skirt` is how far a tier hangs down, at the bottom and the top;
// `stubs` is how many dead branch ends stick out of the bare trunk below the first tier.
// `arms` is how many branches run out under each tier, for a tree you can see through: without them
// its twigs would hang in the air. `under` is how many the two lowest tiers have, the ones you
// look up into as you run beneath them. `along` is for steep tiers: how closely the boughs follow a tier's slope
// (1 is along it), or they would come out through it half-way and look like loose sprigs beside the tree. `inner` is how light a tier is next to the trunk, `twig` those branches.
function conifer({ tiers, firstY, top, tile = 0, spread = 2.25, taper = 0.86, power = 1, skirt = [2.7, 1.6], ragged = [0.42, 0.45],
  bark = 0x6a5645, barkTile = PLATES, girth = 0.2, tint = [1, 1, 1], shadeLow = 0.62, barkSpan = 3.3, stubs = 0, boughs = 5.5, droop = 0.42, boughTile = 8, around = 3, arms = 0, under = 0, inner = 0.6, twig = 0.42, along = 0 }) {
  const barkColour = col(bark), alive = plain(bark, barkTile), dead = out => out.copy(barkColour).multiplyScalar(0.8), shaded = out => out.copy(barkColour).multiplyScalar(twig);
  const parts = [trunk(top - 0.4, girth, 0.04, alive, barkSpan, barkSpan < 99 && girth >= 0.19)];
  for (let i = 0; i < stubs; i++) {
    const y = 1.5 + (firstY - 1.9) * (i + rnd()) / stubs, a = rnd() * 6.283, l = 0.5 + rnd() * 0.8;
    parts.push(limb([0, y, 0], [Math.cos(a) * l, y - 0.1 - rnd() * 0.3, Math.sin(a) * l], 0.03, 0.012, dead));
  }
  const step = (top - firstY - skirt[1] * 0.75) / (tiers - 1);
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), r = spread * (1 - Math.pow(t, power) * taper) + 0.12, h = skirt[0] + (skirt[1] - skirt[0]) * t, y0 = firstY + i * step;
    const g = new THREE.ConeGeometry(r, h, 9, 2, true), p = g.attributes.position;
    const jag = [...Array(9)].map(() => [1 - ragged[0] / 2 + rnd() * ragged[0], rnd() * ragged[1]]);
    for (let v = 0; v < p.count; v++) {
      const ring = (p.getY(v) + h / 2) / h;                // 0 at the rim, 1 at the tip
      if (ring > 0.9) continue;
      const a = Math.atan2(p.getZ(v), p.getX(v)), [out, drop] = jag[((Math.round(a / 6.283 * 9) % 9) + 9) % 9], w = 1 - ring;
      p.setXYZ(v, p.getX(v) * (1 + (out - 1) * w), p.getY(v) - drop * w, p.getZ(v) * (1 + (out - 1) * w));
    }
    const turn = rnd() * 6.283;
    g.rotateY(turn);
    g.translate(0, y0 + h / 2, 0);
    g.computeVertexNormals();
    if (around > 1) {                                      // the tile goes round the tier this many times, there and back, so what is painted on it stays small
      const uv = g.attributes.uv;
      for (let v = 0; v < uv.count; v++) { const x = uv.getX(v) * around / 2; uv.setX(v, 1 - Math.abs(2 * (x - Math.floor(x + 1e-6)) - 1)); }
    }
    const shadeOf = shadeLow + (1 - shadeLow) * t;         // lower boughs sit in the shade of the ones above
    parts.push(paint(atlasTile(g, tile), (out, x, y, z) => {
      const k = shadeOf * (inner + (1 - inner) * Math.min(1, Math.hypot(x, z) / r));
      out.setRGB(k * tint[0], k * tint[1], k * tint[2]);
    }));
    for (let b = 0; b < (arms || (i < 2 ? under : 0)); b++) {                       // placed without `rnd`, which the shapes made after this one go on drawing from
      const j = (i + b * 2) % 9, [out, drop] = jag[j], a = (j + 0.25) / 9 * 6.283 - turn, l = r * out * 0.86;      // along a corner of the tier, to just short of its rim
      parts.push(limb([0, y0 + h * 0.95, 0], [Math.cos(a) * l, y0 + h * 0.12 - drop * 0.86, Math.sin(a) * l], 0.045 - 0.02 * t, 0.01, arms ? dead : shaded, 3));
    }
    // Boughs: flat sprays that leave the trunk inside the tier and reach out past its rim,
    // drooping, so the tree's outline is branches and not a stack of cones.
    const hang = along ? Math.atan2(h, r) * along : droop;
    for (let b = 0, n = boughs && Math.max(2, Math.round(boughs * (0.45 + 0.55 * r / spread))); b < n; b++) {
      const len = r * (1.05 + rnd() * 0.3) + 0.3, card = new THREE.PlaneGeometry(Math.min(2.3, len * 0.85), len);
      card.translate(0, -len / 2, 0);                      // the top of the tile is at the trunk
      card.rotateY((rnd() - 0.5) * 1.1);
      card.rotateX(-(Math.PI / 2 - hang * (0.7 + rnd() * 0.6)));
      card.rotateY((b + rnd() * 0.8) / n * 6.283);
      card.translate(0, y0 + h * (0.5 + rnd() * 0.25), 0);
      const cp = card.attributes.position, cn = card.attributes.normal;
      for (let v = 0; v < cp.count; v++) {
        const l = Math.hypot(cp.getX(v), cp.getZ(v)) || 1, nx = cp.getX(v) / l * 0.55, nz = cp.getZ(v) / l * 0.55, nl = Math.hypot(nx, 1, nz);
        cn.setXYZ(v, nx / nl, 1 / nl, nz / nl);
      }
      parts.push(paint(atlasTile(card, boughTile), (out, x, y, z) => {
        const k = shadeOf * (0.75 + 0.5 * Math.min(1, Math.hypot(x, z) / r));
        out.setRGB(k * tint[0], k * tint[1], k * tint[2]);
      }));
    }
  }
  return mergeGeometries(parts);
}

// A crown made of flat cards carrying a clump of leaves or needles, scattered through an
// ellipsoid. Their normals point out from the crown's centre, so the crown shades as one volume.
// `hang` keeps the cards upright, for foliage that droops; `depth` is how far out from the centre
// they sit (0 to 1). `grown` is for a tile with a branch on it: each card grows outwards from the
// middle of the crown, its leaves more or less level, instead of lying any way round.
// `wood` puts branches under the foliage: [colour, every how many-th card gets one, the points on the
// trunk or its limbs that they can leave from]; each runs from the nearest one below to the foot of its card.
function crownCards(tile, count, size, centre, radii, light, { hang = false, grown = tile === 1 || tile === 7 || tile === 9, wood = null, depth = [0.3, 0.9], tint = [1, 1, 1] } = {}) {
  const parts = [], out = new THREE.Vector3(), flat = new THREE.Vector3(), side = new THREE.Vector3(), turn = new THREE.Matrix4(), foot = new THREE.Vector3();
  count = Math.round(count * (hang ? 3 : 2)); size *= 0.7;   // many small sprays read as leaves; a few big ones read as cards
  for (let i = 0; i < count; i++) {
    const g = hang ? new THREE.PlaneGeometry(size * (0.45 + rnd() * 0.3), size * (0.9 + rnd() * 0.6))     // hanging twigs: narrow and long
      : new THREE.PlaneGeometry(size * (0.8 + rnd() * 0.4), size * (0.8 + rnd() * 0.4));
    const a = rnd() * 6.283, u = rnd() * 2 - 1, d = depth[0] + rnd() * (depth[1] - depth[0]);
    // The sprays at the top of a crown lie flat over it, so none stands up out of it like a paddle.
    if (hang) { g.rotateZ((rnd() - 0.5) * 0.4); g.rotateX((rnd() - 0.5) * 0.6); }
    const s = Math.sqrt(1 - u * u) * (hang ? 1 - 0.45 * Math.abs(u) : 1);       // a hanging crown narrows to its top and its foot
    if (!hang) {
      const spin = rnd() * 6.283, top = u * d > 0.4, tip = top ? (rnd() < 0.5 ? -1 : 1) * (0.95 + rnd() * 0.5) : (rnd() - 0.5) * 2.2;
      if (grown) {
        out.set(Math.cos(a) * s, u * 0.8 + 0.12, Math.sin(a) * s).normalize();
        side.crossVectors(out, UP).normalize().applyAxisAngle(out, top ? (spin / 6.283 - 0.5) * 1.2 : tip * 1.1); flat.crossVectors(side, out);
        g.rotateZ((spin % 1 - 0.5) * 0.9); g.translate(0, -size * 0.08, 0); g.applyMatrix4(turn.makeBasis(side, out, flat));
        foot.set(0, -size * 0.42, 0).applyMatrix4(turn);
      } else { g.rotateZ(spin); g.rotateX(tip); }
    }
    const way = rnd() * 6.283;
    if (!grown || hang) g.rotateY(way);
    if (wood && i % wood[1] === 0) {
      foot.add(side.set(centre[0] + Math.cos(a) * s * radii[0] * d, centre[1] + u * radii[1] * d, centre[2] + Math.sin(a) * s * radii[2] * d));
      const far = p => Math.hypot(p[0] - foot.x, p[1] - foot.y, p[2] - foot.z) + (p[1] > foot.y - 0.2 ? 9 : 0);
      parts.push(stem(wood[2].reduce((p, q) => far(q) < far(p) ? q : p), foot.toArray(), 0.045, 0.012, wood[0], { span: 99, sides: 3 }));
    }
    g.translate(centre[0] + Math.cos(a) * s * radii[0] * d, centre[1] + u * radii[1] * d, centre[2] + Math.sin(a) * s * radii[2] * d);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let v = 0; v < p.count; v++) {
      const nx = (p.getX(v) - centre[0]) / radii[0], ny = (p.getY(v) - centre[1]) / radii[1] + 0.25, nz = (p.getZ(v) - centre[2]) / radii[2], l = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(v, nx / l, ny / l, nz / l);
    }
    parts.push(paint(atlasTile(g, tile), (out, x, y, z) => {
      const up = (y - centre[1]) / radii[1], outer = Math.min(1, Math.hypot((x - centre[0]) / radii[0], up, (z - centre[2]) / radii[2]));
      const k = light * (0.42 + 0.28 * outer + 0.42 * Math.max(0, Math.min(1, up * 0.5 + 0.5)));
      out.setRGB(k * tint[0], k * tint[1], k * tint[2]);
    }));
  }
  return parts;
}

// Spruce. In the open it keeps its boughs to the ground; in the crowd the lower ones die off and
// leave a bare trunk; an old one is broad and ragged.
const spruceLook = { under: 4, shadeLow: 1.15, inner: 1.1, twig: 0.8, tint: [1.2, 1.14, 0.98] };      // light gets in under the tiers: from below, or against the sun, it is a green tree and no black cone
const spruce = {
  open:   () => conifer({ ...spruceLook, tiers: 7, firstY: 1.5, top: 10.4 }),
  forest: () => conifer({ ...spruceLook, tiers: 6, firstY: 4.6, top: 10.6, spread: 1.95, skirt: [2.3, 1.5], stubs: 5 }),
  old:    () => conifer({ ...spruceLook, tiers: 8, firstY: 2.4, top: 10.8, spread: 2.55, taper: 0.9, skirt: [3.0, 1.6], ragged: [0.75, 0.9], girth: 0.25, stubs: 2 }),
};
// Young spruce of the thickets.
const young = {
  full: () => conifer({ tiers: 5, firstY: 0.35, top: 10.4, skirt: [2.8, 2.5], barkSpan: 99, boughs: 3, along: 0.68 }),            // tall tiers, so each hangs over the next and no trunk shows between them
  slim: () => conifer({ tiers: 6, firstY: 0.6, top: 10.4, spread: 1.65, skirt: [2.3, 2.0], barkSpan: 99, boughs: 3, along: 0.68 }),
};
// Silver fir: whorls of flat boughs, one above the other like shelves with air between them, in a column
// that narrows late and ends in a blunt, nest-like top; a pale smooth trunk. No tier hangs down, which is
// what tells it from a spruce. Each bough is a card rolled to one side or the other, so that a shelf
// has some depth when seen from level with it; a small dark cone round the trunk closes the middle.
const firBark = plain(0x9a958b, SMOOTH), firTwig = plain(0x55524a, SMOOTH), firTint = [0.8, 1.04, 1.12];
function firTree({ tiers, firstY, top, spread, boughs, stubs = 0 }) {
  const parts = [trunk(top - 0.3, 0.22, 0.05, firBark, 3.3)];
  for (let i = 0; i < stubs; i++) {
    const y = 1.6 + (firstY - 2) * (i + rnd()) / stubs, a = rnd() * 6.283, l = 0.4 + rnd() * 0.7;
    parts.push(limb([0, y, 0], [Math.cos(a) * l, y - rnd() * 0.15, Math.sin(a) * l], 0.028, 0.012, firTwig, 4));
  }
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y0 = firstY + (top - 0.35 - firstY) * Math.pow(t, 0.94) + (rnd() - 0.5) * 0.24, r = spread * (0.86 + rnd() * 0.28) * Math.min(1, 0.8 + t * 1.5) * (1 - 0.62 * Math.pow(t, 2.4)), n = Math.round(boughs * (1 - 0.35 * t)), light = 0.84 + 0.28 * t;
    const g = new THREE.ConeGeometry(r * 0.5, 1.15, 7, 1, true);
    g.translate(0, y0 + 0.1, 0);
    parts.push(paint(atlasTile(g, 0), out => out.setRGB(light * 0.9 * firTint[0], light * 0.9 * firTint[1], light * 0.9 * firTint[2])));
    const start = rnd() * 6.283;
    for (let b = 0; b < n; b++) {
      const len = r * (0.72 + rnd() * 0.5), card = new THREE.PlaneGeometry(Math.min(1.5, 0.3 + len * 0.7), len);
      card.translate(0, -len / 2, 0);                      // the top of the tile is at the trunk
      card.rotateY((b % 2 ? 1 : -1) * (0.35 + rnd() * 0.35));
      card.rotateX(-(Math.PI / 2 + 0.55 * t * t - 0.1 + (rnd() - 0.5) * 0.3));       // level or a little down below, rising at the top
      card.rotateY(start + (b + (rnd() - 0.5) * 0.7) / n * 6.283);
      card.translate(0, y0 + (rnd() - 0.5) * 0.3, 0);
      const p = card.attributes.position, m = card.attributes.normal;
      for (let v = 0; v < p.count; v++) {
        const l = Math.hypot(p.getX(v), p.getZ(v)) || 1, nx = p.getX(v) / l * 0.7, nz = p.getZ(v) / l * 0.7, nl = Math.hypot(nx, 0.9, nz);
        m.setXYZ(v, nx / nl, 0.9 / nl, nz / nl);
      }
      parts.push(paint(atlasTile(card, 8), (out, x, y, z) => {
        const k = light * (0.7 + 0.65 * Math.min(1, Math.hypot(x, z) / r));
        out.setRGB(k * firTint[0], k * firTint[1], k * firTint[2]);
      }));
    }
  }
  return mergeGeometries(parts);
}
const fir = {
  full:   apart(9005, 409, 0.97, () => firTree({ tiers: 12, firstY: 2.2, top: 10.4, spread: 2.15, boughs: 10 })),
  forest: apart(9006, 313, 0.98, () => firTree({ tiers: 10, firstY: 4.6, top: 10.7, spread: 2.05, boughs: 10, stubs: 4 })),
};
// Larch: a conifer you can see through, with short tiers of light, soft needles.
const larchLook = { tile: 6, around: 9, taper: 0.88, skirt: [2.2, 1.2], ragged: [0.7, 0.6], bark: 0x7a5e4c, girth: 0.19, shadeLow: 0.74, boughs: 0, arms: 4 };            // its twigs hang; they do not make sprays
const larch = {
  full: () => conifer({ ...larchLook, tiers: 11, firstY: 2.6, top: 10.6, spread: 2.5 }),
  open: () => conifer({ ...larchLook, tiers: 8, firstY: 4.3, top: 10.9, spread: 2.7, taper: 0.84, ragged: [0.85, 0.7], stubs: 4 }),
};
// Scots pine: a long trunk, grey and plated below and orange towards the top, with a few dead stubs on it,
// under an open, flat-topped head: crooked limbs that run out level and then climb, each with a shelf of
// needle tufts at its end and the sky between one shelf and the next.
const pineBark = (() => { const low = col(0x6b5c50), high = col(0xb27e52); return barked(PLATES, (out, x, y) => out.copy(low).lerp(high, Math.max(0, Math.min(1, (y - 4) / 3)))); })();
const pineStub = plain(0x6f6258, PLATES);
// One card of pine: its foot is at `from`, it runs `len` metres the way `a` points and climbs by `climb`; `roll`
// turns it round that line, from upright (0) to lying flat. Tile [11] is a shelf of tufts seen from the
// side, tile [9] a branch seen from above. All are lit as one crown round `middle`, `wide` metres across.
function pineSpray(tile, from, a, climb, len, high, roll, middle, wide) {
  const g = new THREE.PlaneGeometry(len, high), uv = g.attributes.uv;
  if (tile === 9) for (let v = 0; v < uv.count; v++) uv.setXY(v, uv.getY(v), uv.getX(v));      // this one grows from the bottom of its tile
  g.translate(len / 2, tile === 9 ? 0 : high * 0.22, 0);
  g.rotateX(roll); g.rotateZ(climb); g.rotateY(-a); g.translate(...from);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let v = 0; v < p.count; v++) {
    const nx = (p.getX(v) - middle[0]) / wide * 0.8, ny = 0.55 + (p.getY(v) - middle[1]) * 0.22, nz = (p.getZ(v) - middle[2]) / wide * 0.8, l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(v, nx / l, ny / l, nz / l);
  }
  return paint(atlasTile(g, tile), (out, x, y, z) => {
    const k = 0.92 + 0.12 * Math.min(1, Math.hypot(x - middle[0], z - middle[2]) / wide) + 0.09 * Math.max(-2, Math.min(2, y - middle[1]));
    out.setRGB(k, k, k);
  });
}
// `line` is the trunk, as points from the foot up; `limbs` are [height they leave it at, which way, how far out,
// how far up, size of the shelf]; `middle` and `wide` say where the crown is.
function pineTree(line, wood, { limbs, stubs, middle, wide }) {
  const parts = [...wood], at = y => { let i = 1; while (i < line.length - 1 && line[i][1] < y) i++; const p = line[i - 1], q = line[i], f = (y - p[1]) / (q[1] - p[1]); return [p[0] + (q[0] - p[0]) * f, y, p[2] + (q[2] - p[2]) * f]; };
  for (const [y, a, l] of stubs) { const [x, , z] = at(y); parts.push(limb([x, y, z], [x + Math.cos(a) * l, y + l * 0.12, z + Math.sin(a) * l], 0.04, 0.015, pineStub, 3)); }
  for (const [y, a, out, up, size] of limbs) {
    const foot = at(y), bend = (rnd() < 0.5 ? -1 : 1) * (0.25 + rnd() * 0.25), go = (f, h, turn) => [foot[0] + Math.cos(a + turn) * out * f, y + up * h, foot[2] + Math.sin(a + turn) * out * f];
    const knee = go(0.55, 0.25 + rnd() * 0.15, bend), end = go(1, 1, 0), spray = (tile, back, turn, climb, len, high, roll) =>
      parts.push(pineSpray(tile, [end[0] - Math.cos(a + turn) * back, end[1] - Math.sin(climb) * back, end[2] - Math.sin(a + turn) * back], a + turn, climb, len, high, roll, middle, wide));
    if (out > 0.3) parts.push(limb(foot, knee, 0.085, 0.06, pineBark, 3), limb(knee, end, 0.06, 0.025, pineBark, 3));
    const tilt = () => (rnd() - 0.5) * 0.9;
    spray(11, size * 0.45, tilt() * 0.4, 0.12, size * 1.15, size * 0.85, tilt());
    spray(11, size * 0.1, 1.35 + tilt() * 0.5, 0.08, size * 0.85, size * 0.75, tilt());
    spray(11, size * 0.1, -1.35 + tilt() * 0.5, 0.08, size * 0.85, size * 0.75, tilt());
    if (size >= 2) spray(11, size * (0.75 + rnd() * 0.3), (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.3), 0.15, size * 0.95, size * 0.75, tilt());      // a big one has more tufts farther in
    spray(9, size * 0.55, tilt() * 0.5, 0.1 + rnd() * 0.15, size * 1.3, size * 1.3, 1.571 + tilt() * 0.6);
  }
  return mergeGeometries(parts);
}
// What `cards` cards of crownCards() draw from the common source, for the shapes made after one that no longer has
// them; `near` and `deep` are their `depth`. A card that lay on top took one more.
const takeCards = (cards, near, deep) => { for (let i = 0; i < cards; i++) { rnd(); rnd(); rnd(); const u = rnd() * 2 - 1, d = near + rnd() * deep; rnd(); rnd(); if (u * d > 0.4) rnd(); rnd(); } };
// The numbers that a pine's crown once drew: `roots` of them, then those of its cards.
const pineShape = (source, roots, cards, build) => () => {
  for (let i = 0; i < roots; i++) rnd();
  takeCards(cards, 0.15, 0.7);
  return apart(source, 0, 1, build)();
};
const pineStem = (from, to, r0, r1) => stem(from, to, r0, r1, pineBark, { sides: 6, span: 3 });
const pine = {
  // drawn up in the crowd, its head flat
  flat: pineShape(9007, 0, 58, () => pineTree([[0, 0, 0], [0, 9.9, 0]], [trunk(9.9, 0.21, 0.05, pineBark, 3)], {
    limbs: [[6.6, 0.3, 1.9, 1.0, 1.9], [7.1, 2.5, 1.8, 1.2, 2.0], [7.6, 4.5, 1.8, 1.1, 1.9], [8.3, 1.4, 1.5, 1.2, 2.0], [8.6, 3.5, 1.5, 1.2, 2.0], [8.9, 5.6, 1.5, 1.1, 2.0], [9.8, 0.6, 0.2, 0.3, 2.0]],
    stubs: [[4.2, 1.0, 0.7], [5.1, 3.9, 0.9], [5.8, 5.6, 0.6]], middle: [0, 9, 0], wide: 3,
  })),
  // the trunk divides, and the limbs carry a broad umbrella
  umbrella: pineShape(9008, 6, 72, () => pineTree([[0, 0, 0], [0, 7.0, 0], [0.2, 9.8, 0.1]], [trunk(7.0, 0.24, 0.15, pineBark, 3), limb([0, 6.9, 0], [0.2, 9.9, 0.1], 0.12, 0.04, pineBark)], {
    limbs: [[6.2, 5.5, 2.1, 1.7, 2.0], [6.7, 0.5, 2.2, 2.1, 1.9], [6.9, 3.2, 2.1, 2.1, 1.9], [7.1, 1.9, 2.1, 2.3, 2.0], [7.4, 4.3, 2.1, 2.2, 1.9], [8.3, 0.0, 1.3, 1.6, 2.0], [8.6, 2.6, 1.2, 1.5, 1.9], [9.6, 5.2, 0.5, 0.5, 1.9]],
    stubs: [[4.0, 2.2, 0.8], [5.0, 0.2, 0.7], [5.6, 4.4, 0.9]], middle: [0, 9.2, 0], wide: 3.4,
  })),
  // a bent stem with a small head, and one low limb still alive
  crooked: pineShape(9009, 0, 40, () => pineTree([[0, 0, 0], [0.55, 5.1, 0.2], [-0.25, 9.6, -0.15]], [pineStem([0, -0.1, 0], [0.55, 5.1, 0.2], 0.22, 0.15), pineStem([0.55, 5.0, 0.2], [-0.25, 9.7, -0.15], 0.15, 0.05)], {
    limbs: [[4.9, 0.4, 1.3, 0.7, 1.5], [7.0, 3.5, 1.6, 1.1, 1.9], [7.7, 5.7, 1.4, 1.1, 1.8], [8.0, 2.2, 1.5, 1.1, 1.9], [8.6, 0.5, 1.2, 1.1, 2.0], [9.5, 3.9, 0.3, 0.4, 2.0]],
    stubs: [[4.1, 3.4, 0.7], [6.0, 2.0, 0.8]], middle: [-0.1, 8.9, 0], wide: 2.6,
  })),
};
// Beech: a smooth grey trunk under a tall rounded crown; some fork low, and one grown in the
// crowd is a long pole with a small crown at the top.
const beechBark = plain(0x8d897e, SMOOTH);
const beech = {
  broad: () => mergeGeometries([
    trunk(6.4, 0.25, 0.11, beechBark),
    ...crownCards(1, 30, 2.9, [0, 7.4, 0], [3.1, 2.9, 3.1], 1.15, { wood: [beechBark, 5, [[0, 4.2, 0], [0, 5.0, 0], [0, 5.8, 0], [0, 6.35, 0]]] }),
  ]),
  forked: () => mergeGeometries([
    trunk(4.3, 0.28, 0.21, beechBark),
    stem([0, 4.1, 0], [1.4, 7.4, 0.3], 0.17, 0.07, beechBark, { span: 99, sides: 6 }), stem([0, 4.1, 0], [-1.3, 8.0, -0.5], 0.16, 0.07, beechBark, { span: 99, sides: 6 }),
    ...crownCards(1, 18, 2.7, [1.6, 7.9, 0.3], [2.3, 2.3, 2.3], 1.15, { wood: [beechBark, 7, [[0.56, 5.4, 0.12], [1.1, 6.7, 0.24], [1.36, 7.3, 0.29]]] }),
    ...crownCards(1, 18, 2.7, [-1.5, 8.5, -0.6], [2.3, 2.4, 2.3], 1.15, { wood: [beechBark, 7, [[-0.5, 5.6, -0.19], [-1.0, 7.1, -0.38], [-1.27, 7.9, -0.49]]] }),
  ]),
  slender: () => mergeGeometries([
    trunk(8.3, 0.2, 0.08, beechBark),
    limb([0, 6.3, 0], [1.3, 8.1, 0.5], 0.06, 0.02, beechBark), limb([0, 7.0, 0], [-1.1, 8.7, -0.7], 0.05, 0.02, beechBark),
    ...crownCards(1, 20, 2.5, [0.1, 8.9, 0], [2.3, 2.0, 2.3], 1.15, { wood: [beechBark, 6, [[0, 6.4, 0], [0, 7.2, 0], [0, 8.0, 0], [1.2, 7.95, 0.46], [-1.0, 8.55, -0.64]]] }),
  ]),
};
// A young beech: a thin stem with a bend in it, and rising side branches from low down, each a flat spray of
// leaves with air above and below it. A spray is one card, folded along its twig and hanging a little to
// either side, so that it does not vanish when seen from its own height.
function leafTier(from, a, climb, len, roll, wide = 0.72, folded = true) {
  const g = new THREE.PlaneGeometry(len * wide, len, folded ? 2 : 1, 1), p = g.attributes.position, n = g.attributes.normal;
  for (let v = 0; v < p.count; v++) p.setXYZ(v, p.getY(v) + len * 0.42, -Math.abs(p.getX(v)) * 0.38, p.getX(v));
  g.rotateX(roll); g.rotateZ(climb); g.rotateY(-a); g.translate(...from);
  for (let v = 0; v < p.count; v++) { const x = p.getX(v) * 0.22, z = p.getZ(v) * 0.22, l = Math.hypot(x, 0.8, z); n.setXYZ(v, x / l, 0.8 / l, z / l); }
  return paint(atlasTile(g, 1), (out, x, y, z) => out.setScalar(0.72 + 0.09 * Math.min(3, Math.hypot(x, z)) + 0.025 * y));
}
// The twig that carries one: a single long triangle, tilted so that it shows from above as from the side.
function leafTwig(from, a, climb, len, w = 0.045, bark = beechBark) {
  const g = new THREE.BufferGeometry(), across = [-Math.sin(a) * w, w, Math.cos(a) * w];
  const tip = [from[0] + Math.cos(a) * Math.cos(climb) * len, from[1] + Math.sin(climb) * len, from[2] + Math.sin(a) * Math.cos(climb) * len];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...from.map((v, k) => v - across[k]), ...from.map((v, k) => v + across[k]), ...tip], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0.4, 0, 0.6, 0, 0.5, 1], 2));
  g.setIndex([0, 1, 2]);
  return paint(atlasTile(g, bark.tile), bark);
}
function youngBeech() {
  const foot = [0, 0, 0], knee = [0.38, 4.3, -0.16], head = [0.05, 9.3, 0.2];
  const parts = [limb(foot, knee, 0.11, 0.065, beechBark, 3), limb(knee, head, 0.065, 0.015, beechBark, 3)];
  const at = y => { const [p, q] = y < knee[1] ? [foot, knee] : [knee, head], f = (y - p[1]) / (q[1] - p[1]); return p.map((v, k) => v + (q[k] - v) * f); };
  for (let i = 0; i < 8; i++) {
    const f = i / 7, from = at(1.9 + f * 6.3 + (rnd() - 0.5) * 0.5), a = i * 2.4 + (rnd() - 0.5) * 0.7, climb = 0.3 + f * 0.35 + (rnd() - 0.5) * 0.2, len = 3.7 - f * 1.5 + (rnd() - 0.5) * 0.7;
    parts.push(leafTier(from, a, climb, len, (rnd() - 0.5) * 0.7));
    if (i < 6) parts.push(leafTwig(from, a, climb, len * 0.6));      // the short ones at the top start close to the stem as it is
  }
  parts.push(leafTier(at(7.9), 2.3, 1.47, 2.3, 0.3));      // the leading shoot, along the stem
  return mergeGeometries(parts);
}
// Oak: a short thick trunk that divides into heavy limbs under a wide dark crown; in the forest
// it is taller and its crown sits to one side.
const oakBark = plain(0x6b6257);
const oak = {
  wide: () => mergeGeometries([
    trunk(4.3, 0.42, 0.3, oakBark),
    ...[[2.5, 6.6, 0.6], [-1.9, 6.9, 1.8], [-0.9, 6.4, -2.5], [1.3, 7.7, -1.3], [0.1, 8.3, 0.4]].map(to => limb([0, 4.0, 0], to, 0.2, 0.06, oakBark)),
    ...crownCards(7, 46, 3.2, [0, 7.3, 0], [4.4, 2.8, 4.4], 1.05, { wood: [oakBark, 7, [[1.5, 5.6, 0.36], [2.5, 6.6, 0.6], [-1.1, 5.7, 1.1], [-1.9, 6.9, 1.8], [-0.5, 5.4, -1.5], [-0.9, 6.4, -2.5], [1.3, 7.7, -1.3], [0.1, 8.3, 0.4]]] }),
  ]),
  tall: () => mergeGeometries([
    trunk(5.7, 0.36, 0.25, oakBark),
    ...[[1.9, 7.9, 0.4], [-1.1, 8.3, 1.1], [-0.1, 8.0, -1.7], [0.8, 9.3, -0.2]].map(to => limb([0, 5.4, 0], to, 0.17, 0.05, oakBark)),
    ...crownCards(7, 40, 3.0, [0.6, 8.5, 0], [3.3, 2.8, 3.3], 1.05, { wood: [oakBark, 7, [[1.1, 6.9, 0.23], [1.9, 7.9, 0.4], [-0.6, 6.9, 0.6], [-1.1, 8.3, 1.1], [-0.1, 7.0, -1.0], [-0.1, 8.0, -1.7], [0.8, 9.3, -0.2]]] }),
  ]),
};
// A weeping bough on one card (tile [5]): it leaves the wood at `from`, runs out `len` metres the way `a` points,
// climbing by `climb`, and its twigs hang down. `roll` turns the card round the bough, so that a crown
// is never made of cards all seen edge on. `crown` is [centre, radii, light, tint], for the shading.
function bough(from, a, climb, len, roll, [centre, radii, light, tint = [1, 1, 1]], high = len, turned = 0) {
  const g = new THREE.PlaneGeometry(len, high);
  g.translate(len / 2, high * (BOUGH_FOOT - 0.5), 0);      // the foot of the bough is where the card turns
  g.rotateX(roll); g.rotateZ(climb * turned); climb *= 1 - turned;
  const p = g.attributes.position, n = g.attributes.normal, rise = Math.sin(climb), run = Math.cos(climb);
  for (let v = 0; v < p.count; v++) p.setXYZ(v, p.getX(v) * run, p.getY(v) + p.getX(v) * rise, p.getZ(v));      // pushed up at its outer end and not turned, so that the twigs still hang straight down (`turned`: the share of the climb that does turn it, which rounds the top of a crown)
  g.rotateY(-a); g.translate(...from);
  for (let v = 0; v < p.count; v++) {
    const nx = (p.getX(v) - centre[0]) / radii[0], ny = (p.getY(v) - centre[1]) / radii[1] + 0.35, nz = (p.getZ(v) - centre[2]) / radii[2], l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(v, nx / l, ny / l, nz / l);
  }
  return paint(atlasTile(g, 5), (out, x, y, z) => {
    const up = (y - centre[1]) / radii[1], k = light * (0.5 + 0.22 * Math.min(1, Math.hypot((x - centre[0]) / radii[0], (z - centre[2]) / radii[2])) + 0.36 * Math.max(0, Math.min(1, up * 0.5 + 0.5)));
    out.setRGB(k * tint[0], k * tint[1], k * tint[2]);
  });
}
// Birch: a thin white trunk, dark at the foot, that can be followed up through the crown: boughs leave it
// all the way up, climb, and hang over at their ends, with the sky between them. Longest a third of the
// way up the crown and short at the top. Some grow as two stems from one foot.
const birchBark = (() => { const white = col(0xf4f1e8), foot = col(0x5a544c); return (out, x, y) => out.copy(foot).lerp(white, Math.max(0, Math.min(1, y / 1.3))); })();
const birchSkin = { tile: 4, span: 2.2 };
function birchCrown(count, low, foot, top, reach) {       // round a stem from `foot` to `top`, from `low` (0 to 1) of the way up it
  const at = f => foot.map((v, k) => v + (top[k] - v) * f), middle = at((low + 1) / 2 - 0.03), crown = [middle, [reach, (top[1] - foot[1]) * (1 - low) * 0.55, reach], 1.3];
  return [...Array(count)].map((_, i) => {
    const t = (i + rnd() * 0.8) / count, len = reach * (0.3 + 0.7 * Math.sin(3.14 * (0.22 + 0.74 * t))) * (0.8 + rnd() * 0.4);
    return bough(at(low + (1 - low) * t * 0.97), i * 2.4 + rnd() * 0.9, 0.1 + 0.75 * t + rnd() * 0.25, len * 1.12, (rnd() - 0.5) * 1.2, crown, len * 1.25);
  });
}
const birch = {
  single: apart(9001, 624, 0.89, () => mergeGeometries([
    stem([0, 0, 0], [0, 10.1, 0], 0.168, 0.028, birchBark, birchSkin),
    ...birchCrown(56, 0.3, [0, 0, 0], [0, 10.1, 0], 2.3),
  ])),
  twin: apart(9002, 696, 0.89, () => mergeGeometries([
    stem([0.05, 0, 0], [1.0, 9.8, 0.25], 0.146, 0.028, birchBark, birchSkin), stem([-0.05, 0, 0], [-1.2, 8.9, -0.45], 0.135, 0.028, birchBark, birchSkin),
    ...birchCrown(38, 0.36, [0.05, 0, 0], [1.0, 9.8, 0.25], 2.1),
    ...birchCrown(36, 0.36, [-0.05, 0, 0], [-1.2, 8.9, -0.45], 2.0),
  ])),
};
// Willow: by the water. A short leaning trunk that divides low into heavy limbs, under a broad round
// crown of long boughs that hang over all round; or a taller, more upright tree.
const willowBark = plain(0x6f6a5c), willowTint = [0.88, 0.97, 1.08];
function willowCrown(count, low, len, crown) {              // the boughs end on a dome over `centre`, from `low` (-1 to 1) of the way up it, and start inside
  const [centre, radii] = crown;
  return [...Array(count)].map((_, i) => {
    const u = low + (1 - low) * (i + rnd() * 0.9) / count, a = i * 2.4 + rnd() * 0.8, out = Math.sqrt(1 - u * u) * (0.55 + 0.5 * Math.sqrt(rnd())), l = len * (0.7 + rnd() * 0.6), climb = u * 0.9 + 0.1;
    const reach = [Math.cos(a) * out * radii[0], (u * (0.78 + rnd() * 0.27) - 0.1) * radii[1], Math.sin(a) * out * radii[2]], back = l * 0.9 * Math.cos(climb);
    return bough([centre[0] + reach[0] - Math.cos(a) * back, centre[1] + reach[1] - l * 0.9 * Math.sin(climb), centre[2] + reach[2] - Math.sin(a) * back], a, climb, l, (rnd() - 0.5) * (0.9 + Math.max(0, u)), crown, l * 1.25, 0.6);
  });
}
const willow = {
  weeping: apart(9003, 960, 0.81, () => mergeGeometries([
    stem([0, 0, 0], [0.37, 2.6, 0.1], 0.44, 0.34, willowBark, { span: 99 }),
    ...[[2.4, 5.2, 0.7], [-1.2, 5.6, 1.9], [-0.7, 5.4, -2.1], [0.4, 7.2, 0.2]].map(to => limb([0.35, 2.4, 0.1], to, 0.22, 0.06, willowBark)),
    ...willowCrown(62, -0.62, 2.5, [[0.2, 5.1, 0], [3.9, 3.7, 3.9], 1.2, willowTint]),
  ])),
  upright: apart(9004, 720, 0.92, () => mergeGeometries([
    stem([0, 0, 0], [-0.3, 4.0, 0.2], 0.3, 0.21, willowBark),
    ...[[1.5, 6.7, 0.5], [-1.9, 6.9, -0.6], [-0.1, 8.2, 0.9]].map(to => limb([-0.3, 3.8, 0.2], to, 0.15, 0.04, willowBark)),
    ...willowCrown(48, -0.62, 2.3, [[-0.1, 6.7, 0.2], [2.9, 3.6, 2.9], 1.2, willowTint]),
  ])),
};
// Hazel: a shrub of the thickets, many thin stems fanning out from one foot.
function hazelBush(stems, reach, height, [middle, radii], crown) {
  const bark = plain(0x6a5d4c, SMOOTH), parts = [];
  for (let i = 0; i < stems; i++) {
    const a = i / stems * 6.283 + rnd() * 0.6, r = reach[0] + rnd() * (reach[1] - reach[0]);
    const tip = [Math.cos(a) * r, height[0] + rnd() * (height[1] - height[0]), Math.sin(a) * r];
    const out = Math.hypot((tip[1] - middle) / radii[1], r / radii[0]), k = Math.min(1, 0.68 / out);       // it ends among its leaves
    tip[0] *= k; tip[1] = middle + (tip[1] - middle) * k; tip[2] *= k;
    parts.push(limb([Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15], tip, 0.07, 0.025, bark));
  }
  return mergeGeometries([...parts, ...crown]);
}
const hazelTint = { tint: [1.1, 1.05, 0.78], depth: [0.15, 0.9] };
const hazel = {
  tall: () => hazelBush(7, [1.4, 3.2], [5.5, 8.1], [5.4, [3.2, 3.2]], crownCards(1, 24, 3.1, [0, 5.4, 0], [3.2, 3.2, 3.2], 1.25, hazelTint)),
  low:  () => hazelBush(5, [1.2, 2.5], [3.6, 5.2], [4.0, [2.9, 2.2]], crownCards(1, 18, 2.9, [0, 4.0, 0], [2.9, 2.2, 2.9], 1.2, hazelTint)),
};
// Dead trees left standing: a bleached trunk broken off part of the way up, the bare spar of a
// dead spruce with its branch ends still on, or just a tall splintered stump.
const deadWood = (() => { const grey = col(0xa59f93); return (out, x, y) => out.copy(grey).multiplyScalar(0.72 + 0.28 * Math.min(1, y / 6)); })();
const snag = {
  broken: () => mergeGeometries([
    trunk(6.8, 0.2, 0.1, deadWood),
    limb([0, 2.5, 0], [-0.5, 2.9, -0.8], 0.05, 0.03, deadWood), limb([0, 3.4, 0], [1.3, 4.3, 0.3], 0.06, 0.02, deadWood),
    limb([0, 4.6, 0], [-0.9, 5.6, 0.6], 0.05, 0.02, deadWood), limb([0, 5.6, 0], [0.3, 6.5, -1.0], 0.05, 0.015, deadWood),
  ]),
  spar: () => {
    const parts = [trunk(9.7, 0.19, 0.03, deadWood, 3.3)];
    for (let i = 0; i < 13; i++) {
      const y = 2.8 + i * 0.5 + rnd() * 0.2, a = rnd() * 6.283, l = (1.25 - i * 0.065) * (0.5 + rnd() * 0.5);
      parts.push(limb([0, y, 0], [Math.cos(a) * l, y - 0.05 - rnd() * 0.3, Math.sin(a) * l], 0.03, 0.01, deadWood));
    }
    return mergeGeometries(parts);
  },
  stump: () => mergeGeometries([
    trunk(2.3, 0.27, 0.2, deadWood, 99),
    limb([0.1, 2.2, 0.02], [0.16, 3.2, 0.06], 0.08, 0.01, deadWood), limb([-0.08, 2.2, -0.08], [-0.14, 2.8, -0.12], 0.07, 0.01, deadWood),
  ]),
};

// The thin young trees of a dense stand. There are three times as many of them as of all others, and most stand behind
// each other, so they are made of few triangles and, above all, of little leaf: the area of the cards is what a frame
// in a wood costs. Hence long thin sprays, and dead twigs of one triangle each. One shape for each look of the wood; what
// makes neighbours differ is that none is the same from two sides, and how each is stretched and leans (standPole).
// Of the cards, the lower quality levels keep the top three and then, counted from the top, numbers 13, 5, 18, 10, 23, 15, 7
// (thinLeaves): the biggest have those places. The stem ends inside the topmost card, so that it never stands out bare.
// Which one a pole takes, a patch of ground (POLES) decides as a whole: no patch shows both spruce and larch, nor both beech
// and birch, so five shapes take no more draw calls than three did. The odd birch among beeches is drawn as one of them.
const poleShapes = new Map();
function poleShape(t, kind) {
  if (kind === 'pine') return 'pine';
  const { size } = POLES, cx = Math.floor(t.x / size), cz = Math.floor(t.z / size), key = cx + ',' + cz;
  if (!poleShapes.has(key)) {
    const x = (cx + 0.5) * size, z = (cz + 0.5) * size;
    poleShapes.set(key, [larchOn(x, z, noise(x / 60 + 500, z / 60 + 550)) ? 'larch' : 'dark', soilAt(x, z) > 0.55 ? 'birch' : 'leafy']);
  }
  return poleShapes.get(key)[['beech', 'oak', 'birch'].includes(kind) ? 1 : 0];
}
const POLE_FOOT = [0, -0.1, 0];
// The stem goes from the foot by a knee to its top. `crown(at)` makes the rest; `at(y)` is the middle of the stem at a height.
function poleTree({ knee, top, thick = 0.125, bark, dead = bark, skin = { span: 5.1 }, twigs, from = 1.1, to = 4.5, long = 0.7, sag = -0.25, crown }) {
  const mid = thick * 0.6, at = y => { const [p, q] = y < knee[1] ? [POLE_FOOT, knee] : [knee, top], f = (y - p[1]) / (q[1] - p[1]); return p.map((v, k) => v + (q[k] - v) * f); };
  const parts = [stem(POLE_FOOT, knee, thick, mid, bark, { ...skin, span: 99, sides: 5 }), stem(knee, top, mid * 1.15, 0.015, bark, { ...skin, span: 99, sides: 3 })];
  for (let i = 0; i < twigs; i++)                    // dead twigs, that the light has left
    parts.push(leafTwig(at(from + (to - from) * (i + rnd()) / twigs), i * 2.4 + rnd(), sag + (rnd() - 0.5) * 0.4, long * (0.6 + rnd() * 0.8), 0.013, dead));
  return mergeGeometries([...parts, ...crown(at)]);
}
// Moved up or down the stem until its highest point is at `y`, so that its place among the cards is the one meant.
function topAt(g, y) { g.computeBoundingBox(); return g.translate(0, y - g.boundingBox.max.y, 0); }
const KEPT = new Set([0, 1, 2, 5, 10, 13, 18]);      // the places that the lower levels draw, in a crown of some twenty cards
const deadTwig = plain(0x8d857a, PLATES);
// A spray of tile [8] or [6] on a pole: its foot on the stem, `len` metres the way `a` points, dropping by `droop`, turned by `roll`.
function poleSpray(tile, from, a, droop, len, wide, roll, tint) {
  const g = new THREE.PlaneGeometry(wide, len), p = g.attributes.position, n = g.attributes.normal;
  if (tile === 6) g.rotateZ(Math.PI / 2).translate(len / 2, -wide * 0.42, 0);      // twigs that hang from the branch: here `wide` is how far down
  else g.rotateZ(Math.PI / 2).rotateX(Math.PI / 2).translate(len / 2, 0, 0);       // the top of the tile is at the stem
  if (tile === 6) { const uv = g.attributes.uv; for (let v = 0; v < uv.count; v++) uv.setXY(v, p.getX(v) / len * 0.6 + (a % 1) * 0.4, p.getY(v) > -wide * 0.42 ? 1 : 0); }
  g.rotateX(roll); g.rotateZ(-droop); g.rotateY(-a); g.translate(...from);
  for (let v = 0; v < p.count; v++) { const x = (p.getX(v) - from[0]) * 0.6, z = (p.getZ(v) - from[2]) * 0.6, l = Math.hypot(x, 0.9, z); n.setXYZ(v, x / l, 0.9 / l, z / l); }
  return paint(atlasTile(g, tile), (out, x, y, z) => { const k = 0.8 + 0.35 * Math.min(1, Math.hypot(x - from[0], z - from[2])); out.setRGB(k * tint[0], k * tint[1], k * tint[2]); });
}
// What is left of a whorl low on a young pine: two thin sprays of tile [11] on one bent card with its fold at the stem, going out the way
// `a` points and not quite opposite, at different angles. Half dead in the shade of the stand: duller than the crown, with less blue.
function lowSprays(from, a, len) {
  const g = new THREE.PlaneGeometry(2, 1, 2, 1), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, other = a + 2.3 + rnd() * 1.2;
  const ways = [[a, len, -0.05 - rnd() * 0.2, 0.5 + rnd() * 0.5], [other, len * (0.65 + rnd() * 0.3), 0.05 + rnd() * 0.2, -0.5 - rnd() * 0.5]];
  for (let v = 0; v < p.count; v++) {
    const [way, long, climb, roll] = ways[p.getX(v) < 0 ? 0 : 1], out = Math.abs(p.getX(v)), up = (p.getY(v) + 0.28) * len * (out ? 0.55 : 0.3), aside = out * up * Math.sin(roll);
    p.setXYZ(v, from[0] + Math.cos(way) * out * long - Math.sin(way) * aside, from[1] + out * long * climb + up * (out ? Math.cos(roll) : 1), from[2] + Math.sin(way) * out * long + Math.cos(way) * aside);
    uv.setX(v, out); n.setXYZ(v, Math.cos(way) * out * 0.6, 0.8, Math.sin(way) * out * 0.6);
  }
  g.normalizeNormals();
  return paint(atlasTile(g, 11), (out, x, y, z) => { const live = Math.min(1, Math.hypot(x - from[0], z - from[2]) / len); out.setRGB(1.2 - 0.05 * live, 1.25, 0.85); });
}
const pole = {
  // Spruce and fir: a long narrow crown over a skirt of dead, brown branches. Four ragged cones carry it, and boughs
  // stick out between them. The lower levels draw the upper two (cones are the most leaf by far) and the longest boughs.
  dark: apart(9031, 0, 1, () => poleTree({ knee: [0.13, 4.6, -0.08], top: [-0.04, 9.7, 0.06], bark: plain(0x6a5645, PLATES), dead: deadTwig, twigs: 7, long: 0.75, crown: at => [...Array(25)].map((_, i) => {
    const y = 10.35 - 8 * Math.pow(i / 24, 0.92), cone = [0, 5, 9, 14].indexOf(i), light = 0.8 + 0.035 * y;
    let g;
    if (cone >= 0) {
      const r = [0.36, 0.6, 0.78, 0.86][cone], h = [2.4, 2.5, 2.4, 2.3][cone], p = (g = new THREE.ConeGeometry(r, h, 5, 1, true)).attributes.position, jag = [...Array(5)].map(() => [0.6 + rnd() * 0.75, rnd() * 0.7]);
      for (let v = 6; v < 12; v++) { const [out, drop] = jag[v % 6 % 5]; p.setXYZ(v, p.getX(v) * out, p.getY(v) - drop, p.getZ(v) * out); }
      const [x, , z] = at(y - h / 2);
      paint(atlasTile(g.rotateY(cone * 1.9).translate(x, 0, z), 0), (out, x, _, z) => { const k = light * (0.75 + 0.35 * Math.min(1, Math.hypot(x, z) / r)); out.setRGB(k * 1.12, k * 1.1, k); });
    } else {
      const reach = 0.42 + (10.35 - y) * 0.13, brown = i > 21, len = reach * (1.1 + rnd() * 0.45) * (KEPT.has(i) ? 1.2 : 0.95);
      g = poleSpray(8, at(Math.min(9.6, y)), i * 2.4 + rnd() * 0.9, brown ? 0.35 + rnd() * 0.3 : 0.75 - y * 0.09 + (rnd() - 0.5) * 0.3, len, len * (brown ? 0.38 : 0.62), (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.5),
        brown ? [5.2, 1.5, 1.7] : [light * 1.15, light * 1.1, light]);
    }
    return topAt(g, y);
  }) })),
  // Larch: light and airy, short twigs hung with needles from low down, and the sky between them.
  larch: apart(9034, 0, 1, () => poleTree({ knee: [-0.12, 5.2, 0.1], top: [0.05, 9.9, -0.05], bark: plain(0x7a5e4c, PLATES), dead: deadTwig, twigs: 14, from: 1.4, to: 7, long: 0.9, sag: 0, crown: at => [...Array(26)].map((_, i) => {
    const y = 9.9 - 7 * i / 25, big = KEPT.has(i) ? 1.5 : 1, len = (0.5 + (10 - y) * 0.13) * (0.8 + rnd() * 0.4) * big;
    return i ? topAt(poleSpray(6, at(Math.min(9.6, y)), i * 2.4 + rnd() * 0.8, -0.1 + rnd() * 0.25 - y * 0.02, len, (0.6 + rnd() * 0.25) * big, (rnd() - 0.5) * 1.1, [1, 1, 1]), y)
      : paint(atlasTile(new THREE.ConeGeometry(0.3, 1.5, 4, 1, true).translate(0.05, 9.65, -0.05), 6), out => out.setScalar(1.05));
  }) })),
  // Pine: it needs the most light, so its crown is the shortest. Below it, down to where your eyes are, the last thin sprays of old
  // whorls, half dead, and between them the twigs of dead ones. Each pair of sprays is one card to thinLeaves(), numbers 12 to 15 from the
  // top: the lower levels draw 13 and 15, and of the crown the top three, 5 and 10.
  pine: apart(9032, 0, 1, () => poleTree({ knee: [0.3, 5.0, 0.12], top: [0.02, 9.7, -0.1], thick: 0.115, bark: pineBark, dead: pineStub, twigs: 12, from: 0.9, to: 4.6, long: 0.95, sag: 0.1, crown: at => [...[...Array(12)].map((_, i) => {
    const t = 1 - i / 11, big = (2.0 - t * 0.9) * ([5, 10].includes(i) ? 1.2 : 0.9);
    return pineSpray(i % 3 === 2 ? 9 : 11, at(3.6 + t * 5.8), i * 2.4 + rnd(), 0.1 + t * 0.95, big, big * 0.64, (rnd() - 0.5) * 1.6, [0, 7.4, 0], 1.6);
  }), ...[[3.5, 0.4, 1.1], [2.85, 2.0, 1.45], [2.3, 3.3, 0.95], [1.8, 5.0, 1.2]].map(([y, a, len]) => lowSprays(at(y), a, len))] })),
  // Beech, hornbeam, oak: a thin stem that leans to the light and forks, with flat sprays down most of it.
  leafy: apart(9033, 0, 1, () => poleTree({ knee: [0.42, 4.4, -0.2], top: [-0.1, 9.1, 0.25], thick: 0.11, bark: beechBark, twigs: 4, from: 1.2, to: 3, long: 0.8, sag: 0.35, crown: at => {
    const fork = at(3.7), end = [1.15, 7.5, -0.7], on = y => { const f = (y - fork[1]) / (end[1] - fork[1]); return fork.map((v, k) => v + (end[k] - v) * f); };
    return [limb(fork, end, 0.055, 0.012, beechBark, 3), ...[...Array(13)].map((_, i) => {
      const t = 1 - i / 12, y = 2.0 + t * 6.8, big = [0, 1, 2, 5, 7, 10, 12].includes(i), aside = i === 2 || i === 5 || i === 8;      // on the fork, one of them at its tip; the first is the leading shoot
      return leafTier((aside ? on : at)(i === 2 ? 7.1 : y), i === 2 ? 5.6 : i * 2.4 + rnd() * 0.7, i ? 0.15 + t * 0.85 + (rnd() - 0.5) * 0.2 : 1.35, (big ? 2.9 : 2.3) - t * 0.8, (i % 2 ? 1 : -1) * (0.25 + rnd() * 0.5), big ? 0.6 : 0.5, big && i !== 2);
    })];
  } })),
  // Birch: a thin white stem out of true, and short boughs that hang.
  birch: apart(9035, 0, 1, () => poleTree({ knee: [0.34, 5.0, 0.1], top: [0.75, 9.7, 0.35], thick: 0.1, bark: birchBark, skin: { tile: 4 }, dead: plain(0x5a4a40, SMOOTH), twigs: 4, from: 1.6, to: 3.4, long: 0.7, sag: 0.5,
    crown: at => [...Array(22)].map((_, i) => {
      const t = 1 - i / 21, y = 3.6 + 6.7 * t, len = (1.35 - t * 0.5) * (0.85 + rnd() * 0.3) * (KEPT.has(i) ? 1.3 : 0.85);
      return topAt(bough(at(Math.min(9.6, y - 0.4)), i * 2.4 + rnd() * 0.9, 0.2 + 0.7 * t + rnd() * 0.25, len, (rnd() - 0.5) * 1.2, [[0.5, 7, 0.2], [1.3, 3.8, 1.3], 1.3], len * 1.3), y);
    }) })),
};

// A tree too far away to tell apart is a picture of itself. Each shape has its picture taken from 8 sides over half a turn, without light, all of
// them into one texture; a crooked, forked or thin one, which looks most unlike itself from a little further round, from 12. From the other half it is the same picture the other way round. A far tree is one upright card that turns to face you
// about the tree's own stem, and has on it the picture of the side you see, lit as one rounded thing. As you go round it, one picture dissolves
// into the next over NEXT of the way between two sides. So a far tree has the outline, the gaps and the colours of what it turns into as you come
// closer, whichever way you look at it, for eight triangles.
// The pictures are taken with the leaves that the quality level gives the shapes, and taken again when it changes.
// A shape that stands both in the forest and in thickets has pictures for each: a thicket's trees are smaller, and change over nearer by.
const NEXT = 0.3, LOW = -0.5;                      // LOW: metres above its foot at which a picture begins
const viewHigh = () => Math.max(700, drawn.y);         // pixels: how high the view is (a page that nobody sees may have none)
function takePictures(kinds) {
  const WIDE = 2560, SPARE = 3, UNDER = 16;        // pixels: the texture's width, and what is left free round a tree, and under a row, or in the smaller copies the feet in it would show over the tops in the next
  // Each picture is as big as the shape is from any side, or the empty rest would cost as much to draw as the tree. `half`, `top`: metres; `w`, `h`: pixels.
  const frames = kinds.map(({ geo, lod, spec: kind, shape }) => {
    const p = geo.attributes.position, { fine } = lod, sides = kind === SPECIES.pine || kind === SPECIES.pole || shape === 'forked' ? 12 : 8;
    let half = 0, top = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > LOW) { half = Math.max(half, Math.hypot(p.getX(i), p.getZ(i))); top = Math.max(top, p.getY(i)); }
    const w = 2 * Math.ceil(half * fine + SPARE), h = Math.ceil((top - LOW) * fine + SPARE);
    return { geo, lod, kind, shape, sides, w, h, half: w / 2 / fine, top: LOW + h / fine, x: 0, y: 0 };
  });
  const rows = [];                                 // the tallest first, each into the first row with room for all its sides
  let high = UNDER;
  for (const f of [...frames].sort((a, b) => b.h - a.h)) {
    let row = rows.find(r => r.used + f.sides * f.w <= WIDE);
    if (!row) { rows.push(row = { used: 0, y: high }); high += f.h + UNDER; }
    f.x = row.used; f.y = row.y; row.used += f.sides * f.w;
  }
  const target = new THREE.WebGLRenderTarget(WIDE, high, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace, depthBuffer: false });
  renderer.initRenderTarget(target);
  pictureMaterial.map = treeAtlas;                 // from stage.js, where its shader was asked for
  const eye = new THREE.OrthographicCamera(), studio = new THREE.Scene(), turned = new THREE.Object3D();
  eye.position.z = 20; eye.far = 40;
  const rowOf = frames.map(({ geo, sides, half }) => {    // all sides of a shape beside each other: each is the shape turned the other way
    const row = new THREE.InstancedMesh(geo, pictureMaterial, sides);
    for (let i = 0; i < sides; i++) { turned.position.x = (2 * i + 1) * half; turned.rotation.y = -i * Math.PI / sides; turned.updateMatrix(); row.setMatrixAt(i, turned.matrix); }
    row.frustumCulled = false;
    return row;
  });
  const take = () => {
    // Where the edges of leaves are cut sharp (`calm` in quality.js), a shape has the fewer the farther off it is and the fewer pixels it has there, for a coarser
    // copy of the leaves is cut then. So its picture has them as they are where the two change over. `pixel`: how much of a metre one is, a metre off.
    const pixel = quality.settings.calm ? 0 : 2 * Math.tan(camera.fov * Math.PI / 360) / viewHigh();
    const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
    // One shape after the other is drawn twice as large into a picture of its own, and its half-size copy is what is kept: so an edge is no step but a share of a pixel.
    const large = new THREE.WebGLRenderTarget(2 * Math.max(...frames.map(f => f.sides * f.w)), 2 * Math.max(...frames.map(f => f.h)), { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace });
    const gl = renderer.getContext();
    renderer.setClearColor(0, 0);                  // black where there is nothing: the shader divides by how full a point is, and has the colour of the leaves alone
    frames.forEach(({ lod, kind, shape, sides, w, h, half, top, x, y }, i) => {
      const times = Math.max(1, 2 * lod.fine * pixel * lod.fade[0] / lod.mostly);
      cutAfar.value.set(Math.log2(times), times > 1 ? times / 2 : 0, shape === 'larch' || kind === SPECIES.larch ? 0.15 : lod === THICKET && kind !== SPECIES.young ? 0.34 : 0.26);      // the last measured: as much of it is left as of the shape
      Object.assign(eye, { left: 0, right: 2 * sides * half, top, bottom: LOW }); eye.updateProjectionMatrix();
      large.viewport.set(0, 0, 2 * sides * w, 2 * h);
      studio.add(rowOf[i]);
      renderer.setRenderTarget(large); renderer.render(studio, eye);
      studio.remove(rowOf[i]);
      renderer.setRenderTarget(large, 0, 1);       // the half-size copy, to read from. (three.js's copyTextureToTexture asks WebGL for its settings, and the page waits 50 ms for the answer while it loads)
      renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(target.texture).__webglTexture);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, 0, 0, sides * w, h);
    });
    gl.generateMipmap(gl.TEXTURE_2D);              // the one just written to
    large.dispose();
    renderer.setRenderTarget(before.target); renderer.setClearColor(before.colour, before.alpha);
  };
  onNooks.push(take);
  return { map: target.texture, take, frames: frames.map(({ x, y, w, h, half, top, sides }) => ({ at: [x / WIDE, y / high, w / WIDE, h / high], half, top, sides })) };
}
// Which side of a far tree you see, and the card with the picture of it, in the tree's own directions: so its lean and how it is stretched hold for the
// picture as for the shape. The pictures go by number (`lets.x`), up to MOST, the same on every course, or each would have shaders of its own.
const MOST = 32;
const FACING = /* glsl */`
  attribute vec4 box;
  attribute vec2 lets;
  attribute float turn;
  uniform vec3 uThin, uShaded;
  uniform vec4 uPicture[${MOST}], uLike[${2 * MOST}];
  varying vec2 vNext;
  // Where the point u (0 to 1) of the picture from side n lies in the row of all of a shape's. Over half a turn on, it is the same one the other way round.
  float inRow(float n, float u, float sides) { n = mod(n, 2.0 * sides); return n < sides ? n + u : n - sides + 1.0 - u; }`;
const FACE = /* glsl */`
  int own = int(lets.x);
  vec4 like = uLike[2 * own], frame = uLike[2 * own + 1], picture = uPicture[own];
  vec3 toEye = cameraPosition - instanceMatrix[3].xyz, treeX = instanceMatrix[0].xyz, treeZ = instanceMatrix[2].xyz;
  vec2 eyeward = vec2(dot(treeX, toEye), dot(treeZ, toEye)), side = normalize(eyeward / vec2(dot(treeX, treeX), dot(treeZ, treeZ))), across = vec2(side.y, -side.x);
  float aside = position.x * 2.0 * frame.y;        // metres
  // The nearest of the sides, the next nearest, and how much that one shows already: none, but for the stretch where they change, and half of it at its middle.
  float way = atan(side.x, side.y) * RECIPROCAL_PI * frame.w, nearest = floor(way + 0.5), off = way - nearest;
  vMapUv = picture.xy + vec2(inRow(nearest, uv.x, frame.w), uv.y) * picture.zw;
  vNext = vec2(picture.x + inRow(nearest + (off < 0.0 ? -1.0 : 1.0), uv.x, frame.w) * picture.z, max(0.0, 0.5 - (0.5 - abs(off)) / ${NEXT.toFixed(2)}));`;
// The side of a tree that you see faces you, bulges out to the left and right and leans up a little: with the sun
// behind you it is bright, and against the sun it is dark. The card is lit as that, from wherever you look.
const ROUND = /* glsl */`
  eyeward = normalize(eyeward);
  vec2 bulge = vec2(eyeward.y, -eyeward.x) * aside * 0.15 + eyeward * frame.x;
  vec3 objectNormal = normalize(vec3(bulge.x, 0.55, bulge.y));`;
// Each species: its shapes, which of them a tree takes (`edge` is true at the edge of the forest,
// `r` is the tree's own number from 0 to 1), how far it may lean, and whether it is drawn from far away.
const SPECIES = {
  spruce: { shapes: spruce, choose: (edge, r) => edge ? (r < 0.8 ? 'open' : 'old') : r < 0.6 ? 'forest' : r < 0.82 ? 'old' : 'open', lean: 0.04, far: true },
  young:  { shapes: young, choose: (edge, r) => r < 0.45 ? 'slim' : 'full', lean: 0.09, far: true },
  fir:    { shapes: fir, choose: (edge, r) => edge || r > 0.65 ? 'full' : 'forest', lean: 0.03, far: true },
  larch:  { shapes: larch, choose: (edge, r) => edge || r > 0.5 ? 'full' : 'open', lean: 0.05, turning: 0.1, far: true },
  pine:   { shapes: pine, choose: (edge, r) => r < 0.4 ? 'flat' : r < 0.7 ? 'umbrella' : 'crooked', lean: 0.13, far: true },
  beech:  { shapes: beech, choose: (edge, r) => edge ? (r < 0.7 ? 'broad' : 'forked') : r < 0.45 ? 'slender' : r < 0.7 ? 'forked' : 'broad', lean: 0.07, far: true },
  oak:    { shapes: oak, choose: (edge, r) => edge || r > 0.6 ? 'wide' : 'tall', lean: 0.06, far: true },
  birch:  { shapes: birch, choose: (edge, r) => r < 0.3 ? 'twin' : 'single', lean: 0.15, turning: 0.12, far: true },
  willow: { shapes: willow, choose: (edge, r) => r < 0.35 ? 'upright' : 'weeping', lean: 0.2, far: true },
  hazel:  { shapes: hazel, choose: (edge, r) => r < 0.45 ? 'low' : 'tall', lean: 0.1, far: true },
  pole:   { shapes: pole, lean: 0.07, far: true, stand: standPole },
  snag:   { shapes: snag, choose: (edge, r) => r < 0.4 ? 'broken' : r < 0.75 ? 'spar' : 'stump', lean: 0.24, far: null },   // too thin to see from far away
};

// Which species a tree is. They grow in stands: broadleaves on one kind of ground, pine on
// another, spruce and fir between, larch on the higher ground; willow keeps to the water,
// thickets are young spruce with hazel and birch, and here and there a dead tree is left standing.
// A tree's own numbers, from 0 to 1: the same every time, and a different one for each `n`.
const own = (t, n) => { const v = Math.sin(t.x * (12.9898 + n * 7.31) + t.z * (78.233 - n * 3.17)) * 43758.5453; return v - Math.floor(v); };
const larchOn = (x, z, mix) => mix + (groundAt(x, z) - heightRange.min) / (heightRange.max - heightRange.min) * 0.35 > 0.78;
export function speciesOf(t) {
  const { x, z } = t, roll = own(t, 0);
  if (t.cls === 2) {
    const patch = noise(x / 55 + 300, z / 55 + 350);
    return patch > 0.6 ? 'hazel' : roll < (patch < 0.4 ? 0.3 : 0.06) ? 'birch' : 'young';
  }
  if (!t.pole && (streamDist(x, z) < 10 || marshAt(x, z)) && roll < 0.7) return 'willow';
  if (!t.pole && roll > 0.982) return 'snag';
  const ground = soilAt(x, z) + (t.sat - 0.5) * 0.35;      // rich to poor
  const mix = noise(x / 60 + 500, z / 60 + 550) + (t.hue - 0.5) * 0.3;
  if (ground < 0.44) return roll < 0.1 ? 'birch' : mix > 0.56 ? 'oak' : 'beech';
  if (ground > 0.66) return roll < 0.16 ? 'birch' : 'pine';
  return larchOn(x, z, mix) ? 'larch' : mix < 0.4 ? 'fir' : 'spruce';
}
// A tree stands at the edge when there is open land within a few steps of it.
const atEdge = ({ cls, x, z }) => cls === 1 && (vegClass(x + 9, z) === 0 || vegClass(x - 9, z) === 0 || vegClass(x, z + 9) === 0 || vegClass(x, z - 9) === 0);

// A tree's species and which of its shapes it takes.
export const shapeOf = t => { const kind = speciesOf(t); return t.pole ? ['pole', poleShape(t, kind)] : [kind, SPECIES[kind].choose(atEdge(t), own(t, 1))]; };

// ───────────────────────── Planting ─────────────────────────
// No two trees of a shape stand alike: each has its own size, girth, lean and cast of green, and
// neighbours share a little of their colour, so a stand reads as a stand.
let poleStand = null;
const standFor = spec => (t, d, tint) => {
  const lean = spec.lean * own(t, 3) ** 2, toward = own(t, 4) * 6.283, girth = 0.84 + 0.34 * own(t, 5);
  d.position.set(t.x, groundAt(t.x, t.z) - 0.15, t.z);
  d.rotation.set(Math.cos(toward) * lean, t.rot, Math.sin(toward) * lean);
  d.scale.set(t.k * girth, t.k * (0.88 + t.sat * 0.28), t.k * girth);
  tint.setHSL(0.17 + noise(t.x / 140 + 40, t.z / 140 + 80) * 0.09 + t.hue * 0.08, 0.15 + 0.17 * own(t, 6), 0.66 + t.lit * 0.32);
  if (spec.turning && own(t, 7) < spec.turning) { tint.r *= 1.14; tint.b *= 0.7; }      // a few are already yellowing
  return true;
};
// The poles of a stand have few shapes among them, so each is also stretched its own way: tall and thin or short and
// broad, wider one way than the other, most nearly upright and a few well out of true; and here and there one has died,
// its needles or leaves still on it, brown. (A function, for the table of species above already names it.)
function standPole(t, d, tint) {
  poleStand ??= standFor(SPECIES.pole);
  poleStand(t, d, tint);
  const bent = 0.02 + 0.2 * own(t, 9) ** 4, wide = 0.72 + 0.44 * own(t, 10), flat = 0.84 + 0.32 * own(t, 11);
  d.rotation.x += Math.cos(t.rot * 7) * bent; d.rotation.z += Math.sin(t.rot * 7) * bent;
  d.scale.x *= wide * flat; d.scale.z *= wide / flat; d.scale.y *= 0.82 + 0.24 * own(t, 12);
  if (own(t, 13) < 0.035) tint.setRGB(1.15, 0.84, 0.62);
  return true;
}
// Trees are detailed inside `near` and simple from there out to FAR, in patches of `size` metres.
// Thicket growth is far too dense to draw in detail at any distance, so it turns simple sooner.
// Between the two, across `fade` (a distance and a band round it), one dissolves into the other,
// a whole patch at a time.
// `mostly`: how big a tree there is, its shape being 1; `fine`: how many pixels of its picture go to a metre of the shape.
const FAR = 460, FOREST = { size: 100, mostly: 1.13, fine: 16, fade: [145, 30], reach: 'forest', thin: ['trees', it => it.t.pole === false ? 0.7 + 0.3 * own(it.t, 8) : 0.7 * own(it.t, 8)] }, THICKET = { size: 80, mostly: 0.55, fine: 12, fade: [130, 30], reach: 'thicket' };
const POLES = { size: 40, mostly: 0.8, fine: 22, fade: [64, 20], reach: 'pole', far: 300, thin: ['poles', it => own(it.t, 8)] };        // thin, and many: pictures from much nearer by, and none in the far haze, where the tall trees make the wood
// `thin` is the order in which the far ones are left out at the lower levels (see instances()): of the tall trees, those of the stands first.
// What makes a picture as bright as its shape and of the same colour, seen against the sun, across it and with it behind you. A picture is lit as
// one smooth front, where the shape is a thousand leaves that lie every way, half of them in each other's shade. So each has five numbers:
// how much red, green and blue it has next to the shape; how much sun its leaves let through, as a share of the shape's; and how far it faces you (ROUND: 0 is
// not at all, straight up; a crown that light goes through differs little from its bright side to its dark one, and has little or less than none).
// Measured, thirty trees a shape, with both in the change-over band: change a crown or its light, and measure again. How, is in CLAUDE.md. Each level
// of quality has its own: at the lower ones a shape has fewer leaves, which let more sun in, and other shadows. A number that lets through less than nothing takes light away:
// against the sun you see the side of a crown that is in its own shade.
FOREST.like = {
  high: {
    beech: { broad: [0.82, 0.84, 0.98, -0.16, -0.1], forked: [0.84, 0.85, 1, -0.21, -0.06], slender: [0.85, 0.87, 0.99, -0.2, -0.04] },
    birch: { single: [0.81, 0.85, 0.95, -0.16, -0.08], twin: [0.81, 0.87, 0.91, -0.32, -0.12] },
    fir: { forest: [0.88, 0.86, 0.94, -0.53, 0], full: [0.9, 0.88, 0.95, -0.6, -0.04] },
    larch: { full: [0.77, 0.82, 0.88, -0.6, 0.01], open: [0.77, 0.8, 0.9, -0.22, 0.04] },
    oak: { tall: [0.81, 0.84, 0.97, -0.34, -0.07], wide: [0.86, 0.89, 1.01, -0.22, -0.07] },
    pine: { crooked: [0.78, 0.92, 0.94, 0.19, 0.04], flat: [0.77, 0.91, 0.95, 0.26, 0.03], umbrella: [0.79, 0.92, 0.95, 0.02, 0.03] },
    spruce: { forest: [0.85, 0.87, 0.9, -0.6, 0.07], old: [0.84, 0.83, 0.91, -0.6, 0.05], open: [0.87, 0.88, 0.91, -0.6, 0.05] },
    willow: { upright: [0.88, 0.89, 0.98, -0.14, -0.05], weeping: [0.88, 0.92, 1.01, -0.32, -0.09] },
  },
  medium: {
    beech: { broad: [0.87, 0.86, 1.04, 0.58, 0.01], forked: [0.88, 0.88, 1.01, 0.72, 0.06], slender: [0.87, 0.89, 1.02, 0.74, 0.09] },
    birch: { single: [0.84, 0.86, 0.97, 0.68, 0.02], twin: [0.92, 0.96, 1, 0.43, -0.05] },
    fir: { forest: [0.97, 0.96, 1.01, 0.64, 0.1], full: [1.02, 1.03, 1.06, 0.13, 0.03] },
    larch: { full: [0.97, 0.98, 1.08, -0.3, 0.07], open: [0.9, 0.91, 1.05, 0.21, 0.09] },
    oak: { tall: [0.84, 0.84, 1, 0.21, 0.04], wide: [0.91, 0.92, 1.01, 0.45, -0.03] },
    pine: { crooked: [0.83, 0.89, 0.93, 1.3, 0.14], flat: [0.88, 0.97, 1.02, 1.57, 0.13], umbrella: [0.86, 0.95, 0.99, 1.32, 0.13] },
    spruce: { forest: [0.97, 0.97, 1.01, -0.25, 0.16], old: [0.97, 0.95, 1.03, 0.11, 0.15], open: [0.99, 0.98, 1.02, 0.06, 0.16] },
    willow: { upright: [0.9, 0.88, 1.01, 0.69, 0.03], weeping: [0.89, 0.89, 1.04, 0.5, 0] },
  },
  low: {
    beech: { broad: [0.87, 0.86, 1, 0.74, 0.06], forked: [0.9, 0.9, 1.02, 0.86, 0.16], slender: [0.88, 0.89, 0.99, 1.03, 0.19] },
    birch: { single: [0.86, 0.89, 0.98, 0.76, 0.06], twin: [0.89, 0.93, 0.98, 0.84, 0.09] },
    fir: { forest: [0.95, 0.96, 1.01, 0.97, 0.15], full: [0.99, 1, 1.03, 0.89, 0.14] },
    larch: { full: [0.96, 0.95, 1.02, 0.52, 0.18], open: [0.93, 0.92, 1.02, 0.78, 0.25] },
    oak: { tall: [0.82, 0.82, 0.95, 0.84, 0.16], wide: [0.9, 0.91, 0.98, 0.76, 0.09] },
    pine: { crooked: [0.86, 0.9, 0.94, 1.71, 0.18], flat: [0.86, 0.96, 1.02, 2, 0.19], umbrella: [0.87, 0.96, 1.01, 1.69, 0.19] },
    spruce: { forest: [0.96, 0.96, 1, 0.78, 0.33], old: [0.98, 0.97, 1.02, 0.6, 0.28], open: [1, 1, 1.02, 0.63, 0.29] },
    willow: { upright: [0.9, 0.89, 0.99, 0.91, 0.09], weeping: [0.89, 0.88, 1, 0.88, 0.1] },
  },
};
THICKET.like = {
  high: {
    birch: { single: [0.79, 0.83, 0.87, 0.02, -0.1], twin: [0.76, 0.82, 0.83, 0.04, -0.08] },
    hazel: { low: [0.83, 0.84, 1.03, 0.19, -0.08], tall: [0.83, 0.83, 1.06, 0.16, -0.08] },
    young: { full: [0.96, 0.92, 0.98, -0.21, 0.11], slim: [1.03, 0.94, 1.1, -0.13, 0.11] },
  },
  medium: {
    birch: { single: [0.84, 0.86, 0.92, 0.83, -0.02], twin: [0.87, 0.9, 0.95, 0.68, -0.01] },
    hazel: { low: [0.83, 0.83, 1.11, 0.82, -0.01], tall: [0.88, 0.86, 1.11, 0.6, -0.02] },
    young: { full: [1.03, 0.98, 1.08, 0.22, 0.18], slim: [1.13, 1.02, 1.22, 0.21, 0.18] },
  },
  low: {
    birch: { single: [0.86, 0.88, 0.94, 0.82, 0.03], twin: [0.89, 0.92, 0.95, 0.76, 0.07] },
    hazel: { low: [0.84, 0.84, 1.04, 0.96, 0.08], tall: [0.92, 0.92, 1.07, 0.7, 0.02] },
    young: { full: [1.01, 0.97, 1.05, 0.63, 0.28], slim: [1.06, 1, 1.13, 0.68, 0.29] },
  },
};
POLES.like = {
  high: {
    pole: { birch: [0.57, 0.64, 0.78, 0.67, 0.04], dark: [0.65, 0.69, 0.94, 0.26, 0.09], larch: [0.62, 0.67, 1.15, 0.76, 0.02], leafy: [0.64, 0.69, 1.01, 0.65, -0.03], pine: [0.59, 0.65, 0.79, 1.36, 0.07] },
  },
  medium: {
    pole: { birch: [0.69, 0.75, 0.93, 1.19, 0.07], dark: [0.83, 0.83, 1.01, 0.92, 0.14], larch: [0.72, 0.76, 1.08, 0.91, -0.01], leafy: [0.78, 0.8, 1.08, 1.55, 0.03], pine: [0.71, 0.78, 0.91, 1.78, 0.08] },
  },
  low: {
    pole: { birch: [0.8, 0.84, 0.95, 0.59, -0.01], dark: [0.93, 0.94, 1.02, 0.17, 0.07], larch: [0.87, 0.94, 1.1, 0.31, -0.12], leafy: [0.95, 0.96, 1.09, 0.86, -0.08], pine: [0.81, 0.89, 0.94, 0.56, 0.01] },
  },
};
// The shade of its neighbours comes on top (sunOn(), below): how much sun they leave a tree of the kind on the whole, 0 to 1, and how much it counts that a tree has more or less than that,
// for the light on it and for what comes through its leaves.
FOREST.shaded = [0.74, 0.45, 0.5]; THICKET.shaded = [0.84, 0.55, 0.4]; POLES.shaded = [0.65, 0.45, 1.5];
const UNMEASURED = [1, 1, 1, 0.6, 0.05];         // for a shape that is not among them yet
for (const lod of [FOREST, THICKET, POLES]) { lod.from = lod.fade[0] - lod.fade[1] / 2; lod.to = lod.fade[0] + lod.fade[1] / 2; }
const leafy = () => new THREE.MeshLambertMaterial({ map: treeAtlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
const growing = { volume: true, sway: true, canopy: 'low', leaves: true, part: true, through: 1 };
const foliage = dress(leafy(), growing);         // for the few with no simple version: drawn as they are until they are gone
for (const lod of [FOREST, THICKET, POLES]) {
  lod.detailed = dress(leafy(), { ...growing, fadeOut: lod.fade, patch: lod.size, reach: lod.reach });
  lod.shadow = fadingShadow(treeAtlas, 0.5, lod.fade, lod.reach, lod.size);       // or the shadows of a whole patch would be there all at once
}
// The lower quality levels draw a detailed tree with fewer of its leaf cards (`leaves` in quality.js): what costs most
// is not the triangles but the leaves behind leaves. The cards are put in an order in which any first part of them
// is spread evenly over the crown, after all that is always drawn: trunk, branches and the tiers of a conifer.
const TOP = 3, FEWEST = 7;                       // cards: so many at the top, and so many in all, are always kept
function thinLeaves(geo) {
  const index = geo.index.array, uv = geo.attributes.uv, piece = [...Array(uv.count).keys()], pieces = new Map(), always = [], cards = [];
  const of = v => { while (piece[v] !== v) v = piece[v] = piece[piece[v]]; return v; };
  for (let i = 0; i < index.length; i += 3) { piece[of(index[i + 1])] = of(index[i]); piece[of(index[i + 2])] = of(index[i]); }
  for (let i = 0; i < index.length; i += 3) { const p = of(index[i]); if (!pieces.has(p)) pieces.set(p, []); pieces.get(p).push(index[i], index[i + 1], index[i + 2]); }
  for (const p of pieces.values()) {
    const [u, v] = ['getX', 'getY'].map(get => p.reduce((sum, i) => sum + uv[get](i), 0) / p.length), tile = Math.floor(u * 4) + 4 * (2 - Math.floor(v * 3));
    (p.length > 8 * 3 || [2, 3, 4, 10].includes(tile) ? always : cards).push(p);
  }
  const height = p => Math.max(...p.map(i => geo.attributes.position.getY(i)));
  cards.sort((a, b) => height(b) - height(a));     // the topmost stay longest, or the trunk would stand out of the crown as a bare spike
  const inTurn = cards.map((p, i) => [i < TOP ? -1 : (i * 0.618034) % 1, p]).sort((a, b) => a[0] - b[0]), ends = [always.flat().length];
  for (const [, p] of inTurn) ends.push(ends.at(-1) + p.length);
  index.set([...always.flat(), ...inTurn.flatMap(c => c[1])]);
  return share => geo.setDrawRange(0, ends[Math.min(cards.length, Math.max(FEWEST, Math.round(cards.length * share)))]);
}
// The ball round a tree goes by what is above the ground: what its foot has below it would only have more trees and shadows drawn.
const ballAbove = geo => {
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.BufferAttribute(geo.attributes.position.array.map((v, i) => i % 3 === 1 ? Math.max(v, -0.17) : v), 3));
  top.computeBoundingSphere();
  geo.boundingSphere = top.boundingSphere;
  return geo;
};
// The inside of a crown is darker than its outside, and so are the undersides of its boughs: light from the sky has to come in
// through the leaves. Worked out once for every corner of a shape, by how many leaves lie along six ways up from it, and put into its
// colours, so that a tree's far picture has it too. Its leaves are as bright on the whole as without it; its wood only gets darker.
// How much the light differs between the thick of a crown and its middling places, and between those and the open: the outer leaves are left nearly alone.
const CROWN_DEEP = 1.3, CROWN_OPEN = 0.5;
const nestled = [];                              // what is to be painted again when `nooks` is turned
onNooks.push(() => { for (const again of nestled) again(); });
function nestle(geo) {
  const SIDE = 0.6, STEPS = 7, WIDE = 24, HIGH = 24, thick = new Float32Array(WIDE * WIDE * HIGH);       // leaves to a cube, SIDE metres wide
  const { position: p, uv, color } = geo.attributes, index = geo.index.array, x = p.array, light = new Float32Array(p.count), leaf = new Uint8Array(p.count);
  const cube = (a, b, c) => { const i = Math.floor(a / SIDE) + WIDE / 2, j = Math.floor(b / SIDE), k = Math.floor(c / SIDE) + WIDE / 2; return i < 0 || j < 0 || k < 0 || i >= WIDE || j >= HIGH || k >= WIDE ? -1 : i + WIDE * (k + WIDE * j); };
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]], mid = get => (uv[get](a) + uv[get](b) + uv[get](c)) / 3;
    if ([2, 3, 4, 10].includes(Math.floor(mid('getX') * 4) + 4 * (2 - Math.floor(mid('getY') * 3)))) continue;      // bark
    leaf[a] = leaf[b] = leaf[c] = 1;
    const e = [0, 1, 2].map(k => x[b * 3 + k] - x[a * 3 + k]), f = [0, 1, 2].map(k => x[c * 3 + k] - x[a * 3 + k]);
    const area = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2;
    for (const [u, w] of [[0.17, 0.17], [0.66, 0.17], [0.17, 0.66], [0.33, 0.33]]) {
      const i = cube(x[a * 3] + e[0] * u + f[0] * w, x[a * 3 + 1] + e[1] * u + f[1] * w, x[a * 3 + 2] + e[2] * u + f[2] * w);
      if (i >= 0) thick[i] += area / 4 * 0.3 / (SIDE * SIDE);            // the share of the light that one cube of them takes: they lie any way round, and are full of holes
    }
  }
  const ways = [[0, 1, 0], ...[0, 1, 2, 3, 4].map(k => [Math.cos(k * 1.2566) * 0.8, 0.6, Math.sin(k * 1.2566) * 0.8])];
  let sum = 0, leaves = 0;
  for (let v = 0; v < p.count; v++) {
    for (const [dx, dy, dz] of ways) {
      let taken = 0;
      for (let s = 1; s <= STEPS; s++) { const i = cube(x[v * 3] + dx * s * SIDE, x[v * 3 + 1] + dy * s * SIDE, x[v * 3 + 2] + dz * s * SIDE); if (i >= 0) taken += thick[i]; }
      light[v] += Math.exp(-taken) / ways.length;
    }
    if (leaf[v]) { sum += light[v]; leaves++; }
  }
  const mean = sum / Math.max(1, leaves);
  const now = new Float32Array(p.count).fill(1);
  const colour = () => {
    for (let v = 0; v < p.count; v++) {
      const off = light[v] - mean, k = Math.max(0.12, 1 + nooks.value * off * (off < 0 ? CROWN_DEEP : leaf[v] ? CROWN_OPEN : 0)), by = k / now[v];
      now[v] = k; color.setXYZ(v, color.getX(v) * by, color.getY(v) * by, color.getZ(v) * by);
    }
    color.needsUpdate = true;
  };
  colour(); nestled.push(colour);
  return geo;
}
const nearLists = new Map(), farLists = new Map();
export const treeCount = {};
export { leafLight };                            // to be turned while the game runs: ardf.plants.leafLight.value
const kinds = new Map([FOREST, THICKET, POLES].map(lod => [lod, new Map()]));      // where the lists of a kind and shape are, without putting its name together for every tree
for (const t of trees) {
  const [kind, shape] = shapeOf(t), lod = t.pole ? POLES : t.cls === 2 ? THICKET : FOREST, shapes = kinds.get(lod);
  let ofKind = shapes.get(kind);
  if (!ofKind) shapes.set(kind, ofKind = new Map());
  let lists = ofKind.get(shape);
  if (!lists) {
    const spec = SPECIES[kind], key = kind + shape + lod.size;
    ofKind.set(shape, lists = { near: [], far: spec.far ? [] : null });
    nearLists.set(key, { spec, shape, lod, list: lists.near });
    if (spec.far) farLists.set(key, { spec, shape, lod, list: lists.far, like: Object.fromEntries(Object.entries(lod.like).map(([level, by]) => [level, by[kind]?.[shape] ?? UNMEASURED])) });
    treeCount[kind + ' ' + shape] ??= 0;
  }
  lists.near.push(t); lists.far?.push(t);
}
for (const shapes of kinds.values()) for (const [kind, ofKind] of shapes) for (const [shape, lists] of ofKind) treeCount[kind + ' ' + shape] += lists.near.length;
for (const { spec, shape, lod, list } of nearLists.values()) {
  spec.stand ??= standFor(spec);
  spec.built ??= {};
  instances(spec.built[shape] ??= ballAbove(nestle(spec.shapes[shape]())), spec.far ? lod.detailed : foliage, list, spec.stand,
    spec.far ? { far: lod.to, exact: true, size: lod.size, shadow: lod.shadow, crowd: true, order: lod === POLES ? ORDER.poles : ORDER.trees } : { far: lod.to + 80, size: lod.size, shadow: true, crowd: true, order: ORDER.trees });
}
// Every far tree in a patch is one draw, whatever its shape: each copy carries the corner and size
// of its own picture in the texture.
{
  const kinds = [...farLists.values()], shapes = [...new Set(kinds.map(f => f.geo = f.spec.built[f.shape]))];
  // How much light the leaves of a shape let through: the mean over its leaf tiles. Bark is told from leaves by its colour, in the shader.
  const letsThrough = new Map(shapes.map(geo => {
    const uv = geo.attributes.uv, leaves = [...geo.index.array].map(i => TILE_THROUGH[Math.floor(uv.getX(i) * 4) + 4 * (2 - Math.floor(uv.getY(i) * 3))]).filter(v => v > 0);
    return [geo, leaves.reduce((sum, v) => sum + v, 0) / Math.max(1, leaves.length)];
  }));
  // What its neighbours leave of the sun for each tree, 0 to 1. A picture takes no shadows, but the shape it stands for has them: so a picture in the shade of others has
  // to be darker than one that stands free, or each tree would dim or brighten as it changes over. It is worked out once a tree.
  // A crown is a pile of discs, LAYER metres thick, as wide and as full of leaves as the shape is there; a ray goes from the middle of each to the sun, through the discs
  // of the tall trees in its way (DENSE: how much of the light a layer of leaves takes). Poles throw little shade, and only near you: they are left out.
  const LAYER = 1.5, DENSE = 0.2, CELL = 10, LONG = 28, WIDE = 6, flat = Math.hypot(SUN_DIR.x, SUN_DIR.z), sunX = SUN_DIR.x / flat, sunZ = SUN_DIR.z / flat, climb = SUN_DIR.y / flat;
  const discs = new Map(shapes.map(geo => {
    const p = geo.attributes.position, uv = geo.attributes.uv, index = geo.index.array, area = new Float64Array(8), out = new Float64Array(8);
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i], index[i + 1], index[i + 2]], mid = (of, get) => (of[get](a) + of[get](b) + of[get](c)) / 3;
      if (!TILE_THROUGH[Math.floor(mid(uv, 'getX') * 4) + 4 * (2 - Math.floor(mid(uv, 'getY') * 3))]) continue;       // bark
      const [ax, ay, az] = [p.getX(a), p.getY(a), p.getZ(a)], [bx, by, bz] = [p.getX(b) - ax, p.getY(b) - ay, p.getZ(b) - az], [cx, cy, cz] = [p.getX(c) - ax, p.getY(c) - ay, p.getZ(c) - az];
      const size = Math.hypot(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx) / 2, n = Math.max(0, Math.min(7, Math.floor(mid(p, 'getY') / LAYER)));
      area[n] += size; out[n] += size * Math.hypot(mid(p, 'getX'), mid(p, 'getZ'));
    }
    const all = area.reduce((sum, v) => sum + v, 0), r = out.map((v, n) => Math.max(0.3, 1.5 * v / (area[n] || 1)));
    return [geo, { share: area.map(v => v / all), r, takes: area.map((v, n) => DENSE * v / (2 * r[n] * LAYER)) }];
  }));
  const tall = new Map(), place = new THREE.Object3D(), cast = new THREE.Color();       // the tall trees, by squares of CELL metres
  for (const { spec, shape, lod, list } of kinds) if (lod !== POLES) for (const t of list) {
    const key = Math.floor(t.x / CELL) * 65536 + Math.floor(t.z / CELL), it = { t, spec, crown: discs.get(spec.built[shape]), y: NaN, wide: 1, high: 1 }, cell = tall.get(key);
    if (cell) cell.push(it); else tall.set(key, [it]);
  }
  const measured = it => { it.spec.stand(it.t, place, cast); it.y = place.position.y; it.wide = (place.scale.x + place.scale.z) / 2; it.high = place.scale.y; return it; };
  const inWay = [], me = { t: null, spec: null, y: 0, wide: 1, high: 1 };
  const sunOn = ({ t, spec, shape }) => {
    me.t = t; me.spec = spec; measured(me); inWay.length = 0;
    const { share } = discs.get(spec.built[shape]);
    for (let i = Math.floor((t.x - WIDE) / CELL), to = Math.floor((t.x + sunX * LONG + WIDE) / CELL); i <= to; i++) for (let k = Math.floor((t.z - WIDE) / CELL), end = Math.floor((t.z + sunZ * LONG + WIDE) / CELL); k <= end; k++) {
      const cell = tall.get(i * 65536 + k);
      if (cell) for (const o of cell) {
        const dx = o.t.x - t.x, dz = o.t.z - t.z, off = dx * sunX + dz * sunZ, aside = Math.abs(dz * sunX - dx * sunZ);
        if (off > 0.5 && off < LONG && aside < WIDE) { if (o.y !== o.y) measured(o); inWay.push(o, me.y + off * climb - o.y, aside / o.wide); }
      }
    }
    let sum = 0;
    for (let n = 0; n < 8; n++) if (share[n]) {
      let taken = 0;
      for (let j = 0; j < inWay.length; j += 3) {
        const { crown: { r, takes }, high } = inWay[j], at = Math.floor((inWay[j + 1] + (n + 0.5) * LAYER * me.high) / (LAYER * high));
        if (at >= 0 && at < 8 && inWay[j + 2] < r[at]) taken += takes[at] * Math.sqrt(1 - (inWay[j + 2] / r[at]) ** 2);
      }
      sum += share[n] * Math.exp(-taken);
    }
    return sum;
  };
  // Only where the shapes' shadows reach is it asked for: a patch of pictures gets it when you come within SHADED metres, for a millisecond or so a frame. Until then its trees have as much sun as the usual.
  const SHADED = 215, waiting = new Set();
  let frame = -1, lookX = NaN, lookZ = NaN, more = true;
  const shadeNear = (renderer, _scene, { position: { x, z } }) => {
    if (frame === renderer.info.render.frame) return;                      // each patch that is drawn asks, one a frame is enough
    frame = renderer.info.render.frame;
    if (!more && Math.abs(x - lookX) + Math.abs(z - lookZ) < 5) return;
    lookX = x; lookZ = z; more = false;
    const since = performance.now();
    for (const p of waiting) {
      if (Math.hypot(Math.max(p.x0 - x, x - p.x1, 0), Math.max(p.z0 - z, z - p.z1, 0)) > SHADED) continue;
      if (performance.now() - since > 1) { more = true; return; }
      p.list.forEach((it, n) => p.lets.setY(n, sunOn(it)));
      p.lets.needsUpdate = true; waiting.delete(p);
    }
  };
  const ownPicture = (card, [usual]) => (mesh, list, { order, x0, x1, z0, z1 }) => {
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, card.attributes[name]);      // `normal` is not read (ROUND), but without one three.js lights a card as the flat board it is
    g.setIndex(card.index);
    const lets = new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(it => [it.own, usual])), 2);
    g.setAttribute('lets', lets);
    waiting.add({ list, lets, x0, x1, z0, z1 }); mesh.onBeforeRender = shadeNear;
    g.setAttribute('turn', new THREE.InstancedBufferAttribute(new Float32Array(order ?? list.length), 1));
    g.setAttribute('box', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(() => [x0, z0, x1, z1])), 4));
    g.boundingSphere = card.boundingSphere;
    mesh.geometry = g;
  };
  // A fir is all cards, with no cones behind them, so it keeps more of them.
  const firs = new Set(Object.values(SPECIES.fir.built ?? {}));
  const thinning = shapes.map(geo => { const thin = thinLeaves(geo); return firs.has(geo) ? share => thin((1 + share) / 2) : thin; });
  const pictures = takePictures(kinds);
  // Taken now, and again when the level has other leaves, or cuts them another way: that goes by the height of the view too, so also when that has changed by a quarter.
  let taken = '';
  const retake = () => {
    const { leaves, calm } = quality.settings, now = `${leaves} ${calm ? 'soft' : Math.round(3 * Math.log2(viewHigh()))}`;
    if (now === taken) return;
    taken = now;
    for (const thin of thinning) thin(leaves);
    pictures.take();
  };
  follow(retake); beforeDrawing.push(retake);
  for (const lod of [FOREST, THICKET, POLES]) {
    const cards = new THREE.MeshLambertMaterial({ map: pictures.map, alphaTest: 0.1 }), ofLod = kinds.filter(f => f.lod === lod);
    // The lower levels leave out far trees (`thin` in quality.js; see instances()): each is all there up to a distance that
    // goes by its `turn`, and gone GROW metres on. The distance is to the box round its patch, as for the count of what is drawn.
    const uThin = { value: new THREE.Vector3() };
    follow(({ thin }) => { const [full, end, least] = thin[lod.thin?.[0]] ?? [Infinity]; if (full < Infinity) uThin.value.set(full, end, least); else uThin.value.set(1e6, 1e6, 0); });
    // For every kind, by its number: where its pictures are in the texture (uPicture: the corner and the size of the first), and in two rows of uLike the five
    // numbers it has at this level, with how far its pictures reach: its colours and what its leaves let through; how far it faces you, metres to a side, metres up, from how many sides.
    const uPicture = { value: [...Array(MOST)].map((_, i) => new THREE.Vector4(...pictures.frames[i]?.at ?? [])) }, uShaded = { value: new THREE.Vector3(...lod.shaded) };
    const uLike = { value: [...Array(MOST)].flatMap((_, i) => { const { half, top, sides } = pictures.frames[i] ?? {}; return [new THREE.Vector4(1, 1, 1, 0), new THREE.Vector4(0, half, top, sides)]; }) };
    lod.alike = level => { for (const f of ofLod) { const n = 2 * kinds.indexOf(f), [red, green, blue, through, faces] = f.like[level]; uLike.value[n].set(red, green, blue, through * letsThrough.get(f.geo)); uLike.value[n + 1].x = faces; } };
    follow(({ alike }) => lod.alike(alike));
    cards.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uThin, uPicture, uLike, uShaded });
      shader.vertexShader = `${FACING}\n${shader.vertexShader}`
        .replace('#include <uv_vertex>', FACE)
        .replace('#include <beginnormal_vertex>', ROUND)
        .replace('#include <color_vertex>', '#include <color_vertex>\n  vColor.rgb *= like.rgb;')
        .replace('#include <begin_vertex>', /* glsl */`
          #include <begin_vertex>
          float upTo = turn < uThin.z ? 1.0e6 : uThin.x + (uThin.y - uThin.x) * (1.0 - turn) / (1.0 - uThin.z);
          float there = clamp((upTo - length(max(max(box.xy - cameraPosition.xz, cameraPosition.xz - box.zw), 0.0))) / ${GROW.toFixed(1)} + 1.0, 0.0, 1.0);
          vFadeD *= floor(there * ${SAMPLES}.0 + 0.5) / ${SAMPLES}.0;              // in the same steps as the change from shape to picture, in dress()
          float up = mix(${LOW.toFixed(1)}, frame.z, position.y);
          vec2 at = across * aside + leaning(up, dressRoot.xz, gustAt(dressRoot.xz), instanceMatrix);
          transformed = vFadeD > 0.0 ? vec3(at.x, up, at.y) : vec3(0.0);`);
      // The pictures are black where nothing is, and so are what the smaller copies of them have mixed in from there: divided by how full
      // a point is, the colour is that of the leaves alone.
      shader.fragmentShader = 'varying vec2 vNext;\n' + shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
        vec4 seen = texture2D(map, vMapUv);
        if (vNext.y > 0.0) seen = mix(seen, texture2D(map, vec2(vNext.x, vMapUv.y)), vNext.y);
        diffuseColor *= vec4(seen.rgb / max(seen.a, 0.01), seen.a);
        float leafy = saturate(diffuseColor.g / max(diffuseColor.r, 0.001) * 5.0 - 5.0);      // for 'through' in dress(): leaves are green, bark is brown or grey`);
    };
    lod.simple = dress(cards, { volume: 'card', canopy: 'low', fadeIn: lod.fade, patch: lod.size, reach: lod.reach, through: 1, key: 'far' });
    const list = ofLod.flatMap(f => f.list.map(t => ({ t, spec: f.spec, shape: f.shape, own: kinds.indexOf(f) }))), card = new THREE.PlaneGeometry(1, 1, 1, 4).translate(0, 0.5, 0);       // in four parts, for it bends with the wind
    // The shader makes it as big as the picture and turns it; for what is in view it counts as big as the biggest of its kind.
    const [half, top] = ['half', 'top'].map(k => Math.max(0, ...ofLod.map(f => pictures.frames[kinds.indexOf(f)][k])));
    card.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (top + LOW) / 2, 0), Math.hypot(half, (top - LOW) / 2));
    const stand = ({ t, spec }, d, tint) => spec.stand(t, d, tint);
    instances(card, lod.simple, list, stand,
      { near: lod.from, far: (lod.far ?? FAR) + lod.size * 0.75, exact: true, size: lod.size, at: it => it.t, receive: false, thin: lod.thin, order: lod === POLES ? ORDER.farPoles : ORDER.farTrees, each: ownPicture(card, lod.shaded) });   // always there: it hides itself where the detailed one shows
  }
}

lap('plants: trees');
// ───────────────────────── Under the trees ─────────────────────────
// What fills a forest at eye level: seedlings and saplings of whatever grows around them, low
// bushes, fallen trunks, stumps and stones. None of it is in your way. It is only drawn near you
// and dissolves away towards the edge of that range, at its full size: it does not pop in, and it
// does not rise out of the ground as you come closer either.
{
  const REACH = 80, fade = [REACH * 0.82, REACH * 0.3];
  const small = dress(leafy(), { volume: true, canopy: 'full', leaves: true, part: true, through: 1, fadeOut: fade, reach: 'under', key: 'small' }), shadow = fadingShadow(treeAtlas, 0.5, fade, 'under');
  const wood = plain(0x7a6a58), cut = plain(0xc9ad82);
  const disc = (radius, turn, at) => { const c = new THREE.CircleGeometry(radius, 7); turn(c); c.translate(...at); return paint(atlasTile(c, 2), cut); };
  const fallen = (length, r) => mergeGeometries([               // lying along x, sawn or snapped at both ends
    stem([-length / 2, r * 0.8, 0], [length / 2, r * 0.8, 0], r, r * 0.75, wood),
    limb([length * 0.1, r, 0], [length * 0.18, r + 0.7, 0.35], 0.05, 0.02, wood), limb([-length * 0.2, r, 0], [-length * 0.15, r + 0.4, -0.6], 0.05, 0.02, wood),
    disc(r, c => c.rotateY(-Math.PI / 2), [-length / 2, r * 0.8, 0]), disc(r * 0.75, c => c.rotateY(Math.PI / 2), [length / 2, r * 0.8, 0]),
  ]);
  const shapes = {
    // drawn at a fifth of the size or less: a spruce up to your chest, a young beech twice your height
    seedling: conifer({ tiers: 4, firstY: 0.4, top: 10.4, spread: 2.7, skirt: [3.3, 3.0], barkSpan: 99, boughs: 3 }),            // each tier hangs over the next, so no bare trunk shows between them
    sapling: (takeCards(22, 0.3, 0.6), apart(9020, 0, 0.97, youngBeech)()),       // the numbers its 22 cards once drew are still taken, for the shapes after it
    bush: mergeGeometries([
      ...[[1.6, 3.6, 0.3], [-1.2, 3.9, 1.1], [-0.3, 3.4, -1.7]].flatMap(to => [       // three stems, each with its own head of leaves
        limb([0, 0, 0], to, 0.09, 0.03, plain(0x6a5d4c)), ...crownCards(7, 4, 3.3, [to[0] * 0.55, to[1] - 0.6, to[2] * 0.55], [2.1, 1.8, 2.1], 1.25, { depth: [0.15, 0.95] })]),
    ]),
    longLog: fallen(6.5, 0.2), shortLog: fallen(3.4, 0.27),
    stump: mergeGeometries([stem([0, 0, 0], [0, 0.55, 0], 0.36, 0.25, wood, { span: 99 }), disc(0.25, c => c.rotateX(-Math.PI / 2), [0, 0.55, 0])]),
    stone: (() => {
      const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, grey = col(0x8a8780), moss = col(0x5f6f3a);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.78 + 0.3 * noise(x * 1.7 + 5, z * 1.7 + y * 1.3 + 9);
        p.setXYZ(i, x * k, y * k * 0.62, z * k);
      }
      g.computeVertexNormals();
      return paint(atlasTile(g, 2), (out, x, y) => out.copy(grey).lerp(moss, Math.max(0, Math.min(0.8, y * 1.6))));
    })(),
  };
  const lists = Object.fromEntries(Object.keys(shapes).map(k => [k, []]));
  const r = mulberry32((seed ^ 0x5eed1e55) >>> 0), CELL = 3, EDGE = HALF + 60, conifers = new Set(['spruce', 'fir', 'larch', 'pine']);
  for (let z = -EDGE; z < EDGE; z += CELL) for (let x = -EDGE; x < EDGE; x += CELL) {
    const it = { x: x + r() * CELL, z: z + r() * CELL, size: r(), turn: r() * 6.283 }, roll = r();
    if (roll > 0.2 || vegClass(it.x, it.z) !== 1 || marshAt(it.x, it.z)) continue;
    const trail = trailEdge(it.x, it.z);
    if (trail < 1.2 || streamDist(it.x, it.z) < 2.4 || foxes.some(f => Math.hypot(f.x - it.x, f.z - it.z) < 2.5) || inBlock(it.x, it.z, 1.2)) continue;
    let room = true;
    eachTreeNear(it.x, it.z, t => { if (Math.hypot(t.x - it.x, t.z - it.z) < 0.9) room = false; });
    if (!room) continue;
    if (roll < 0.1) lists[conifers.has(speciesOf({ x: it.x, z: it.z, cls: 1, sat: 0.5, hue: 0.5 })) ? 'seedling' : 'sapling'].push(it);
    else if (roll < 0.16) lists.bush.push(it);
    else if (roll < 0.172) lists.stump.push(it);
    else if (roll < 0.191) lists.stone.push(it);
    else if (trail > 4) lists[it.size < 0.55 ? 'longLog' : 'shortLog'].push(it);
  }
  const upright = (min, max, sink, buried = 0) => (it, d, tint) => {
    d.position.set(it.x, groundAt(it.x, it.z) - sink - buried * (min + it.size * (max - min)), it.z);
    d.rotation.set((it.size - 0.5) * 0.25, it.turn, (it.turn % 1 - 0.5) * 0.25);
    d.scale.setScalar(min + it.size * (max - min));
    tint.setHSL(0.19 + (it.turn % 1) * 0.11, 0.2, 0.68 + it.size * 0.28);
    return true;
  };
  const slim = place => (it, d, tint) => {           // some broad and some narrow, and not the same from all sides, so that a group is not one plant repeated
    place(it, d, tint);
    d.scale.x *= 0.7 + (it.turn * 3.7) % 1 * 0.3; d.scale.z *= 0.7 + (it.turn * 7.3) % 1 * 0.3;
    return true;
  };
  const lying = length => (it, d, tint) => {         // a trunk lies along the slope under it, and old ones are green with moss
    const k = 0.7 + it.size * 0.7, half = length * k / 2, c = Math.cos(it.turn), s = Math.sin(it.turn);
    const up = groundAt(it.x + c * half, it.z - s * half), down = groundAt(it.x - c * half, it.z + s * half);
    d.position.set(it.x, (up + down) / 2 - 0.04, it.z);
    d.rotation.set(0, it.turn, Math.atan2(up - down, 2 * half), 'YXZ');
    d.scale.set(k, 0.8 + (it.turn % 1) * 0.5, 0.8 + (it.turn % 1) * 0.5);
    tint.setRGB(1, 1, 1).lerp(col(0x9cc46a), (it.turn * 3.7) % 1 * 0.85);
    return true;
  };
  const how = {
    seedling: upright(0.1, 0.3, 0.05), sapling: slim(upright(0.18, 0.4, 0.05)), bush: upright(0.2, 0.42, 0.05),
    stump: upright(0.7, 1.5, 0.08), stone: upright(0.2, 0.65, 0, 0.22), longLog: lying(6.5), shortLog: lying(3.4),
  };
  for (const kind of ['seedling', 'sapling', 'bush']) nestle(shapes[kind]);
  const across = (it, min, max) => min + it.size * (max - min);        // how big it is, as in `how`
  for (const [kind, k, wide] of [['seedling', it => across(it, 0.1, 0.3), 1.6], ['bush', it => across(it, 0.2, 0.42), 1.8]]) standing(lists[kind], (it, put) => put(it.x, it.z, 0.6, 1.6 * wide * k(it), 0.4 * wide * k(it)));
  standing(lists.sapling, (it, put) => put(it.x, it.z, 0.4, 0.5, 0.05));
  standing(lists.stump, (it, put) => { const k = across(it, 0.7, 1.5); put(it.x, it.z, 0.8, 0.6 * k, 0.33 * k); });
  standing(lists.stone, (it, put) => { const k = across(it, 0.2, 0.65); put(it.x, it.z, 0.85, 0.15 + 0.6 * k, 0.85 * k); });
  for (const [kind, long, thick] of [['longLog', 6.5, 0.2], ['shortLog', 3.4, 0.27]]) standing(lists[kind], (it, put) => put(it.x, it.z, 0.8, 0.45, 0, long * (0.7 + it.size * 0.7) / 2, thick * 0.8, it.turn));
  for (const [kind, list] of Object.entries(lists)) instances(shapes[kind], small, list, how[kind], { far: REACH, size: 60, shadow });
}

lap('plants: under the trees');
// ferns: a knee-high rosette of arching fronds, each a bent strip carrying the frond texture
{
  const pos = [], uv = [], shade = [], idx = [];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * 6.283 + (i % 2) * 0.35, c = Math.cos(a), s = Math.sin(a), w = 0.2, o = pos.length / 3;
    for (const [out, up, v, light] of [[0.02, 0.02, 0, 0.5], [0.4, 0.38, 0.55, 0.95], [0.78, 0.24, 1, 1.1]]) {
      pos.push(c * out - s * w, up, s * out + c * w, c * out + s * w, up, s * out - c * w);
      uv.push(0, v, 1, v); shade.push(light, light, light, light, light, light);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => k % 3 === 1 ? 1 : 0), 3));   // lit like the ground
  g.setIndex(idx);
  const fade = [90, 24];
  instances(g, dress(new THREE.MeshLambertMaterial({ map: fernFrond, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }), { canopy: 'full', small: true, smooth: true, fadeOut: fade, reach: 'fern', through: 0.6, key: 'fern' }), ferns, (f, d, tint) => {
    d.position.set(f.x, groundAt(f.x, f.z), f.z); d.rotation.y = f.rot; d.scale.setScalar(f.k * 0.95);
    tint.setHSL(0.24 + (f.k % 0.1) * 0.4, 0.3, 0.62 + (f.rot % 1) * 0.25);
    return true;
  }, { far: fade[0] + fade[1] / 2, size: 40 });
}

// ───────────────────────── Grass and sedge ─────────────────────────
// Two crossed cards per tuft, lit like the ground under them. Near the edge of their range they
// sink into the ground, so there is no line where the grass stops.
const tuftGeo = (() => {
  const a = new THREE.PlaneGeometry(1, 1), b = new THREE.PlaneGeometry(1, 1);
  for (const [card, lean] of [[a, 0.2], [b, -0.26]]) {           // each card leans a little, so a tuft is not two upright walls
    const p = card.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setZ(i, lean);
    card.translate(0, 0.5, 0);
  }
  b.rotateY(Math.PI / 2);
  const g = mergeGeometries([a, b]), n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
})();
// A bush of thicket brush is three tall cards round one middle and two low ones at its foot. Each is
// twisted, its top edge turned against its foot, so that from no side is the whole of it seen edge-on, and leans its own
// way. The low ones are sprays that rise from the middle and lie far out to either side, so that they show leaves from above
// as well, and the shader frays their edges. They are twisted only a little: `dress()` takes out what is seen edge-on, and
// half a card gone leaves a straight cut.
// The bush is lit as a rounded thing: bright on top and towards the sun.
const BRUSH_FOOT = 1.85;         // how far across the low cards may reach, next to the tall ones
const brushGeo = (() => {
  //  turn, twist, width, height, how far its top leans out, its tile, and whether that is turned over
  const cards = [[0.2, 0.5, 1, 1, 0.16, 0, false], [1.3, -0.45, 1, 0.94, -0.2, 1, false], [2.35, 0.4, 1.05, 0.72, 0.24, 0, true], [0.75, 0.22, 1.15, 0.42, 0.5, 2, false], [2.9, -0.22, 1.05, 0.36, 0.52, 2, true]];
  const g = mergeGeometries(cards.map(([turn, twist, wide, high, lean, tile, over]) => {
    const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), p = card.attributes.position, uv = card.attributes.uv, n = card.attributes.normal, [l, b, right, t] = BRUSH_TILES[tile], r = tile === 2 ? (l + right) / 2 : right;      // a low card shows one half of its tile, the other one the other
    for (let k = 0; k < p.count; k++) {
      const up = p.getY(k), x = p.getX(k) * wide, a = turn + twist * (up - 0.5), u = over ? 1 - uv.getX(k) : uv.getX(k);
      uv.setXY(k, l + (r - l) * u, b + (t - b) * uv.getY(k));
      if (tile === 2 && over) uv.setX(k, 1 - uv.getX(k));
      p.setXYZ(k, Math.cos(a) * x - Math.sin(turn) * lean * (up - 0.3), up * high, Math.sin(a) * x + Math.cos(turn) * lean * (up - 0.3));
      const out = new THREE.Vector3(p.getX(k) * 0.9, 0.75, p.getZ(k) * 0.9).normalize();
      n.setXYZ(k, out.x, out.y, out.z);
    }
    return card;
  }));
  return g;
})();
// How tall, how wide and of what green the bush at a place is. Bushes go by clumps a few metres across, from
// waist-high scrub to young trees twice your height; a few shoot up out of their clump. Round a fox they are low (brush.js). (`size`, `hue`: its own numbers.)
function brushAt({ px, pz, size, hue }, tint) {
  const own = (size * 7.31 + hue * 3.17) % 1, kind = noise(px / 13 + 330, pz / 13 + 390);
  const more = (hue - 0.5) * 0.7 + (own > 0.88 ? 0.9 : 0), h = brushHeight(px, pz, more), grown = clumpHeight(px, pz) + more;      // one kept low spreads as wide as if it had grown
  tint.setHSL(0.155 + kind * 0.1 + size * 0.03, 0.24, 0.78 + own * 0.2);
  return { w: Math.min(0.95 + size * 0.65 + grown * 0.4, 2 * (trailEdge(px, pz) + 0.35) / BRUSH_FOOT), h,       // its foot stays off the trails
    lean: 0.05 + own * 0.3 };
}
// A leafy plant of the forest floor is no tuft: three sprays of leaves that slope down and outwards
// from its middle, so from above it is a patch of leaves and from the side a low mound.
const moundGeo = (() => {
  const g = mergeGeometries([0, 1, 2].map(i => new THREE.PlaneGeometry(0.85, 0.85).rotateX(-Math.PI / 2).rotateY(i * 1.1).rotateZ(-0.8).translate(0.2, 0.7, 0).rotateY(i * 2.094 + 0.3)));
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
})();
// Tufts thin out with distance instead of all shrinking together: each one sinks into the ground
// at a distance of its own between `from` and `to`. They lean in the wind, harder as a gust front
// passes over. `patchy` tufts drift between lush and dry with the ground they stand on. Anything
// tall would be seen growing as you came near, so it is given `dissolve` ([distance, band]) and
// fades away at its full height instead. A `low` plant is leaves spread over the ground and not
// blades standing on it: it shrinks away whole, and its leaves are cut out smoothly.
//
// A picture of several tiles (`grid` by `grid` of them) lets one mesh hold tufts of many kinds. Which
// kind a tuft is travels with its colour, in whole fours added to it (`kindOf`): red and green are the
// tiles of its two cards; blue is what the second card does. It stands like the first (0), or lies
// flat, as the plant seen from above: at the height of the flowers (1), among the leaves (2), or on
// the ground (3); 4 more for a kind that keeps its full height for longer. A card that lies flat has
// its own colours and not the tuft's.
const STAND = 0, FLOWERS_UP = 1, LEAVES = 2, ON_GROUND = 3, LATE = 4;
const kindOf = (first, second = first, lies = STAND) => [MEADOW_TILES[first] * 4, MEADOW_TILES[second] * 4, lies * 4];
// How closed in a point of the brush is, by where on its picture it is: a bush is dark at its foot and inside, light at its top. The low sprays lie outside.
const BRUSH_CLOSED = 'vMapUv.y < 0.335 ? 0.3 : 0.75 * (1.0 - smoothstep(0.36, 0.9, vMapUv.y))';
function tuftMaterial(map, from, to, patchy = false, dissolve = undefined, low = false, part = undefined, grid = 1) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide });
  m.userData.tuft = { uFrom: { value: from }, uTo: { value: to }, uWide: { value: 1 }, uGrid: { value: grid } };
  m.onBeforeCompile = shader => {
    shader.uniforms.uClock = clock;
    if (part) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal *= faceDirection;')      // brush is lit alike on both sides of a card
      .replace('#include <alphatest_fragment>', /* glsl */`
        // Its foot ends in tatters and not in a dark line, and so do the ends of the low growth (the lowest third of the picture, BRUSH_TILES, a half of it to a card).
        float rim = vMapUv.y < 0.335 ? min(vMapUv.y, 0.5 - abs(fract(vMapUv.x * 2.0) - 0.5)) : vMapUv.y - 0.34;
        if (rim < 0.25) diffuseColor.a *= smoothstep(-0.02, 0.02, rim - 0.07 - 0.12 * dressNoise(vMapUv * 34.0));
        #include <alphatest_fragment>`);
    Object.assign(shader.uniforms, m.userData.tuft);      // numbers, not text: tufts that differ only in these share a shader
    shader.vertexShader = 'uniform float uClock, uFrom, uTo, uWide, uGrid;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 root = instanceMatrix[3].xyz;
        float from = uFrom, tall = position.y;
        #ifdef USE_INSTANCING_COLOR
          vec3 kind = floor(instanceColor.rgb * 0.25);
          vColor.rgb -= kind * 4.0;
          bool second = abs(position.x) < 0.4;       // the card that stands across the other
          float cell = second ? kind.g : kind.r;
          vMapUv = (vMapUv + vec2(mod(cell, uGrid), uGrid - 1.0 - floor(cell / uGrid))) / uGrid;
          if (kind.b > 3.5) { from *= 2.0; kind.b -= 4.0; }
          if (second && kind.b > 0.5) {
            tall = kind.b < 1.5 ? 0.86 : kind.b < 2.5 ? 0.5 : 0.08;
            transformed = vec3(uv.x - 0.5, tall * (1.0 + (uv.x - uv.y) * 0.3), uv.y - 0.5);
            vColor.rgb = vec3(0.92);
            if (kind.b > 2.5) transformed.xz /= uWide;       // water does not spread because the grass is thinner
          }
        #endif
        float last = mix(from, uTo, fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453));
        ${dissolve ? '' : `transformed${low ? '' : '.y'} *= 1.0 - smoothstep(last - 7.0, last, distance(root, cameraPosition));`}
        transformed.xz *= uWide;
        // Grass quivers all the time, and lies over and shows its pale side where a gust is passing.
        float gust = gustAt(root.xz);
        float quiver = sin(uClock * 1.6 + root.x * 0.31 + root.z * 0.23) * 0.06 + sin(uClock * 3.3 + root.x * 1.1 - root.z * 0.7) * 0.025;
        float lean = (0.02 + gust * ${low ? '0.07' : '0.17'} + quiver * (0.45 + gust * 1.0)) * tall;
        transformed.xz += windIn(instanceMatrix) * lean;
        transformed.y -= lean * lean * 0.6;
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= 1.0 + gust * ${low ? '0.12' : '0.42'} * min(1.0, tall * 1.6);
        #endif
      #endif`);
  };
  return dress(m, { canopy: 'full', small: true, patchy, fadeOut: dissolve, leaves: low || !!part, smooth: true, part, closed: part && BRUSH_CLOSED, through: part ? 0.55 : 0.45, key: 'tuft' + low });
}

// Sedge stands in the marshes all the time; there is not much of it.
instances(tuftGeo, tuftMaterial(sedgeTuft, 150, 170), reeds.filter(r => !midstream(r.x, r.z)), (r, d, tint) => {
  d.position.set(r.x, groundAt(r.x, r.z) - 0.03, r.z); d.rotation.y = r.x * 7.1; d.scale.set(0.8 + r.k * 0.5, 0.7 + r.k * 0.6, 0.8 + r.k * 0.5);
  tint.setHSL(0.17 + (r.k % 0.1) * 0.5, 0.3, 0.62 + (r.x % 1 + 1) % 1 * 0.2);
  return true;
}, { far: 170, size: 80 });

// Grass, the leafy plants of the forest floor, and the brush that fills a thicket are planted
// square by square as you come near and removed when you have left. The brush is what makes a
// thicket slow: head-high and too close together to run between, it has to be pushed through.
const SQUARE = 24, REACH = 50, STEP = 0.38, UNDER_TREES = 0.68;   // a planting point every STEP metres; under trees only this share of them is used
const BRUSH_SLOPE = 0.25;        // how far a bush is slanted to follow the ground
const grassMaterial = tuftMaterial(grassTuft, 13, 50, true), meadowMaterial = tuftMaterial(meadowPlants, 13, 50, true, undefined, false, undefined, MEADOW_GRID);      // under trees; on open land and in marshes
const herbMaterial = tuftMaterial(herbTop, 26, 50, false, undefined, true), brushMaterial = tuftMaterial(brushTuft, 0, 0, false, BRUSH_FADE, false, 'all'), brushShadow = fadingShadow(brushTuft, 0.5, BRUSH_FADE);
// At the lower quality levels these three reach less far and stand thinner, each tuft a little wider.
// A square is planted whole all the same, its tufts in order: first those that every level draws.
const thins = new Set([grassMaterial, meadowMaterial, herbMaterial]);
for (const m of thins) {
  const { uFrom, uTo, uWide } = m.userData.tuft, from = uFrom.value, to = uTo.value;
  follow(({ grass }) => { uFrom.value = from * grass.reach; uTo.value = to * grass.reach; uWide.value = grass.wide; });
}
const fromFewest = [...SHARES].sort((a, b) => a - b), ownShare = t => (t.hue * 977) % 1;
const thinned = list => fromFewest.flatMap((share, i) => list.filter(t => ownShare(t) < share && (!i || ownShare(t) >= fromFewest[i - 1])));
// Grass is the colour of the ground under it, a little darker at the foot and lighter at the tip.
const SHADE_GRASS = MEADOW.clone().lerp(col(0x5a5236), 0.35).multiplyScalar(1.2);
const MARSH_GRASS = MEADOW.clone().lerp(col(0x3f4a33), 0.45).multiplyScalar(1.1), MARSH_STRAW = col(0xb3a566), HAY = col(0xaaa862), PLAIN = col(0xffffff);
const KIND = {
  thin: kindOf('thin'), sward: kindOf('sward'), coarse: kindOf('coarse'), leafy: kindOf('coarse', 'leavesTop', LEAVES), timothy: kindOf('timothy', 'timothy', LATE), bent: kindOf('bent', 'bent', LATE),
  flowers: ['daisy', 'buttercup', 'knapweed'].map(name => kindOf(name, name + 'Top', FLOWERS_UP + LATE)),
  tussock: kindOf('tussock', 'tussock', LATE), rush: kindOf('rush', 'rush', LATE), cotton: kindOf('cotton', 'cotton', LATE), puddle: kindOf('none', 'puddleTop', ON_GROUND + LATE),
};
// What stands at a planting point on open land: its kind, width, height and colour (left in `tint`).
// `t.roll` decides between kinds, `t.size` and `t.hue` vary each one.
function meadowTuft(t) {
  const { px, pz, roll, size, hue } = t, land = meadowAt(px, pz);
  if (t.flower !== undefined) { tint.copy(PLAIN).multiplyScalar(0.84 + size * 0.14); return { kind: KIND.flowers[t.flower], w: 0.5 + size * 0.28, h: 0.34 + hue * 0.14 + land.long * 0.2 - land.mown * 0.12 }; }
  if (roll < land.long * 0.42 + 0.035 * (1 - land.mown)) {       // hay: two kinds of it, each in drifts of its own
    tint.copy(HAY).multiplyScalar(0.84 + size * 0.28);
    return { kind: noise(px / 11 + 5, pz / 11 + 66) + (hue - 0.5) * 0.3 > 0.5 ? KIND.bent : KIND.timothy, w: 0.46 + size * 0.32, h: 0.42 + hue * 0.26 + land.long * 0.16 };
  }
  meadowTint(tint.copy(MEADOW), land).multiplyScalar((1.65 - 0.17 * land.mown) * (0.82 + hue * 0.34));
  const h = (0.18 + land.long * 0.14 + size * 0.2) * (1 - 0.42 * land.mown), rough = noise(px / 6 + 91, pz / 6 + 27);
  if (roll > 0.86 + 0.1 * land.long) return { kind: KIND.leafy, w: 0.62 + size * 0.3, h: h * 0.9 };
  if (rough > 0.56 && land.mown < 0.5) { tint.multiplyScalar(0.88); return { kind: KIND.coarse, w: 0.8 + size * 0.4, h: h * 1.4 }; }       // tufts the cows leave
  return { kind: KIND.sward, w: 0.76 + size * 0.4, h };
}
// A marsh is cushions of grass, with last year's straw on them, and black wet ground between.
const cushionAt = (x, z) => noise(x / 1.5 + 11, z / 1.5 + 5), CUSHION = 0.5;
function marshTuft(t, sx, sz) {
  const { px, pz, roll, size, hue } = t, tawny = tawnyAt(px, pz), cushion = cushionAt(px, pz), drift = noise(px / 12 + 44, pz / 12 + 9);
  if (cushion > CUSHION) {
    if (roll < 0.1 && drift > 0.52) { tint.copy(PLAIN).multiplyScalar(0.95); return { kind: KIND.cotton, w: 0.5 + size * 0.3, h: 0.6 + hue * 0.3 }; }
    if (roll < 0.5 && drift < 0.42) { tint.copy(PLAIN).multiplyScalar(0.8 + hue * 0.25); return { kind: KIND.rush, w: 0.5 + size * 0.3, h: 0.7 + hue * 0.45 }; }
    tint.copy(MARSH_GRASS).multiplyScalar(1.25).lerp(MARSH_STRAW, 0.15 + 0.6 * tawny).multiplyScalar(0.8 + hue * 0.34);
    return { kind: KIND.tussock, w: 0.85 + size * 0.5, h: 0.3 + (cushion - CUSHION) * 1.1 + size * 0.3 };
  }
  if (t.puddle && Math.hypot(sx, sz) < 0.12) { tint.copy(PLAIN).multiplyScalar(0.8); return { kind: KIND.puddle, w: 1.4 + size * 0.8, h: 0.4 + hue * 0.2 }; }
  tint.copy(MARSH_GRASS).multiplyScalar(0.6 + hue * 0.3);
  return { kind: KIND.sward, w: 0.7 + size * 0.4, h: 0.16 + size * 0.26 };
}
const BRUSH = 0.06;             // the share of planting points in a thicket that grow a bush: about one every two metres
const squares = new Map(), dummy = new THREE.Object3D(), tint = new THREE.Color();
// Planting one takes as long as drawing several frames, so it stops for breath (`yield`) after every
// few rows and every few hundred tufts, and gives back the meshes at the end.
function* plantSquare(cx, cz) {
  const r = mulberry32((seed ^ Math.imul(cx + 4096, 73856093) ^ Math.imul(cz + 4096, 19349663)) >>> 0), grass = [], open = [], herbs = [], brush = [];
  let row = 0, column;
  for (let z = cz * SQUARE; z < (cz + 1) * SQUARE; z += STEP) {
   if (row++ % 6 === 5) yield;
   column = 0;
   for (let x = cx * SQUARE; x < (cx + 1) * SQUARE; x += STEP) {
    column++;
    const px = x + r() * STEP, pz = z + r() * STEP, roll = r(), size = r(), hue = r(), keep = r();
    if (Math.abs(px) > HALF + 60 || Math.abs(pz) > HALF + 60) continue;
    const cls = vegClass(px, pz);
    if (cls !== 0 && keep > UNDER_TREES) continue;
    if (cls === 2) {
      if (roll < BRUSH && trailEdge(px, pz) > 0.9 && streamDist(px, pz) > 2.2 && !inBlock(px, pz, 0.8) && toFox(px, pz) > BARE) brush.push({ px, pz, size, hue });
      continue;
    }
    let herb = false;
    if (cls === 1 && roll > (fernNoise(px, pz) ? 0.08 : 0.3)) {                            // grass is thin on the forest floor;
      const carpet = Math.max(0.05, Math.min(0.5, (noise(px / 22 + 60, pz / 22 + 90) - 0.36) * 1.7));
      if (roll > 0.3 + carpet) continue;                                                   // leafy plants grow there in carpets
      herb = true;
    }
    if (trailEdge(px, pz) < 0.15 || streamDist(px, pz) < 1.5 || midstream(px, pz) || inBlock(px, pz, 0.1)) continue;      // nothing grows in the water
    const t = { px, pz, size, hue, roll, tall: marshAt(px, pz), flower: undefined };
    if (t.tall && roll > 0.12 && poolAt(px, pz)) continue;                               // a pool is open water with a few sedges standing in it
    if (herb) { herbs.push(t); continue; }
    if (cls === 1 && !t.tall) { grass.push(t); continue; }
    if (t.tall) {
      const cushion = cushionAt(px, pz);
      t.puddle = cushion < 0.42 && hue < 0.6 && row % 6 === 3 && column % 6 === 3;       // so far apart that no two overlap, and enough of them left out that they stand in no rows
      if (cushion <= CUSHION && roll < 0.5 && !t.puddle) continue;
    }
    // Flowers come in drifts, mostly of one colour.
    if (!t.tall && roll > 0.85 && noise(px / 8 + 40, pz / 8 + 12) > 0.57) open.push({ ...t, flower: Math.max(0, Math.min(2, Math.floor((noise(px / 33 + 7, pz / 33 + 3) + (hue - 0.5) * 0.4 - 0.3) * 6))) });
    open.push(t);
   }
  }
  if (open.length) { for (const t of grass) open.push({ ...t, thin: true }); grass.length = 0; }       // one mesh for all of it
  const meshes = [];
  for (const [list, material] of [[grass, grassMaterial], [open, meadowMaterial], [herbs, herbMaterial], [brush, brushMaterial]]) {
    if (!list.length) continue;
    const thin = thins.has(material);
    const mesh = new THREE.InstancedMesh(list === herbs ? moundGeo : list === brush ? brushGeo : tuftGeo, material, list.length);
    const order = thin ? thinned(list) : list;
    for (let n = 0; n < order.length; n++) {
      if (n % 400 === 0) yield;
      const t = order[n];
      let w, h, kind = null, lean = 0;
      // It stands upright, but its foot lies along the slope: on a level foot, half of it would be in the hill and half in the air.
      const y = groundAt(t.px, t.pz), step = list === brush ? 0.9 : 0.3, slope = (x, z) => Math.max(-1.2, Math.min(1.2, (groundAt(x, z) - y) / step)), across = slope(t.px + step, t.pz), along = slope(t.px, t.pz + step);
      let sx = across, sz = along, sink = 0.02;
      if (list === brush) {                        // leaves drawn out along a steep slope look combed: a bush follows it only so far, and stands deeper instead, its top where it was
        ({ w, h, lean } = brushAt(t, tint));
        const steep = Math.hypot(sx, sz);
        if (steep > BRUSH_SLOPE) { sx *= BRUSH_SLOPE / steep; sz *= BRUSH_SLOPE / steep; sink += (steep - BRUSH_SLOPE) * w * 0.6; h += sink; }
      }
      else if (list === herbs) { w = 0.5 + t.size * 0.4; h = 0.14 + t.size * 0.16; tint.setHSL(0.19 + t.hue * 0.1, 0.2, 0.56 + t.size * 0.3); }
      else {
        if (list === grass || t.thin) { kind = KIND.thin; w = 0.4 + t.size * 0.4; h = 0.12 + t.size * 0.14; tint.copy(SHADE_GRASS).multiplyScalar(0.88 + t.hue * 0.24); }        // the canopy's shade does the rest
        else ({ kind, w, h } = t.tall ? marshTuft(t, sx, sz) : meadowTuft(t));
        if (list === open && !t.thin) w *= Math.sqrt(1 + sx * sx + sz * sz);       // there is more ground to cover on a slope than the planting points, laid out on the level, allow for
        if (list === open) { tint.r += kind[0]; tint.g += kind[1]; tint.b += kind[2]; }
      }
      dummy.position.set(t.px, y - sink, t.pz); dummy.rotation.set(0, t.hue * 6.283, 0); dummy.scale.set(w, h, w);
      dummy.updateMatrix();
      const e = dummy.matrix.elements;
      e[1] = sx * e[0] + sz * e[2]; e[9] = sx * e[8] + sz * e[10];
      if (list === brush) { const way = t.size * 6.283; e[4] = Math.cos(way) * lean * h; e[6] = Math.sin(way) * lean * h; }       // it leans, its foot staying where it is
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, tint);
    }
    yield;
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    if (list === brush) {           // three.js's ball round the bushes is loose, and looser the taller they are: a closer one, or squares are drawn that nobody sees
      const { center } = mesh.boundingSphere, e = mesh.instanceMatrix.array, box = new THREE.Box3(), at = new THREE.Vector3();
      const middle = i => at.set(e[i + 12], e[i + 13] + e[i + 5] / 2, e[i + 14]);
      for (let i = 0; i < e.length; i += 16) box.expandByPoint(middle(i));
      box.getCenter(center);
      mesh.boundingSphere.radius = 0;
      for (let i = 0; i < e.length; i += 16) {
        const w = Math.hypot(e[i], e[i + 2]), wide = Math.max(w * 0.9, w * 0.6 + Math.hypot(e[i + 4], e[i + 6]));       // to the leaves of its foot, or of its leaning top
        mesh.boundingSphere.radius = Math.max(mesh.boundingSphere.radius, middle(i).distanceTo(center) + Math.hypot(wide, e[i + 5] / 2));
      }
    }
    if (list === brush) { mesh.castShadow = true; mesh.customDepthMaterial = brushShadow; }      // head-high, so it shades the ground and its neighbours
    if (thin) mesh.userData.drawn = Object.fromEntries(SHARES.map(share => [share, list.filter(t => ownShare(t) < share).length]));
    meshes.push(mesh);
  }
  return meshes;
}
// A square is wanted from the moment any of it could show. It is started EARLY metres before that, and
// planted a little in every frame; only one that is wanted and not ready (you have just been put here,
// or run very fast) is finished at once, two of them a frame at most. Says whether it did anything.
const EARLY = 5, WANTED = REACH + SQUARE * 0.75, underway = new Map();
const finished = (key, work) => {
  underway.delete(key);
  for (const mesh of work.value) scene.add(mesh);
  squares.set(key, work.value);
};
export function updateGrass(x, z) {
  const { grass } = quality.settings;
  const cx0 = Math.floor(x / SQUARE), cz0 = Math.floor(z / SQUARE), n = Math.ceil(REACH / SQUARE) + 1;
  let planted = 0, next = null, nearest = Infinity;
  for (let dz = -n; dz <= n && planted < 2; dz++) for (let dx = -n; dx <= n && planted < 2; dx++) {
    const cx = cx0 + dx, cz = cz0 + dz, key = cx + ',' + cz, far = Math.hypot((cx + 0.5) * SQUARE - x, (cz + 0.5) * SQUARE - z);
    if (far > WANTED + EARLY || squares.has(key)) continue;
    if (far > WANTED) { if (far < nearest) { nearest = far; next = [key, cx, cz]; } continue; }
    const work = underway.get(key) ?? plantSquare(cx, cz);
    let step;
    do step = work.next(); while (!step.done);
    finished(key, step);
    planted++;
  }
  if (!planted && next) {
    const [key, cx, cz] = next;
    if (!underway.has(key)) underway.set(key, plantSquare(cx, cz));
    const step = underway.get(key).next();
    if (step.done) finished(key, step);
  }
  for (const [key, meshes] of squares) {
    const [cx, cz] = key.split(',').map(Number), far = Math.hypot((cx + 0.5) * SQUARE - x, (cz + 0.5) * SQUARE - z);
    for (const mesh of meshes) {
      if (mesh.userData.drawn) {
        mesh.count = mesh.userData.drawn[grass.share];
        mesh.visible = far < REACH * grass.reach + SQUARE * 0.75;
      } else {                                       // brush
        mesh.visible = far < BRUSH_FADE[0] + BRUSH_FADE[1] / 2 + SQUARE * 0.75;
        mesh.castShadow = shadowShows(mesh.boundingSphere);
      }
    }
    if (far < REACH + SQUARE * 2.5) continue;
    for (const mesh of meshes) { scene.remove(mesh); mesh.dispose(); }
    squares.delete(key);
  }
  for (const key of underway.keys()) {                // started, and then you turned away
    const [cx, cz] = key.split(',').map(Number);
    if (Math.hypot((cx + 0.5) * SQUARE - x, (cz + 0.5) * SQUARE - z) > REACH + SQUARE * 2.5) underway.delete(key);
  }
  return planted > 0 || !!next;
}

// The grass is only planted once the game is running: ask for its shaders now.
{
  const planted = [[tuftGeo, grassMaterial], [tuftGeo, meadowMaterial], [moundGeo, herbMaterial], [brushGeo, brushMaterial]].map(([geo, material]) => {
    const one = new THREE.InstancedMesh(geo, material, 1);
    one.setColorAt(0, tint);
    if (material === brushMaterial) { one.castShadow = true; one.customDepthMaterial = brushShadow; }
    return one;
  });
  warmUp(planted);
  warmShadows(planted);
}

import { lap } from '../config.js';
lap('plants');
