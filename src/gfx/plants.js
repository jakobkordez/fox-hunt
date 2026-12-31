// Everything that grows: fourteen kinds of tree and shrub, most in several shapes, each with a detailed
// and a simple version; ferns, marsh sedge, and the grass that is planted around you as you move.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF, MENU, MENU_VIEW, MENU_FOXES, seed, mulberry32, noise } from '../config.js';
import { groundAt, vegClass, marshAt, fernNoise, speciesOf, shapeOf, trailEdge, streamDist, midstream, trees, eachTreeNear, foxes, ferns, reeds, inBlock, poolAt } from '../world.js';
import { own, stanceOf, CONIFERS, GROWTH, PATCH, POLE_PATCH, SUNK } from '../woods.js';
import { scene, ORDER, SAMPLES, clock, renderer, camera, drawn, beforeDrawing, warmUp, warmShadows, canAsk, shadowShows, pictureMaterial, cutAfar, SUN_DIR, ATLAS_ROWS, BARK_TILES, tileAt } from './stage.js';
import { treeAtlas, barkRelief, carveBark, atlasTile, BOUGH_FOOT, BOUGH_CUT, SPRAYS, SPRAY_CARDS, DEAD_TWIG, BOUGHS, KITE, GABLE, CLUMP, grassTuft, meadowPlants, MEADOW_TILES, MEADOW_GRID, sedgeTuft, herbTop, brushTuft, BRUSH_TILES, fernFrond } from './textures.js';
import { instances, GROW } from './instancing.js';
import { standing } from './contact.js';
import { nooks, onNooks } from './nooks.js';
import { dress, leafLight, relief, TILE_THROUGH, fadingShadow, MEADOW, meadowAt, meadowTint, tawnyAt } from './shading.js';
import { follow, quality, SHARES } from './quality.js';
import { breathe } from '../breathe.js';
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
// A round stem that bends: through `points` from its foot to its tip, as thick at each as `radii` says. Its bark goes on from bend to bend, a tile once
// every `span` metres, turned over each time so the joins match. `twist`: by how many radians a metre it is wrung, bark and all. `flutes`: { many, deep, upTo }: ridges and hollows that run up it, so deep at its foot, as a share of its radius, and gone `upTo` metres along it.
export function tube(points, radii, shade, { tile = shade.tile ?? 2, span = 2, sides = 6, twist = 0, flutes = null } = {}) {
  const at = points.map(p => new THREE.Vector3(...p)), rings = [], p = [], n = [], uv = [], hollow = [], index = [];
  let long = 0;
  for (let i = 0; i + 1 < at.length; i++) {        // a ring at every point, and one wherever the tile is turned over
    const len = at[i].distanceTo(at[i + 1]), way = (k, f) => rings.push({ i, f, along: k });
    way(long, 0);
    for (let k = (Math.floor(long / span + 1e-4) + 1) * span; k < long + len - 1e-3; k += span) way(k, (k - long) / len);
    long += len;
    if (i + 2 === at.length) way(long, 1);
  }
  const ways = at.map((v, i) => new THREE.Vector3().subVectors(at[Math.min(i + 1, at.length - 1)], at[Math.max(i - 1, 0)]).normalize());
  const side = new THREE.Vector3(Math.abs(ways[0].x) > 0.9 ? 0 : 1, 0, Math.abs(ways[0].x) > 0.9 ? 1 : 0), other = new THREE.Vector3(), way = new THREE.Vector3(), middle = new THREE.Vector3();
  rings.forEach(({ i, f, along }, ring) => {
    way.lerpVectors(ways[i], ways[i + 1], f).normalize(); middle.lerpVectors(at[i], at[i + 1], f);
    side.addScaledVector(way, -side.dot(way)).normalize(); other.crossVectors(way, side);       // carried on from ring to ring, so the bark does not twist
    const r = radii[i] + (radii[i + 1] - radii[i]) * f, turn = along / span % 2, v = turn > 1 ? 2 - turn : turn;
    for (let k = 0; k <= sides; k++) {
      const a = k / sides * 6.283185 + twist * along, c = Math.cos(a), s = Math.sin(a), out = [0, 1, 2].map(j => side.getComponent(j) * c + other.getComponent(j) * s);
      const [wave, slope] = flutes ? fluted(k / sides * 6.283185, along, flutes) : [0, 0], q = r * (1 + wave);
      p.push(middle.x + out[0] * q, middle.y + out[1] * q, middle.z + out[2] * q); uv.push(k / sides, v); hollow.push(Math.max(0.2, 1 + (wave < 0 ? 3.2 : 0.5) * wave));
      n.push(...(flutes ? unit(out.map((o, j) => o + slope * (side.getComponent(j) * s - other.getComponent(j) * c))) : out));
      if (ring && k < sides) { const b = ring * (sides + 1) + k, a = b - sides - 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.setIndex(index);
  paint(atlasTile(g, tile), shade);
  if (flutes) { const c = g.attributes.color; hollow.forEach((k, i) => c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)); }       // the hollows are in the shade of the ridges
  return g;
}
// How far a fluted stem stands out or in at the angle `a` round it, as a share of its radius, and how that changes with `a`: `many` broad ridges, no two alike, with narrow clefts between them. A stem needs four sides to a ridge, or they are not seen.
function fluted(a, along, { many, deep, upTo }) {
  const k = deep * Math.max(0, 1 - along / upTo), b = many - 1, c = Math.cos(many * a);
  return [k * (0.7 * (1 - (1 - c) ** 2 / 2) + 0.3 * Math.cos(b * a + 1.7)), -k * (0.7 * (1 - c) * many * Math.sin(many * a) + 0.3 * b * Math.sin(b * a + 1.7))];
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
const limb = (from, to, r0, r1, shade, sides = 5) => stem(from, to, r0, r1, shade, { span: 99, sides });
const SMOOTH = 3, PLATES = 10;                    // the tiles with the other two kinds of bark
const barked = (tile, shade) => Object.assign(shade, { tile });
const plain = (hex, tile) => { const k = col(hex); return barked(tile, out => out.copy(k)); };

// ── Conifers ──
// They are built of `wood` and of cards: bent pieces with the outline of what is painted on them, eight triangles at most. A builder hands the cards over in the order in which the lower quality
// levels need them, each as [rank, card], the lowest rank first; `kept` is the share of them that is left where a broadleaf keeps `share` (see thinLeaves()).
const needleTree = (wood, cards, kept) => {
  const geo = mergeGeometries([...wood, ...cards.sort((a, b) => a[0] - b[0]).map(c => c[1])]);
  geo.userData.kept = kept;
  return geo;
};
const mix = (a, b, f) => a + (b - a) * f, wild = by => (rnd() - 0.5) * 2 * by;      // `wild`: up to so much more or less
// A place on a bent line of points, by its height.
const atHeight = (line, y) => { let i = 1; while (i < line.length - 1 && line[i][1] < y) i++; const p = line[i - 1], q = line[i], f = Math.max(0, Math.min(1, (y - p[1]) / (q[1] - p[1]))); return p.map((v, k) => v + (q[k] - v) * f); };
// A trunk of a conifer, or of a dead tree: along `line` from the ground up, `r` thick at the foot and thin at the top. It widens into the ground, more on some sides than on others, as
// roots do, and goes on below it for the lower side on a slope.
function needleTrunk(line, r, shade, { sides = 7, span = 3, tip = 0.02, flare = 0.55, slim = 0.8, foot = 1.35 } = {}) {
  const high = line.at(-1)[1], [, ...up] = line, thick = y => tip + (r - tip) * Math.pow(Math.max(0, 1 - y / high), slim), lobes = rnd() * 6.283;
  const g = tube([[0, -1.3, 0], [0, 0.12, 0], [0, 0.8, 0], ...up], [r * foot * 1.8, r * foot, thick(0.8), ...up.map(p => thick(p[1]))], shade, { sides, span }), p = g.attributes.position;
  for (let v = 0; v < p.count; v++) {
    const y = p.getY(v), x = p.getX(v), z = p.getZ(v);
    if (y < 0.5) { const k = 1 + flare * Math.max(0, Math.sin(Math.atan2(z, x) * 3 + lobes)); p.setX(v, x * k); p.setZ(v, z * k); }
  }
  return g;
}
// A thin stem has only `share` of its bark's tile round it, there and back, or the bark would be drawn out into long lines.
function halfTile(g, sides, share = 0.22) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const tile = Math.floor(uv.getX(i) * 4), k = i % (sides + 1) / sides; uv.setX(i, (tile + 0.05 + share * (1 - Math.abs(2 * k - 1))) / 4); }
  return g;
}
// A card of one tile: `corners` are [place, [u, v] in the tile, how light], `faces` three of them for each triangle, and out(x, y, z) says which way the crown faces at a place. The light falls
// on it half as on the card, half as on the crown.
function card(tile, corners, faces, out, tint = [1, 1, 1]) {
  const g = new THREE.BufferGeometry(), p = corners.flatMap(c => c[0]);
  for (const [name, list, size] of [['position', p, 3], ['uv', corners.flatMap(c => c[1]), 2], ['color', corners.flatMap(c => tint.map(k => k * c[2])), 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.setIndex(faces); g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let v = 0; v < n.count; v++) {
    const o = out(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]), own = [n.getX(v), n.getY(v), n.getZ(v)], way = (own[0] * o[0] + own[1] * o[1] + own[2] * o[2] < 0 ? -1 : 1) * 0.6, m = own.map((q, k) => q * way + o[k]), l = Math.hypot(...m) || 1;
    n.setXYZ(v, m[0] / l, m[1] / l, m[2] / l);
  }
  return atlasTile(g, tile);
}
// The outlines (see KITE in textures.js), as lists of corners. The kite of a bough, [across (-1 to 1), along (0 to 1)]: folded along its middle and bent where it is widest; flat: only two triangles, bent across.
const FLAT_KITE = [[0, 0], [-1, KITE], [1, KITE], [0, 1]], BOUGH_KITE = [[0, 0], [-1, KITE], [0, KITE], [1, KITE], [0, 1]];
const kite = (tile, outline, at, pic, out, shade, tint) => card(tile, outline.map(([x, v]) => [at(x, v), pic(x, v), shade(x, v)]), outline === FLAT_KITE ? [0, 1, 2, 1, 3, 2] : [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3], out, tint);
// What hangs, or stands up, with a gable: [across (0 to 1), how far from the straight edge (0 to 1)]. `bent` has a middle to its straight edge too.
const GABLED = [[0, 0], [1, 0], [1, GABLE], [0.5, 1], [0, GABLE]], BENT_GABLED = [...GABLED, [0.5, 0]];
const gabled = (tile, bent, at, pic, out, shade, tint) => card(tile, (bent ? BENT_GABLED : GABLED).map(([u, v]) => [at(u, v), pic(u, v), shade(u, v)]), bent ? [0, 4, 5, 4, 3, 5, 5, 3, 2, 5, 2, 1] : [0, 4, 1, 4, 3, 2, 4, 2, 1], out, tint);
// A card of `along` pieces, one behind the other: at(u, v) is where its point u (0 or 1 across) v (0 at the wood, 1 at the far end) lies, pic(u, v) which point of the tile is there, shade(u, v) how light it is.
function sheet(tile, along, at, pic, out, shade, tint) {
  const corners = [], faces = [];
  for (let j = 0; j <= along; j++) for (const u of [0, 1]) { const v = j / along; corners.push([at(u, v), pic(u, v), shade(u, v)]); if (j && u) { const b = 2 * j; faces.push(b - 2, b - 1, b, b - 1, b + 1, b); } }
  return card(tile, corners, faces, out, tint);
}
const fromStem = up => (x, y, z) => { const l = Math.hypot(x, z) || 1; return [x / l * 0.6, up, z / l * 0.6]; };        // out from the stem, and up
// The middle line of a bough: from `foot` the way `a` points, `len` long, its first half climbing by `first` (radians), its second by `then`; `bend` swings its end to one side.
// Gives the place at v (0 to 1) along it, `aside` metres to its side and `up` above it.
const boughLine = (foot, a, len, first, then, bend = 0) => {
  const c = Math.cos(a), s = Math.sin(a);
  return (v, aside = 0, up = 0) => {
    const f = Math.min(v, 0.5) * len, g = Math.max(0, v - 0.5) * len, r = f * Math.cos(first) + g * Math.cos(then), q = aside + bend * len * v * v;
    return [foot[0] + r * c - q * s, foot[1] + f * Math.sin(first) + g * Math.sin(then) + up, foot[2] + r * s + q * c];
  };
};
// One of the boughs of tile [8] along such a line, a kite folded along its middle: one side hangs, `hang` metres down for each across, the other stands up from the wood, up to `level`, or the fold would be a ruled line
// to eyes at its height. So you see much of it from the side too, and not only from above. It twists a little towards its end, so that no eye finds all of it edge-on.
// `big` takes the long picture, for boughs over a metre: so twigs are as thick on all.
function needleBough(line, wide, { hang = 1, level = 0.6, light = 1, tint, up = 0.75, big = false }) {
  const [l, r, t, b] = BOUGHS[big ? 0 : rnd() < 0.5 ? 1 : 2], over = rnd() < 0.5 ? -1 : 1, down = rnd() < 0.5 ? -1 : 1, drop = hang * (0.8 + rnd() * 0.4), other = -level * (0.5 + rnd() * 0.5), twist = wild(0.5);
  return kite(8, BOUGH_KITE, (x, v) => { const falls = x * down > 0 ? drop : other, k = Math.abs(x) * wide / 2 / Math.hypot(1, falls), c = Math.cos(twist * v), s = Math.sin(twist * v), out = Math.sign(x) * k; return line(v, out * c + k * falls * s, out * s - k * falls * c); },
    (x, v) => [(l + r) / 2 + x * over * (r - l) / 2, 1 - mix(t, b, v)], fromStem(up), (x, v) => light * (0.6 + 0.42 * v + 0.14 * Math.abs(x)), tint);
}
// The same of two triangles only, flat, turned about its wood by `roll`: its edge is that of its twigs, all round, and some of a tree's are broad to you wherever you stand.
const spray = (line, wide, roll, light, tint, big = false) => {
  const [l, r, t, b] = BOUGHS[big ? 0 : rnd() < 0.5 ? 1 : 2], c = Math.cos(roll) * wide / 2, s = Math.sin(roll) * wide / 2;
  return kite(8, FLAT_KITE, (x, v) => line(v, x * c, x * s), (x, v) => [(l + r) / 2 + x * (r - l) / 2, 1 - mix(t, b, v)], fromStem(0.6), (x, v) => light * (0.66 + 0.4 * v), tint);
};
// The same bough from the side, tile [0]: its twigs hang down, the longest `deep` metres, and a fringe of short ones stands up from the wood, across the fold of the card above.
const HANGS = 0.79;                              // the share of tile [0] that has it
const hanging = over => (u, v) => [over ? 1 - u : u, 1 - v * HANGS];
function curtain(line, deep, light, tint) {
  const lean = wild(0.45);
  return gabled(0, true, (u, v) => { const d = (v - 0.1) * deep; return line(mix(0.05, 1.02, u), lean * d, -d); }, hanging(false), fromStem(0.35), (u, v) => light * (0.66 + 0.26 * u + 0.12 * v), tint);
}
// What closes a crown to eyes that see it from the side: the twigs that hang from the middle of a bough, seen along the bough. It is the picture above, hung across the bough at the share `v0` of the way along it,
// `wide` metres across and `deep` down, arched, with both ends lower and nearer to the trunk than its middle, so that it goes in under the bough and has no level edge.
function drape(at, len, v0, wide, deep, light, tint, bent = true) {
  const lean = 0.1 + rnd() * 0.35, arch = wide * (0.2 + rnd() * 0.16), back = wide * (0.1 + rnd() * 0.15), slant = wild(0.12) * wide;
  return gabled(0, bent, (u, v) => { const end = Math.abs(2 * u - 1); return at(v0 + (v * deep * lean - end * back) / len, (u - 0.5) * wide, (0.1 - v) * deep - end * arch + (u - 0.5) * slant); }, hanging(rnd() < 0.5), fromStem(0.35), (u, v) => light * (0.72 + 0.34 * v), tint);
}
// What hides the trunk within the crown: `many` twigs that hang close before it from `from` to `to`, each a flat kite on another side of it, a little aslant. (Folded round the trunk they had the fold for an edge, a ruled line,
// and curtains there had a level one on top.) `thick` is how thick the trunk is at its foot, `size` how large they are, and `tile` whose twigs they are.
const inside = (line, from, to, many, thick, size, light, tint, tile = 8) => [...Array(many)].map((_, i) => {
  const f = (i + 0.5 + wild(0.35)) / many, len = size * mix(1.9, 0.9, f) * (0.85 + rnd() * 0.3), a = i * 2.4 + wild(0.5), out = 0.05 + thick * (1 - f), lean = wild(0.5), [l, r, t, b] = BOUGHS[len > 0.9 ? 0 : 1 + i % 2];
  const at = boughLine(atHeight(line, Math.min(to, mix(from, to, f) + len * 0.4)), a, len, -1.42, -1.2), c = Math.cos(a) * out, s = Math.sin(a) * out;
  return [(i * 0.618034 + 0.35) % 1, kite(tile, FLAT_KITE, (x, v) => { const p = at(v, x * len * 0.36 + (v - 0.4) * lean); return [p[0] + c, p[1], p[2] + s]; }, (x, v) => tile === 8 ? [(l + r) / 2 + x * (r - l) / 2, 1 - mix(t, b, v)] : [v, 0.5 + x / 2], fromStem(0.4), (x, v) => light * (0.86 + 0.2 * v), tint)];
});
// A dead branch, the lowest part of tile [0]: thin, forked, drooping. As a picture of leaves it parts at the camera like them, so that none is a beam across the view.
const DEAD = [0.8, 0.79, 0.77];
function deadBranch(from, a, len, sag, along = 1) {
  const line = boughLine(from, a, len, sag, sag - 0.35, wild(0.12)), roll = wild(0.8), high = len * 0.17, part = 0.6 + rnd() * 0.4, over = rnd() < 0.5;
  return sheet(0, along, (u, v) => line(v, (u - 0.5) * high * Math.sin(roll), (u - 0.5) * high * Math.cos(roll)), (u, v) => [1 - part + part * v, (over ? u : 1 - u) * (DEAD_TWIG - 0.015)], fromStem(0.6), () => 1, DEAD);
}
// The top of a spruce: the leading shoot, one thin twig that stands up `high` metres from the end of the stem, and under it `whorls` of three short boughs that climb.
function crest(line, high, tint, whorls = 3) {
  const [x, y, z] = line.at(-1), cards = [0, 1].map(k => {
    const a = k * 1.571 + 0.4, c = Math.cos(a) * 0.05, s = Math.sin(a) * 0.05, [l, r] = BOUGHS[0];
    return [-1, sheet(8, 1, (u, v) => [x + (2 * u - 1) * c, y - 0.12 + v * (high + 0.12), z + (2 * u - 1) * s], (u, v) => [(l + r) / 2 + (u - 0.5) * 0.09, 0.2 - 0.2 * v], fromStem(0.7), () => 1.05, tint)];
  });
  for (let w = 0; w < whorls; w++) for (let b = 0; b < 3; b++) {
    const len = (0.24 + 0.17 * w) * (1 + wild(0.22)), rise = 0.95 - 0.24 * w + wild(0.12);
    cards.push([-1, spray(boughLine(atHeight(line, y - 0.06 - 0.3 * w - 0.03 * w * w + wild(0.05)), w * 1.1 + b * 2.094 + wild(0.3), len, rise, rise + 0.12), len, wild(1), 1.04 + wild(0.06), tint)]);
  }
  return cards;
}

// Spruce. Whorls of boughs all the way up, closer towards the top, none like the next. Only in the top fifth do they climb; in the middle they leave the stem level, and below they hang
// and lift their tips. What makes it dark and closed from afar is not the boughs, which you see nearly from the side, but the twigs that hang under them like curtains into the whorl below:
// under each bough some hang across it (drape()), at a different distance from the stem each, and show where it comes towards you, or goes away from you. In the open it keeps its boughs to the ground; in the crowd the lower
// ones die off and leave a bare trunk with dead branches on it; an old one is broad, ragged, with gaps.
// `reach` is how far the longest boughs go, `whorls` how many there are and `per` how many boughs to one, `veil` that every so manieth also has a curtain along it, `close` how many twigs hang before the trunk (inside()), `ragged` how unlike the boughs are, `gaps` how many are missing.
const spruceBark = plain(0x6e6b65, PLATES), spruceTint = [1.46, 1.42, 1.33];
const spruceRise = (h, hang) => h < 0.8 ? mix(-0.5 * hang, -0.04, h / 0.8) : mix(-0.04, 0.72, (h - 0.8) / 0.2);
function spruceTree({ line, girth, from, reach, whorls, per, ragged = 0.2, gaps = 0.05, dead = 0, deadFrom = 1.4, hang = 1, tint = spruceTint, power = 0.85, close = 12, veil = 5 }) {
  const top = line.at(-1)[1], cards = crest(line, 0.62, tint), wood = [needleTrunk(line, girth, spruceBark)], head = top - 0.95;
  for (let i = 0, n = 0; i < whorls; i++) {
    const h = 1 - Math.pow(1 - i / (whorls - 1), 1.3), y0 = mix(from, head, h), low = 1 - h, r = reach * Math.pow(low, power) * (1 - 0.14 * Math.max(0, low - 0.8) / 0.2) + 0.5 * (1 - low * 0.6), many = Math.max(3, Math.round(per * (0.62 + 0.38 * low))), turn = i * 2.1 + wild(0.4);
    for (let b = 0; b < many; b++, n++) {
      const y = y0 + wild(0.16) * (0.4 + low), len = r * (1 + wild(ragged)) * (rnd() < 0.12 ? 1.16 : 1), a = turn + (b + wild(0.28)) / many * 6.283, light = 0.94 + 0.1 * h + wild(0.09), missing = rnd() < gaps, rise = spruceRise(h, hang) + wild(0.12);
      if (missing) continue;
      const at = boughLine(atHeight(line, y), a, len, rise, rise + mix(0.45, 0.06, Math.min(1, h * 1.2)) + wild(0.12), wild(0.14)), rank = (n * 0.618034) % 1;
      cards.push([rank, len < 0.62 || n % 5 < 2 ? spray(at, len * 1.1, (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.5), light, tint, len > 0.9) : needleBough(at, len * (0.96 + rnd() * 0.18), { hang: mix(1.4, 0.9, h), big: len > 0.9, light, tint })]);
      if (len > 0.45) cards.push([(rank + 0.35) % 1, drape(at, len, 0.26 + rnd() * 0.34, 0.16 + len * (0.62 + rnd() * 0.22), (0.38 + 0.3 * len) * hang ** 0.5 * (0.85 + rnd() * 0.35), light * 0.94, tint)]);
      if (len > 1 && n % veil === 0) cards.push([rank + 0.15, curtain(at, (0.32 + 0.3 * len) * hang ** 0.5 * (0.85 + rnd() * 0.4), light * 0.94, tint)]);
    }
  }
  cards.push(...inside(line, from + 0.1, top - 0.6, close, girth, 1.08, 0.8, tint));
  for (let i = 0; i < dead; i++) cards.push([-2, deadBranch(atHeight(line, mix(deadFrom, from + 0.3, (i + rnd()) / dead)), i * 2.4 + wild(0.5), 0.7 + rnd() * 0.75, -0.1 - rnd() * 0.35, i % 2 + 1)]);
  return needleTree(wood, cards, share => 0.3 + 0.7 * share);
}
const spruce = {
  open:   apart(9101, 283, 1, () => spruceTree({ line: [[0, 0, 0], [0.04, 5, -0.03], [0, 10.1, 0]], girth: 0.17, from: 0.75, reach: 2.1, whorls: 17, per: 4.4, ragged: 0.28, hang: 0.7, power: 0.86, close: 66 })),
  forest: apart(9102, 269, 1, () => spruceTree({ line: [[0, 0, 0], [-0.04, 5.2, 0.04], [0, 10.2, -0.02]], girth: 0.155, from: 4.2, reach: 1.55, whorls: 15, per: 5, dead: 12, gaps: 0.08, ragged: 0.32, power: 0.8, close: 48 })),
  old:    apart(9103, 336, 1, () => spruceTree({ line: [[0, 0, 0], [0.05, 5, 0.03], [0.02, 10.3, 0.02]], girth: 0.18, from: 2.3, reach: 2.1, whorls: 15, per: 4.6, ragged: 0.38, gaps: 0.09, dead: 6, hang: 1.2, power: 0.82, veil: 4, close: 84 })),
};
// Young spruce of the thickets: dense and soft, green to the ground, a slender, slightly ragged spindle whose stem shows nowhere but in the leading shoot. A whorl a year, each turned
// by half a step against the one below (and by two more), some of its boughs folded and some flat and rolled about their wood, or one at the height of your eyes would be a board. Twigs hang across the
// boughs as in an old one (drape()), and close the gap to the whorl below. The lowest boughs lie on the ground.
// `folded` and `flat` are how many of each a whorl has, `close` how many twigs hang before the stem (inside()).
const youngTint = [1.38, 1.38, 1.14], youngBark = plain(0x4c5040, PLATES);      // greener and darker than an old one's, for what of it you glimpse
function youngSpruce({ whorls, folded = 3, flat = 2, reach, power = 0.85, close = 14 }) {
  const line = [[0, -0.1, 0], [wild(0.05), 5, wild(0.05)], [0, 9.8, 0]], wood = [halfTile(tube(line, [0.068, 0.042, 0.015], youngBark, { sides: 4, span: 99 }), 4)], cards = crest(line, 0.75, youngTint, 2);
  const many = folded + flat;
  for (let i = 0, n = 0; i < whorls; i++) {
    const h = 1 - Math.pow(1 - i / (whorls - 1), 1.12), y0 = mix(0.22, 9.1, h), low = 1 - h, r = (reach * Math.pow(low, power) + 0.5 * (1 - low * 0.8)) * (i ? 1 : 0.94), turn = i * 15.708 / many + wild(0.16);
    for (let b = 0; b < many; b++, n++) {
      const len = r * (1 + wild(0.28)) * (rnd() < 0.14 ? 1.2 : 1), a = turn + (b + wild(0.26)) / many * 6.283, rise = (h < 0.66 ? mix(0.02, 0.2, h / 0.66) : mix(0.2, 0.7, (h - 0.66) / 0.34)) + (i ? wild(0.16) : 0), light = 0.9 + 0.18 * h + wild(0.09);
      const at = boughLine(atHeight(line, y0 + (i ? wild(0.24) * (0.3 + low) : 0)), a, len, rise, rise + mix(0.42, 0.1, h), wild(0.12)), rank = (n * 0.618034) % 1;
      cards.push([rank, b * flat % many < flat ? spray(at, 0.24 + len * (1.12 + rnd() * 0.2), (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.6), light, youngTint, len > 0.9)
        : needleBough(at, 0.2 + len * (1.2 + rnd() * 0.2), { hang: mix(1.35, 0.9, h), big: len > 0.8, light, tint: youngTint })]);
      if (i && (b + i) % many < 3) cards.push([(rank + 0.35) % 1 * 0.8, drape(at, len, 0.1 + rnd() * 0.36, 0.3 + len * (0.86 + rnd() * 0.24), (0.68 + 0.28 * len) * (0.85 + rnd() * 0.35), light * 0.93, youngTint, false)]);
    }
  }
  cards.push(...inside(line, 0.4, 9.4, close, 0.06, 1.4 + reach * 0.2, 0.88, youngTint).map(([rank, card]) => [rank * 0.5, card]));       // of these the lower levels keep all
  return needleTree(wood, cards, share => 0.6 + 0.4 * share);
}
const young = {
  full: apart(9104, 155, 1, () => youngSpruce({ whorls: 9, folded: 2, flat: 3, reach: 2.35, power: 0.8, close: 47 })),
  slim: apart(9105, 189, 1, () => youngSpruce({ whorls: 10, folded: 2, reach: 1.95, power: 0.8, close: 42 })),
};
// Silver fir: flat boughs in level shelves with air between them, in a column that narrows late and ends in a blunt, nest-like top; a pale smooth trunk. Nothing hangs from
// them, which is what tells it from a spruce.
const firBark = plain(0x9a958b, SMOOTH), firTint = [1.2, 1.35, 1.42];
function firTree({ line, girth, from, reach, whorls, per, dead = 0, close = 14 }) {
  const top = line.at(-1)[1], cards = [], wood = [needleTrunk(line, girth, firBark)];
  for (let i = 0, n = 0; i < whorls; i++) {
    const t = i / (whorls - 1), h = 1 - Math.pow(1 - t, 1.15), y0 = mix(from, top - 0.05, h) + wild(0.1), r = reach * Math.min(1, 0.76 + h * 1.4) * (1 - 0.7 * Math.pow(h, 2.6)) * (1 + wild(0.12)), many = Math.max(4, Math.round(per * (1 - 0.25 * h))), turn = i * 2 + wild(0.5);
    for (let b = 0; b < many; b++, n++) {
      const len = r * (1 + wild(0.3)), a = turn + (b + wild(0.3)) / many * 6.283, light = 0.86 + 0.2 * h + wild(0.1), rise = mix(-0.22, 0.02, h) + Math.max(0, h - 0.82) * 3.4 + wild(0.1);
      if (rnd() < 0.05) continue;
      const at = boughLine(atHeight(line, y0 + wild(0.17)), a, len, rise, rise + 0.14 + wild(0.12), wild(0.14));
      cards.push([t > 0.95 ? -1 : (n * 0.618034) % 1, n % 2 ? spray(at, len * (1 + rnd() * 0.14), (rnd() < 0.5 ? -1 : 1) * (0.25 + rnd() * 0.45), light, firTint, len > 0.9) : needleBough(at, len * (0.94 + rnd() * 0.14), { hang: 1, level: 0.55, big: len > 0.9, light, tint: firTint, up: 0.95 })]);
      if (len > 0.7) cards.push([(n * 0.618034 + 0.35) % 1, drape(at, len, 0.28 + rnd() * 0.36, 0.14 + len * (0.68 + rnd() * 0.2), (0.44 + 0.2 * len) * (0.85 + rnd() * 0.3), light * 0.92, firTint)]);
    }
  }
  cards.push(...inside(line, from + 0.2, top - 0.5, close, girth, 1, 0.76, firTint));
  for (let i = 0; i < dead; i++) cards.push([-2, deadBranch(atHeight(line, mix(1.5, from, (i + rnd()) / dead)), i * 2.4 + wild(0.5), 0.5 + rnd() * 0.7, wild(0.15))]);
  return needleTree(wood, cards, share => (1 + share) / 2);
}
const fir = {
  full:   apart(9106, 409, 1, () => firTree({ line: [[0, 0, 0], [0.04, 4.6, 0.03], [0, 10.1, 0]], girth: 0.17, from: 1.7, reach: 1.75, whorls: 16, per: 5, close: 100 })),
  forest: apart(9107, 313, 1, () => firTree({ line: [[0, 0, 0], [-0.04, 5, 0.03], [0, 10.3, 0.02]], girth: 0.165, from: 4.4, reach: 1.6, whorls: 13, per: 5.2, dead: 9, close: 80 })),
};
// Larch: thin branches, level or a little down, of every length and at every height, each with its short twigs hanging to both sides of it, and the sky through all of it.
const larchBark = plain(0x726b64, PLATES), larchTint = [1.06, 1.04, 0.98];
// One branch: a flat kite, rolled about its wood, so that its twigs stand to both sides of it and its edge is theirs. (Folded along the wood, it had a ruled line for an edge wherever both halves were on one side of that.) `wide`: across.
const larchBranch = (line, wide, roll, light) => { const c = Math.cos(roll) * wide / 2, s = Math.sin(roll) * wide / 2; return kite(6, FLAT_KITE, (x, v) => line(v, x * c, x * s), (x, v) => [v, 0.5 + x / 2], fromStem(0.6), (x, v) => light * (0.8 + 0.3 * v), larchTint); };
function larchTree({ line, girth, from, reach, branches, close, dead = 0, power = 0.8 }) {
  const top = line.at(-1)[1], cards = [], wood = [needleTrunk(line, girth, larchBark)];
  for (let i = 0; i < branches; i++) {
    const t = Math.pow(i / (branches - 1), 0.92), y = mix(from, top - 0.35, t) + wild(0.1), low = 1 - t, len = (reach * Math.pow(low, power) + 0.35) * (rnd() < 0.2 ? 0.6 : 1 + wild(0.25)) * (0.75 + 0.25 * Math.min(1, t * 6));
    const rise = mix(-0.18, 0.7, Math.pow(t, 1.6)) + wild(0.16), at = boughLine(atHeight(line, y), i * 2.4 + wild(0.55), len, rise, rise + 0.28 + wild(0.12), wild(0.16));
    cards.push([t > 0.95 ? -1 : (i * 0.618034) % 1, larchBranch(at, 0.37 + len * 0.4, (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.85), 0.92 + 0.14 * t + wild(0.1))]);
  }
  cards.push(...inside(line, from + 0.3, top - 0.2, close, girth, 0.8, 0.88, larchTint, 6));
  for (const k of [0, 1]) cards.push([-1, larchBranch(boughLine(atHeight(line, top - 0.5), k * 2.6, 0.95, 1.35, 1.5), 0.55, 0.4 + k, 1.1)]);
  for (let i = 0; i < dead; i++) cards.push([-2, deadBranch(atHeight(line, mix(1.5, from + 0.4, (i + rnd()) / dead)), i * 2.4 + wild(0.5), 0.6 + rnd() * 0.8, wild(0.2), i % 2 + 1)]);
  return needleTree(wood, cards, share => (1 + share) / 2);
}
const larch = {
  full: apart(9108, 209, 1, () => larchTree({ line: [[0, 0, 0], [0.05, 4.6, 0.03], [0, 10.3, 0]], girth: 0.165, from: 2.0, reach: 1.95, branches: 95, close: 65, dead: 3 })),
  open: apart(9109, 168, 1, () => larchTree({ line: [[0, 0, 0], [-0.05, 5, 0.03], [0, 10.5, 0]], girth: 0.16, from: 4.2, reach: 1.75, branches: 90, close: 56, dead: 10, power: 0.6 })),
};
// Scots pine: a long bare trunk, grey and plated below and orange towards the top, under an open head. Its limbs are crooked and fork, and at their ends sit loose rounded clumps
// of very different sizes, with the sky between them; here and there one is left alive far below the others.
const pineBark = (() => { const low = col(0x6a645d), high = col(0xa8835f); return barked(PLATES, (out, x, y) => out.copy(low).lerp(high, Math.max(0, Math.min(1, (y - 4) / 3)))); })();
// One clump, `size` metres across, round `at`: a dome of tufts seen from above, tile [9], and fans of them, tile [11], out of its middle, up and to all sides. `a` is the way the limb came.
function pineClump(at, size, a, middle, rank, fans = size > 1.5 ? 4 : size > 1 ? 3 : 2, small = false) {
  size *= 1.11;
  const [x, y, z] = at, out = (px, py, pz) => { const o = [(px - x) / size * 1.1 + (px - middle[0]) * 0.12, 0.45 + (py - y) / size * 0.8, (pz - z) / size * 1.1 + (pz - middle[2]) * 0.12], l = Math.hypot(...o); return o.map(v => v / l); };
  const lit = v => 0.72 + 0.34 * v + 0.03 * (y - middle[1]), turn = rnd() * 6.283, c = Math.cos(turn), s = Math.sin(turn), tilt = [wild(0.3), wild(0.3)], rim = [...Array(9)].map(() => 0.85 + rnd() * 0.35), up = size * 0.14;
  const cards = [[rank, card(9, [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]].map(([p, q], i) => {
    const blunt = p && q ? 2 * CLUMP : 1, k = size / 2 * (i ? rim[i] : 1) * blunt, px = (p * c - q * s) * k, pz = (p * s + q * c) * k;
    return [[x + px, y + up + size * (i ? -0.09 : 0.1) + px * tilt[0] + pz * tilt[1], z + pz], [0.5 + p * blunt / 2, 0.5 + q * blunt / 2], lit(i ? 0.45 : 1)];
  }), small ? [1, 2, 3, 3, 4, 5, 5, 6, 7, 7, 8, 1, 1, 3, 5, 5, 7, 1] : [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7, 0, 7, 8, 0, 8, 1], out)]];
  for (let i = 0; i < fans; i++) {
    const way = a + 0.5 + i * 3.142 / fans + wild(0.3), wide = size * (0.92 + rnd() * 0.22), high = size * (0.5 + rnd() * 0.16), lean = wild(0.5), roll = wild(0.22), aside = wild(0.12) * size, bow = wild(0.2) * size, cw = Math.cos(way), sw = Math.sin(way);
    cards.push([rank + (i ? 1 + i * 0.2 : 0.3), gabled(11, !small, (u, v) => { const t = (u - 0.5) * wide, h = (v - 0.32) * high, o = aside + h * lean + (u === 0.5 ? bow : 0); return [x + cw * t - sw * o, y + h + t * roll, z + sw * t + cw * o]; }, (u, v) => [u, v], out, (u, v) => lit(0.16 + 0.74 * v))]);
  }
  return cards;
}
// A limb from `foot` through a knee to its end, and one or two forks off it, each with a clump at its end. `size`: of the biggest.
function pineLimb(foot, a, out, up, size, middle, rank, forks) {
  const bend = (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.3), go = (f, h, turn) => [foot[0] + Math.cos(a + turn) * out * f, foot[1] + up * h, foot[2] + Math.sin(a + turn) * out * f];
  const sag = 0.05 + rnd() * 0.12, thick = 0.03 + out * 0.016, line = [0, 0.28, 0.55, 0.8, 1].map(f => go(f, f * f * 0.7 + f * 0.3 - sag * Math.sin(f * 3.14), bend * Math.sin(f * 3.14) + wild(f % 1 && 0.07)));
  const wood = [tube(line, [1.6, 1, 0.8, 0.6, 0.35].map(k => thick * k), pineBark, { sides: 4, span: 99 })], cards = pineClump(line[4], size, a, middle, rank);
  for (let i = 0; i < forks; i++) {
    const from = line[i ? 1 : 2 + (rnd() < 0.5)], side = (i ? -1 : 1) * (bend < 0 ? 1 : -1), way = a + side * (0.7 + rnd() * 0.5), l = out * (0.35 + rnd() * 0.25) + 0.25, small = size * (0.5 + rnd() * 0.3), end = [from[0] + Math.cos(way) * l, from[1] + l * (0.35 + rnd() * 0.5), from[2] + Math.sin(way) * l];
    wood.push(tube([from, end], [thick * 0.6, 0.015], pineBark, { sides: 3, span: 99 }));
    cards.push(...pineClump(end, small, way, middle, rank + 0.5));
  }
  return [wood, cards];
}
// `limbs` are [height they leave the trunk at, which way, how far out, how far up, size of the clump at the end, how many forks]; the first is the head itself.
function pineTree({ line, girth, slim, limbs, dead, middle, more = [] }) {
  const wood = [needleTrunk(line, girth, pineBark, { slim }), ...more], cards = [], top = line.at(-1);
  for (const [y, a, out, up, size, forks = 1, from = null] of limbs) {
    const [w, c] = pineLimb(from ?? atHeight(line, y), a, out, up, size, middle, (y * 0.618) % 0.4, forks);
    wood.push(...w); cards.push(...c);
  }
  cards.push(...pineClump([top[0], top[1] + 0.1, top[2]], 1.5, 0, middle, -1));
  for (const [y, a, l] of dead) cards.push([-2, deadBranch(atHeight(line, y), a, l, wild(0.3), 2)]);
  return needleTree(wood, cards, share => 0.2 + 0.8 * share);
}
// What `cards` cards of the crowns there once were (cards strewn through an ellipsoid) draw from the common source, for the shapes made after one that no longer has
// them; `near` and `deep` are their `depth`. A card that lay on top took one more.
const takeCards = (cards, near, deep) => { for (let i = 0; i < cards; i++) { rnd(); rnd(); rnd(); const u = rnd() * 2 - 1, d = near + rnd() * deep; rnd(); rnd(); if (u * d > 0.4) rnd(); rnd(); } };
// The numbers that a pine's crown once drew: `roots` of them, then those of its cards.
const pineShape = (source, roots, cards, build) => () => {
  for (let i = 0; i < roots; i++) rnd();
  takeCards(cards, 0.15, 0.7);
  return apart(source, 0, 1, build)();
};
const pine = {
  // drawn up in the crowd, its head flat
  flat: pineShape(9110, 0, 58, () => pineTree({ line: [[0, 0, 0], [0.1, 3.4, 0.06], [-0.08, 6.8, -0.04], [0.12, 9.6, 0.05]], girth: 0.165, slim: 0.6, middle: [0, 8.6, 0],
    limbs: [[5.7, 2.7, 1.25, 0.15, 0.95, 0], [6.7, 0.4, 1.7, 0.75, 1.5], [7.3, 3.3, 1.35, 0.7, 1.7], [7.7, 5.0, 1.75, 0.9, 1.35], [8.2, 1.6, 1.35, 0.8, 1.6], [8.7, 4.0, 1.1, 0.7, 1.4, 1], [9.0, 0.1, 0.9, 0.5, 1.3, 1]],
    dead: [[2.9, 1.0, 0.7], [3.7, 3.9, 0.9], [4.4, 5.6, 1.0], [5.0, 0.7, 0.8], [6.1, 4.5, 0.9]] })),
  // the trunk divides, and the limbs carry a broad umbrella
  umbrella: pineShape(9111, 6, 72, () => pineTree({ line: [[0, 0, 0], [-0.1, 3.4, 0.08], [0.06, 6.2, 0], [0.7, 8.1, 0.3], [0.75, 9.5, 0.2]], girth: 0.18, slim: 0.55, middle: [0, 8.8, 0],
    more: [tube([[0.05, 6.0, 0], [-0.55, 7.3, -0.35], [-0.95, 8.9, -0.3]], [0.085, 0.06, 0.025], pineBark, { sides: 5, span: 3 })],
    limbs: [[8.9, 3.4, 0.35, 0.35, 1.6, 1, [-0.95, 8.8, -0.3]], [7.4, 4.2, 1.2, 1.2, 1.5, 1, [-0.55, 7.3, -0.35]], [7.6, 2.3, 1.1, 1.3, 1.4, 1, [-0.65, 7.7, -0.34]], [6.5, 5.7, 1.6, 1.3, 1.5], [7.3, 0.9, 1.4, 1.1, 1.8], [8.2, 6.1, 1.0, 0.8, 1.4, 0], [8.5, 1.9, 0.8, 0.6, 1.2, 0]],
    dead: [[3.1, 2.2, 0.8], [4.0, 0.2, 0.9], [4.7, 4.4, 1.1], [5.5, 2.9, 0.8]] })),
  // a bent stem with a small head to one side, and one low limb still alive
  crooked: pineShape(9112, 0, 40, () => pineTree({ line: [[0, 0, 0], [0.3, 2.6, 0.12], [0.5, 4.8, 0.2], [0.05, 7.2, -0.1], [-0.3, 9.4, -0.1]], girth: 0.16, slim: 0.65, middle: [-0.2, 8.3, 0],
    limbs: [[4.7, 0.4, 1.15, 0.35, 1.0, 0], [6.4, 3.5, 1.5, 0.8, 1.45], [7.2, 5.5, 1.25, 0.9, 1.5], [7.8, 2.5, 1.4, 0.8, 1.7, 2], [8.6, 0.6, 1.0, 0.5, 1.4]],
    dead: [[2.8, 3.4, 0.7], [3.7, 5.2, 0.9], [5.6, 2.0, 0.9]] })),
};
// ── broadleaves ── Each is grown from a skeleton: a trunk that is not quite straight, limbs that leave it at the species' own heights and angles and bend as they go, twigs off
// the limbs, and leaves only at the ends of those, in clumps with the sky between them. Nothing goes round the trunk at even steps, and no two limbs are alike.
// A limb as points: from `from` the way `a` points, climbing by `climb` at first and by `to` at its end, `len` metres in `n` pieces, each out of true by up to `crook`.
function reach(from, a, climb, to, len, n, crook = 0) {
  const points = [from];
  for (let i = 0; i < n; i++) {
    const c = climb + (to - climb) * (n > 1 ? i / (n - 1) : 0.5) + (rnd() - 0.5) * crook, b = a + (rnd() - 0.5) * 2 * crook, l = len / n, p = points[i];
    points.push([p[0] + Math.cos(b) * Math.cos(c) * l, p[1] + Math.sin(c) * l, p[2] + Math.sin(b) * Math.cos(c) * l]);
  }
  return points;
}
// The place `f` (0 to 1) of the way along such points, and which way they go there: [point, compass direction, climb].
function onLine(points, f) {
  const s = Math.min(points.length - 1 - 1e-6, f * (points.length - 1)), i = Math.floor(s), [p, q] = [points[i], points[i + 1]], d = p.map((v, k) => q[k] - v);
  return [p.map((v, k) => v + d[k] * (s - i)), Math.atan2(d[2], d[0]), Math.atan2(d[1], Math.hypot(d[0], d[2]))];
}
// A trunk through `points` (the first at the ground), as thick at each as `radii` says, that widens into the ground and goes on far below it, for the lower side on a slope;
// with `roots`, so many of them show at its foot. It is one piece to its top: where it would be put together, an open end shows.
function bole(points, radii, shade, { sides = 7, roots = 0, span = 2.6, tile = shade.tile, twist = 0, flutes = null, rings = 0 } = {}) {
  if (rings) {                                     // a wrung or fluted one needs a ring every `rings` metres, up to where it divides
    const [line, thick] = [points, radii], high = line[3][1], more = [];
    for (let y = 1; y < high; y += rings) more.push(y);
    const ys = [0, ...more, ...line.slice(3).map(p => p[1])];
    points = ys.map(y => atHeight(line, y)); radii = ys.map(y => { let i = 1; while (i < line.length - 1 && line[i][1] < y) i++; return mix(thick[i - 1], thick[i], (y - line[i - 1][1]) / (line[i][1] - line[i - 1][1])); });
  }
  const [foot, next] = points, r = radii[0], up = y => foot.map((v, k) => v + (next[k] - v) * y / next[1]);
  const parts = [tube([[foot[0], -1.3, foot[2]], up(0.06), up(0.5), ...points.slice(1)], [r * 1.9, r * 1.38, r * 1.08, ...radii.slice(1)], shade, { sides, span, tile, twist, flutes })];
  for (let i = 0; i < roots; i++) {
    const a = (i + rnd() * 0.7) / roots * 6.283, c = Math.cos(a), s = Math.sin(a), from = r * 1.05, long = r * (3.4 + rnd() * 1.8) - from;
    parts.push(root(c, s, from, from + long * 0.3, from + long * 0.54, r * 1.15, shade));
  }
  return parts;
}
// A twig: one long thin triangle from `from` to `to`, tilted so that it shows from above as from the side. It has the light of a round one from above.
function twig(from, to, w, bark) {
  const g = new THREE.BufferGeometry(), a = Math.atan2(to[2] - from[2], to[0] - from[0]), across = [-Math.sin(a) * w * 0.75, w * 0.75, Math.cos(a) * w * 0.75];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...from.map((v, k) => v - across[k]), ...from.map((v, k) => v + across[k]), ...to], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0.4, 0, 0.6, 0, 0.5, 1], 2));
  g.setIndex([0, 1, 2]);
  return paint(atlasTile(g, bark.tile ?? 2), bark);
}
// The same by its direction: which way `a` points, at what `climb` and how long (the dead twigs of the poles).
function leafTwig(from, a, climb, len, w = 0.045, bark = beechBark) {
  const g = new THREE.BufferGeometry(), across = [-Math.sin(a) * w, w, Math.cos(a) * w];
  const tip = [from[0] + Math.cos(a) * Math.cos(climb) * len, from[1] + Math.sin(climb) * len, from[2] + Math.sin(a) * Math.cos(climb) * len];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...from.map((v, k) => v - across[k]), ...from.map((v, k) => v + across[k]), ...tip], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0.4, 0, 0.6, 0, 0.5, 1], 2));
  g.setIndex([0, 1, 2]);
  return paint(atlasTile(g, bark.tile), bark);
}
// One card of leaves: spray number `which` (SPRAYS: 0 is the big one, 1 and 2 are long and narrow, 3 is small) of `tile`, with its middle at `at`, facing the way `face` points and turned by `spin` in its own plane, so that
// it shows no way it grows. `size` is how many metres the whole tile is long. It is curved a little like a piece of a ball, its rim back by `dome` of its half width and not evenly (0.25 at the most: from there on a fold is the outline of the crown where you see the card from the side, a straight line against the sky): a big one from its middle out (six triangles),
// the others only to either side of their long line (four). It is lit as part of its clump, the round thing about `clump`, bright above and dark below, and as part of the crown: [middle, radii, light, tint].
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], unit = p => { const l = Math.hypot(...p) || 1; return p.map(v => v / l); };
function puff(tile, which, at, face, spin, size, { dome = 0.14, clump, crown, deep = 1, round = which === 0 }) {
  const { at: mid, way, long, wide } = SPRAYS[which], N = unit(face), across = unit(Math.abs(N[1]) > 0.95 ? cross([1, 0, 0], N) : cross([0, 1, 0], N)), up = cross(N, across), c = Math.cos(spin), s = Math.sin(spin);
  const U = across.map((v, k) => v * c + up[k] * s), V = across.map((v, k) => up[k] * c - v * s), corners = [...SPRAY_CARDS[tile][which], ...(round ? [[0, 0]] : [])];
  const p = [], n = [], uv = [], shade = [], [middle, radii, light, tint = [1, 1, 1]] = crown, bright = light * deep * (0.94 + rnd() * 0.12);
  corners.forEach(([u, v], i) => {
    const back = i === 6 ? 0 : (round ? 1 : v * v) * dome * wide * size * (0.7 + rnd() * 0.6), q = at.map((m, k) => m + U[k] * u * long * size + V[k] * v * wide * size - N[k] * back);
    const out = q.map((m, k) => (m - middle[k]) / radii[k]), lump = unit(q.map((m, k) => m - clump[k])), o = Math.max(0.5, Math.hypot(...out));
    p.push(...q); n.push(...unit([0, 1, 2].map(k => lump[k] * 0.5 + out[k] / o * 0.35 + N[k] * 0.2 + (k === 1 ? 0.42 : 0)))); uv.push(mid[0] + way[0] * u * long - way[1] * v * wide, mid[1] + way[1] * u * long + way[0] * v * wide);
    shade.push(bright * (0.78 + 0.17 * Math.min(1.1, Math.hypot(out[0], out[2])) + 0.1 * Math.max(-1, Math.min(1, out[1])) + 0.2 * lump[1]));
  });
  const g = new THREE.BufferGeometry();
  for (const [name, list, items] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2], ['color', shade.flatMap(k => tint.map(v => v * k)), 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, items));
  g.setIndex(round ? [0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6] : [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);      // its outer side is the front: what you see from inside the crown is darker
  return atlasTile(g, tile);
}
// The leaves of a crown made of round heads that run into one another, `list` of [middle, radius]: cards all over each head, `each` on one of a metre and the more the larger it is, but none where it lies inside another
// head or looks into the crown. So the crown is one billowing surface with a few holes, not a bunch of balls. The cards stand a little in and out of it and lean any way, and one in `stray` stands out of it, or the rim would be smooth.
// `flat`: how high a head is for its width; flat ones lie over one another in layers.
function billows(tile, list, crown, size, { each = 7, stray = 6, whichs = [0, 1, 0, 2, 0, 3], flat = 1 } = {}) {
  const parts = [];
  let k = 0;
  for (const [c, r] of list) {
    const n = Math.round(each * r * r) + 3, turn = rnd() * 6.283, off = [0, 1, 2].map(j => (c[j] - crown[0][j]) / crown[1][j]), l = Math.hypot(...off) || 1;
    for (let i = 0; i < n; i++) {
      const u = 1 - 1.9 * (i + 0.2 + rnd() * 0.6) / n, a = turn + i * 2.4 + (rnd() - 0.5) * 0.5, out = Math.sqrt(1 - u * u), dir = [Math.cos(a) * out, u, Math.sin(a) * out], at = c.map((v, j) => v + dir[j] * r * (0.74 + rnd() * 0.3) * (j === 1 ? flat : 1));
      if (dir[0] * off[0] + dir[1] * off[1] + dir[2] * off[2] < -0.3 * l || list.some(([o, q]) => o !== c && Math.hypot(at[0] - o[0], (at[1] - o[1]) / flat, at[2] - o[2]) < q * 0.68)) continue;
      const out1 = k++ % stray === stray - 1 && u < 0.45, lean = () => (rnd() - 0.5) * (out1 ? 1.8 : 0.9);
      parts.push(puff(tile, out1 ? 3 : whichs[k % whichs.length], out1 ? at.map((v, j) => v + dir[j] * r * 0.16) : at, [dir[0] + lean(), dir[1] / flat + lean() + 0.12, dir[2] + lean()], rnd() * 6.283, size * (0.88 + rnd() * 0.24), { dome: 0.18, clump: [c[0], c[1] - r * 0.3, c[2]], crown }));
    }
  }
  return parts;
}
// Where the heads of a domed crown are: `n` of them all over an ellipsoid from `low` (-1 to 1) of the way up it to its top, none exactly on it, each [middle, radius], with radii about `r`. One in five is a good deal smaller.
function heads(n, [middle, radii], low, r, { uneven = 0.22, turn = rnd() * 6.283 } = {}) {
  return [...Array(n)].map((_, i) => {
    const u = low + (0.97 - low) * (i + 0.3 + rnd() * 0.4) / n, a = turn + i * 2.4 + (rnd() - 0.5) * 0.6, out = Math.sqrt(1 - u * u), k = 1 - uneven * rnd() + (i % 7 === 3 ? 0.12 : 0), big = r * (i % 5 === 2 ? 0.72 : 0.9 + rnd() * 0.25);
    const side = k - big / radii[0] * 0.55, high = k - big / radii[1] * 0.55;
    return [[middle[0] + Math.cos(a) * out * radii[0] * side, middle[1] + u * radii[1] * high, middle[2] + Math.sin(a) * out * radii[2] * side], big];
  });
}
// The wood that carries them: a limb from the trunk to every `every`-th head, which sets out steeply (`steep`: metres of climb to one outwards) and arches over, and to each of the others a twig from the nearest place on a limb or the
// trunk below it. `lines` are the trunk and what it forks into; a limb leaves the nearest of them, not under `lo`.
function carried(list, lines, bark, { every = 3, steep = 0.9, thick = 0.06, crook = 0.25, lo = 2.5, sides = 4, bow = 0.12 }) {
  const parts = [], places = lines.flatMap(line => [0.35, 0.5, 0.65, 0.8, 0.95].map(f => onLine(line, f)[0]));
  const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  for (const [c] of list.filter((_, i) => i % every === 0)) {
    const starts = lines.map(line => { const axis = atHeight(line, c[1]), out = Math.hypot(c[0] - axis[0], c[2] - axis[2]); return atHeight(line, Math.max(lo + rnd() * 0.5, Math.min(line.at(-1)[1] - 0.6, c[1] - out * steep - 0.3))); });
    const from = starts.reduce((p, q) => far(q, c) < far(p, c) ? q : p), len = far(from, c), end = [c[0], c[1] - 0.25, c[2]], out = () => (rnd() - 0.5) * crook * len * 0.5;
    const line = [from, ...[0.36, 0.7].map((f, k) => from.map((v, j) => v + (end[j] - v) * f + (j === 1 ? bow * len * (k ? 0.8 : 1) : 0) + out())), end], r = Math.min(thick, 0.016 + len * thick * 0.33);
    parts.push(tube(line, [r, r * 0.78, r * 0.5, 0.012], bark, { sides: len > 1.6 ? sides : 3, span: 9 }));
    places.push(...[0.45, 0.65, 0.85].map(f => onLine(line, f)[0]));
  }
  for (const [c] of list.filter((_, i) => i % every)) {
    const from = places.reduce((p, q) => far(q, c) + (q[1] > c[1] - 0.3 ? 4 : 0) < far(p, c) + (p[1] > c[1] - 0.3 ? 4 : 0) ? q : p);
    parts.push(twig(from, [c[0], c[1] - 0.1, c[2]], 0.02 + 0.012 * far(from, c), bark));
  }
  return parts;
}
// A crown on the skeleton. `limbs` are [height they leave the trunk at (or the points they leave it from), which way, how long, climb at first, climb at the end, radius]; `leaves(end, a, climb, f, parts)` puts a clump of leaves
// at the end of a limb (`f` is 1) or of one of its twigs, which leave it at `forks`, to one side and the other, `aside` radians away from it and `share` of its length long.
function limbed(line, bark, limbs, { pieces = 2, crook = 0.2, forks = [0.42, 0.62, 0.8], aside = [0.7, 0.5], share = 0.5 }, leaves) {
  const parts = [];
  for (const [y, a, len, climb, to, r] of limbs) {
    const points = reach(Array.isArray(y) ? y : atHeight(line, y), a, climb, to, len, pieces, crook);
    parts.push(tube(points, points.map((_, i) => Math.max(0.012, r * (1 - 0.85 * i / pieces))), bark, { sides: r > 0.05 ? 4 : 3, span: 9 }));
    let hand = rnd() < 0.5 ? 1 : -1;
    for (const f of forks) {
      const [at, way, up] = onLine(points, f), b = way + hand * (aside[0] + rnd() * aside[1]), l = len * share * (1.25 - f * 0.65) * (0.75 + rnd() * 0.5), c = up * 0.7 + (rnd() - 0.4) * 0.35, end = reach(at, b, c, c, l, 1)[1];
      parts.push(twig(at, end, Math.max(0.01, r * 0.3), bark));
      leaves(end, b, c, f, parts, at); hand = -hand;
    }
    const [end, way, up] = onLine(points, 1);
    leaves(end, way, up, 1, parts, points.at(-2));
  }
  const top = line.at(-1);
  leaves([top[0], top[1] + 0.3, top[2]], rnd() * 6.283, 1.1, 1, parts, [top[0], top[1] - 0.8, top[2]]);      // the leading shoot, a little above the stem's tip, or that would stand out of the crown
  return parts;
}
// `n` limbs up a trunk from height `lo` to `hi`, for limbed(): `wide` is how far the longest reach, `at` where in the crown those are (0 to 1 of the way up it); they set out at `climb` and end at `to` (each for the lowest
// and the highest), and `thick` is the radius of the lowest. Heights, directions and lengths are out of step, one is a good deal longer and one much shorter, so that the outline is uneven.
function limbsUp(n, lo, hi, wide, at, climb, to, thick) {
  const turn = rnd() * 6.283, far = Math.floor(n * (0.2 + rnd() * 0.3)), short = Math.floor(n * (0.5 + rnd() * 0.3));
  return [...Array(n)].map((_, i) => {
    const t = i / (n - 1), mix = ([p, q]) => p + (q - p) * t + (rnd() - 0.5) * 0.24, c = mix(climb), e = mix(to), out = t < at ? 0.72 + 0.28 * t / at : Math.sqrt(Math.max(0, 1 - ((t - at) / (1.12 - at)) ** 2));
    return [lo + (hi - lo) * t + (rnd() - 0.5) * 0.9 * (hi - lo) / n, turn + i * 2.4 + (rnd() - 0.5) * 0.9, wide * out * (0.82 + rnd() * 0.3) * (i === far ? 1.25 : i === short ? 0.6 : 1) / Math.cos((c + e) / 2), c, e, thick * (1 - 0.55 * t)];
  });
}
// Beech: a smooth grey trunk; limbs that set out steeply and arch over; and a dense, domed crown of many heads of leaves that billow over one another, with small holes of sky. One has a broad crown down to a third of its
// height, some fork, and one drawn up in the crowd is a long pole with a narrower crown, closed at the top.
const beechBark = plain(0x8d897e, SMOOTH);
const beech = {
  broad: apart(9041, 496, 0.97, () => {
    const line = [[0, 0, 0], [0.05, 1.9, -0.03], [0.08, 3.6, -0.03], [-0.02, 5.4, 0.08], [0.12, 7.6, 0], [0.02, 9.2, 0.08]], crown = [[0, 6.5, 0], [3.1, 3.7, 3.1], 0.94], list = [...heads(14, crown, -0.75, 1.35), [[0.15, 8.6, 0.1], 1.2], [[-0.1, 7.1, 0], 1.6]];
    return mergeGeometries([...bole(line, [0.165, 0.15, 0.135, 0.11, 0.065, 0.015], beechBark, { roots: 3 }), ...carried(list, [line], beechBark, { thick: 0.065 }), ...billows(1, list, crown, 2.55, { each: 6.4 })]);
  }),
  forked: apart(9042, 593, 0.97, () => {           // one stem goes on, and the other leaves it low down, nearly as thick; each has a dome of its own
    const line = [[0, 0, 0], [-0.1, 2.0, 0.06], [0.04, 3.6, 0.02], [0.5, 5.3, 0.15], [0.95, 7.3, 0.12], [1.05, 9.1, 0.3]], two = [[-0.03, 2.9, 0.04], [-0.42, 4.7, -0.14], [-0.95, 6.6, -0.32], [-1.1, 7.9, -0.5]], crown = [[0, 6.3, 0], [3.2, 3.8, 2.8], 0.94];
    const list = [...heads(9, [[0.95, 6.9, 0.2], [2.3, 3.4, 2.4]], -0.7, 1.3), ...heads(7, [[-1.2, 6.0, -0.35], [2.1, 2.9, 2.2]], -0.75, 1.25), [[0.85, 8.0, 0.2], 1.2], [[0, 6.6, 0], 1.4]];
    return mergeGeometries([...bole(line, [0.18, 0.155, 0.135, 0.095, 0.055, 0.015], beechBark, { roots: 3 }), tube(two, [0.095, 0.085, 0.05, 0.015], beechBark, { sides: 4, span: 2.6 }), ...carried(list, [line, two], beechBark, { thick: 0.055 }), ...billows(1, list, crown, 2.55, { each: 6.4 })]);
  }),
  slender: apart(9043, 325, 0.97, () => {
    const line = [[0, 0, 0], [-0.14, 3.0, 0.05], [0.1, 5.8, 0.12], [0.02, 8.3, -0.06], [0.12, 9.7, 0]], crown = [[0.05, 8.1, 0], [1.8, 2.5, 1.8], 1.2], list = [...heads(8, crown, -0.62, 1.05), [[0.1, 9.0, 0], 0.95]];
    return mergeGeometries([...bole(line, [0.135, 0.115, 0.09, 0.05, 0.012], beechBark, { roots: 3 }), ...carried(list, [line], beechBark, { thick: 0.045, lo: 4.6, steep: 1.3 }), ...billows(1, list, crown, 2.45, { each: 8.6 })]);
  }),
};
// Oak: a short thick trunk that divides into heavy crooked limbs, each with an elbow or two; its crown is broad and rugged, of a dozen big round heads that touch, with dark gaps between them. In the forest it is taller, and
// its crown sits to one side.
const oakBark = plain(0x6b6257);
const oak = {
  wide: apart(9044, 755, 1, () => {
    const line = [[0, 0, 0], [0.1, 1.7, 0.05], [-0.02, 3.1, 0], [0.55, 4.7, 0.3], [0.38, 6.3, 0.7], [0.8, 7.6, 0.5]], two = [[0.02, 2.5, 0.03], [-0.72, 4.2, -0.35], [-1.0, 5.9, -0.2], [-1.6, 7.0, -0.7]], crown = [[0, 6.0, 0], [4.1, 3.6, 4.0], 1.05];
    const list = heads(12, crown, -0.6, 1.75, { uneven: 0.26 });
    return mergeGeometries([...bole(line, [0.235, 0.205, 0.185, 0.13, 0.095, 0.03], oakBark, { roots: 3 }), tube(two, [0.13, 0.125, 0.085, 0.03], oakBark, { sides: 5, span: 2.6 }),
      ...carried(list, [line, two], oakBark, { every: 2, thick: 0.095, crook: 0.55, steep: 0.6, lo: 2.6, bow: 0.02 }), ...billows(7, list, crown, 3.05, { each: 5.1 })]);
  }),
  tall: apart(9045, 658, 1, () => {
    const line = [[0, 0, 0], [-0.12, 2.4, 0.08], [0.12, 4.8, -0.04], [0.02, 6.5, 0.12], [0.5, 8.1, 0], [0.45, 9.2, 0.15]], crown = [[0.4, 7.2, 0], [3.1, 3.3, 3.1], 1.05], list = heads(10, crown, -0.7, 1.5, { uneven: 0.24 });
    return mergeGeometries([...bole(line, [0.195, 0.17, 0.15, 0.12, 0.07, 0.015], oakBark, { sides: 6, roots: 4 }), ...carried(list, [line], oakBark, { every: 2, thick: 0.085, crook: 0.5, steep: 0.75, lo: 4.0, bow: 0.03 }), ...billows(7, list, crown, 2.95, { each: 5.8 })]);
  }),
};
// Hornbeam: middling high, with a grey trunk that is never round: ridges run up it like muscles, wrung a little about it, with dark hollows between them. It divides low into many limbs that all climb steeply, and they carry a dense, closed crown,
// an egg on its blunt end, or in the crowd a lopsided fan on a crooked, forked stem. Its leaves are the beech's, smaller and of a duller, deeper green.
const hornbeamBark = plain(0x8a8e8f, SMOOTH), hornbeamTint = [0.6, 0.76, 0.74], hornbeamFoot = { sides: 16, rings: 0.7, twist: 0.8, flutes: { many: 4, deep: 0.36, upTo: 8 } };
const hornbeam = {
  oval: apart(9061, 0, 1, () => {
    const line = [[0, 0, 0], [0.12, 1.2, 0.05], [0.02, 2.4, -0.06], [0.14, 3.6, 0.03], [0.02, 6.4, 0.1], [0.08, 9.2, 0]], crown = [[0, 5.9, 0], [2.3, 4.1, 2.25], 0.95, hornbeamTint], list = [...heads(19, crown, -0.85, 1.12, { uneven: 0.08 }), [[0.05, 9.1, 0], 0.8], [[0.3, 7.4, 0.2], 1.3], [[-0.2, 5.4, -0.1], 1.3]];
    return mergeGeometries([...bole(line, [0.175, 0.155, 0.14, 0.12, 0.06, 0.012], hornbeamBark, hornbeamFoot), ...carried(list, [line], hornbeamBark, { every: 2, steep: 2.3, thick: 0.065, lo: 1.9, bow: 0.05, crook: 0.3 }), ...billows(1, list, crown, 2.1, { each: 8.5 })]);
  }),
  leaning: apart(9062, 0, 1, () => {
    const line = [[0, 0, 0], [0.26, 1.3, 0.1], [0.24, 2.5, 0.22], [0.42, 3.6, 0.16], [0.8, 6.2, 0.3], [0.95, 9.0, 0.2]], two = [[0.24, 2.4, 0.2], [-0.2, 3.9, 0.05], [-0.72, 6.0, -0.3], [-0.7, 7.9, -0.35]], crown = [[0.1, 6.6, 0], [2.7, 3.4, 2.3], 0.95, hornbeamTint];
    const list = [...heads(10, [[0.95, 6.9, 0.3], [1.7, 2.8, 1.8]], -0.8, 1.05, { uneven: 0.12 }), ...heads(8, [[-0.8, 6.1, -0.3], [1.5, 2.5, 1.6]], -0.8, 0.98, { uneven: 0.12 }), [[0.95, 8.8, 0.2], 0.8]];
    return mergeGeometries([...bole(line, [0.16, 0.145, 0.13, 0.095, 0.05, 0.012], hornbeamBark, hornbeamFoot), tube(two, [0.085, 0.075, 0.045, 0.012], hornbeamBark, { sides: 5, span: 2.6 }), ...carried(list, [line, two], hornbeamBark, { every: 2, steep: 2, thick: 0.05, lo: 2.8, bow: 0.05 }), ...billows(1, list, crown, 2.1, { each: 8.5 })]);
  }),
};
// Sycamore maple: tall, with a broad, dense dome of large dark leaves that lie in heavy layers, one over the other with shade between them, on a few strong limbs; its bark is grey-brown and comes off in flakes.
const mapleBark = plain(0x8a857f, PLATES);
const maple = {
  dome: apart(9063, 0, 1, () => {
    const line = [[0, 0, 0], [-0.05, 1.8, 0.03], [0.06, 3.2, 0], [0, 5.2, -0.1], [0.12, 7.4, 0.05], [0.02, 9.0, 0]], crown = [[0, 6.1, 0], [3.2, 3.6, 3.1], 1.02], list = [...heads(14, crown, -0.75, 1.5, { uneven: 0.12 }), [[0, 8.9, 0], 1.2]];
    return mergeGeometries([...bole(line, [0.185, 0.165, 0.15, 0.115, 0.06, 0.015], mapleBark, { roots: 3 }), ...carried(list, [line], mapleBark, { every: 2, thick: 0.075, steep: 0.9, lo: 2.6 }), ...billows(12, list, crown, 2.75, { each: 4.4, flat: 0.62 })]);
  }),
  tall: apart(9064, 0, 1, () => {
    const line = [[0, 0, 0], [0.1, 2.6, 0.04], [-0.05, 4.9, 0.08], [0.06, 7.0, 0], [0, 9.6, 0.06]], crown = [[0, 7.4, 0], [2.4, 2.9, 2.4], 1.06], list = [...heads(10, crown, -0.75, 1.3, { uneven: 0.14 }), [[0, 9.5, 0], 1.0], [[0, 7.8, 0], 1.2]];
    return mergeGeometries([...bole(line, [0.155, 0.135, 0.115, 0.07, 0.015], mapleBark, { roots: 3 }), ...carried(list, [line], mapleBark, { every: 2, thick: 0.06, steep: 1.1, lo: 4.2 }), ...billows(12, list, crown, 2.6, { each: 5.6, flat: 0.62 })]);
  }),
};
// Ash: tall and airy. A straight pale trunk with a net of ridges, and few limbs, which leave it steeply, bow outwards and turn up again at their ends; there, and on the upturned ends of their few thick side twigs, sit loose tufts of feathered leaves, with the
// sky between one and the next. `limbs` are [height, which way, how long, climb at first].
const ashBark = plain(0x93918b, 15);
function ashTree(line, radii, limbs, crown, size, tufts) {
  const parts = bole(line, radii, ashBark, { roots: 3 }), list = [], top = line.at(-1);
  const bowed = (from, a, len, climb, r) => {      // out, bowing over, and up again
    const points = [from];
    for (const [f, c] of [[0.4, climb], [0.36, climb - 0.32], [0.3, climb + 0.45]]) { const p = points.at(-1), b = a + wild(0.16), l = len * f; points.push([p[0] + Math.cos(b) * Math.cos(c) * l, p[1] + Math.sin(c) * l, p[2] + Math.sin(b) * Math.cos(c) * l]); }
    parts.push(tube(points, [r, r * 0.8, r * 0.55, 0.012], ashBark, { sides: r > 0.03 ? 5 : 3, span: 9 }));
    return points;
  };
  for (const [y, a, len, climb] of limbs) {
    const points = bowed(atHeight(line, y), a, len, climb, 0.026 + 0.012 * len), hand = rnd() < 0.5 ? 1 : -1;
    list.push([points.at(-1), tufts * (0.95 + rnd() * 0.25)]);
    for (const [f, k] of [[0.42, hand], [0.68, -hand], [0.88, hand]]) { const [from] = onLine(points, f), twig = bowed(from, a + k * (0.75 + rnd() * 0.4), len * (0.42 + rnd() * 0.14), climb - 0.2, 0.02); list.push([twig.at(-1), tufts * (0.75 + rnd() * 0.25)]); }
  }
  list.push([[top[0], top[1] + 0.1, top[2]], tufts], [[top[0] + 0.3, top[1] - 1.1, top[2] - 0.2], tufts * 0.9]);
  const geo = mergeGeometries([...parts, ...billows(13, list, crown, size, { each: 7, flat: 1, stray: 3, whichs: [1, 2, 0, 3, 2, 1] })]);
  geo.userData.sparse = share => mix(share, 1, 0.45);         // its tufts are small and stand alone: with as few cards left as a closed crown can do with, the ends of its limbs are bare
  return geo;
}
const ash = {
  airy: apart(9065, 0, 1, () => ashTree([[0, 0, 0], [0.05, 2.4, -0.03], [-0.04, 4.6, 0.04], [0.06, 7.0, 0], [0, 9.6, 0.05]], [0.165, 0.145, 0.12, 0.07, 0.015],
    [[3.2, 0.4, 3.4, 0.82], [4.0, 2.7, 3.7, 0.9], [4.6, 4.7, 3.5, 0.95], [5.4, 1.5, 3.1, 1.0], [6.2, 3.6, 2.7, 1.0], [7.0, 5.7, 2.2, 1.05], [7.7, 2.2, 1.6, 1.1]], [[0, 7.0, 0], [2.8, 3.4, 2.8], 1.12], 2.2, 0.72)),
  slim: apart(9066, 0, 1, () => ashTree([[0, 0, 0], [-0.08, 3.0, 0.04], [0.05, 5.8, 0], [-0.03, 8.0, 0.06], [0.04, 9.8, 0]], [0.14, 0.12, 0.095, 0.05, 0.014],
    [[5.0, 1.0, 2.7, 1.0], [5.6, 3.1, 2.7, 1.0], [6.2, 5.2, 2.5, 1.05], [7.0, 1.9, 2.1, 1.05], [7.9, 4.1, 1.6, 1.1]], [[0, 8.0, 0], [2, 2.6, 2], 1.16], 2.2, 0.72)),
};
// Sweet chestnut: a stout trunk whose deep furrows are wrung round it like a rope, low heavy limbs, and a broad, rounded crown of long toothed leaves in stars, of a lighter, warmer green than its neighbours.
const chestnutBark = plain(0x7a7064), chestnutFoot = { sides: 9, rings: 0.32, twist: 1.7 };
const chestnut = {
  broad: apart(9067, 0, 1, () => {
    const line = [[0, 0, 0], [0.07, 1.1, 0.02], [0, 2.1, 0.05], [0.12, 3.0, 0.06], [0.45, 5.2, 0.3], [0.35, 7.2, 0.15], [0.4, 8.7, 0.2]], two = [[0.02, 2.0, 0.03], [-0.6, 3.5, -0.25], [-1.0, 5.2, -0.25], [-1.3, 6.8, -0.5]], crown = [[0, 5.7, 0], [3.7, 3.7, 3.6], 1.04];
    const list = [...heads(13, crown, -0.72, 1.5, { uneven: 0.16 }), [[0.2, 7.0, 0], 1.6]];
    return mergeGeometries([...bole(line, [0.25, 0.225, 0.205, 0.165, 0.1, 0.055, 0.015], chestnutBark, chestnutFoot), tube(two, [0.12, 0.115, 0.075, 0.025], chestnutBark, { sides: 6, span: 2.6, twist: 1.2 }), ...carried(list, [line, two], chestnutBark, { every: 2, thick: 0.09, crook: 0.35, steep: 0.7, lo: 2.2, bow: 0.06 }), ...billows(14, list, crown, 2.5, { each: 5 })]);
  }),
  tall: apart(9068, 0, 1, () => {
    const line = [[0, 0, 0], [-0.1, 1.7, 0.05], [0.03, 3.2, 0.02], [0.1, 4.4, 0.1], [0, 6.6, 0], [0.2, 9.2, 0.1]], crown = [[0.1, 7.0, 0], [2.7, 3.2, 2.7], 1.06], list = [...heads(11, crown, -0.75, 1.35, { uneven: 0.18 }), [[0.15, 8.0, 0], 1.3]];
    return mergeGeometries([...bole(line, [0.2, 0.175, 0.155, 0.13, 0.08, 0.015], chestnutBark, { ...chestnutFoot, rings: 0.4, sides: 8 }), ...carried(list, [line], chestnutBark, { every: 2, thick: 0.075, crook: 0.35, steep: 0.9, lo: 3.8, bow: 0.06 }), ...billows(14, list, crown, 2.45, { each: 5.6 })]);
  }),
};
// A weeping bough on one card (tile [5]): it leaves the wood at `from`, runs out `len` metres the way `a` points,
// climbing by `climb`, and its twigs hang down. `roll` turns the card round the bough, so that a crown
// is never made of cards all seen edge on. `crown` is [centre, radii, light, tint], for the shading.
function bough(from, a, climb, len, roll, [centre, radii, light, tint = [1, 1, 1]], high = len, turned = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(BOUGH_CUT.flatMap(([u, v]) => [u * len, (v + BOUGH_FOOT - 1) * high, 0]), 3));      // the foot of the bough is where the card turns
  g.setAttribute('normal', new THREE.Float32BufferAttribute(BOUGH_CUT.flatMap(() => [0, 0, 1]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(BOUGH_CUT.flat(), 2));
  g.setIndex([5, 0, 1, 5, 1, 2, 5, 2, 3, 5, 3, 4]);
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
// Birch: a thin white trunk, dark at the foot and never quite straight, that can be followed up through the crown; thin dark limbs that climb steeply from it, each with a few boughs that hang over at
// its end, long ones and short ones, and the sky between one limb's and the next. Some grow as two stems from one foot.
const birchBark = (() => { const white = col(0xf4f1e8), foot = col(0x5a544c); return (out, x, y) => out.copy(foot).lerp(white, Math.max(0, Math.min(1, y / 1.3))); })();
const birchWood = plain(0x75675c, SMOOTH), birchTint = [0.98, 0.98, 1];
const birchLeaves = (crown, len, loose = 4) => (end, a, climb, f, parts, from) => {
  const high = Math.max(0, Math.min(1, (end[1] - crown[0][1]) / crown[1][1])), small = 1 - 0.45 * high;      // the veil gets narrower to the top
  for (let i = 0; i < 2; i++) {
    const l = len * small * (i ? 0.7 + rnd() * 0.25 : 0.95 + rnd() * 0.2), k = 1 - i * 0.35;       // the first is the biggest: it is the one that the lower levels keep
    parts.push(bough(from.map((v, j) => v + (end[j] - v) * k), a + (i ? (i % 2 ? -1 : 1) * (0.5 + rnd() * 1.3) : (rnd() - 0.5) * 0.7), climb * 0.35 + rnd() * 0.25, l, (rnd() - 0.5) * 1.1, crown, l * (1.15 + rnd() * 0.45)));
  }
  for (let i = 0; i < loose; i++) {              // and between them loose leaves on twigs too fine to see, upright and narrow: they make one veil of the boughs
    const b = a + i * 1.8 + rnd(), out = (0.2 + rnd() * 0.45) * small, at = [end[0] + Math.cos(b) * out, end[1] + 0.15 - i * 0.22 - rnd() * 0.3, end[2] + Math.sin(b) * out];
    parts.push(puff(1, 1, at, [Math.cos(b), 0.15 + rnd() * 0.3, Math.sin(b)], 1.571 + (rnd() - 0.5) * 0.7, len * small * (2.25 + rnd() * 0.5), { dome: 0.14, clump: [end[0], end[1] - 0.7, end[2]], crown, deep: 1 }));
  }
};
const birch = {
  single: apart(9001, 624, 0.97, () => {
    const line = [[0, 0, 0], [0.13, 2.7, 0.06], [-0.03, 5.4, 0.14], [0.14, 7.6, 0], [0.04, 9.4, 0.1]], crown = [[0.05, 6.1, 0.05], [1.9, 3.8, 1.9], 1.22, birchTint];
    return mergeGeometries([...bole(line, [0.125, 0.105, 0.078, 0.045, 0.012], birchBark, { sides: 6, tile: 4, span: 2.2 }), ...limbed(line, birchWood, limbsUp(14, 2.9, 8.7, 1.25, 0.25, [0.8, 1.15], [0.5, 1.0], 0.03), { forks: [0.5] }, birchLeaves(crown, 1.13))]);
  }),
  twin: apart(9002, 696, 0.97, () => {
    const one = [[0.07, 0, 0], [0.3, 2.6, 0.1], [0.55, 5.4, 0.05], [0.95, 7.5, 0.3], [1.0, 9.2, 0.2]], two = [[-0.05, 0, 0.02], [-0.42, 2.5, -0.1], [-0.7, 4.9, -0.32], [-1.2, 7.0, -0.4], [-1.25, 8.8, -0.6]], crown = [[0, 6.1, 0], [2.3, 3.8, 2.0], 1.22, birchTint];
    return mergeGeometries([...bole(one, [0.115, 0.095, 0.072, 0.042, 0.012], birchBark, { sides: 5, tile: 4, span: 2.2 }), ...bole(two, [0.1, 0.085, 0.064, 0.038, 0.012], birchBark, { sides: 5, tile: 4, span: 2.2 }),
      ...limbed(one, birchWood, limbsUp(8, 3.1, 8.5, 1.15, 0.25, [0.75, 1.15], [0.5, 1.0], 0.028), { forks: [0.5] }, birchLeaves(crown, 1.2, 3)),
      ...limbed(two, birchWood, limbsUp(7, 2.9, 8.1, 1.1, 0.25, [0.75, 1.15], [0.5, 1.0], 0.028), { forks: [0.5] }, birchLeaves(crown, 1.17, 3))]);
  }),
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
  weeping: apart(9003, 960, 0.85, () => {
    const line = [[0, 0, 0], [0.2, 1.3, 0.14], [0.42, 2.5, 0.05], [0.25, 4.0, 0.3], [0.5, 5.6, 0.2], [0.35, 7.2, 0.35]], crown = [[0.2, 5.1, 0], [3.7, 3.7, 3.7], 1.08, willowTint];
    return mergeGeometries([...bole(line, [0.34, 0.29, 0.26, 0.17, 0.1, 0.03], willowBark, { roots: 4 }),
      ...[[2.1, 0.35, 3.3, 0.9, 0.7, 0.15], [2.3, 2.2, 3.4, 1.0, 0.75, 0.15], [2.4, 4.3, 3.5, 0.9, 0.8, 0.16], [3.9, 5.5, 2.6, 0.9, 0.6, 0.09], [4.3, 1.3, 2.4, 1.0, 0.7, 0.08]].map(([y, a, len, climb, to, r]) => { const points = reach(atHeight(line, y), a, climb, to, len, 3, 0.4); return tube(points, [r, r * 0.75, r * 0.5, 0.02], willowBark, { sides: 5, span: 9 }); }),
      ...willowCrown(55, -0.62, 2.5, crown)]);
  }),
  upright: apart(9004, 720, 0.94, () => {
    const line = [[0, 0, 0], [-0.22, 2.0, 0.08], [-0.2, 3.8, 0.25], [0.1, 5.6, 0.1], [0, 7.2, 0.35], [0.15, 8.7, 0.3]], crown = [[-0.1, 6.7, 0.2], [2.7, 3.6, 2.7], 1.08, willowTint];
    return mergeGeometries([...bole(line, [0.24, 0.2, 0.175, 0.12, 0.07, 0.02], willowBark, { roots: 3 }),
      ...[[3.3, 0.3, 3.2, 1.0, 0.8, 0.1], [3.7, 3.3, 3.3, 1.05, 0.8, 0.1], [4.6, 1.9, 2.6, 1.0, 0.85, 0.08], [5.4, 4.9, 2.4, 1.0, 0.8, 0.07]].map(([y, a, len, climb, to, r]) => { const points = reach(atHeight(line, y), a, climb, to, len, 3, 0.35); return tube(points, [r, r * 0.75, r * 0.5, 0.02], willowBark, { sides: 4, span: 9 }); }),
      ...willowCrown(46, -0.62, 2.3, crown)]);
  }),
};
// Hazel: a shrub of the thickets, a fountain of thin stems from one foot that rise steeply and arch over, leafed down most of their length into one broad, uneven bush. `stems` are [which way, how long, climb at the end].
const hazelBark = plain(0x6a5d4c, SMOOTH);
function hazelBush(stems, high, size, { thick = 0.06, each = 4.6, round = 0.155, light = 0.97, tint = [1.05, 1.03, 0.82] } = {}) {
  const parts = [], list = [], crown = [[0, high * 0.45, 0], [high * 0.42, high * 0.6, high * 0.42], light, tint];
  for (const [a, len, to] of stems) {
    const points = reach([Math.cos(a) * 0.12, -0.1, Math.sin(a) * 0.12], a, 1.4 + (rnd() - 0.5) * 0.12, to, len, 3, 0.12);
    parts.push(tube([points[0], onLine(points, 0.5)[0], points[3]], [thick, thick * 0.65, 0.012], hazelBark, { sides: 3, span: 9 }));
    for (const [f, big] of [[0.42, 0.95], [0.7, 1.05], [0.92, 0.75]]) list.push([onLine(points, f)[0], high * round * big * (0.85 + rnd() * 0.3)]);
  }
  return mergeGeometries([...parts, ...billows(1, list, crown, size, { each, stray: 5 })]);
}
const hazel = {
  tall: apart(9046, 411, 1, () => hazelBush([[0.2, 8.0, 0.95], [1.2, 6.4, 0.45], [2.0, 8.4, 1.1], [3.1, 6.0, 0.25], [3.9, 7.8, 0.8], [4.9, 6.4, 0.55], [5.6, 4.8, 0.1]], 7.6, 3.4)),
  low:  apart(9047, 308, 1, () => hazelBush([[0.4, 5.2, 0.6], [1.5, 5.9, 0.95], [2.7, 4.8, 0.35], [3.7, 5.7, 0.85], [4.7, 4.2, 0.15], [5.7, 5.4, 1.0]], 5.4, 2.9, { each: 7 })),
};
// What stands under the trees, drawn at a fifth to two fifths of this size: a young beech with a few wide sprays, and a bush of any broad leaf. Their leaves are as much bigger here, to be as big there.
function youngBeech() {
  const line = [[0, -0.2, 0], [0.3, 3.4, -0.16], [-0.05, 6.6, 0.2], [0.2, 9.3, 0]], crown = [[0, 5.2, 0], [2.6, 4.8, 2.6], 1.1];
  const parts = [tube(line, [0.12, 0.085, 0.05, 0.015], beechBark, { sides: 3, span: 9 })];
  for (let i = 0; i < 9; i++) {
    const f = i / 8, from = atHeight(line, 1.9 + 7.0 * f + (rnd() - 0.5) * 0.5), a = i * 2.4 + (rnd() - 0.5) * 1.1, climb = 0.4 + 0.45 * f + (rnd() - 0.5) * 0.25, len = (1.9 - 1.3 * f) * (0.75 + rnd() * 0.5), end = reach(from, a, climb, climb - 0.2, len, 1)[1];
    const clump = [end[0] - Math.cos(a) * 0.3, end[1] - 0.6, end[2] - Math.sin(a) * 0.3], up = 1.1 + rnd() * 0.5, face = [Math.cos(a) * 0.55, up, Math.sin(a) * 0.55];
    parts.push(twig(from, end, 0.035, beechBark), puff(1, i % 3 ? 1 + i % 2 : 0, end, face, rnd() * 6.283, (i % 3 ? 4.6 : 3.7) - f, { round: false, dome: 0.2, clump, crown }));
    if (i % 2 === 0) { const b = a + (rnd() < 0.5 ? 1 : -1) * 1.3; parts.push(puff(1, 3, [end[0] * 0.6 + from[0] * 0.4 + Math.cos(b) * 0.5, end[1] * 0.6 + from[1] * 0.4, end[2] * 0.6 + from[2] * 0.4 + Math.sin(b) * 0.5], [Math.cos(b), 0.9, Math.sin(b)], rnd() * 6.283, 4.6 - f, { clump, crown })); }
  }
  return mergeGeometries(parts);
}
// Dead trees left standing: a trunk broken off part of the way up, with one of its limbs still on it, the bare spar of a dead spruce with its branches on, or just a tall splintered stump.
const deadWood = (() => { const grey = col(0xa59f93); return (out, x, y) => out.copy(grey).multiplyScalar(0.72 + 0.28 * Math.min(1, y / 6)); })();
// Where a trunk broke: splinters of very unequal length standing up round its end, thin and leaning, pale where the wood is fresh, one side torn far down.
const freshWood = plain(0xb59c78);
const splinters = ([x, y, z], r, long, many) => [...Array(many)].map((_, i) => {
  const a = i / many * 6.283 + wild(0.25), high = long * (0.12 + 0.88 * (rnd() * (0.55 + 0.45 * Math.cos(a))) ** 1.4), c = Math.cos(a), s = Math.sin(a), out = 0.9 + wild(0.3), aside = wild(0.5) * r;
  return tube([[x + c * r * 0.78, y - 0.25, z + s * r * 0.78], [x + c * r * 0.85, y + high * 0.4, z + s * r * 0.85], [x + c * r * out - s * aside, y + high, z + s * r * out + c * aside]], [r * 0.42, r * 0.28, 0.004], i % 3 ? deadWood : freshWood, { sides: 3, span: 99 });
});
const bare = (from, a, len, r, rise) => { const at = boughLine(from, a, len, rise, rise + wild(0.5), wild(0.25)); return tube([at(0), at(0.5), at(1)], [r, r * 0.6, 0.008], deadWood, { sides: 3, span: 99 }); };
const snag = {
  broken: apart(9120, 0, 1, () => {
    const line = [[0, 0, 0], [0.12, 2.2, 0.05], [0.02, 4.4, -0.08], [0.2, 6.4, 0.02]];
    return mergeGeometries([needleTrunk(line, 0.18, deadWood, { slim: 0.35, tip: 0.05 }), ...splinters(line[3], 0.075, 0.8, 5),
      tube([atHeight(line, 3.9), [-0.55, 4.7, 0.3], [-0.75, 5.6, 0.65], [-1.25, 6.5, 0.6]], [0.085, 0.065, 0.045, 0.012], deadWood, { sides: 5, span: 99 }), bare([-0.55, 4.7, 0.3], 2.4, 0.9, 0.03, 0.2), bare([-0.75, 5.6, 0.65], 1.2, 0.7, 0.022, 0.6),
      ...[[2.3, 5.2, 0.5], [3.1, 1.1, 0.95], [4.9, 0.2, 0.8], [5.5, 3.6, 0.55]].map(([y, a, l]) => bare(atHeight(line, y), a, l, 0.032, wild(0.4)))]);
  }),
  spar: apart(9121, 52, 1, () => {
    const line = [[0, 0, 0], [-0.08, 3.5, 0.06], [0.1, 7, 0], [0.02, 9.6, 0.12]], wood = [needleTrunk(line, 0.17, deadWood)], cards = [];
    for (let i = 0; i < 26; i++) {
      const f = i / 25, y = mix(2.0, 9.2, f) + wild(0.12), a = i * 2.4 + wild(0.6), l = (1.6 - f * 1.1) * (0.45 + rnd() * 0.75);
      if (i % 2) wood.push(bare(atHeight(line, y), a, l * 0.75, 0.034 - 0.016 * f, -0.2 + wild(0.35))); else cards.push([-2, deadBranch(atHeight(line, y), a, l, -0.05 - rnd() * 0.4, 2)]);
    }
    return needleTree(wood, cards, () => 1);
  }),
  stump: apart(9122, 6, 1, () => {
    const line = [[0, 0, 0], [0.05, 1.1, 0.02], [0.02, 2.0, 0.05]];
    return mergeGeometries([needleTrunk(line, 0.2, deadWood, { slim: 0.12, tip: 0.13, span: 1.7, sides: 8, foot: 1.2, flare: 0.3 }), ...splinters(line[2], 0.145, 1.1, 8)]);
  }),
};

// The thin young trees of a dense stand. There are three times as many of them as of all others, and most stand behind
// each other, so they are made of few triangles and, above all, of little leaf: the area of the cards is what a frame
// in a wood costs. Hence few and long sprays. One shape for each look of the wood; what
// makes neighbours differ is that none is the same from two sides, and how each is stretched and leans (stanceOf()).
// Of a broadleaf's cards, the lower quality levels keep the top three and then the biggest third first (thinLeaves()), so that every twig has some.
// The stem ends inside the topmost card, so that it never stands out bare.
// Which one a pole takes, a patch of ground (POLES) decides as a whole: poleShape() in src/woods.js.
// The conifers among them. Only the pine's stem bends, their dead branches are the pictures that tall conifers have (deadBranch()), and what the lower levels keep is not left to
// the height: the cards say it themselves, by their rank (needleTree()).
function needlePole(line, thick, bark, dead, cards, kept) {
  const wood = [halfTile(tube([[0, -0.4, 0], ...line], [thick * 1.25, thick, ...line.slice(1, -1).map((p, i) => thick * (0.72 - 0.26 * i)), 0.012], bark, { sides: 4, span: 3.6 }), 4)];
  const [many, from, to, long, sag] = dead;
  for (let i = 0; i < many; i++) cards.push([-2, deadBranch(atHeight(line, mix(from, to, (i + rnd()) / many)), i * 2.4 + wild(0.6), long * (0.5 + rnd() * 0.8), sag + wild(0.2))]);
  return [wood, cards, kept];
}
const pole = {
  // Spruce and fir: a long narrow crown, thin towards its foot, over a bare stem with dead branches from where your eyes are upwards.
  dark: apart(9131, 0, 1, () => {
    const line = [[0, 0, 0], [0.04, 5, -0.03], [0, 9.8, 0]], tint = [1.42, 1.38, 1.3], cards = crest(line, 0.55, tint, 1);
    for (let i = 0, n = 0; n < 34; i++) {              // in twos and threes, at uneven heights, closer towards the top, each a flat card rolled about its wood
      const h = 1 - Math.pow(1 - n / 34, 1.35), y = mix(3.5, 9.5, h) + wild(0.12), turn = i * 1.9 + wild(0.5), many = i % 2 ? 2 : 3;
      for (let b = 0; b < many && n < 34; b++, n++) {
        const len = (0.42 + 1.1 * Math.pow(1 - h, 0.85) * (h < 0.12 ? 0.7 : 1)) * (0.7 + rnd() * 0.55), rise = (h < 0.75 ? mix(-0.45, 0, h / 0.75) : mix(0, 0.7, (h - 0.75) / 0.25)) + wild(0.16);
        const at = boughLine(atHeight(line, y + wild(0.24)), turn + (b + wild(0.25)) / many * 6.283, len, rise, rise + 0.25, wild(0.14));
        cards.push([(n * 0.618034) % 1, spray(at, 0.18 + len * 1.05, (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.7), 0.92 + 0.14 * h + wild(0.08), tint, len > 0.95)]);
      }
    }
    cards.push(...inside(line, 3.6, 9.2, 30, 0.09, 1.35, 0.82, tint));
    const [wood, all] = needlePole(line, 0.105, spruceBark, [4, 0.9, 4.2, 0.85, -0.15], cards);
    return needleTree(wood, all, share => 0.3 + 0.7 * share);
  }),
  // Larch: light and soft, many short branches from low down, as those of a tall one, and the sky through all of it.
  // The topmost stay at every level, or the stem would end in a bare spike.
  larch: apart(9134, 0, 1, () => {
    const line = [[0, 0, 0], [-0.04, 5, 0.04], [0, 9.9, 0]], cards = [];
    for (let i = 0; i < 55; i++) {
      const t = 1 - i / 54, len = (0.36 + 0.78 * Math.pow(1 - t, 0.7) * (t < 0.12 ? 0.75 : 1)) * (0.7 + rnd() * 0.6), rise = mix(-0.2, 0.65, t) + wild(0.35), light = 0.92 + 0.14 * t + wild(0.12);
      const at = boughLine(atHeight(line, mix(2.4, 9.75, t) + wild(0.1)), i * 2.4 + wild(0.5), len, rise, rise + 0.2, wild(0.15)), roll = (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.85);
      cards.push([i < 6 ? -1 : (i * 0.618034) % 1, larchBranch(at, 0.55 + len * 0.57, roll, light)]);
    }
    cards.push(...inside(line, 2.7, 9.5, 14, 0.08, 0.66, 0.9, larchTint, 6));
    return needleTree(...needlePole(line, 0.088, larchBark, [6, 0.9, 4.6, 0.85, 0], cards, share => 0.35 + 0.65 * share));
  }),
  // Pine: it needs the most light, so its crown is the shortest: a few loose clumps on thin limbs, the lowest of them one-sided, and under it a long bare stem with dead branches.
  pine: apart(9132, 0, 1, () => {
    const line = [[0, 0, 0], [0.2, 4.4, 0.08], [0.1, 9.5, 0]], cards = [], wood = [];
    for (const [i, [y, a, out, up, size, fans]] of [[9.45, 0.4, 0, 0.1, 1.3, 1], [9.0, 2.6, 0.45, 0.4, 1.15, 1], [8.7, 5.2, 0.6, 0.4, 1.4, 1], [8.0, 0.7, 0.85, 0.5, 1.55, 1], [7.5, 3.3, 0.8, 0.5, 1.55, 2], [6.8, 5.3, 0.95, 0.45, 1.25, 1], [6.0, 2.2, 0.75, 0.35, 1.05, 1], [4.7, 1.2, 0.85, 0.2, 0.95, 1]].entries()) {
      const foot = atHeight(line, y), end = [foot[0] + Math.cos(a) * out, foot[1] + up, foot[2] + Math.sin(a) * out];
      if (out) wood.push(tube([foot, end], [0.028, 0.01], pineBark, { sides: 3, span: 99 }));
      cards.push(...pineClump(end, size, a, [0.1, 7.8, 0], i / 10, fans, true));
    }
    const [stem, all] = needlePole(line, 0.1, pineBark, [4, 1.1, 5.4, 0.75, 0.05], cards);
    return needleTree([...stem, ...wood], all, share => 0.4 + 0.6 * share);
  }),
  // Beech, hornbeam, oak: a thin stem that sways to the light, with thin side branches from low down that rise and arch over, longest at the middle of its height, two or three small sprays
  // of leaves along each, and a leading shoot.
  leafy: apart(9033, 0, 1, () => {
    const line = [[0, -0.2, 0], [0.05, 1.5, -0.03], [0.13, 3.2, -0.04], [0.14, 4.9, 0.05], [0.22, 7.2, 0.05], [0.14, 9.3, 0.16]], crown = [[0.12, 6.5, 0], [1.6, 3.9, 1.6], 1.5], n = 15;
    const parts = [tube(line, [0.084, 0.07, 0.058, 0.045, 0.027, 0.008], beechBark, { sides: 4, span: 5.2 })];
    for (let i = 0; i < n; i++) {              // thin twigs, close together in the upper half, and at the end of each one or two small round sprays that hide it
      const f = Math.pow(i / (n - 1), 0.72), y = 2.2 + 6.8 * f + (rnd() - 0.5) * 0.5, len = (0.35 + 0.75 * Math.sin(3.14 * (0.15 + 0.78 * f))) * (0.7 + rnd() * 0.5), a = i * 2.4 + (rnd() - 0.5) * 1.1, climb = 0.45 + 0.4 * f + (rnd() - 0.5) * 0.3;
      const from = atHeight(line, y - len * 0.5), end = reach(from, a, climb, climb, len, 1)[1], clump = [end[0] - Math.cos(a) * 0.15, end[1] - 0.35, end[2] - Math.sin(a) * 0.15];
      parts.push(twig(from, end, 0.012, beechBark), puff(1, 1 + i % 2, [end[0], end[1] + 0.12, end[2]], [Math.cos(a) * 0.6 + rnd() * 0.6 - 0.3, 1, Math.sin(a) * 0.6 + rnd() * 0.6 - 0.3], rnd() * 6.283, 2.25 + rnd() * 0.5, { dome: 0.2, clump, crown }));
      if (f > 0.2 || i % 2) { const b = a + (rnd() < 0.5 ? 1 : -1) * (0.7 + rnd() * 0.6), tip = 0.1 + rnd() * 0.8; parts.push(puff(1, i % 2 ? 3 : 2, [end[0] * 0.8 + from[0] * 0.2 + Math.cos(b) * 0.25, end[1] - 0.2, end[2] * 0.8 + from[2] * 0.2 + Math.sin(b) * 0.25], [Math.cos(b), tip, Math.sin(b)], rnd() * 6.283, 2.4 + rnd() * 0.6, { dome: 0.18, clump, crown })); }
    }
    const top = line.at(-1);
    parts.push(puff(1, 3, [top[0], top[1] + 0.1, top[2]], [0.5, 0.8, 0.4], 1, 2.8, { dome: 0.25, clump: [top[0], top[1] - 0.6, top[2]], crown }), puff(1, 3, [top[0], top[1] - 0.25, top[2]], [-0.8, 0.3, -0.5], 2, 2.9, { clump: [top[0], top[1] - 0.6, top[2]], crown }));
    return mergeGeometries(parts);
  }),
  // Birch: a thin white stem out of true, thin branches that climb from it, and short boughs that hang from their ends.
  birch: apart(9035, 0, 1, () => {
    const line = [[0, -0.2, 0], [0.12, 2.0, 0.05], [0.3, 4.3, 0.08], [0.42, 6.8, 0.3], [0.68, 9.2, 0.32]], crown = [[0.45, 6.3, 0.2], [1.4, 3.9, 1.4], 1.28, birchTint], dead = plain(0x5a4a40, SMOOTH);
    const parts = [tube(line, [0.078, 0.062, 0.048, 0.03, 0.008], birchBark, { tile: 4, sides: 4, span: 2.4 })];
    for (let i = 0; i < 3; i++) { const a = i * 2.4 + rnd(), from = atHeight(line, 1.7 + i * 0.7 + rnd() * 0.4); parts.push(leafTwig(from, a, 0.4 + rnd() * 0.4, 0.4 + rnd() * 0.5, 0.012, dead)); }
    for (let i = 0; i < 20; i++) {
      const f = i / 19, y = 2.7 + 6.2 * f, len = (0.35 + 0.75 * Math.sin(3.14 * (0.15 + 0.75 * f))) * (0.6 + rnd() * 0.7), a = i * 2.4 + (rnd() - 0.5) * 1.2, from = atHeight(line, y), end = reach(from, a, 0.95, 0.95, len, 1)[1], l = (0.9 - 0.2 * f) * (0.75 + rnd() * 0.5);
      if (f < 0.85) parts.push(twig(from, from.map((v, k) => v + (end[k] - v) * 0.85), 0.013, birchWood));
      parts.push(bough(from.map((v, k) => v + (end[k] - v) * 0.65), a + (rnd() - 0.5) * 0.8, 0.3 + rnd() * 0.3 + 0.2 * f * f, l, (rnd() - 0.5) * 1.3, crown, l * (1.1 + rnd() * 0.4)));
      if (i % 4 < 3) parts.push(puff(1, 1 + i % 2, [end[0] * 0.8 + from[0] * 0.2, end[1] - 0.15, end[2] * 0.8 + from[2] * 0.2], [Math.cos(a), 0.2 + rnd() * 0.4, Math.sin(a)], i % 2 ? rnd() * 0.8 - 0.4 : 1.571 + rnd() * 0.8 - 0.4, 1.9 - 0.4 * f + rnd() * 0.3, { clump: [from[0], end[1] - 0.6, from[2]], crown }));      // loose leaves that join the boughs up
    }
    return mergeGeometries(parts);
  }),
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
// How wide a far tree's card is at each of its ROWS + 1 rows of corners, from the foot up, as a share of its widest: no wider than the tree is there, seen from any side, or a third of the card would be empty, which costs nearly as much as leaves.
// Between two rows a card's edge is straight, and so are those of the shape's triangles: so it is enough to ask at their corners, and where they pass a row. `room` is what is left free, in metres.
const ROWS = 4, FINE = 12;                       // FINE: in how many steps between two rows it is asked
function widths(geo, half, top, room) {
  const { array: x } = geo.attributes.position, index = geo.index.array, up = ROWS / (top - LOW), need = new Float32Array(ROWS * FINE + 1);       // need: how far out the shape reaches at each step
  const ask = (n, r) => { if (r > need[n]) need[n] = r; };
  for (let i = 0; i < index.length; i++) {
    const a = 3 * index[i], b = 3 * index[i % 3 === 2 ? i - 2 : i + 1], from = (x[a + 1] - LOW) * up, to = (x[b + 1] - LOW) * up;
    if (from >= 0) { const n = Math.min(ROWS * FINE - 1, Math.floor(from * FINE)), r = Math.sqrt(x[a] * x[a] + x[a + 2] * x[a + 2]); ask(n, r); ask(n + 1, r); }
    for (let n = Math.max(0, Math.ceil(Math.min(from, to))); n < Math.max(from, to); n++) { const k = (n - from) / (to - from); ask(n * FINE, Math.hypot(x[a] + (x[b] - x[a]) * k, x[a + 2] + (x[b + 2] - x[a + 2]) * k)); }
  }
  const wide = new Array(ROWS + 1).fill(1), asks = [...need].map(r => (r + room) / half);
  // From the full width every row is let in by turns, each time a part of what it can, so that no row takes it all.
  for (let turn = 0; turn < 40; turn++) for (let n = 0; n <= ROWS; n++) {
    let least = asks[n * FINE];
    for (let j = 1; j < FINE; j++) {
      const k = j / FINE;
      if (n > 0) least = Math.max(least, (asks[(n - 1) * FINE + j] - wide[n - 1] * (1 - k)) / k);
      if (n < ROWS) least = Math.max(least, (asks[n * FINE + j] - wide[n + 1] * k) / (1 - k));
    }
    wide[n] += (Math.min(1, least) - wide[n]) * (turn < 30 ? 0.2 : 1);
  }
  return wide;
}
function takePictures(kinds) {
  const WIDE = 2560, SPARE = 3, UNDER = 16;        // pixels: the texture's width, and what is left free round a tree, and under a row, or in the smaller copies the feet in it would show over the tops in the next
  // Each picture is as big as the shape is from any side, or the empty rest would cost as much to draw as the tree. `half`, `top`: metres; `w`, `h`: pixels.
  const frames = kinds.map(({ geo, lod, spec: kind, shape }) => {
    const p = geo.attributes.position, { fine } = lod, sides = kind === SPECIES.pine || kind === SPECIES.pole || shape === 'forked' ? 12 : 8;
    let half = 0, top = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > LOW) { half = Math.max(half, Math.hypot(p.getX(i), p.getZ(i))); top = Math.max(top, p.getY(i)); }
    const w = 2 * Math.ceil(half * fine + SPARE), h = Math.ceil((top - LOW) * fine + SPARE);
    return { geo, lod, kind, shape, sides, w, h, half: w / 2 / fine, top: LOW + h / fine, wide: widths(geo, w / 2 / fine, LOW + h / fine, SPARE / fine), x: 0, y: 0 };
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
      const times = Math.max(1, 2 * lod.fine * pixel * lod.fade[0] / (lod.mostly * (kind.tall ?? 1)));
      cutAfar.value.set(Math.log2(times), times > 1 ? times / 2 : 0, lod === THICKET || shape === 'larch' ? 0.34 : kind === SPECIES.pine ? 0.15 : 0.26);      // the last measured: as much of it is left as of the shape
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
  return { map: target.texture, take, frames: frames.map(({ x, y, w, h, half, top, sides, wide }) => ({ at: [x / WIDE, y / high, w / WIDE, h / high], half, top, sides, wide })) };
}
// Which side of a far tree you see, and the card with the picture of it, in the tree's own directions: so its lean and how it is stretched hold for the
// picture as for the shape. The pictures go by number (`lets.x`), up to MOST, the same on every course, or each would have shaders of its own.
const MOST = 40;
const FACING = /* glsl */`
  attribute vec4 box;
  attribute vec3 lets;
  attribute float turn;
  uniform vec3 uThin;
  uniform vec4 uShaded, uPicture[${MOST}], uLike[${2 * MOST}], uWide[${2 * MOST}];
  varying vec2 vNext;
  // Where the point u (0 to 1) of the picture from side n lies in the row of all of a shape's. Over half a turn on, it is the same one the other way round.
  float inRow(float n, float u, float sides) { n = mod(n, 2.0 * sides); return n < sides ? n + u : n - sides + 1.0 - u; }`;
const FACE = /* glsl */`
  int own = int(lets.x);
  vec4 like = uLike[2 * own], frame = uLike[2 * own + 1], picture = uPicture[own];
  vec3 toEye = cameraPosition - instanceMatrix[3].xyz, treeX = instanceMatrix[0].xyz, treeZ = instanceMatrix[2].xyz;
  vec2 eyeward = vec2(dot(treeX, toEye), dot(treeZ, toEye)), side = normalize(eyeward / vec2(dot(treeX, treeX), dot(treeZ, treeZ))), across = vec2(side.y, -side.x);
  int row = int(position.y * ${ROWS}.0 + 0.5);
  float wide = uWide[2 * own + row / 4][row % 4], aside = position.x * 2.0 * frame.y * wide, u = 0.5 + (uv.x - 0.5) * wide;       // aside: metres
  // The nearest of the sides, the next nearest, and how much that one shows already: none, but for the stretch where they change, and half of it at its middle.
  float way = atan(side.x, side.y) * RECIPROCAL_PI * frame.w, nearest = floor(way + 0.5), off = way - nearest;
  vMapUv = picture.xy + vec2(inRow(nearest, u, frame.w), uv.y) * picture.zw;
  vNext = vec2(picture.x + inRow(nearest + (off < 0.0 ? -1.0 : 1.0), u, frame.w) * picture.z, max(0.0, 0.5 - (0.5 - abs(off)) / ${NEXT.toFixed(2)}));`;
// The side of a tree that you see faces you, bulges out to the left and right and leans up a little: with the sun
// behind you it is bright, and against the sun it is dark. The card is lit as that, from wherever you look.
const ROUND = /* glsl */`
  eyeward = normalize(eyeward);
  vec2 bulge = vec2(eyeward.y, -eyeward.x) * aside * 0.15 + eyeward * frame.x;
  vec3 objectNormal = normalize(vec3(bulge.x, 0.55, bulge.y));`;
// Each species: its shapes, and whether it is drawn from far away. Which of them a tree takes, how tall it stands and how far it leans, is GROWTH in src/woods.js, for src/world.js asks that too.
const SPECIES = {
  spruce: { shapes: spruce, far: true },
  young:  { shapes: young, far: true },
  fir:    { shapes: fir, far: true },
  larch:  { shapes: larch, turning: 0.1, far: true },
  pine:   { shapes: pine, far: true },
  beech:  { shapes: beech, far: true },
  oak:    { shapes: oak, far: true },
  hornbeam: { shapes: hornbeam, far: true },
  maple:  { shapes: maple, far: true },
  ash:    { shapes: ash, far: true },
  chestnut: { shapes: chestnut, far: true },
  birch:  { shapes: birch, turning: 0.12, far: true },
  willow: { shapes: willow, far: true },
  hazel:  { shapes: hazel, far: true },
  pole:   { shapes: pole, far: true },
  snag:   { shapes: snag, far: null },             // too thin to see from far away
};
for (const kind in SPECIES) SPECIES[kind].tall = GROWTH[kind].tall ?? 1;

// Which species a tree is, and which of its shapes it takes, src/woods.js says.
export { speciesOf, shapeOf };

// ───────────────────────── Planting ─────────────────────────
// No two trees of a shape stand alike: each has its own size, girth, lean (stanceOf()) and cast of green, and
// neighbours share a little of their colour, so a stand reads as a stand.
const standFor = kind => (t, d, tint) => {
  const { wide, high, deep, tiltX, tiltZ } = stanceOf(t, kind), { turning } = SPECIES[kind];
  d.position.set(t.x, groundAt(t.x, t.z) - SUNK, t.z);
  d.rotation.set(tiltX, t.rot, tiltZ);
  d.scale.set(wide, high, deep);
  tint.setHSL(0.17 + noise(t.x / 140 + 40, t.z / 140 + 80) * 0.09 + t.hue * 0.08, 0.15 + 0.17 * own(t, 6), 0.66 + t.lit * 0.32);
  if (turning && own(t, 7) < turning) { tint.r *= 1.14; tint.b *= 0.7; }      // a few are already yellowing
  if (kind === 'pole' && own(t, 13) < 0.035) tint.setRGB(1.15, 0.84, 0.62);                  // here and there one has died, its needles or leaves still on it, brown
  return true;
};
// Trees are detailed inside `near` and simple from there out to FAR, in patches of `size` metres. There they end, but each at a distance of its own, up to EDGE[0] metres on, and over
// EDGE[1] metres: a whole patch at once would be seen to appear, for a wood on a crest stands out against the mist at any distance.
// Thicket growth is far too dense to draw in detail at any distance, so it turns simple sooner.
// Between the two, across `fade` (a distance and a band round it), one dissolves into the other,
// a whole patch at a time.
// `mostly`: how big a tree there is, its shape being 1 (and a species' `tall` on top of it); `fine`: how many pixels of its picture go to a metre of the shape.
const FAR = 470, EDGE = [80, 40], FOREST = { size: PATCH, mostly: 1.13, fine: 16, fade: [138, 30], reach: 'forest', thin: ['trees', it => it.t.pole === false ? 0.7 + 0.3 * own(it.t, 8) : 0.7 * own(it.t, 8)] }, THICKET = { size: 80, mostly: 0.55, fine: 12, fade: [115, 30], reach: 'thicket' };
const POLES = { size: POLE_PATCH, mostly: 0.8, fine: 22, fade: [64, 20], reach: 'pole', far: 280, thin: ['poles', it => own(it.t, 8)] };        // thin, and many: pictures from much nearer by, and none in the far haze, where the tall trees make the wood
// `thin` is the order in which the far ones are left out at the lower levels (see instances()): of the tall trees, those of the stands first.
// What makes a picture as bright as its shape and of the same colour, seen against the sun, across it and with it behind you. A picture is lit as
// one smooth front, where the shape is a thousand leaves that lie every way, half of them in each other's shade. So each has five numbers:
// how much red, green and blue it has next to the shape; how much sun its leaves let through, as a share of the shape's; and how far it faces you (ROUND: 0 is
// not at all, straight up; a crown that light goes through differs little from its bright side to its dark one, and has little or less than none).
// Measured on some hundred trees a shape or more, with both in the change-over band: change a crown or its light, and measure again. How, is in CLAUDE.md. Each level
// of quality has its own: at the lower ones a shape has fewer leaves, which let more sun in, and other shadows. A number that lets through less than nothing takes light away:
// against the sun you see the side of a crown that is in its own shade.
FOREST.like = {
  high: {
    ash: { airy: [0.85, 0.92, 0.94, -0.29, -0.12], slim: [0.8, 0.86, 0.89, -0.26, -0.1] },
    beech: { broad: [0.85, 0.92, 0.98, -0.34, -0.13], forked: [0.86, 0.91, 0.97, -0.42, -0.13], slender: [0.83, 0.88, 1.01, -0.24, -0.07] },
    birch: { single: [0.81, 0.88, 0.98, -0.27, -0.11], twin: [0.77, 0.85, 0.89, -0.32, -0.12] },
    chestnut: { broad: [0.87, 0.94, 0.98, -0.44, -0.17], tall: [0.85, 0.89, 0.99, -0.28, -0.13] },
    fir: { forest: [0.85, 0.88, 0.92, -0.81, -0.02], full: [0.91, 0.93, 0.96, -0.83, -0.07] },
    hornbeam: { leaning: [0.85, 0.9, 0.97, -0.4, -0.13], oval: [0.87, 0.91, 0.96, -0.38, -0.13] },
    larch: { full: [0.9, 0.93, 1.07, -0.38, -0.15], open: [0.91, 0.94, 1.05, -0.37, -0.13] },
    maple: { dome: [0.84, 0.9, 0.92, -0.43, -0.1], tall: [0.84, 0.89, 0.93, -0.43, -0.1] },
    oak: { tall: [0.86, 0.91, 0.93, -0.24, -0.11], wide: [0.86, 0.92, 0.94, -0.38, -0.15] },
    pine: { crooked: [0.73, 0.83, 0.85, -1.23, 0.02], flat: [0.73, 0.83, 0.87, -0.92, 0.04], umbrella: [0.74, 0.82, 0.83, -1.18, 0.09] },
    spruce: { forest: [0.85, 0.88, 0.93, -0.82, -0.04], old: [0.89, 0.92, 0.98, -0.92, -0.09], open: [0.9, 0.93, 0.96, -1.15, -0.16] },
    willow: { upright: [0.84, 0.89, 0.96, -0.25, -0.13], weeping: [0.85, 0.9, 0.98, -0.29, -0.16] },
  },
  medium: {
    ash: { airy: [0.98, 1.03, 1.06, -0.07, -0.05], slim: [0.91, 0.98, 0.99, -0.09, -0.04] },
    beech: { broad: [0.97, 1.02, 1.11, -0.08, -0.07], forked: [0.99, 1.03, 1.12, -0.09, -0.06], slender: [0.96, 1, 1.14, 0.02, -0.04] },
    birch: { single: [0.92, 0.96, 1.1, -0.02, -0.06], twin: [0.87, 0.94, 1.01, -0.08, -0.07] },
    chestnut: { broad: [0.94, 0.99, 1.06, -0.12, -0.1], tall: [0.89, 0.92, 1.03, 0.03, -0.1] },
    fir: { forest: [0.91, 0.94, 1, -0.33, 0.02], full: [1, 1.01, 1.04, -0.51, -0.02] },
    hornbeam: { leaning: [0.96, 1, 1.08, -0.11, -0.09], oval: [1, 1.02, 1.11, -0.14, -0.08] },
    larch: { full: [1, 1.01, 1.19, -0.12, -0.09], open: [0.99, 1.02, 1.16, -0.16, -0.09] },
    maple: { dome: [0.92, 0.97, 0.97, -0.03, -0.03], tall: [0.9, 0.94, 0.97, -0.14, -0.05] },
    oak: { tall: [0.92, 0.97, 0.99, 0.04, -0.07], wide: [0.91, 0.97, 0.98, 0.01, -0.09] },
    pine: { crooked: [0.79, 0.91, 0.92, -0.73, 0], flat: [0.81, 0.89, 0.93, -0.03, 0.08], umbrella: [0.78, 0.85, 0.89, -0.24, 0.13] },
    spruce: { forest: [0.94, 0.96, 1.04, -0.51, -0.04], old: [0.96, 0.98, 1.07, -0.52, -0.06], open: [0.97, 0.99, 1.07, -0.78, -0.14] },
    willow: { upright: [0.91, 0.94, 1.01, 0.11, -0.07], weeping: [0.92, 0.96, 1.04, 0.12, -0.1] },
  },
  low: {
    ash: { airy: [0.99, 1, 1.04, 0.69, 0.13], slim: [0.94, 0.95, 0.99, 0.71, 0.14] },
    beech: { broad: [0.96, 0.96, 1.04, 0.73, 0.13], forked: [0.98, 0.99, 1.05, 0.71, 0.11], slender: [0.95, 0.96, 1.1, 0.56, 0.09] },
    birch: { single: [0.93, 0.94, 1.03, 0.7, 0.14], twin: [0.89, 0.91, 0.96, 0.67, 0.11] },
    chestnut: { broad: [0.94, 0.94, 1.01, 0.71, 0.1], tall: [0.91, 0.91, 0.98, 0.7, 0.11] },
    fir: { forest: [0.96, 0.94, 1, 0.68, 0.17], full: [1, 0.97, 1.03, 0.68, 0.16] },
    hornbeam: { leaning: [0.98, 0.98, 1.03, 0.67, 0.12], oval: [1, 0.99, 1.06, 0.58, 0.11] },
    larch: { full: [1.02, 1, 1.12, 0.55, 0.06], open: [1, 0.98, 1.1, 0.59, 0.06] },
    maple: { dome: [0.92, 0.94, 0.96, 0.64, 0.1], tall: [0.92, 0.93, 0.95, 0.6, 0.14] },
    oak: { tall: [0.94, 0.95, 0.95, 0.68, 0.11], wide: [0.93, 0.93, 0.94, 0.74, 0.1] },
    pine: { crooked: [0.85, 0.89, 0.93, 0.75, 0.15], flat: [0.84, 0.88, 0.94, 1.1, 0.19], umbrella: [0.83, 0.87, 0.94, 1.15, 0.24] },
    spruce: { forest: [0.96, 0.95, 1.02, 0.49, 0.11], old: [0.99, 0.97, 1.03, 0.59, 0.1], open: [0.97, 0.96, 1.01, 0.51, 0.09] },
    willow: { upright: [0.93, 0.93, 0.98, 0.7, 0.06], weeping: [0.92, 0.92, 0.98, 0.84, 0.11] },
  },
};
THICKET.like = {
  high: {
    birch: { single: [0.79, 0.83, 0.89, 0.18, -0.04], twin: [0.72, 0.79, 0.77, 0.15, -0.05] },
    hazel: { low: [0.87, 0.91, 1.03, 0.02, -0.12], tall: [0.88, 0.9, 1.03, 0.12, -0.06] },
    young: { full: [0.86, 0.88, 0.91, -0.15, -0.02], slim: [0.91, 0.92, 0.95, -0.27, -0.01] },
  },
  medium: {
    birch: { single: [0.88, 0.91, 1.02, 0.55, 0.03], twin: [0.85, 0.89, 0.94, 0.44, -0.01] },
    hazel: { low: [1, 1.03, 1.17, 0.26, -0.08], tall: [1.01, 1.04, 1.17, 0.26, -0.07] },
    young: { full: [0.89, 0.89, 0.94, -0.05, 0.02], slim: [0.94, 0.95, 0.97, -0.15, 0.03] },
  },
  low: {
    birch: { single: [0.91, 0.92, 1.02, 0.74, 0.12], twin: [0.87, 0.9, 0.95, 0.75, 0.11] },
    hazel: { low: [1.04, 1.04, 1.12, 0.67, 0.07], tall: [1.03, 1.03, 1.12, 0.61, 0.05] },
    young: { full: [0.92, 0.92, 0.94, 0.6, 0.12], slim: [0.97, 0.97, 0.98, 0.43, 0.12] },
  },
};
POLES.like = {
  high: {
    pole: { birch: [0.56, 0.63, 0.85, 0.48, 0.02], dark: [0.61, 0.67, 0.9, 0.19, 0.06], larch: [0.6, 0.67, 0.96, 0.34, 0], leafy: [0.51, 0.6, 0.94, 0.12, -0.02], pine: [0.57, 0.69, 0.84, 0.54, 0.05] },
  },
  medium: {
    pole: { birch: [0.67, 0.74, 0.96, 0.69, 0], dark: [0.69, 0.74, 0.98, 0.63, 0.08], larch: [0.7, 0.74, 1.07, 0.74, -0.01], leafy: [0.62, 0.71, 1.04, 0.36, -0.03], pine: [0.65, 0.76, 0.9, 0.85, 0.05] },
  },
  low: {
    pole: { birch: [0.82, 0.9, 0.98, -0.03, -0.13], dark: [0.93, 0.97, 1.04, -1.05, -0.15], larch: [0.94, 1, 1.12, -0.02, -0.21], leafy: [0.91, 0.99, 1.1, -0.52, -0.26], pine: [0.75, 0.9, 0.92, -0.58, -0.04] },
  },
};
// The shade of its neighbours comes on top (sunOn(), below): how much sun they leave a tree of the kind on the whole, 0 to 1, and how much it counts that a tree has more or less than that,
// for the light on it and for what comes through its leaves. Then what is different beyond the shadows' square (at `high` they fade out from 155 m on towards the sun, where a third of the forest's
// trees change over): there a shape does not even shade itself. The last two say how much brighter it is, and how much more its leaves let through than the fourth number above says.
FOREST.shaded = {
  high: [0.74, 0.71, 0, 1.07, 0.58],
  medium: [0.81, 0.65, 0, 1.13, 0.46],
  low: [1.05, 0.65, 0.1, 1.04, 0.11],
};
THICKET.shaded = {
  high: [0.82, 0.76, 0.13, 1.01, 0.39],
  medium: [0.83, 0.69, 0.04, 1.05, 0.22],
  low: [1.06, 0.66, 0.04, 1.03, 0.04],
};
POLES.shaded = {
  high: [0.36, 0.75, 0.4, 1.45, 0],
  medium: [0.37, 0.64, 0.31, 1.3, 0],
  low: [0.4, 0.83, -0.09, 1.05, 0.84],
};
const UNMEASURED = [1, 1, 1, 0.6, 0.05];         // for a shape that is not among them yet
for (const lod of [FOREST, THICKET, POLES]) { lod.from = lod.fade[0] - lod.fade[1] / 2; lod.to = lod.fade[0] + lod.fade[1] / 2; }
const leafy = () => new THREE.MeshLambertMaterial({ map: treeAtlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
// The relief of the bark is made when main.js says that the first picture is up (`carve`), and only at a level that shows it: until then there is none.
let mayCarve = false, carving = false, carved = false;
async function showRelief({ bark: [strength, from, to] }) {
  relief.value.set(carved ? strength : 0, from, to, 1.3);
  if (!mayCarve || carving || !strength) return;
  carving = true;
  while (carveBark()) await breathe();
  carved = true;
  lap('bark carved');
  showRelief(quality.settings);
}
follow(showRelief);
export function carve() { mayCarve = true; showRelief(quality.settings); }
const growing = { volume: true, sway: true, canopy: 'low', leaves: true, part: true, through: 1, relief: barkRelief };
const foliage = dress(leafy(), { ...growing, fadeOut: [1e6, 1], patch: 1 });      // for the few with no simple version: drawn as they are until they are gone. (It never fades, but so it has the shader of the others)
for (const lod of [FOREST, THICKET, POLES]) {
  lod.detailed = dress(leafy(), { ...growing, fadeOut: lod.fade, patch: lod.size, reach: lod.reach });
  lod.shadow = fadingShadow(treeAtlas, 0.5, lod.fade, lod.reach, lod.size);       // or the shadows of a whole patch would be there all at once
}
// The lower quality levels draw a detailed tree with fewer of its leaf cards (`leaves` in quality.js): what costs most
// is not the triangles but the leaves behind leaves. The cards are put in an order in which any first part of them
// is spread evenly over the crown, after all that is always drawn: trunk, branches and a conifer's dead ones.
// The shadow is cast by the first CASTS of the cards that are drawn: it is softened to a hand's breadth and falls on what is under leaves anyway, so the rest would hardly show in it, and in a spruce wood the shadow map
// is most of what a tree costs.
const TOP = 3, FEWEST = 7;                       // cards: so many at the top, and so many in all, are always kept
const CASTS = 0.6, CLUMPED = [1, 5, 7, 12, 13, 14];
const CUT_TO = { 1: 0.75, 5: 0.59, 7: 0.75, 12: 0.77, 13: 0.94, 14: 0.91 };    // the share of the place it is painted in that a card has kept, by its tile (SPRAY_CARDS, BOUGH_CUT): what goes by a card's area counts the whole
function thinLeaves(geo) {
  const index = geo.index.array, uv = geo.attributes.uv, piece = [...Array(uv.count).keys()], pieces = new Map(), always = [], cards = [];
  const of = v => { while (piece[v] !== v) v = piece[v] = piece[piece[v]]; return v; };
  for (let i = 0; i < index.length; i += 3) { piece[of(index[i + 1])] = of(index[i]); piece[of(index[i + 2])] = of(index[i]); }
  for (let i = 0; i < index.length; i += 3) { const p = of(index[i]); if (!pieces.has(p)) pieces.set(p, []); pieces.get(p).push(index[i], index[i + 1], index[i + 2]); }
  for (const p of pieces.values()) {
    const [u, v] = ['getX', 'getY'].map(get => p.reduce((sum, i) => sum + uv[get](i), 0) / p.length), tile = tileAt(u, v);
    (p.length > 8 * 3 || BARK_TILES.includes(tile) || (tile === 0 && v * ATLAS_ROWS % 1 < DEAD_TWIG) ? always : cards).push(p);      // dead branches cost next to nothing
  }
  const height = p => Math.max(...p.map(i => geo.attributes.position.getY(i)));
  if (!geo.userData.kept) cards.sort((a, b) => height(b) - height(a));     // the topmost stay longest, or the trunk would stand out of the crown as a bare spike
  // Of the leaves that grow in clumps (those of the broadleaves, CLUMPED) the biggest third comes first: that is about one or two cards at the end of every limb, where any third would leave some limbs bare.
  const x = geo.attributes.position.array, area = p => {
    let sum = 0;
    for (let i = 0; i < p.length; i += 3) {
      const a = p[i] * 3, b = p[i + 1] * 3, c = p[i + 2] * 3, ex = x[b] - x[a], ey = x[b + 1] - x[a + 1], ez = x[b + 2] - x[a + 2], fx = x[c] - x[a], fy = x[c + 1] - x[a + 1], fz = x[c + 2] - x[a + 2];
      sum += Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx);
    }
    return sum / (CUT_TO[tileOf(p)] ?? 1);
  };
  const tileOf = p => tileAt(uv.getX(p[0]), uv.getY(p[0])), sizes = cards.map(area), big = [...sizes].sort((a, b) => b - a)[Math.floor(sizes.length / 3)];
  const inTurn = geo.userData.kept ? cards.map(p => [0, p]) : cards.map((p, i) => [i < TOP ? -1 : (i * 0.618034) % 1 + (CLUMPED.includes(tileOf(p)) && sizes[i] <= big ? 1 : 0), p]).sort((a, b) => a[0] - b[0]), ends = [always.flat().length];
  for (const [, p] of inTurn) ends.push(ends.at(-1) + p.length);
  index.set([...always.flat(), ...inTurn.flatMap(c => c[1])]);
  return share => {
    const n = Math.min(cards.length, Math.max(FEWEST, Math.round(cards.length * share)));
    geo.setDrawRange(0, ends[n]);
    Object.assign(geo.userData, { draws: ends[n], casts: ends[Math.min(n, Math.max(FEWEST, Math.round(n * CASTS)))] });       // instances() has it cast its shadow with so many
  };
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
const SPOTS = [[0.17, 0.17], [0.66, 0.17], [0.17, 0.66], [0.33, 0.33]];       // where in a triangle its leaves are counted
function nestle(geo) {
  const SIDE = 0.6, STEPS = 7, WIDE = 24, HIGH = 24, thick = new Float32Array(WIDE * WIDE * HIGH);       // leaves to a cube, SIDE metres wide
  const { position: p, uv, color } = geo.attributes, index = geo.index.array, x = p.array, light = new Float32Array(p.count), leaf = new Uint8Array(p.count);
  const cube = (a, b, c) => { const i = Math.floor(a / SIDE) + WIDE / 2, j = Math.floor(b / SIDE), k = Math.floor(c / SIDE) + WIDE / 2; return i < 0 || j < 0 || k < 0 || i >= WIDE || j >= HIGH || k >= WIDE ? -1 : i + WIDE * (k + WIDE * j); };
  let over = 0;                                    // above it there are no leaves
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2], tile = tileAt((uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3, (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3);
    if (BARK_TILES.includes(tile)) continue;      // bark
    leaf[a] = leaf[b] = leaf[c] = 1;
    const ax = x[a * 3], ay = x[a * 3 + 1], az = x[a * 3 + 2], ex = x[b * 3] - ax, ey = x[b * 3 + 1] - ay, ez = x[b * 3 + 2] - az, fx = x[c * 3] - ax, fy = x[c * 3 + 1] - ay, fz = x[c * 3 + 2] - az;
    const area = Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx) / 2, takes = area / 4 * 0.3 / (CUT_TO[tile] ?? 1) / (SIDE * SIDE);      // the share of the light that one cube of them takes: they lie any way round, and are full of holes
    for (const [u, w] of SPOTS) {
      const i = cube(ax + ex * u + fx * w, ay + ey * u + fy * w, az + ez * u + fz * w);
      if (i >= 0) { thick[i] += takes; over = Math.max(over, Math.floor(i / WIDE / WIDE) + 1); }
    }
  }
  const ways = [[0, 1, 0], ...[0, 1, 2, 3, 4].map(k => [Math.cos(k * 1.2566) * 0.8, 0.6, Math.sin(k * 1.2566) * 0.8])];
  let sum = 0, leaves = 0;
  for (let v = 0; v < p.count; v++) {
    for (const [dx, dy, dz] of ways) {
      let taken = 0;
      for (let s = 1; s <= STEPS; s++) { const y = x[v * 3 + 1] + dy * s * SIDE; if (y >= over * SIDE) break; const i = cube(x[v * 3] + dx * s * SIDE, y, x[v * 3 + 2] + dz * s * SIDE); if (i >= 0) taken += thick[i]; }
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
export { leafLight, relief };                    // to be turned while the game runs: ardf.plants.leafLight.value
const kinds = new Map([FOREST, THICKET, POLES].map(lod => [lod, new Map()]));      // where the lists of a kind and shape are, without putting its name together for every tree
for (const t of trees) {
  const [kind, shape] = shapeOf(t), lod = t.pole ? POLES : t.cls === 2 ? THICKET : FOREST, shapes = kinds.get(lod);
  let ofKind = shapes.get(kind);
  if (!ofKind) shapes.set(kind, ofKind = new Map());
  let lists = ofKind.get(shape);
  if (!lists) {
    const spec = SPECIES[kind], key = kind + shape + lod.size;
    ofKind.set(shape, lists = { near: [], far: spec.far ? [] : null });
    nearLists.set(key, { kind, spec, shape, lod, list: lists.near });
    if (spec.far) farLists.set(key, { spec, shape, lod, list: lists.far, like: Object.fromEntries(Object.entries(lod.like).map(([level, by]) => [level, by[kind]?.[shape] ?? UNMEASURED])) });
    treeCount[kind + ' ' + shape] ??= 0;
  }
  lists.near.push(t); lists.far?.push(t);
}
for (const shapes of kinds.values()) for (const [kind, ofKind] of shapes) for (const [shape, lists] of ofKind) treeCount[kind + ' ' + shape] += lists.near.length;
for (const { kind, spec, shape, lod, list } of nearLists.values()) {
  spec.stand ??= standFor(kind);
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
    const uv = geo.attributes.uv, leaves = [...geo.index.array].map(i => TILE_THROUGH[tileAt(uv.getX(i), uv.getY(i))]).filter(v => v > 0);
    return [geo, leaves.reduce((sum, v) => sum + v, 0) / Math.max(1, leaves.length)];
  }));
  // What its neighbours leave of the sun for each tree, 0 to 1. A picture takes no shadows, but the shape it stands for has them: so a picture in the shade of others has
  // to be darker than one that stands free, or each tree would dim or brighten as it changes over. It is worked out once a tree.
  // A crown is a pile of discs, LAYER metres thick, as wide and as full of leaves as the shape is there; rays go to the sun from the middle of each and from both sides of it (PLACES, as shares
  // of its radius), through the discs of the tall trees in their way (DENSE: how much of the light a layer of leaves takes). Poles throw little shade, and only near you: they are left out.
  // There are two such numbers. As you come towards the sun, a tree changes over while many of those behind it are still pictures, which throw no shade: the second counts only what is a shape by then.
  const LAYER = 1.5, DENSE = 0.3, CELL = 10, LONG = 45, WIDE = 7, PLACES = [-0.6, 0, 0.6], flat = Math.hypot(SUN_DIR.x, SUN_DIR.z), sunX = SUN_DIR.x / flat, sunZ = SUN_DIR.z / flat, climb = SUN_DIR.y / flat;
  const discs = new Map(shapes.map(geo => {
    const p = geo.attributes.position, uv = geo.attributes.uv, index = geo.index.array, area = new Float64Array(8), out = new Float64Array(8);
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i], index[i + 1], index[i + 2]], mid = (of, get) => (of[get](a) + of[get](b) + of[get](c)) / 3;
      if (!TILE_THROUGH[tileAt(mid(uv, 'getX'), mid(uv, 'getY'))]) continue;       // bark
      const [ax, ay, az] = [p.getX(a), p.getY(a), p.getZ(a)], [bx, by, bz] = [p.getX(b) - ax, p.getY(b) - ay, p.getZ(b) - az], [cx, cy, cz] = [p.getX(c) - ax, p.getY(c) - ay, p.getZ(c) - az];
      const size = Math.hypot(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx) / 2, n = Math.max(0, Math.min(7, Math.floor(mid(p, 'getY') / LAYER)));
      area[n] += size; out[n] += size * Math.hypot(mid(p, 'getX'), mid(p, 'getZ'));
    }
    const all = area.reduce((sum, v) => sum + v, 0), r = out.map((v, n) => Math.max(0.3, 1.5 * v / (area[n] || 1)));
    return [geo, { share: area.map(v => v / all), r, takes: area.map((v, n) => DENSE * v / (2 * r[n] * LAYER)) }];
  }));
  const tall = new Map(), place = new THREE.Object3D(), cast = new THREE.Color();       // the tall trees, by squares of CELL metres
  for (const { spec, shape, lod, list } of kinds) if (lod !== POLES) for (const t of list) {
    const key = Math.floor(t.x / CELL) * 65536 + Math.floor(t.z / CELL), it = { t, spec, lod, crown: discs.get(spec.built[shape]), y: NaN, wide: 1, high: 1 }, cell = tall.get(key);
    if (cell) cell.push(it); else tall.set(key, [it]);
  }
  const measured = it => { it.spec.stand(it.t, place, cast); it.y = place.position.y; it.wide = (place.scale.x + place.scale.z) / 2; it.high = place.scale.y; return it; };
  const inWay = [], me = { t: null, spec: null, y: 0, wide: 1, high: 1 }, midOf = (v, { size }) => (Math.floor(v / size) + 0.5) * size;
  const sunOn = ({ t, spec, shape }, lod, out, at) => {
    me.t = t; me.spec = spec; measured(me); inWay.length = 0;
    const { share, r: own } = discs.get(spec.built[shape]), eyeX = midOf(t.x, lod) - sunX * (lod.from + 5), eyeZ = midOf(t.z, lod) - sunZ * (lod.from + 5);      // where you are when it changes over, facing the sun
    for (let i = Math.floor((t.x + Math.min(0, sunX * LONG) - WIDE) / CELL), to = Math.floor((t.x + Math.max(0, sunX * LONG) + WIDE) / CELL); i <= to; i++) for (let k = Math.floor((t.z + Math.min(0, sunZ * LONG) - WIDE) / CELL), end = Math.floor((t.z + Math.max(0, sunZ * LONG) + WIDE) / CELL); k <= end; k++) {
      const cell = tall.get(i * 65536 + k);
      if (cell) for (const o of cell) {
        const dx = o.t.x - t.x, dz = o.t.z - t.z, off = dx * sunX + dz * sunZ, aside = dz * sunX - dx * sunZ;
        if (!(off > 0.5 && off < LONG && Math.abs(aside) < WIDE)) continue;
        if (o.y !== o.y) measured(o);
        const gone = (Math.hypot(midOf(o.t.x, o.lod) - eyeX, midOf(o.t.z, o.lod) - eyeZ) - o.lod.from) / (o.lod.to - o.lod.from);
        inWay.push(o, me.y + off * climb - o.y, aside, 1 - Math.max(0, Math.min(1, gone)));
      }
    }
    let all = 0, toward = 0;
    for (let n = 0; n < 8; n++) if (share[n]) for (const place of PLACES) {
      const up = (n + 0.5) * LAYER * me.high, side = place * own[n] * me.wide;
      let taken = 0, takenToward = 0;
      for (let j = 0; j < inWay.length; j += 4) {
        const { crown: { r, takes }, high, wide } = inWay[j], layer = Math.floor((inWay[j + 1] + up) / (LAYER * high)), off = Math.abs(inWay[j + 2] - side) / wide;
        if (!(layer >= 0 && layer < 8 && off < r[layer])) continue;
        const by = takes[layer] * Math.sqrt(1 - (off / r[layer]) ** 2);
        taken += by; takenToward += by * inWay[j + 3];
      }
      all += share[n] * Math.exp(-taken); toward += share[n] * Math.exp(-takenToward);
    }
    out[at] = all / PLACES.length; out[at + 1] = toward / PLACES.length;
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
      for (; p.done < p.list.length; p.done++) {
        if (performance.now() - since > 1) { more = true; return; }
        sunOn(p.list[p.done], p.lod, p.lets.array, 3 * p.done + 1);
      }
      p.lets.needsUpdate = true; waiting.delete(p);
    }
  };
  const ownPicture = (card, lod) => (mesh, list, { order, x0, x1, z0, z1 }) => {
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, card.attributes[name]);      // `normal` is not read (ROUND), but without one three.js lights a card as the flat board it is
    g.setIndex(card.index);
    const lets = new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(it => [it.own, lod.shaded.high[0], lod.shaded.high[0]])), 3);
    g.setAttribute('lets', lets);
    waiting.add({ list, lod, lets, done: 0, x0, x1, z0, z1 }); mesh.onBeforeRender = shadeNear;
    g.setAttribute('turn', new THREE.InstancedBufferAttribute(new Float32Array(order ?? list.length), 1));
    g.setAttribute('box', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(() => [x0, z0, x1, z1])), 4));
    g.boundingSphere = card.boundingSphere;
    mesh.geometry = g;
  };
  const thinning = shapes.map(geo => { const thin = thinLeaves(geo), { kept, sparse } = geo.userData, own = kept ?? sparse; return own ? share => thin(own(share)) : thin; });       // a conifer has a rule of its own, and the ash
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
  if (canAsk) retake();                            // (in Firefox only for the first picture: drawing anything sooner would wait for all the shaders asked for)
  beforeDrawing.push(retake);                      // not at the change itself: on the start screen the shaders may still be building, and drawing would wait for them
  for (const lod of [FOREST, THICKET, POLES]) {
    const cards = new THREE.MeshLambertMaterial({ map: pictures.map, alphaTest: 0.1 }), ofLod = kinds.filter(f => f.lod === lod);
    // The lower levels leave out far trees (`thin` in quality.js; see instances()): each is all there up to a distance that
    // goes by its `turn`, and gone GROW metres on. The distance is to the box round its patch, as for the count of what is drawn.
    const uThin = { value: new THREE.Vector3() }, last = lod.far ?? FAR, uLast = { value: last };
    follow(({ thin }) => { const [full, end, least] = thin[lod.thin?.[0]] ?? [Infinity]; if (full < Infinity) uThin.value.set(full, end, least); else uThin.value.set(1e6, 1e6, 0); });
    // For every kind, by its number: where its pictures are in the texture (uPicture: the corner and the size of the first), and in two rows of uLike the five
    // numbers it has at this level, with how far its pictures reach: its colours and what its leaves let through; how far it faces you, metres to a side, metres up, from how many sides.
    // uWide: how wide its card is at each row, two rows a picture (widths()); the last number of the two is what its leaves let through beyond the shadows' square.
    const uWide = { value: [...Array(MOST)].flatMap((_, i) => { const w = pictures.frames[i]?.wide ?? []; return [0, 4].map(n => new THREE.Vector4(...[0, 1, 2, 3].map(k => w[n + k] ?? 0))); }) };
    const uPicture = { value: [...Array(MOST)].map((_, i) => new THREE.Vector4(...pictures.frames[i]?.at ?? [])) }, uShaded = { value: new THREE.Vector4() };
    const uLike = { value: [...Array(MOST)].flatMap((_, i) => { const { half, top, sides } = pictures.frames[i] ?? {}; return [new THREE.Vector4(1, 1, 1, 0), new THREE.Vector4(0, half, top, sides)]; }) };
    lod.alike = level => {
      const [usual, light, shine, bare, more] = lod.shaded[level];
      uShaded.value.set(usual, light, shine, bare);
      for (const f of ofLod) { const n = 2 * kinds.indexOf(f), [red, green, blue, through, faces] = f.like[level], lets = letsThrough.get(f.geo); uLike.value[n].set(red, green, blue, through * lets); uLike.value[n + 1].x = faces; uWide.value[n + 1].w = (through + more) * lets; }
    };
    follow(({ alike }) => lod.alike(alike));
    cards.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uThin, uLast, uPicture, uLike, uWide, uShaded });
      shader.vertexShader = `uniform float uLast;\n${FACING}\n${shader.vertexShader}`
        .replace('#include <uv_vertex>', FACE)
        .replace('#include <beginnormal_vertex>', ROUND)
        .replace('#include <color_vertex>', '#include <color_vertex>\n  vColor.rgb *= like.rgb;')
        .replace('#include <begin_vertex>', /* glsl */`
          #include <begin_vertex>
          float upTo = turn < uThin.z ? 1.0e6 : uThin.x + (uThin.y - uThin.x) * (1.0 - turn) / (1.0 - uThin.z);
          float there = clamp((upTo - length(max(max(box.xy - cameraPosition.xz, cameraPosition.xz - box.zw), 0.0))) / ${GROW.toFixed(1)} + 1.0, 0.0, 1.0);
          float ends = uLast + ${EDGE[0].toFixed(1)} * fract(sin(dot(dressRoot.xz, vec2(39.3468, 11.1351))) * 43758.5453);
          there = min(there, clamp((ends - distance(dressRoot.xz, cameraPosition.xz)) / ${EDGE[1].toFixed(1)} + 1.0, 0.0, 1.0));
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
    const list = ofLod.flatMap(f => f.list.map(t => ({ t, spec: f.spec, shape: f.shape, own: kinds.indexOf(f) }))), card = new THREE.PlaneGeometry(1, 1, 1, ROWS).translate(0, 0.5, 0);       // in four parts, for it bends with the wind and is as wide as the tree at each height
    // The shader makes it as big as the picture and turns it; for what is in view it counts as big as the biggest of its kind.
    const [half, top] = ['half', 'top'].map(k => Math.max(0, ...ofLod.map(f => pictures.frames[kinds.indexOf(f)][k])));
    card.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (top + LOW) / 2, 0), Math.hypot(half, (top - LOW) / 2));
    const stand = ({ t, spec }, d, tint) => spec.stand(t, d, tint);
    instances(card, lod.simple, list, stand,
      { near: lod.from, far: last + EDGE[0] + EDGE[1] + lod.size * 0.75, exact: true, size: lod.size, at: it => it.t, receive: false, thin: lod.thin, order: lod === POLES ? ORDER.farPoles : ORDER.farTrees, each: ownPicture(card, lod) });   // always there: it hides itself where the detailed one shows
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
    seedling: apart(9141, 126, 1, () => youngSpruce({ whorls: 6, folded: 2, reach: 2.4, power: 0.75, close: 12 }))(),            // the numbers it once drew are still taken
    sapling: apart(9020, 0, 0.97, youngBeech)(),
    bush: apart(9021, 0, 1, () => hazelBush([[0.5, 4.6, 0.3], [1.7, 4.0, -0.2], [2.8, 4.7, 0.5], [4.1, 4.2, 0.0], [5.3, 4.5, 0.2]], 4.2, 4.0, { thick: 0.07, each: 1.8, light: 0.76, tint: [0.96, 1.02, 0.86] }))(),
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
  const r = mulberry32((seed ^ 0x5eed1e55) >>> 0), CELL = 3, EDGE = HALF + 60;
  for (let z = -EDGE; z < EDGE; z += CELL) for (let x = -EDGE; x < EDGE; x += CELL) {
    const it = { x: x + r() * CELL, z: z + r() * CELL, size: r(), turn: r() * 6.283 }, roll = r();
    if (roll > 0.2 || vegClass(it.x, it.z) !== 1 || marshAt(it.x, it.z)) continue;
    const trail = trailEdge(it.x, it.z);
    if (trail < 1.2 || streamDist(it.x, it.z) < 2.4 || foxes.some(f => Math.hypot(f.x - it.x, f.z - it.z) < 2.5) || inBlock(it.x, it.z, 1.2)) continue;
    let room = true;
    eachTreeNear(it.x, it.z, t => { if (Math.hypot(t.x - it.x, t.z - it.z) < 0.9) room = false; });
    if (!room) continue;
    if (roll < 0.1) lists[CONIFERS.has(speciesOf(it)) ? 'seedling' : 'sapling'].push(it);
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
// Behind the menu the meadow is trodden down where a fox may stand and on the side towards you, or the small things would be hidden in it: how far a place is from there.
const TOWARDS = 0.9;
function fromMenuFox(x, z) {
  let far = Infinity;
  for (const p of MENU_FOXES) {
    const dx = MENU_VIEW.x - p.x, dz = MENU_VIEW.z - p.z, d = Math.hypot(dx, dz), along = Math.max(0, Math.min(TOWARDS, ((x - p.x) * dx + (z - p.z) * dz) / d));
    far = Math.min(far, Math.hypot(p.x + dx / d * along - x, p.z + dz / d * along - z));
  }
  return far;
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
    if (MENU && fromMenuFox(px, pz) < 0.35 + size * 0.75) continue;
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
        if (MENU) h *= THREE.MathUtils.lerp(0.3, 1, THREE.MathUtils.smoothstep(fromMenuFox(t.px, t.pz), 0.7, 1.7));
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
// Where the level has it reach farther than REACH, the squares beyond are planted in the same way, the nearest first and somewhat faster (FASTER: ms a frame), but never
// at once: out there few tufts of a square show, and those are small.
const EARLY = 5, WANTED = REACH + SQUARE * 0.75, FASTER = 1, underway = new Map();
const finished = (key, work) => {
  underway.delete(key);
  for (const mesh of work.value) scene.add(mesh);
  squares.set(key, work.value);
};
let toCome = true;
export const grassToCome = () => toCome;         // whether any is still to be planted for where you are: the picture is not finished before
export function updateGrass(x, z) {
  const { grass } = quality.settings, beyond = REACH * Math.max(0, grass.reach - 1);      // metres, beyond REACH
  const cx0 = Math.floor(x / SQUARE), cz0 = Math.floor(z / SQUARE), n = Math.ceil((REACH + beyond) / SQUARE) + 1;
  let planted = 0, next = null, nearest = Infinity;
  for (let dz = -n; dz <= n && planted < 2; dz++) for (let dx = -n; dx <= n && planted < 2; dx++) {
    const cx = cx0 + dx, cz = cz0 + dz, key = cx + ',' + cz, far = Math.hypot((cx + 0.5) * SQUARE - x, (cz + 0.5) * SQUARE - z);
    if (far > WANTED + beyond + EARLY || squares.has(key)) continue;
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
    const work = underway.get(key), since = performance.now();
    let step;
    do step = work.next(); while (!step.done && beyond && performance.now() - since < FASTER);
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
    if (far < REACH + beyond + SQUARE * 2.5) continue;
    for (const mesh of meshes) { scene.remove(mesh); mesh.dispose(); }
    squares.delete(key);
  }
  for (const key of underway.keys()) {                // started, and then you turned away
    const [cx, cz] = key.split(',').map(Number);
    if (Math.hypot((cx + 0.5) * SQUARE - x, (cz + 0.5) * SQUARE - z) > REACH + beyond + SQUARE * 2.5) underway.delete(key);
  }
  toCome = planted > 0 || next !== null;
  return planted > 0 || nearest < WANTED + EARLY;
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
