// npm run bearings: how far a bearing on 2 m lies, and what that does to a run. Like `npm run stamina` it judges nothing, it prints tables.
// Look at it after a change to the land, to src/twoMetres.js or to CFG.vhf.
//   npm run bearings [-- <courses a format, 20>] [table | runs: only the one or the other] [<numbers to try instead, such as hillShadow=0.8,reflect=0.4>]
// (A loss in CFG.vhf also decides where Classic's transmitters may stand, src/vhfPath.js: with other numbers for it a few courses have other places.)
// First table: on a net over each course, for each fox, the receiver is swung right round and the loudest direction held against the true one.
//   `high`: the higher third of the land with the fox in sight; `low`: the lower third; `shadow`: a hill in the way.
// Only Classic is held on 2 m, so the first table has nothing for Sprint.
// Second: a runner who knows only what the receiver gives, in Classic on both bands and in Sprint on 80 m. He turns round once when a fox comes on and again
// every 60 m, notes the direction, how broad it is and how loud, holds all he has noted against each other, and runs with the game's
// own src/body.js to where the nearest fox seems to be. He sees a flag from 15 m. Between turns he runs on; he never uses the map's paths.

import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const deg = 180 / Math.PI, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

async function oneCourse({ seed, course: format, band, tries, runOnly, tableOnly }) {
  globalThis.location = { search: `?seed=${seed}&course=${format}&mode=arcade&mute=1${band === '2m' ? '&band=2m' : ''}` };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const { CFG, HALF, CYCLE } = await import('../src/config.js');
  Object.assign(CFG.vhf, tries);
  const world = await import('../src/world.js'), { S, player, keys } = await import('../src/state.js');
  const { receiverLevel, activeFox, pathsHere } = await import('../src/receiver.js'), { moveBody } = await import('../src/body.js'), { distanceFor } = await import('../src/twoMetres.js');
  const { foxes, start, finish, beacon, groundAt, heightRange, course } = world, out = {};

  // The receiver swung right round, every 5°, then finer. 2 m: the middle of the loudest lobe, and its width at half the power.
  // 80 m: the quietest direction, and the sense to say which way. Gives { yaw, wide, strength }: strength with the gain taken off again.
  const level = yaw => { player.yaw = yaw; return receiverLevel().level; };
  const gainFor = () => { for (let i = 0; i < 40; i++) { const top = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map(i => level(i * Math.PI / 4))); if (top > 0.5 && S.gainDb > CFG.gainMin) S.gainDb -= CFG.gainStep; else if (top < 0.2 && S.gainDb < CFG.gainMax) S.gainDb += CFG.gainStep; else break; } };
  function swing() {
    gainFor();
    const N = 72, step = 2 * Math.PI / N, kept = player.yaw, all = Array.from({ length: N }, (_, i) => level(i * step));
    let yaw, wide = 0, most = Math.max(...all);
    if (band === '2m') {
      const top = all.indexOf(most), over = i => all[(top + i + N) % N] > most * 0.707;
      let l = 0, r = 0; while (l < 36 && over(-l - 1)) l++; while (r < 36 && over(r + 1)) r++;
      wide = (l + r + 1) * 5;
      yaw = (top + (r - l) / 2) * step;
      for (let i = 0; i < N; i++) { const off = Math.abs((i - top + N + 36) % N - 36); if (off > 12 && all[i] > most * 0.6) wide = Math.max(wide, 120); }      // a second lobe
    } else {
      yaw = all.indexOf(Math.min(...all)) * step;
      for (const d of [step / 2, step / 4, step / 8]) yaw = [yaw - d, yaw, yaw + d].sort((a, b) => level(a) - level(b))[0];
      S.sense = true; S.rxAngle = Math.PI / 2; const ahead = level(yaw); S.rxAngle = -Math.PI / 2; const behind = level(yaw); S.sense = false; S.rxAngle = 0;
      if (behind > ahead) yaw += Math.PI;
    }
    player.yaw = kept;
    return { yaw, wide, strength: Math.atanh(Math.min(0.9999, most)) / 10 ** (S.gainDb / 20), loud: most };
  }

  if (!runOnly && band === '2m') {
    const rows = [], heights = [], step = format === 'classic' ? 90 : 45;
    for (let z = -HALF + 20; z < HALF - 10; z += step) for (let x = -HALF + 20; x < HALF - 10; x += step) heights.push(groundAt(x, z));
    heights.sort((a, b) => a - b);
    const third = f => heights[Math.floor(f * heights.length)];
    for (let z = -HALF + 20; z < HALF - 10; z += step) for (let x = -HALF + 20; x < HALF - 10; x += step) for (let k = 0; k < 5; k++) {
      S.onlyFox = k; player.x = x; player.z = z; S.gainDb = CFG.startGain;
      const f = foxes[k], d = Math.hypot(f.x - x, f.z - z), loud = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map(i => level(i * Math.PI / 4))), s = swing(), h = groundAt(x, z), direct = pathsHere()[0].loss;
      rows.push([Math.abs(wrap(s.yaw - Math.atan2(x - f.x, z - f.z))) * deg, d, h > third(2 / 3) ? 1 : h < third(1 / 3) ? -1 : 0, direct, s.wide, loud]);
    }
    S.onlyFox = null;
    out.rows = rows;
  }

  if (tableOnly) return out;

  // ── the runner ──
  const DT = 1 / 60, CELL = format === 'classic' ? 16 : 10, N = Math.round(2 * HALF / CELL), limit = course.limitMin * 60;
  let time = 0;
  const maps = foxes.map(() => new Float32Array(N * N)), notes = foxes.map(() => 0), at = i => (i + 0.5) * CELL - HALF;
  Object.assign(S, { stamina: 1, exhausted: false, gainDb: 0, stepDist: 0, test: false }); Object.assign(player, { x: start.x, z: start.z });
  // What a note says of every place on the map. A narrow lobe is trusted, a broad or double one hardly. How loud it is, is only
  // taken as "no further than this": a hill can make a fox faint, and nothing makes it loud.
  const RELAX = 0.97;
  function note(k, s) {
    const m = maps[k], broad = band === '2m' ? s.wide : 60, sigma = (band === '2m' ? 9 : 4) / deg, lies = broad > 100 ? 0.7 : broad > 80 ? 0.45 : band === '2m' ? 0.25 : 0.01, most = band === '2m' ? distanceFor(s.strength / 2.3) : CFG.refDistance * 1.7 / s.strength;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = at(i) - player.x, dz = at(j) - player.z, d = Math.hypot(dx, dz), off = wrap(Math.atan2(-dx, -dz) - s.yaw), wide = Math.hypot(sigma, CELL * 0.5 / Math.max(CELL, d));
      m[j * N + i] = m[j * N + i] * RELAX + Math.log((1 - lies) * Math.exp(-off * off / 2 / wide / wide) + lies * 0.3) - (d > most ? Math.min(6, (d / most - 1) * 6) : 0);
    }
    notes[k]++;
  }
  function best(k) {
    const m = maps[k]; let top = 0; for (let i = 1; i < m.length; i++) if (m[i] > m[top]) top = i;
    let w = 0, x = 0, z = 0, spread = 0;
    for (let i = 0; i < m.length; i++) if (m[i] > m[top] - 4) { const p = Math.exp(m[i] - m[top]); w += p; x += p * at(i % N); z += p * at(Math.floor(i / N)); }
    x /= w; z /= w;
    for (let i = 0; i < m.length; i++) if (m[i] > m[top] - 4) spread += Math.exp(m[i] - m[top]) * Math.hypot(at(i % N) - x, at(Math.floor(i / N)) - z);
    spread /= w;
    return { x: spread < 60 ? x : at(top % N), z: spread < 60 ? z : at(Math.floor(top / N)), spread };
  }
  const found = new Array(5).fill(null);
  let last = -1, lastAt = [1e9, 0], goal = null, goalFox = -1, stand = 0, stuckAt = 0, was = [player.x, player.z], dodge = 0, heard = null, plan = 0, turns = 0;
  keys.clear();
  while (time < limit * 1.5) {
    time += DT; S.raceStart = -time;
    // the punch, and a flag in sight
    let left = 0, flag = null;
    for (let k = 0; k < 5; k++) if (found[k] === null) { const d = Math.hypot(foxes[k].x - player.x, foxes[k].z - player.z); if (d < CFG.punchRadius) { found[k] = time; plan = 0; goal = null; continue; } left++; if (d < 15) flag = foxes[k]; }
    if (!left) { goal = finish; if (Math.hypot(finish.x - player.x, finish.z - player.z) < 4) break; }
    const on = activeFox().index;
    if (stand > 0) { stand -= DT; moveStill(); continue; }
    if (left && found[on] === null && !flag && activeFox().remaining > 2 && (on !== last || Math.hypot(player.x - lastAt[0], player.z - lastAt[1]) > 60)) {
      const s = swing(); note(on, s); turns++; heard = { ...s, on, near: band === '2m' ? distanceFor(s.strength) : CFG.refDistance / s.strength }; last = on; lastAt = [player.x, player.z]; plan = 0;
      stand = 3; continue;                        // the time it takes to turn round and come back to it
    }
    if (on !== last) last = -1;
    if (flag) goal = flag;
    else if (left && (plan -= DT) <= 0) {
      plan = 4;
      // Where to: the fox that is quickest had, a doubtful place counting as further off. One that is loud now, so within 200 m, goes before all others.
      let bestOf = Infinity; goal = null;
      for (let k = 0; k < 5; k++) if (found[k] === null && notes[k]) { const b = best(k), d = Math.hypot(b.x - player.x, b.z - player.z), cost = d + 1.5 * b.spread + (k === goalFox ? -60 : 0) - (heard?.on === k && on === k && heard.near < 200 ? 250 : 0); if (cost < bestOf) { bestOf = cost; goal = b; goalFox = k; } }
      if (goal && Math.hypot(goal.x - player.x, goal.z - player.z) < 12) {         // here, and no flag: then it is not here
        const m = maps[goalFox]; for (let i = 0; i < m.length; i++) if (Math.hypot(at(i % N) - player.x, at(Math.floor(i / N)) - player.z) < 18) m[i] -= 6;
        plan = 0.5; continue;
      }
      // Where the loudest direction was broad or double he goes over higher ground, if that is about on the way.
      if (goal && band === '2m' && heard?.wide > 90 && goal.spread > 60) {
        const to = Math.atan2(goal.x - player.x, goal.z - player.z); let high = groundAt(player.x, player.z) + 3, up = null;
        for (let a = -1.2; a <= 1.21; a += 0.4) { const x = player.x + Math.sin(to + a) * 60, z = player.z + Math.cos(to + a) * 60; if (Math.abs(x) < HALF - 10 && Math.abs(z) < HALF - 10 && groundAt(x, z) > high) { high = groundAt(x, z); up = { x, z }; } }
        if (up) { goal = { ...up, spread: goal.spread }; plan = 12; }
      }
    }
    if (!goal) { moveStill(); continue; }
    if (time - stuckAt > 2) { if (Math.hypot(player.x - was[0], player.z - was[1]) < 1.5) dodge = 1.2; stuckAt = time; was = [player.x, player.z]; }
    dodge -= DT;
    player.yaw = Math.atan2(player.x - goal.x, player.z - goal.z) + (dodge > 0 ? (Math.floor(time / 7) % 2 ? 1.2 : -1.2) : 0);
    keys.add('KeyW'); S.stepDist = 0; moveBody(DT);
  }
  function moveStill() { keys.delete('KeyW'); moveBody(DT); }
  out.run = { seed, foxes: found.filter(t => t !== null).length, last: Math.max(...found.map(t => t ?? Infinity)), time, limit, turns };
  return out;
}

