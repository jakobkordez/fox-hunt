// The land on the horizon (horizon.js), as numbers: three ranges of hills all round, each a real piece of ground with ridges and valleys, seen from its middle and lit
// by the sun of the game. It takes a tenth of a second or two, so farLandWorker.js makes it beside the page: it may import nothing that touches the page.
import { mulberry32 } from '../random.js';

const TAU = 2 * Math.PI, COLS = 2048;            // directions, all round: 2.4 pixels each in the middle of a picture 1080 pixels high
export const DIRECTIONS = COLS, SECTORS = 32;    // SECTORS: pieces of the circle, so that only those in view need be drawn
const along = (r, rows) => { const v = r / rows; return 0.78 * v + 0.22 * v * v * v; };      // how deep in its range each row lies: closer together in front, for what lies behind the crest is hardly seen
const THIN = 0.55, FOOT = 0.72;                  // how thick the mist on the low ridges and hills may get (1: nothing is seen through it), and at the foot of the first of them, where the real ground ends (`SINKS` in landMaterials.js: as thick there, or the join shows as white patches)
const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, ease = v => (v = clamp(v)) * v * (3 - 2 * v);

/** How a range is made and what it looks like; all lengths in metres.
 *  near, deep   where it begins and how deep it is; rows: of points, one behind the other
 *  wears        how often it is worn down, at each fineness: the last is all the directions, the one before it half of them, and so on; rough: what is strewn over it before each
 *  steep, high  the steepest its slopes get, as a grade, and how much water they stand before it wears them flatter (more: a higher range)
 *  wave, low    how many massifs there are round the circle, and how much of the full height is left between them
 *  crest        how far back in the range its main crest lies (0 to 1)
 *  eye          how high above the foot of the range you stand; trees: how tall they are (0: bare rock at the top)
 *  smooth       how often it is softened at the end, for the round forms of wooded hills
 *  @type {{ kind: 'foot' | 'near' | 'mid' | 'far', near: number, deep: number, rows: number, wears: number[], rough: number[], steep: number, high: number, wave: number, low: number, crest: number, eye: number, trees: number, smooth: number }[]} */
const RANGES = [
  { kind: 'foot', near: 1150, deep: 420, rows: 16, wears: [12, 0], rough: [0, 0], steep: 0.4, high: 0.15, wave: 6.5, low: 0.05, crest: 0.55, eye: 62, trees: 8, smooth: 1 },
  { kind: 'near', near: 1700, deep: 1700, rows: 48, wears: [16, 2, 0], rough: [0, 5, 0], steep: 0.42, high: 0.2, wave: 4.3, low: 0.5, crest: 0.6, eye: 62, trees: 10, smooth: 1 },
  { kind: 'mid', near: 4600, deep: 4000, rows: 56, wears: [16, 3, 0], rough: [0, 14, 0], steep: 0.56, high: 0.45, wave: 3.1, low: 0.4, crest: 0.6, eye: 90, trees: 14, smooth: 1 },
  { kind: 'far', near: 8900, deep: 7000, rows: 96, wears: [16, 4, 2, 0], rough: [0, 130, 70, 18], steep: 1.1, high: 0.78, wave: 2.6, low: 0.46, crest: 0.62, eye: 100, trees: 0, smooth: 0 },
];

/** `haze`: its colour in each of the DIRECTIONS, linear. What comes back is a mesh round the camera, a unit away: `colour` has the haze and the light in it, and how much of it is sunlight in its
 *  fourth number; from `starts[a]` to `starts[b]` in `index` are the faces of the sectors a to b - 1, where b may be up to 2 * SECTORS.
 *  @param {{ seed: number, sun: number[], haze: Float32Array }} from */
