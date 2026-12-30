// @ts-check
// What a run was, worked out from its route: which fox was sending as you ran each piece of it, where you stood still, and what each leg came to.
// Data only: nothing of the page or of the world is imported, all of it is handed in, so that it can be tested by itself (test/analysis.js). review.js shows it.
//
// Times are seconds of the run, as the clock in the race counts them: a pause is not in them, so who is on air follows from the time alone.

/** @import { Place, Span, Moment, RoutePoint, Spell, Turn, Stop, Leg, Piece } from './types' */

// Who is on air `t` seconds into a run, and for how long yet. The cycle starts with the race. The receiver asks here too.
/** @param {number} t @param {number} slot @param {number} count */ export function turnAt(t, slot, count) {
  const cycle = slot * count, into = ((t % cycle) + cycle) % cycle, index = Math.min(count - 1, Math.floor(into / slot));
  return { index, remaining: slot - (into - index * slot) };
}

// ── the route as it was run ──
// It has a point every 4 m gone, so whoever stands still leaves only a long time between two points. Where that is `STOP` seconds or more longer than
// running those metres takes, two more points are put in half-way (at the start, before
// the first step), and the rest of the time is spent between them.
const STOP = 5;
const SLOWEST = 1, USUAL = 2;     // m/s: what a piece counts as run at goes by the quicker of its neighbours, but at least the first (a thicket on a steep slope); with no neighbour, the second
// Points { t, x, z, l, run }: `l` metres gone by then, `run`: come to from the one before (not over a gap in the route).
/** @param {number[]} r @param {number} gap */ function layOut(r, gap) {
  /** @type {RoutePoint[]} */ const points = [], n = r.length / 3, /** @type {Spell[]} */ spells = [];
  /** @param {number} i */ const long = i => Math.hypot(r[3 * i] - r[3 * i - 3], r[3 * i + 1] - r[3 * i - 2]);           // tenths of a metre, from the point before
  /** @param {number} i */ const pace = i => i > 0 && i < n && long(i) <= gap ? long(i) / Math.max(1, r[3 * i + 2] - r[3 * i - 1]) : 0;
  for (let i = 0; i < n; i++) {
    const p = { t: r[3 * i + 2] / 10, x: r[3 * i] / 10, z: r[3 * i + 1] / 10, l: 0, run: false }, q = points.at(-1);
    if (q) {
      p.t = Math.max(p.t, q.t + 1e-3);                 // the last point may have the time of the one before
      p.l = q.l;
      if (long(i) <= gap) {
        const metres = long(i) / 10, moving = metres / Math.max(SLOWEST, Math.max(pace(i - 1), pace(i + 1)) || USUAL);
        p.run = true; p.l += metres;
        if (p.t - q.t - moving >= STOP) {
          const f = i === 1 ? 0 : 0.5, mid = { x: q.x + (p.x - q.x) * f, z: q.z + (p.z - q.z) * f, l: q.l + metres * f, run: true }, from = q.t + moving * f, to = p.t - moving * (1 - f);
          points.push({ ...mid, t: from }, { ...mid, t: to });
          spells.push({ x: mid.x, z: mid.z, from, to });
        }
      }
    }
    points.push(p);
  }
  return { points, spells };
}
/** @param {Moment} p @param {Moment} q @param {number} t @returns {Moment} */ const between = (p, q, t) => { const f = Math.max(0, Math.min(1, (t - p.t) / (q.t - p.t))); return { t, x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f, l: p.l + (q.l - p.l) * f }; };
/** @param {Span} a @param {Span} b */ const overlap = (a, b) => Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from));
/** @param {Place[]} pts */ const lengthOf = pts => pts.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0, 0);

