// The quickest way round the course, for the map after the finish, the race's map in test mode, and for `npm run stamina`: the foxes in the best
// order, found over trails and open ground by the speeds of src/body.js, and the runner who tries it out with the
// game's own moveBody. No world and no body are imported here, they are handed in: the test has others to try.
//
// It is quickest for someone who knows where the foxes are and holds a steady run all the way: no sprint, a walk when
// exhausted, and no stop to listen. So nobody in a race could have found it, and a runner who sprints well can beat it.
// The search leaves out the stamina and the single trunks of trees; the time told has both, as it is run.
//
// All of it takes up to seconds, so these are generators that yield every fraction of a millisecond or so: `inSlices()`
// goes through one between frames, `atOnce()` in one go. Only once a run is over, or in test mode: a real race must not know of it.

import { CFG, HALF } from './config.js';
import { S, player, keys } from './state.js';

export function atOnce(work) { for (;;) { const { value, done } = work.next(); if (done) return value; } }
const SLICE = 5, IN_RACE = 1.5;            // ms at a time: in a race so few that no frame comes late for it
export function inSlices(work) {
  return new Promise((done, fail) => {
    const { port1, port2 } = new MessageChannel();          // no timer: those wait longer and longer, and up to a minute in a hidden page
    port1.onmessage = () => {
      try {
        for (const end = performance.now() + (S.state === 'running' ? IN_RACE : SLICE); performance.now() < end;) {
          const step = work.next();
          if (step.done) { port1.close(); done(step.value); return; }
        }
        port2.postMessage(0);
      } catch (error) { port1.close(); fail(error); }
    };
    port2.postMessage(0);
  });
}

const slopeSpeed = g => g < -0.3 ? Math.max(0.6, 1.12 + (g + 0.3) * 2) : Math.max(0.45, Math.min(1.12, 1 - 1.8 * g));      // as in src/body.js

// Runs along a line of points. `held`: the keys that are down. `near`: how close to the last point is there, `corner`: to one on
// the way (2 m cut enough off to lose a small path).
// The player and the state of the body are the game's own: they are only borrowed, and given back at every yield.
const DT = 1 / 60;
export function* runAlong(moveBody, line, { held = ['KeyW'], fresh = true, near = 1.5, corner = 2, each } = {}) {
  const swap = (() => {
    const names = ['stamina', 'exhausted', 'test', 'stepDist', 'bobT', 'bobAmp', 'breath'];
    let other = { S: Object.fromEntries(names.map(n => [n, S[n]])), player: { ...player }, keys: held };
    if (fresh) { other.S.stamina = 1; other.S.exhausted = false; }
    other.S.test = false;                             // or it would run without tiring
    [other.player.x, other.player.z] = line[0];
    return () => {
      const mine = { S: Object.fromEntries(names.map(n => [n, S[n]])), player: { ...player }, keys: [...keys] };
      Object.assign(S, other.S); Object.assign(player, other.player); keys.clear(); other.keys.forEach(k => keys.add(k));
      other = mine;
    };
  })();
  const r = { time: 0, tired: 0, longest: 0, low: 1, stuck: 0 };
  let i = 1, spell = 0, best = Infinity, since = 0, dodge = 0, steps = 0;
  swap();
  try {
    while (i < line.length && r.time < 6000) {
      if (++steps % 100 === 0) { swap(); try { yield; } finally { swap(); } }
      const far = Math.hypot(line[i][0] - player.x, line[i][1] - player.z);
      if (far < (i === line.length - 1 ? near : corner)) { i++; best = Infinity; since = 0; continue; }
      if (far < best - 0.3) { best = far; since = r.time; }
      if (r.time - since > 2 && dodge <= 0) { dodge = 1; since = r.time; r.stuck++; if (r.stuck % 6 === 5 && i < line.length - 1) i++; best = Infinity; }     // up against a trunk: a step to the side
      dodge -= DT;
      player.yaw = Math.atan2(-(line[i][0] - player.x), -(line[i][1] - player.z)) + (dodge > 0 ? (r.stuck % 2 ? 1.2 : -1.2) : 0);
      S.stepDist = 0;                                 // no footstep, so no sound
      moveBody(DT);
      r.time += DT; r.low = Math.min(r.low, S.stamina);
      if (S.exhausted) { r.tired += DT; spell += DT; r.longest = Math.max(r.longest, spell); } else spell = 0;
      each?.(r);
    }
  } finally { swap(); }
  return r;
}

