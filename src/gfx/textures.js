// Every texture is painted here at load time, so the game ships no image files.

import * as THREE from 'three';
import { mulberry32 } from '../config.js';
import { renderer, canAsk, ATLAS_ROWS, BARK_TILES } from './stage.js';
import { paintSoil, paintTrails } from './soil.js';
import SoilWorker from './soilWorker.js?worker&inline';

const rnd = mulberry32(90210);                   // looks only; nothing here affects the course
const maxAniso = renderer.capabilities.getMaxAnisotropy();

// Smooth noise over a size × size tile that repeats at its edges, so textures made from it tile
// without seams: several octaves, each a grid of `p` × `p` random values blended smoothly. `sx`,
// `sy` stretch the pattern (bark runs up the trunk), and a `gain` of 1 or more makes the fine
// detail as strong as the coarse. Each octave's values are drawn once into a table: working them
// out afresh for every pixel of every octave was a tenth of the loading time.
function fbmTile(size, salt, octaves, sx = 1, sy = 1, gain = 0.6) {
  const sum = new Float64Array(size * size), sm = t => t * t * (3 - 2 * t);
  const at = new Int32Array(size), at1 = new Int32Array(size), blend = new Float64Array(size);
  let amp = 0.5, total = 0;
  for (const p of octaves) {
    const px = p * sx, py = p * sy, grid = new Float64Array(px * py);
    for (let iy = 0; iy < py; iy++) for (let ix = 0; ix < px; ix++) {
      let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(salt + px * 31 + py, 1274126177);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      grid[iy * px + ix] = ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    for (let x = 0; x < size; x++) { const g = x / size * px, i = Math.floor(g); at[x] = i; at1[x] = (i + 1) % px; blend[x] = sm(g - i); }
    for (let y = 0; y < size; y++) {
      const g = y / size * py, iy = Math.floor(g), fy = sm(g - iy), row = iy * px, row1 = ((iy + 1) % py) * px;
      for (let x = 0; x < size; x++) {
        const a = grid[row + at[x]], b = grid[row + at1[x]], c = grid[row1 + at[x]], d = grid[row1 + at1[x]], fx = blend[x];
        sum[y * size + x] += amp * (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy);
      }
    }
    total += amp; amp *= gain;
  }
  const out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = sum[i] / total;
  return out;
}

// In Firefox, which builds the shaders one after the other, the painting itself is put off (paint.js). A shader only has to know that there is a texture, and of what kind: so all can be asked for first, and are built while the page paints.
// The paintings stand in line as they are written here, for many draw from the common source (`rnd`), and some show an earlier one. Other browsers paint at once: they build beside it anyway, and with the painting later they took 0.3 s longer.
let line = canAsk ? null : [];
export const later = paint => { if (line) line.push(paint); else paint(); };
export async function paintAll(pause) {
  const all = line ?? [];
  line = null;                                   // from now on all is painted at once: a painting may ask for small ones of its own
  for (const paint of all) { paint(); await pause(); }
}

function makeCanvas(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  later(() => paint(c.getContext('2d'), size));
  return c;
}
function finish(canvas, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, maxAniso);
  t.version = 0;                                 // nothing for the graphics card yet
  later(() => { t.needsUpdate = true; if (canAsk) renderer.initTexture(t); });      // (Firefox would hand it over only after all the shaders it has been asked for, and the page would wait)
  return t;
}
const fromHeights = (size, heights, shade) => makeCanvas(size, ctx => {
  const img = ctx.createImageData(size, size);
  const { data } = img;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const c = shade(heights[i], x, y), o = i * 4;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = c.length > 3 ? c[3] : 255;
  }
  ctx.putImageData(img, 0, 0);
});
const grey = v => { const g = Math.max(0, Math.min(255, v * 255)); return [g, g, g]; };
// A normal map from a height tile.
function normalsFrom(size, heights, strength) {
  return finish(makeCanvas(size, ctx => {
    const img = ctx.createImageData(size, size), { data } = img;
    for (let y = 0, o = 0; y < size; y++) {
      const row = y * size, above = (y + size - 1) % size * size, below = (y + 1) % size * size;
      for (let x = 0; x < size; x++, o += 4) {
        const left = x ? x - 1 : size - 1, right = x + 1 < size ? x + 1 : 0;
        const dx = (heights[row + right] - heights[row + left]) * strength, dy = (heights[below + x] - heights[above + x]) * strength, l = Math.sqrt(dx * dx + dy * dy + 1);
        data[o] = (-dx / l * 0.5 + 0.5) * 255; data[o + 1] = (dy / l * 0.5 + 0.5) * 255; data[o + 2] = (1 / l * 0.5 + 0.5) * 255; data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }), { srgb: false });
}

// ── ground: a neutral grain that multiplies the ground's colour, plus its bumps ──
const grain = fbmTile(256, 1, [4, 8, 16, 32, 64, 128], 1, 1, 1.15);
export const groundDetail = finish(fromHeights(256, grain, v => grey(0.5 + (v - 0.5) * 1.9)), { srgb: false });
export const groundNormal = normalsFrom(256, grain, 5);
// ── turf and litter: short fibres lying every way, pale and dark, over a faint mottle. It
// multiplies the ground's colour, and reads as thatch under grass and as needles under trees. ──
export const turfDetail = finish(makeCanvas(1024, (ctx, size) => {
  ctx.fillStyle = 'rgb(128,128,128)'; ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 0.3; ctx.drawImage(groundDetail.image, 0, 0, size, size); ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  const EDGE = 56, wraps = v => v < EDGE ? [0, size] : v > size - EDGE ? [0, -size] : [0];
  const grey = () => Math.round(rnd() < 0.3 ? 44 + rnd() * 50 : 170 + rnd() * 85);       // mostly paler than what it lies on
  for (let i = 0; i < 9000; i++) {                   // needles, stalks and twigs
    const x = rnd() * size, y = rnd() * size, a = rnd() * 6.283, len = 8 + rnd() * rnd() * 50, bend = (rnd() - 0.5) * 0.7, v = grey();
    ctx.strokeStyle = `rgba(${v},${v},${v},${0.4 + rnd() * 0.45})`; ctx.lineWidth = 1.4 + rnd() * 2.4;
    for (const ox of wraps(x)) for (const oy of wraps(y)) {      // one that crosses an edge comes back in on the far side
      ctx.beginPath(); ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(x + ox + Math.cos(a + bend) * len / 2, y + oy + Math.sin(a + bend) * len / 2, x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 1500; i++) {                   // fallen leaves, each a clear shape with a midrib, warmer than the ground
    const x = rnd() * size, y = rnd() * size, v = grey(), warm = 0.1 + rnd() * 0.35, rx = 7 + rnd() * 9, ry = rx * (0.4 + rnd() * 0.25), turn = rnd() * 6.283;
    for (const ox of wraps(x)) for (const oy of wraps(y)) {
      ctx.fillStyle = `rgba(${v},${Math.round(v * (1 - warm * 0.45))},${Math.round(v * (1 - warm))},${0.7 + rnd() * 0.25})`;
      ctx.beginPath(); ctx.ellipse(x + ox, y + oy, rx, ry, turn, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(40,36,30,0.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x + ox - Math.cos(turn) * rx, y + oy - Math.sin(turn) * rx); ctx.lineTo(x + ox + Math.cos(turn) * rx, y + oy + Math.sin(turn) * rx); ctx.stroke();
    }
  }
}), { srgb: false });

// ── water ripples ──
export const waterNormal = normalsFrom(256, fbmTile(256, 2, [4, 8, 16, 32]), 9);

// ── rock ──
const rock = fbmTile(256, 3, [3, 6, 12, 24, 48, 96]);
export const rockMap = finish(fromHeights(256, rock, v => { const g = 0.36 + v * 0.42; return [g * 255, g * 250, g * 240]; }));
export const rockNormal = normalsFrom(256, rock, 7);

// ── cabin walls: stacked logs with grain along them ──
const logGrain = fbmTile(256, 4, [4, 8, 16, 32], 1, 6);
// One tile is a wall from the ground to the eaves: eight logs, each weathered to a grey or a brown of its
// own, damp and dark at the foot, in the shade of the roof at the top, with streaks where rain runs off the sills.
const logTones = [[104, 95, 85], [124, 109, 92], [112, 105, 96], [132, 113, 92], [118, 109, 99], [108, 95, 80], [128, 115, 101], [114, 100, 84]];      // from the top
export const logMap = finish(fromHeights(256, logGrain, (v, x, y) => {
  const row = y >> 5, inLog = (y % 32) / 32, round = Math.sin(inLog * Math.PI), long = logGrain[((row * 53 + 7) % 256) * 256 + x], tone = logTones[row];
  let k = (0.5 + v * 0.95) * (0.3 + 0.7 * Math.pow(round, 0.6)) * (0.78 + long * 0.44) * (1.08 - 0.3 * inLog);
  const split = logGrain[((row * 32 + 11 + (y % 32 >> 3)) % 256) * 256 + (x >> 1)];
  const wide = Math.max(0, Math.min(1, (split - 0.47) * 6)) * 0.05, off = Math.abs(inLog - 0.42 - (row * 5 % 7) * 0.03 - (long - 0.5) * 0.3);
  if (off < wide) k *= 0.5 + 0.4 * off / wide;                                                                    // a drying crack along it, thin at its ends
  k *= (0.62 + 0.38 * Math.min(1, y / 44)) * (0.55 + 0.45 * Math.min(1, (256 - y) / 60));                         // under the eaves, near the ground
  let wet = 0;
  for (const sill of [0.367, 0.633]) {
    const off = Math.abs(x / 256 - sill);
    if (y > 154 && off < 0.2) wet = Math.max(wet, Math.min(1, (0.2 - off) * 30) * Math.max(0, 1 - (y - 154) / 90) * Math.max(0, logGrain[40 * 256 + (x * 5) % 256] * 3.2 - 1.1));
  }
  k *= 1 - 0.42 * Math.min(1, wet);
  const green = Math.max(0, (y - 200) / 56) * Math.max(0, long * 2 - 0.8) * 0.3;                                  // a breath of algae on the lowest
  return [k * tone[0] * (1 - green), k * tone[1], k * tone[2] * (1 - green)];
}));
export const logNormal = normalsFrom(256, logGrain.map((v, i) => v * 0.15 + Math.sin((Math.floor(i / 256) % 32) / 32 * Math.PI)), 3);

// ── sawn boards: upright planks, weathered, with dark joints between them ──
const plankGrain = fbmTile(256, 9, [2, 4, 16, 32], 8, 1);
export const plankMap = finish(fromHeights(256, plankGrain, (v, x) => {
  const board = Math.floor(x / 32), edge = Math.min(x % 32, 31 - x % 32);
  const k = (0.48 + v * 0.42) * (edge < 1 ? 0.4 : edge < 2 ? 0.8 : 1) * (0.86 + 0.14 * ((board * 5) % 4) / 3);
  return [k * 176, k * 150, k * 118];
}));

// ── the sawn end of a log: pale wood with fine growth rings, darker heartwood, drying cracks, a rim of bark ──
export const logEndMap = finish(makeCanvas(128, (ctx, size) => {
  const own = mulberry32(88), mid = size / 2 + 2;
  const wood = ctx.createRadialGradient(mid, mid, 2, mid, mid, size / 2);
  wood.addColorStop(0, '#94683e'); wood.addColorStop(0.45, '#ab8052'); wood.addColorStop(0.6, '#c6a273'); wood.addColorStop(1, '#bd9a6c');
  ctx.fillStyle = wood; ctx.fillRect(0, 0, size, size);
  for (let r = 3; r < 60; r += 1.8 + own() * 2) { ctx.strokeStyle = `rgba(92, 58, 28, ${0.12 + own() * 0.26})`; ctx.lineWidth = 0.6 + own() * 0.9; ctx.beginPath(); ctx.ellipse(mid, mid, r, r * 0.95, 0.4, 0, 7); ctx.stroke(); }
  for (let n = 0; n < 6; n++) { const a = own() * 6.283, l = 16 + own() * 34; ctx.strokeStyle = 'rgba(52, 32, 16, .55)'; ctx.lineWidth = 0.8 + own(); ctx.beginPath(); ctx.moveTo(mid + Math.cos(a) * 4, mid + Math.sin(a) * 4); ctx.lineTo(mid + Math.cos(a + 0.08) * l, mid + Math.sin(a + 0.08) * l); ctx.stroke(); }
  ctx.strokeStyle = '#3a2a1d'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2 - 3, 0, 7); ctx.stroke();
}), { repeat: false });

// The ends of a cabin's logs after many winters: four in one picture, grey to brown, each with its own
// rings, checks that run in from the rim, and a dark edge.
export const oldEndMap = finish(makeCanvas(128, ctx => {
  const own = mulberry32(1907), T = 64;
  [[106, 100, 92], [112, 95, 76], [86, 81, 75], [124, 113, 99]].forEach(([r, g, b], n) => {
    const left = (n % 2) * T, top = (n >> 1) * T, mx = left + T / 2 + (own() - 0.5) * 11, my = top + T / 2 + (own() - 0.5) * 11;
    ctx.save(); ctx.beginPath(); ctx.rect(left, top, T, T); ctx.clip();
    const wood = ctx.createRadialGradient(mx, my, 1, mx, my, T * 0.56), shade = k => `rgb(${r * k | 0},${g * k | 0},${b * k | 0})`;
    wood.addColorStop(0, shade(0.6)); wood.addColorStop(0.3 + own() * 0.2, shade(0.82)); wood.addColorStop(0.7, shade(1.05)); wood.addColorStop(1, shade(0.7));
    ctx.fillStyle = wood; ctx.fillRect(left, top, T, T);
    for (let q = 2; q < 38; q += 1.5 + own() * 2.2) { ctx.strokeStyle = `rgba(34,25,18,${0.14 + own() * 0.34})`; ctx.lineWidth = 0.5 + own() * 0.8; ctx.beginPath(); ctx.ellipse(mx, my, q, q * (0.88 + own() * 0.1), n, 0, 7); ctx.stroke(); }
    for (let c = 0, many = 1 + Math.floor(own() * 3); c < many; c++) {        // checks: wedges, widest at the rim
      const a = own() * 6.283, w = 0.02 + own() * 0.045, inner = 3 + own() * 16, bend = (own() - 0.5) * 0.3;
      ctx.fillStyle = 'rgba(20,14,10,.8)'; ctx.beginPath(); ctx.moveTo(mx + Math.cos(a + bend) * inner, my + Math.sin(a + bend) * inner);
      ctx.lineTo(mx + Math.cos(a - w) * 40, my + Math.sin(a - w) * 40); ctx.lineTo(mx + Math.cos(a + w) * 40, my + Math.sin(a + w) * 40); ctx.fill();
    }
    ctx.strokeStyle = '#2a211a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(left + T / 2, top + T / 2, T / 2 - 1.5, 0, 7); ctx.stroke();
    ctx.restore();
  });
}), { repeat: false });

// ── cabin roof: rows of wooden shingles ──
const shingleGrain = fbmTile(256, 5, [8, 16, 32, 64], 6, 1);
const roofMoss = fbmTile(256, 71, [3, 6, 12, 24, 48]);
export const roofMap = finish(fromHeights(256, shingleGrain, (v, x, y) => {
  const row = Math.floor(y / 32), at = (x + (row % 2) * 16) % 256, one = at >> 5, col = at % 32;
  const odd = ((one * 37 + row * 61 + one * row * 13) % 17) / 16, slip = Math.floor(odd * 5), inRow = ((y + 32 - slip) % 32) / 32;      // no two of one tone, and some have slipped
  const k = (0.3 + v * 0.4) * (0.5 + 0.5 * inRow) * (col < 2 ? 0.5 : 1) * (0.74 + 0.5 * odd);
  const moss = Math.max(0, Math.min(1, (roofMoss[y * 256 + x] - 0.53 + (inRow - 0.5) * 0.09 + (col < 5 ? 0.05 : 0)) * 11)) * 0.75, g = 0.55 + v * 0.9;
  return [k * 150 * (1 - moss) + 58 * g * moss, k * 134 * (1 - moss) + 68 * g * moss, k * 120 * (1 - moss) + 32 * g * moss];
}));

// ── tree atlas: sixteen tiles in one texture, so a whole tree is one draw call ──
// [0] a spruce's bough from the side, with the twigs that hang from it, and in the lowest part of the tile (DEAD_TWIG) a dead branch
// [1] sprays of beech leaves  [2] furrowed bark
// [3] smooth bark (beech, fir, hazel)  [4] birch bark
// [5] a weeping bough from the side (birch, willow): it leaves the trunk at the tile's left edge, BOUGH_FOOT
//     of the way down, climbs and arches over, and leafy twigs hang from it in bundles
// [6] a larch's branch from above: the wood along the middle, from the tile's left edge, twigs with tufts to both sides  [7] sprays of oak leaves
// [8] three spruce boughs seen from above, a long one and two short ones, the trunk at the top (BOUGHS says where); hung up by that end they also hide the trunk
// [9] a clump at the end of a pine's limb, from above  [11] the same from the side: a heap on a limb that comes in along its foot, at the bottom
// [10] bark in plates (pine, spruce, larch, maple)
// [12] sprays of maple leaves  [13] of ash leaves  [14] of chestnut leaves  [15] bark in a net of ridges (ash)
export const BOUGH_FOOT = 0.6;
// The outline of what is painted in tile [5], round which its card is cut (shares of the tile, from its lower left corner): the whole tile has 0.4 more to it, which costs time and shows nothing.
export const BOUGH_CUT = [[0.08, 0.15], [0.95, 0.236], [0.995, 0.517], [0.846, 0.81], [0.27, 0.975], [0, 0.46]];
export const DEAD_TWIG = 0.18;                    // the share of tile [0], from below, that has the dead branch: it comes in at the left edge, half-way up
export const BOUGHS = [[0, 0.64, 0, 1], [0.66, 1, 0, 0.49], [0.66, 1, 0.51, 1]];      // the boughs of tile [8]: from the left, to the right, from above, to below, as shares of the tile; the twigs of all three are equally big
// A card of the conifers has the outline of what is painted on it, for what is only sky costs as much to draw as needles do, and thin needles with sky between them are gone from afar. All lengths are shares of the picture.
// [8] and [6]: a kite. Its points are where the bough starts and where it ends, and it is widest at KITE of the way. [0] and [11]: five corners, straight along the wood (or the limb), upright as far as GABLE
// of the depth, and pointed from there on. [9]: eight corners, four of them in the middle of the tile's edges, the others CLUMP from its middle both ways.
export const KITE = 0.54, GABLE = 0.4, CLUMP = 0.36;
// [1], [7], [12], [13] and [14] have four sprays each, rounded and lumpy ones that show no way they grow: a big one, two of half its width and a small one, so that a small card has as big leaves as a large one. Each has a
// six-sided place of its own, with little on it that is only sky, which would cost as much: `at` is its middle in the tile (0 to 1, from its lower left corner), `long` and `wide` are how far it reaches from there
// along `way` and across it; two of its corners are the ends of the one, four are at `SPRAY_CUT` of the way to either end, at its full width.
export const SPRAY_CUT = 0.55, SPRAYS = [{ at: [0.32, 0.32], way: [1, 0], long: 0.32, wide: 0.32 }, { at: [0.32, 0.82], way: [1, 0], long: 0.32, wide: 0.18 }, { at: [0.82, 0.32], way: [0, 1], long: 0.32, wide: 0.18 }, { at: [0.82, 0.82], way: [1, 0], long: 0.18, wide: 0.18 }];
// What the card of each is cut to, tile by tile: a hexagon as close round what is painted there as it goes, in shares of `long` and `wide` from its middle (its first and fourth corners are the ends along `way`). The place it is painted in is
// a third larger, and what a card has beside its leaves costs time and shows nothing. Fitted to the paintings, so a spray painted afresh needs its corners fitted again: all of it has to lie inside.
export const SPRAY_CARDS = {
  1: [[[-0.93, -0.07], [-0.36, -1.02], [0.43, -0.82], [0.93, 0.03], [0.58, 0.86], [-0.55, 0.91]], [[-0.8, -0.13], [-0.48, -0.81], [0.42, -0.93], [0.9, -0.12], [0.43, 0.9], [-0.44, 0.96]], [[-0.81, -0.14], [-0.53, -0.89], [0.54, -0.84], [0.82, -0.18], [0.48, 0.84], [-0.64, 0.73]], [[-0.86, 0.06], [-0.43, -1.01], [0.52, -0.62], [0.78, 0.09], [0.48, 0.86], [-0.52, 0.85]]],
  7: [[[-0.91, -0.06], [-0.33, -0.97], [0.54, -0.81], [0.84, -0.12], [0.52, 0.91], [-0.55, 0.81]], [[-0.93, 0.03], [-0.54, -0.88], [0.38, -0.96], [0.88, -0.04], [0.67, 0.68], [-0.46, 0.85]], [[-0.83, -0.02], [-0.57, -0.82], [0.31, -0.9], [0.9, 0.02], [0.48, 0.82], [-0.52, 0.9]], [[-0.83, -0.18], [-0.29, -0.9], [0.4, -0.76], [0.79, -0.17], [0.49, 0.9], [-0.47, 0.85]]],
  12: [[[-0.88, -0.04], [-0.36, -0.97], [0.45, -0.91], [0.86, -0.31], [0.67, 0.83], [-0.48, 0.93]], [[-0.92, -0.08], [-0.33, -0.96], [0.46, -0.79], [0.92, 0.13], [0.21, 0.86], [-0.44, 0.86]], [[-0.94, 0.01], [-0.44, -0.76], [0.34, -1.02], [0.91, -0.02], [0.49, 0.79], [-0.35, 0.78]], [[-0.86, -0.33], [-0.08, -0.82], [0.39, -0.67], [0.8, -0.15], [0.41, 0.88], [-0.53, 0.66]]],
  13: [[[-1.02, -0.04], [-0.43, -1.01], [0.53, -1.02], [0.99, 0.04], [0.57, 0.78], [-0.43, 1.1]], [[-1.02, 0.03], [-0.43, -1.07], [0.65, -0.74], [0.91, -0.15], [0.49, 1.04], [-0.51, 1.01]], [[-0.93, 0.2], [-0.61, -1], [0.77, -0.97], [0.78, 0.48], [0.54, 0.98], [-0.52, 1.05]], [[-0.93, 0.21], [-0.79, -0.5], [0.49, -0.97], [1.01, -0.1], [0.53, 1.03], [-0.58, 0.81]]],
  14: [[[-0.86, -0.78], [0.14, -1.02], [0.81, -0.6], [0.92, 0.63], [-0.23, 1.07], [-0.83, 0.53]], [[-1, 0], [-0.47, -0.87], [0.38, -1.03], [0.99, -0.02], [0.55, 0.97], [-0.43, 0.97]], [[-0.85, 0], [-0.75, -0.67], [0.05, -1.04], [0.89, -0.44], [0.76, 0.96], [-0.58, 0.96]], [[-0.94, 0.1], [-0.67, -0.73], [0.5, -0.96], [0.92, -0.14], [0.66, 0.8], [-0.02, 1.04]]],
};
const COLS = 4, ROWS = ATLAS_ROWS, T = 512, MARGIN = 0.025;               // a geometry uses a tile without its margin (see atlasTile)
const strokeColour = (h, s, l) => `hsl(${h}, ${s}%, ${l}%)`;
const treeCanvas = document.createElement('canvas');
treeCanvas.width = COLS * T; treeCanvas.height = ROWS * T;
// The relief of the bark: a layer for each kind, in the order of BARK_TILES (stage.js), made below from the very numbers and strokes the bark is painted with, so that ridges and clefts lie where you see them.
// It has only how far the surface leans, along the tile (red) and up it (green), 128 for not at all: two bytes a point, 2.8 MB in all with the smaller copies. Across, a layer is once round the trunk, without the
// tile's margin, so it goes on over the seam; up, it is the whole tile. The trees' shader reads it, on bark near by only (`relief` in shading.js).
// It takes some 50 ms to make, so that is put off until the first picture is up, a layer at a time: `carveBark()` makes the next one and says whether there are more (plants.js).
export const barkRelief = new THREE.DataArrayTexture(new Uint8Array(T * T * BARK_TILES.length * 2), T, T, BARK_TILES.length);
Object.assign(barkRelief, { format: THREE.RGFormat, wrapS: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, unpackAlignment: 1, anisotropy: Math.min(4, maxAniso) });
barkRelief.userData = { margin: MARGIN };
const carvings = [];
export function carveBark() {
  carvings.shift()?.();
  if (!carvings.length) barkRelief.needsUpdate = true;
  return carvings.length > 0;
}
later(() => {
  const ctx = treeCanvas.getContext('2d');
  // Paint one tile with its own corner as the origin; nothing can spill into its neighbours. Each
  // draws its random numbers (`own`) from a source of its own: repainting one leaves the others alone.
  const common = rnd, skip = n => { while (n--) common(); };       // what the atlas once drew from the common source: [4] and all that is painted after the atlas still get the numbers they always have
  let own;
  const tile = (n, source, paint) => {
    own = source;
    ctx.save(); ctx.translate((n % COLS) * T, Math.floor(n / COLS) * T);
    ctx.beginPath(); ctx.rect(0, 0, T, T); ctx.clip();
    paint(); ctx.restore();
  };
  const along = (f, a, b, c) => (1 - f) * (1 - f) * a + 2 * f * (1 - f) * b + f * f * c;   // a point on a curve
  const pointed = (len, wide) => { ctx.moveTo(-len / 2, 0); ctx.quadraticCurveTo(-len * 0.1, -wide, len / 2, 0); ctx.quadraticCurveTo(-len * 0.1, wide, -len / 2, 0); };
  const lobed = (len, wide) => {
    ctx.ellipse(0, 0, len / 2, wide * 0.27, 0, 0, 6.283);
    for (const k of [-0.27, 0, 0.25]) for (const side of [-1, 1]) { ctx.moveTo(len * k + wide * 0.25, side * wide * 0.3); ctx.arc(len * k, side * wide * 0.3, wide * 0.25, 0, 6.283); }
  };
  // The SPRAYS of a tile. The outline of each is that of several unequal lobes round a middle one, with single leaves standing out of it; no leaf is painted that the edge of the card would cut, and the lobes meet that
  // edge at a few points only, or it would show as a straight line. First comes a dark layer strewn all over, with holes in it, then in every lobe twigs that part from its middle with leaves in two rows along them,
  // the lightest in the middle of the lobe, so that a spray is made of lumps itself. `leaf` is [length, width] in pixels, `full` how much of the place the dark layer covers, `every` the pixels of twig to a leaf.
  // The place of one of the SPRAYS: its middle (X, Y), how far it reaches along its way and across (a, b), room(x, y): how far inside it a point is, and its lobes, [x, y, radius], none under `least`; deep(x, y): how far inside those.
  const placeOf = ({ at, way, long, wide }, least) => {
    const inner = T * (1 - 2 * MARGIN), X = T * MARGIN + at[0] * inner, Y = T * (1 - MARGIN) - at[1] * inner, a = long * inner, b = wide * inner, slant = Math.hypot(b, a * (1 - SPRAY_CUT)), size = Math.sqrt(a * b);
    const room = (x, y) => { const s = Math.abs((x - X) * way[0] - (y - Y) * way[1]), t = Math.abs((x - X) * way[1] + (y - Y) * way[0]); return Math.min(b - t, (a * b - s * b - t * a * (1 - SPRAY_CUT)) / slant); };
    const lobes = [[X, Y, Math.min(b, size) * 0.42]], n = a > b * 1.2 ? 7 : b > 100 ? 9 : 6, turn = own() * 6;
    for (let i = 0; i < n; i++) {
      const th = turn + (i + (own() - 0.5) * 0.55) / n * 6.283, out = 0.42 + own() * 0.27, s = Math.cos(th) * a * out, t = Math.sin(th) * b * out, x = X + s * way[0] + t * way[1], y = Y - s * way[1] + t * way[0];
      lobes.push([x, y, Math.max(least, Math.min((room(x, y) - least * 0.6) / 1.1, size * (0.22 + own() * 0.24)))]);
    }
    return { X, Y, a, b, way, room, lobes, deep: (x, y) => Math.max(...lobes.map(([lx, ly, r]) => r - Math.hypot(x - lx, y - ly))) };
  };
  const sprays = ({ leaf, outline, veins = null, hue, dull, wood, dark, light, full, every }) => {
    const leafAt = (x, y, a, l, grow, veined) => {
      const len = leaf[0] * (0.72 + own() * 0.5) * grow, wide = leaf[1] * (0.78 + own() * 0.45) * grow, h = hue[0] + own() * (hue[1] - hue[0]), sat = dull + own() * 12;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.fillStyle = strokeColour(h, sat, l); ctx.beginPath(); outline(len, wide); ctx.fill();
      if (veined && veins) veins(len, wide, h, sat, l);
      else if (veined) {                              // one half of a leaf in the light catches more of it, and its midrib shows
        ctx.globalAlpha = 0.55; ctx.fillStyle = strokeColour(h, sat, l + 6); ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.quadraticCurveTo(-len * 0.1, -wide * 0.8, len / 2, 0); ctx.fill();
        ctx.strokeStyle = strokeColour(h - 4, sat * 0.7, l - 8); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len * 0.4, 0); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    };
    ctx.lineCap = 'round';
    for (const spray of SPRAYS) {
      const { X, Y, a, b, way, room, lobes, deep } = placeOf(spray, leaf[0]), fits = (x, y) => room(x, y) > leaf[0] * (0.6 + 2.2 * own() * own()) + 1.5;      // fewer and fewer of them towards the edge
      for (let i = Math.round(a * b * 3.1 * full / (leaf[0] * leaf[1] * 0.6)); i > 0; i--) {
        const x = X + (own() * 2 - 1) * (way[0] ? a : b), y = Y + (own() * 2 - 1) * (way[0] ? b : a), d = deep(x, y);
        if (d > leaf[0] * (own() * 0.7 - 0.25) && fits(x, y)) leafAt(x, y, own() * 6.283, dark[0] + own() * (dark[1] - dark[0]), 1.05, false);
      }
      for (const [x, y, r] of lobes.slice(1).concat([lobes[0]])) {
        ctx.strokeStyle = wood; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(X, Y); ctx.quadraticCurveTo((X + x) / 2 + (own() - 0.5) * r * 0.5, (Y + y) / 2 + (own() - 0.5) * r * 0.5, x, y); ctx.stroke();
        const twigs = Math.max(5, Math.round(r * 6.283 / (leaf[0] * 1.55))), start = own() * 6;
        for (let k = 0; k < twigs; k++) {
          const th = start + (k + (own() - 0.5) * 0.7) / twigs * 6.283, long = r * (0.7 + own() * 0.55), bend = (own() - 0.5) * 0.7;
          for (let d = r * (k % 2 ? 0.45 : 0.12), side = k % 4 < 2 ? 1 : -1; d < long; d += every * (0.7 + own() * 0.6), side = -side) {
            const f = d / long, w = th + bend * f, a = w + (d + every > long ? 0 : side * (0.5 + own() * 0.5)), lx = x + Math.cos(w) * d + Math.cos(a) * leaf[0] * 0.35, ly = y + Math.sin(w) * d + Math.sin(a) * leaf[0] * 0.35;
            if (fits(lx, ly)) leafAt(lx, ly, a, light[0] + own() * (light[1] - light[0]) - 7 * f * f, 1, true);
          }
        }
      }
    }
  };
  // The SPRAYS of a tile whose leaves stand round the ends of its twigs, in stars: all over the lobes of a spray, `apart` pixels from each other, first the shaded ones and then, on their twigs, those in the light. A star has `many` leaves (the least and the most)
  // of up to `long` pixels, shorter where its place ends; it is `inside` pixels or more within a lobe, and its leaves reach out of that; `leafOf(long, hue, light, lit)` paints one along x from the twig's end.
  const stars = ({ long, many, apart, inside, leafOf, hue, wood, dark, light }) => {
    ctx.lineCap = 'round';
    for (const spray of SPRAYS) {
      const { X, Y, a, b, way, room, lobes } = placeOf(spray, long * 0.5);
      const spots = (gap, least) => {
        const found = [];
        for (let i = 0; i < 1400; i++) {
          const x = X + (own() * 2 - 1) * (way[0] ? a : b), y = Y + (own() * 2 - 1) * (way[0] ? b : a);
          if (room(x, y) > long * 0.45 && lobes.some(([p, q, r]) => r > least && (p - x) ** 2 + (q - y) ** 2 < (r - least) ** 2) && found.every(([p, q]) => (p - x) ** 2 + (q - y) ** 2 > gap * gap)) found.push([x, y]);
        }
        return found;
      };
      const star = (x, y, [lo, hi], lit) => {
        const n = many[0] + Math.floor(own() * (many[1] - many[0] + 1)), turn = own() * 6.283, tone = lo + own() * (hi - lo), h = hue[0] + own() * (hue[1] - hue[0]);
        for (let k = 0; k < n; k++) {
          const w = turn + (k + (own() - 0.5) * 0.9) / n * 6.283, l = fits(room, x, y, w, 3, long * (0.6 + own() * 0.46));
          if (l < long * 0.42) continue;
          ctx.save(); ctx.translate(x, y); ctx.rotate(w); leafOf(l, h + own() * 6 - 3, tone + own() * 5 - 2.5, lit); ctx.restore();
        }
      };
      for (const [x, y] of spots(apart * 0.75, inside * 0.5)) star(x, y, dark, false);
      ctx.strokeStyle = wood;
      for (const [x, y, r] of lobes.slice(1)) { ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(X, Y); ctx.quadraticCurveTo((X + x) / 2 + (own() - 0.5) * r * 0.5, (Y + y) / 2 + (own() - 0.5) * r * 0.5, x, y); ctx.stroke(); }
      const lit = spots(apart, inside);
      ctx.lineWidth = 1.6;
      for (const [x, y] of lit) { const [px, py] = lobes.reduce((p, q) => Math.hypot(q[0] - x, q[1] - y) < Math.hypot(p[0] - x, p[1] - y) ? q : p); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke(); }
      for (const [x, y] of lit) star(x, y, light, true);
    }
  };
  // A conifer's twig: short needles raking forward on both sides of it, over a solid core that keeps it whole from far away. `shades` is the
  // lightness of the core and of each layer of needles; `young`: how many pixels at its end are this year's shoot, soft and pale.
  const needled = (x0, y0, x1, y1, len, core, hue, shades, young = 0) => {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l;
    ctx.strokeStyle = strokeColour(hue, 22, shades[0]); ctx.lineWidth = core;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.lineWidth = 1.5;
    for (let k = 1; k < shades.length + (young > 0); k++) {
      const fresh = k === shades.length, light = fresh ? shades[k - 1] + 9 : shades[k];
      ctx.strokeStyle = fresh ? strokeColour(hue - 22 + own() * 8, 34, light + own() * 5) : strokeColour(hue - 8 + own() * 16, 18 + own() * 10, light + own() * 4);
      ctx.beginPath();
      for (let d = fresh ? Math.max(0, l - young) : own() * 3; d < l; d += 2.6 + own() * 1.6) {
        const n = len * (0.7 + own() * 0.5) * Math.min(1, 0.6 + (l - d) / l), side = own() < 0.5 ? -1 : 1, rake = 0.5 + own() * 0.6, x = x0 + ux * d, y = y0 + uy * d;
        ctx.moveTo(x, y); ctx.lineTo(x + (ux * rake - uy * side * 0.75) * n, y + (uy * rake + ux * side * 0.75) * n);
      }
      ctx.stroke();
    }
  };
  // A twig with a bend in it, needled along both halves.
  const bentTwig = (x0, y0, x1, y1, bow, len, core, hue, shades, young) => {
    const mx = (x0 + x1) / 2 - (y1 - y0) * bow, my = (y0 + y1) / 2 + (x1 - x0) * bow;
    needled(x0, y0, mx, my, len, core, hue, shades); needled(mx, my, x1, y1, len, core * 0.8, hue, shades, young);
  };

  const uvAt = v => T * (MARGIN + (1 - 2 * MARGIN) * v);
  // How many pixels a place is inside an outline (its corners in turn), and how long a twig from x, y the way `a` points may be to end `left` pixels inside it. No needle may meet
  // the edge of its card: where one cuts through needles, you see a ruled line.
  const within = corners => { const middle = [0, 1].map(k => corners.reduce((sum, c) => sum + c[k], 0) / corners.length), edges = corners.map(([x, y], i) => { const [p, q] = corners[(i + 1) % corners.length], l = Math.hypot(p - x, q - y), n = [(q - y) / l, (x - p) / l], way = Math.sign((middle[0] - x) * n[0] + (middle[1] - y) * n[1]); return [x, y, n[0] * way, n[1] * way]; }); return (x, y) => Math.min(...edges.map(([ex, ey, nx, ny]) => (x - ex) * nx + (y - ey) * ny)); };
  const fits = (room, x, y, a, left, most = T) => { let l = most; while (l > 6 && room(x + Math.cos(a) * l, y + Math.sin(a) * l) < left) l -= 4; return l; };
  // [0] a bough of a spruce from the side: the wood along the top, never straight, short twigs up from it, long ones down, the longest in the middle. The upper half of it is closed, by shaded twigs behind the
  // others, so that it hides what is behind it from any distance; below they end one by one, with the sky between them. Under it, clear of it, a dead branch: thin, bent, with fine twigs to both sides, grey with lichen.
  tile(0, mulberry32(2100), () => {
    ctx.lineCap = 'round';
    const deep = uvAt(0.79), side = uvAt(0) + (deep - uvAt(0)) * GABLE, room = within([[uvAt(0), uvAt(0)], [uvAt(1), uvAt(0)], [uvAt(1), side], [T / 2, deep], [uvAt(0), side]]);
    const wood = x => 45 + Math.sin(x / 58) * 9 + Math.sin(x / 19) * 4, thinner = x => Math.min(1, 0.22 + Math.min(x, T - x) / 110) * (0.9 + 0.1 * Math.sin(x / 13));        // towards both ends they are shorter and shorter, or the last ones would stand there like a cut
    for (let x = 24; x < T - 34; x += 15 + own() * 12) {
      const a = -0.3 - own() * 0.7, l = Math.min(20 + own() * 24, fits(room, x, wood(x), a, 6));
      bentTwig(x, wood(x), x + Math.cos(a) * l, wood(x) + Math.sin(a) * l, 0.1, 7, 7, 104 + own() * 16, [17, 21, 27], 10);
    }
    for (let x = 24; x < T - 24; x += 5 + own() * 4) {                          // the shaded ones behind
      const y0 = wood(x), a = 1.571 + (own() - 0.5) * 0.5, l = fits(room, x, y0, a, 12) * (0.6 + own() * 0.28) * thinner(x);
      bentTwig(x, y0, x + Math.cos(a) * l, y0 + Math.sin(a) * l, (own() - 0.5) * 0.16, 8, 13, 104 + own() * 14, [12, 15, 19], 0);
    }
    for (let x = 22; x < T - 22; x += 12 + own() * 9) {
      const y0 = wood(x), a = 1.571 + (own() - 0.5) * 0.32, l = fits(room, x, y0, a, 9) * (own() < 0.2 ? 0.55 + own() * 0.2 : 0.76 + own() * 0.24) * thinner(x), light = 19 + own() * 8, hue = 98 + own() * 24, bow = (own() - 0.5) * 0.14;
      for (let d = 0.14; d < 0.92; d += (15 + own() * 13) / l) {
        const s = own() < 0.5 ? -1 : 1, bx = x + Math.cos(a) * l * d - l * bow * 2 * d * (1 - d), by = y0 + Math.sin(a) * l * d, b = a - s * (0.55 + own() * 0.3), r = fits(room, bx, by, b, 9, 15 + own() * 20);
        needled(bx, by, bx + Math.cos(b) * r, by + Math.sin(b) * r, 6, 6.5, hue, [light - 4, light, light + 5], 7);
      }
      bentTwig(x, y0, x + Math.cos(a) * l, y0 + Math.sin(a) * l, bow, 7, 8.5, hue, [light - 4, light, light + 5], 16);
    }
    for (let x = 0; x < T - 26; x += 14) { ctx.strokeStyle = '#3f372c'; ctx.lineWidth = 7 - 5 * x / T; ctx.beginPath(); ctx.moveTo(x, wood(x)); ctx.lineTo(x + 14, wood(x + 14)); ctx.stroke(); }
    for (let x = 60; x < T - 30; x += 16) needled(x, wood(x), x + 16, wood(x + 16), 6, 3, 106, [16, 21, 26]);
    const Y = T * (1 - DEAD_TWIG / 2), dead = l => strokeColour(34 + own() * 14, 9 + own() * 8, l + own() * 9), line = [[-4, Y + 4], [90, Y - 5], [200, Y + 7], [330, Y - 4], [430, Y - 14], [498, Y - 10]];
    const at = f => { const s = f * (line.length - 1), i = Math.min(line.length - 2, Math.floor(s)); return [0, 1].map(k => line[i][k] + (line[i + 1][k] - line[i][k]) * (s - i)); };
    for (let i = 0; i < 26; i++) {                     // no two alike, and some with a twig of their own
      const f = 0.06 + 0.9 * (i + own()) / 26, [x, y] = at(f), side = own() < 0.5 ? 1 : -1, l = (18 + 80 * own() * own() + 14 * own()) * (1.15 - f * 0.5), keep = v => Math.max(T * (1 - DEAD_TWIG) + 6, Math.min(T - 5, v)), up = y + side * l * (0.25 + own() * 0.75), bow = own() - 0.3;
      const x1 = Math.min(T - 5, x + l * (0.35 + own() * 0.6)), y1 = keep(up);
      ctx.strokeStyle = dead(24); ctx.lineWidth = 3.4 - f * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + l * 0.25, y + (y1 - y) * bow, x1, y1); ctx.stroke();
      if (l > 45) { ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo((x + x1) / 2, (y + y1) / 2); ctx.lineTo(Math.min(T - 5, (x + x1) / 2 + 26 * own() + 8), keep((y + y1) / 2 - side * (6 + own() * 16))); ctx.stroke(); }
    }
    for (let i = 0; i < 40; i++) { const f = i / 40, [x0, y0] = at(f), [x1, y1] = at(f + 0.027); ctx.strokeStyle = dead(26); ctx.lineWidth = 9 * (1 - f) + 4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  });
  // [8] boughs of a spruce or a fir from above, each in its kite: side twigs that rake forward like the teeth of a comb, each a little different, with a few small twigs on the outer half of each. Shaded twigs
  // underneath close the inner two thirds, so that a bough holds together from afar; round them the comb stands free, which is what tells a needle tree from one with small leaves. The wood winds, or the fold
  // of a card along it would be a ruled line. Old needles are dark, the ends of the twigs pale.
  tile(8, mulberry32(2108), () => {
    ctx.lineCap = 'round';
    for (const [l, r, t, b] of BOUGHS) {
      const cx = uvAt((l + r) / 2), top = uvAt(t), all = uvAt(b) - top, long = all - 9, wide = top + all * KITE, big = long > 300 ? 1 : 0.6, room = within([[cx, top], [uvAt(r), wide], [cx, top + all], [uvAt(l), wide]]);
      const X = y => cx + (Math.sin(y / 27 + cx) * 7 + Math.sin(y / 71 + 1) * 13) * big * Math.min(1, y / 40) * Math.max(0, 1 - y / long * 1.15), twigs = [], way = (side, f, by) => 1.571 - side * (1.571 - 0.5 - by - f * 0.45);
      for (const side of [-1, 1]) for (let y = 5; y < long - 40; y += 5 + own() * 4) {      // the shaded ones
        const a = way(side, y / long, own() * 0.4), l = fits(room, X(y), top + y, a, 10) * (0.5 + own() * 0.26);
        bentTwig(X(y), top + y, X(y) + Math.cos(a) * l, top + y + Math.sin(a) * l, side * 0.06, 8, 13, 106 + own() * 12, [12, 15, 19], 0);
      }
      for (const side of [-1, 1]) for (let y = 4 + own() * 8; y < long - 30; y += (17 + own() * 13) * (1 - 0.25 * y / long)) {
        const a = way(side, y / long, own() * 0.24), l = fits(room, X(y), top + y, a, 8) * (own() < 0.25 ? 0.5 + own() * 0.15 : 0.74 + own() * 0.26), hue = 97 + own() * 24, light = 19 + own() * 8, bow = side * (0.03 + own() * 0.07), x1 = Math.cos(a) * l, y1 = Math.sin(a) * l;
        for (let k = 0.34 + own() * 0.1, s = own() < 0.5 ? 1 : -1; k < 0.94; k += (15 + own() * 11) / l, s = -s) {
          const b = a + s * (0.4 + own() * 0.3), bx = X(y) + x1 * k - y1 * bow * 4 * k * (1 - k), by = top + y + y1 * k + x1 * bow * 4 * k * (1 - k), n = fits(room, bx, by, b, 8, 11 + own() * 13 + l * 0.09);
          twigs.push([bx, by, bx + Math.cos(b) * n, by + Math.sin(b) * n, hue, light + 3, 8, 0, 6, 6]);
        }
        twigs.push([X(y), top + y, X(y) + x1, top + y + y1, hue, light, 15, bow, 7, 8]);
      }
      for (const [x0, y0, x1, y1, hue, light, young, bow, len, core] of twigs) bentTwig(x0, y0, x1, y1, bow, len, core, hue, [light - 4, light, light + 5], young);
      ctx.strokeStyle = '#3f372c';                     // the wood shows between the twigs, thinner and lost towards the tip
      for (let y = 0; y < long * 0.7; y += 10) { ctx.lineWidth = (6 - 5 * y / long) * (0.4 + 0.6 * big); ctx.beginPath(); ctx.moveTo(X(y), top + y); ctx.lineTo(X(y + 10), top + y + 10); ctx.stroke(); }
      for (let y = long * 0.22; y < long - 4; y += 18) needled(X(y), top + y, X(y + 20), top + Math.min(long, y + 20), 7 - 2.5 * Math.max(0, y / long - 0.75) * 4, 6, 106, [15, 20, 26], y > long - 50 ? 20 : 0);
    }
  });
  // [1] beech: small pointed leaves, a fresh green
  tile(1, mulberry32(1101), () => sprays({ leaf: [14, 8.6], outline: pointed, hue: [71, 89], dull: 31, wood: '#5a5040', dark: [21, 31], light: [31, 45], full: 0.55, every: 9 }));
  let dashes;
  // [2] [3] [10] bark. Each trunk's own colour tints it. The pattern goes round and meets where the
  // trunk closes, and every kind is as light, on the whole, as the others.
  {
    const LIGHT = 0.655, grain = fbmTile(T, 6, [8, 32, 64], 6, 1, 0.8), flow = fbmTile(T, 61, [4, 8, 16], 5, 1, 0.5), flakes = fbmTile(T, 62, [4, 8, 16], 3, 1, 0.6);
    const from = Int32Array.from({ length: T }, (_, x) => Math.floor((((x + 0.5) / T - MARGIN) / (1 - 2 * MARGIN) + 1) % 1 * T));
    const bark = (n, light) => {
      const img = ctx.createImageData(T, T);
      for (let y = 0, i = 0; y < T; y++) for (let x = 0; x < T; x++, i += 4) {
        const k = light(y * T + from[x], y * T + from[(x + 2) % T]);
        img.data[i] = k * 255; img.data[i + 1] = k * 248; img.data[i + 2] = k * 238; img.data[i + 3] = 255;
      }
      ctx.putImageData(img, (n % COLS) * T, Math.floor(n / COLS) * T);
    };
    // The same for its relief: `height(i)` is how far the bark stands out at a point, in points of the tile. A trunk's tiles are turned over one after the other, and what leans up in one leans down in the next: so nothing leans up or down where
    // they join, or a line would go round the trunk there.
    const carve = (n, of) => carvings.push(() => {
      const height = of(), high = new Float32Array(T * T), start = BARK_TILES.indexOf(n) * T * T * 2, { data } = barkRelief.image;
      for (let i = 0; i < high.length; i++) high[i] = height(i);
      for (let y = 0, o = start; y < T; y++) {       // a texture's rows count from below, a canvas's from above
        const row = (T - 1 - y) * T, up = ((T - 2 - y + T) % T) * T, down = ((T - y) % T) * T, off = Math.max(0, Math.min(1, (Math.min(y + 0.5, T - y - 0.5) - MARGIN * T) / 36)), level = off * off * (3 - 2 * off);
        for (let x = 0; x < T; x++, o += 2) {
          const dx = (high[row + (x + 1) % T] - high[row + (x + T - 1) % T]) / 2, dy = (high[up + x] - high[down + x]) / 2 * level, l = Math.sqrt(dx * dx + dy * dy + 1);
          data[o] = 128.5 - dx / l * 127; data[o + 1] = 128.5 - dy / l * 127;
        }
      }
    });
    // What is painted by strokes is painted once more for that, small and on its own, on middle grey: what is darker lies deeper.
    const strokes = (draw, height) => {
      const c = document.createElement('canvas'); c.width = c.height = T;
      const to = c.getContext('2d', { willReadFrequently: true });
      to.fillStyle = '#808080'; to.fillRect(0, 0, T, T); draw(to);
      const { data } = to.getImageData(0, 0, T, T), at = Int32Array.from({ length: T }, (_, x) => Math.floor((MARGIN + (1 - 2 * MARGIN) * (x + 0.5) / T) * T));
      return i => height(data[(i - i % T + at[i % T]) * 4] / 128 - 1, i);
    };
    const crack = (v, wide) => Math.max(0, 1 - Math.abs(v - 0.5) / wide);           // dark lines that wander up the trunk and join: where the noise crosses its middle
    // furrowed: deep cracks between rounded ridges, each lit from one side
    bark(2, (i, j) => LIGHT + 0.045 + (grain[i] - 0.5) * 0.55 + (flow[i] - flow[j]) * 2.4 - crack(flow[i], 0.05) * 0.34 - crack(flakes[i], 0.018) * 0.16);
    const ridge = (v, wide) => Math.abs(v - 0.5) > wide * 2.6 ? 1 : 1 - Math.exp(-(((v - 0.5) / wide) ** 2));       // the ground between such cracks: rounded, and deep where the crack is
    carve(2, () => i => ridge(flow[i], 0.055) * 9 + ridge(flakes[i], 0.03) * 3 + (grain[i] - 0.5) * 5);
    // plates: thin flakes lying over each other in steps, with a dark edge under each, and cracks between the plates
    bark(10, (i, j) => {
      const step = flakes[i] * 8, level = Math.floor(step), lip = Math.max(0, 1 - (step - level) / 0.3);
      return LIGHT + 0.045 + ((level * 3) % 5 - 2) * 0.035 + (grain[i] - 0.5) * 0.4 + (flakes[i] - flakes[j]) * 0.8 - lip * 0.2 - crack(flow[i], 0.028) * 0.3;
    });
    carve(10, () => i => { const step = flakes[i] * 8, level = Math.floor(step); return (level + Math.min(1, (step - level) / 0.3)) * 4 + ridge(flow[i], 0.035) * 6 + (grain[i] - 0.5) * 3.5; });
    // a net: low pale ridges that part and meet again, with narrow, pointed furrows between them
    const net = new Float32Array(T * T);             // how deep in a furrow: 0 on the ridges, which follow two sets of slanting lines
    for (let y = 0, k = 0; y < T; y++) for (let x = 0; x < T; x++, k++) {
      const w = (flow[k] - 0.5) * 1.5 + (flakes[k] - 0.5) * 1.2, a = x / T * 16 + y / T * 5 + w, b = x / T * 16 - y / T * 5 + w * 0.7;
      const d = Math.max(0, Math.min(1, (Math.min(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b))) * 2 - 0.25) / 0.65)); net[k] = d * d * (3 - 2 * d);
    }
    bark(15, (i, j) => LIGHT + 0.06 + (grain[i] - 0.5) * 0.45 + (net[j] - net[i]) * 0.5 - net[i] * 0.24);
    carve(15, () => i => (1 - net[i]) * 9 + (grain[i] - 0.5) * 5);
    let folds;                                       // low waves that lie across the trunk: smooth bark has nothing else
    // smooth: a fine skin with faint creases across it, pale blotches of lichen, and the eyes left by lost branches
    bark(3, i => LIGHT + (grain[i] - 0.5) * 0.3 + (flakes[i] - 0.5) * 0.35);
    const creases = ctx => {
      const round = T * (1 - 2 * MARGIN), thrice = draw => { for (const dx of [-round, 0, round]) { ctx.save(); ctx.translate(dx, 0); draw(); ctx.restore(); } };
      for (let i = 0; i < 26; i++) {
        const x = own() * T, y = own() * T, r = 10 + own() * 26, spots = [...Array(16)].map(() => [x + (own() - 0.5) * r * 2.4, y + (own() - 0.5) * r * 3, r * (0.08 + own() * 0.24)]);
        thrice(() => { ctx.fillStyle = 'rgba(232, 238, 220, 0.14)'; for (const [px, py, pr] of spots) { ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 1.3, 0, 0, 6.283); ctx.fill(); } });
      }
      for (let i = 0; i < 380; i++) {
        const x = own() * T, y = own() * T, w = 4 + own() * own() * 46, dip = (own() - 0.5) * 5, a = 0.07 + own() * 0.17;
        thrice(() => { ctx.strokeStyle = `rgba(40, 37, 32, ${a})`; ctx.lineWidth = 0.9 + a * 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + w / 2, y + dip, x + w, y); ctx.stroke(); });
      }
      for (let i = 0; i < 3; i++) {
        const x = own() * T, y = 60 + own() * (T - 120), w = 14 + own() * 12;
        thrice(() => {
          ctx.fillStyle = 'rgba(38, 35, 30, 0.35)'; ctx.beginPath(); ctx.ellipse(x, y, w, w * 0.42, 0, 0, 6.283); ctx.fill();
          ctx.strokeStyle = 'rgba(38, 35, 30, 0.3)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x - w * 2.1, y + w * 1.1); ctx.quadraticCurveTo(x, y - w * 1.6, x + w * 2.1, y + w * 1.1); ctx.stroke();
        });
      }
    };
    tile(3, mulberry32(1103), () => creases(ctx));
    // (The lichen, which is paler, is flat: raised, its blotches looked like scales.)
    carve(3, () => { own = mulberry32(1103); folds = fbmTile(T, 63, [2, 6, 14], 1, 6); return strokes(creases, (k, i) => Math.min(k, 0) * 10 + (folds[i] - 0.5) * 34 + (flakes[i] - 0.5) * 9 + (grain[i] - 0.5) * 1.5); });
    // birch: a smooth skin in thin sheets that part in lines across it, and the dashes and scars painted below, which lie deeper
    dashes = marks => carve(4, () => strokes(to => marks.forEach(mark => mark(to)), (k, i) => k * 7 + (folds[i] - 0.5) * 46 + (flakes[i] - 0.5) * 3));
  }
  // [4] birch bark: white, with thin dark dashes across it and black scars where branches fell
  skip(94630);
  tile(4, common, () => {
    const marks = [], both = mark => { mark(ctx); marks.push(mark); };
    ctx.fillStyle = '#e9e6dc'; ctx.fillRect(0, 0, T, T);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(${150 + own() * 40}, ${138 + own() * 40}, ${122 + own() * 40}, 0.16)`;
      ctx.fillRect(own() * T - 60, own() * T, 40 + own() * 130, 3 + own() * 9);
    }
    for (let i = 0; i < 170; i++) {
      const w = 8 + own() * 46;
      const colour = `rgba(42, 38, 34, ${0.5 + own() * 0.4})`, x = 12 + own() * (T - 24 - w), y = own() * T, h = 1.5 + own() * 2.5;
      both(to => { to.fillStyle = colour; to.fillRect(x, y, w, h); });
    }
    for (let i = 0; i < 7; i++) {
      const x = 70 + own() * (T - 140), y = 40 + own() * (T - 80), w = 20 + own() * 30;
      both(to => { to.fillStyle = '#27231f'; to.beginPath(); to.moveTo(x - w, y + w * 0.5); to.quadraticCurveTo(x, y - w * 0.9, x + w, y + w * 0.5); to.quadraticCurveTo(x, y + w * 0.1, x - w, y + w * 0.5); to.fill(); });
    }
    dashes(marks);
  });
  // [5] a weeping bough. The twigs hang in bundles with sky between them: from far away a bundle is
  // still there and so is the gap, where strands spread evenly would melt into one pale sheet.
  tile(5, mulberry32(1105), () => {
    ctx.lineCap = 'round';
    const X = f => along(f, -6, T * 0.46, T * 0.9), Y = f => along(f, T * BOUGH_FOOT, -T * 0.1, T * 0.4), strands = [], wood = [];
    for (let b = 0; b < 12; b++) {
      const f = 0.16 + 0.84 * (b + own() * 0.7) / 12, x = X(f), y = Y(f), out = (own() - 0.35) * 80, up = b % 3 === 1 ? 20 + own() * 50 : own() * 20;      // each hangs from the end of a side twig, some of which stand up first
      const x1 = Math.max(28, Math.min(T - 40, x + out)), y1 = Math.max(18, y - up);
      wood.push([x, y, (x + x1) / 2, y1 - 6, x1, y1]);
      const long = T * (0.14 + 0.44 * own() * own() + 0.1 * own()) * (0.75 + 0.5 * Math.sin(f * 2.6));
      for (let s = 0; s < 5; s++) {
        const from = own(), sx = x + (x1 - x) * from, sy = y + (y1 - y) * from, len = Math.min(T - 16 - sy, long * (0.45 + own() * 0.65)), drift = (own() - 0.4) * 62;
        strands.push([sx, sy, sx + drift, sy + len * 0.3, sx + drift * 0.95, sy + len, len]);
      }
    }
    for (let i = 0; i < 18; i++) {              // single ones between the bundles, long and short: without them a bough is a fringe of rags
      const f = 0.12 + 0.86 * (i + own()) / 18, x = X(f), y = Y(f) + own() * 20, len = Math.min(T - 16 - y, T * (0.12 + 0.4 * own())), drift = (own() - 0.4) * 50;
      strands.push([x, y, x + drift, y + len * 0.35, x + drift, y + len, len]);
    }
    const curve = ([x, y, x1, y1, x2, y2], wide) => { ctx.lineWidth = wide; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x1, y1, x2, y2); ctx.stroke(); };
    for (const [lo, hi, every] of [[16, 24, 6], [26, 39, 6.5]]) {
      ctx.strokeStyle = '#4a3a30';
      ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.quadraticCurveTo(T * 0.46, -T * 0.1, X(1), Y(1)); ctx.stroke();
      for (const w of wood) curve(w, 2.8);
      for (const w of strands) curve(w, 1.5);
      for (const [x, y, x1, y1, x2, y2, len] of strands) for (let d = own() * 8, side = 1; d < len; d += every * (0.6 + own() * 0.8), side = -side) {
        const f = d / len, size = (12 + own() * 6) * (1 - f * 0.25), a = 1.571 - side * (0.35 + own() * 1.05), hue = 72 + own() * 18;
        ctx.save(); ctx.translate(Math.max(14, Math.min(T - 14, along(f, x, x1, x2))), along(f, y, y1, y2)); ctx.rotate(a); ctx.translate(size * 0.55, 0);
        ctx.fillStyle = strokeColour(hue, 29 + own() * 14, lo + own() * (hi - lo) + f * 4); ctx.beginPath(); pointed(size, size * 0.56); ctx.fill();
        ctx.restore();
      }
    }
  });
  // [6] a larch's branch in its kite: the thin wood runs along the middle of the tile, and thin twigs go off to both sides and forward. On the twigs sit small soft tufts of short needles, close together
  // near the wood, with darker ones behind them, and with the sky between one twig and the next towards their ends.
  tile(6, mulberry32(2106), () => {
    ctx.lineCap = 'round';
    const mid = T / 2, room = within([[uvAt(0), mid], [uvAt(KITE), uvAt(0)], [uvAt(1), mid], [uvAt(KITE), uvAt(1)]]), Y = x => mid + Math.sin(x / 70) * 7, tuft = (x, y, r, light, hue, wide = 1) => {
      for (const [n, up, thick] of [[11, 0, 2.8], [8, 9, 1.9]]) {
        ctx.strokeStyle = strokeColour(hue + own() * 10, 30 + own() * 12, light + up); ctx.lineWidth = thick * wide; ctx.beginPath();
        for (let i = 0; i < n; i++) { const a = own() * 6.283, l = Math.min(r * (0.6 + own() * 0.6), Math.max(2, room(x, y) - 3)); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); }
        ctx.stroke();
      }
    };
    for (const shaded of [true, false]) for (let x = 14; x < T - 40; x += shaded ? 5 + own() * 5 : 7 + own() * 10) {
      const side = own() < 0.5 ? 1 : -1, a = side * (1.571 - own() * 0.95), y = Y(x), l = fits(room, x, y, a, 12) * (shaded ? 0.3 + own() * 0.35 : own() < 0.3 ? 0.45 : 0.7 + own() * 0.3) * Math.min(1, 0.55 + x / 200), bow = (own() - 0.5) * 0.3, hue = 78 + own() * 16;
      const at = d => [x + Math.cos(a) * l * d - Math.sin(a) * l * bow * d * (1 - d), y + Math.sin(a) * l * d + Math.cos(a) * l * bow * d * (1 - d)];
      ctx.strokeStyle = '#5a4936'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(x, y); for (let d = 0.25; d <= 1; d += 0.25) ctx.lineTo(...at(d)); ctx.stroke();
      for (let d = 6 + own() * 6; d < l + 4; d += 9 + own() * 7) { const [tx, ty] = at(Math.min(1, d / l)); tuft(tx + (own() - 0.5) * 7, ty, shaded ? 11 : 8 + own() * 5, shaded ? 17 + own() * 5 : 26 + own() * 9, hue, shaded ? 1.4 : 1); }
    }
    for (let x = 0; x < T - 20; x += 16) { ctx.strokeStyle = '#5d4c39'; ctx.lineWidth = 8 - 6.5 * x / T; ctx.beginPath(); ctx.moveTo(x, Y(x)); ctx.lineTo(x + 16, Y(x + 16)); ctx.stroke(); }
    for (let x = 30; x < T - 20; x += 11 + own() * 10) tuft(x, Y(x) + (own() - 0.5) * 10, 9 + own() * 4, 24 + own() * 8, 84);
  });
  // [7] oak: darker, its leaves bigger and lobed
  tile(7, mulberry32(1107), () => sprays({ leaf: [18, 11.5], outline: lobed, hue: [74, 92], dull: 27, wood: '#4d4335', dark: [11, 18], light: [20, 32], full: 0.62, every: 11 }));
  // [12] sycamore maple: large leaves with five pointed lobes, a deep, cool green, lying over one another like tiles
  const palmate = (len, wide) => {
    const lobes = [[-1.9, 0.42], [-0.86, 0.64], [0, 0.7], [0.86, 0.64], [1.9, 0.42]], y = wide / len, at = (a, r) => [(Math.cos(a) * r - 0.16) * len, Math.sin(a) * r * len * y];
    ctx.moveTo(...at(3.142, 0.14));
    lobes.forEach(([a, r], i) => { const [p, q] = [lobes[i - 1]?.[0] ?? -2.5, lobes[i + 1]?.[0] ?? 2.5]; ctx.lineTo(...at((p + a) / 2, i ? 0.33 : 0.2)); ctx.quadraticCurveTo(...at(a - 0.26, r * 0.72), ...at(a, r)); ctx.quadraticCurveTo(...at(a + 0.26, r * 0.72), ...at((q + a) / 2, i < 4 ? 0.33 : 0.2)); });
    ctx.closePath();
  };
  tile(12, mulberry32(1112), () => sprays({ leaf: [26, 26], outline: palmate, hue: [84, 99], dull: 27, wood: '#5b5247', dark: [14, 21], light: [25, 38], full: 1.5, every: 9,
    veins: (len, wide, h, sat, l) => { ctx.strokeStyle = strokeColour(h - 10, sat * 0.8, l + 8); ctx.lineWidth = 1; ctx.beginPath(); for (const a of [-0.86, 0, 0.86]) { ctx.moveTo(-0.16 * len, 0); ctx.lineTo((Math.cos(a) * 0.5 - 0.16) * len, Math.sin(a) * 0.5 * wide); } ctx.stroke(); } }));
  // [13] ash: feathered leaves, four or five pairs of narrow leaflets and one at the end, that arch out of the ends of thick twigs. They part at the edge of a spray, and the sky shows between them
  tile(13, mulberry32(1113), () => stars({ long: 50, many: [5, 6], apart: 37, inside: 19, hue: [80, 95], wood: '#6d6656', dark: [17, 25], light: [30, 43], leafOf: (long, h, l, lit) => {
    const bow = (own() - 0.5) * 0.5 * long, X = f => long * f, Y = f => bow * f * f, pairs = long > 34 ? 5 : 4, size = long * 0.27;
    for (const side of [-1, 1]) {                  // the side that faces the light is a little paler; in the shade both are one path
      const dull = 26 + own() * 9;
      if (lit || side < 0) { ctx.fillStyle = strokeColour(h, dull, l + (lit ? side * 2.5 : 0)); ctx.beginPath(); }
      for (let i = 0; i < pairs; i++) {
        const f = 0.24 + 0.6 * i / (pairs - 1), a = side * (0.85 + own() * 0.3) + bow / long * f, len = size * (0.82 + 0.36 * Math.sin(3.14 * f)), c = Math.cos(a) * len, s = Math.sin(a) * len, x = X(f), y = Y(f), w = 0.23;
        ctx.moveTo(x, y); ctx.quadraticCurveTo(x + c * 0.45 - s * w, y + s * 0.45 + c * w, x + c, y + s); ctx.quadraticCurveTo(x + c * 0.45 + s * w, y + s * 0.45 - c * w, x, y);
      }
      if (side > 0) { const x = X(0.8), y = Y(0.8), c = long - x, s = Y(1) - y; ctx.moveTo(x, y); ctx.quadraticCurveTo(x + c * 0.5 - s * 0.3, y + s * 0.5 + c * 0.3, x + c, y + s); ctx.quadraticCurveTo(x + c * 0.5 + s * 0.3, y + s * 0.5 - c * 0.3, x, y); }
      if (lit || side > 0) ctx.fill();
    }
    ctx.strokeStyle = strokeColour(h - 6, 24, l + 5); ctx.lineWidth = lit ? 1.3 : 1.8; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(long * 0.5, 0, X(0.86), Y(0.86)); ctx.stroke();
  } }));
  // [14] sweet chestnut: long glossy leaves with coarse teeth and a pale midrib, in stars; and here and there, between them, the pale tassels of its flowers
  tile(14, mulberry32(1114), () => stars({ long: 33, many: [7, 10], apart: 32, inside: 11, hue: [78, 92], wood: '#5a4b3a', dark: [15, 23], light: [28, 41], leafOf: (long, h, l, lit) => {
    const wide = 4.4 + own() * 1.4, teeth = 6;
    for (const side of [-1, 1]) {
      const dull = 33 + own() * 10;
      if (lit || side < 0) { ctx.fillStyle = strokeColour(h, dull, l + (lit ? side * 3 : 0)); ctx.beginPath(); }
      ctx.moveTo(long * 0.05, 0);
      for (let i = 1; i <= teeth; i++) { const f = i / (teeth + 1), w = wide * Math.sin(3.14 * (0.12 + 0.86 * f) ** 0.8); ctx.lineTo(long * (f + 0.045), side * w * 1.08); ctx.lineTo(long * (f + 0.06), side * w * 0.9); }
      ctx.lineTo(long, 0); ctx.closePath(); if (lit || side > 0) ctx.fill();
    }
    if (lit) { ctx.strokeStyle = strokeColour(h - 8, 30, l + 9); ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(long * 0.86, 0); ctx.stroke(); }
  } }));
  // [9] and [11] pine: slim shoots, brushes of long needles that rake forward, blue-green, dark within and pale at the points. They sit so close together that a clump is closed, with shaded ones behind
  // them; only round its edge do they stand out one by one, and all of them look outwards: what you know a pine by from afar is that spiky outline. Round tufts, and shoots in threes, came out as leaves.
  const pineShoot = (room, x, y, long, a, light) => {
    const hue = 98 + own() * 24, ux = Math.cos(a), uy = Math.sin(a);
    long = Math.min(long, fits(room, x, y, a, 14, long));
    ctx.strokeStyle = strokeColour(hue, 14, light - 6); ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * long * 0.9, y + uy * long * 0.9); ctx.stroke();
    for (const [lift, many, from, thick] of [[-3, 23, 0, 2.4], [2, 21, 0.12, 1.9], [9, 13, 0.45, 1.5]]) {
      ctx.strokeStyle = strokeColour(hue - 6 + own() * 12, 13 + own() * 9, light + lift + own() * 4); ctx.lineWidth = thick; ctx.beginPath();
      for (let i = 0; i < many; i++) {
        const d = long * (from + (0.9 - from) * (i + own()) / many), n = a + (i % 2 ? 1 : -1) * (0.2 + own() * 0.45), fx = x + ux * d, fy = y + uy * d, l = fits(room, fx, fy, n, 2, (12 + own() * 7) * (1.15 - 0.4 * d / long));
        ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(n) * l, fy + Math.sin(n) * l);
      }
      ctx.stroke();
    }
  };
  // Shoots all over an outline, closest in its middle: `deep(x, y)` says how far inside the clump a place is (below 0 it is outside), `way(x, y)` which way a shoot there looks. First the shaded ones, then twigs out of `foot`, then those in the light.
  const pineClump = (room, foot, deep, way) => {
    const places = (many, apart, least) => {
      const found = [], free = (x, y) => { for (const [a, b] of found) if ((a - x) * (a - x) + (b - y) * (b - y) <= apart * apart) return false; return true; };
      for (let i = 0; i < 6000 && found.length < many; i++) { const x = T * own(), y = T * own(); if (free(x, y) && deep(x, y) > least && room(x, y) > 14) found.push([x, y]); }
      return found;
    };
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [x, y] of places(220, 18, 0.3)) { ctx.strokeStyle = strokeColour(100 + own() * 18, 15, 10 + own() * 5); ctx.lineWidth = 26; const a = way(x, y) + (own() - 0.5) * 2, l = fits(room, x, y, a, 18, 22); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
    const lit = places(150, 23, 0).sort((p, q) => Math.hypot(p[0] - foot[0], p[1] - foot[1]) - Math.hypot(q[0] - foot[0], q[1] - foot[1]));
    ctx.strokeStyle = '#6f553f';
    lit.filter((_, i) => i % 5 === 0).forEach(([x, y], i, all) => {
      const [fx, fy] = [foot, ...all.slice(0, i)].reduce((p, q) => Math.hypot(q[0] - x, q[1] - y) < Math.hypot(p[0] - x, p[1] - y) ? q : p);
      ctx.lineWidth = i < 5 ? 6 : 4; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo((fx + x) / 2 + (own() - 0.5) * 30, (fy + y) / 2 + (own() - 0.5) * 30, x, y); ctx.stroke();
    });
    lit.map(p => [...p, 42 + own() * 30, way(...p) + (own() - 0.5) * 1.2, 17 + own() * 15]).sort((p, q) => p[4] - q[4]).forEach(shoot => pineShoot(room, ...shoot));
  };
  // from above: every shoot looks outwards from the middle of the tile, and the clump has five or six blunt corners
  tile(9, mulberry32(2109), () => {
    const mid = T / 2, ends = [[0.5, 0], [0.5 + CLUMP, 0.5 - CLUMP], [1, 0.5], [0.5 + CLUMP, 0.5 + CLUMP], [0.5, 1], [0.5 - CLUMP, 0.5 + CLUMP], [0, 0.5], [0.5 - CLUMP, 0.5 - CLUMP]].map(p => p.map(uvAt));
    const out = (x, y) => Math.atan2(y - mid, x - mid), deep = (x, y) => 1 - Math.hypot(x - mid, y - mid) / T / (0.36 + 0.045 * Math.sin(out(x, y) * 5) + 0.035 * Math.sin(out(x, y) * 3 + 1));
    pineClump(within(ends), [mid, mid], deep, (x, y) => out(x, y) + (own() - 0.5) * Math.max(0, 2.4 * deep(x, y)));
  });
  // from the side: a rounded heap on a limb that comes in along its foot; the shoots look up and out, and a few hang below it
  tile(11, mulberry32(2111), () => {
    const mid = T / 2, side = uvAt(1 - GABLE), low = uvAt(1), room = within([[uvAt(0), low], [uvAt(1), low], [uvAt(1), side], [mid, uvAt(0)], [uvAt(0), side]]);
    const deep = (x, y) => 1 - Math.hypot((x - mid) / (T * (0.41 + 0.05 * Math.sin(y / 27))), (y - T * 0.7) / (y > T * 0.7 ? T * (0.17 + 0.05 * Math.sin(x / 31)) : T * (0.47 + 0.09 * Math.sin(x / 33 + 1))));
    pineClump(room, [mid, T * 0.86], deep, (x, y) => -1.571 + (x / T - 0.5) * 2.6);
  });
  skip(143735);
});
export const treeAtlas = finish(treeCanvas, { repeat: false });
// Move a geometry's UVs (0…1) into one tile of the atlas, with a small margin against bleeding.
export function atlasTile(geo, tile) {
  const uv = geo.attributes.uv, m = MARGIN, col = tile % COLS, row = Math.floor(tile / COLS);     // canvas rows count from the top
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (col + m + uv.getX(i) * (1 - 2 * m)) / COLS, 1 - (row + 1 - m - uv.getY(i) * (1 - 2 * m)) / ROWS);
  return geo;
}

// ── ground cover ──
// What a picture painted afresh, from a source of its own, once took from the common one is still
// taken, so all that is painted after it stays as it was.
const pass = n => { while (n--) rnd(); };
// Grass is painted pale, and takes its green from the ground it grows on (see plantSquare), so a
// tuft and the turf under it are one colour. Blades fan out from the middle and are tallest
// there; the ones painted first stand behind and are darker. Each is narrow at its foot, and no two
// feet are level: where the ground shows beside a tuft, it must not end in a straight line.
function blades(count, width) {
  return finish(makeCanvas(512, (ctx, size) => {
    for (let i = 0; i < count; i++) {
      const u = rnd(), bell = 1 - 0.3 * (2 * u - 1) * (2 * u - 1), depth = 0.86 + 0.14 * i / count;
      const x0 = size * (0.04 + u * 0.92), h = size * 0.98 * bell * (0.35 + rnd() * 0.65), w = width * (0.6 + rnd() * 0.8);
      const tip = Math.max(6, Math.min(size - 6, x0 + (rnd() - 0.5) * size * 0.26)), lean = tip - x0, hue = 58 + rnd() * 44, sat = 8 + rnd() * 18;
      const g = ctx.createLinearGradient(0, size, 0, size - h);
      g.addColorStop(0, strokeColour(hue, sat, (68 + rnd() * 8) * depth));
      g.addColorStop(0.7, strokeColour(hue, sat, (93 + rnd() * 6) * depth));
      g.addColorStop(1, strokeColour(hue, sat, (95 + rnd() * 5) * depth));
      ctx.fillStyle = g;
      const foot = size - Math.min(size * 0.26, h * 0.4) * ((i * 0.618) % 1), belly = size - h * 0.3;
      ctx.beginPath(); ctx.moveTo(x0 - w * 0.12, foot);
      ctx.quadraticCurveTo(x0 - w * 1.1, belly, x0 - w * 0.75 + lean * 0.12, size - h * 0.36); ctx.quadraticCurveTo(x0 - w * 0.3 + lean * 0.4, size - h * 0.68, tip, size - h);
      ctx.quadraticCurveTo(x0 + w * 0.3 + lean * 0.4, size - h * 0.68, x0 + w * 0.75 + lean * 0.12, size - h * 0.36); ctx.quadraticCurveTo(x0 + w * 1.1, belly, x0 + w * 0.12, foot);
      ctx.fill();
      pass(1);
    }
  }), { repeat: false });
}
export const grassTuft = blades(130, 5);         // the thin grass of the forest floor
later(() => pass(817));                          // what the hay and the flowers of the meadows once drew from the common source
// ── what grows on open land, on one picture, so that a square of meadow is one mesh: grasses, marsh
// plants and flowers. MEADOW_TILES says which tile holds what. A `…Top` is the plant from above: the
// tuft's second card lies flat and carries it (see tuftMaterial). Each tile draws from a source of
// its own. Grass blades are painted pale and take their colour from the tuft; the rest is painted as it is.
// Nothing may touch the foot of a tile (`foot`), or it would show over the tops of the tile below. ──
export const MEADOW_GRID = 4;
export const MEADOW_TILES = { sward: 0, coarse: 1, timothy: 2, bent: 3, daisy: 4, daisyTop: 5, buttercup: 6, buttercupTop: 7, knapweed: 8, knapweedTop: 9, leavesTop: 10, tussock: 11, cotton: 12, rush: 13, puddleTop: 14, thin: 15, none: 16 };       // 16 is off the picture, where there is nothing
export const meadowPlants = finish(makeCanvas(512 * MEADOW_GRID, ctx => {
  const T = 512, foot = T - 8, TAU = 6.283;
  let r;
  const tile = (name, paint) => {
    const n = MEADOW_TILES[name];
    r = mulberry32(2300 + n);
    ctx.save(); ctx.translate((n % MEADOW_GRID) * T, Math.floor(n / MEADOW_GRID) * T);
    ctx.beginPath(); ctx.rect(4, 4, T - 8, T - 8); ctx.clip();
    ctx.lineCap = 'round'; paint(); ctx.restore();
  };
  const within = v => Math.max(10, Math.min(T - 10, v)), span = (from, to) => from + r() * (to - from);
  // One blade from its foot to its tip, narrow at both ends, bending over as it rises; `y0` is where it starts.
  const blade = (x0, y0, x1, y1, w, dark, light) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1), dx = x1 - x0, dy = y1 - y0;
    g.addColorStop(0, dark); g.addColorStop(0.65, light); g.addColorStop(1, light);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x0 - w * 0.2, y0);
    ctx.bezierCurveTo(x0 - w * 0.8 + dx * 0.05, y0 + dy * 0.4, x0 - w * 0.5 + dx * 0.35, y0 + dy * 0.85, x1, y1);
    ctx.bezierCurveTo(x0 + w * 0.5 + dx * 0.35, y0 + dy * 0.8, x0 + w * 0.8 + dx * 0.05, y0 + dy * 0.4, x0 + w * 0.2, y0); ctx.fill();
  };
  const stalk = (x0, y0, x1, y1, w, colour) => { ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 + (x1 - x0) * 0.2, (y0 + y1) / 2, x1, y1); ctx.stroke(); };
  // Pale blades from edge to edge of the tile, the ones behind first and darker; a few are dead straw.
  const turf = (count, wide, low, high, dead) => {
    for (let i = 0; i < count; i++) {
      const u = r(), x0 = T * (0.05 + u * 0.9), h = foot * (1 - 0.3 * (2 * u - 1) ** 2) * span(low, high), k = 0.82 + 0.18 * i / count;
      const straw = r() < dead, hue = straw ? span(38, 50) : span(58, 102), sat = straw ? 42 : span(8, 28);
      blade(x0, foot - span(0, 0.22) * h, within(x0 + span(-0.17, 0.17) * T), foot - h, wide * span(0.7, 1.4), strokeColour(hue, sat, 66 * k), strokeColour(hue, sat, (straw ? 88 : span(86, 99)) * k));
    }
  };
  const head = (x, y, rx, ry, turn, colour) => { ctx.fillStyle = colour; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, turn, 0, TAU); ctx.fill(); };
  // A flower: petals round an eye. `squash` 1 is seen from straight above.
  const flower = (x, y, size, petals, wide, squash, colour, eye, eyeSize) => {
    const turn = r() * TAU;
    for (let p = 0; p < petals; p++) {
      const a = turn + p / petals * TAU + span(-0.06, 0.06);
      ctx.save(); ctx.translate(x, y); ctx.scale(1, squash); ctx.rotate(a);
      head(size * 0.6, 0, size * 0.42, wide, 0, colour()); ctx.restore();
    }
    head(x, y, size * eyeSize, size * eyeSize * squash, 0, eye);
  };
  const greenStem = () => strokeColour(span(84, 104), 38, span(26, 40));
  // Places spread evenly over a tile seen from above, in a ragged round patch.
  const strewn = (count, reach = 0.4) => [...Array(count)].map((_, i) => { const a = i * 2.4 + span(-0.3, 0.3), d = Math.sqrt((i + 0.5) / count) * T * reach; return [T / 2 + Math.cos(a) * d, T / 2 + Math.sin(a) * d]; });
  const leaf = (x, y, a, len, wide, light, hue) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = strokeColour(hue, 40, light); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.55, -wide, len, 0); ctx.quadraticCurveTo(len * 0.55, wide, 0, 0); ctx.fill();
    ctx.strokeStyle = strokeColour(hue - 10, 34, light + 10); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(len * 0.86, 0); ctx.stroke(); ctx.restore();
  };

  tile('sward', () => turf(120, 5.5, 0.35, 1, 0.07));
  tile('coarse', () => {                           // broad arching blades, with a head of plantain or two over them
    turf(52, 11, 0.4, 0.86, 0.1);
    for (let i = 0; i < 2; i++) { const x = T * span(0.14, 0.86), x1 = within(x + span(-50, 50)), y = T * span(0.03, 0.3); stalk(x, foot - 30, x1, y, 3, strokeColour(80, 22, 66)); head(x1, y + 14, 5, 19, 0, strokeColour(44, 30, 74)); }
  });
  tile('timothy', () => {                          // hay: thin blades, and stalks with a close narrow spike
    turf(44, 4.5, 0.3, 0.7, 0.3);
    for (let i = 0; i < 24; i++) { const x = T * span(0.08, 0.92), x1 = within(x + span(-60, 60)), y = T * span(0.02, 0.4), a = (x1 - x) / 500; stalk(x, foot - 20, x1, y + 20, 2.6, strokeColour(56, 26, span(76, 90))); head(x1, y + 24, 5.5, span(20, 34), a, strokeColour(span(42, 54), 38, span(74, 92))); }
  });
  tile('bent', () => {                             // stalks that end in an open cloud of tiny reddish seeds
    turf(40, 4.5, 0.3, 0.62, 0.25);
    for (let i = 0; i < 17; i++) {
      const x = T * span(0.08, 0.92), x1 = within(x + span(-60, 60)), y = T * span(0.02, 0.34), tall = span(80, 140), hue = span(14, 34), colour = strokeColour(hue, 36, span(56, 76));
      stalk(x, foot - 20, x1, y, 2.4, strokeColour(48, 30, 78));
      for (let k = 0; k < 13; k++) { const f = k / 13, side = k % 2 ? 1 : -1, bx = x1 + side * span(8, 30) * f, by = y + tall * f - span(4, 20); stalk(x1, y + tall * f, bx, by, 1.4, colour); head(bx, by, 3, 6.5, side * 0.5, colour); head((bx + x1) / 2, by + 4, 2.6, 5.5, 0, colour); }
    }
  });
  const white = () => strokeColour(50, 20, span(90, 99)), yellow = () => strokeColour(span(46, 52), 96, span(48, 58)), purple = () => strokeColour(span(284, 312), span(42, 58), span(66, 82));
  const daisy = (x, y, squash) => flower(x, y, span(25, 32), 13, 5, squash, white, strokeColour(44, 92, 50), 0.34);
  const buttercup = (x, y, squash) => flower(x, y, span(18, 25), 5, 9.5, squash, yellow, strokeColour(42, 95, 42), 0.26);
  const knapweed = (x, y, squash) => { flower(x, y, span(21, 29), 17, 3.4, squash, purple, strokeColour(302, 44, 50), 0.4); };
  const standing = (count, bloom, squash) => {     // from the side: stems with a few leaves, one flower to each
    for (let i = 0; i < count; i++) {
      const x = T * span(0.3, 0.7), x1 = T * span(0.1, 0.9), y = T * span(0.08, 0.6), green = greenStem();
      stalk(x, foot, x1, y, 4, green);
      for (let k = 0; k < 2; k++) { const f = span(0.2, 0.55); leaf(x + (x1 - x) * f * 0.6, foot + (y - foot) * f, -1.57 + span(-1, 1), span(40, 66), 9, span(26, 38), 96); }
      bloom(x1, y, span(...squash));
    }
  };
  const fromAbove = (count, bloom, leaves) => {    // from above: leaves deep down, dark, and the open flowers over them
    for (const [x, y] of strewn(leaves, 0.36)) leaf(x, y, r() * TAU, span(44, 74), 13, span(20, 34), span(86, 108));
    for (const [x, y] of strewn(count, 0.42)) bloom(x, y, span(0.8, 1));
  };
  tile('daisy', () => standing(9, daisy, [0.35, 0.8])); tile('daisyTop', () => fromAbove(10, daisy, 12));
  tile('buttercup', () => standing(12, buttercup, [0.5, 0.9])); tile('buttercupTop', () => fromAbove(15, buttercup, 12));
  tile('knapweed', () => standing(9, knapweed, [0.6, 0.95])); tile('knapweedTop', () => fromAbove(10, knapweed, 14));
  tile('leavesTop', () => {                        // rosettes of broad leaves (plantain, dandelion) and a mat of clover, with its heads
    for (const [x, y] of strewn(5, 0.3)) { const turn = r() * TAU, n = 7; for (let i = 0; i < n; i++) leaf(x, y, turn + i / n * TAU + span(-0.2, 0.2), span(70, 112), span(20, 30), span(30, 46), span(82, 98)); }
    for (const [x, y] of strewn(34, 0.44)) { const turn = r() * TAU, light = span(34, 52), hue = span(92, 112); for (let i = 0; i < 3; i++) head(x + Math.cos(turn + i * 2.094) * 11, y + Math.sin(turn + i * 2.094) * 11, 10, 8.5, turn + i * 2.094, strokeColour(hue, 38, light)); }
    for (const [x, y] of strewn(4, 0.36)) knapweed(x, y, 1);
  });
  tile('tussock', () => {                          // a cushion of marsh grass: last year's straw hanging down all round, this year's blades standing out of the middle
    for (let i = 0; i < 84; i++) { const side = r() < 0.5 ? -1 : 1, x = T * (0.5 + side * r() * 0.16), out = within(x + side * span(30, 190)); blade(x, foot - span(30, 170), out, foot - span(4, 130), span(5, 8), strokeColour(38, 34, span(36, 52)), strokeColour(span(38, 48), 38, span(56, 80))); }
    for (let i = 0; i < 96; i++) { const u = span(-1, 1), x = T * (0.5 + u * 0.17), h = foot * span(0.45, 0.97) * (1 - 0.25 * Math.abs(u)); blade(x, foot - span(10, 80), within(x + u * T * 0.27 + span(-46, 46)), foot - h, span(4.5, 8), strokeColour(66, 26, 40), strokeColour(span(52, 88), 30, span(62, 90))); }
  });
  tile('cotton', () => {                           // cotton grass: thin stalks, each with a white tuft of wool that hangs over a little
    for (let i = 0; i < 30; i++) { const x = T * span(0.2, 0.8); blade(x, foot, within(x + span(-70, 70)), foot - T * span(0.25, 0.6), 5, strokeColour(70, 28, 30), strokeColour(span(50, 80), 32, span(42, 58))); }
    for (let i = 0; i < 10; i++) {
      const x = T * span(0.25, 0.75), x1 = T * span(0.1, 0.9), y = T * span(0.05, 0.4);
      stalk(x, foot, x1, y, 3, strokeColour(74, 26, 44));
      for (let k = 0; k < 26; k++) { const a = span(-1, 1); head(x1 + a * 12, y + span(-6, 22) * (1 - 0.4 * Math.abs(a)), span(1.6, 4.5), span(6, 12), -a * 0.7, strokeColour(48, 20, span(78, 98))); }
    }
  });
  tile('rush', () => {                             // stiff round stems, dark, some brown at the tip, with a brown flower a little below it
    for (let i = 0; i < 62; i++) {
      const u = span(-1, 1), x = T * (0.5 + u * 0.24), x1 = within(x + u * 80 + span(-26, 26)), y = foot - foot * span(0.5, 0.97), hue = span(74, 98), light = span(26, 46);
      blade(x, foot - span(0, 30), x1, y, 6.5, strokeColour(hue, 26, light * 0.6), strokeColour(hue, 30, light));
      if (r() < 0.4) head(x + (x1 - x) * 0.72 + 6, y + 62, 4.5, 8, 0.4, strokeColour(30, 36, span(28, 42)));
    }
  });
  // Shallow water between the tussocks. A cut-out edge cannot fade, so nothing here ends in a line: round
  // the water lies wet ground, nearly the colour of the marsh's own, and that breaks up into flecks.
  tile('puddleTop', () => {
    const shape = fbmTile(T, 41, [3, 6, 12]), fleck = fbmTile(T, 42, [32, 64, 128], 1, 1, 0.9), sky = fbmTile(T, 43, [2, 5, 10], 2, 1);
    const mud = [104, 96, 58], wet = [56, 53, 37], shore = [68, 74, 76], water = [122, 135, 152];
    const step = (v, from, to) => { const k = Math.max(0, Math.min(1, (v - from) / (to - from))); return k * k * (3 - 2 * k); }, out = [0, 0, 0, 0];      // one list for all the pixels: there are a quarter of a million, and lists of their own were most of the cost
    ctx.drawImage(fromHeights(T, shape, (v, x, y) => {
      const i = y * T + x, off = Math.hypot(x / T - 0.5, y / T - 0.5) / 0.5, high = 1 - off + (v - 0.5) * 1.3;      // how far in from the edge
      const edge = high + (fleck[i] - 0.5) * 0.16, damp = step(edge, 0.18, 0.52), tone = 0.72 + fleck[i] * 0.56, deep = step(edge, 0.5, 0.8) * (0.7 + 0.3 * sky[i]), flooded = step(edge, 0.44, 0.6);
      for (let c = 0; c < 3; c++) {
        const ground = (mud[c] + (wet[c] - mud[c]) * damp) * tone, pool = shore[c] + (water[c] - shore[c]) * deep;
        out[c] = ground + (pool - ground) * flooded;
      }
      // Never quite clear: the colour is still wanted where the picture is made smaller. (0.4 is where it is cut.)
      const solid = Math.min(1, Math.max(0.1, 0.4 + (high - 0.24 + (fleck[i] - 0.5) * 1.1) * 2.5)) * Math.min(1, Math.max(0, (1 - off) * 6));
      out[3] = solid * 255;
      return out;
    }), 0, 0);
  });
  tile('thin', () => ctx.drawImage(grassTuft.image, 0, 0));      // the grass of the forest floor again, for a square that has open land in it too
}), { repeat: false });
// ── marsh sedge: long narrow blades that rise close together, spread, and bend over at the tip ──
export const sedgeTuft = finish(makeCanvas(512, (ctx, size) => {
  const own = mulberry32(1618);
  for (let i = 0; i < 56; i++) {
    const u = own(), x0 = size * (0.2 + u * 0.6), h = size * (0.35 + own() * 0.62), w = 2.8 + own() * 2.4, foot = size * (1 - own() * 0.05);
    const tip = Math.max(5, Math.min(size - 5, x0 + (u - 0.5) * size * 0.34 + (own() - 0.5) * size * 0.4)), lean = tip - x0, nod = own() < 0.4 ? h * (0.04 + own() * 0.08) : 0;
    const g = ctx.createLinearGradient(0, size, 0, size - h);
    g.addColorStop(0, strokeColour(58 + own() * 16, 34, 33));
    g.addColorStop(1, strokeColour(50 + own() * 22, 34 + own() * 12, 40 + own() * 13));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x0 - w * 0.6, foot);
    ctx.bezierCurveTo(x0 - w + lean * 0.1, size - h * 0.45, x0 - w * 0.7 + lean * 0.5, size - h * 1.03, tip, size - h + nod);
    ctx.bezierCurveTo(x0 + w * 0.7 + lean * 0.5, size - h * 0.97, x0 + w + lean * 0.1, size - h * 0.45, x0 + w * 0.6, foot);
    ctx.fill();
  }
  pass(272);                                     // what it once drew from the common source
}), { repeat: false });
// ── forest-floor plants, seen from above: whorls of leaves at the tops of their stems, the shaded
// ones underneath and the ones in the light over them, in a ragged patch with gaps ──
export const herbTop = finish(makeCanvas(256, (ctx, size) => {
  const whorls = [...Array(13)].map(() => { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * size * 0.36; return [size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r]; });
  for (const [lo, hi, leaves] of [[12, 20, 6], [24, 40, 5]]) for (const [cx, cy] of whorls) {
    const turn = rnd() * 6.283;
    for (let i = 0; i < leaves; i++) {
      const a = turn + i / leaves * 6.283 + (rnd() - 0.5) * 0.5, len = 24 + rnd() * 12, wide = 13 + rnd() * 6, hue = 86 + rnd() * 30, light = lo + rnd() * (hi - lo);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
      ctx.fillStyle = strokeColour(hue, 34 + rnd() * 18, light);
      ctx.beginPath(); ctx.moveTo(2, 0); ctx.quadraticCurveTo(len * 0.45, -wide, len, 0); ctx.quadraticCurveTo(len * 0.45, wide, 2, 0); ctx.fill();
      ctx.strokeStyle = strokeColour(hue - 8, 30, light - 8); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(len * 0.9, 0); ctx.stroke();
      ctx.restore();
    }
  }
}), { repeat: false });

// ── thicket brush: young hazel and hornbeam as it grows up in the light. A few leafy twigs are drawn and
// stamped all over the stems: filling each of the thousands of leaves would take a tenth of a second.
// Three pictures on one sheet (BRUSH_TILES: left, bottom, right, top, from 0 to 1): two shrubs whose stems end at
// very different heights, one or two far above the rest, and below them a strip of low growth, brambles
// and shoots, with a ragged top. It draws from a source of its own ──
export const BRUSH_TILES = [[0, 0.34, 0.5, 1], [0.5, 0.34, 1, 1], [0, 0, 1, 0.33]];
export const brushTuft = finish(makeCanvas(1536, (ctx, size) => {
  const own = mulberry32(31337), KINDS = 9, LONG = 90;
  // A twig along x from the middle of the left edge, with leaves of `lo` to `hi` lightness on both sides.
  const twig = (lo, hi) => makeCanvas(128, (c, w) => {
    const mid = w / 2, sag = (own() - 0.5) * 22, y = d => mid + sag * (d / LONG) ** 2;
    c.strokeStyle = strokeColour(30, 20, 20 + own() * 9); c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, mid); c.quadraticCurveTo(LONG / 2, mid, LONG, y(LONG)); c.stroke();
    for (let d = 10, side = 1; d < LONG + 9; d += 5.5 + own() * 6, side = -side) {
      const last = d >= LONG, l = 20 + own() * 11, wide = l * (0.42 + own() * 0.22), hue = 68 + own() * 28, sat = 26 + own() * 14, light = lo + own() * (hi - lo);
      c.save(); c.translate(Math.min(d, LONG), y(Math.min(d, LONG)) + (own() - 0.5) * 8); c.rotate(last ? 0 : side * (0.5 + own() * 0.8));
      c.fillStyle = strokeColour(hue, sat, light); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.42, wide, l, 0); c.quadraticCurveTo(l * 0.42, -wide, 0, 0); c.fill();
      c.fillStyle = strokeColour(hue, sat, light * 1.1); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.42, wide, l, 0); c.fill();     // the halves of a leaf differ a little, which also draws its midrib
      c.restore();
    }
  });
  const kindsOf = (lo, hi) => Array.from({ length: KINDS }, () => twig(lo, hi)), shaded = kindsOf(12, 20), lit = kindsOf(22, 37);
  // `tops` is how high each stem goes, from left to right, as a share of the tile; `leafy` is the size of its twigs;
  // `lift` is how far above the ground a stem may begin, so that the foot of the tile is ragged too.
  const shrub = ([l, b, r, t], tops, narrow, leafy, lift = 0) => {
    // The stems stand a little above the foot of the tile: leaves hang below them, and nothing ends in a straight line.
    const x = l * size, w = (r - l) * size, foot = (1 - b) * size - 34, h = (t - b) * size - 34, stems = [], twigs = [];
    tops.forEach((top, s) => {
      const end = 0.09 + 0.82 * (s + 0.2 + own() * 0.6) / tops.length, start = 0.5 + (end - 0.5) * narrow, bow = (own() - 0.5) * 0.2, from = own() * lift, high = h * Math.min(0.96 - from, top * (0.94 + own() * 0.1));
      const at = f => [x + w * ((1 - f) * (1 - f) * start + 2 * f * (1 - f) * ((start + end) / 2 + bow) + f * f * end), foot - h * from - high * f];
      stems.push(at);
      const every = 24 * leafy / high;
      for (let f = every, side = own() < 0.5 ? -1 : 1; f < 1 + every; f += every * (0.8 + own() * 0.6), side = -side) {
        const g = Math.min(f, 0.97), [px, py] = at(g), [xa, ya] = at(g + 0.02), a = Math.atan2(ya - py, xa - px) + (f < 0.97 ? side * (0.45 + own() * 0.8) : 0), long = leafy * (0.7 + own() * 0.55) * (1.2 - f * 0.45);
        const tx = px + Math.cos(a) * long * 118, ty = py + Math.sin(a) * long * 118;                // it must not run off its tile, which would cut it straight
        if (Math.min(px, tx) > x + 12 && Math.max(px, tx) < x + w - 12 && ty > foot - h + 12 && ty < foot + 8) twigs.push([px, py, a, long, side]);
      }
    });
    const stamp = (kinds, stray) => {
      for (const [px, py, a, long, side] of twigs) {
        const turn = a + (own() - 0.5) * stray, c = Math.cos(turn) * long, n = Math.sin(turn) * long;
        ctx.setTransform(c, n, -n * side, c * side, px, py); ctx.drawImage(kinds[Math.floor(own() * KINDS)], 0, -64);
      }
      ctx.resetTransform();
    };
    const wood = share => {                        // a stem gets thinner as it rises
      ctx.lineCap = 'round';
      for (const at of stems) for (let f = 0.1, front = own() < share; front && f < 1; f += 0.1) {
        ctx.strokeStyle = strokeColour(30, 18, 24 + own() * 8); ctx.lineWidth = (8 - 5.5 * f) * leafy;
        ctx.beginPath(); ctx.moveTo(...at(f - 0.1)); ctx.lineTo(...at(f)); ctx.stroke();
      }
    };
    ctx.save(); ctx.beginPath(); ctx.rect(x, foot - h, w, h + 32); ctx.clip();
    stamp(shaded, 0.9); wood(1); stamp(lit, 0.25); wood(0.3);                    // the shaded twigs behind, then the stems, then the lit twigs, and a few stems in front of them
    const dusk = ctx.createLinearGradient(0, foot, 0, foot - h * 0.5);             // little light gets down to the foot
    dusk.addColorStop(0, 'rgba(14, 16, 8, 0.6)'); dusk.addColorStop(1, 'rgba(14, 16, 8, 0)');
    ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = dusk; ctx.fillRect(x, foot - h, w, h + 32);
    ctx.restore();
  };
  shrub(BRUSH_TILES[0], [0.42, 0.6, 0.5, 0.72, 0.97, 0.66, 0.8, 0.55, 0.38], 0.45, 0.64);
  shrub(BRUSH_TILES[1], [0.36, 0.55, 0.86, 0.6, 0.7, 0.5, 1, 0.62, 0.44], 0.5, 0.64);
  shrub(BRUSH_TILES[2], Array.from({ length: 26 }, (_, s) => (0.4 + own() * 0.55) * (0.55 + 0.45 * Math.sin(Math.PI * (s + 0.5) / 26))), 0.86, 0.6, 0.24);
  pass(12925);
}), { repeat: false });

// ── a fern frond: a rib with rows of toothed leaflets that shorten towards the tip (the top edge) ──
export const fernFrond = finish(makeCanvas(512, (ctx, size) => {
  const own = mulberry32(2718), mid = size / 2;
  // Each leaflet is a rib of its own set with rounded teeth, longest next to the main rib.
  for (let y = size - 18; y > 10; y -= 22) for (const side of [-1, 1]) {
    const t = 1 - y / size, reach = mid * (0.92 + own() * 0.05) * Math.sin(Math.PI * (0.12 + 0.88 * (1 - t))) * (0.35 + 0.65 * (1 - t * t)), y0 = y + (side > 0 ? 9 : 0), rise = 12 + own() * 16;
    const hue = 84 + own() * 22, sat = 38 + own() * 14, light = 25 + own() * 14 + t * 8;
    ctx.fillStyle = strokeColour(hue, sat, light); ctx.beginPath();
    for (let d = 3; d < reach; d += 7) {
      const f = d / reach, x = mid + side * d, yy = y0 - rise * f * f, tooth = 8.5 * Math.pow(1 - f, 0.5) + 2;
      for (const up of [-1, 1]) { ctx.moveTo(x - side * 4, yy); ctx.quadraticCurveTo(x - side, yy + up * tooth * 1.15, x + side * 5.5, yy + up * tooth * 0.85); ctx.quadraticCurveTo(x + side * 6.5, yy + up * tooth * 0.3, x + side * 5, yy); }
    }
    ctx.fill();
    ctx.strokeStyle = strokeColour(hue - 6, sat, light - 6); ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(mid, y0); ctx.quadraticCurveTo(mid + side * reach * 0.6, y0, mid + side * reach, y0 - rise); ctx.stroke();
  }
  ctx.fillStyle = strokeColour(80, 32, 26);
  ctx.beginPath(); ctx.moveTo(mid - 4, size); ctx.lineTo(mid, 10); ctx.lineTo(mid + 4, size); ctx.fill();
  pass(176);                                     // what it once drew from the common source (see the brush)
}), { repeat: false });

// ── the control flag: each face split diagonally, white over orange ──
export const flagMap = finish(makeCanvas(64, (ctx, size) => {
  ctx.fillStyle = '#ff6a00'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(size, 0); ctx.lineTo(0, size); ctx.fill();
}), { repeat: false });

import { lap } from '../config.js';
// a hammered paint finish: a fine mottle of lighter and darker dimples
export const hammerMap = finish(makeCanvas(128, (ctx, size) => {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + rnd() * 0.12})`;
    ctx.beginPath(); ctx.arc(rnd() * size, rnd() * size, 1.5 + rnd() * 3.5, 0, 6.283); ctx.fill();
  }
}));

