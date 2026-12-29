// Part of npm test: is a run taken apart rightly (src/analysis.js)? Made-up runs on made-up courses, for which it can be said beforehand what has to come out.

import { analyse, turnAt } from '../src/analysis.js';

const GAP = 120, foxes = [{ code: 'A', x: 100, z: 0 }, { code: 'B', x: 100, z: 100 }, { code: 'C', x: 0, z: 100 }];
// A route as S.route has it, from [metres, metres, seconds to stand there]: run at `pace`, with a point every 4 m, as record() makes them.
function walk(stations, pace = 4) {
  const route = [];
  let t = 0, last = null;
  const note = (x, z) => { route.push(Math.round(x * 10), Math.round(z * 10), Math.round(t * 10)); last = [x, z]; };
  stations.forEach(([x, z, stand = 0], i) => {
    if (!i) note(x, z);
    else {
      const [x0, z0] = stations[i - 1], long = Math.hypot(x - x0, z - z0), from = t;
      for (let d = 0.1; d <= long + 1e-9; d += 0.1) {
        t = from + d / pace;
        const px = x0 + (x - x0) * d / long, pz = z0 + (z - z0) * d / long;
        if (Math.hypot(px - last[0], pz - last[1]) >= 4 - 1e-6) note(px, pz);
      }
      t = from + long / pace;
    }
    t += stand;
  });
  note(...stations.at(-1));
  return { route, time: Math.floor(t) };
}
const course = { gap: GAP, foxes, out: [{ x: 0, z: 0 }, { x: 10, z: 0 }], home: [{ x: 0, z: 0 }, { x: 0, z: -20 }], slot: 12 };
const long = line => line.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) : 0, 0);

