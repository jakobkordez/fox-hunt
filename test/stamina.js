// npm run stamina: what the hills cost a runner. Not part of `npm test`: it judges nothing, it prints tables.
// Makes many courses in Node and sends a runner round each with the game's own src/body.js: W held, the
// run gait, walking only when exhausted. Look at it after a change to the land or to the stamina numbers.
//   npm run stamina [-- <courses a format, 100>]          npm run stamina -- <seed> <sprint|classic>: every straight leg of one course
//   npm run stamina -- foxoring [<courses, 40>]: a runner who goes from circle to circle and looks for the fox in each, one course at a time
//   (and with x z x z after that: the one leg between those two places, there and back)
// Three rounds, all with the foxes in the order that is quickest: `quickest` takes the quickest line over trails and
// open ground, `trails` leaves the trails only where it saves two thirds of the time, `straight` runs from point to point.
// STAMINA_BODY=<another body.js, as seen from here> runs that one instead, to compare the two.

import * as nodeModule from 'node:module';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const BODY = process.env.STAMINA_BODY ?? '../src/body.js';
const DT = 1 / 60, CFG_RUN = 3.8;          // m/s, as CFG.runSpeed

// ── in a worker: the runner, and the way round, both from src/quickest.js, which the map after the finish uses too ──
async function runner() {
  const { atOnce, runAlong } = await import('../src/quickest.js'), { moveBody } = await import(BODY);
  return (line, held, fresh, each) => atOnce(runAlong(moveBody, line, { held, fresh, each }));
}

async function oneCourse({ seed, course: format, legs }) {
  globalThis.location = { search: `?seed=${seed}&course=${format}&mode=arcade&mute=1&play=1` };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const world = await import('../src/world.js'), { surfaceAt } = await import(BODY), { atOnce, findWay } = await import('../src/quickest.js'), run = await runner();
  const { start, finish, beacon, foxes, groundAt, course } = world;
  const stops = [start, ...foxes, beacon].map(p => [p.x, p.z]);
  if (legs?.length === 4) return [legs, [...legs.slice(2), ...legs.slice(0, 2)]].map(([x, z, u, v]) => ({ a: [x, z], b: [u, v], ...run([[x, z], [u, v]]) }));
  if (legs) return stops.flatMap((a, i) => stops.flatMap((b, j) => i === j ? [] : [{ a, b, ...run([a, b]) }]));

  const [{ order, line, easyLine }] = atOnce(findWay(world, surfaceAt, { easy: true }));
  const rounds = { quickest: line, trails: easyLine, straight: [stops[0], ...order.map(i => stops[i + 1]), stops[6], [finish.x, finish.z]] };
  return Object.fromEntries(Object.entries(rounds).map(([name, line]) => {
    let climb = 0;
    for (let i = 1; i < line.length; i++) climb += Math.max(0, groundAt(...line[i]) - groundAt(...line[i - 1]));
    return [name, { ...run(line), climb, limit: course.limitMin * 60 }];
  }));
}

// Foxoring: the foxes in the best order of their circles, by the quickest way to the middle of each. There he stands and takes a bearing, runs LEG metres across it and takes
// another, and then runs a third further than straight to the fox. He stands LISTEN seconds for each bearing, and loses READ of his running time to the map.
const LISTEN = 15, LEG = 20, READ = 0.15;
async function searcher({ seed }) {
  globalThis.location = { search: `?seed=${seed}&course=foxoring&mode=arcade&mute=1&play=1` };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const world = await import('../src/world.js'), { surfaceAt } = await import(BODY), { atOnce, findWay } = await import('../src/quickest.js'), run = await runner();
  const { foxes, circles, course } = world, [{ order, line, ends }] = atOnce(findWay({ ...world, foxes: circles }, surfaceAt));
  const known = atOnce(findWay(world, surfaceAt))[0], way = [];
  let from = 0, search = 0;
  order.forEach((k, i) => {
    const c = circles[k], f = foxes[k], d = Math.hypot(f.x - c.x, f.z - c.z), ux = (f.x - c.x) / d, uz = (f.z - c.z) / d;
    const aside = [c.x - uz * LEG, c.z + ux * LEG], left = Math.hypot(f.x - aside[0], f.z - aside[1]);
    way.push(...line.slice(from, ends[i] + 1), aside, [f.x, f.z]); from = ends[i] + 1;
    search += 2 * LISTEN + left / 3 / CFG_RUN;
  });
  way.push(...line.slice(from));
  const r = run(way), limit = course.limitMin * 60, time = r.time * (1 + READ) + search;
  return { seed, 'course (m)': course.length, 'limit (min)': course.limitMin, 'runs (min)': r.time / 60, 'exhausted (s)': r.tired, 'in all (min)': time / 60, '% of limit': time / limit * 100, 'knowing all (min)': run(known.line).time / 60 };
}

// A made-up land, for what the flat and one even hillside cost: src/world.js is not made at all.
async function bench() {
  globalThis.location = { search: '?seed=1&course=classic&mute=1&play=1' };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const land = globalThis.benchLand = { high: () => 0, on: '' };
  const text = `const l = globalThis.benchLand, no = () => null; export const start = { x: 0, z: 0 }, startHeading = 0, foxes = [], beacon = {}, cabins = [], outbuildings = [], fenceLines = [], obstacles = [], blocks = [], groundAt = (x, z) => l.high(x),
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

if (!isMainThread) parentPort.postMessage(await (workerData.bench ? bench() : workerData.search ? searcher(workerData) : oneCourse(workerData)));
else {
  const [a = '100', b, ...leg] = process.argv.slice(2);
  const make = data => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: data }); w.on('message', done); w.on('error', fail); });
  const tidy = rows => console.table(rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(Math.abs(v) < 0.1 ? 4 : 2) : v]))));
  if (a === 'foxoring') {
    const rows = [], n = +(b ?? 40);
    for (let seed = 1; seed <= n; seed++) rows.push(await make({ seed, search: true }));
    const at = (name, p) => rows.map(r => r[name]).sort((x, y) => x - y)[Math.min(n - 1, Math.floor(p * n))];
    tidy(Object.keys(rows[0]).slice(1).map(name => ({ of: name, least: at(name, 0), median: at(name, 0.5), 'one in ten': at(name, 0.9), most: at(name, 1) })));
    console.log(`in time on ${rows.filter(r => r['% of limit'] <= 100).length} of ${n} courses`);
  } else if (b) {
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