// ── the soil of the forest, the surface of trails and its bumps: painted off the page (soil.js), and here when it is done, long before the first picture. ──
const paintedBeside = N => {
  const t = new THREE.DataTexture(null, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = Math.min(8, maxAniso);
  return t;
};
export const forestSoil = paintedBeside(1024), trailSurface = paintedBeside(512), trailBumps = paintedBeside(512);
let paintsLeft = true;
export const stillPainting = () => paintsLeft;     // the first picture waits for it (main.js)
{
  const take = all => { [forestSoil, trailSurface, trailBumps].forEach((t, i) => { t.image.data = all[i]; t.needsUpdate = true; }); paintsLeft = false; };
  const here = () => { if (paintsLeft) take([paintSoil(), ...paintTrails(grain, rock)]); };       // a browser that cannot do it in a worker
  try {
    const worker = new SoilWorker();
    worker.onmessage = ({ data }) => { worker.terminate(); take(data); };
    worker.onerror = event => { event.preventDefault(); worker.terminate(); here(); };
    worker.postMessage([grain, rock]);
  } catch { here(); }
}

// ── what lies on the forest floor, seen from above: four tiles, two by two. Painted last, so that
// everything before it draws the same numbers from `rnd` as it always has.
// [0] a scatter of beech leaves  [1] of oak leaves  [2] needles, twigs and flakes of bark  [3] a cushion of moss ──
const FLOOR_T = 512;
export const floorScatter = finish(makeCanvas(FLOOR_T * 2, ctx => {
  const T = FLOOR_T, tile = (n, paint) => { ctx.save(); ctx.translate((n % 2) * T, Math.floor(n / 2) * T); ctx.beginPath(); ctx.rect(0, 0, T, T); ctx.clip(); paint(); ctx.restore(); };
  const spot = (reach = 0.44) => { const a = rnd() * 6.283, r = rnd() * T * reach; return [T / 2 + Math.cos(a) * r, T / 2 + Math.sin(a) * r]; };      // thickest in the middle
  const leaves = (count, len, wide, hue, lobes) => {
    for (let i = 0; i < count; i++) {
      const [x, y] = spot(0.47), l = len * (0.75 + rnd() * 0.5), w = wide * (0.6 + rnd() * 0.5), h = hue[0] + rnd() * (hue[1] - hue[0]), light = 25 + rnd() * 27;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rnd() * 6.283);
      for (const [dx, tone, side] of [[2, light * 0.62, 0], [0, light, 0], [0, light + 8, 1]]) {        // its shadow, the leaf, and the half that catches the light
        ctx.fillStyle = strokeColour(h, side ? 32 : 36, tone);
        ctx.beginPath(); ctx.moveTo(-l / 2 + dx, dx);
        const edge = s => { for (let k = 1; k <= 8; k++) { const f = k / 8, out = Math.sin(f * 3.1416) * w * (lobes && k % 2 ? 0.62 : 1); ctx.lineTo(-l / 2 + f * l + dx, s * out / 2 + dx); } };
        edge(1);
        if (side) ctx.closePath(); else { ctx.lineTo(l / 2 + dx, dx); ctx.moveTo(-l / 2 + dx, dx); edge(-1); }
        ctx.fill();
      }
      ctx.strokeStyle = strokeColour(h - 6, 34, light * 0.5); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-l * 0.62, 0); ctx.lineTo(l * 0.45, 0); ctx.stroke();
      ctx.restore();
    }
  };
  tile(0, () => leaves(150, 31, 19, [30, 44], false));
  tile(1, () => leaves(85, 42, 27, [33, 47], true));
  tile(2, () => {
    ctx.lineCap = 'round';
    const line = (len, width, hue, lo, hi, bend) => {
      const [x, y] = spot(0.4), a = rnd() * 6.283, l = len * (0.6 + rnd() * 0.8), c = Math.cos(a) * l / 2, s = Math.sin(a) * l / 2, b = (rnd() - 0.5) * bend;
      ctx.strokeStyle = strokeColour(hue + rnd() * 10, 28, lo + rnd() * (hi - lo)); ctx.lineWidth = width * (0.7 + rnd() * 0.6);
      ctx.beginPath(); ctx.moveTo(x - c, y - s); ctx.quadraticCurveTo(x - s * b, y + c * b, x + c, y + s); ctx.stroke();
    };
    for (let i = 0; i < 760; i++) line(36, 2, 25, 14, 36, 0.6);
    for (let i = 0; i < 11; i++) line(120, 5.5, 24, 14, 34, 0.5);
    for (let i = 0; i < 22; i++) { const [x, y] = spot(); ctx.fillStyle = strokeColour(26 + rnd() * 10, 24, 16 + rnd() * 16); ctx.beginPath(); ctx.ellipse(x, y, 5 + rnd() * 6, 3 + rnd() * 3, rnd() * 3.14, 0, 6.283); ctx.fill(); }
  });
  tile(3, () => {
    for (let i = 0; i < 2300; i++) {                   // tufts, the later ones on top and lighter
      const [x, y] = spot(0.46), f = i / 2300;
      ctx.fillStyle = strokeColour(72 + rnd() * 24, 40 + rnd() * 16, 13 + f * 14 + rnd() * 10);
      ctx.beginPath(); ctx.ellipse(x, y, 4 + rnd() * 8, 3 + rnd() * 4, rnd() * 3.14, 0, 6.283); ctx.fill();
    }
  });
}), { repeat: false });
// ── buildings and stacks. These draw from a random source of their own, so nothing above moves. ──
const mason = mulberry32(4711);
// A field-stone wall: rough stones in courses, set in pale mortar. Each is a rounded shape with its
// upper edge lit and its lower edge dark, and the rock's own grain is laid over all of it.
export const masonryMap = finish(makeCanvas(256, (ctx, size) => {
  ctx.fillStyle = '#8b857a'; ctx.fillRect(0, 0, size, size);
  ctx.lineJoin = 'round';
  const N = 7, step = size / N;
  for (let row = 0; row < N; row++) for (let n = 0, x = mason() * step; x < size + mason() * 4 && n < N; n++) {
    const y = (row + 0.5) * step, wide = Math.min(step * (0.8 + mason() * 0.75), size - n), high = step * (0.92 + mason() * 0.12), tone = 82 + mason() * 58, warm = mason() * 16;
    const corners = [[-1, -1], [0.1, -1.05], [1, -0.9], [1.03, 0.2], [0.92, 1], [-0.2, 1.04], [-1, 0.9], [-1.02, 0]].map(([a, b]) => [a * (wide / 2 - 2.5) + (mason() - 0.5) * 7, b * (high / 2 - 2.5) + (mason() - 0.5) * 7]);
    const shape = (ox, oy) => { ctx.beginPath(); corners.forEach(([a, b], i) => { const [c, d] = corners[(i + 1) % 8]; ctx[i ? 'quadraticCurveTo' : 'moveTo'](...(i ? [ox + a, oy + b] : []), ox + (a + c) / 2, oy + (b + d) / 2); }); ctx.closePath(); };
    for (const ox of [x + wide / 2, x + wide / 2 - size]) for (const oy of row === 0 ? [y, y + size] : row === N - 1 ? [y, y - size] : [y]) {
      shape(ox, oy + 1.5); ctx.strokeStyle = 'rgba(40,36,32,.55)'; ctx.lineWidth = 4; ctx.stroke();
      shape(ox, oy); ctx.fillStyle = `rgb(${tone + warm | 0},${tone + warm * 0.5 | 0},${tone | 0})`; ctx.fill();
      ctx.save(); ctx.clip(); shape(ox, oy + 3); ctx.strokeStyle = 'rgba(255,250,235,.16)'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
    }
    x += wide;
  }
  ctx.globalCompositeOperation = 'overlay'; ctx.drawImage(rockMap.image, 0, 0);
}));
// Lime plaster, one tile from the ground to the top of the wall: faint trowel marks, damp and
// splashed earth along the foot, a little soot under the eaves.
export const plasterMap = finish(makeCanvas(256, (ctx, size) => {
  ctx.fillStyle = '#eeeae2'; ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 0.34; ctx.drawImage(rockMap.image, 0, 0); ctx.globalAlpha = 1;
  const wash = ctx.createLinearGradient(0, 0, 0, size);
  wash.addColorStop(0, 'rgba(70,64,56,.22)'); wash.addColorStop(0.12, 'rgba(70,64,56,0)'); wash.addColorStop(0.76, 'rgba(96,82,58,0)'); wash.addColorStop(0.92, 'rgba(96,82,58,.16)'); wash.addColorStop(1, 'rgba(80,68,48,.55)');
  ctx.fillStyle = wash; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(92,78,54,.03)';                // splashes
  for (let i = 0; i < 260; i++) { const r = 2 + mason() * 16; ctx.beginPath(); ctx.ellipse(mason() * size, size - mason() * mason() * 64, r, r * (0.4 + mason() * 0.5), 0, 0, 7); ctx.fill(); }
}));
// Split firewood seen end on: rounds, halves and quarters packed together, dark between them.
export const firewoodMap = finish(makeCanvas(256, (ctx, size) => {
  ctx.fillStyle = '#1d140d'; ctx.fillRect(0, 0, size, size);
  const N = 8, step = size / N;
  for (let row = 0; row < N; row++) for (let n = 0; n < N; n++) {
    const x = (n + (row % 2) * 0.5 + 0.5 + (mason() - 0.5) * 0.16) * step, y = (row + 0.5 + (mason() - 0.5) * 0.16) * step, r = step * (0.5 + mason() * 0.1), kind = mason(), turn = mason() * 6.283, light = 46 + mason() * 20, hue = 27 + mason() * 9;
    for (const ox of [0, -size]) {                     // the last of an offset row comes round to the other side
      ctx.save(); ctx.translate(x + ox, y); ctx.rotate(turn);
      const arc = kind < 0.3 ? 6.283 : kind < 0.65 ? 3.3 : 1.9;
      if (arc < 6) ctx.translate(-Math.cos(arc / 2) * r * 0.42, -Math.sin(arc / 2) * r * 0.42);
      const R = arc < 6 ? r * 1.22 : r;
      ctx.beginPath(); if (arc < 6) ctx.moveTo(0, 0); ctx.arc(0, 0, R, 0, arc); ctx.closePath();
      ctx.fillStyle = `hsl(${hue}, 38%, ${light}%)`; ctx.fill();
      ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(38,25,15,.9)'; ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(90,56,28,.35)';
      for (const q of [0.35, 0.6, 0.82]) { ctx.beginPath(); ctx.arc(0, 0, R * q, 0, arc); ctx.stroke(); }
      ctx.restore();
    }
  }
}));
// Hay: loose stalks lying over one another, mostly hanging, with dark gaps between the bunches. Laid from the
// deepest and darkest to the palest on top, each layer over a shadow of its own.
export const hayMap = finish(makeCanvas(256, (ctx, size) => {
  const own = mulberry32(7253);
  ctx.fillStyle = '#4c3a18'; ctx.fillRect(0, 0, size, size);
  const LAYERS = 16, bunches = [...Array(110)].map(() => [own() * size, own() * size, 1.57 + (own() - 0.5) * 1.1]);
  for (let n = 0; n < LAYERS; n++) {
    const f = n / (LAYERS - 1), stalks = new Path2D();
    for (let i = 0; i < 120 - f * 40; i++) {
      const [bx, by, lie] = bunches[Math.floor(own() * bunches.length)], x = (bx + (own() + own() - 1) * 30 + size) % size, y = (by + (own() + own() - 1) * 40 + size) % size;
      const a = lie + (own() - 0.5) * (own() < 0.2 ? 3 : 0.8), len = 18 + own() * 44, bend = (own() - 0.5) * 14, dx = Math.cos(a) * len, dy = Math.sin(a) * len;
      for (const ox of [0, dx < 0 ? size : -size]) for (const oy of [0, dy < 0 ? size : -size]) { stalks.moveTo(x + ox, y + oy); stalks.quadraticCurveTo(x + ox + dx / 2 - dy / len * bend, y + oy + dy / 2 + dx / len * bend, x + ox + dx, y + oy + dy); }      // what runs over an edge comes back in on the far side
    }
    const wide = 1 + own() * 0.9;
    ctx.save(); ctx.translate(1, 1.5); ctx.strokeStyle = 'rgba(48,34,12,.42)'; ctx.lineWidth = wide + 1; ctx.stroke(stalks); ctx.restore();
    ctx.strokeStyle = `hsl(${35 + own() * 8}, ${56 + own() * 14}%, ${28 + f * 31 + own() * 8}%)`; ctx.lineWidth = wide; ctx.stroke(stalks);
  }
}));
// The two pictures below are painted only where the course has such a building (props.js calls them), each from a source of its own.
// The fronts of a bee house's hives, six by five: boards in bright oil paint, so that the bees find home, and on each the picture that
// people here have put there for two hundred years: houses, hunters, bears, hearts. Under it is the slot the bees fly through.
export const hiveFronts = () => finish(makeCanvas(1024, (ctx, size) => {
  const own = mulberry32(1758), W = size / 6, H = size / 5;
  const disc = (x, y, r, c, ry = r) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, r, ry, 0, 0, 6.284); ctx.fill(); };
  const poly = (c, ...p) => { ctx.fillStyle = c; ctx.beginPath(); for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.fill(); };
  const line = (c, wide, ...p) => { ctx.strokeStyle = c; ctx.lineWidth = wide; ctx.beginPath(); for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke(); };
  const heart = (x, y, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y + r); ctx.bezierCurveTo(x - r * 2, y - r * 0.3, x - r * 0.9, y - r * 1.5, x, y - r * 0.45); ctx.bezierCurveTo(x + r * 0.9, y - r * 1.5, x + r * 2, y - r * 0.3, x, y + r); ctx.fill(); };
  const tree = (x, y, r) => { poly('#5b3a22', x - 1.5, y, x + 1.5, y, x + 1, y - r, x - 1, y - r); disc(x, y - r * 1.5, r, '#2f6b35'); disc(x - r * 0.3, y - r * 1.8, r * 0.5, '#4f8f45'); };
  const flower = (x, y, c) => { line('#3b6b2f', 1.4, 40, 34, x, y); for (let i = 0; i < 6; i++) disc(x + Math.cos(i * 1.047) * 3.4, y + Math.sin(i * 1.047) * 3.4, 2.4, c); disc(x, y, 2.1, '#e8c02c'); };
  const person = (x, y, coat, legs, hat) => { poly(legs, x - 3.6, y, x - 1, y, x, y - 10, x + 1, y, x + 3.6, y, x + 3, y - 12, x - 3, y - 12); poly(coat, x - 4.6, y - 10, x + 4.6, y - 10, x + 3.2, y - 22, x - 3.2, y - 22); disc(x, y - 25, 3, '#e6b890'); poly(hat, x - 5, y - 26.5, x + 5, y - 26.5, x + 2.4, y - 31, x - 2.4, y - 31); };
  const grass = (c = '#5e8c3a') => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, 36); ctx.quadraticCurveTo(38, 28, 80, 37); ctx.lineTo(80, 44); ctx.lineTo(0, 44); ctx.fill(); };
  const PICTURES = [                               // each on a board of 80 x 44
    () => { grass(); poly('#f3eee0', 24, 36, 52, 36, 52, 20, 24, 20); poly('#b5382a', 20, 21, 56, 21, 47, 9, 29, 9); poly('#53331f', 35, 36, 41, 36, 41, 26, 35, 26); for (const x of [27, 45]) poly('#2d4b74', x, 29, x + 5, 29, x + 5, 24, x, 24); tree(66, 38, 7); tree(12, 38, 6); },
    () => { grass(); person(24, 39, '#2f6238', '#5a3b25', '#24492b'); line('#2b1c12', 2, 24, 22, 46, 19); poly('#8a5a30', 52, 36, 54, 36, 55, 29, 66, 29, 67, 36, 69, 36, 69, 24, 73, 19, 70, 16, 66, 22, 53, 23); line('#5b3a22', 1.3, 71, 17, 74, 9); line('#5b3a22', 1.3, 71, 17, 68, 9); tree(8, 38, 6); },
    () => { grass(); disc(34, 28, 13, '#54321d', 9); disc(50, 20, 6.4, '#54321d'); disc(47, 14.5, 2.4, '#54321d'); disc(53, 14.5, 2.4, '#54321d'); disc(54.5, 21.5, 2.8, '#a87a4e'); for (const x of [25, 31, 39, 45]) poly('#472a18', x - 2.4, 40, x + 2.4, 40, x + 2.4, 30, x - 2.4, 30); poly('#e0ad33', 62, 39, 74, 39, 74, 25, 62, 25); poly('#b5382a', 60, 26, 76, 26, 68, 19); disc(68, 34, 2, '#2b1c12'); },
    () => { poly('#a9512c', 32, 43, 48, 43, 51, 32, 29, 32); for (const [x, y, c] of [[40, 10, '#c22f2b'], [26, 15, '#f3efe6'], [54, 15, '#f3efe6'], [15, 24, '#c22f2b'], [65, 24, '#c22f2b'], [33, 22, '#d98a2a'], [47, 22, '#d98a2a']]) flower(x, y, c); },
    () => { heart(40, 23, 13, '#c22f2b'); heart(40, 22, 5, '#f0d9a0'); for (const s of [-1, 1]) { disc(40 + s * 28, 26, 7, '#3569a8', 4.4); disc(40 + s * 22, 21, 3, '#3569a8'); poly('#e0ad33', 40 + s * 19.5, 20, 40 + s * 19.5, 22.4, 40 + s * 16, 21.4); line('#3b6b2f', 1.5, 40 + s * 28, 31, 40 + s * 30, 40, 40 + s * 12, 40); } },
    () => { disc(63, 11, 5.5, '#e8b92c'); poly('#8794a3', 4, 38, 22, 17, 30, 24, 41, 6, 52, 22, 60, 17, 78, 38); poly('#f6f5f0', 41, 6, 47, 15, 41.5, 13, 36, 14.5); poly('#f6f5f0', 22, 17, 26, 21, 18, 21.5); grass('#3f7a3c'); },
    () => { grass(); person(31, 40, '#a82f2a', '#23252b', '#1f1f22'); poly('#2f62a8', 41, 40, 57, 40, 51, 22, 47, 22); poly('#f3eee0', 45.5, 40, 52.5, 40, 50.5, 27, 47.5, 27); disc(49, 18.5, 3, '#e6b890'); disc(49, 16.4, 3.6, '#f3eee0', 2.2); line('#e6b890', 2, 34, 20, 47, 24); tree(68, 38, 6); tree(12, 38, 7); },
    () => { grass(); poly('#f3eee0', 40, 34, 62, 34, 62, 23, 40, 23); poly('#8c3a28', 37, 24, 65, 24, 60, 16, 42, 16); poly('#f3eee0', 31, 34, 40, 34, 40, 13, 31, 13); poly('#8c3a28', 29.5, 14, 41.5, 14, 35.5, 2); poly('#53331f', 34, 34, 37.5, 34, 37.5, 28, 34, 28); tree(15, 38, 7); },
    () => { for (let i = 0; i < 16; i++) { const a = i * 0.3927, b = a + 0.3927; poly(i % 2 ? '#c22f2b' : '#e8b92c', 40, 22, 40 + Math.cos(a) * 20, 22 + Math.sin(a) * 20, 40 + Math.cos(b) * 20, 22 + Math.sin(b) * 20); } disc(40, 22, 7, '#f3eee0'); disc(40, 22, 4, '#2f62a8'); for (const x of [8, 72]) heart(x, 22, 5, '#2f6b35'); },
    () => { disc(40, 22, 14, '#e8b92c'); for (let i = 0; i < 12; i++) { const a = i * 0.5236; poly('#e08a24', 40 + Math.cos(a - 0.16) * 15, 22 + Math.sin(a - 0.16) * 15, 40 + Math.cos(a + 0.16) * 15, 22 + Math.sin(a + 0.16) * 15, 40 + Math.cos(a) * 21, 22 + Math.sin(a) * 21); } for (const s of [-1, 1]) disc(40 + s * 5, 19, 1.7, '#53331f'); ctx.strokeStyle = '#a03824'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(40, 23, 6, 0.4, 2.74); ctx.stroke(); for (const x of [9, 71]) { disc(x, 14, 4, '#f3eee0'); disc(x, 31, 4, '#c22f2b'); } },
  ];
  const PAINTS = ['#e3ad1c', '#2c62ad', '#bb3526', '#3c8148', '#ebe3cb', '#dc7424', '#4d93c9', '#27807c'], SKIES = ['#86b6d6', '#e2bd62', '#dc9f7c', '#a9c98c'];
  for (let n = 0; n < 30; n++) {
    const col = n % 6, row = Math.floor(n / 6), paint = PAINTS[(col * 3 + row * 5) % 8], other = PAINTS[(col * 3 + row * 5 + 2 + n % 3) % 8];
    ctx.save(); ctx.translate(col * W, row * H); ctx.scale(W / 100, H / 120);
    ctx.beginPath(); ctx.rect(0, 0, 100, 120); ctx.clip();
    ctx.fillStyle = paint; ctx.fillRect(0, 0, 100, 120);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(4, 4, 92, 3); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(4, 113, 92, 3);        // the raised rim round it
    ctx.fillStyle = other; ctx.fillRect(8, 76, 84, 28);
    ctx.fillStyle = 'rgba(20,12,6,.92)'; ctx.fillRect(20, 90, 60, 8);                                                                          // the slot
    if (n % 5 === 1 || n % 5 === 3) {              // two in five have only a sign, which bees tell apart as well: from afar it is their paint that shows
      const sign = PAINTS[(col * 3 + row * 5 + 4) % 8];
      if (n % 3 === 0) heart(50, 41, 17, sign); else if (n % 3 === 1) poly(sign, 50, 14, 80, 40, 50, 66, 20, 40); else { disc(50, 40, 24, sign); disc(50, 40, 11, paint); }
    } else {
    ctx.fillStyle = '#4a3020'; ctx.fillRect(7, 11, 86, 56);
    ctx.save(); ctx.translate(10, 14); ctx.scale(1, 50 / 44); ctx.beginPath(); ctx.rect(0, 0, 80, 44); ctx.clip();
    ctx.fillStyle = SKIES[(n * 3 + row) % 4]; ctx.fillRect(0, 0, 80, 44);
    PICTURES[(n * 7 + row * 3) % PICTURES.length]();
    ctx.restore();
    }
    for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(${own() < 0.6 ? '60,42,26' : '255,250,235'},${0.04 + own() * 0.1})`; ctx.fillRect(own() * 100, own() * 120, 0.5 + own() * 0.9, 8 + own() * 34); }      // rain and sun have been at it
    ctx.restore();
  }
}), { repeat: false });
// An old wall of field stones, its mortar washed out, 4 m across. From the top: one with moss in it (1.5 m high), the same without (1.5 m), and the faces of single
// stones, 1 m each: two bare ones, one with lichen, one all moss. Each wall comes round at its sides, and at its foot meets its own top.
export const rubbleMap = () => finish(makeCanvas(1024, (ctx, size) => {
  const own = mulberry32(5519), M = size / 4, HIGH = 1.5 * M;
  const dabs = (many, x, y, w, h, r, green) => { for (let i = 0; i < many; i++) { ctx.fillStyle = green ? strokeColour(70 + own() * 26, 34 + own() * 18, 13 + own() * 17) : `rgba(${own() < 0.5 ? '214,210,190' : '190,184,120'},${0.2 + own() * 0.4})`; ctx.beginPath(); ctx.ellipse(x + own() * w, y + own() * h, r * (0.4 + own()), r * (0.3 + own() * 0.7), own() * 3.1, 0, 6.284); ctx.fill(); } };
  const wall = (top, moss) => {
    ctx.save(); ctx.beginPath(); ctx.rect(0, top, size, HIGH); ctx.clip();
    ctx.fillStyle = '#3f3a33'; ctx.fillRect(0, top, size, HIGH);
    const rows = [0.21, 0.27, 0.17, 0.25, 0.22, 0.2, 0.18];                  // metres, 1.5 in all
    // The courses rise and fall a little, the same at both sides of the picture; at its top and foot they are level.
    const wave = (x, n) => n % rows.length ? 9 * Math.sin(x / size * 12.566 + n * 1.7) + 6 * Math.sin(x / size * 31.416 + n * 2.9) : 0;
    let y = top;
    rows.forEach((row, n) => {
      const high = row * M;
      for (let x = -own() * 40, first = x; x < first + size - 1;) {
        let wide = (0.2 + own() * 0.36) * M;
        if (first + size - x - wide < 0.16 * M) wide = first + size - x;
        const tone = 82 + own() * 48, warm = own() * 15, bend = [...Array(8)].map(() => [(own() - 0.5) * 11, (own() - 0.5) * 10]);
        const split = own() < 0.24 ? own() < 0.5 ? [[-1, 0.1], [0.1, 1]] : [[-1, -0.2], [-0.2, 1]] : [[-1, 1]];      // some places are filled with two flat ones
        for (const [from, to] of split) { const corners = [[-1, -0.9], [0, -1], [0.95, -1], [1, 0.1], [1, 0.9], [0.1, 1], [-0.9, 1], [-1, 0]].map(([a, b], i) => {
          const f = from + (to - from) * (b + 1) / 2, sx = a * (wide / 2 - 3) + bend[i][0], along = x + wide / 2 + sx;
          return [sx, f * (high / 2 - 3) + bend[i][1] * (to - from) / 2 + wave(along, n) * (1 - f) / 2 + wave(along, n + 1) * (1 + f) / 2];
        }); for (const ox of [x + wide / 2, x + wide / 2 + size, x + wide / 2 - size]) {
          if (ox < -wide || ox > size + wide) continue;
          const shape = (dy, dx = 0) => { ctx.beginPath(); corners.forEach(([a, b], i) => { const [c, d] = corners[(i + 1) % 8], mx = ox + dx + (a + c) / 2, my = y + high / 2 + dy + (b + d) / 2; if (!i) ctx.moveTo(...[(corners[7][0] + a) / 2 + ox + dx, (corners[7][1] + b) / 2 + y + high / 2 + dy]); ctx.quadraticCurveTo(ox + dx + a, y + high / 2 + dy + b, mx, my); }); ctx.closePath(); };
          shape(3); ctx.fillStyle = 'rgba(18,15,12,.7)'; ctx.fill();
          shape(0); ctx.fillStyle = `rgb(${tone + warm | 0},${tone + warm * 0.6 | 0},${tone - 4 | 0})`; ctx.fill();
          ctx.save(); ctx.clip();
          shape(3, 1); ctx.strokeStyle = 'rgba(255,250,235,.15)'; ctx.lineWidth = 5; ctx.stroke();
          shape(-3, -1); ctx.strokeStyle = 'rgba(20,16,12,.26)'; ctx.lineWidth = 6; ctx.stroke();
          ctx.restore();
        } }
        x += wide;
      }
      y += high;
    });
    for (let i = 0; i < 26; i++) dabs(14, own() * (size - 50), top + own() * (HIGH - 40), 50, 40, 3.5, false);
    for (let i = 0; i < (moss ? 130 : 20); i++) { const w = 26 + own() * 100; dabs(moss ? 62 : 30, own() * (size - w), top + own() * (HIGH - 30), w, 12 + own() * 34, 4.2, true); }
    ctx.restore();
  };
  wall(0, true); wall(HIGH, false);
  for (let n = 0; n < 4; n++) {
    ctx.save(); ctx.beginPath(); ctx.rect(n * M, 3 * M, M, M); ctx.clip();
    ctx.fillStyle = ['#8d877c', '#7b766d', '#8a857a', '#3c4a1e'][n]; ctx.fillRect(n * M, 3 * M, M, M);
    if (n === 2) dabs(240, n * M, 3 * M, M, M, 11, false);
    if (n < 3) dabs(n === 2 ? 90 : 26, n * M, 3 * M, M, M, 8, true); else dabs(1500, n * M, 3 * M, M, M, 9, true);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'overlay';        // the rock's own grain, a coarse and a fine one
  for (let n = 0; n < 16; n++) ctx.drawImage(rockMap.image, (n % 4) * M, Math.floor(n / 4) * M);
  ctx.globalAlpha = 0.6; for (let n = 0; n < 64; n++) ctx.drawImage(groundDetail.image, (n % 8) * M / 2, Math.floor(n / 8) * M / 2, M / 2, M / 2);
}));
// Barrier tape: half a metre red, half a metre white, the change between them on the slant.
export const tapeMap = finish(makeCanvas(64, (ctx, size) => {
  ctx.fillStyle = '#f2f2f0'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#d42626';
  for (const o of [0, size]) { ctx.beginPath(); ctx.moveTo(o, 0); ctx.lineTo(o + 32, 0); ctx.lineTo(o + 24, size); ctx.lineTo(o - 8, size); ctx.fill(); }
}));

// Threads of white water: the ridges of a noise.
export const foamMap = finish(fromHeights(128, fbmTile(128, 21, [4, 8, 16, 32]), v => grey(1 - Math.abs(v - 0.5) * 4)), { srgb: false });
// The bed of a stream: rounded pebbles of all sizes, the small ones between and under the big.
export const pebbleMap = finish(makeCanvas(256, ctx => {
  const size = 512; ctx.scale(0.5, 0.5);
  const r = mulberry32(6120);
  ctx.fillStyle = '#4a4232'; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 460; i++) {
    const big = i / 460, R = 7 + big * big * 20 + r() * 8, x = r() * size, y = r() * size, turn = r() * 3.14, flat = 0.62 + r() * 0.3, light = 27 + r() * 32, hue = r() < 0.25 ? 22 + r() * 14 : 36 + r() * 22, sat = 6 + r() * 16;
    for (const ox of [0, x > size / 2 ? -size : size]) for (const oy of [0, y > size / 2 ? -size : size]) {
      const cx = x + ox, cy = y + oy;
      if (cx < -R || cy < -R || cx > size + R || cy > size + R) continue;
      ctx.fillStyle = 'rgba(22,19,13,.75)'; ctx.beginPath(); ctx.ellipse(cx - R * 0.1, cy + R * 0.1, R * 1.06, R * flat * 1.1, turn, 0, 6.283); ctx.fill();
      ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`; ctx.beginPath(); ctx.ellipse(cx, cy, R, R * flat, turn, 0, 6.283); ctx.fill();
      ctx.fillStyle = `hsla(${hue}, ${sat}%, ${light + 13}%, .6)`; ctx.beginPath(); ctx.ellipse(cx + R * 0.16, cy - R * 0.16, R * 0.62, R * flat * 0.6, turn, 0, 6.283); ctx.fill();
    }
  }
}));
// ── plants of the water's edge, four to a picture, each growing from the bottom edge of its tile:
// rush, drooping sedge, marsh marigold, butterbur ──
export const bankPlants = finish(makeCanvas(1024, ctx => {
  const r = mulberry32(8815), T = 512;
  const tile = (i, paint) => { ctx.save(); ctx.beginPath(); ctx.rect((i % 2) * T, Math.floor(i / 2) * T, T, T); ctx.clip(); ctx.translate((i % 2) * T, Math.floor(i / 2) * T); paint(); ctx.restore(); };
  const stalk = (x0, x1, top, w, colour, bow = 0.5) => {       // tapering, from the foot to (x1, top)
    ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(x0 - w, T);
    ctx.quadraticCurveTo(x0 + (x1 - x0) * (1 - bow) * 0.6 - w * 0.7, T - (T - top) * 0.6, x1, top);
    ctx.quadraticCurveTo(x0 + (x1 - x0) * (1 - bow) * 0.6 + w * 0.7, T - (T - top) * 0.6, x0 + w, T); ctx.fill();
  };
  ctx.lineCap = 'round';
  tile(0, () => {                                    // round stems, straight as needles, some with a tuft of brown flowers below the tip
    for (let i = 0; i < 74; i++) {
      const x0 = T * (0.3 + r() * 0.4), x1 = Math.max(8, Math.min(T - 8, x0 + (x0 - T / 2) * 1.1 + (r() - 0.5) * T * 0.34)), top = T * (0.03 + r() * 0.5), light = 22 + i / 74 * 20 + r() * 8;
      stalk(x0, x1, top, 4.2, strokeColour(88 + r() * 22, 34, light), 0.35);
      if (r() < 0.3) { ctx.fillStyle = strokeColour(28 + r() * 10, 42, 26 + r() * 14); ctx.beginPath(); ctx.ellipse(x0 + (x1 - x0) * 0.8 + 5, top + (T - top) * 0.17, 8, 13, r() - 0.5, 0, 6.283); ctx.fill(); }
    }
  });
  tile(1, () => {                                    // long blades that rise and arch over to either side
    for (let i = 0; i < 64; i++) {
      const x0 = T * (0.4 + r() * 0.2), side = r() < 0.5 ? -1 : 1, reach = T * (0.08 + r() * 0.38), top = T * (0.05 + r() * 0.42), end = top + T * r() * 0.45, w = 5 + r() * 4, x1 = x0 + side * reach, light = 20 + i / 64 * 22 + r() * 8;
      ctx.fillStyle = strokeColour(72 + r() * 24, 40, light); ctx.beginPath(); ctx.moveTo(x0 - w, T);
      ctx.bezierCurveTo(x0 - w, T * 0.5, x0 + side * reach * 0.35, top - w, x1, end);
      ctx.bezierCurveTo(x0 + side * reach * 0.35, top + w * 1.6, x0 + w, T * 0.55, x0 + w, T); ctx.fill();
    }
  });
  const leaf = (x, y, R, flat, turn, hue, light) => {          // a round leaf with a notch, its veins and a paler rim
    ctx.save(); ctx.translate(x, y); ctx.scale(1, flat); ctx.rotate(turn);
    ctx.fillStyle = strokeColour(hue, 42, light); ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, 0.24, 6.04); ctx.closePath(); ctx.fill();
    ctx.lineWidth = R * 0.05; ctx.strokeStyle = strokeColour(hue - 10, 36, light + 9);
    for (let a = 0.7; a < 5.8; a += 0.78) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86); ctx.stroke(); }
    ctx.restore();
  };
  tile(2, () => {                                    // a mound of glossy leaves, yellow flowers over it
    for (let i = 0; i < 34; i++) { const y = T * (0.94 - i / 34 * 0.62), x = T * (0.5 + (r() - 0.5) * 0.78); ctx.strokeStyle = strokeColour(95, 34, 24); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(T / 2, T); ctx.lineTo(x, y); ctx.stroke(); leaf(x, y, 40 + r() * 20, 0.62 + r() * 0.3, r() * 6.283, 98 + r() * 16, 22 + i / 34 * 14 + r() * 6); }
    for (let i = 0; i < 13; i++) {
      const x = T * (0.5 + (r() - 0.5) * 0.76), y = T * (0.07 + r() * 0.48), R = 15 + r() * 6;
      for (let p = 0; p < 5; p++) { const a = p * 1.257 + i; ctx.fillStyle = strokeColour(47 + r() * 5, 96, 48 + r() * 9); ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * R * 0.72, y + Math.sin(a) * R * 0.6, R * 0.68, R * 0.52, a, 0, 6.283); ctx.fill(); }
      ctx.fillStyle = strokeColour(38, 90, 42); ctx.beginPath(); ctx.arc(x, y, R * 0.36, 0, 6.283); ctx.fill();
    }
  });
  tile(3, () => {                                    // a few big round leaves on thick stalks
    for (let i = 0; i < 11; i++) {
      const y = T * (0.82 - i / 11 * 0.56), x = T * (0.5 + (r() - 0.5) * 0.62);
      stalk(T * (0.44 + r() * 0.12), x, y, 7, strokeColour(80, 26, 34), 0.4);
      leaf(x, y, 74 + r() * 34, 0.66 + r() * 0.26, r() * 6.283, 92 + r() * 14, 24 + i / 11 * 14 + r() * 6);
    }
  });
}), { repeat: false });

