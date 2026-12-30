// @ts-check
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

/** @import { World, Pair, Place, Round, Surface, State, QuickWay } from './types' */
/** @typedef {(x: number, z: number) => Surface} SurfaceAt @typedef {(dt: number) => void} MoveBody */
/** @template T @typedef {Generator<undefined, T, any>} Work */
/** What the search knows of the ways from one place of the net: seconds to every other, and the line to one. @typedef {{ t: Float64Array, to: (b: number) => Pair[] }} Reach */
/** @typedef {{ t: number, order: number[], line: Pair[], ends: number[], easyLine: Pair[] | null }} Found */
/** @typedef {{ at: number[], own: number, px: number[], pz: number[], links: number[][], M: number, high: Float64Array, speed: Float64Array, trail: Uint8Array, shut: Uint8Array, close: Uint8Array,
 *   blocked: (ax: number, az: number, bx: number, bz: number) => boolean, things: Round[], setOut: (here: Pair) => boolean, ways: Reach[], legs: Map<number, Pair[]> }} Net */
import { CFG, HALF } from './config.js';
import { S, player, keys } from './state.js';
import { crosses, crossesBack, mouthOf } from './corridors.js';

/** @template T @param {Work<T>} work @returns {T} */ export function atOnce(work) { for (;;) { const { value, done } = work.next(); if (done) return value; } }
const SLICE = 5, IN_RACE = 1.5;            // ms at a time: in a race so few that no frame comes late for it
/** @template T @param {Work<T>} work @returns {Promise<T>} */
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

/** @param {number} g */ const slopeSpeed = g => g < -0.3 ? Math.max(0.6, 1.12 + (g + 0.3) * 2) : Math.max(0.45, Math.min(1.12, 1 - 1.8 * g));      // as in src/body.js

// Runs along a line of points. `moveBody(dt)`: the step of the body (the map's has the tapes of the corridors in it, that of `npm run stamina` has not). `held`: the keys that are down. `near`: how close to the last point is there, `corner`: to one on
// the way (2 m cut enough off to lose a small path). `until`: seconds after which it gives up.
// The player and the state of the body are the game's own: they are only borrowed, and given back at every yield.
const DT = 1 / 60;
/** @typedef {Pick<State, 'stamina' | 'exhausted' | 'test' | 'stepDist' | 'bobAmp' | 'breath'>} Body @typedef {{ time: number, tired: number, longest: number, low: number, stuck: number }} Ran */
/** @param {MoveBody} moveBody @param {Pair[]} line @param {{ held?: string[], fresh?: boolean, near?: number, corner?: number, until?: number, each?: (r: Ran) => void }} [how] @returns {Work<Ran>} */
export function* runAlong(moveBody, line, { held = ['KeyW'], fresh = true, near = 1.5, corner = 2, until = 6000, each } = {}) {
  const swap = (() => {
    /** @type {(keyof Body)[]} */ const names = ['stamina', 'exhausted', 'test', 'stepDist', 'bobAmp', 'breath'];
    let other = { S: /** @type {Body} */ (Object.fromEntries(names.map(n => [n, S[n]]))), player: { ...player }, keys: held };
    if (fresh) { other.S.stamina = 1; other.S.exhausted = false; }
    other.S.test = false;                             // or it would run without tiring
    [other.player.x, other.player.z] = line[0];
    return () => {
      const mine = { S: /** @type {Body} */ (Object.fromEntries(names.map(n => [n, S[n]]))), player: { ...player }, keys: [...keys] };
      Object.assign(S, other.S); Object.assign(player, other.player); keys.clear(); other.keys.forEach(k => keys.add(k));
      other = mine;
    };
  })();
  const r = { time: 0, tired: 0, longest: 0, low: 1, stuck: 0 };
  let i = 1, spell = 0, best = Infinity, since = 0, dodge = 0, steps = 0;
  swap();
  try {
    while (i < line.length && r.time < until) {
      if (++steps % 50 === 0) { swap(); try { yield; } finally { swap(); } }
      const far = Math.hypot(line[i][0] - player.x, line[i][1] - player.z);
      if (far < (i === line.length - 1 ? near : corner)) { i++; best = Infinity; since = 0; continue; }
      if (far < best - 0.3) { best = far; since = r.time; }
      if (r.time - since > 2 && dodge <= 0) { dodge = 1; since = r.time; r.stuck++; if (r.stuck % 6 === 5 && i < line.length - 1) i++; best = Infinity; }     // up against a trunk: a step to the side
      dodge -= DT;
      player.yaw = Math.atan2(-(line[i][0] - player.x), -(line[i][1] - player.z)) + (dodge > 0 ? (r.stuck % 2 ? 1.2 : -1.2) : 0);
      S.stepDist = -99;                               // no footstep, so no sound, not even when pushed out of a boulder
      moveBody(DT);
      r.time += DT; r.low = Math.min(r.low, S.stamina);
      if (S.exhausted) { r.tired += DT; spell += DT; r.longest = Math.max(r.longest, spell); } else spell = 0;
      each?.(r);
    }
  } finally { swap(); }
  return r;
}

