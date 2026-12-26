// The orienteering map: a base drawn once (contours, vegetation, water, trails, buildings, course
// overprint) and the things drawn over it every refresh (bearings, and in Arcade your position).

import { CFG, HALF, COURSE_COLOR } from './config.js';
import {
  baseAt, vegClass, marshAt, fernNoise, trails, streams, fenceLines, boulders, cabins, outbuildings, stands, logStacks, BUILDINGS, foxes, start, finish, beacon, corridors, crossings, pools,
} from './world.js';
import { S, player, bearings } from './state.js';

export const mapEl = document.getElementById('map');
// About one map pixel per metre. U scales every symbol so it keeps its size on screen whatever
// the size of the canvas.
const MS = mapEl.width = mapEl.height = CFG.worldSize > 1000 ? 1600 : 1024, U = MS / 1024;
const mctx = mapEl.getContext('2d');
const toMap = (x, z) => [(x / CFG.worldSize + 0.5) * MS, (z / CFG.worldSize + 0.5) * MS];
export const mapToWorld = e => {
  const r = mapEl.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width - 0.5) * CFG.worldSize, z: ((e.clientY - r.top) / r.height - 0.5) * CFG.worldSize };
};
export const mapIsLarge = () => mapEl.classList.contains('large');
export const setMapLarge = on => mapEl.classList.toggle('large', on);