// ── the receivers' skins: one picture for each, with everything that is printed, painted or worn on
// it. SKIN says where each piece lies in it, [x, y, width, height] in pixels from the top left; the
// plain white corner is for the parts that have only a colour. Nothing here may tell of the signal. ──
const SKIN_SIZE = 1024;
export const SKIN = {
  right: [0, 0, 704, 180], left: [0, 180, 704, 180], top: [0, 360, 704, 240], rear: [0, 608, 416, 304], front: [424, 608, 264, 192],
  cap: [704, 0, 320, 250], winding: [704, 256, 320, 128], tube: [704, 384, 320, 216], dial: [704, 608, 128, 128], grip: [840, 608, 184, 304],
  strap: [704, 744, 128, 168], ring: [424, 808, 264, 104], plain: [960, 920, 64, 64],
};
// Where a point of a piece is as a texture coordinate, from its left and its bottom edge (0 to 1).
export const skinAt = ([x, y, w, h], u, v) => [(x + u * w) / SKIN_SIZE, 1 - (y + (1 - v) * h) / SKIN_SIZE];
// `knob`, `toggle`, `socket` and `lamp` are fractions of the rear panel from its top left (the knob's
// with its radius), so that the print lines up with the parts. `sweep` is how far the knob turns each way.
export const receiverSkin = ({ salt, body, cap, bare, panel, ink, label, print, tracer, name, kind, hammered, knob, toggle, socket, lamp, sweep, band = '80 m  3.5 MHz', range = '3.500 – 3.600 MHz', dial = ['GAIN', '–', '+', 10], sense = true }) => finish(makeCanvas(SKIN_SIZE, (ctx, size) => {
  const r = mulberry32(salt), TAU = 6.283;
  const within = ([x, y, w, h], paint) => { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); paint(w, h); ctx.restore(); };
  const grain = (w, h, n, strength, long = 1) => { for (let i = 0; i < n; i++) { if (i % 20 === 0) ctx.fillStyle = i % 40 ? '#fff' : '#000'; ctx.globalAlpha = r() * strength; ctx.fillRect(r() * w - long / 2, r() * h, long, 1 + r() * 1.6); } ctx.globalAlpha = 1; };
  // paint worn through: chips along the edges, most at the corners, and a few long scratches
  const wear = (w, h, chips, scratches) => {
    ctx.fillStyle = bare;
    for (let i = 0; i < chips; i++) {
      const upright = r() < h / (w + h), along = r() < 0.6 ? r() ** 3 * 0.5 : r() * 0.5, f = r() < 0.5 ? along : 1 - along, far = r() < 0.5;
      const x = upright ? (far ? w : 0) : f * w, y = upright ? f * h : (far ? h : 0), long = 2 + r() * r() * 17, deep = 1.5 + r() * 4;
      ctx.globalAlpha = 0.35 + r() * 0.5;
      ctx.beginPath(); ctx.ellipse(x, y, upright ? deep : long, upright ? long : deep, 0, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = bare;
    for (let i = 0; i < scratches; i++) {
      const x = r() * w, y = r() * h, a = (r() - 0.5) * 1.1 + (r() < 0.25 ? 1.5 : 0), l = 14 + r() * 70;
      ctx.globalAlpha = 0.1 + r() * 0.28; ctx.lineWidth = 0.7 + r() * 0.9;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  const painted = (w, h) => {
    ctx.fillStyle = body; ctx.fillRect(0, 0, w, h);
    if (hammered) { ctx.globalCompositeOperation = 'multiply'; for (let x = 0; x < w; x += 128) for (let y = 0; y < h; y += 128) ctx.drawImage(hammerMap.image, x, y); ctx.globalCompositeOperation = 'source-over'; }
    grain(w, h, 500, hammered ? 0.05 : 0.11);
  };
  const text = (words, x, y, px, align = 'left', weight = 'bold') => { ctx.font = `${weight} ${px}px sans-serif`; ctx.textAlign = align; ctx.fillText(words, x, y); return ctx.measureText(words).width; };
  // a printed foil label, with a corner that has begun to lift and what rubbing has taken off the print
  const foil = (x, y, w, h, paint) => {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(1, 2, w, h);
    ctx.fillStyle = label; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(w - 16, 0); ctx.lineTo(w, 11); ctx.lineTo(w, h - 5); ctx.lineTo(w - 5, h); ctx.lineTo(5, h); ctx.lineTo(0, h - 5); ctx.lineTo(0, 5); ctx.fill(); ctx.save(); ctx.clip();
    grain(w, h, 110, 0.12, 60);
    ctx.fillStyle = print; paint();
    ctx.strokeStyle = label; for (let i = 0; i < 9; i++) { ctx.lineWidth = 0.8 + r() * 1.4; ctx.beginPath(); const a = r() * w, b = r() * h; ctx.moveTo(a, b); ctx.lineTo(a + 20 + r() * 50, b + (r() - 0.5) * 26); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.moveTo(w - 16, 0); ctx.lineTo(w, 11); ctx.lineTo(w - 13, 11); ctx.fill();
    ctx.restore();
  };
  ctx.textBaseline = 'middle';
  within(SKIN.right, (w, h) => {                     // the side you see: the name, and the red line of the loud side with its word
    painted(w, h);
    foil(64, 20, 470, 84, () => {
      const x = 18 + text(name, 18, 45, 60) + 14;
      ctx.fillRect(x, 14, 3, 56); text(kind, x + 14, 29, 20); text(band, x + 14, 58, 20);
    });
    if (sense) {
      ctx.fillStyle = '#b3201f'; ctx.fillRect(64, 116, w - 128, 34);
      ctx.fillStyle = '#efe9dc'; text('SENSE', 78, 134, 26); text('LOUD SIDE', 200, 134, 20);
    }
    wear(w, h, 110, 20);
  });
  within(SKIN.left, (w, h) => {
    painted(w, h);
    foil(112, 34, 480, 112, () => {
      text(name, 20, 46, 62); text(kind, 460, 31, 20, 'right'); text(band, 460, 60, 20, 'right');
      ctx.fillRect(20, 82, 440, 2); text('No. 0' + (salt % 90 + 10), 20, 97, 18); text('9 V', 460, 97, 18, 'right');
    });
    wear(w, h, 110, 24);
  });
  within(SKIN.top, (w, h) => { painted(w, h); wear(w, h, 110, 26); });
  const soft = (x, y, from, to, dark) => { const g = ctx.createRadialGradient(x, y, from, x, y, to); g.addColorStop(0, `rgba(0,0,0,${dark})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - to, y - to, to * 2, to * 2); };
  within(SKIN.rear, (w, h) => {
    ctx.fillStyle = panel; ctx.fillRect(0, 0, w, h); grain(w, h, 420, 0.07, 170);
    const [kx, ky, kr] = [knob[0] * w, knob[1] * h, knob[2] * w];
    ctx.strokeStyle = ink; ctx.lineWidth = 2.5; ctx.strokeRect(8, 8, w - 16, h - 16);
    for (let i = 0; i <= 16; i++) {                  // the gain scale: a line for every 4 dB (5 on 2 m), the longest at the ends and at 0 dB, line `dial[3]`
      const a = sweep * (1 - i / 8), long = i % 16 === 0 || i === dial[3], sx = -Math.sin(a), sy = -Math.cos(a), out = long ? 1.4 : i % 2 ? 1.21 : 1.29;
      ctx.lineWidth = long ? 6.5 : 3.5;
      ctx.beginPath(); ctx.moveTo(kx + sx * kr * 1.1, ky + sy * kr * 1.1); ctx.lineTo(kx + sx * kr * out, ky + sy * kr * out); ctx.stroke();
    }
    ctx.fillStyle = ink;
    text(dial[0], kx, h - 25, 21, 'center'); text(dial[1], kx - kr * 1.12, h - 38, dial[1].length > 1 ? 21 : 30, 'center'); text(dial[2], kx + kr * 1.12, h - 38, dial[2] === '0' ? 21 : 28, 'center');
    const [tx, ty, px, py, lx, ly] = [toggle[0] * w, toggle[1] * h, socket[0] * w, socket[1] * h, lamp[0] * w, lamp[1] * h];
    text('FOX', tx - 36, ty - 38, 22, 'center'); text('FIN', tx + 34, ty - 38, 22, 'center');
    text('PHONES', px + 8, h - 20, 17, 'center');
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(px, py, 42, 0, TAU); ctx.stroke();
    ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(lx, ly, 15, 0, TAU); ctx.stroke();
    soft(kx, ky + 6, kr * 0.9, kr * 1.25, 0.6); soft(tx, ty + 3, 24, 44, 0.5); soft(px, py + 4, 30, 52, 0.5);
    wear(w, h, 26, 9);
  });
  within(SKIN.front, (w, h) => {                     // the maker's plate
    ctx.fillStyle = panel; ctx.fillRect(0, 0, w, h); grain(w, h, 260, 0.07, 120);
    ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(6, 6, w - 12, h - 12);
    text(name, w / 2, 50, 38, 'center'); text('ARDF RECEIVER', w / 2, 86, 21, 'center'); ctx.fillRect(32, 106, w - 64, 2);
    text(range, w / 2, 126, 19, 'center'); text('9 V  12 mA', w / 2, 153, 19, 'center');
    for (const [x, y] of [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18]]) { ctx.fillStyle = '#a9adb0'; ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.fill(); ctx.fillStyle = '#26282a'; ctx.fillRect(x - 5, y - 1, 10, 2); }
    wear(w, h, 22, 6);
  });
  within(SKIN.cap, (w, h) => {                       // the end pieces: rubbed pale along the edges and dull with handling
    ctx.fillStyle = cap; ctx.fillRect(0, 0, w, h); grain(w, h, 700, 0.1);
    for (let i = 0; i < 12; i++) { const x = r() * w, y = r() * h, R = 20 + r() * 60, g = ctx.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, 'rgba(30,24,16,.3)'); g.addColorStop(1, 'rgba(30,24,16,0)'); ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2); }
    wear(w, h, 120, 26);
  });
  within(SKIN.winding, (w, h) => {                   // the coil: turn beside turn of enamelled wire
    for (let x = 0; x < w; x += 8) { const g = ctx.createLinearGradient(x, 0, x + 8, 0), light = r() * 7; g.addColorStop(0, '#2a1208'); g.addColorStop(0.45, strokeColour(22, 56, 40 + light)); g.addColorStop(1, '#37180b'); ctx.fillStyle = g; ctx.fillRect(x, 0, 8, h); }
  });
  within(SKIN.tube, (w, h) => {                      // the rod's tube, along the picture: glass fibre, grubby towards the clamps, with a mark at its middle
    ctx.fillStyle = '#c9c3b0'; ctx.fillRect(0, 0, w, h);
    grain(w, h, 340, 0.08, 90); grain(w, h, 160, 0.06);
    for (const f of [0.03, 0.23, 0.38, 0.6, 0.77, 0.97]) { const x = f * w, g = ctx.createLinearGradient(x - 20, 0, x + 20, 0); g.addColorStop(0, 'rgba(52,42,26,0)'); g.addColorStop(0.5, 'rgba(52,42,26,.42)'); g.addColorStop(1, 'rgba(52,42,26,0)'); ctx.fillStyle = g; ctx.fillRect(x - 20, 0, 40, h); }
    ctx.globalAlpha = 0.6; ctx.fillStyle = '#77705f'; for (let i = 0; i < 24; i++) ctx.fillRect(r() * w, r() * h, 3 + r() * 14, 1); ctx.globalAlpha = 1;
  });
  within(SKIN.dial, (w, h) => {                      // the knob's cap: turned metal, with the line of its pointer
    ctx.fillStyle = '#b4b8bb'; ctx.fillRect(0, 0, w, h);
    for (let R = 2; R < 64; R += 1.5) { ctx.strokeStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${r() * 0.2})`; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(w / 2, h / 2, R, 0, TAU); ctx.stroke(); }
    ctx.fillStyle = '#15171a'; ctx.fillRect(w / 2 - 6, 0, 12, 40);
  });
  within(SKIN.grip, (w, h) => {                      // rubber with a pattern of small diamonds, polished where it is held
    ctx.fillStyle = '#1c1d1f'; ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    for (let i = -h; i < w; i += 8) for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(s > 0 ? i : w - i, 0); ctx.lineTo(s > 0 ? i + h : w - i - h, h); ctx.stroke(); }
    grain(w, h, 300, 0.09);
  });
  within(SKIN.strap, (w, h) => {                     // webbing: along the picture, with a coloured thread at each edge
    ctx.fillStyle = '#25272a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = tracer; ctx.fillRect(0, h * 0.12, w, h * 0.13); ctx.fillRect(0, h * 0.75, w, h * 0.13);
    for (let x = 0; x < w; x += 3) { ctx.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.25})`; ctx.fillRect(x, 0, 1.4, h); }
  });
  within(SKIN.ring, (w, h) => { ctx.fillStyle = '#b9bdc1'; ctx.fillRect(0, 0, w, h); grain(w, h, 420, 0.13, 70); wear(w, h, 0, 10); });
  within(SKIN.plain, (w, h) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); });
}), { repeat: false });

lap('textures laid out');