// The best order and the line for it. As `npm run stamina` has always asked it: by way of the beacon, from one place of
// the net below to the next, whatever lies between two of them. `strict`, for the map, as the race asks it: out of the start corridor, by
// the foxes, then in at the mouth of the finish corridor, by the beacon, and down it to its line; never through a boulder, a building or a pool, nor over a tape; and the corners of the net cut off.
// `easy`: also the lines that leave the trails only where it saves two thirds of the time.
// `here`: [x, z] to set out from instead of the start, `left`: the indices of the foxes still to find, `direct`: none is left and you have come in at the mouth, so only the finish line is. `net`: what netOf() gave, to use it
// again: it also keeps the ways from each fox and the legs between two, so another search from `here` has only the way to the next stop to find.
// Gives the `best` best orders, the best first, each as { t: seconds by the net, order: the foxes' indices, line, ends: where in the line each stop is (with `strict` the mouth and the finish too), easyLine };
// null if there is no way to one of them.
const CELL = 5;
/** @param {World} world @param {SurfaceAt} surfaceAt @param {boolean} [strict] @returns {Work<Net>} */
export function* netOf(world, surfaceAt, strict = false) {
  const { start, beacon, foxes, trails, obstacles, inBlock, inRuin, groundAt, fenceDist, poolAt, pools, blocks, tapes, lines } = world;
  const stops = /** @type {Pair[]} */ ([start, ...foxes, ...strict ? homeward(world) : [beacon]].map(p => [p.x, p.z]));

  // The places a runner can be: a grid 5 m wide, and points along the trails, which are narrower than that.
  const N = Math.floor(2 * HALF / CELL) - 1, /** @type {number[]} */ px = [], /** @type {number[]} */ pz = [], /** @type {number[][]} */ links = [];
  /** @param {number} x @param {number} z */ const add = (x, z) => { px.push(x); pz.push(z); links.push([]); return px.length - 1; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) add((i + 1) * CELL - HALF, (j + 1) * CELL - HALF);
  yield;
  /** @param {number} x @param {number} z @param {(n: number) => void} fn */ const near = (x, z, fn, reach = 1) => {
    const ci = Math.round((x + HALF) / CELL) - 1, cj = Math.round((z + HALF) / CELL) - 1;
    for (let j = Math.max(0, cj - reach); j <= Math.min(N - 1, cj + reach); j++) for (let i = Math.max(0, ci - reach); i <= Math.min(N - 1, ci + reach); i++) fn(j * N + i);
  };
  /** @param {number} a @param {number} b */ const tie = (a, b) => { links[a].push(b); links[b].push(a); };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]])
      if (i + di >= 0 && i + di < N && j + dj < N) tie(j * N + i, (j + dj) * N + i + di);
    if (j % 4 === 0) yield;
  }
  /** @type {Map<number, number[]>} */ const onTrail = new Map(), key = /** @param {number} x @param {number} z */ (x, z) => Math.floor(x / CELL) * 10000 + Math.floor(z / CELL);
  /** @param {number} x @param {number} z @param {(n: number) => void} fn */ const met = (x, z, fn) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of onTrail.get(key(x + a * CELL, z + b * CELL)) ?? []) fn(m); };
  for (const { pts } of trails) {
    let was = -1, gone = Infinity;
    pts.forEach((p, i) => {
      if (i) gone += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      if (gone < 4 && i < pts.length - 1) return;
      const n = add(p.x, p.z); gone = 0;
      if (was >= 0) tie(was, n);
      near(p.x, p.z, g => tie(g, n));
      met(p.x, p.z, m => { if (m !== was) tie(m, n); });     // another trail that meets it here
      const k = key(p.x, p.z); if (!onTrail.has(k)) onTrail.set(k, []); /** @type {number[]} */ (onTrail.get(k)).push(n);
      was = n;
    });
    yield;
  }
  const at = stops.map(([x, z]) => { const n = add(x, z); near(x, z, g => tie(g, n)); met(x, z, m => tie(m, n)); return n; });
  const own = add(0, 0);                    // the last place is `here`: links lead out of it only, so nothing of it stays behind for the next search
  const M = px.length, high = new Float64Array(M), speed = new Float64Array(M), trail = new Uint8Array(M), shut = new Uint8Array(M);

  // What a straight piece may not cross. `close` marks the places near such a thing, which alone need asking.
  const close = new Uint8Array(M);
  // The tapes are shut both ways, the start line backwards, as in a race, and here the finish line too: it is the end of the last leg, and no other goes over it.
  const shuts = strict ? [...tapes, lines.finish] : [], posts = strict ? [lines.start, lines.away, lines.finish].flatMap(({ a, b }) => [a, b]).map(p => ({ ...p, r: 0.25 })) : [];
  /** @param {number} x @param {number} z */ const inWay = (x, z) => !!poolAt(x, z) || inBlock(x, z, 0.4) || within(obstacles, x, z, 0.3) || within(posts, x, z, 0);
  /** @param {number} ax @param {number} az @param {number} bx @param {number} bz */ const overTape = (ax, az, bx, bz) => { const p = { x: ax, z: az }, q = { x: bx, z: bz }; return shuts.some(({ a, b }) => crosses(p, q, a, b)) || crossesBack(lines.start, p, q); };
  /** @param {number} ax @param {number} az @param {number} bx @param {number} bz */ const blocked = (ax, az, bx, bz) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4);
    for (let i = 0; i <= n; i++) if (inWay(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return true;
    return overTape(ax, az, bx, bz);
  };
  const things = strict ? [...obstacles, ...blocks, ...pools.map(p => ({ x: p.x, z: p.z, r: Math.max(p.rx, p.rz) * 1.2 })), ...shuts.map(({ a, b }) => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, r: 3 }))] : [];
  /** @param {number} n */ const survey = n => {
    const x = px[n], z = pz[n], s = surfaceAt(x, z);
    high[n] = groundAt(x, z);
    speed[n] = s.speed * (fenceDist(x, z) < 0.7 ? 0.5 : 1); trail[n] = /** @type {any} */ (s.name === 'gravel' || s.name === 'dirt');
    shut[n] = /** @type {any} */ (inBlock(x, z, 0.8) || within(obstacles, x, z, 0.5));
    if (strict) { close[n] = /** @type {any} */ (within(things, x, z, 11)); if (close[n] && inWay(x, z) || inRuin(x, z)) shut[n] = 1; }      // a place between a ruin's walls may have no link out of it
  };
  for (let n = 0; n < own; n++) { survey(n); if (n % 64 === 0) yield; }
  at.forEach(n => { shut[n] = 0; });

  // Puts `here` in its place. True if it stands where no way may lead (in a pool, against a wall): then the first step out of it is free, but goes through a wall only
  // if there is no other: from inside a ruin it is to go out by a gap. The first 0.8 m are not asked, or nobody could leave the wall they stand at.
  /** @param {number} ax @param {number} az @param {number} bx @param {number} bz */ const walled = (ax, az, bx, bz) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4);
    for (let i = 2; i <= n; i++) if (inBlock(ax + (bx - ax) * i / n, az + (bz - az) * i / n, 0.4)) return true;
    return false;
  };
  /** @param {Pair} here */ function setOut([x, z]) {
    px[own] = x; pz[own] = z; survey(own); close[own] = 1;
    /** @type {Set<number>} */ const out = new Set(), clear = /** @param {number} m */ m => !shut[m] && !blocked(x, z, px[m], pz[m]);
    near(x, z, m => { if (clear(m)) out.add(m); }); met(x, z, m => { if (clear(m)) out.add(m); });
    const stuck = !out.size;
    for (const wall of [walled, () => false]) for (let reach = 1; !out.size && reach < 9; reach++) near(x, z, m => { if (!shut[m] && !overTape(x, z, px[m], pz[m]) && !wall(x, z, px[m], pz[m])) out.add(m); }, reach);
    if (stuck) close[own] = 0;
    links[own] = [...out];
    return stuck;
  }
  return { at, own, px, pz, links, M, high, speed, trail, shut, close, blocked, things, setOut, ways: [], legs: new Map() };
}
// The last two stops of a race, each half a metre before a line, in its middle: outside the mouth of the finish corridor, and at the end of it.
/** @param {World} world @returns {Place[]} */
export function homeward(world) {
  return [mouthOf(world), world.lines.finish].map(l => ({ x: l.x - l.ux * 0.5, z: l.z - l.uz * 0.5 }));
}
/** @param {World} world @param {SurfaceAt} surfaceAt @returns {Work<Found[] | null>}
 * @param {{ strict?: boolean, easy?: boolean, best?: number, here?: Pair | null, left?: number[], direct?: boolean, net?: Net | null }} [asked] */
