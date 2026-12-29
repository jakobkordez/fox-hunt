// npm run streams: where the streams of many courses end, and whether their water ever rises on its way down.
// Not part of `npm test`, which asks the same of its ten courses (by streamEnds() below): this counts, and names each odd one.
//   npm run streams [-- <courses a format, 300>]
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const place = p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`;

// How each stream ends: { kind: 'pool' | 'map' | 'join' | 'nowhere', off, step } (`off`: metres from the line of the stream it joins,
// `step`: how much higher its water is than that one's there), and every stretch where the water rises downstream.
export function streamEnds(world, HALF) {
  return world.streams.map((pts, s) => {
    const e = pts.at(-1), rises = [];
    let near = { off: Infinity }, length = 0;
    world.streams.forEach((o, k) => {
      if (o !== pts && (pts.into ? o === pts.into : o.into !== pts)) for (let i = 1; i < o.length; i++) {
        const a = o[i - 1], b = o[i], dx = b.x - a.x, dz = b.z - a.z, f = Math.max(0, Math.min(1, ((e.x - a.x) * dx + (e.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        const off = Math.hypot(a.x + dx * f - e.x, a.z + dz * f - e.z);
        if (off < near.off) near = { off, step: e.y - (a.y + (b.y - a.y) * f), into: k };
      }
    });
    for (let i = 1; i < pts.length; i++) {
      length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const by = pts[i].y - pts[i - 1].y;
      if (by <= 0.001) continue;
      const last = rises.at(-1);
      if (last && last.to === i - 1) { last.by += by; last.to = i; } else rises.push({ from: i - 1, to: i, by });
    }
    const kind = pts.pool && world.pools.includes(pts.pool) ? 'pool' : Math.max(Math.abs(e.x), Math.abs(e.z)) > HALF ? 'map' : near.off < 3 ? 'join' : 'nowhere';
    return { s, kind, ...near, at: place(e), points: pts.length, length, edge: world.trailEdge(e.x, e.z), marsh: !!pts.endsInMarsh, rises: rises.map(r => ({ ...r, n: pts.length, at: place(pts[r.from]), pool: pts.pool && pts[r.to].y === pts.pool.level, under: pts.slice(r.from, r.to + 1).some(p => p.under), ford: pts.slice(r.from, r.to + 1).some(p => p.ford) })) };
  });
}

// How high the lowest bank stands over the water near each join (less than 0: the water stands over it), by `ground(x, z)`, the height of the ground
// as drawn: along both streams, up to 15 m from the join, at the edge of the channel and a little outside it. Not where a stream runs under a
// trail or has just risen, and not in another stretch of channel or in the hollow of a pool.
export function banksAtJoins({ streams, pools, CHANNEL, POOL }, ground) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const inPool = (x, z) => pools.some(p => { const dx = x - p.x, dz = z - p.z; return Math.hypot((dx * p.cos + dz * p.sin) / p.rx, (dz * p.cos - dx * p.sin) / p.rz) < POOL.shore; });
  const toStream = (x, z) => {
    let least = Infinity;
    for (const s of streams) for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], dx = s[i].x - a.x, dz = s[i].z - a.z, f = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      least = Math.min(least, Math.hypot(x - a.x - dx * f, z - a.z - dz * f));
    }
    return least;
  };
  return streams.filter(s => s.into).map(pts => {
    const main = pts.into, k = main.indexOf(pts[pts.joint].on);
    let low = { over: Infinity, at: '' };
    for (const [line, from, way] of [[pts, pts.joint, -1], [main, k, -1], [main, k + 1, 1]]) for (let i = from, far = 0; i > 5 && line[i] && far <= 15; i += way) {
      const p = line[i], a = line[i - 1], b = line[i + 1] ?? p, l = dist(a, b) || 1;
      far += dist(p, line[i + way] ?? p);
      if (!p.under) for (const out of [CHANNEL.flat + CHANNEL.bank, 2.5, 3]) for (const side of [-out, out]) {
        const x = p.x - (b.z - a.z) / l * side, z = p.z + (b.x - a.x) / l * side, over = ground(x, z) - p.y;
        if (!(over >= low.over) && toStream(x, z) > out - 0.02 && !inPool(x, z)) low = { over, at: place({ x, z }) };
      }
    }
    return { ...low, shared: pts.length - pts.joint, join: place(pts[pts.joint]) };
  });
}

// How high the lowest ground beside each stream, and round each pool, stands over its water (less than 0: the water stands over it), by the same `ground(x, z)`:
// { over, at, water: 'stream' | 'pool' } for each. Along all of a stream but where it runs under a trail, at the edge of the channel and a little outside it; not in another
// stretch of channel, or in the hollow of a pool. Round a pool, in each direction, the highest ground from the furthest line of its shore to a metre beyond;
// not where a stream runs in, or where the hollow of another pool begins whose water is not the lower.
export function lowestBanks({ streams, pools, CHANNEL, POOL }, ground) {
  const EDGE = CHANNEL.flat + CHANNEL.bank, spots = [];
  const inPool = (x, z, least = -Infinity, own = null) => pools.some(p => { const dx = x - p.x, dz = z - p.z; return p !== own && p.level >= least && Math.hypot((dx * p.cos + dz * p.sin) / p.rx, (dz * p.cos - dx * p.sin) / p.rz) < POOL.shore; });
  const toStream = (x, z) => {
    let least = Infinity;
    for (const s of streams) for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], ax = x - a.x, az = z - a.z;
      if (ax * ax + az * az > 25) continue;
      const dx = s[i].x - a.x, dz = s[i].z - a.z, f = Math.max(0, Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
      least = Math.min(least, Math.hypot(ax - dx * f, az - dz * f));
    }
    return least;
  };
  const lowest = (water, list) => list.reduce((low, { over, x, z, counts }) => !(over >= low.over) && counts() ? { over, at: place({ x, z }), water } : low, { over: Infinity, at: '', water });
  for (const pts of streams) {
    const list = [];
    for (let i = 0; i < (pts.into ? pts.joint : pts.length); i++) if (!pts[i].under) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (const out of [EDGE, 2.5, 3]) for (const side of [-out, out]) {
        const x = p.x - (b.z - a.z) / l * side, z = p.z + (b.x - a.x) / l * side;
        list.push({ x, z, over: ground(x, z) - p.y, counts: () => toStream(x, z) > out - 0.02 && !inPool(x, z) });
      }
    }
    spots.push(lowest('stream', list));
  }
  for (const p of pools) spots.push(lowest('pool', Array.from({ length: 24 }, (_, s) => {
    const ex = Math.cos(s / 24 * 6.283) * p.rx, ez = Math.sin(s / 24 * 6.283) * p.rz, l = Math.hypot(ex, ez);
    const line = [0, 0.5, 1].map(further => { const k = POOL.shore + further / l; return [p.x + (ex * p.cos - ez * p.sin) * k, p.z + (ex * p.sin + ez * p.cos) * k]; }), [x, z] = line[0];
    return { x, z, over: Math.max(...line.map(o => ground(...o))) - p.level, counts: () => toStream(x, z) > EDGE - 0.02 && !line.some(o => inPool(...o, p.level, p)) };
  })));
  return spots;
}

if (!isMainThread && workerData?.streams) {
  const { seed, course } = workerData;
  globalThis.location = { search: `?seed=${seed}&course=${course}&mode=arcade&mute=1&play=1` };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const { HALF } = await import('../src/config.js'), world = await import('../src/world.js');
  parentPort.postMessage({ ends: streamEnds(world, HALF), shared: world.streams.filter(s => s.into).map(s => s.length - s.joint), crossings: world.crossings.length, pools: world.pools.length });
} else if (isMainThread) {
  const many = +(process.argv[2] ?? 300);
  const make = data => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: { ...data, streams: true } }); w.on('message', done); w.on('error', fail); });
  for (const course of ['sprint', 'classic']) {
    const queue = Array.from({ length: many }, (_, i) => i + 1), found = [];
    await Promise.all(Array.from({ length: availableParallelism() }, async () => { for (let seed; (seed = queue.shift());) found[seed] = await make({ seed, course }); }));
    const all = found.flatMap((f, seed) => f.ends.map(e => ({ seed, ...e }))), of = kind => all.filter(e => e.kind === kind), rise = all.filter(e => e.rises.length), joins = of('join');
    const sum = (list, f) => list.reduce((n, x) => n + f(x), 0), most = (list, f) => Math.max(0, ...list.map(f)).toFixed(3);
    console.log(`${course}, ${many} courses: ${all.length} streams, ${(sum(all, e => e.length) / 1000).toFixed(1)} km, ${sum(found.filter(Boolean), f => f.crossings)} crossings, ${sum(found.filter(Boolean), f => f.pools)} pools`);
    console.log(`  ends: ${of('pool').length} in a pool, ${of('map').length} off the map, ${joins.length} in another stream, ${of('nowhere').length} nowhere`);
    console.log(`  joins: ${joins.filter(e => e.off > 0.3).length} more than 0.3 m off the other's line (at most ${most(joins, e => e.off)}), ${joins.filter(e => Math.abs(e.step) > 0.01).length} with levels over 1 cm apart (at most ${most(joins, e => Math.abs(e.step))}), ${sum(found.filter(Boolean), f => f.shared.filter(n => n < 3).length)} with fewer than three points in common`);
    console.log(`  water rises on ${new Set(rise.map(e => e.seed)).size} courses, in ${sum(rise, e => e.rises.length)} places (at most ${most(rise.flatMap(e => e.rises), r => r.by)} m)`);
    for (const e of of('nowhere')) console.log(`  nowhere: course ${e.seed}, stream ${e.s} (${e.points} points) at ${e.at}: ${e.off.toFixed(1)} m from stream ${e.into}, trail's edge ${e.edge.toFixed(1)} m off${e.marsh ? ', in a marsh' : ''}`);
    for (const e of rise) for (const r of e.rises) console.log(`  rises: course ${e.seed}, stream ${e.s} at ${r.at}, points ${r.from} to ${r.to} of ${r.n}, by ${r.by.toFixed(3)} m${r.pool ? ', pool' : ''}${r.under ? ', under a trail' : ''}${r.ford ? ', ford' : ''}`);
  }
}