export function makeFarLand({ seed, sun, haze }) {
  const rnd = mulberry32(seed ^ 0x40f12e), T = 1024, table = new Float32Array(T * 2);
  for (let i = 0; i < T; i++) table[i] = table[i + T] = rnd();
  const at = (x, z) => table[(x * 57 + z * 131 & T - 1) + (x * 13 + z * 7 & 255)];
  const noise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z); let fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = at(ix, iz), b = at(ix + 1, iz), c = at(ix, iz + 1), d = at(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const cosA = new Float32Array(COLS), sinA = new Float32Array(COLS);
  for (let c = 0; c < COLS; c++) { cosA[c] = Math.cos(c / COLS * TAU); sinA[c] = Math.sin(c / COLS * TAU); }

  // ── the ground ──
  // Wears the land down, once: finds the way the water takes from every point and how much of it comes by, and gives each point the height at which running water and the rising of the
  // land are even: steep where little runs, gentle along the large streams. A few rounds of it leave ridges that branch, with a valley between any two. (The points are taken from
  // the lowest up, by `bins` of height; what is met first from below drains that way. So no hollow is left without a way out.) The first and the last row are the foot of the range.
  const BINS = 4096, first = new Int32Array(BINS);
  function wear(h, cols, rows, dx, gaps, rise, steep, high, room) {
    const n = cols * rows, { next, to, order, water } = room, slant = gaps.map(dz => Math.hypot(dx, dz));
    let top = 1, count = 0;
    for (let i = 0; i < n; i++) if (h[i] > top) top = h[i];
    const k = (BINS - 1) / top;
    first.fill(-1); to.fill(-1, 0, n);
    for (let r = 0; r < rows; r++) water.fill(dx * gaps[r] * 1e-6, r * cols, (r + 1) * cols);
    for (let c = 0; c < cols; c++) for (let i = c; i < n; i += n - cols) { to[i] = i; next[i] = first[0]; first[0] = i; }
    for (let bin = 0; bin < BINS; bin++) for (let i; (i = first[bin]) >= 0;) {
      first[bin] = next[i]; order[count++] = i;
      const c = i % cols, l = c ? -1 : cols - 1, g = c < cols - 1 ? 1 : 1 - cols, r0 = i >= cols ? -cols : 0, r1 = i < n - cols ? cols : 0;
      for (let r = r0; r <= r1; r += cols) for (let q = 0; q < 3; q++) {
        const j = i + r + (q ? q === 1 ? l : g : 0);
        if (to[j] >= 0) continue;
        let b = h[j] * k | 0; if (b < bin) b = bin;
        to[j] = i; next[j] = first[b]; first[b] = j;
      }
    }
    for (let q = n - 1; q >= 0; q--) { const i = order[q], j = to[i]; if (j !== i) water[j] += water[i]; }
    for (let q = 0; q < n; q++) {
      const i = order[q], j = to[i], off = i > j ? i - j : j - i;
      if (!off) { h[i] = 0; continue; }
      const r = i / cols | 0, s = j / cols | 0, far = r === s ? dx : (off === cols ? gaps : slant)[r < s ? r : s];
      h[i] = h[j] + far * steep[i] * Math.min(1, high * rise[i] / Math.sqrt(water[i]));
    }
  }
  // Twice as many columns, and rows too if `both`
  function finer(h, cols, rows, both, rough) {
    const C = cols * 2, W = both ? rows * 2 : rows, out = new Float32Array(C * W);
    for (let r = 0; r < W; r++) {
      const a = both ? r >> 1 : r, A = a * cols, B = both && r & 1 && a < rows - 1 ? A + cols : A, o = r * C;
      for (let c = 0; c < cols; c++) {
        const d = c < cols - 1 ? c + 1 : 0, p = (h[A + c] + h[B + c]) / 2, q = (h[A + d] + h[B + d]) / 2;
        out[o + 2 * c] = p; out[o + 2 * c + 1] = (p + q) / 2;
      }
    }
    if (rough) for (let i = 0; i < out.length; i++) out[i] += rough * (rnd() - 0.5) * Math.min(1, out[i] / 100);
    return out;
  }
  // Each point the mean of those round it
  function soften(h, cols, rows) {
    const out = new Float32Array(h.length);
    for (let r = 0; r < rows; r++) {
      const m = r * cols, u = r ? m - cols : m, d = r < rows - 1 ? m + cols : m;
      for (let c = 0; c < cols; c++) {
        const l = c ? c - 1 : cols - 1, g = c < cols - 1 ? c + 1 : 0;
        out[m + c] = 0.25 * h[m + c] + 0.125 * (h[u + c] + h[d + c] + h[m + l] + h[m + g]) + 0.0625 * (h[u + l] + h[u + g] + h[d + l] + h[d + g]);
      }
    }
    return out;
  }
  // The heights of a range, from a rough heap at an eighth or a quarter of the columns to the whole
  function raise({ near, deep, rows, wears, rough, steep, high, wave, low, crest, smooth }, nth) {
    const last = wears.length - 1;
    let cols = COLS >> last, W = rows >> Math.max(last - 1, 0), h = new Float32Array(cols * W);
    const salt = 31.7 * (nth + 1), round = (f, k, turn) => noise(Math.cos(turn) * f + salt * k, Math.sin(turn) * f + salt + k);      // noise read round a circle joins up with itself
    for (let i = 0; i < h.length; i++) h[i] = 60 * rnd() + 400 * Math.min(i / cols | 0, W - 1 - (i / cols | 0)) / W;
    const n = COLS * rows, room = { next: new Int32Array(n), to: new Int32Array(n), order: new Int32Array(n), water: new Float32Array(n) };
    wears.forEach((times, step) => {
      if (step) { const both = last > 1 && step < last; h = finer(h, cols, W, both, rough[step]); cols *= 2; if (both) W *= 2; }
      if (!times) return;
      const rise = new Float32Array(h.length), most = new Float32Array(h.length), dx = TAU * (near + deep / 2) / cols;
      const gaps = Array.from({ length: W }, (_, r) => deep * (along(r + 1, W) - along(r, W)));
      for (let c = 0; c < cols; c++) {
        const turn = c / cols * TAU, x = Math.cos(turn), z = Math.sin(turn), top = crest + 0.36 * (round(wave * 2.2, 3, turn) - 0.5);
        const massif = low + (1 - low) * ease(1.9 * (0.6 * round(wave, 1, turn) + 0.4 * round(wave * 2.7, 2, turn)) - 0.45);
        for (let r = 0; r < W; r++) {
          const v = along(r, W), i = r * cols + c, d = (near + v * deep) / (deep * 0.21);
          const hard = 0.65 * noise(x * d + 50 * nth + 200, z * d + 200) + 0.35 * noise(x * d * 3.1 + 90, z * d * 3.1 + 90);       // harder rock stands higher and steeper
          rise[i] = massif * ease(1.6 * (v < top ? v / top : (1 - v) / (1 - top))) * (0.45 + 1.1 * hard);
          most[i] = steep * (0.3 + 0.7 * massif) * (0.5 + 0.62 * hard + 0.36 * rnd());
        }
      }
      for (let q = 0; q < times; q++) wear(h, cols, W, dx, gaps, rise, most, high, room);
    });
    for (let q = 0; q < smooth; q++) h = soften(h, cols, W);
    // no needles: nothing stands more than 120 m over what is three columns beside it
    if (!smooth) for (let r = 0, i = 0; r < W; r++) for (let c = 0; c < cols; c++, i++) h[i] = Math.min(h[i], (h[r * cols + (c + 3 & cols - 1)] + h[r * cols + (c - 3 & cols - 1)]) / 2 + 120);
    return { h, water: room.water };
  }

  // ── what is seen of it, and its light ──
  // From near to far, `cover` is how high all in front of it stands in each direction: what does not rise above that is left out, all but a rim (`RIM`, or pinholes show between two ranges).
  const RIM = 0.002, cover = new Float32Array(COLS).fill(-1), most = RANGES.reduce((sum, { rows }) => sum + rows, 0) * COLS, made = [];
  const position = new Float32Array(most * 3), colour = new Uint16Array(most * 4), climb = sun[1] / Math.hypot(sun[0], sun[2]);
  const shade = [150, 320, 650, 1200, 2000];     // metres towards the sun at which something may stand in its way
  let corners = 0, faces = 0;
  RANGES.forEach((range, nth) => {
    const { kind, near, deep, rows, eye, trees } = range, { h, water } = raise(range, nth), n = COLS * rows, away = Array.from({ length: rows }, (_, r) => near + deep * along(r, rows));
    const up = new Uint8Array(n), need = new Uint8Array(n), shown = new Uint8Array(n), number = new Int32Array(n), tan = new Float32Array(n), grain = new Float32Array(n);
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < COLS; c++, i++) {
      grain[i] = rnd();
      tan[i] = r ? (h[i] - eye + trees * grain[i]) / away[r] : -0.3;            // the first row hangs down, below any land in front
    }
    for (let r = 0, i = 0; r < rows; r++, i += COLS) {
      for (let c = 0; c < COLS; c++) up[i + c] = +(tan[i + c] > Math.min(cover[c], cover[c + 1 & COLS - 1], cover[c - 1 & COLS - 1]) - RIM);
      for (let c = 0; c < COLS; c++) if (tan[i + c] > cover[c]) cover[c] = tan[i + c];
    }
    for (let r = 0, i = 0; r < rows - 1; r++) for (let c = 0; c < COLS; c++, i++) {
      const j = c < COLS - 1 ? i + 1 : i + 1 - COLS;
      if (up[i + COLS] || up[j + COLS]) { shown[i] = need[i] = need[j] = need[i + COLS] = need[j + COLS] = 1; faces += 2; }
    }
    let calm = h;                                // the heights the mist goes by: with every gully in it its edge would be a comb
    if (trees) for (let q = 0; q < 7; q++) calm = soften(calm, COLS, rows);
    for (let r = 0, i = 0; r < rows; r++) {
      const d = away[r], dx = TAU * d / COLS, dz = r < rows - 1 ? away[r + 1] - d : d - away[r - 1], back = r / rows;
      const u = r ? COLS : 0, o = r < rows - 1 ? COLS : 0, u2 = Math.min(r, 2) * COLS, o2 = Math.min(rows - 1 - r, 2) * COLS, span = away[Math.min(r + 1, rows - 1)] - away[Math.max(r - 1, 0)];
      for (let c = 0; c < COLS; c++, i++) {
        if (!need[i]) continue;
        const l = c ? i - 1 : i + COLS - 1, g = c < COLS - 1 ? i + 1 : i + 1 - COLS, l3 = c > 2 ? i - 3 : i + COLS - 3, g3 = c < COLS - 3 ? i + 3 : i + 3 - COLS;
        const here = h[i], above = here - eye, w = grain[i] - 0.5, x = cosA[c], z = sinA[c];

        // the light: the sun by the slope, less what stands in its way, and the sky
        const across = (h[g] - h[l]) / (2 * dx), inward = (h[i + o] - h[i - u]) / span, slope = Math.hypot(across, inward), len = 1 / Math.sqrt(1 + slope * slope);
        const sideways = sun[2] * x - sun[0] * z, onward = sun[0] * x + sun[2] * z, flat = Math.hypot(sideways, onward);
        let light = Math.max(0, (sun[1] - across * sideways - inward * onward) * len);
        if (light > 0) {
          let over = 0;
          for (let q = 0; q < (trees ? 2 : 5); q++) {
            const s = shade[q], rr = r + Math.round(onward / flat * s / dz), cc = c + Math.round(sideways / flat * s / dx) + COLS & COLS - 1;
            if (rr < 0 || rr >= rows) break;
            over = Math.max(over, (h[rr * COLS + cc] - here - s * climb) / (30 + 0.08 * s));
          }
          light *= 1 - clamp(over + 0.25);
        }
        const hollow = ((h[l3] + h[g3] + h[i - u2] + h[i + o2]) / 4 - here) / (2.2 * dx);          // above 0 in a gully, below 0 on a ridge
        const sky = clamp(0.78 - 1.1 * hollow) * (0.55 + 0.45 * len);
        light *= clamp(1 - 1.7 * hollow);

        // what grows there (red, green and blue, linear), and how much haze or mist lies in front of it
        let red, green, blue, veil;
        if (kind === 'far') {                    // wood at the foot, grass over it, then limestone, with snow left in the gullies
          const alt = here / 2000 + 0.16 * (noise(x * d / 900 + 90, z * d / 900 + 7) - 0.5), rock = 0.165 + 0.05 * w + 0.1 * (noise(x * d / 500 + 190, z * d / 500 + here / 120) - 0.5);
          const wood = ease((0.6 - alt + 0.06 * w - 0.25 * (slope - 0.7) - 0.3 * hollow) / 0.14), grass = 0.75 * ease((0.85 - alt + 0.1 * w - 0.55 * (slope - 0.6)) / 0.2);
          const gully = water[r * (COLS >> 1) + (c >> 1)] * 1e6 / (dx * 2 * dz);                    // how many points drain through this one (as last worn: at half the columns)
          const snow = 0.85 * ease((alt - 0.62 + 0.08 * w) / 0.16) * ease((gully - 5) / 9) * (1 - ease((gully - 260) / 260)) * ease((1.35 - slope) / 0.3);
          red = rock; green = rock * 0.97; blue = rock * 0.92;
          red += (0.1 - red) * grass; green += (0.13 - green) * grass; blue += (0.06 - blue) * grass;
          red += (0.035 - red) * wood; green += (0.058 - green) * wood; blue += (0.036 - blue) * wood;
          red += (0.58 - red) * snow; green += (0.6 - green) * snow; blue += (0.64 - blue) * snow;
          veil = 0.28 + 0.1 * back + 0.15 * Math.exp(-Math.max(above, 0) / 300);
        } else {                                 // woods, some of them broadleaved, and meadows where it is not steep
          const meadow = ease((noise(x * d / 420 + 60, z * d / 420 + 60) - 0.18 * w - 0.6 - 0.5 * (slope - 0.2)) / 0.08), leaf = ease((noise(x * d / 260 + 160, z * d / 260 + 9) - 0.35) / 0.3), crown = 1 + 0.55 * w;
          red = (0.035 + 0.035 * leaf) * crown; green = (0.055 + 0.05 * leaf) * crown; blue = (0.028 + 0.012 * leaf) * crown;
          red += (0.15 - red) * meadow; green += (0.18 - green) * meadow; blue += (0.065 - blue) * meadow;
          if (kind === 'mid') veil = 0.21 + 0.1 * back + 0.22 * Math.exp(-Math.max(above, 0) / 120);
          else if (kind === 'foot') veil = 1 - 0.4 * ease((calm[i] - 16) / 34);
          else {                                 // how high the mist lies this way, and how softly it ends
            const lies = ease(0.5 + 2.2 * (noise(x * 4.5 + 23, z * 4.5 + 23) - 0.5)), over = (calm[i] - eye + 34 - 34 * lies - 12 * noise(x * 17 + 40, z * 17 + 40)) / (18 + 26 * lies);
            veil = r < 3 || over < 0 ? 1 : 0.26 + 0.1 * back + 0.64 * Math.exp(-over);
          }
        }
        if (nth < 2) veil = nth ? veil * THIN : Math.max(veil * THIN, FOOT * ease(1 - r / 6));
        if (!r) veil = nth ? 0.8 : FOOT;

        const p = corners * 3, q = corners * 4, clear = 1 - veil, t = c * 3;
        position[p] = x; position[p + 1] = tan[i]; position[p + 2] = z;
        colour[q] = Math.min(1, clear * red * (1.59 * light + 0.26 * sky) + veil * haze[t]) * 65535;
        colour[q + 1] = Math.min(1, clear * green * (1.18 * light + 0.37 * sky) + veil * haze[t + 1]) * 65535;
        colour[q + 2] = Math.min(1, clear * blue * (0.73 * light + 0.58 * sky) + veil * haze[t + 2]) * 65535;
        colour[q + 3] = nth < 2 ? clear * light / (light + 0.25) * 65535 : 0;      // how much of what is seen there is sunlight, which a cloud takes: only near by, for farther off its shade would be a streak
        number[i] = corners++;
      }
    }
    made.push({ rows, shown, number });
  });

  // The faces, one sector of the circle after the other, each from far to near. Then all of it once more, so that any arc is one run of them, also over the place where the circle closes.
  const index = new Uint32Array(faces * 6), starts = [], wide = COLS / SECTORS;
  let k = 0;
  made.reverse();
  for (let s = 0; s < SECTORS; s++) {
    starts.push(k);
    for (const { rows, shown, number } of made) for (let r = rows - 2; r >= 0; r--) for (let c = s * wide; c < (s + 1) * wide; c++) {
      const i = r * COLS + c, j = c < COLS - 1 ? i + 1 : i + 1 - COLS;
      if (!shown[i]) continue;
      const a = number[i], b = number[j], e = number[i + COLS], f = number[j + COLS];
      index[k++] = a; index[k++] = b; index[k++] = e; index[k++] = b; index[k++] = f; index[k++] = e;
    }
  }
  index.copyWithin(k, 0, k);
  for (let s = 0; s <= SECTORS; s++) starts.push(s < SECTORS ? starts[s] + k : 2 * k);
  return { position: position.slice(0, corners * 3), colour: colour.slice(0, corners * 4), index, starts };
}