export function* findWay(world, surfaceAt, { strict = false, easy = false, best = 1, here = null, left = world.foxes.map((f, i) => i), direct = false, net = null } = {}) {
  const { finish, groundAt, fenceDist } = world;
  const { at, own, px, pz, links, M, high, speed, trail, shut, close, blocked, things, setOut, ways, legs } = net ?? (yield* netOf(world, surfaceAt, strict));
  const want = left.map(i => i + 1), END = world.foxes.length + 1, stuck = here && setOut(here);
  const home = !strict ? [END] : direct ? [END + 1] : [END, END + 1];       // the stops after the foxes

  // Dijkstra from one place, times in seconds at a run; off a trail it takes `off` times as long
  /** @param {Pair[]} heap */ const up = heap => { let i = heap.length - 1; const it = heap[i]; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= it[0]) break; heap[i] = heap[p]; i = p; } heap[i] = it; };
  /** @param {number} a @param {number} off @param {number[]} [stops] @returns {Work<Reach>} */ function* from(a, off, stops = at) {
    const t = new Float64Array(M).fill(Infinity), back = new Int32Array(M).fill(-1), /** @type {Pair[]} */ heap = [[0, a]];
    t[a] = 0;
    for (let count = 0, left = new Set(stops); heap.length;) {
      if (++count % 256 === 0) yield;
      const [d, n] = heap[0], end = /** @type {Pair} */ (heap.pop());
      if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= end[0]) break; heap[i] = heap[c]; i = c; } heap[i] = end; }
      if (d > t[n]) continue;
      if (left.delete(n) && !left.size) break;                  // the ways to all the others are known
      for (const m of links[n]) {
        if (shut[m]) continue;
        const len = Math.hypot(px[m] - px[n], pz[m] - pz[n]); if (len < 0.01) { if (d < t[m]) { t[m] = d; back[m] = n; heap.push([d, m]); up(heap); } continue; }
        const on = trail[n] && trail[m], v = on ? (speed[n] + speed[m]) / 2 : Math.min(1.05, (speed[n] + speed[m]) / 2);
        const e = d + len / (CFG.runSpeed * v * slopeSpeed((high[m] - high[n]) / len)) * (on ? 1 : off);
        if (e < t[m] && !(close[n] && close[m] && blocked(px[n], pz[n], px[m], pz[m]))) { t[m] = e; back[m] = n; heap.push([e, m]); up(heap); }
      }
    }
    return { t, to: b => { const line = []; for (let n = b; n >= 0; n = back[n]) line.push([px[n], pz[n]]); return /** @type {Pair[]} */ (line.reverse()); } };
  }
  /** @type {Reach[]} */ const quick = [], /** @type {Reach[]} */ slow = [];              // from 0, where the way begins, and from 1 on, the foxes; END is the beacon
  if (here) quick[0] = yield* from(own, 1, [...want, home[0]].map(k => at[k]));
  for (const k of [...here ? [] : [0], ...want, ...home.slice(0, -1)]) quick[k] = ways[k] ??= yield* from(at[k], 1);
  if (easy) for (const a of at.slice(0, END)) slow.push(yield* from(a, 3));
  /** @type {{ t: number, order: number[] }[]} */ const orders = [];
  let asked = 0, worst = Infinity;          // worst: no better than the `best` found so far. Eight foxes have 40320 orders, most of which are given up half-way
  /** @param {number[]} order @param {number} t @returns {Work<void>} */ function* visit(order, t) {
    const k = /** @type {number} */ (order.at(-1));
    if (++asked % 512 === 0) yield;
    if (t > worst) return;
    if (order.length > want.length) {
      orders.push({ t: home.reduce((sum, h, i) => sum + quick[i ? home[i - 1] : k].t[at[h]], t), order: [...order, ...home] });
      if (orders.length >= 120) { orders.sort((a, b) => a.t - b.t).splice(best); worst = /** @type {{ t: number }} */ (orders.at(-1)).t; }
      return;
    }
    for (const j of want) if (!order.includes(j)) yield* visit([...order, j], t + quick[k].t[at[j]]);
  }
  yield* visit([0], 0);
  orders.sort((a, b) => a.t - b.t);
  if (orders[0].t === Infinity) return null;

  // Between two stops: straight on wherever that is quicker than by the places of the net, up to AHEAD of them at a time.
  const AHEAD = 30, STEP = 1.2;             // STEP, metres: a fence is asked about within 0.7 m to either side
  // Seconds from a to b, or Infinity where the way is shut, or as soon as it is no quicker than what is known: `before` seconds to a, `most` to b by the best way so far.
  /** @param {Pair} a @param {Pair} b @param {number} before @param {number} most */ function straight([ax, az], [bx, bz], before, most) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / STEP)), d = len / n;
    let t = 0;
    for (let i = 0, was = groundAt(ax, az); i < n; i++) {
      const f = (i + 0.5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, now = groundAt(ax + (bx - ax) * (i + 1) / n, az + (bz - az) * (i + 1) / n);
      t += d / (CFG.runSpeed * surfaceAt(x, z).speed * slopeSpeed((now - was) / d) * (fenceDist(x, z) < 0.7 ? 0.3 : 1));
      if (before + t >= most) return Infinity;
      was = now;
    }
    return things.some(o => nearLine(o, ax, az, bx, bz) < o.r + 1) && blocked(ax, az, bx, bz) ? Infinity : t;
  }
  /** @param {Pair[]} line @returns {Work<Pair[]>} */ function* cutCorners(line) {
    const t = [0], back = [-1];
    for (let j = 1; j < line.length; j++) {
      t[j] = Infinity;
      for (let i = j - 1; i >= Math.max(0, j - AHEAD); i--) {
        if (t[i] + Math.hypot(line[j][0] - line[i][0], line[j][1] - line[i][1]) / (CFG.runSpeed * 1.4) >= t[j]) continue;      // not even on a road downhill
        const e = t[i] + straight(line[i], line[j], t[i], t[j]);
        if (e < t[j] || back[j] === undefined) { t[j] = e; back[j] = i; }
        yield;
      }
    }
    /** @type {Pair[]} */ const cut = []; for (let n = line.length - 1; n >= 0; n = back[n]) cut.push(line[n]);
    return cut.reverse();
  }
  /** @type {Net['legs']} */ const first = new Map(), kept = /** @param {number} a */ a => here && !a ? first : legs;       // strict: the legs with their corners cut, which several orders share, and all searches but the ones from `here`
  /** @param {Reach[]} ways @param {number[]} order @returns {Work<{ line: Pair[], ends: number[] }>} */ function* round(ways, order) {
    /** @type {Pair[]} */ const all = [], /** @type {number[]} */ ends = [];
    for (let i = 1; i < order.length; i++) {
      const a = order[i - 1], b = order[i];
      let leg = kept(a).get(a * 20 + b);
      if (!leg) { leg = ways[a].to(at[b]); if (strict) {
        const free = stuck && !a ? leg.splice(0, 1) : [];
        kept(a).set(a * 20 + b, leg = [...free, ...yield* cutCorners(leg)]);
      } }
      all.push(...leg.slice(i > 1 ? 1 : 0)); ends.push(all.length - 1);
    }
    all.push([finish.x, finish.z]);
    if (strict) ends[ends.length - 1]++;
    return { line: all, ends };
  }
  /** @type {Found[]} */ const found = [];
  for (const { t, order } of orders.slice(0, best)) found.push({ t, order: order.slice(1, -home.length).map(k => k - 1), ...yield* round(quick, order), easyLine: easy ? (yield* round(slow, order)).line : null });
  return found;
}
/** @param {Round[]} circles @param {number} x @param {number} z @param {number} more */ const within = (circles, x, z, more) => {
  for (let i = 0; i < circles.length; i++) { const o = circles[i], dx = x - o.x, dz = z - o.z, r = o.r + more; if (dx * dx + dz * dz < r * r) return true; }
  return false;
};
/** @param {Place} p @param {number} ax @param {number} az @param {number} bx @param {number} bz */ const nearLine = (p, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, f = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - ax - dx * f, p.z - az - dz * f);
};
/** @param {Pair[]} line */ export const lengthOf = line => line.reduce((sum, p, i) => i ? sum + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0, 0);

