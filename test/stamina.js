// npm run stamina: what the hills cost a runner. Not part of `npm test`: it judges nothing, it prints tables.
// Makes many courses in Node and sends a runner round each with the game's own src/body.js: W held, the
// run gait, walking only when exhausted. Look at it after a change to the land or to the stamina numbers.
//   npm run stamina [-- <courses a format, 100>]          npm run stamina -- <seed> <sprint|classic>: every straight leg of one course
//   (and with x z x z after that: the one leg between those two places, there and back)
// Three rounds, all with the foxes in the order that is quickest: `quickest` takes the quickest line over trails and
// open ground, `trails` leaves the trails only where it saves two thirds of the time, `straight` runs from point to point.
// STAMINA_BODY=<another body.js, as seen from here> runs that one instead, to compare the two.

import * as nodeModule from 'node:module';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const BODY = process.env.STAMINA_BODY ?? '../src/body.js';
const DT = 1 / 60;

// ── in a worker: the runner ──
async function runner() {
  const { S, player, keys } = await import('../src/state.js'), { moveBody } = await import(BODY);
  // Along a line of points. `held`: the keys that are down.
  return function run(line, held = ['KeyW'], fresh = true, each) {
    if (fresh) { S.stamina = 1; S.exhausted = false; }
    keys.clear(); held.forEach(k => keys.add(k));
    [player.x, player.z] = line[0];
    const r = { time: 0, tired: 0, longest: 0, low: 1, stuck: 0 };
    let i = 1, spell = 0, best = Infinity, since = 0, dodge = 0;
    while (i < line.length && r.time < 6000) {
      const far = Math.hypot(line[i][0] - player.x, line[i][1] - player.z);
      if (far < (i === line.length - 1 ? 1.5 : 2)) { i++; best = Infinity; since = 0; continue; }
      if (far < best - 0.3) { best = far; since = r.time; }
      if (r.time - since > 2 && dodge <= 0) { dodge = 1; since = r.time; r.stuck++; if (r.stuck % 6 === 5 && i < line.length - 1) i++; best = Infinity; }     // up against a trunk: a step to the side
      dodge -= DT;
      player.yaw = Math.atan2(-(line[i][0] - player.x), -(line[i][1] - player.z)) + (dodge > 0 ? (r.stuck % 2 ? 1.2 : -1.2) : 0);
      S.stepDist = 0;                                 // no footstep: there is no sound here
      moveBody(DT);
      r.time += DT; r.low = Math.min(r.low, S.stamina);
      if (S.exhausted) { r.tired += DT; spell += DT; r.longest = Math.max(r.longest, spell); } else spell = 0;
      each?.(r);
    }
    return r;
  };
}