// The base is painted the first time the map is drawn, which is just after the first frame is on
// the screen: it takes a few tenths of a second, and the world can be looked at meanwhile.
const mapBase = document.createElement('canvas');
mapBase.width = mapBase.height = MS;
let painted = false;
function paintBase() {
  painted = true;
  const b = mapBase.getContext('2d');
  const img = b.createImageData(MS, MS), band = new Int16Array(MS * MS), kind = new Uint8Array(MS * MS);
  // Heights come off the ground grid, and what grows is worked out for every other pixel each
  // way: doing both afresh for every pixel took a second and a half on the big map.
  for (let py = 0; py < MS; py++) for (let px = 0; px < MS; px++) {
    const x = (px / MS - 0.5) * CFG.worldSize, z = (py / MS - 0.5) * CFG.worldSize, i = py * MS + px;
    band[i] = Math.floor(baseAt(x, z) / 5);                           // 5 m contour interval
    if ((px | py) & 1) continue;
    const veg = vegClass(x, z), marsh = marshAt(x, z);
    kind[i] = kind[i + 1] = kind[i + MS] = kind[i + MS + 1] = veg | (marsh ? 4 : 0) | (veg === 1 && !marsh && fernNoise(x, z) ? 8 : 0);
  }
  const fill = [[255, 214, 120], [251, 249, 240], [157, 208, 138]];   // open, forest, thicket
  const FERN = [128, 196, 112], MARSH = [44, 132, 214], CONTOUR = [196, 124, 62], INDEX = [140, 74, 22];
  const w = Math.round(2 * U), stripe = Math.round(8 * U), hatch = Math.round(7 * U);
  for (let py = 0; py < MS; py++) for (let px = 0; px < MS; px++) {
    const i = py * MS + px, o = i * 4, here = band[i], k = kind[i];
    const right = px + w < MS ? band[i + w] : here, down = py + w < MS ? band[i + w * MS] : here;
    let c = fill[k & 3];
    if (k & 8 && px % stripe < w) c = FERN;                            // undergrowth: green vertical stripes
    if (right !== here || down !== here) c = Math.max(here, right, down) % 5 === 0 ? INDEX : CONTOUR;
    if (k & 4 && py % hatch < w) c = MARSH;                            // marsh: blue horizontal lines
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
  }
  b.putImageData(img, 0, 0);
  const line = pts => { b.beginPath(); pts.forEach((p, i) => { const [x, y] = toMap(p.x, p.z); i ? b.lineTo(x, y) : b.moveTo(x, y); }); b.stroke(); };
  b.lineJoin = b.lineCap = 'round';
  b.strokeStyle = '#1f7fd6'; b.lineWidth = 3.5 * U;                   // streams
  streams.forEach(line);
  b.fillStyle = '#1f7fd6';                                            // marsh pools: small open water
  for (const p of pools) { const [x, y] = toMap(p.x, p.z), k = MS / CFG.worldSize; b.beginPath(); b.ellipse(x, y, Math.max(2.2 * U, p.rx * k), Math.max(1.8 * U, p.rz * k), Math.atan2(p.sin, p.cos), 0, 7); b.fill(); }
  b.lineCap = 'butt';
  b.strokeStyle = 'rgba(40,90,200,.4)'; b.lineWidth = 1.5 * U;        // north lines every 100 m
  for (let x = -HALF; x <= HALF; x += 100) { const [mx] = toMap(x, 0); b.beginPath(); b.moveTo(mx, 0); b.lineTo(mx, MS); b.stroke(); }
  b.strokeStyle = '#111';                                             // trails: solid road, dashed paths
  for (const { pts, type } of trails) { b.lineWidth = type.line * U; b.setLineDash(type.dash.map(d => d * U)); line(pts); }
  b.setLineDash([]);
  // Where a stream goes under a trail the trail is drawn over it, as above. At a ford the water
  // is drawn over the trail: there you get wet feet. A drain under a road gets the two small
  // strokes of a culvert, one on each side of the road.
  for (const c of crossings) {
    const [x, y] = toMap(c.x, c.z), [dx, dz] = c.dir, [ax, az] = c.along;
    if (c.kind === 'ford') {
      b.strokeStyle = '#1f7fd6'; b.lineWidth = 3.5 * U;
      b.beginPath(); b.moveTo(x - dx * 7 * U, y - dz * 7 * U); b.lineTo(x + dx * 7 * U, y + dz * 7 * U); b.stroke();
    } else if (c.kind === 'pipe') {
      b.strokeStyle = '#111'; b.lineWidth = 2 * U;
      for (const side of [-1, 1]) {
        const ox = -az * side * 6.5 * U, oy = ax * side * 6.5 * U;
        b.beginPath(); b.moveTo(x + ox - ax * 5 * U, y + oy - az * 5 * U); b.lineTo(x + ox + ax * 5 * U, y + oy + az * 5 * U); b.stroke();
      }
    }
  }
  b.strokeStyle = '#111'; b.lineWidth = 2 * U;                        // fences: a line with ticks on one side
  for (const run of fenceLines) {
    line(run);
    for (let i = 5; i < run.length - 1; i += 10) {
      const p = run[i], q = run[i + 1], [x, y] = toMap(p.x, p.z), t = 7 * U, s = 3 * U;
      b.beginPath(); b.moveTo(x, y); b.lineTo(x - (q.z - p.z) * t + (q.x - p.x) * s, y + (q.x - p.x) * t + (q.z - p.z) * s); b.stroke();
    }
  }
  b.fillStyle = '#111';
  for (const s of boulders) { const [x, y] = toMap(s.x, s.z); b.beginPath(); b.arc(x, y, 4.5 * U, 0, 7); b.fill(); }
  const K = 3 * U;                                                    // buildings are drawn oversize, as on real maps
  for (const c of cabins) {
    const [x, y] = toMap(c.x, c.z), { w, d } = BUILDINGS[c.kind], deep = c.kind === 'lodge' ? d + 2 : d;
    b.save(); b.translate(x, y); b.rotate(-c.rot);
    if (c.kind === 'barn') {                                          // open-sided: grey with a black outline
      b.fillStyle = '#b9b9b9'; b.fillRect(-w / 2 * K, -d / 2 * K, w * K, d * K);
      b.lineWidth = 1.6 * U; b.strokeRect(-w / 2 * K, -d / 2 * K, w * K, d * K); b.fillStyle = '#111';
    } else b.fillRect(-w / 2 * K, -d / 2 * K, w * K, deep * K);
    b.restore();
  }
  for (const o of outbuildings) if (o.kind !== 'woodpile') {
    const [x, y] = toMap(o.x, o.z), w = o.kind === 'woodshed' ? 9 * U : 6 * U;
    b.save(); b.translate(x, y); b.rotate(-o.rot); b.fillRect(-w / 2, -3 * U, w, 6 * U); b.restore();
  }
  b.lineWidth = 2.8 * U; b.lineCap = 'butt';
  for (const s of stands) {                                           // hunting stand: a T
    const [x, y] = toMap(s.x, s.z), r = 6.5 * U;
    b.beginPath(); b.moveTo(x - r, y - r); b.lineTo(x + r, y - r); b.moveTo(x, y - r); b.lineTo(x, y + r); b.stroke();
  }
  for (const s of logStacks) {                                        // log stack: a cross
    const [x, y] = toMap(s.x, s.z), r = 4.6 * U;
    b.beginPath(); b.moveTo(x - r, y - r); b.lineTo(x + r, y + r); b.moveTo(x + r, y - r); b.lineTo(x - r, y + r); b.stroke();
  }
  // course overprint: start triangle, the two taped corridors, the beacon and the finish double circle
  b.strokeStyle = COURSE_COLOR; b.lineWidth = 4 * U;
  b.setLineDash([10 * U, 7 * U]);
  for (const c of corridors) line(c.pts);
  b.setLineDash([]);
  const [sx, sy] = toMap(start.x, start.z);
  b.beginPath(); b.moveTo(sx, sy - 20 * U); b.lineTo(sx + 18 * U, sy + 12 * U); b.lineTo(sx - 18 * U, sy + 12 * U); b.closePath(); b.stroke();
  const [fx, fy] = toMap(finish.x, finish.z), [bx, by] = toMap(beacon.x, beacon.z);
  for (const r of [11, 19]) { b.beginPath(); b.arc(fx, fy, r * U, 0, 7); b.stroke(); }
  b.beginPath(); b.arc(bx, by, 13 * U, 0, 7); b.stroke();
  b.fillStyle = COURSE_COLOR; b.font = `bold ${22 * U}px system-ui, sans-serif`;
  b.fillText('B', bx + 16 * U, by - 12 * U);
  b.fillStyle = 'rgba(255,255,255,.8)'; b.fillRect(0, MS - 34 * U, 700 * U, 34 * U);
  b.fillStyle = '#222'; b.font = `${20 * U}px system-ui, sans-serif`;
  b.fillText('N ↑ · north lines 100 m · contours 5 m · △ start · ○ B beacon · ◎ finish', 10 * U, MS - 10 * U);
  lap('map: base painted');
}

