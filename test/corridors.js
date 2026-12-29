// Whether the two corridors of a course can be run, with the game's own body and its tapes: straight down the middle, close along either tape, and out again
// from wherever someone ends up who runs about between them. Used by every case of `npm test`. Gives a list of what is wrong.

import { holdBody, crosses, past, crossesForward, mouthOf, homeAfter } from '../src/corridors.js';

export async function corridorsRun(world, CFG) {
  const { runAlong, atOnce } = await import('../src/quickest.js'), { moveBody } = await import('../src/body.js'), { S, player, keys } = await import('../src/state.js');
  const { corridors: [out, home], stakes, tapes, lines, beacon } = world, wrong = [], DT = 1 / 60;
  const at = p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`, dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const step = dt => { S.stepDist = -99; const was = { x: player.x, z: player.z }; moveBody(dt, body => holdBody(world, was, body)); return was; };
  const run = line => {
    let over = 0, torn = 0, end = null;
    const r = atOnce(runAlong(dt => { const was = step(dt); if (tapes.some(({ a, b }) => crosses(was, player, a, b))) torn++; for (const l of [lines.away, lines.finish]) if (crossesForward(l, was, player)) over++; end = { x: player.x, z: player.z }; },
      line.map(p => [p.x, p.z]), { corner: 0.5, near: 0.3, until: 90 }));
    return { ...r, over, torn, there: end && dist(end, line.at(-1)) < 0.4 };
  };
  const open = stakes.length - 4 - tapes.length;     // two sides to each corridor, and a tape from every stake but a side's last to the next
  if (open) wrong.push(`${open} pieces of tape are missing from the corridors' sides`);
  const beyond = (l, m) => ({ x: l.x + l.ux * m, z: l.z + l.uz * m });
  const thin = pts => pts.filter((p, i) => i % 3 === 0 || i === pts.length - 1);
  for (const [name, { pts, half }, line, metres] of [['start', out, lines.away, CFG.startCorridor], ['finish', home, lines.finish, CFG.finishCorridor]]) {
    const long = pts.reduce((sum, p, i) => i ? sum + dist(p, pts[i - 1]) : 0, 0), side = Math.max(2, half + 0.9);
    if (long < metres * 0.5) wrong.push(`the ${name} corridor is only ${long.toFixed(1)} m long`);
    if (line.half * 2 < 3) wrong.push(`the line at the end of the ${name} corridor is only ${(line.half * 2).toFixed(1)} m wide`);      // 29.3
    pts.forEach((p, i) => { if (i && tapes.some(({ a, b }) => crosses(pts[i - 1], p, a, b))) wrong.push(`a tape lies across the ${name} corridor at ${at(p)}`); });
    for (const aside of [0, -1, 1]) {
      const way = pts.map((p, i) => { const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], l = dist(a, b) || 1, s = aside * (side - 0.45); return { x: p.x - (b.z - a.z) / l * s, z: p.z + (b.x - a.x) / l * s }; });
      const r = run([...thin(way), beyond(line, 0.5)]);
      if (!r.there || r.stuck && !aside || r.over !== 1 || r.torn) wrong.push(`the ${name} corridor cannot be run ${aside ? 'along a tape' : 'down its middle'}: ${r.there ? 'through' : 'not through'}, ${r.stuck} times stuck, ${r.over} times over the line, ${r.torn} times through a tape`);
    }
    // Someone who runs about in it, a new way every half second, and then wants out: always by its far end. A random source of its own, the same for each course.
    let n = 7;
    const chance = () => (n = n * 16807 % 2147483647) / 2147483647;
    for (let go = 0; go < 6; go++) {
      const from = pts[Math.floor(chance() * (pts.length - 2)) + 1];
      Object.assign(player, { x: from.x, z: from.z }); S.stamina = 1; S.exhausted = false; keys.clear(); keys.add('KeyW');
      for (let i = 0; i < 600; i++) {
        if (i % 30 === 0) player.yaw = chance() * 7;
        const was = step(DT);
        if (tapes.some(({ a, b }) => crosses(was, player, a, b))) { wrong.push(`through a tape of the ${name} corridor at ${at(player)}`); break; }
        if (past(line, player) > 3 || dist(player, pts[0]) < 1) break;
      }
      keys.clear();
      const near = pts.map((p, i) => [dist(p, player), i]).sort((a, b) => a[0] - b[0])[0][1], inside = !tapes.some(({ a, b }) => crosses(player, pts[near], a, b));
      if (!inside || past(line, player) > 0) continue;            // he has run out at an end
      const r = run([{ x: player.x, z: player.z }, ...thin(pts.slice(near)), beyond(line, 0.5)]);
      if (!r.there) wrong.push(`no way out of the ${name} corridor from ${at(player)}`);
    }
  }
  // The beacon stands at the entrance (27.8), clear of stakes and tapes on every side (27.10), and nothing is hung between it and whoever comes up to it.
  // Whoever comes in at the mouth is on the way home up to the finish line, along either tape too; whoever comes in over the line is not, until out and in again at the mouth.
  const door = mouthOf(world), side = Math.max(2, home.half + 0.9) - 0.45, ahead = home.pts.slice(4);
  const isHome = line => {
    let is = false, end = false;
    atOnce(runAlong(dt => { const was = step(dt), over = crossesForward(lines.finish, was, player); is = homeAfter(is, door, lines.finish, was, player); if (over) end = is; }, line.map(p => [p.x, p.z]), { corner: 0.5, near: 0.3, until: 120 }));
    return { is, end };
  };
  const inFront = { x: door.x - door.ux * 2, z: door.z - door.uz * 2 }, back = [beyond(lines.finish, 2), ...thin(ahead).reverse()];
  for (const s of [-1, 0, 1]) if (!isHome([inFront, { x: door.x - door.uz * side * s, z: door.z + door.ux * side * s }, ...thin(ahead), beyond(lines.finish, 0.5)]).end) wrong.push(`the finish does not count for one who comes in at the mouth (${s})`);
  if (isHome([...back, ...thin(ahead), beyond(lines.finish, 0.5)]).end) wrong.push('the finish counts for one who came in over its line');
  if (!isHome([...back, inFront, ...thin(ahead), beyond(lines.finish, 0.5)]).end) wrong.push('the finish does not count for one who went out and in again at the mouth');
  if (isHome([inFront, ...thin(ahead).slice(0, 3), inFront]).is) wrong.push('one who has left the finish corridor at its mouth is still taken to be in it');
  const mouth = home.pts[0], off = Math.min(...tapes.map(({ a, b }) => { const dx = b.x - a.x, dz = b.z - a.z, f = Math.max(0, Math.min(1, ((beacon.x - a.x) * dx + (beacon.z - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(a.x + dx * f - beacon.x, a.z + dz * f - beacon.z); }));
  if (off < 2) wrong.push(`a tape hangs ${off.toFixed(1)} m from the beacon`);
  if (dist(beacon, mouth) > 4) wrong.push(`the beacon is ${dist(beacon, mouth).toFixed(1)} m from the mouth of the finish corridor`);
  return wrong;
}
