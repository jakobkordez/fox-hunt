// Every texture is painted here at load time, so the game ships no image files.

import * as THREE from 'three';
import { mulberry32 } from '../config.js';
import { renderer } from './stage.js';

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

function makeCanvas(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  return c;
}
function finish(canvas, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, maxAniso);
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

// ── tree atlas: twelve tiles in one texture, so a whole tree is one draw call ──
// [0] spruce, as a tier of boughs seen from outside  [1] a branch of beech leaves  [2] furrowed bark
// [3] smooth bark (beech, fir, hazel)  [4] birch bark
// [5] a weeping bough from the side (birch, willow): it leaves the trunk at the tile's left edge, BOUGH_FOOT
//     of the way down, climbs and arches over, and leafy twigs hang from it in bundles
// [6] larch sprays  [7] a branch of oak leaves
// [8] one spruce bough seen from above, the trunk at the top of the tile
// [9] a pine branch from above, tufts of needles at the ends of its twigs  [11] the same from the side,
//     growing in from the tile's left edge
// [10] bark in plates (pine, spruce, larch)
// The branches of [1], [7] and [9] grow from the middle of the tile's bottom edge.
export const BOUGH_FOOT = 0.6;
const COLS = 4, ROWS = 3, T = 512, MARGIN = 0.025;               // a geometry uses a tile without its margin (see atlasTile)
const strokeColour = (h, s, l) => `hsl(${h}, ${s}%, ${l}%)`;
const treeCanvas = document.createElement('canvas');
treeCanvas.width = COLS * T; treeCanvas.height = ROWS * T;
{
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
  // A branch: a stem with side twigs, and leaves set along every twig, pointing the way it grows.
  // `leaf` is [length, width] in pixels and `outline` draws one along the x axis; each pass is
  // [darkest, lightest, pixels of twig to a leaf, how far off the twig they stray]: the shaded
  // leaves underneath first, then the twigs, then the leaves in the light.
  const leafyBranch = (reach, leaf, outline, hue, wood, passes) => {
    const twigs = [], grow = (x, y, a, len, wide, depth) => {
      const bend = (own() - 0.5) * 0.5, x1 = x + Math.cos(a + bend) * len * 0.5, y1 = y + Math.sin(a + bend) * len * 0.5, x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      twigs.push([x, x1, x2, y, y1, y2, len, wide, depth]);
      if (depth === 2) return;
      const n = depth ? Math.round(len / 48) : 11;
      for (let i = 0; i < n; i++) {
        const f = depth ? 0.3 + 0.65 * (i + own() * 0.6) / n : 0.1 + 0.86 * (i + own() * 0.5) / n, side = (i + depth) % 2 ? 1 : -1;
        const l = depth ? len * (0.5 - 0.3 * f) + 14 : T * reach * Math.sin(Math.min(1, f * 0.8 + 0.28) * 3.0) * (0.75 + own() * 0.4) + 22;
        grow(along(f, x, x1, x2), along(f, y, y1, y2), a + side * (0.65 + own() * 0.4), l, wide * 0.6, depth + 1);
      }
    };
    grow(T / 2, T + 4, -1.571 + (own() - 0.5) * 0.12, T * 0.84, 7, 0);
    passes.forEach(([lo, hi, every, stray], pass) => {
      if (pass) for (const [x, x1, x2, y, y1, y2, , wide] of twigs) {
        ctx.strokeStyle = wood; ctx.lineWidth = Math.max(1.6, wide); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x1, y1, x2, y2); ctx.stroke();
      }
      for (const [x, x1, x2, y, y1, y2, length, , depth] of twigs) for (let d = depth ? every * 0.5 : length * 0.3, side = 1; d < length + every; d += every * (0.7 + own() * 0.6), side = -side) {
        const f = Math.min(1, d / length), a = Math.atan2(y2 - y, x2 - x) + (f === 1 ? (own() - 0.5) * 0.6 : side * (0.5 + own() * 0.7));
        const len = leaf[0] * (0.75 + own() * 0.5), wide = leaf[1] * (0.75 + own() * 0.5), h = hue[0] + own() * (hue[1] - hue[0]);
        const lx = along(f, x, x1, x2) + Math.cos(a) * len * 0.55 + (own() - 0.5) * stray, ly = along(f, y, y1, y2) + Math.sin(a) * len * 0.55 + (own() - 0.5) * stray;
        const l = lo + own() * (hi - lo) + (1 - ly / T) * 6;
        ctx.save(); ctx.translate(Math.max(len / 2, Math.min(T - len / 2, lx)), Math.max(len / 2, ly)); ctx.rotate(a);
        ctx.fillStyle = strokeColour(h, 36 + own() * 20, l);
        ctx.beginPath(); outline(len, wide); ctx.fill();
        if (pass) {                                   // a sunlit leaf shows its midrib, and one half catches more light
          ctx.fillStyle = strokeColour(h, 44, l + 7); ctx.globalAlpha = 0.5;
          ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.quadraticCurveTo(-len * 0.1, -wide * 0.8, len / 2, 0); ctx.fill();
          ctx.globalAlpha = 0.55; ctx.strokeStyle = strokeColour(h - 6, 30, l - 9); ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len * 0.42, 0); ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.restore();
      }
    });
  };
  // A conifer's twig: needles raking forward on both sides of it, over a solid core that keeps it
  // whole from far away. `shades` is the lightness of the core and of each layer of needles.
  const needled = (x0, y0, x1, y1, len, core, hue, shades) => {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l;
    ctx.strokeStyle = strokeColour(hue, 30, shades[0]); ctx.lineWidth = core;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.lineWidth = 1.7;
    for (let k = 1; k < shades.length; k++) {
      ctx.strokeStyle = strokeColour(hue - 6 + own() * 12, 28 + own() * 14, shades[k] + own() * 4);
      ctx.beginPath();
      for (let d = own() * 4; d < l; d += 3.4 + own() * 2) {
        const n = len * (0.7 + own() * 0.5) * Math.min(1, 0.55 + (l - d) / l), side = own() < 0.5 ? -1 : 1, rake = 0.45 + own() * 0.5, x = x0 + ux * d, y = y0 + uy * d;
        ctx.moveTo(x, y); ctx.lineTo(x + (ux * rake - uy * side * 0.8) * n, y + (uy * rake + ux * side * 0.8) * n);
      }
      ctx.stroke();
    }
  };

  // [0] spruce: solid at the top (near the trunk), breaking into hanging twigs at the rim. The
  // tile goes three times round a tier, which stretches it to twice its width.
  tile(0, mulberry32(1100), () => {
    ctx.lineCap = 'round';
    for (let i = 0; i < 380; i++) {                    // what is behind the twigs: dark, and gone before the rim
      const x = own() * T, y = own() * T * 0.5 - 20;
      ctx.strokeStyle = strokeColour(105 + own() * 25, 26 + own() * 12, 9 + own() * 7); ctx.lineWidth = 12 + own() * 14;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (own() - 0.5) * 24, y + 40 + own() * 50); ctx.stroke();
    }
    for (let i = 0; i < 330; i++) {                    // the lowest are hung first, so each lies under the ones above it
      const t = 1 - i / 330, y = -30 + t * T * 0.84, l = 60 + own() * 75, x = own() * T, light = 14 + t * 7 + own() * 5;
      needled(x, y, x + (own() - 0.5) * 34, Math.min(T - 14 - own() * 40, y + l), 11, 4.5, 100 + own() * 30, [light - 4, light, light + 5]);
    }
  });
  // [8] a bough: a stem down the middle, side twigs raking forward and shorter towards the tip,
  // needles on every twig, and air between the twigs
  tile(8, mulberry32(1108), () => {
    ctx.lineCap = 'round';
    const twigs = [];
    for (let y = 8; y < T - 40; y += 15 + own() * 8) for (const side of [-1, 1]) {
      const t = y / T, reach = T * 0.45 * (1 - Math.pow(t, 1.7)) * (0.62 + own() * 0.38) + 14, rake = 0.45 + own() * 0.45 + t * 0.3, light = 14.5 + own() * 5;
      const x0 = T / 2 + (own() - 0.5) * 6, x1 = x0 + side * reach * Math.cos(rake), y1 = Math.min(T - 14, y + reach * Math.sin(rake) + 8);
      twigs.push([x0, y, x1, y1, light]);
      for (let k = 0.28; k < 0.95; k += 0.17 + own() * 0.1) {        // and the small twigs off each one
        const bx = x0 + (x1 - x0) * k, by = y + (y1 - y) * k, l = reach * 0.34 * (1.1 - k * 0.6);
        twigs.push([bx, by, bx + side * l * 0.4, Math.min(T - 10, by + l), light + 2], [bx, by, bx + side * l, Math.min(T - 10, by + l * 0.15), light + 2]);
      }
    }
    for (const [x0, y0, x1, y1, light] of twigs) needled(x0, y0, x1, y1, 10, 5.5, 100 + own() * 28, [light - 4, light, light + 5]);
    ctx.strokeStyle = '#43382a'; ctx.lineWidth = 6;    // the wood shows between the twigs, thinner and lost towards the tip
    ctx.beginPath(); ctx.moveTo(T / 2, 0); ctx.lineTo(T / 2 + 3, T * 0.55); ctx.stroke();
    needled(T / 2 + 2, T * 0.35, T / 2, T - 12, 11, 4, 110, [12, 17, 22]);
  });
  // [1] beech: mid-green, fairly open
  tile(1, mulberry32(1101), () => leafyBranch(0.36, [23, 11], pointed, [76, 106], '#5a5040', [[14, 26, 7.5, 28], [28, 47, 13, 9]]));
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
    const crack = (v, wide) => Math.max(0, 1 - Math.abs(v - 0.5) / wide);           // dark lines that wander up the trunk and join: where the noise crosses its middle
    // furrowed: deep cracks between rounded ridges, each lit from one side
    bark(2, (i, j) => LIGHT + 0.045 + (grain[i] - 0.5) * 0.55 + (flow[i] - flow[j]) * 2.4 - crack(flow[i], 0.05) * 0.34 - crack(flakes[i], 0.018) * 0.16);
    // plates: thin flakes lying over each other in steps, with a dark edge under each, and cracks between the plates
    bark(10, (i, j) => {
      const step = flakes[i] * 8, level = Math.floor(step), lip = Math.max(0, 1 - (step - level) / 0.3);
      return LIGHT + 0.045 + ((level * 3) % 5 - 2) * 0.035 + (grain[i] - 0.5) * 0.4 + (flakes[i] - flakes[j]) * 0.8 - lip * 0.2 - crack(flow[i], 0.028) * 0.3;
    });
    // smooth: a fine skin with faint creases across it, pale blotches of lichen, and the eyes left by lost branches
    bark(3, i => LIGHT + (grain[i] - 0.5) * 0.3 + (flakes[i] - 0.5) * 0.35);
    tile(3, mulberry32(1103), () => {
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
    });
  }
  // [4] birch bark: white, with thin dark dashes across it and black scars where branches fell
  skip(94630);
  tile(4, common, () => {
    ctx.fillStyle = '#e9e6dc'; ctx.fillRect(0, 0, T, T);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(${150 + own() * 40}, ${138 + own() * 40}, ${122 + own() * 40}, 0.16)`;
      ctx.fillRect(own() * T - 60, own() * T, 40 + own() * 130, 3 + own() * 9);
    }
    for (let i = 0; i < 170; i++) {
      const w = 8 + own() * 46;
      ctx.fillStyle = `rgba(42, 38, 34, ${0.5 + own() * 0.4})`;
      ctx.fillRect(12 + own() * (T - 24 - w), own() * T, w, 1.5 + own() * 2.5);
    }
    ctx.fillStyle = '#27231f';
    for (let i = 0; i < 7; i++) {
      const x = 70 + own() * (T - 140), y = 40 + own() * (T - 80), w = 20 + own() * 30;
      ctx.beginPath(); ctx.moveTo(x - w, y + w * 0.5); ctx.quadraticCurveTo(x, y - w * 0.9, x + w, y + w * 0.5); ctx.quadraticCurveTo(x, y + w * 0.1, x - w, y + w * 0.5); ctx.fill();
    }
  });
  // [5] a weeping bough. The twigs hang in bundles with sky between them: from far away a bundle is
  // still there and so is the gap, where strands spread evenly would melt into one pale sheet.
  tile(5, mulberry32(1105), () => {
    ctx.lineCap = 'round';
    const X = f => along(f, -6, T * 0.46, T * 0.9), Y = f => along(f, T * BOUGH_FOOT, -T * 0.1, T * 0.4), strands = [], wood = [];
    for (let b = 0; b < 10; b++) {
      const f = 0.2 + 0.8 * (b + own() * 0.5) / 10, x = X(f), y = Y(f), out = (own() - 0.35) * 80, up = b % 3 === 1 ? 20 + own() * 50 : own() * 20;      // each hangs from the end of a side twig, some of which stand up first
      const x1 = Math.max(24, Math.min(T - 34, x + out)), y1 = Math.max(16, y - up);
      wood.push([x, y, (x + x1) / 2, y1 - 6, x1, y1]);
      const long = T * (0.2 + 0.36 * own()) * (0.75 + 0.5 * Math.sin(f * 2.6));
      for (let s = 0; s < 4; s++) {
        const from = own(), sx = x + (x1 - x) * from, sy = y + (y1 - y) * from, len = Math.min(T - 14 - sy, long * (0.5 + own() * 0.6)), drift = (own() - 0.3) * 44;
        strands.push([sx, sy, sx + drift, sy + len * 0.3, sx + drift * 0.9, sy + len, len]);
      }
    }
    const curve = ([x, y, x1, y1, x2, y2], wide) => { ctx.lineWidth = wide; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x1, y1, x2, y2); ctx.stroke(); };
    for (const [lo, hi, every] of [[17, 27, 7], [29, 45, 8]]) {
      ctx.strokeStyle = '#4a3a30';
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.quadraticCurveTo(T * 0.46, -T * 0.1, X(1), Y(1)); ctx.stroke();
      for (const w of wood) curve(w, 3.5);
      for (const w of strands) curve(w, 1.8);
      for (const [x, y, x1, y1, x2, y2, len] of strands) for (let d = own() * 8, side = 1; d < len; d += every * (0.6 + own() * 0.8), side = -side) {
        const f = d / len, size = (17 + own() * 8) * (1 - f * 0.3), a = 1.571 - side * (0.3 + own() * 0.8);
        ctx.save(); ctx.translate(Math.max(12, Math.min(T - 12, along(f, x, x1, x2))), along(f, y, y1, y2)); ctx.rotate(a); ctx.translate(size * 0.5, 0);
        ctx.fillStyle = strokeColour(76 + own() * 20, 34 + own() * 16, lo + own() * (hi - lo)); ctx.beginPath(); pointed(size, size * 0.5); ctx.fill();
        ctx.restore();
      }
    }
  });
  // [6] larch: thin hanging twigs set with soft tufts of short needles, light and see-through. The
  // tile goes nine times round a tier.
  tile(6, mulberry32(1106), () => {
    ctx.lineCap = 'round';
    for (let s = 0; s < 25; s++) {
      const x0 = own() * T, y0 = -8 + own() * own() * T * 0.4, len = Math.min(T - 24 - y0, T * (0.4 + own() * 0.6)), x1 = x0 + (own() - 0.5) * 60;
      ctx.strokeStyle = '#4b3d2c'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0 + len); ctx.stroke();
      for (let d = own() * 12; d < len + 6; d += 10 + own() * 9) {      // a tuft: short needles fanning from one point on the twig
        const f = d / len, cx = x0 + (x1 - x0) * f + (own() - 0.5) * 7, cy = y0 + d, light = 20 + own() * 10, r = 12 + own() * 8;
        for (const [n, up] of [[15, 0], [11, 11]]) {
          ctx.strokeStyle = strokeColour(74 + own() * 20, 38 + own() * 16, light + up); ctx.lineWidth = 2.6;
          ctx.beginPath();
          for (let i = 0; i < n; i++) { const a = own() * 6.283, l = r * (0.6 + own() * 0.6); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.85 + 3); }
          ctx.stroke();
        }
      }
    }
  });
  // [7] oak: darker, denser, bigger leaves
  tile(7, mulberry32(1107), () => leafyBranch(0.4, [31, 17], lobed, [72, 96], '#4d4335', [[10, 19, 9, 34], [19, 36, 16, 12]]));
  // [9] and [11] pine: twigs with a tuft of long needles at the end of each, blue-green, close in the middle
  // so that a tuft is still there from far away, spiky at its edge, and with the sky between it and the next.
  const pineTuft = (x, y, a, r) => {
    for (const [light, many, from, reach, spread, thick] of [[10, 30, 0.6, 0.6, 3, 3.4], [15, 20, 0.2, 1.25, 2.6, 3.2], [24, 18, 0.25, 1.15, 2.4, 2.6], [42, 15, 0.25, 1, 2.1, 2.4]]) {
      ctx.strokeStyle = strokeColour(112 + own() * 34, 13 + own() * 11, light + own() * 5); ctx.lineWidth = thick;
      ctx.beginPath();
      for (let i = 0; i < many; i++) {
        const n = a + (own() + own() - 1) * spread, l = r * reach * (0.65 + own() * 0.45), fx = x + (own() - 0.5) * r * from, fy = y + (own() - 0.5) * r * from;
        ctx.moveTo(fx, fy); ctx.lineTo(Math.max(3, Math.min(T - 3, fx + Math.cos(n) * l)), Math.max(3, Math.min(T - 3, fy + Math.sin(n) * l)));
      }
      ctx.stroke();
    }
  };
  // `main` is the limb as points along it, `twigs` lists [how far along (0 to 1), which way, how long, size of tuft]
  const pineLimb = (main, twigs) => {
    const at = f => { const s = f * (main.length - 1), i = Math.min(main.length - 2, Math.floor(s)); return [0, 1].map(k => main[i][k] + (main[i + 1][k] - main[i][k]) * (s - i)); };
    ctx.lineCap = ctx.lineJoin = 'round';
    const ends = twigs.map(([f, a, len, r]) => { const [x, y] = at(f), bend = a + (own() - 0.5) * 0.9; return [x, y, x + Math.cos(bend) * len * 0.5, y + Math.sin(bend) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len, a, r]; });
    ctx.strokeStyle = '#80593e';
    for (const [x, y, x1, y1, x2, y2] of ends) { ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
    for (let i = 1; i < main.length; i++) { ctx.lineWidth = 15 - 9 * i / main.length; ctx.beginPath(); ctx.moveTo(...main[i - 1]); ctx.lineTo(...main[i]); ctx.stroke(); }
    for (const [, , , , x, y, a, r] of ends) pineTuft(x, y, a, r);
  };
  // from above: it grows from the middle of the tile's bottom edge, with tufts to both sides
  tile(9, mulberry32(1109), () => pineLimb([[256, 516], [240, 400], [272, 290], [250, 190], [262, 110]],
    [...Array(30)].map((_, i) => { const f = 0.16 + 0.84 * i / 29, side = i % 2 ? 1 : -1; return [f, -1.571 + side * (1.25 - f * 0.75 + own() * 0.3), [200, 170, 60, 110, 130, 75][i % 6] * (1.05 - f * 0.5) * (0.8 + own() * 0.4), 36 + own() * 14]; })));
  // from the side: it comes in at the left edge, and the tufts stand on it like a shelf, level on top and bare below
  tile(11, mulberry32(1111), () => pineLimb([[-4, 400], [90, 372], [180, 384], [290, 330], [390, 336], [450, 290]],
    [...Array(27)].map((_, i) => { const f = 0.12 + 0.88 * i / 26; return [f, -1.571 + (own() - 0.35) * 1.3, [200, 50, 130, 95, 165][i % 5] * (0.8 + own() * 0.35) * (1.1 - f * 0.35), 37 + own() * 14]; })));
  skip(143735);
}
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
pass(817);                                       // what the hay and the flowers of the meadows once drew from the common source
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

// ── contact shade: how dark the ground is under a thing, white where darkest. A round one for the
// foot of a tree, and a box with soft edges for under a building. ──
const shadeMap = fall => finish(makeCanvas(64, (ctx, size) => {
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = Math.round(255 * fall((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1)), o = (y * size + x) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}), { srgb: false, repeat: false });
const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const roundShade = shadeMap((x, y) => Math.pow(ease(1 - Math.hypot(x, y)), 1.6));
export const boxShade = shadeMap((x, y) => ease((1 - Math.abs(x)) / 0.26) * ease((1 - Math.abs(y)) / 0.26));

// ── the soil of the forest seen from close by, 2 m to a side: two grounds in one texture, each a
// lightness that multiplies the ground's colour (128 leaves it as it is) and a warmth (0 grey, 255 rust).
// red, green   under conifers: needles over dark crumbs of earth, with bits of twig and flakes of bark
// blue, alpha  under beech and oak: whole and broken leaves, with stalks and crumbs between them
// Every piece has its own thin shadow, so it needs hardly any bump. Drawn from a random source of its own. ──
export const forestSoil = (() => {
  const N = 1024, own = mulberry32(6021);
  let nth = 0;
  const spot = () => { nth++; return [(nth * 0.7548776662 + own() * 0.02) % 1 * N, (nth * 0.569840291 + own() * 0.02) % 1 * N]; };      // spread evenly: no thick and thin places that would show the repeat
  const layer = paint => {
    const board = document.createElement('canvas'), ctx = board.getContext('2d', { willReadFrequently: true });
    board.width = board.height = N;
    ctx.fillStyle = 'rgb(66,110,0)'; ctx.fillRect(0, 0, N, N);
    const wraps = v => v < 60 ? [0, N] : v > N - 60 ? [0, -N] : [0];
    const each = (x, y, draw) => { for (const ox of wraps(x)) for (const oy of wraps(y)) draw(x + ox, y + oy); };
    const ink = (light, warm, a = 1) => `rgba(${Math.round(light)},${Math.round(warm)},0,${a})`;
    const crumbs = (batches, r, lo, hi) => {       // many of one shade at a time: a path apiece would take far longer
      for (let b = 0; b < batches; b++) {
        ctx.fillStyle = ink(lo + own() * (hi - lo), 70 + own() * 90); ctx.beginPath();
        for (let i = 0; i < 90; i++) { const [x, y] = spot(), q = r * (0.4 + own()); each(x, y, (px, py) => { ctx.moveTo(px + q, py); ctx.ellipse(px, py, q, q * 0.75, 0, 0, 6.283); }); }
        ctx.fill();
      }
    };
    const sticks = (batches, count, len, width, lo, hi, warmth, bend = 0) => {
      for (let b = 0; b < batches; b++) {
        const path = new Path2D();
        for (let i = 0; i < count; i++) {
          const [x, y] = spot(), a = own() * 6.283, l = len * (0.6 + own() * 0.8), dx = Math.cos(a) * l, dy = Math.sin(a) * l, k = (own() - 0.5) * bend;
          each(x, y, (px, py) => { path.moveTo(px, py); if (bend) path.quadraticCurveTo(px + dx / 2 - dy * k, py + dy / 2 + dx * k, px + dx, py + dy); else path.lineTo(px + dx, py + dy); });
        }
        ctx.lineWidth = width * (0.8 + own() * 0.5);
        ctx.strokeStyle = ink(30, 100, 0.5); ctx.translate(1.1, 1.1); ctx.stroke(path); ctx.translate(-1.1, -1.1);
        ctx.strokeStyle = ink(lo + own() * (hi - lo), warmth[0] + own() * (warmth[1] - warmth[0])); ctx.stroke(path);
      }
    };
    const leaves = (count, size, broken) => {
      for (let i = 0; i < count; i++) {
        const [x, y] = spot(), l = size * (0.7 + own() * 0.6), w = l * (0.5 + own() * 0.2), light = 66 + Math.sqrt(own()) * 105, warm = 70 + own() * 150, turn = own() * 6.283, cut = own() < broken ? own() * 0.8 - 0.4 : 1;
        each(x, y, (px, py) => {
          ctx.save(); ctx.translate(px, py); ctx.rotate(turn);
          const half = (side, tone, a) => {
            ctx.fillStyle = ink(tone, warm, a); ctx.beginPath(); ctx.moveTo(-l / 2, 0);
            if (cut === 1) ctx.quadraticCurveTo(-l * 0.02, side * w * 1.05, l / 2, 0);
            else { ctx.quadraticCurveTo(-l * 0.3, side * w * 0.55, cut * l * 0.5, side * w * 0.45); ctx.lineTo(cut * l * 0.5 + 3, 0); }
            ctx.fill();
          };
          ctx.translate(1.5, 1.5); half(1, 25, 0.45); half(-1, 25, 0.45); ctx.translate(-1.5, -1.5);
          half(1, light, 1); half(-1, light * 0.84, 1);
          ctx.strokeStyle = ink(light * 0.68, warm, 0.8); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(-l * 0.6, 0); ctx.lineTo(cut === 1 ? l * 0.45 : cut * l * 0.5, 0); ctx.stroke();
          ctx.restore();
        });
      }
    };
    paint({ crumbs, sticks, leaves });
    const data = ctx.getImageData(0, 0, N, N).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i];
    return { data, even: 128 / (sum / (N * N)) };  // so that it is, on the whole, neither lighter nor darker than the ground's own colour
  };
  const needles = layer(({ crumbs, sticks, leaves }) => {
    crumbs(40, 4.4, 45, 125);
    sticks(65, 340, 15, 1.4, 62, 180, [70, 210]);
    crumbs(9, 3.5, 40, 100);
    leaves(110, 15, 0.7);
    sticks(10, 14, 46, 3.2, 85, 150, [30, 90], 0.4);
    sticks(16, 255, 17, 1.4, 105, 215, [90, 230]);
  });
  const leafy = layer(({ crumbs, sticks, leaves }) => {
    crumbs(50, 4, 45, 120);
    leaves(2300, 20, 0.65);
    sticks(12, 60, 22, 1.5, 70, 170, [40, 120]);
    crumbs(8, 3, 45, 100);
    leaves(900, 29, 0.35);
    sticks(10, 60, 18, 1.4, 80, 180, [60, 160]);
    sticks(8, 10, 44, 2.8, 80, 150, [30, 90], 0.4);
  });
  const both = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < both.length; i += 4) {
    both[i] = needles.data[i] * needles.even; both[i + 1] = needles.data[i + 1];
    both[i + 2] = leafy.data[i] * leafy.even; both[i + 3] = leafy.data[i + 1];
  }
  const t = new THREE.DataTexture(new Uint8Array(both.buffer), N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = Math.min(8, maxAniso); t.needsUpdate = true;
  return t;
})();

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
// Barrier tape: half a metre red, half a metre white, the change between them on the slant.
export const tapeMap = finish(makeCanvas(64, (ctx, size) => {
  ctx.fillStyle = '#f2f2f0'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#d42626';
  for (const o of [0, size]) { ctx.beginPath(); ctx.moveTo(o, 0); ctx.lineTo(o + 32, 0); ctx.lineTo(o + 24, size); ctx.lineTo(o - 8, size); ctx.fill(); }
}));

// ── what trails are made of, seen from above, 2.4 m to a side: four grey pictures in one texture.
// red    gravel: stones of all sizes, packed together
// green  trodden earth: fine and smooth, with a small stone here and there
// blue   what has fallen or lies flat on it: leaves, needles and stalks, and nothing (0) between them
// alpha  a soft mottle that uses the whole range from 0 to 1, for edges and patches
// `trailBumps` has the slopes of the first two: gravel in red and green, earth in blue and alpha. ──
export const [trailSurface, trailBumps] = (() => {
  const N = 512, own = mulberry32(5150), gravel = new Float32Array(N * N), earth = new Float32Array(N * N), tone = new Float32Array(N * N).fill(0.3), spot = new Float32Array(N * N).fill(0.5);
  // The grain has half as many points a side: those between are the mean of their neighbours. Taken twice over instead, it
  // would be flat, step, flat, step, and the slopes below would show as a weave.
  const fine = new Float32Array(N * N);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const x0 = x >> 1, y0 = (y >> 1) * 256, x1 = x + 1 >> 1 & 255, y1 = (y + 1 >> 1 & 255) * 256, f = fine[i] = (grain[x0 + y0] + grain[x1 + y0] + grain[x0 + y1] + grain[x1 + y1]) / 4;
    gravel[i] = f * 1.6; earth[i] = f * 1.1;
  }
  // A stone is a low dome; where two overlap, the higher shows.
  const stone = (height, shade, r, light) => {
    const cx = own() * N, cy = own() * N, long = 0.7 + own() * 0.3, turn = own() * 3.1416, c = Math.cos(turn), s = Math.sin(turn), R = Math.ceil(r);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const u = (x * c + y * s) / r, v = (y * c - x * s) / (r * long), d = u * u + v * v;
      if (d >= 1) continue;
      const i = (Math.floor(cy + y) & N - 1) * N + (Math.floor(cx + x) & N - 1), h = 0.6 + r * 0.42 * Math.sqrt(1 - d);
      if (h > height[i]) { height[i] = h; shade[i] = light * (0.72 + 0.28 * Math.sqrt(1 - d)); }
    }
  };
  for (let n = 0; n < 5800; n++) stone(gravel, tone, 1.8 + own() * own() * own() * 7, 0.4 + own() * 0.6);
  for (let n = 0; n < 260; n++) stone(earth, spot, 1.6 + own() * own() * 5, 0.55 + own() * 0.45);
  const board = document.createElement('canvas'), ctx = board.getContext('2d', { willReadFrequently: true });      // painted by the processor: fetching it back from the graphics card takes longer than painting it
  board.width = board.height = N;
  {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, N, N); ctx.lineCap = 'round';
    const everywhere = (x, y, reach, draw) => { for (const ox of x < reach ? [0, N] : x > N - reach ? [0, -N] : [0]) for (const oy of y < reach ? [0, N] : y > N - reach ? [0, -N] : [0]) draw(x + ox, y + oy); };
    for (let n = 0; n < 900; n++) {
      const a = own() * 6.283, len = 8 + own() * 22, v = Math.round(90 + own() * 150);
      ctx.strokeStyle = `rgb(${v},${v},${v})`; ctx.lineWidth = 1.1 + own() * 1.2;
      everywhere(own() * N, own() * N, 32, (x, y) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke(); });
    }
    for (let n = 0; n < 300; n++) {
      const a = own() * 6.283, long = 5.5 + own() * 5, wide = long * (0.42 + own() * 0.25), v = Math.round(80 + own() * 170), w = Math.round(v * 0.72);
      everywhere(own() * N, own() * N, 14, (x, y) => {      // one half of a leaf catches less light than the other
        ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.beginPath(); ctx.ellipse(x, y, long, wide, a, 0, 6.283); ctx.fill();
        ctx.fillStyle = `rgb(${w},${w},${w})`; ctx.beginPath(); ctx.ellipse(x, y, long, wide, a, 0, 3.1416); ctx.fill();
      });
    }
  }
  const litter = ctx.getImageData(0, 0, N, N).data;
  const cloud = rock;                              // the mottle of the rock serves here too
  let lo = 1, hi = 0;
  for (const v of cloud) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const surface = new Uint8ClampedArray(N * N * 4), bumps = new Uint8ClampedArray(N * N * 4), spread = 1.3 * 255 / (hi - lo);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const o = i * 4, half = (x >> 1) + 256 * (y >> 1), f = (fine[i] - 0.5) * 255, e = y * N + (x + 1 & N - 1), s = (y + 1 & N - 1) * N + x;
    surface[o] = tone[i] * 255 + f * 0.25; surface[o + 1] = spot[i] * 255 + f * 0.8; surface[o + 2] = litter[o]; surface[o + 3] = (cloud[half] - lo) * spread - 38;
    bumps[o] = 128 + (gravel[i] - gravel[e]) * 70; bumps[o + 1] = 128 + (gravel[i] - gravel[s]) * 70;
    bumps[o + 2] = 128 + (earth[i] - earth[e]) * 102; bumps[o + 3] = 128 + (earth[i] - earth[s]) * 102;
  }
  return [surface, bumps].map(data => {
    const t = new THREE.DataTexture(new Uint8Array(data.buffer), N, N);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = Math.min(8, maxAniso); t.needsUpdate = true;
    return t;
  });
})();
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
export const receiverSkin = ({ salt, body, cap, bare, panel, ink, label, print, tracer, name, kind, hammered, knob, toggle, socket, lamp, sweep }) => finish(makeCanvas(SKIN_SIZE, (ctx, size) => {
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
      ctx.fillRect(x, 14, 3, 56); text(kind, x + 14, 29, 20); text('80 m  3.5 MHz', x + 14, 58, 20);
    });
    ctx.fillStyle = '#b3201f'; ctx.fillRect(64, 116, w - 128, 34);
    ctx.fillStyle = '#efe9dc'; text('SENSE', 78, 134, 26); text('LOUD SIDE', 200, 134, 20);
    wear(w, h, 110, 20);
  });
  within(SKIN.left, (w, h) => {
    painted(w, h);
    foil(112, 34, 480, 112, () => {
      text(name, 20, 46, 62); text(kind, 460, 31, 20, 'right'); text('80 m  3.5 MHz', 460, 60, 20, 'right');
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
    for (let i = 0; i <= 16; i++) {                  // the gain scale: a line for every 4 dB, the longest at the ends and at 0 dB
      const a = sweep * (1 - i / 8), long = i % 16 === 0 || i === 10, sx = -Math.sin(a), sy = -Math.cos(a), out = long ? 1.4 : i % 2 ? 1.21 : 1.29;
      ctx.lineWidth = long ? 6.5 : 3.5;
      ctx.beginPath(); ctx.moveTo(kx + sx * kr * 1.1, ky + sy * kr * 1.1); ctx.lineTo(kx + sx * kr * out, ky + sy * kr * out); ctx.stroke();
    }
    ctx.fillStyle = ink;
    text('GAIN', kx, h - 25, 21, 'center'); text('–', kx - kr * 1.12, h - 38, 30, 'center'); text('+', kx + kr * 1.12, h - 38, 28, 'center');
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
    text('3.500 – 3.600 MHz', w / 2, 126, 19, 'center'); text('9 V  12 mA', w / 2, 153, 19, 'center');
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

lap('textures');
