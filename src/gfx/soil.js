// The two paintings that are read back, point by point: the soil of the forest and what trails are made of. They take the longest of all
// (a third of a second), and need nothing of the page: soilWorker.js paints them beside it while the course is set (see `paintedBeside` in textures.js).

import { mulberry32 } from '../random.js';

// Painted by the processor: fetching it back from the graphics card takes longer than painting it. The same points come out in a worker as on the page.
const board = N => {
  const canvas = typeof document === 'undefined' ? new OffscreenCanvas(N, N) : document.createElement('canvas');
  canvas.width = canvas.height = N;
  return canvas.getContext('2d', { willReadFrequently: true });
};

// ── the soil of the forest seen from close by, 2 m to a side: two grounds in one texture, each a
// lightness that multiplies the ground's colour (128 leaves it as it is) and a warmth (0 grey, 255 rust).
// red, green   under conifers: needles over dark crumbs of earth, with bits of twig and flakes of bark
// blue, alpha  under beech and oak: whole and broken leaves, with stalks and crumbs between them
// Every piece has its own thin shadow, so it needs hardly any bump. Drawn from a random source of its own. ──
export function paintSoil() {
  const N = 1024, own = mulberry32(6021);
  let nth = 0;
  const spot = () => { nth++; return [(nth * 0.7548776662 + own() * 0.02) % 1 * N, (nth * 0.569840291 + own() * 0.02) % 1 * N]; };      // spread evenly: no thick and thin places that would show the repeat
  const layer = paint => {
    const ctx = board(N);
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
  return new Uint8Array(both.buffer);
}

// ── what trails are made of, seen from above, 2.4 m to a side: four grey pictures in one texture.
// red    gravel: stones of all sizes, packed together
// green  trodden earth: fine and smooth, with a small stone here and there
// blue   what has fallen or lies flat on it: leaves, needles and stalks, and nothing (0) between them
// alpha  a soft mottle that uses the whole range from 0 to 1, for edges and patches
// `trailBumps` has the slopes of the first two: gravel in red and green, earth in blue and alpha. ──
export function paintTrails(grain, rock) {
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
  const ctx = board(N);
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
  return [surface, bumps].map(data => new Uint8Array(data.buffer));
}
