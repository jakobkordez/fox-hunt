// The orienteering map: a base painted once for each size it is shown at (vegetation, contours,
// water, trails, buildings, course overprint) and the things drawn over it when they change
// (bearings, and in Arcade your position). The symbols of the "Map symbols" pane are painted here
// too, by the same code from tiny made-up pieces of land. After the finish the result screen shows
// the same map with the way you ran on it (drawRoute).
//
// All of it is lines and shapes in metres, so it is sharp at any size and on any screen. The sizes
// of symbols are in units, `u` pixels each: a 1024th of the big map's width, so a line keeps its
// weight whatever the size of the map, and about twice that on the small map in the corner.

import { CFG, HALF, LAST_KEY, COURSE_COLOR, FOX_COLORS, PENCIL, VHF, formatName, lap } from './config.js';
import {
  GH, GN1, GRID, EXT, vegClass, marshAt, fernNoise, trails, TRAIL_TYPES, streams, fenceLines, boulders, cabins, outbuildings, stands, logStacks, BUILDINGS, foxes, start, finish, beacon, corridors, crossings, pools, circles,
} from './world.js';
import { S, player, bearings } from './state.js';
import { GAP } from './run.js';
import { activeFox, pathsHere } from './receiver.js';
import { restOf } from './quickest.js';
import { NORTH } from './hud.js';
import { tr } from './i18n.js';

export const mapEl = document.getElementById('map');
const mctx = mapEl.getContext('2d');
const BIG_LAND = CFG.worldSize > 1000;
const NORTH_LINES = 100;                             // metres between north lines
const BLACK = '#111', BLUE = '#1f7fd6', BROWN = '#b4632a', PAPER = '#fbf9f0', OPEN = '#ffd678', THICKET = '#9dd08a', FERN = '#80c470';

// The ground's heights every GRID metres, over the map and one point beyond it on each side.
const HN = CFG.worldSize / GRID + 3, heights = new Float32Array(HN * HN);
for (let iz = 0, off = Math.round((EXT - HALF) / GRID) - 1; iz < HN; iz++) heights.set(GH.subarray((iz + off) * GN1 + off, (iz + off) * GN1 + off + HN), iz * HN);

// Metres between contours, one interval for the whole map. The orienteering maps' specification (IARU 23.1; ISOM 2017-2, 2.10) has 5 m,
// whatever the land is like, and that is what every map has here but Sprint's. Sprint's follow the one for sprint maps (ISSprOM 2019-2, 3.2):
// 2.5 m, and 5 m where the land is steep. What decides is how close the lines would lie on the big map: where they are under CLOSEST symbol
// units apart (13.5 are 8.6 pixels in a window of 1366 x 768) on more than a quarter of the land. A quarter, because one steep hillside may be dense, as long as the rest is open.
// Of the seeds 1 to 300, 45 Sprint courses get 5 m.
const CLOSEST = 13.5;
const CONTOUR = (() => {
  if (formatName !== 'sprint') return 5;
  const limit = 2.5 / (CLOSEST * CFG.worldSize / 1024), to = HN - 2;     // the slope on which the lines lie just that close
  let steep = 0;
  for (let iz = 1; iz < to; iz++) for (let i = iz * HN + 1, end = iz * HN + to; i < end; i++) {
    const a = heights[i], b = heights[i + 1], c = heights[i + HN], d = heights[i + HN + 1], x = (b - a + d - c) / 2 / GRID, z = (c - a + d - b) / 2 / GRID;
    if (x * x + z * z > limit * limit) steep++;
  }
  return steep > (to - 1) ** 2 / 4 ? 5 : 2.5;
})();

export const mapIsLarge = () => mapEl.classList.contains('large');
export function setMapLarge(on) { mapEl.classList.toggle('large', on); drawMap(); }

// How the map lies on its canvas, in pixels of the screen: `m` the paper margin round the big map,
// `k` pixels per metre, `u` pixels per symbol unit, `q` metres per symbol unit, (cx, cy) the middle.
// `size` names all that the rest follows from: zooming the page can change the margin and leave `W` as it was.
// `name` says which map it is: small and large are the race's, result and resultLarge the one after the finish, resultReview the one of its analysis (review.js).
const marginOf = (css, small) => small ? 0 : Math.round(18 + Math.max(0, css - 540) * 0.015);
export function layout(el = mapEl, name = mapIsLarge() ? 'large' : 'small') {
  const small = name === 'small', css = el.clientWidth || 256, dpr = Math.min(devicePixelRatio || 1, 2800 / css), W = Math.round(css * dpr), m = marginOf(css, small) * dpr;
  const k = (W - 2 * m) / CFG.worldSize, u = small ? W * (BIG_LAND ? 0.0015 : 0.0019) : Math.max(W - 2 * m, 570 * dpr) / 1024;
  return { name, W, m, k, u, q: u / k, cx: W / 2, cy: W / 2, small, dpr, size: small ? `${W}` : `${W} ${m} ${dpr}` };
}
const inMetres = (c, v) => c.setTransform(v.k, 0, 0, v.k, v.cx, v.cy);
export const inPixels = c => c.setTransform(1, 0, 0, 1, 0, 0);
export const mapToWorld = e => {
  const r = mapEl.getBoundingClientRect(), v = layout(), perPixel = v.W / r.width;     // the canvas is whole pixels, its box on the page need not be
  const at = p => Math.max(-HALF, Math.min(HALF, (p * perPixel - v.m) / v.k - HALF));  // a click in the margin counts as one on the map's edge
  return { x: at(e.clientX - r.left), z: at(e.clientY - r.top) };
};

// The bearing under a point of the big map, or none: the nearest within 8 pixels of the page, the later one where several start.
export function lineAt(p) {
  const v = layout();
  let best = null, nearest = 8 * v.dpr / v.k;
  for (const b of bearings) {
    const x = p.x - b.x, z = p.z - b.z, sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
    const d = x * sin + z * cos < 0 ? Math.abs(x * cos - z * sin) : Math.hypot(x, z);        // beside the line, or behind its foot
    if (d <= nearest) { nearest = d; best = b; }
  }
  return best;
}

// ───────────────────────── Lines round areas ─────────────────────────
// Marching squares: given the cells of a grid (nx points wide) that a line passes through, which
// points are `inside`, and where between two neighbouring points the line crosses, gives the lines
// as { pts, closed }. The inside is always on the right hand of the direction a line runs in.
function trace(cells, nx, inside, cross) {
  const next = new Map(), ends = new Set();          // from one crossed grid edge to the next. An edge is 2 × its first point, + 1 if it runs down
  for (const a of cells) {
    const b = a + 1, d = a + nx, c = d + 1, on = [inside(a), inside(b), inside(c), inside(d)], edge = [2 * a, 2 * b + 1, 2 * d, 2 * a + 1];
    const turn = on[0] === on[2] && on[1] === on[3] && !inside(a, c) ? -1 : 1;      // two corners in and two out: the middle says how they join
    for (let i = 0; i < 4; i++) if (on[i] && !on[(i + 1) % 4]) {
      let j = i;
      do j = (j + turn + 4) % 4; while (on[j] || !on[(j + 1) % 4]);
      next.set(edge[i], edge[j]); ends.add(edge[j]);
    }
  }
  const lines = [], follow = from => {
    const pts = [];
    let e = from;
    for (let to; (to = next.get(e)) !== undefined; e = to) { next.delete(e); pts.push(cross(e >> 1, (e >> 1) + (e & 1 ? nx : 1))); }
    const closed = e === from;
    if (!closed) pts.push(cross(e >> 1, (e >> 1) + (e & 1 ? nx : 1)));
    lines.push({ pts, closed });
  };
  for (const e of [...next.keys()]) if (!ends.has(e)) follow(e);     // first the lines that start at the grid's border
  for (const e of [...next.keys()]) if (next.has(e)) follow(e);
  return lines;
}
// Adds a line to a path, its corners rounded.
function curve(path, { pts, closed }) {
  const n = pts.length, mid = (p, q) => [(p.x + q.x) / 2, (p.z + q.z) / 2];
  if (closed) path.moveTo(...mid(pts[n - 1], pts[0])); else path.moveTo(pts[0].x, pts[0].z);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) path.quadraticCurveTo(pts[i].x, pts[i].z, ...mid(pts[i], pts[(i + 1) % n]));
  if (closed) path.closePath(); else path.lineTo(pts[n - 1].x, pts[n - 1].z);
}