// What the map after the finish shows, and from `here` through the foxes `left` the race's map in test mode: { order, direct, line, ends, length in metres, time in seconds }, or null.
// `kept`: an object of the caller's in which the net stays for the next search.
/** @param {World} world @param {{ moveBody: MoveBody, surfaceAt: SurfaceAt }} body
 * @param {{ here?: Pair, left?: number[], direct?: boolean, kept?: { net?: Net } }} [asked] @returns {Work<QuickWay | null>} */
export function* quickestWay(world, { moveBody, surfaceAt }, { here, left, direct = false, kept = {} } = {}) {
  // The net's times are a few per cent off, more than there is between the first orders: so the first few are run.
  kept.net ??= yield* netOf(world, surfaceAt, true);
  const ways = yield* findWay(world, surfaceAt, { strict: true, best: 4, here, left, direct, net: kept.net });
  /** @type {QuickWay | null} */ let quickest = null;
  for (const { t, order, line, ends } of ways ?? []) {
    if (here && t > /** @type {Found[]} */ (ways)[0].t * 1.03) break;     // the running is most of the work of a search from `here`, which is soon done again: only the likely ones
    const { time } = /** @type {Ran} */ (yield* runAlong(moveBody, line, { near: 0.3, corner: 0.6, until: quickest?.time }));
    if (!(time >= /** @type {number} */ (quickest?.time))) quickest = { order, direct, line, ends, length: lengthOf(line), time };
  }
  return quickest;
}

