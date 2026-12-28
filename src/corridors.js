// The start and the finish corridor, as the rules of IARU Region 1 (part B, 2026) have them. You run along the first from the start line (26.7), and down the
// last from the finish beacon to the finish line, that way only (29.3); between the two you may not cross a tape. No world is imported here, it is handed in,
// as src/quickest.js and the tests ask the same questions.

const REACH = 0.2;             // metres: how near your middle comes to a tape

// Whether the way from p to q goes over the piece from a to b.
export function crosses(p, q, a, b) {
  const side = (o, d, x) => (d.x - o.x) * (x.z - o.z) - (d.z - o.z) * (x.x - o.x);
  return side(a, b, p) > 0 !== side(a, b, q) > 0 && side(p, q, a) > 0 !== side(p, q, b) > 0;
}
// How far p is past a line across a corridor, in the direction you run it.
export const past = (line, p) => (p.x - line.x) * line.ux + (p.z - line.z) * line.uz;
const EDGE = 0.01;             // you begin on the start line itself, and may stand on it
const over = (line, p, q, from) => {
  const x = p.x + (q.x - p.x) * from, z = p.z + (q.z - p.z) * from;
  return Math.hypot(x - line.x, z - line.z) <= line.half;
};
export function crossesForward(line, p, q) {
  const s = past(line, p), t = past(line, q);
  return s < 0 && t >= 0 && over(line, p, q, s / (s - t));
}
export function crossesBack(line, p, q) {
  const s = past(line, p) + EDGE, t = past(line, q) + EDGE;
  return s >= 0 && t < 0 && over(line, p, q, s / (s - t));
}

// What the corridors do to a step of the body, from `was` to where it is now (moved in place). The tapes hold it: it slides along them and round their ends.
// The start line holds as well, but only whoever would step back over it: or one step at the start would lead round all of the corridor.
// Every other end is open both ways. Gives what held: 'tape', 'start', or ''.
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