// The best order and the line for it. As `npm run stamina` has always asked it: by way of the beacon, from one place of
// the net below to the next, whatever lies between two of them. `strict`, for the map: to the finish, as the race asks no
// more; never through a boulder, a building or a pool, nor over the finish on the way; and the corners of the net cut off.
// `easy`: also the lines that leave the trails only where it saves two thirds of the time.
// Gives the `best` best orders, the best first, each as { order: the foxes' indices, line, easyLine }; null if there is no way to one of them.
const CELL = 5;
export function* findWay(world, surfaceAt, { strict = false, easy = false, best = 1 } = {}) {
  const { start, finish, beacon, foxes, trails, obstacles, inBlock, groundAt, fenceDist, poolAt, pools, blocks } = world;
  const stops = [start, ...foxes, strict ? finish : beacon].map(p => [p.x, p.z]);

  // The places a runner can be: a grid 5 m wide, and points along the trails, which are narrower than that.
  const N = Math.floor(2 * HALF / CELL) - 1, px = [], pz = [], links = [];
  const add = (x, z) => { px.push(x); pz.push(z); links.push([]); return px.length - 1; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) add((i + 1) * CELL - HALF, (j + 1) * CELL - HALF);
  yield;
  const near = (x, z, fn) => {
    const ci = Math.round((x + HALF) / CELL) - 1, cj = Math.round((z + HALF) / CELL) - 1;
    for (let j = Math.max(0, cj - 1); j <= Math.min(N - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(N - 1, ci + 1); i++) fn(j * N + i);
  };
  const tie = (a, b) => { links[a].push(b); links[b].push(a); };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]])
      if (i + di >= 0 && i + di < N && j + dj < N) tie(j * N + i, (j + dj) * N + i + di);
    if (j % 4 === 0) yield;
  }
  const onTrail = new Map(), key = (x, z) => Math.floor(x / CELL) * 10000 + Math.floor(z / CELL);
  const met = (x, z, fn) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of onTrail.get(key(x + a * CELL, z + b * CELL)) ?? []) fn(m); };
  for (const { pts } of trails) {
    let was = -1, gone = Infinity;
    pts.forEach((p, i) => {
      if (i) gone += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      if (gone < 4 && i < pts.length - 1) return;
      const n = add(p.x, p.z); gone = 0;
      if (was >= 0) tie(was, n);
      near(p.x, p.z, g => tie(g, n));
      met(p.x, p.z, m => { if (m !== was) tie(m, n); });     // another trail that meets it here
      const k = key(p.x, p.z); if (!onTrail.has(k)) onTrail.set(k, []); onTrail.get(k).push(n);
      was = n;
    });
    yield;
  }
  const at = stops.map(([x, z]) => { const n = add(x, z); near(x, z, g => tie(g, n)); met(x, z, m => tie(m, n)); return n; });
  const M = px.length, high = new Float64Array(M), speed = new Float64Array(M), trail = new Uint8Array(M), shut = new Uint8Array(M);

  // What a straight piece may not cross. `close` marks the places near such a thing, which alone need asking.
  const last = at[6], close = new Uint8Array(M);
  const inWay = (x, z, toFinish) => !!poolAt(x, z) || inBlock(x, z, 0.4) || within(obstacles, x, z, 0.3)
    || !toFinish && Math.hypot(x - finish.x, z - finish.z) < CFG.finishRadius + 0.3;
  const blocked = (ax, az, bx, bz, toFinish) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4);
    for (let i = 0; i <= n; i++) if (inWay(ax + (bx - ax) * i / n, az + (bz - az) * i / n, toFinish)) return true;
    return false;
  };
  const things = strict ? [...obstacles, ...blocks, ...pools.map(p => ({ x: p.x, z: p.z, r: Math.max(p.rx, p.rz) * 1.2 })), { ...finish, r: CFG.finishRadius }] : [];
  for (let n = 0; n < M; n++) {
    const x = px[n], z = pz[n], s = surfaceAt(x, z);
    high[n] = groundAt(x, z);
    speed[n] = s.speed * (fenceDist(x, z) < 0.7 ? 0.5 : 1); trail[n] = s.name === 'gravel' || s.name === 'dirt';
    shut[n] = inBlock(x, z, 0.8) || within(obstacles, x, z, 0.5);
    if (strict) { close[n] = within(things, x, z, 11); if (close[n] && inWay(x, z, false)) shut[n] = 1; }
    if (n % 64 === 0) yield;
  }
  at.forEach(n => { shut[n] = 0; });

  // Dijkstra from one place, times in seconds at a run; off a trail it takes `off` times as long
  const up = heap => { let i = heap.length - 1; const it = heap[i]; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= it[0]) break; heap[i] = heap[p]; i = p; } heap[i] = it; };
  function* from(a, off) {
    const t = new Float64Array(M).fill(Infinity), back = new Int32Array(M).fill(-1), heap = [[0, a]];
    t[a] = 0;
    for (let count = 0, left = new Set(at); heap.length;) {
      if (++count % 256 === 0) yield;
      const [d, n] = heap[0], end = heap.pop();
      if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= end[0]) break; heap[i] = heap[c]; i = c; } heap[i] = end; }
      if (d > t[n]) continue;
      if (left.delete(n) && !left.size) break;                  // the ways to all the others are known
      if (strict && n === last) continue;                       // the finish ends the run
      for (const m of links[n]) {
        if (shut[m]) continue;
        const len = Math.hypot(px[m] - px[n], pz[m] - pz[n]); if (len < 0.01) { if (d < t[m]) { t[m] = d; back[m] = n; heap.push([d, m]); up(heap); } continue; }
        const own = trail[n] && trail[m], v = own ? (speed[n] + speed[m]) / 2 : Math.min(1.05, (speed[n] + speed[m]) / 2);
        const e = d + len / (CFG.runSpeed * v * slopeSpeed((high[m] - high[n]) / len)) * (own ? 1 : off);
        if (e < t[m] && !(close[n] && close[m] && blocked(px[n], pz[n], px[m], pz[m], m === last))) { t[m] = e; back[m] = n; heap.push([e, m]); up(heap); }
      }
    }
    return { t, to: b => { const line = []; for (let n = b; n >= 0; n = back[n]) line.push([px[n], pz[n]]); return line.reverse(); } };
  }
  const quick = [], slow = [];
  for (const a of at.slice(0, 6)) quick.push(yield* from(a, 1));
  if (easy) for (const a of at.slice(0, 6)) slow.push(yield* from(a, 3));
  const orders = [];
  const visit = (order, t) => {
    const k = order.at(-1);
    if (order.length === 6) { orders.push({ t: t + quick[k].t[last], order: [...order, 6] }); return; }
    for (let j = 1; j < 6; j++) if (!order.includes(j)) visit([...order, j], t + quick[k].t[at[j]]);
  };
  visit([0], 0);
  orders.sort((a, b) => a.t - b.t);
  if (orders[0].t === Infinity) return null;

  // Between two stops: straight on wherever that is quicker than by the places of the net, up to AHEAD of them at a time.
  const AHEAD = 30, STEP = 1.2;             // STEP, metres: a fence is asked about within 0.7 m to either side
  function straight([ax, az], [bx, bz], toFinish) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / STEP)), d = len / n;
    let t = 0;
    for (let i = 0, was = groundAt(ax, az); i < n; i++) {
      const f = (i + 0.5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, now = groundAt(ax + (bx - ax) * (i + 1) / n, az + (bz - az) * (i + 1) / n);
      t += d / (CFG.runSpeed * surfaceAt(x, z).speed * slopeSpeed((now - was) / d) * (fenceDist(x, z) < 0.7 ? 0.3 : 1));
      was = now;
    }
    return things.some(o => nearLine(o, ax, az, bx, bz) < o.r + 1) && blocked(ax, az, bx, bz, toFinish) ? Infinity : t;
  }
  function* cutCorners(line, toFinish) {
    const t = [0], back = [-1];
    for (let j = 1; j < line.length; j++) {
      t[j] = Infinity;
      for (let i = j - 1; i >= Math.max(0, j - AHEAD); i--) {
        if (t[i] + Math.hypot(line[j][0] - line[i][0], line[j][1] - line[i][1]) / (CFG.runSpeed * 1.4) >= t[j]) continue;      // not even on a road downhill
        const e = t[i] + straight(line[i], line[j], toFinish && j === line.length - 1);
        if (e < t[j] || back[j] === undefined) { t[j] = e; back[j] = i; }
        yield;
      }
    }
    const cut = []; for (let n = line.length - 1; n >= 0; n = back[n]) cut.push(line[n]);
    return cut.reverse();
  }
  const legs = new Map();                   // strict: the legs with their corners cut, which several orders share
  function* round(ways, order) {
    const all = [];
    for (let i = 1; i < order.length; i++) {
      const a = order[i - 1], b = order[i];
      let leg = legs.get(a * 10 + b);
      if (!leg) { leg = ways[a].to(at[b]); if (strict) legs.set(a * 10 + b, leg = yield* cutCorners(leg, b === 6)); }
      all.push(...leg.slice(i > 1 ? 1 : 0));
    }
    if (!strict) all.push([finish.x, finish.z]);
    return all;
  }
  const found = [];
  for (const { order } of orders.slice(0, best)) found.push({ order: order.slice(1, 6).map(k => k - 1), line: yield* round(quick, order), easyLine: easy ? yield* round(slow, order) : null });
  return found;
}
const within = (circles, x, z, more) => {
  for (let i = 0; i < circles.length; i++) { const o = circles[i], dx = x - o.x, dz = z - o.z, r = o.r + more; if (dx * dx + dz * dz < r * r) return true; }
  return false;
};
const nearLine = (p, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, f = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - ax - dx * f, p.z - az - dz * f);
};
export const lengthOf = line => line.reduce((sum, p, i) => i ? sum + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0, 0);

// What the map after the finish shows: { order, line, length in metres, time in seconds }, or null.
export function* quickestWay(world, { moveBody, surfaceAt }) {
  // The net's times are a few per cent off, more than there is between the first orders: so the first few are run.
  const ways = yield* findWay(world, surfaceAt, { strict: true, best: 4 });
  let quickest = null;
  for (const { order, line } of ways ?? []) {
    const { time } = yield* runAlong(moveBody, line, { near: CFG.finishRadius, corner: 0.6 });
    if (!(time >= quickest?.time)) quickest = { order, line, length: lengthOf(line), time };
  }
  return quickest;
}