export function checkAnalysis() {
  const problems = [];
  let name = '', checks = 0;
  const is = (what, got, wanted, by = 1e-9) => { checks++; if (!(typeof wanted === 'number' ? Math.abs(got - wanted) <= by : JSON.stringify(got) === JSON.stringify(wanted))) problems.push(`${name}: ${what} is ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`); };
  // What holds for any run: nothing is lost between the pieces, the legs and the turns.
  const holds = a => {
    const sum = (list, value) => list.reduce((all, x) => all + value(x), 0);
    is('time of the legs together', sum(a.legs, l => l.time), a.total.time);
    is('length of the legs together', sum(a.legs, l => l.length), a.at(a.end).l, 1e-6);
    is('length of the pieces together', sum(a.pieces, p => sum(p.lines, long)), a.at(a.end).l, 1e-6);
    a.legs.forEach((l, i) => is(`length of the pieces of leg ${i}`, sum(a.pieces.filter(p => p.leg === i), p => sum(p.lines, long)), l.length, 1e-6));
    is('time of the pieces together', sum(a.pieces, p => p.to - p.from), a.end, 1e-6);
    is('gaps between the turns', a.turns.filter((t, i) => t.from !== (i ? a.turns[i - 1].to : 0)).length + (a.turns.at(-1).to !== a.end), 0);
    is('pieces of another fox than was on air', a.pieces.filter(p => a.turnAt((p.from + p.to) / 2).fox !== p.fox).length, 0);
    is('stops whose shares do not add up', a.stops.filter(s => Math.abs(sum(s.parts, p => p.time) - s.time) > 1e-6).length, 0);
    is('jumps within a line', sum(a.pieces.flatMap(p => p.lines), line => line.filter((p, i) => i && (p.t < line[i - 1].t || Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) > GAP / 10)).length), 0);
  };

  name = 'whose turn it is';
  for (const [t, index, remaining] of [[0, 0, 12], [11.5, 0, 0.5], [12, 1, 12], [35.9, 2, 0.1], [36, 0, 12], [-1, 2, 1], [3600 + 13, 1, 11]]) is(`at ${t} s`, Object.values(turnAt(t, 12, 3)).map(v => +v.toFixed(6)), [index, remaining]);

  name = 'a run round all three';
  {
    const { route, time } = walk([[0, 0], [100, 0], [100, 100], [0, 100], [0, 0], [0, -20]]), a = analyse({ ...course, route, time, punches: [{ code: 'A', t: 25 }, { code: 'B', t: 50 }, { code: 'C', t: 75.6 }] });
    holds(a);
    is('time', time, 105); is('length', a.total.length, 420, 0.1);
    // A turn of 12 s at 4 m/s is 48 m: the line is cut there, half-way between two points of the route or not.
    is('first cut', [a.pieces[0].to, a.pieces[1].from, a.pieces[0].fox, a.pieces[1].fox], [12, 12, 0, 1]);
    is('place of the first cut', a.pieces[0].lines[0].at(-1).x, 48, 0.2);
    is('place of the next', [a.pieces[1].lines[0][0].x], [a.pieces[0].lines[0].at(-1).x]);
    is('where it is at 25.5 s', a.at(25.5).z, 2, 0.2);
    is('speed', a.speed(18), 4, 0.1);
    is('way it runs', a.at(10).yaw, -Math.PI / 2, 1e-6);
    is('goals', a.legs.map(l => l.goal), [0, 1, 2, -1]); is('times', a.legs.map(l => l.time), [25, 25, 25, 30]);
    is('straight', a.legs.map(l => Math.round(l.straight)), [100, 100, 100, 120]);
    is('turns of the goal', a.legs.map(l => l.turns), [1, 1, 1, 0]);
    is('stops', a.stops, []);
    is('nearest to 60, 3', a.near(60, 3, 5, 0), 15, 0.1); is('nearest to a place far off', a.near(60, 30, 5, 0), null);
  }

  name = 'a stop over several turns';
  {
    const { route, time } = walk([[0, 0], [40, 0, 40], [100, 0], [0, 0], [0, -20]]), a = analyse({ ...course, route, time, punches: [{ code: 'A', t: 66 }] });
    holds(a);
    is('stops', a.stops.length, 1);
    const [s] = a.stops;
    is('its time', s.time, 40, 0.3); is('its place', s.x, 40, 4.1);
    is('who sent in it', s.parts.map(p => p.fox), [0, 1, 2]);                     // 10 to 50 s: 2 s of fox 1, 12 of fox 2, 12 of fox 3, 12 of fox 1 and 2 of fox 2
    s.parts.forEach((p, i) => is(`share of fox ${i + 1}`, p.time, [14, 14, 12][i], 0.6));
    is('speed in it', a.speed(30), 0); is('time standing', a.legs.map(l => Math.round(l.standing)), [40, 0]);
    is('a turn stood through', a.pieces.find(p => p.from === 24).lines, []);
  }

  name = 'standing at the start';
  {
    const { route, time } = walk([[0, 0, 20], [100, 0], [0, 0], [0, -20]]), a = analyse({ ...course, route, time, punches: [] });
    holds(a);
    is('the stop', a.stops.map(s => [s.x, s.from, Math.round(s.to)]), [[0, 0, 20]]); is('speed at first', a.speed(0), 0);
  }

  name = 'stops close together, and one too short';
  {
    const { route, time } = walk([[0, 0], [40, 0, 10], [44, 0, 8], [70, 0, 3], [90, 0, 9], [100, 0]]), a = analyse({ ...course, route, time, punches: [] });
    holds(a);
    is('stops', a.stops.map(s => Math.round(s.time)), [18, 9]);
  }

  name = 'no fox found';
  {
    const { route, time } = walk([[0, 0], [100, 50], [0, 0], [0, -20]]), a = analyse({ ...course, route, time, punches: [] });
    holds(a);
    is('legs', a.legs.map(l => [l.goal, l.time]), [[-1, time]]); is('straight', a.legs[0].straight, 40, 1e-6);
  }

  name = 'one fox missing';
  {
    const { route, time } = walk([[0, 0], [0, 100], [100, 100], [0, 0], [0, -20]]), a = analyse({ ...course, route, time, punches: [{ code: 'C', t: 25.04 }, { code: 'B', t: 49.97 }] });
    holds(a);
    is('goals', a.legs.map(l => l.goal), [2, 1, -1]); is('times', a.legs.map(l => l.time), [25, 24, time - 49]);
  }

  name = 'a gap in the route';
  {
    const { route, time } = walk([[0, 0], [100, 0], [100, 100]]);
    for (let i = route.length / 2 | 0, j = i - i % 3; j < route.length; j += 3) route[j] += 900;       // from there on 90 m further off
    const a = analyse({ ...course, route, time, punches: [] });
    holds(a);
    is('length', a.total.length, 196, 4.1); is('pieces in two', a.pieces.filter(p => p.lines.length === 2).length, 1);
    is('stops', a.stops, []);
  }

  name = 'nothing to go by';
  is('no route', analyse({ ...course, route: [], time: 10, punches: [] }), null);
  is('one point', analyse({ ...course, route: [0, 0, 0], time: 10, punches: [] }), null);
  { const a = analyse({ ...course, route: [0, 0, 0, 40, 0, 10, 41, 0, 10], time: 1, punches: [] }); holds(a); is('two points at one time', a.total.length, 4.1, 1e-6); }

  name = 'foxoring';
  {
    const heard = (x, z) => foxes.findIndex(f => Math.hypot(f.x - x, f.z - z) < 30), { route, time } = walk([[0, 0], [100, 0, 20], [100, 100], [0, 0], [0, -20]]);
    const a = analyse({ ...course, slot: 0, heard, route, time, punches: [{ code: 'A', t: 24.5 }, { code: 'B', t: 70 }] });
    holds(a);
    is('who could be heard', a.turns.map(t => t.fox), [-1, 0, -1, 1, -1]);
    [17.5, 52.5, 62.5, 77.5].forEach((t, i) => is(`change ${i + 1}`, a.turns[i + 1].from, t, 0.1));
    a.legs.forEach((l, i) => is(`time the goal of leg ${i} could be heard`, l.heard, [7, 7.5, 0][i], 0.1));
    is('who could be heard at the stop', a.stops.map(s => s.parts.map(p => p.fox)), [[0]]);
  }

  console.log(`${problems.length ? 'FAIL' : 'ok  '}  analysis of a run: ${checks} checks${problems.map(p => '\n        ' + p).join('')}`);
  return problems.length;
}