async function oneCourse({ seed, course: format, legs }) {
  globalThis.location = { search: `?seed=${seed}&course=${format}&mode=arcade&mute=1` };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const { HALF } = await import('../src/config.js'), world = await import('../src/world.js'), { surfaceAt } = await import(BODY), run = await runner();
  const { start, finish, beacon, foxes, trails, obstacles, inBlock, groundAt, fenceDist, course } = world;
  const stops = [start, ...foxes, beacon].map(p => [p.x, p.z]);
  if (legs?.length === 4) return [legs, [...legs.slice(2), ...legs.slice(0, 2)]].map(([x, z, u, v]) => ({ a: [x, z], b: [u, v], ...run([[x, z], [u, v]]) }));
  if (legs) return stops.flatMap((a, i) => stops.flatMap((b, j) => i === j ? [] : [{ a, b, ...run([a, b]) }]));

  // The places a runner can be: a grid 5 m wide, and points along the trails, which are narrower than that.
  const CELL = 5, N = Math.floor(2 * HALF / CELL) - 1, px = [], pz = [], links = [];
  const add = (x, z) => { px.push(x); pz.push(z); links.push([]); return px.length - 1; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) add((i + 1) * CELL - HALF, (j + 1) * CELL - HALF);
  const near = (x, z, fn) => {
    const ci = Math.round((x + HALF) / CELL) - 1, cj = Math.round((z + HALF) / CELL) - 1;
    for (let j = Math.max(0, cj - 1); j <= Math.min(N - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(N - 1, ci + 1); i++) fn(j * N + i);
  };
  const tie = (a, b) => { links[a].push(b); links[b].push(a); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]])
    if (i + di >= 0 && i + di < N && j + dj < N) tie(j * N + i, (j + dj) * N + i + di);
  const onTrail = new Map(), key = (x, z) => Math.floor(x / CELL) * 10000 + Math.floor(z / CELL);
  for (const { pts } of trails) {
    let was = -1, gone = Infinity;
    pts.forEach((p, i) => {
      if (i) gone += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      if (gone < 4 && i < pts.length - 1) return;
      const n = add(p.x, p.z); gone = 0;
      if (was >= 0) tie(was, n);
      near(p.x, p.z, g => tie(g, n));
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of onTrail.get(key(p.x + a * CELL, p.z + b * CELL)) ?? []) if (m !== was) tie(m, n);     // another trail that meets it here
      const k = key(p.x, p.z); if (!onTrail.has(k)) onTrail.set(k, []); onTrail.get(k).push(n);
      was = n;
    });
  }
  const at = stops.map(([x, z]) => { const n = add(x, z); near(x, z, g => tie(g, n)); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of onTrail.get(key(x + a * CELL, z + b * CELL)) ?? []) tie(m, n); return n; });
  const M = px.length, high = px.map((x, n) => groundAt(x, pz[n])), speed = new Float64Array(M), trail = new Uint8Array(M), shut = new Uint8Array(M);
  for (let n = 0; n < M; n++) {
    const s = surfaceAt(px[n], pz[n]);
    speed[n] = s.speed * (fenceDist(px[n], pz[n]) < 0.7 ? 0.5 : 1); trail[n] = s.name === 'gravel' || s.name === 'dirt';
    shut[n] = inBlock(px[n], pz[n], 0.8) || obstacles.some(o => Math.hypot(px[n] - o.x, pz[n] - o.z) < o.r + 0.5);
  }
  at.forEach(n => { shut[n] = 0; });
  const slope = g => g < -0.3 ? Math.max(0.6, 1.12 + (g + 0.3) * 2) : Math.max(0.45, Math.min(1.12, 1 - 1.8 * g));      // as in src/body.js
  // Dijkstra from one place, times in seconds at a run; off a trail it takes `off` times as long
  const from = (a, off) => {
    const t = new Float64Array(M).fill(Infinity), back = new Int32Array(M).fill(-1), heap = [[0, a]];
    t[a] = 0;
    while (heap.length) {
      const [d, n] = heap[0], last = heap.pop();
      if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; }
      if (d > t[n]) continue;
      for (const m of links[n]) {
        if (shut[m]) continue;
        const len = Math.hypot(px[m] - px[n], pz[m] - pz[n]); if (len < 0.01) { if (d < t[m]) { t[m] = d; back[m] = n; heap.push([d, m]); up(heap); } continue; }
        const own = trail[n] && trail[m], v = own ? (speed[n] + speed[m]) / 2 : Math.min(1.05, (speed[n] + speed[m]) / 2);
        const e = d + len / (3.8 * v * slope((high[m] - high[n]) / len)) * (own ? 1 : off);
        if (e < t[m]) { t[m] = e; back[m] = n; heap.push([e, m]); up(heap); }
      }
    }
    return { t, to: b => { const line = []; for (let n = b; n >= 0; n = back[n]) line.push([px[n], pz[n]]); return line.reverse(); } };
  };
  const up = heap => { let i = heap.length - 1; const it = heap[i]; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= it[0]) break; heap[i] = heap[p]; i = p; } heap[i] = it; };
  const quick = at.slice(0, 6).map(a => from(a, 1)), easy = at.slice(0, 6).map(a => from(a, 3));
  let best = { t: Infinity };
  const visit = (order, t) => {
    const k = order.at(-1);
    if (order.length === 6) { const all = t + quick[k].t[at[6]]; if (all < best.t) best = { t: all, order: [...order, 6] }; return; }
    for (let j = 1; j < 6; j++) if (!order.includes(j)) visit([...order, j], t + quick[k].t[at[j]]);
  };
  visit([0], 0);
  const round = way => [...best.order.slice(1).flatMap((b, i) => way(best.order[i], b).slice(i ? 1 : 0)), [finish.x, finish.z]];
  const rounds = { quickest: round((a, b) => quick[a].to(at[b])), trails: round((a, b) => easy[a].to(at[b])), straight: round((a, b) => [stops[a], stops[b]]) };
  return Object.fromEntries(Object.entries(rounds).map(([name, line]) => {
    let climb = 0;
    for (let i = 1; i < line.length; i++) climb += Math.max(0, groundAt(...line[i]) - groundAt(...line[i - 1]));
    return [name, { ...run(line), climb, limit: course.limitMin * 60 }];
  }));
}