function drawBearing(x, z, yaw, color) {
  const far = CFG.worldSize * 2, [x0, y0] = toMap(x, z), [x1, y1] = toMap(x - Math.sin(yaw) * far, z - Math.cos(yaw) * far);
  mctx.strokeStyle = mctx.fillStyle = color; mctx.lineWidth = 4 * U;
  mctx.beginPath(); mctx.moveTo(x0, y0); mctx.lineTo(x1, y1); mctx.stroke();
  mctx.beginPath(); mctx.arc(x0, y0, 6 * U, 0, 7); mctx.fill();
}

// The canvas is large, so it is drawn again only when something on it has changed. Whatever
// drawMap() shows has to be in mapShows() as well, or the map will not follow it. A bearing, a
// placing and a ghost are each a new object every time, and bearings only come and go at the end
// of the list, so the last one stands for them all.
const mapShows = () => [bearings.at(-1), S.placing, S.ghost, S.mode, S.test, foxes.filter(f => f.found).length];
let shown = null, at = null;           // what is on the canvas now, and where it has you
// You have moved enough to see when the arrow, or its tip as it turns, has gone a quarter of a
// screen pixel. The canvas is shown smaller than it is, so that is up to a pixel or two of its own.
const seenStep = () => 0.25 * Math.max(1, MS / (mapEl.clientWidth * devicePixelRatio || MS));
function mapChanged() {
  const now = mapShows(), step = S.mode === 'arcade' ? seenStep() : 0;
  const moved = S.mode === 'arcade' && !(at && step === at.step && Math.abs(player.yaw - at.yaw) * 20 * U < step
    && Math.hypot(player.x - at.x, player.z - at.z) * MS / CFG.worldSize < step);
  if (shown && !moved && now.every((v, i) => v === shown[i])) return false;
  shown = now; at = { x: player.x, z: player.z, yaw: player.yaw, step };
  return true;
}
// The browser may take a canvas away (a graphics driver restart) and give it back empty.
for (const c of [mapEl, mapBase]) c.addEventListener('contextrestored', () => { painted = false; shown = null; });

export function drawMap() {
  if (!mapChanged()) return;
  if (!painted) paintBase();
  mctx.drawImage(mapBase, 0, 0);
  for (const b of bearings) drawBearing(b.x, b.z, b.yaw, b.color);
  if (S.placing) {
    if (S.ghost) drawBearing(S.ghost.x, S.ghost.z, S.placing.yaw, 'rgba(0,0,0,.45)');
    mctx.fillStyle = 'rgba(0,0,0,.78)'; mctx.fillRect(0, 0, MS, 44 * U);
    mctx.fillStyle = '#fff'; mctx.font = `${22 * U}px system-ui, sans-serif`;
    mctx.fillText('Click where you are to draw the bearing · right-click, Tab or Esc cancels', 14 * U, 30 * U);
  }
  const arcade = S.mode === 'arcade';
  if (!arcade && !S.test) return;
  // Arcade assists: found foxes and your own position. Test mode shows every fox, in either
  // mode: the ones still to find with a broken circle, and each with its code.
  mctx.font = `bold ${30 * U}px system-ui, sans-serif`; mctx.lineWidth = 4 * U;
  foxes.forEach((f, i) => {
    if (!f.found && !S.test) return;
    const [x, y] = toMap(f.x, f.z);
    mctx.setLineDash(f.found ? [] : [9 * U, 7 * U]);
    mctx.strokeStyle = COURSE_COLOR; mctx.beginPath(); mctx.arc(x, y, 18 * U, 0, 7); mctx.stroke();
    mctx.setLineDash([]);
    mctx.fillStyle = COURSE_COLOR; mctx.fillText(S.test ? `${i + 1} ${f.code}` : String(i + 1), x + 22 * U, y - 12 * U);
  });
  if (!arcade) return;
  const [px, py] = toMap(player.x, player.z);
  mctx.save(); mctx.translate(px, py); mctx.rotate(-player.yaw); mctx.scale(U, U);
  mctx.fillStyle = '#111'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(0, -20); mctx.lineTo(13, 15); mctx.lineTo(0, 7); mctx.lineTo(-13, 15); mctx.closePath();
  mctx.stroke(); mctx.fill(); mctx.restore();
}

import { lap } from './config.js';
lap('map');
