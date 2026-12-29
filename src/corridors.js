// @ts-check
// The start and the finish corridor, as the rules of IARU Region 1 (part B, 2026) have them. You run along the first from the start line (26.7), and down the
// last from the finish beacon to the finish line, that way only (29.3); between the two you may not cross a tape. No world is imported here, it is handed in,
// as src/quickest.js and the tests ask the same questions.

/** @import { Place, Line, Lines, Tape, Corridor } from './types' */
const REACH = 0.2;             // metres: how near your middle comes to a tape

// Whether the way from p to q goes over the piece from a to b.
/** @param {Place} p @param {Place} q @param {Place} a @param {Place} b */
export function crosses(p, q, a, b) {
  /** @param {Place} o @param {Place} d @param {Place} x */
  const side = (o, d, x) => (d.x - o.x) * (x.z - o.z) - (d.z - o.z) * (x.x - o.x);
  return side(a, b, p) > 0 !== side(a, b, q) > 0 && side(p, q, a) > 0 !== side(p, q, b) > 0;
}
// How far p is past a line across a corridor, in the direction you run it.
/** @param {Line} line @param {Place} p */ export const past = (line, p) => (p.x - line.x) * line.ux + (p.z - line.z) * line.uz;
const EDGE = 0.01;             // you begin on the start line itself, and may stand on it
/** @param {Line} line @param {Place} p @param {Place} q @param {number} from */ const over = (line, p, q, from) => {
  const x = p.x + (q.x - p.x) * from, z = p.z + (q.z - p.z) * from;
  return Math.hypot(x - line.x, z - line.z) <= line.half;
};
/** @param {Line} line @param {Place} p @param {Place} q */
export function crossesForward(line, p, q) {
  const s = past(line, p), t = past(line, q);
  return s < 0 && t >= 0 && over(line, p, q, s / (s - t));
}
/** @param {Line} line @param {Place} p @param {Place} q */
export function crossesBack(line, p, q) {
  const s = past(line, p) + EDGE, t = past(line, q) + EDGE;
  return s >= 0 && t < 0 && over(line, p, q, s / (s - t));
}

// Where the stakes of a corridor stand: beside its point i, to the side s (-1 or 1). The first two of the finish corridor are its mouth: beside point MOUTH, some 3 m past the
// beacon, which so stands clear of the tapes.
/** @param {Corridor} corridor @param {number} i @param {number} s @returns {Place} */
export function stakeBeside({ pts, half }, i, s) {
  const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], len = Math.hypot(b.x - a.x, b.z - a.z) || 1, side = Math.max(2, half + 0.9) * s;
  return { x: pts[i].x - (b.z - a.z) / len * side, z: pts[i].z + (b.x - a.x) / len * side };
}
/** @param {Place[]} pts */ export const mouthAt = pts => Math.min(3, pts.length - 2);
// The mouth as a line like those of the world: from stake to stake, across the way you run.
/** @param {{ corridors: Corridor[] }} world @returns {Line} */
export function mouthOf({ corridors: [, home] }) {
  const i = mouthAt(home.pts), a = stakeBeside(home, i, 1), b = stakeBeside(home, i, -1), long = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, ux: (a.z - b.z) / long, uz: (b.x - a.x) / long, half: long / 2, a, b };
}
// Whether you are in the finish corridor by its mouth, after a step from p to q: `home` is what it was before. The tapes shut its sides, so there are only two ways in,
// and whoever comes in over the finish line, from behind, is not on the way home (29.3), until they have been out and in again at the mouth.
/** @param {boolean} home @param {Line} mouth @param {Line} finish @param {Place} p @param {Place} q */ export const homeAfter = (home, mouth, finish, p, q) => crossesBack(mouth, p, q) || crossesBack(finish, p, q) ? false : home || crossesForward(mouth, p, q);

// What the corridors do to a step of the body, from `was` to where it is now (moved in place). The tapes hold it: it slides along them and round their ends.
// The start line holds as well, but only whoever would step back over it: or one step at the start would lead round all of the corridor.
// Every other end is open both ways. Gives what held: 'tape', 'start', or ''.
/** @param {{ tapes: Tape[], lines: Lines }} world @param {Place} was @param {Place} body */
export function holdBody({ tapes, lines }, was, body) {
  let held = '';
  const near = tapes.filter(({ a, b }) => Math.hypot((a.x + b.x) / 2 - body.x, (a.z + b.z) / 2 - body.z) < 6);
  const back = () => {
    if (!crossesBack(lines.start, was, body)) return false;
    const by = past(lines.start, body);
    body.x -= lines.start.ux * by; body.z -= lines.start.uz * by;
    held = 'start';
    return true;
  };
  if (!near.length) { back(); return held; }
  for (let round = 0; round < 3; round++) {        // where two pieces meet, being kept off one may push you to the other
    let moved = back();
    for (const { a, b } of near) {
      const dx = b.x - a.x, dz = b.z - a.z, long = dx * dx + dz * dz;
      const f = Math.max(0, Math.min(1, ((body.x - a.x) * dx + (body.z - a.z) * dz) / long)), x = a.x + dx * f, z = a.z + dz * f;
      const through = crosses(was, body, a, b), d = Math.hypot(body.x - x, body.z - z);
      if (d >= REACH && !through) continue;
      if (f > 0 && f < 1) {                        // back to the side you were on
        const l = Math.sqrt(long), s = Math.sign((was.x - a.x) * dz - (was.z - a.z) * dx) || 1;
        body.x = x + dz / l * REACH * s; body.z = z - dx / l * REACH * s;
      } else if (d > 1e-6) { body.x = x + (body.x - x) / d * REACH; body.z = z + (body.z - z) / d * REACH; }
      held = 'tape'; moved = true;
    }
    if (!moved) break;
  }
  if (near.some(({ a, b }) => crosses(was, body, a, b)) || crossesBack(lines.start, was, body)) { body.x = was.x; body.z = was.z; }      // in a corner too tight for that: no step at all
  return held;
}