// A made-up land, for what the flat and one even hillside cost: src/world.js is not made at all.
async function bench() {
  globalThis.location = { search: '?seed=1&course=classic&mute=1' };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const land = globalThis.benchLand = { high: () => 0, on: '' };
  const text = `const l = globalThis.benchLand, no = () => null; export const start = { x: 0, z: 0 }, startHeading = 0, foxes = [], beacon = {}, obstacles = [], blocks = [], groundAt = (x, z) => l.high(x),
    vegClass = () => l.on === 'grass' ? 0 : l.on === 'thicket' ? 2 : 1, trailTypeAt = () => l.on === 'road' ? { half: 1.8, speed: 1.25 } : l.on === 'path' ? { half: 0.8, speed: 1.15 } : l.on === 'small path' ? { half: 0.38, speed: 1.07 } : null,
    marshAt = () => l.on === 'marsh', fernAt = () => l.on === 'fern', waterAt = () => l.on === 'ford', poolAt = () => l.on === 'pool', fenceDist = () => 99, eachTreeNear = no;`;
  nodeModule.registerHooks({ resolve: (name, context, next) => /\/world\.js$/.test(name) ? { url: 'data:text/javascript,' + encodeURIComponent(text), shortCircuit: true } : next(name, context) });
  const { S, player, keys } = await import('../src/state.js'), { moveBody } = await import(BODY), run = await runner();
  const flat = [];
  for (const on of ['road', 'path', 'small path', 'grass', 'forest', 'fern', 'thicket', 'marsh', 'ford', 'pool']) for (const gait of ['walk', 'run', 'sprint']) {
    land.on = on; keys.clear(); keys.add('KeyW'); if (gait === 'sprint') keys.add('ShiftLeft');
    Object.assign(S, { stamina: gait === 'walk' ? 0.1 : 0.5, exhausted: gait === 'walk', stepDist: 0 }); Object.assign(player, { x: 0, z: 0, yaw: 0 });
    const was = S.stamina; moveBody(DT);
    flat.push({ on, gait, speed: Math.hypot(player.x, player.z) / DT, stamina: (S.stamina - was) / DT });
  }
  land.on = 'forest';
  const hills = [];
  for (const gait of ['run', 'sprint']) for (const grade of [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.7]) {
    const foot = -790, top = foot + 40 / grade; land.high = x => Math.max(0, Math.min(40, (x - foot) * grade));
    let gone = null, over = null, fit = null, left = 0;
    const r = run([[foot, 0], [top + 600, 0]], ['KeyW', ...(gait === 'sprint' ? ['ShiftLeft'] : [])], true, now => {
      if (gone === null && S.exhausted) gone = land.high(player.x);
      if (over === null && player.x >= top) { over = now.time; left = S.stamina; if (gait === 'sprint') keys.delete('ShiftLeft'); }
      if (over !== null && fit === null && !S.exhausted) fit = now.time - over;
    });
    hills.push({ gait, grade, climbing: over, 'empty at (m up)': gone ?? '-', 'stamina at the top': left, 'runs again after (s)': fit, 'exhausted (s)': r.tired });
  }
  return { flat, hills };
}

if (!isMainThread) parentPort.postMessage(await (workerData.bench ? bench() : oneCourse(workerData)));
else {
  const [a = '100', b, ...leg] = process.argv.slice(2);
  const make = data => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: data }); w.on('message', done); w.on('error', fail); });
  const tidy = rows => console.table(rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(Math.abs(v) < 0.1 ? 4 : 2) : v]))));
  if (b) {
    const legs = await make({ seed: +a, course: b, legs: leg.length === 4 ? leg.map(Number) : true });
    tidy(legs.sort((p, q) => q.tired - p.tired).slice(0, 8).map(l => ({ from: l.a.map(Math.round).join(', '), to: l.b.map(Math.round).join(', '), time: l.time, exhausted: l.tired, longest: l.longest, lowest: l.low })));
  } else {
    const { flat, hills } = await make({ bench: true });
    console.log('Level ground: metres a second, and stamina gained or lost a second'); tidy(flat);
    console.log('Straight up 40 m of height in forest, then level'); tidy(hills);
    for (const course of ['sprint', 'classic']) {
      const queue = Array.from({ length: +a }, (_, i) => i + 1), done = [];
      await Promise.all(Array.from({ length: availableParallelism() }, async () => { for (let seed; (seed = queue.shift());) done.push({ seed, ...await make({ seed, course }) }); }));
      const rows = [];
      for (const name of ['quickest', 'trails', 'straight']) {
        const of = (fn, p) => { const v = done.map(d => fn(d[name])).sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.floor(p * v.length))]; };
        const three = fn => [0.5, 0.9, 0.95].map(p => Math.round(of(fn, p))).join(' / ');
        rows.push({ round: name, 'climb (m)': three(r => r.climb), 'time (s)': three(r => r.time), 'exhausted (s)': three(r => r.tired), 'longest (s)': three(r => r.longest),
          'lowest stamina': [0.5, 0.1, 0.05].map(p => of(r => r.low, p).toFixed(2)).join(' / '), '% of limit': three(r => r.time / r.limit * 100), 'never exhausted (%)': Math.round(done.filter(d => !d[name].tired).length / done.length * 100),
          stuck: three(r => r.stuck) });
      }
      console.log(`${course}, ${a} courses: the median / one in ten / one in twenty`); console.table(rows);
    }
  }
}