// The contours of a grid of heights whose first point is at (x0, z0): { level, path, ticks }, the
// ticks being short strokes [x, z, dx, dz] that point downhill. Only the innermost line round
// a hollow (two to four) and round a top (one) has them: from there the lines tell the rest.
function contoursOf(heights, nx, nz, x0, z0, step, every, index) {
  const cells = new Map(), out = [], rings = [];     // rings: the closed lines, each with ticks it may get
  for (let iz = 0; iz + 1 < nz; iz++) for (let ix = 0; ix + 1 < nx; ix++) {
    const i = iz * nx + ix, a = heights[i], b = heights[i + 1], c = heights[i + nx], d = heights[i + nx + 1];
    for (let l = Math.floor(Math.min(a, b, c, d) / every) + 1, top = Math.floor(Math.max(a, b, c, d) / every); l <= top; l++) {
      if (!cells.has(l)) cells.set(l, []);
      cells.get(l).push(i);
    }
  }
  const at = i => ({ x: x0 + i % nx * step, z: z0 + Math.floor(i / nx) * step });
  for (const [l, list] of cells) {
    const level = l * every, path = new Path2D(), ticks = [];
    const inside = (i, j) => j === undefined ? heights[i] >= level : (heights[i] + heights[j] + heights[i + 1] + heights[j - 1]) / 4 >= level;
    for (const line of trace(list, nx, inside, (i, j) => {
      const p = at(i), q = at(j), t = (level - heights[i]) / (heights[j] - heights[i]);
      return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t };
    })) {
      const { pts, closed } = line, n = pts.length;
      let length = 0, area = 0;
      for (let i = closed ? 0 : 1; i < n; i++) { const p = pts[(i + n - 1) % n], q = pts[i]; length += Math.hypot(q.x - p.x, q.z - p.z); area += p.x * q.z - q.x * p.z; }
      if (closed && length < 5 * step) continue;     // a bump of a few steps
      curve(path, line);
      if (!closed) continue;
      const hollow = area < 0, gap = hollow ? length / Math.max(2, Math.min(4, Math.round(length / 60))) : length, own = [];
      for (let i = 1, need = gap / 2; i < n; i++) {
        const p = pts[i - 1], q = pts[i], s = Math.hypot(q.x - p.x, q.z - p.z);
        if ((need -= s) > 0 || !s) continue;
        need += gap;
        const a = pts[Math.max(0, i - 2)], b = pts[Math.min(n - 1, i + 1)], w = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        own.push([(p.x + q.x) / 2, (p.z + q.z) / 2, (b.z - a.z) / w, (a.x - b.x) / w]);      // downhill is on the left hand
      }
      const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
      rings.push({ l, hollow, own, ticks, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
    }
    out.push({ level: l, index: l % index === 0, path, ticks });
  }
  const holds = (a, b) => b.hollow === a.hollow && b.l === a.l + (a.hollow ? -1 : 1) && b.x0 >= a.x0 && b.x1 <= a.x1 && b.z0 >= a.z0 && b.z1 <= a.z1;
  for (const a of rings) if (!rings.some(b => holds(a, b))) a.ticks.push(...a.own);
  return out;
}

// ───────────────────────── What is on the map ─────────────────────────
// The land's areas and contours as paths, worked out once. Vegetation is asked for on a grid, and
// where its edge crosses the grid is then felt out to a few centimetres.
let land = null;
function survey() {
  const step = BIG_LAND ? 4 : 2.5, n = CFG.worldSize / step + 3, x0 = -HALF - step;     // one point beyond the map on each side, where nothing grows: every line closes there, out of sight
  const kind = new Uint8Array(n * n), at = i => [x0 + i % n * step, x0 + Math.floor(i / n) * step];
  const MARSH = 4, FERNS = 8, what = (x, z) => { const veg = vegClass(x, z), marsh = marshAt(x, z); return veg | (marsh ? MARSH : 0) | (veg === 1 && !marsh && fernNoise(x, z) ? FERNS : 0); };
  for (let iz = 1; iz < n - 1; iz++) for (let ix = 1; ix < n - 1; ix++) kind[iz * n + ix] = what(x0 + ix * step, x0 + iz * step);
  for (let i = 0; i < n; i++) kind[i] = kind[(n - 1) * n + i] = kind[i * n] = kind[i * n + n - 1] = 1;
  const area = has => {
    const cells = [], path = new Path2D();
    for (let iz = 0; iz + 1 < n; iz++) for (let ix = 0; ix + 1 < n; ix++) {
      const i = iz * n + ix, a = has(kind[i]);
      if (has(kind[i + 1]) !== a || has(kind[i + n]) !== a || has(kind[i + n + 1]) !== a) cells.push(i);
    }
    const inside = (i, j) => { if (j === undefined) return has(kind[i]); const [x, z] = at(i); return has(what(x + step / 2, z + step / 2)); };
    for (const line of trace(cells, n, inside, (i, j) => {
      let [ax, az] = at(i), [bx, bz] = at(j);
      const first = has(kind[i]);
      for (let s = 0; s < 5; s++) { const mx = (ax + bx) / 2, mz = (az + bz) / 2; if (has(what(mx, mz)) === first) { ax = mx; az = mz; } else { bx = mx; bz = mz; } }
      return { x: (ax + bx) / 2, z: (az + bz) / 2 };
    })) curve(path, line);
    return path;
  };
  return {
    open: area(k => (k & 3) === 0), thicket: area(k => (k & 3) === 2), ferns: area(k => (k & FERNS) > 0), marsh: area(k => (k & MARSH) > 0),
    contours: contoursOf(heights, HN, HN, -HALF - GRID, -HALF - GRID, GRID, CONTOUR, 5),
    trails, streams, pools, crossings, fences: fenceLines, boulders, cabins, outbuildings, stands, logStacks, corridors, start, finish, beacon, circles,
  };
}

// Paints a piece of land `f` (what survey() gives, or any part of it) with the middle of the
// canvas at (0, 0).
function paintLand(c, v, f) {
  const { q, small } = v, R = Math.max(v.cx, v.cy) / v.k + 5;
  const line = pts => { c.beginPath(); for (const p of pts) c.lineTo(p.x, p.z); c.stroke(); };
  const stroke = (color, width) => { c.strokeStyle = color; c.lineWidth = width * q; };
  const hatched = (path, color, width, gap, down) => {                // an area filled with stripes
    c.save(); c.clip(path); stroke(color, width); c.beginPath();
    for (let s = -Math.ceil(R / (gap * q)) * gap * q; s < R; s += gap * q) if (down) { c.moveTo(s, -R); c.lineTo(s, R); } else { c.moveTo(-R, s); c.lineTo(R, s); }
    c.stroke(); c.restore();
  };
  inPixels(c); c.fillStyle = PAPER; c.fillRect(0, 0, 2 * v.cx, 2 * v.cy);
  inMetres(c, v);
  c.lineJoin = c.lineCap = 'round';
  if (f.open) { c.fillStyle = OPEN; c.fill(f.open); }
  if (f.thicket) { c.fillStyle = THICKET; c.fill(f.thicket); }
  if (f.ferns) hatched(f.ferns, FERN, 2, 8, true);
  if (f.marsh) hatched(f.marsh, BLUE, 1.9, 6.5, false);
  // A symbol does not get smaller below a certain size of the map (layout()), but the space between contours does: on the larger land they then get
  // thinner with it, or a steep hillside would be one brown patch.
  const fine = small || !BIG_LAND || !v.W ? 1 : Math.min(1, (v.W - 2 * v.m) / (1024 * v.u));
  for (const { level, index, path, ticks } of f.contours ?? []) {
    if (small && level % 2) continue;
    stroke(BROWN, (index && !small ? 3 : 1.6) * fine);
    c.stroke(path);
    if (small) continue;
    c.lineWidth = 1.8 * q; c.beginPath();
    for (const [x, z, dx, dz] of ticks) { c.moveTo(x, z); c.lineTo(x + dx * 8 * q, z + dz * 8 * q); }
    c.stroke();
  }
  stroke(BLUE, 3.4);
  f.streams?.forEach(line);
  c.fillStyle = BLUE;                                                 // marsh pools: small open water
  for (const p of f.pools ?? []) { c.beginPath(); c.ellipse(p.x, p.z, Math.max(2.4 * q, p.rx), Math.max(2 * q, p.rz), Math.atan2(p.sin, p.cos), 0, 7); c.fill(); }
  c.lineCap = 'butt';
  if (f.north && !small) {
    stroke('rgba(40,90,200,.45)', 1.4); c.beginPath();
    for (let x = -Math.floor(HALF / NORTH_LINES) * NORTH_LINES; x <= HALF; x += NORTH_LINES) { c.moveTo(x, -HALF); c.lineTo(x, HALF); }
    c.stroke();
  }
  // Trails: a road has an edge on both sides, a path is dashed, a small path dotted. The dashes are
  // stretched a little so that every trail starts and ends with one: that is how junctions show.
  const drawTrail = ({ pts, type }) => {
    const [dash, gap] = type.dash;
    if (dash) {
      let length = 0;
      for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const fit = length / (Math.max(1, Math.round((length / q + gap) / (dash + gap))) * (dash + gap) - gap);
      c.setLineDash([dash * fit, gap * fit]);
    }
    stroke(BLACK, type.line); line(pts); c.setLineDash([]);
  };
  const roads = (f.trails ?? []).filter(t => t.type.name === 'road');
  for (const t of f.trails ?? []) if (t.type.name !== 'road') drawTrail(t);
  c.lineCap = 'round';
  for (const t of roads) { stroke(BLACK, 7); line(t.pts); }
  for (const t of roads) { stroke('#e3b98a', 3); line(t.pts); }
  c.lineCap = 'butt';
  // Where a stream goes under a trail the trail is drawn over it, as above. At a ford the water
  // is drawn over the trail: there you get wet feet. A drain under a road gets the two small
  // strokes of a culvert, one on each side of the road.
  for (const { x, z, kind, dir: [dx, dz], along: [ax, az] } of f.crossings ?? []) {
    if (kind === 'ford') { stroke(BLUE, 3.4); line([{ x: x - dx * 7 * q, z: z - dz * 7 * q }, { x: x + dx * 7 * q, z: z + dz * 7 * q }]); }
    else if (kind === 'pipe' && !small) {
      stroke(BLACK, 2);
      for (const side of [-6.5 * q, 6.5 * q]) line([-5 * q, 5 * q].map(s => ({ x: x - az * side + ax * s, z: z + ax * side + az * s })));
    }
  }
  // A building is drawn larger than it is, as on real maps, and what belongs to it moves out by as
  // much, so that the group keeps its shape.
  const grow = Math.max(1, 15 * q / 7.5), home = p => f.cabins?.find(o => o.yard && Math.hypot(p.x - o.x, p.z - o.z) < 16), out = (p, o) => ({ x: o.x + (p.x - o.x) * grow, z: o.z + (p.z - o.z) * grow });
  for (const run of f.fences ?? []) {                                 // fences: a line with ticks on one side
    const o = home(run[run.length >> 1]);
    if (o && grow > 2) continue;                                      // no room for a yard at this scale
    const pts = o ? run.map(p => out(p, o)) : run, every = Math.max(10, Math.round(13 * q));
    stroke(BLACK, 1.8); line(pts);
    for (let i = Math.min(5, pts.length >> 1); i < pts.length - 1; i += every) {
      const p = pts[i], w = Math.hypot(pts[i + 1].x - p.x, pts[i + 1].z - p.z), tx = (pts[i + 1].x - p.x) / w * q, tz = (pts[i + 1].z - p.z) / w * q;
      line([p, { x: p.x - tz * 7 + tx * 3, z: p.z + tx * 7 + tz * 3 }]);
    }
  }
  const box = (p, w, h, x = -w / 2, y = -h / 2) => { c.save(); c.translate(p.x, p.z); c.rotate(-p.rot); c.fillRect(x, y, w, h); if (OPEN_SIDED.includes(p.kind)) c.strokeRect(x, y, w, h); c.restore(); };
  for (const b of f.cabins ?? []) {                                   // the open-sided barn and the hayrack are grey with a black outline
    const { w, d, walls } = BUILDINGS[b.kind], deep = b.kind === 'lodge' ? d + 2 : d;
    if (b.kind === 'ruin') { ruinMark(c, v, b, w * grow, d * grow); continue; }
    if (b.kind === 'tower') { towerMark(c, v, b); continue; }
    c.fillStyle = OPEN_SIDED.includes(b.kind) ? '#b9b9b9' : BLACK; stroke(BLACK, 1.8);
    if (b.kind === 'church') {                                        // the nave with the bell tower before it: one shape, or light seams would show between its parts
      c.save(); c.translate(b.x, b.z); c.rotate(-b.rot); c.beginPath();
      for (const [x, z, bw, bd] of walls) c.rect((x - bw / 2) * grow, (z - bd / 2) * grow, bw * grow, bd * grow);
      c.fill(); c.restore();
    }
    else if (b.kind === 'beehouse') box(b, Math.max(w * grow, 5 * q), Math.max(d * grow, 5 * q));      // no smaller than an outhouse
    else box(b, w * grow, deep * grow, -w / 2 * grow, -d / 2 * grow);
  }
  c.fillStyle = BLACK;
  if (!small) for (const o of f.outbuildings ?? []) if (o.kind !== 'woodpile') box({ ...o, ...out(o, f.cabins[o.home]) }, (o.kind === 'woodshed' ? 8 : 5) * q, 5 * q);
  for (const s of f.boulders ?? []) { c.beginPath(); c.arc(s.x, s.z, (s.r > 1.7 ? 5.2 : 3.6) * q, 0, 7); c.fill(); }
  stroke(BLACK, 2.8);
  for (const { x, z } of f.stands ?? []) { const r = 6.5 * q; c.beginPath(); c.moveTo(x - r, z - r); c.lineTo(x + r, z - r); c.moveTo(x, z - r); c.lineTo(x, z + r); c.stroke(); }        // hunting stand: a T
  for (const { x, z } of f.logStacks ?? []) { const r = 4.6 * q; c.beginPath(); c.moveTo(x - r, z - r); c.lineTo(x + r, z + r); c.moveTo(x + r, z - r); c.lineTo(x - r, z + r); c.stroke(); }     // log stack: a cross
  // The course is printed over the map (IARU 23.3): the start's triangle, the finish corridor as one dashed line, the beacon's circle and
  // the finish's two. The start corridor has no symbol in 23.3; it is a taped way that has to be followed too, which is what the orienteering
  // maps' "marked route" means (705 in 23.3, 707 in ISOM 2017-2), so it has the same line. That goes over the trail it follows, as ISOM prints it, a
  // little wider than the trail is drawn, which shows in the gaps; the other marks are see-through. It runs from mark to mark, in two dashes at least. Where the finish's outer circle leaves no
  // room for them (on the larger land) it goes on to the inner one, and on that land's small map, where the marks touch, there is no line.
  const near = (p, m, r) => m && Math.hypot(p.x - m.x, p.z - m.z) < r * q;
  const inStart = p => f.start && Math.max(p.z - f.start.z, Math.abs(p.x - f.start.x) * 0.866 - (p.z - f.start.z) / 2) < 12.5 * q;       // in the triangle, or close to it
  for (const { pts } of f.corridors ?? []) {
    let free, length;
    for (const ring of [19, 12]) {
      free = pts.filter(p => !inStart(p) && !near(p, f.beacon, 14) && !near(p, f.finish, ring)); length = 0;
      for (let i = 1; i < free.length; i++) length += Math.hypot(free[i].x - free[i - 1].x, free[i].z - free[i - 1].z);
      if (length > 14 * q) break;
    }
    if (length < 6 * q) continue;
    const gap = Math.min(5.5 * q, length / 4), n = Math.max(2, Math.round((length + gap) / (11 * q + gap)));
    stroke(COURSE_COLOR, 4.8); c.setLineDash([(length + gap) / n - gap, gap]); line(free); c.setLineDash([]);
  }
  c.globalCompositeOperation = 'darken';
  courseMarks(c, v, f);
  c.globalCompositeOperation = 'source-over';
  if (f.beacon) beaconMark(c, v, f);
  circleNumbers(c, v, f);
}
// The ruin and the lookout tower have the orienteering maps' own symbols, 523 and 524 of ISOM 2017-2 (the edition of January 2019, read as the Italian federation has it: www.fiso.it/_files/f_media/2022/01/25011.pdf, page 33).
// A millimetre there is 13 units here, as the hunting stand's T (525, 1 mm across) has it, and its lines of 0.16 mm are as wide as that one's.
const OPEN_SIDED = ['barn', 'hayrack'], MM = 13;
// 523: "The ground plan of a ruin is shown to scale", 0.8 x 0.8 mm at the least by its outer edges, in dashes of 0.5 mm with 0.25 mm between them; one too small to draw to scale
// "may be represented using a solid line", as on the small map. The dashes are fitted so that one goes round each corner.
function ruinMark(c, { q, small }, p, w, d) {
  const line = 2.8 * q, W = Math.max(w, 0.8 * MM * q) - line, D = Math.max(d, 0.8 * MM * q) - line;
  c.save(); c.translate(p.x, p.z); c.rotate(-p.rot);
  c.strokeStyle = BLACK; c.lineWidth = line; c.lineJoin = 'miter';
  c.beginPath();
  if (small) c.rect(-W / 2, -D / 2, W, D);
  else for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {       // four corners, with a gap in the middle of each side
    const gap = 0.25 * MM * q / 2;
    c.moveTo(sx * gap, sz * D / 2); c.lineTo(sx * W / 2, sz * D / 2); c.lineTo(sx * W / 2, sz * gap);
  }
  c.stroke(); c.restore();
}
// 524: a disc 0.8 mm across with a cross 1.4 mm wide over it, upright whichever way the tower stands ("orientated to north").
function towerMark(c, { q }, { x, z }) {
  const r = 0.4 * MM * q, arm = 0.7 * MM * q;
  c.fillStyle = c.strokeStyle = BLACK; c.lineWidth = 2.4 * q;
  c.beginPath(); c.arc(x, z, r, 0, 7); c.fill();
  c.beginPath(); c.moveTo(x - arm, z); c.lineTo(x + arm, z); c.moveTo(x, z - arm); c.lineTo(x, z + arm); c.stroke();
}
// Foxoring's circles, one for each fox, are printed on every map in both modes: as large as the rules have them, in metres on the ground, and with
// the fox's number, as an orienteering control has its own, on the side towards the middle of the map.
function circleMarks(c, v, f) {
  for (const { x, z, r } of f.circles ?? []) { c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke(); }
}
function circleNumbers(c, v, f) {
  if (v.name?.startsWith('result')) return;            // there each fox has its number beside its place
  f.circles?.forEach(({ x, z, r, number }, i) => { const d = (r + 13 * v.q) * Math.SQRT1_2; label(c, v, String(number ?? i + 1), x + (x > 0 ? -d : d), z + (z > 0 ? -d : d), 26, COURSE_COLOR); });
}
function courseMarks(c, { q }, f) {
  c.strokeStyle = COURSE_COLOR; c.lineWidth = 3.6 * q;
  if (f.start) { const { x, z } = f.start; c.beginPath(); c.moveTo(x, z - 21 * q); c.lineTo(x + 18 * q, z + 10.5 * q); c.lineTo(x - 18 * q, z + 10.5 * q); c.closePath(); c.stroke(); }
  if (f.finish) for (const r of [10, 17]) { c.beginPath(); c.arc(f.finish.x, f.finish.z, r * q, 0, 7); c.stroke(); }
  circleMarks(c, { q }, f);
}
function beaconMark(c, v, f) {
  c.beginPath(); c.arc(f.beacon.x, f.beacon.z, 12 * v.q, 0, 7); c.stroke();
  const away = f.finish && f.finish.x > f.beacon.x ? -1 : 1;          // its letter goes on the side away from the finish
  const { x, z } = f.beacon, d = 22 * v.q, up = f.finish && f.finish.z < z ? 1 : -1;
  label(c, v, 'B', x + away * d, z, 20, COURSE_COLOR, [x, z + up * d], [x, z - up * d]);
}

// Text on the map, with a light edge that keeps it readable over anything. Where the map's edge would cut it, it goes to the first of the places
// `elsewhere` that has room for all of it, or, if none has, to the one from which it has to be pushed in the least.
function label(c, v, text, x, z, size, color, ...elsewhere) {
  c.save(); inPixels(c);
  c.font = `bold ${size * v.u}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round'; c.lineWidth = 5 * v.u; c.strokeStyle = 'rgba(251,249,240,.9)'; c.fillStyle = color;
  const { actualBoundingBoxLeft: l, actualBoundingBoxRight: r, actualBoundingBoxAscent: t, actualBoundingBoxDescent: b } = c.measureText(text), { W = Infinity, m = -Infinity } = v, from = m + 2.5 * v.u, to = W - from;      // a symbol's sample has no edge
  const [px, py] = [[x, z], ...elsewhere].map(([x, z]) => {
    const px = v.cx + x * v.k, py = v.cy + z * v.k, ix = Math.max(from + l, Math.min(to - r, px)), iy = Math.max(from + t, Math.min(to - b, py));
    return [ix, iy, Math.hypot(ix - px, iy - py)];
  }).reduce((a, b) => b[2] < a[2] ? b : a);
  c.strokeText(text, px, py); c.fillText(text, px, py);
  c.restore();
}

// The big map lies on a sheet of paper; its margin says which way is north and how far is far.
function paintMargin(c, v) {
  const { W, m, k, dpr } = v, y = W - m / 2, bar = BIG_LAND ? 200 : 100, text = m * 0.6;
  inPixels(c);
  c.fillStyle = PAPER; c.fillRect(0, 0, W, m); c.fillRect(0, W - m, W, m); c.fillRect(0, 0, m, W); c.fillRect(W - m, 0, m, W);
  c.strokeStyle = c.fillStyle = '#222'; c.lineWidth = dpr; c.strokeRect(m, m, W - 2 * m, W - 2 * m);
  c.font = `${text}px system-ui, sans-serif`; c.textBaseline = 'middle';
  c.fillRect(m, y - m * 0.11, bar / 2 * k, m * 0.22); c.strokeRect(m, y - m * 0.11, bar * k, m * 0.22);
  const scale = `${bar} m`, from = m + bar * k + text * 0.5, lines = tr('contours {step} m · north lines {north} m', { step: CONTOUR, north: NORTH_LINES });
  c.textAlign = 'left'; c.fillText(scale, from, y);
  if (from + c.measureText(scale).width + text < W - m - c.measureText(lines).width) { c.textAlign = 'right'; c.fillText(lines, W - m, y); }     // a small sheet has no room for both
  const x = m * 1.4;
  c.beginPath(); c.moveTo(x, m * 0.15); c.lineTo(x + m * 0.27, m * 0.85); c.lineTo(x, m * 0.66); c.lineTo(x - m * 0.27, m * 0.85); c.fill();
  c.textAlign = 'left'; c.fillText(NORTH, x + m * 0.45, m / 2);
}

// One base for the small map and one for the big one. Both are painted the first time the map is
// drawn, just after the first frame is on the screen, and again when the window or the page's zoom has given them another size or margin.
const TOO_SMALL = { boulders: [], stands: [], logStacks: [], fences: [] };       // on the small map of the larger land these are specks that hide the paths
const bases = {};
const theLand = () => land ??= { ...survey(), north: true };
export function baseFor(v) {
  const { name } = v;
  if (bases[name]?.painted === v.size) return bases[name];
  const first = !('small' in bases || 'large' in bases), base = bases[name] = document.createElement('canvas');      // a new one each time: the browser warns when one canvas is read (below) twice
  base.addEventListener('contextrestored', repaint);
  theLand();
  base.width = base.height = v.W;
  const c = base.getContext('2d');
  paintLand(c, v, v.small && BIG_LAND ? { ...land, ...TOO_SMALL } : land);
  if (v.m) paintMargin(c, v);
  c.getImageData(0, 0, 1, 1);                        // the browser puts painting off until the picture is wanted: now, please
  base.painted = v.size;
  if (first) {                                       // the other size too, now: or the first Tab of a race would have to wait for it
    mapEl.classList.toggle('large'); baseFor(layout()); mapEl.classList.toggle('large');
    lap('map: base painted');
  }
  return base;
}

// ───────────────────────── What is drawn over it ─────────────────────────
// `look`: 'ghost' not placed yet, 'faint' for a fox that has been found, 'going' the one a click would rub out,
// 'after' on the result map, where it is thinner still and ends `reach` metres from its foot
const numberOf = color => color === COURSE_COLOR ? 'B' : String(FOX_COLORS.indexOf(color) + 1 || '');         // a pencil line has none
function drawBearing(c, v, x, z, yaw, color, look, reach = CFG.worldSize * 2) {
  const { u, dpr = 1 } = v, after = look === 'after', wide = after ? Math.max(2.2 * u, 1.4 * dpr) : 3 * u, x0 = v.cx + x * v.k, y0 = v.cy + z * v.k, dx = -Math.sin(yaw), dy = -Math.cos(yaw), name = numberOf(color);
  c.save(); inPixels(c);
  if (look === 'faint' || after) c.globalAlpha = after ? 0.75 : 0.5;
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + dx * reach * v.k, y0 + dy * reach * v.k);
  c.strokeStyle = 'rgba(251,249,240,.75)'; c.lineWidth = wide + (after ? 2 : 3.5) * u; c.stroke();
  c.strokeStyle = c.fillStyle = color; c.lineWidth = wide; if (look === 'going') c.setLineDash([9 * u, 9 * u]); c.stroke(); c.setLineDash([]);
  c.beginPath(); c.arc(x0, y0, (after ? 4 : 5.5) * u, 0, 7);
  if (look === 'ghost' || look === 'going') c.stroke(); else c.fill();
  if (name) label(c, v, name, x + dx * 46 * v.q, z + dy * 46 * v.q, after ? 18 : 22, color, [x - dx * 46 * v.q, z - dy * 46 * v.q]);        // on the line itself, clear of your own ring; behind its foot where it soon leaves the map
  c.restore();
}
function drawRing(c, v, f, found, edged) {                            // `edged`: on a light ring, to stand out from a map full of lines
  c.save(); inMetres(c, v);
  if (edged) { c.strokeStyle = 'rgba(251,249,240,.9)'; c.lineWidth = 9 * v.q; c.beginPath(); c.arc(f.x, f.z, 16 * v.q, 0, 7); c.stroke(); }
  c.strokeStyle = COURSE_COLOR; c.lineWidth = 3.6 * v.q; c.setLineDash(found ? [] : [9 * v.q, 7 * v.q]);
  c.beginPath(); c.arc(f.x, f.z, 16 * v.q, 0, 7); c.stroke();
  c.restore();
}
function drawFox(c, v, f, name, found) {
  drawRing(c, v, f, found);
  const [x, z] = [(18 + 7 * name.length) * v.q, 17 * v.q];
  if (name) label(c, v, name, f.x + x, f.z - z, 26, COURSE_COLOR, [f.x - x, f.z - z], [f.x + x, f.z + z], [f.x - x, f.z + z]);
}
// The way you ran: r as in S.route. Cyan with a dark edge, which nothing else on the map has. It is laid down piece
// by piece, edge and all, so that where it crosses itself the later way goes over the earlier. The arrows say which way.
const ROUTE = '#23e5ee', ROUTE_EDGE = '#0c2b33';
function drawWay(c, v, r) {
  const { u, k, dpr = 1 } = v, wide = Math.max(4.4 * u, 2.4 * dpr), edge = wide + Math.max(3.4 * u, 1.8 * dpr), piece = 40 * u, every = 110 * u, arrows = [];
  const X = i => v.cx + r[i] / 10 * k, Y = i => v.cy + r[i + 1] / 10 * k;
  const lay = (from, to) => {
    c.beginPath(); for (let i = from; i <= to; i += 3) c.lineTo(X(i), Y(i));
    c.lineCap = 'butt'; c.strokeStyle = ROUTE_EDGE; c.lineWidth = edge; c.stroke();
    c.lineCap = 'round'; c.strokeStyle = ROUTE; c.lineWidth = wide; c.stroke();
  };
  c.save(); inPixels(c); c.lineJoin = 'round';
  let from = 0, length = 0, left = every / 2;
  for (let i = 3; i < r.length; i += 3) {
    if (Math.hypot(r[i] - r[i - 3], r[i + 1] - r[i - 2]) > GAP) { lay(from, i - 3); from = i; length = 0; continue; }
    const s = Math.hypot(X(i) - X(i - 3), Y(i) - Y(i - 3));
    length += s; left -= s;
    if (left < 0) { left = every; arrows.push([X(i), Y(i), Math.atan2(Y(i) - Y(i - 3), X(i) - X(i - 3))]); }
    if (length > piece) { lay(from, i); from = i; length = 0; }
  }
  if (r.length) lay(from, r.length - 3);
  c.fillStyle = ROUTE; c.strokeStyle = ROUTE_EDGE; c.lineWidth = edge - wide;
  for (const [x, y, turn] of arrows) {
    c.setTransform(1, 0, 0, 1, x, y); c.rotate(turn); c.scale(wide / 4.4, wide / 4.4);
    c.lineWidth = (edge - wide) / wide * 4.4;
    c.beginPath(); c.moveTo(9, 0); c.lineTo(-5, 7); c.lineTo(-5, -7); c.closePath(); c.stroke(); c.fill();
  }
  c.restore();
}
// The quickest way (quickest.js), as [x, z] in metres: thinner than your route, gold where that is cyan, and broken: gold pieces
// on a dark line that goes on between them, or along a path it would pass for the path. It lies under your route, so where you ran the quickest way your own line is all there is to see.
const QUICKEST = '#ffdf3d';
function drawQuickest(c, v, line) {
  const { u, k, dpr = 1 } = v, wide = Math.max(3.4 * u, 2 * dpr), edge = wide + Math.max(3 * u, 1.7 * dpr);
  c.save(); inPixels(c); c.lineJoin = 'round'; c.lineCap = 'butt';
  c.beginPath(); for (const [x, z] of line) c.lineTo(v.cx + x * k, v.cy + z * k);
  c.strokeStyle = ROUTE_EDGE; c.lineWidth = edge; c.stroke();
  c.setLineDash([4 * wide, 1.3 * wide]); c.strokeStyle = QUICKEST; c.lineWidth = wide; c.stroke();
  c.restore();
}
function writeWords(c, v, { words }, taken = 0) {      // in the big map's upper margin, after the N: the longest that fits beside what is `taken` at the right
  c.fillStyle = '#222'; c.font = `600 ${v.m * 0.62}px system-ui, sans-serif`; c.textAlign = 'left'; c.textBaseline = 'middle';
  const says = words.find(s => c.measureText(s).width + taken < v.W - 4 * v.m);
  if (says) c.fillText(says, 3 * v.m, v.m / 2);
}
export function marksAgain(c, v) { inMetres(c, v); c.lineJoin = 'round'; courseMarks(c, v, land); beaconMark(c, v, land); circleNumbers(c, v, land); }      // over the line, which starts and ends in them
export function drawYou(c, v, { x, z, yaw }) {
  c.save(); inPixels(c); c.translate(v.cx + x * v.k, v.cy + z * v.k); c.rotate(-yaw); c.scale(v.u, v.u);
  c.fillStyle = BLACK; c.strokeStyle = '#fff'; c.lineWidth = 4; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(0, -17); c.lineTo(9, 11); c.lineTo(0, 5); c.lineTo(-9, 11); c.closePath();
  c.stroke(); c.fill();
  for (const [color, width] of [['rgba(255,255,255,.8)', 5], [BLACK, 2]]) { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.arc(0, 0, 26, 0, 7); c.stroke(); }      // to find it by
  c.restore();
}

// ───────────────────────── The symbols, explained ─────────────────────────
// Each canvas in the "Map symbols" pane names what it shows (data-symbol): a piece of land some 48
// units wide (or `wide`) with just that on it, or something drawn over the map. The map's own code
// paints them, so a symbol looks here as it does there.
const SAMPLES = (() => {
  const all = new Path2D(), row = (x0, x1, z, bend = 0) => Array.from({ length: x1 - x0 + 1 }, (_, i) => ({ x: x0 + i, z: z + bend * Math.sin((x0 + i) / 9) }));
  all.rect(-99, -99, 198, 198);
  const ground = (height, index) => contoursOf(Float32Array.from({ length: 41 * 41 }, (_, i) => height(i % 41 * 2 - 40, Math.floor(i / 41) * 2 - 40)), 41, 41, -40, -40, 2, 1, index);
  const trail = i => [{ type: TRAIL_TYPES[i], pts: row(-24, 24, 0, 3) }], brook = { streams: [Array.from({ length: 29 }, (_, i) => ({ x: 0, z: i - 14 }))] };
  const crossing = kind => [{ x: 0, z: 0, kind, dir: [0, 1], along: [1, 0] }], mark = { x: 0, z: 0, rot: 0 };
  return {
    open: { open: all }, forest: {}, thicket: { thicket: all }, ferns: { ferns: all },
    marsh: { marsh: all, pools: [{ x: 6, z: -3, rx: 6, rz: 3.4, cos: 1, sin: 0.3 }] }, stream: { streams: [row(-24, 24, 0, 5)] },
    contours: { contours: ground((x, z) => 5.2 - z / 6 + Math.sin(x / 14) * 0.7, 5) },
    hill: { contours: ground((x, z) => 2.9 - Math.hypot(x / 1.6, z) / 5, 99) }, hollow: { contours: ground((x, z) => Math.hypot(x / 1.7, z) / 19 + 0.5, 99) },
    boulders: { boulders: [{ x: -8, z: 0, r: 1 }, { x: 8, z: 0, r: 2 }] },
    road: { trails: trail(0) }, path: { trails: trail(1) }, small: { trails: trail(2) },
    pipe: { trails: [{ type: TRAIL_TYPES[0], pts: row(-24, 24, 0) }], ...brook, crossings: crossing('pipe') },
    ford: { trails: [{ type: TRAIL_TYPES[2], pts: row(-24, 24, 0) }], ...brook, crossings: crossing('ford') },
    fence: { fences: [row(-24, 24, 3)] }, building: { cabins: [{ ...mark, kind: 'cabin' }] }, barn: { cabins: [{ ...mark, kind: 'barn' }] }, ruin: { cabins: [{ ...mark, kind: 'ruin' }] }, tower: { cabins: [{ ...mark, kind: 'tower' }] },
    stand: { stands: [mark] }, stack: { logStacks: [mark] },
    start: { start: { x: 0, z: 4 }, wide: 66 }, corridor: { corridors: [{ pts: row(-24, 24, 0) }], trails: [{ type: TRAIL_TYPES[1], pts: row(-24, 24, 0) }] },
    circle: { circles: [{ x: -8, z: -6, r: 12, number: 3 }], wide: 80 }, beacon: { beacon: { x: -11, z: 0 }, wide: 66 }, finish: { finish: { x: 0, z: 0 }, wide: 72 },
    bearing: { over: (c, v) => drawBearing(c, v, -26, 13, -1.2, FOX_COLORS[0]), wide: 66 }, pencil: { over: (c, v) => drawBearing(c, v, -20, 7, -1.2, PENCIL), wide: 66 },
    done: { over: (c, v) => drawBearing(c, v, -26, 13, -1.2, FOX_COLORS[0], 'faint'), wide: 66 },
    found: { over: (c, v) => drawFox(c, v, { x: -8, z: 4 }, '1', true), wide: 80 }, missed: { over: (c, v) => drawFox(c, v, { x: -8, z: 4 }, '2', false), wide: 80 },
    route: { over: (c, v) => drawWay(c, v, Array.from({ length: 33 }, (_, i) => [i * 40 - 640, Math.sin(i / 5) * 60, 0]).flat()), wide: 80 },
    quickest: { over: (c, v) => drawQuickest(c, v, Array.from({ length: 33 }, (_, i) => [i * 4 - 64, Math.sin(i / 5) * 6])), wide: 80 }, you: { over: (c, v) => drawYou(c, v, { x: 0, z: 0, yaw: -0.6 }), wide: 104 },
  };
})();
export const contourStep = CONTOUR;
export function paintSymbols(canvases) {
  for (const canvas of canvases) {
    if (!canvas.clientWidth) continue;                 // one that belongs to another format, and is not shown
    const sample = SAMPLES[canvas.dataset.symbol], c = canvas.getContext('2d');
    const W = canvas.width = Math.round(canvas.clientWidth * devicePixelRatio), H = canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
    const u = W / (sample.wide ?? 48), v = { k: u, u, q: 1, cx: W / 2, cy: H / 2, small: false };
    paintLand(c, v, sample);
    sample.over?.(c, v);
  }
}

// Test mode on 2 m: the ways by which the fox on air reaches you (twoMetres.js), as `paths`. A ray from you towards each direction it comes from:
// in the fox's colour the direct one, which ends at the fox, and white a reflection, with a dot on the slope that throws it back (the ray
// goes on past one close to you, or you would hide it) and a thin broken line from there to the fox. Orange is what stands close by: an edge of a wood, a building, a fence. The stronger, the wider and the fuller; one 20 dB under the strongest is hardly there.
const COLOR = { reflection: '#fff', near: '#ffa630' }, FAINTEST = 20;
function drawPaths(c, v, paths, source, color) {
  const { u, k } = v, X = x => v.cx + x * k, Y = z => v.cy + z * k, most = Math.max(...paths.map(p => p.power));
  c.save(); inPixels(c); c.lineCap = 'round';
  for (const p of [...paths].sort((a, b) => a.power - b.power)) {
    const share = 1 + 10 * Math.log10(p.power / most) / FAINTEST;
    if (share <= 0) continue;
    const wide = (1.2 + 6 * share) * u, line = (ax, az, bx, bz) => { c.beginPath(); c.moveTo(X(ax), Y(az)); c.lineTo(X(bx), Y(bz)); };
    c.globalAlpha = 0.55 + 0.45 * share;
    const on = p.kind === 'direct' ? 1 : Math.max(1, 90 * u / k / Math.hypot(p.x - player.x, p.z - player.z));
    line(player.x, player.z, player.x + (p.x - player.x) * on, player.z + (p.z - player.z) * on);
    c.strokeStyle = '#1c1c1c'; c.lineWidth = wide + 2.4 * u; c.stroke();
    c.strokeStyle = COLOR[p.kind] ?? color; c.lineWidth = wide; c.stroke();
    if (p.kind === 'direct') continue;
    c.beginPath(); c.arc(X(p.x), Y(p.z), 8 * u, 0, 7); c.fillStyle = COLOR[p.kind]; c.fill(); c.strokeStyle = '#1c1c1c'; c.lineWidth = 2 * u; c.stroke();
    if (p.kind === 'near') continue;
    line(p.x, p.z, source.x, source.z); c.setLineDash([5 * u, 6 * u]); c.lineWidth = 1.6 * u; c.stroke(); c.setLineDash([]);
  }
  c.restore();
}

// ───────────────────────── Drawing it ─────────────────────────
// The map is drawn again only when something on it has changed. Whatever drawMap() shows has to be
// in mapShows() as well, or the map will not follow it. A bearing, a placing and a ghost are each a
// new object every time; a bearing's colour can change later, and any of them can go.
const mapShows = v => [v.size, v.small, S.placing, S.ghost, S.mode, S.test, S.test && quickest, S.test && VHF && pathsKey(), foxes.filter(f => f.found).length, S.test && S.home, ...bearings.flatMap(b => [b, b.color])];
let quickest = null;                   // the quickest way from here, for test mode: null until menu.js has found one. It is drawn from where you are, so it moves with you
export function setQuickest(way) { quickest = way; }
const onAir = () => S.channel === 'beacon' ? beacon : foxes[activeFox().index];
const pathsKey = () => `${Math.round(player.x)}/${Math.round(player.z)}/${S.channel === 'beacon' || activeFox().index}`;      // for Simulation, where the map does not follow you
let shown = null, at = null;           // what is on the canvas now, and where it has you
const SEEN = 0.25;                     // you have moved enough to see when the arrow, or its tip as it turns, has gone this far, in pixels
function mapChanged(v) {
  const now = mapShows(v), moved = (S.mode === 'arcade' || S.test && quickest) && !(at && Math.abs(player.yaw - at.yaw) * 20 * v.u < SEEN && Math.hypot(player.x - at.x, player.z - at.z) * v.k < SEEN);
  if (shown && !moved && now.length === shown.length && now.every((x, i) => x === shown[i])) return false;
  shown = now; at = { x: player.x, z: player.z, yaw: player.yaw };
  return true;
}
// The browser may take a canvas away (a graphics driver restart) and give it back empty.
function repaint() { for (const name in bases) bases[name] = null; shown = null; }
mapEl.addEventListener('contextrestored', repaint);

export function drawMap() {
  const v = layout();
  if (!mapChanged(v)) return;
  const base = baseFor(v), arcade = S.mode === 'arcade', going = S.placing && S.ghost && lineAt(S.ghost), way = S.test && quickest;
  if (mapEl.width !== v.W) mapEl.width = mapEl.height = v.W;
  inPixels(mctx);
  mctx.drawImage(base, 0, 0);
  if (S.placing) {                                   // in the margin, so that it hides nothing you may want to click
    mctx.fillStyle = '#111'; mctx.fillRect(0, 0, v.W, v.m);
    mctx.fillStyle = '#fff'; mctx.font = `600 ${v.m * 0.62}px system-ui, sans-serif`; mctx.textAlign = 'center'; mctx.textBaseline = 'middle';
    const { rubs } = S.placing, name = !rubs && numberOf(S.placing.color), who = name === 'B' ? tr('Beacon') : tr('Fox {n}', { n: name });
    const says = rubs ? [!bearings.length ? tr('No lines left · Esc closes') : going ? tr('Click to rub out the broken line · Esc closes') : tr('Click a line to rub it out · Esc closes')]
      : going ? [tr('Right-click rubs out the broken line · click places yours · Esc cancels'), tr('Right-click rubs out the broken line')]
      : name ? [tr('{who}: click where you are · {name} again takes it off · Esc cancels', { who, name }), tr('{who}: click where you are', { who })]
      : [tr('Click where you are · 1 to {n} or B: whom the line is for · right-click a line to rub it out · Esc cancels', { n: LAST_KEY }), tr('Click where you are · 1 to {n} or B: whom it is for · Esc cancels', { n: LAST_KEY }), tr('Click where you are · Esc cancels')];
    mctx.fillText(says.find(s => mctx.measureText(s).width < v.W - v.m) ?? says.at(-1), v.W / 2, v.m / 2, v.W);
  } else if (v.m) {                                  // the big map as Tab opens it: it has no cursor, so it says which key brings one
    let taken = 0;
    if (bearings.length) {
      const hint = tr('Del or Backspace: rub out a line');
      mctx.fillStyle = '#555'; mctx.font = `${v.m * 0.62}px system-ui, sans-serif`; mctx.textAlign = 'right'; mctx.textBaseline = 'middle';
      mctx.fillText(hint, v.W - v.m, v.m / 2);
      taken = mctx.measureText(hint).width + v.m;
    }
    if (way) writeWords(mctx, v, way, taken);
  }
  mctx.save();
  mctx.beginPath(); mctx.rect(v.m, v.m, v.W - 2 * v.m, v.W - 2 * v.m); mctx.clip();
  if (way) { drawQuickest(mctx, v, restOf(way, i => foxes[i].found, S.home, player.x, player.z).line); marksAgain(mctx, v); }
  const done = b => foxes[FOX_COLORS.indexOf(b.color)]?.found;           // the lines for a fox that has been found lie faint under the others
  for (const found of [true, false]) for (const b of bearings) if (!!done(b) === found) drawBearing(mctx, v, b.x, b.z, b.yaw, b.color, b === going ? 'going' : found && 'faint');
  if (S.placing && !S.placing.rubs && S.ghost) drawBearing(mctx, v, S.ghost.x, S.ghost.z, S.placing.yaw, S.placing.color === PENCIL ? 'rgba(0,0,0,.5)' : S.placing.color, 'ghost');
  // Arcade assists: found foxes and your own position. Test mode shows every fox, in either
  // mode: the ones still to find with a broken circle, and each with its code. (The quickest way it shows lies under all this.)
  if (arcade || S.test) foxes.forEach((f, i) => { if (f.found || S.test) drawFox(mctx, v, f, S.test ? `${i + 1} ${f.code}` : circles.length ? '' : String(i + 1), f.found); });      // in Foxoring its circle has the number already
  if (S.test && VHF) drawPaths(mctx, v, pathsHere(), onAir(), S.channel === 'beacon' ? COURSE_COLOR : onAir().color);
  if (arcade) drawYou(mctx, v, player);
  mctx.restore();
}

// ───────────────────────── Before the start ─────────────────────────
// The map as it is handed out in the pre-start area (IARU 26.5, S5.2): the course's map and nothing else, the same in both modes. The canvas
// keeps what was painted on it, so it needs no base (some 0.1 s, when the screen before the start first shows it). `large`: as large as the window, and it says how to close it.
export function drawHandout(el, large) {
  const v = layout(el, 'handout'), c = el.getContext('2d'), hint = tr('Click, Tab or Esc closes the big map'), says = `${v.size} ${large}`;
  if (el.painted === says) return;
  el.width = el.height = v.W;
  paintLand(c, v, theLand());
  paintMargin(c, v);
  el.painted = says;
  if (!large) return;
  c.fillStyle = '#222'; c.font = `600 ${v.m * 0.62}px system-ui, sans-serif`; c.textAlign = 'right';
  c.fillText(hint, v.W - v.m, v.m / 2);
}

// ───────────────────────── After the finish ─────────────────────────
// The course's map with the way you ran, the same in both modes: nothing is secret any more. `says` has a line for
// each fox, '' for one not found. `lines`: the bearings to show. They lie lowest, under both ways, and one for a fox or the beacon ends a little
// past its distance: 25 lines right across the map would hide the land and the ways. A pencil line has nowhere to end. `quickest`: null, or its `line` and its `words`, the longest first, for the margin of the big map. It is another view of the map above, with a base of its own for each size.
export function drawRoute(el, large, says, quickest, lines) {
  const v = layout(el, large ? 'resultLarge' : 'result'), base = baseFor(v), c = el.getContext('2d'), { W, m } = v;
  if (el.width !== W) el.width = el.height = W;
  inPixels(c);
  c.drawImage(base, 0, 0);
  if (large) {
    c.fillStyle = '#222'; c.font = `600 ${m * 0.62}px system-ui, sans-serif`; c.textAlign = 'right'; c.textBaseline = 'middle';
    const hint = tr('Click, Tab or Esc closes the big map');
    c.fillText(hint, W - m, m / 2);
    if (quickest) writeWords(c, v, quickest, c.measureText(hint).width + m);
  }
  c.save();
  c.beginPath(); c.rect(m, m, W - 2 * m, W - 2 * m); c.clip();
  for (const b of lines) drawBearingAfter(c, v, b);
  if (quickest) drawQuickest(c, v, quickest.line);
  drawWay(c, v, S.route);
  marksAgain(c, v);
  drawFoxesAfter(c, v, says);
  c.restore();
}
export function drawBearingAfter(c, v, b) {
  const goal = b.color === COURSE_COLOR ? beacon : foxes[FOX_COLORS.indexOf(b.color)];
  drawBearing(c, v, b.x, b.z, b.yaw, b.color, 'after', goal ? Math.hypot(goal.x - b.x, goal.z - b.z) + 40 * v.q : undefined);
}
// Each fox has its number and its line on whichever side of the ring there is most room. `marks`: what else they should keep off, as { x, y, r } in pixels.
export function drawFoxesAfter(c, v, says, marks = []) {
  const { W, m, u, k, dpr } = v, px = p => ({ x: v.cx + p.x * k, y: v.cy + p.z * k }), big = 26 * u, line = Math.max(17 * u, 11 * dpr), high = big + line, ring = 21 * u;
  const taken = [[start, 24], [finish, 20], [beacon, 32], ...foxes.map(f => [f, 18]), ...circles.map(p => [p, p.r / v.q])].map(([p, r]) => { const { x, y } = px(p); r *= u; return [x - r, y - r, x + r, y + r]; })
    .concat(marks.map(({ x, y, r }) => [x - r, y - r, x + r, y + r]));
  c.font = `bold ${line}px system-ui, sans-serif`;
  foxes.forEach((f, i) => {
    const { x, y } = px(f), note = says[i] || tr('not found'), wide = c.measureText(note).width;
    const cost = ([x0, y0, x1, y1]) => {
      const over = ([a0, b0, a1, b1]) => Math.max(0, Math.min(x1, a1) - Math.max(x0, a0)) * Math.max(0, Math.min(y1, b1) - Math.max(y0, b0));
      let sum = (x1 - x0) * (y1 - y0) - over([m, m, W - m, W - m]);
      for (const t of taken) sum += over(t);
      let on = 0, points = S.route;
      for (let j = 0; j < points.length; j += 3) { const a = v.cx + points[j] / 10 * k, b = v.cy + points[j + 1] / 10 * k; if (a > x0 && a < x1 && b > y0 && b < y1) on++; }
      return sum * 20 + on * 20 * u * u;
    };
    const boxes = [[x + ring, y - high / 2], [x - ring - wide, y - high / 2], [x - wide / 2, y + ring], [x - wide / 2, y - ring - high]].map(([a, b]) => [a, b, a + wide, b + high]);
    const box = boxes.map(b => [cost(b), b]).reduce((a, b) => b[0] < a[0] ? b : a)[1], into = (a, b) => Math.max(m + 2.5 * u - a, Math.min(W - m - 2.5 * u - b, 0));
    const by = [into(box[0], box[2]), into(box[1], box[3])]; box.forEach((p, i) => { box[i] = p + by[i % 2]; });        // both lines together, where even the best place is cut
    taken.push(box);
    drawRing(c, v, f, !!says[i], true);
    const mx = (box[0] + box[2]) / 2, at = (y, size) => [(mx - v.cx) / k, (y - v.cy) / k, size / u];
    label(c, v, note, ...at(box[1] + big + line / 2, line), says[i] ? BLACK : '#8c1d1d');
    label(c, v, String(i + 1), ...at(box[1] + big / 2, big), COURSE_COLOR);
  });
}

lap('map');