// Whoever creeps on a little between two spells of standing has made one stop of them, or the marks would lie on each other.
const NEAR = 10, SOON = 5;
/** @param {Spell[]} spells @param {Turn[]} turns @returns {Stop[]} */ function stopsOf(spells, turns) {
  /** @type {{ spells: Spell[] }[]} */ const stops = [];
  for (const s of spells) {
    const last = stops.at(-1), before = last?.spells.at(-1);
    if (before && s.from - before.to < SOON && Math.hypot(s.x - before.x, s.z - before.z) < NEAR) /** @type {{ spells: Spell[] }} */ (last).spells.push(s); else stops.push({ spells: [s] });
  }
  return stops.map(({ spells: all }) => {
    const { x, z } = all.reduce((a, b) => b.to - b.from > a.to - a.from ? b : a), /** @type {Stop['parts']} */ parts = [];
    for (const { fox, from, to } of turns) {
      const time = all.reduce((sum, s) => sum + overlap(s, { from, to }), 0), same = parts.find(p => p.fox === fox);
      if (time > 0) { if (same) same.time += time; else parts.push({ fox, time }); }
    }
    return { x, z, from: all[0].from, to: /** @type {Spell} */ (all.at(-1)).to, time: all.reduce((sum, s) => sum + s.to - s.from, 0), parts };
  });
}

// The turns of a format whose foxes send one after the other: { fox, from, to }.
/** @param {number} end @param {number} slot @param {number} count */ function turnsOf(end, slot, count) {
  /** @type {Turn[]} */ const turns = [];
  for (let n = 0; n * slot < end; n++) turns.push({ fox: turnAt((n + 0.5) * slot, slot, count).index, from: n * slot, to: Math.min(end, (n + 1) * slot) });
  return turns;
}
// Where all send at once (Foxoring), what comes after one another is which fox could be heard: `heard(x, z)` says the strongest there, -1 for none.
/** @param {RoutePoint[]} points @param {number} end @param {(x: number, z: number) => number} heard */ function hearingOf(points, end, heard) {
  const turns = [{ fox: heard(points[0].x, points[0].z), from: 0, to: end }];
  /** @param {number} t @param {number} fox */ const change = (t, fox) => { if (fox === /** @type {Turn} */ (turns.at(-1)).fox) return; /** @type {Turn} */ (turns.at(-1)).to = t; turns.push({ fox, from: t, to: end }); };
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i], was = /** @type {Turn} */ (turns.at(-1)).fox, fox = heard(q.x, q.z);
    if (fox === was) continue;
    let from = p.t, to = q.t;
    if (q.run) while (to - from > 0.02) { const t = (from + to) / 2, { x, z } = between(p, q, t); if (heard(x, z) === was) from = t; else to = t; }
    change(to, fox);
  }
  return turns;
}

// `route` as in S.route, with `gap` the longest step that was run (both in tenths); `punches` [{ code, t }] in their order, `time` the final time in whole seconds;
// `foxes` [{ code, x, z }]; `out` and `home` the points of the two corridors, both in the direction they are run. `slot`: the seconds of a turn, or `heard` (above) where nobody takes turns.
// Gives null if there is nothing to go by.
/** @param {{ route: number[], gap: number, punches: { code: string, t: number }[], time: number, foxes: (Place & { code: string })[], out: Place[], home: Place[],
 *   slot?: number, heard?: (x: number, z: number) => number }} run */