if (!isMainThread) parentPort.postMessage(await oneCourse(workerData));
else {
  const args = process.argv.slice(2), count = +(args.find(a => /^\d+$/.test(a)) ?? 20), runOnly = args.includes('runs'), tableOnly = args.includes('table');
  const tries = Object.fromEntries((args.find(a => a.includes('=')) ?? '').split(',').filter(Boolean).map(p => { const [k, v] = p.split('='); return [k, +v]; }));
  const make = data => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: data }); w.on('message', done); w.on('error', fail); });
  const percent = (rows, ok) => rows.length ? Math.round(rows.filter(ok).length / rows.length * 100) : '-';
  const errors = {}, runs = {};
  if (!runOnly) console.log('sprint: always on 80 m, so there is no table of bearings on 2 m');
  for (const [course, band] of [['sprint', '80m'], ['classic', '2m'], ['classic', '80m']]) {
    if (tableOnly && band !== '2m') continue;
    const queue = Array.from({ length: count }, (_, i) => i + 1), done = [];
    await Promise.all(Array.from({ length: Math.min(count, availableParallelism()) }, async () => { for (let seed; (seed = queue.shift());) done.push(await make({ seed, course, band, tries, runOnly, tableOnly })); }));
    const rows = done.flatMap(d => d.rows ?? []);
    if (rows.length) {
      const wrong = rows.filter(r => r[0] > 30);
      for (const [name, of] of [['everywhere', () => true], ['high, in sight', r => r[2] === 1 && r[3] < 10], ['low', r => r[2] === -1], ['in shadow', r => r[3] >= 14], ['within 100 m', r => r[1] < 100], ['narrow lobe', r => r[4] <= 80], ['broad or double', r => r[4] > 80]]) {
        const some = rows.filter(of);
        errors[`${course}, ${name}`] = { '% of the places': percent(rows, of), 'under 10°': percent(some, r => r[0] < 10), 'under 15°': percent(some, r => r[0] < 15), 'over 30°': percent(some, r => r[0] > 30), '% of all over 30°': percent(wrong, of), 'heard as a run begins': percent(some, r => r[5] > 0.01) };
      }
      const never = done.flatMap(d => [0, 1, 2, 3, 4].map(k => d.rows.some((r, i) => i % 5 === k && r[1] > 100 && r[0] < 15))).filter(ok => !ok).length;
      console.log(`${course}: foxes for which no place further than 100 m gives a true bearing: ${never}`);
    }
    if (tableOnly) continue;
    const all = done.map(d => d.run).sort((a, b) => a.time - b.time), five = all.filter(r => r.foxes === 5 && r.time <= r.limit), lasts = all.map(r => r.time).sort((a, b) => a - b);
    runs[`${course}, ${band}`] = { 'all five in the limit': `${five.length} of ${all.length}`, 'median time (s)': Math.round(lasts[lasts.length >> 1]), 'slowest (s)': Math.round(lasts.at(-1)), 'median share of the limit (%)': Math.round(all.map(r => r.time / r.limit * 100).sort((a, b) => a - b)[all.length >> 1]), 'bearings (median)': all.map(r => r.turns).sort((a, b) => a - b)[all.length >> 1], 'not in time': all.filter(r => !five.includes(r)).map(r => r.seed).join(' ') };
  }
  if (Object.keys(errors).length) { console.log('The loudest direction against the true one, % of the places'); console.table(errors); }
  if (!tableOnly) console.log('The runner: five foxes and the finish'); if (!tableOnly) console.table(runs);
}