// What is left of a way for someone at (x, z): from the point nearest to them on the leg to its first fox not yet `found`, to the mouth of the finish corridor, or to the finish once they are
// `home` (in at the mouth), as they have not been further. { line: from (x, z) by that point to the end, off: how far it is to it, along: how far it lies from the way's beginning }
/** @param {Pick<QuickWay, 'order' | 'direct' | 'line' | 'ends'>} way @param {(fox: number) => boolean} found @param {boolean} home @param {number} x @param {number} z @returns {{ line: Pair[], off: number, along: number }} */
export function restOf({ order, direct, line, ends }, found, home, x, z) {
  let leg = 0; while (leg < order.length && found(order[leg])) leg++;
  if (leg === order.length && home && !direct) leg++;
  let off = Infinity, along = 0, next = 0, /** @type {Pair | null} */ point = null;
  for (let i = 1, gone = 0; i <= ends[leg]; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, long = Math.hypot(dx, dz);
    if (leg === 0 || i > ends[leg - 1]) {
      const f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (long * long || 1))), d = Math.hypot(ax + dx * f - x, az + dz * f - z);
      if (d < off) { off = d; along = gone + long * f; next = i; point = [ax + dx * f, az + dz * f]; }
    }
    gone += long;
  }
  return point ? { line: [[x, z], point, ...line.slice(next)], off, along } : { line: [], off: Math.hypot(line[0][0] - x, line[0][1] - z), along: 0 };
}