export function analyse({ route, gap, punches, time, foxes, out, home, slot, heard }) {
  if (route.length < 6) return null;
  const { points, spells } = layOut(route, gap), end = Math.max(time, /** @type {RoutePoint} */ (points.at(-1)).t);
  const turns = slot ? turnsOf(end, slot, foxes.length) : hearingOf(points, end, /** @type {(x: number, z: number) => number} */ (heard));
  /** @param {number} t */ const last = t => { let a = 0, b = points.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (points[m].t <= t) a = m; else b = m - 1; } return a; };
  // Where you were: { x, z, l, yaw }, `yaw` the way you were running, or had come. In a gap of the route you stay where it broke off.
  /** @param {number} t */ function at(t) {
    const i = last(t), p = points[i], q = points[i + 1], here = q?.run ? between(p, q, t) : { t, x: p.x, z: p.z, l: p.l };
    let k = Math.min(i + 1, points.length - 1);
    while (k > 1 && !(points[k].run && points[k].l > points[k - 1].l)) k--;
    return { ...here, yaw: Math.atan2(points[k - 1].x - points[k].x, points[k - 1].z - points[k].z) };          // yaw 0 looks along -z
  }
  /** @param {number} t */ const speed = (t, wide = 1.5) => { const from = Math.max(0, t - wide), to = Math.min(end, t + wide); return (at(to).l - at(from).l) / (to - from); };

  // The legs, by the whole seconds of the splits on the result. A straight line leads through the corridors, as there is no other way; it is what the course's own length is counted by.
  /** @type {Leg[]} */ const legs = [], whole = /** @param {number} t */ t => Math.floor(Math.max(0, t));
  for (const [k, goal] of [...punches.map(p => foxes.findIndex(f => f.code === p.code)), -1].entries()) {
    const from = k ? punches[k - 1].t : 0, to = goal < 0 ? end : punches[k].t, span = { from, to };
    const straight = lengthOf([...(k ? [foxes[legs[k - 1].goal]] : out), ...(goal < 0 ? home : [foxes[goal]])]), length = at(to).l - at(from).l, seconds = (goal < 0 ? time : whole(to)) - whole(from);
    const its = turns.filter(t => goal >= 0 && t.fox === goal && overlap(t, span) > 0);
    legs.push({ goal, from, to, time: seconds, length, straight, standing: spells.reduce((sum, s) => sum + overlap(s, span), 0), turns: its.length, heard: its.reduce((sum, t) => sum + overlap(t, span), 0) });
  }
  /** @param {'length' | 'straight' | 'standing'} name */ const sum = name => legs.reduce((all, leg) => all + leg[name], 0), total = { time, length: sum('length'), straight: sum('straight'), standing: sum('standing') };

  // The route cut at every change of turn and of leg: { fox, leg, from, to, lines }, a line being a list of points. More than one only where the route has a gap, none for a turn you stood through.
  const cuts = [...new Set([...turns, ...legs].map(s => s.from).concat(end))].sort((a, b) => a - b), /** @type {Piece[]} */ pieces = [];
  let i = 1, turn = 0, leg = 0;
  for (let c = 1; c < cuts.length; c++) {
    const from = cuts[c - 1], to = cuts[c], /** @type {Moment[][]} */ lines = [];
    while (turns[turn + 1]?.from <= from) turn++;
    while (legs[leg + 1]?.from <= from) leg++;
    while (i < points.length && points[i].t <= from) i++;
    /** @type {Moment[] | null} */ let line = null;
    for (let j = i; j < points.length && points[j - 1].t < to; j++) {
      const p = points[j - 1], q = points[j];
      if (!q.run) { line = null; continue; }
      if (q.l === p.l) continue;
      if (!line) lines.push(line = [between(p, q, Math.max(from, p.t))]);
      line.push(between(p, q, Math.min(to, q.t)));
    }
    pieces.push({ fox: turns[turn].fox, leg, from, to, lines });
  }

  // The moment you were nearest to a place, at most `within` metres off it; null if you were not. Where you came by more than once, those close to the moment `t` have a little the better of it.
  /** @param {number} x @param {number} z @param {number} within @param {number} t */ function near(x, z, within, t) {
    let best = null, least = within;
    for (let j = 1; j < points.length; j++) {
      const p = points[j - 1], q = points[j], dx = q.x - p.x, dz = q.z - p.z, long = dx * dx + dz * dz;
      if (!q.run) continue;
      const f = long ? Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / long)) : 0, d = Math.hypot(p.x + dx * f - x, p.z + dz * f - z), then = p.t + (q.t - p.t) * f;
      if (d > within) continue;
      const cost = d + within / 3 * Math.min(1, Math.abs(then - t) / 60);
      if (best === null || cost < least) { least = cost; best = then; }
    }
    return best;
  }
  return { end, turns, pieces, stops: stopsOf(spells, turns), legs, total, at, speed, near, turnAt: /** @param {number} t */ t => turns.findLast(s => s.from <= t) ?? turns[0] };
}
