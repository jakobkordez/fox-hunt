// The first lesson (?lesson=1): a page of its own on a fixed course, where a plate in the HUD says one
// thing to do at a time and goes on when it has been done. It is no run: nothing of it is saved, there is
// no time limit, and one fox sends without a pause (`S.onlyFox`, see receiver.js). It only looks at what
// the player does, and changes nothing in the world.

import { CFG, LESSON, FOX_COLORS, COURSE_COLOR } from './config.js';
import { foxes, start, beacon, finish, poolAt, vegClass } from './world.js';
import { S, player, bearings } from './state.js';
import { $, text } from './hud.js';

// ── which fox: the nearest of those 120 to 220 m from the start with no pool and no thicket on the
// straight line to it. If a course has none, the nearest of all will do ──
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function clearLine(a, b) {
  const n = Math.ceil(dist(a, b) / 2);
  for (let i = 0; i <= n; i++) {
    const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
    if (poolAt(x, z) || vegClass(x, z) === 2) return false;
  }
  return true;
}
function pickFox() {
  const near = [...foxes].sort((a, b) => dist(a, start) - dist(b, start));
  return near.find(f => dist(f, start) >= 120 && dist(f, start) <= 220 && clearLine(start, f)) ?? near[0];
}
const fox = LESSON ? pickFox() : null;
if (LESSON) S.onlyFox = foxes.indexOf(fox);

// ── what the player is doing ──
const rad = degrees => degrees * Math.PI / 180;
const NULL = rad(6), LINE = rad(10), TURNED_OFF = rad(25), CROSSING = rad(22);     // how exact the null has to be; a bearing; when you have left the null; how two bearings have to cross
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (p, from) => Math.atan2(from.x - p.x, from.z - p.z);
const offLine = a => Math.min(Math.abs(a), Math.PI - Math.abs(a));                 // from the line, whichever way along it
const heard = () => S.channel === 'beacon' ? beacon : fox;
const off = () => wrap(yawTo(heard(), player) - player.yaw);                       // how far you would have to turn to face it
const misses = b => Math.abs(wrap(yawTo(heard(), b) - b.yaw));
const drawn = () => { const color = S.channel === 'beacon' ? COURSE_COLOR : FOX_COLORS[S.onlyFox]; return bearings.filter(b => b.color === color); };
const good = () => drawn().filter(b => misses(b) < LINE);
const crossing = () => good().some((a, i, all) => all.slice(0, i).some(b => offLine(wrap(yawTo(fox, a) - yawTo(fox, b))) > CROSSING));

// What is wrong with the bearing drawn last, if anything is.
function wrongLine() {
  const last = drawn().at(-1);
  if (!last || misses(last) < LINE) return null;
  return misses(last) > Math.PI - LINE
    ? 'That line points the wrong way: what you hear is behind you. Press Z to take the line away, turn round to the other null and press Space again.'
    : 'That line misses. Press Z to take it away, turn until the tone almost fades, and press Space again.';
}
const drive = () => 10 ** (S.gainDb / 20) * CFG.refDistance / dist(heard(), player);         // how hard the receiver is driven: from 1 on it saturates
// So close that the receiver is overdriven and its null gets narrow. Not in the last metres, where the flag can be seen.
function tooLoud() {
  now.loud = dist(heard(), player) > 15 && drive() > (now.loud ? 1.3 : 2);
  return now.loud;
}
const TOO_LOUD = 'You are getting close, and the tone is too loud for a clear null. Turn the gain down with the mouse wheel or Q until the tone fades again in the null.';

// ── the steps. `done(dt)` is asked in every step of the game; `wait` is how many seconds until the hint shows ──
const HOLD = 'Hold the left mouse button (or F), then the right one (or G), and listen for which is louder.';
const DRAW = 'Louder with the left button: the fox is ahead of you. Press Space to draw a line on the map from you towards it. This line is called a bearing.';
const steps = [
  { say: () => 'You hear a fox: a hidden radio transmitter, sending Morse code. Turn with the mouse or the ← → keys. Its tone gets louder and quieter as you turn.',
    hint: 'Keep turning, all the way round. If you hear nothing, press + for more volume.', wait: 25,
    done() { now.turned += Math.abs(wrap(player.yaw - now.yaw)); now.yaw = player.yaw; return now.turned > 2; } },

  { say: () => 'Turn slowly until the tone almost fades, and stop there. This quiet spot is called the null.',
    hint: 'The Signal bar at the bottom left shows the same: stop where it is shortest. The ← → keys turn more slowly than the mouse.',
    done(dt) { now.still = !S.sense && offLine(off()) < NULL ? now.still + dt : 0; return now.still > 0.8; } },

  { say: () => now.behind ? 'Louder with the right button: the fox is behind you. Turn round, half a circle, until the tone almost fades again.'
      : offLine(off()) > TURNED_OFF && !S.sense ? 'You have turned out of the null. Turn slowly until the tone almost fades again.'
      : now.round ? `This is the other null, and the fox should now be ahead. Check it. ${HOLD}`
      : `In the null, the fox is straight ahead of you or straight behind. The two mouse buttons tell which: they are the sense buttons. ${HOLD}`,
    hint: 'Hold each button for a second or two, without turning. The Signal bar shows which is louder.',
    done(dt) {
      if (S.sense) { if (offLine(off()) < TURNED_OFF) now[S.senseDir === 1 ? 'left' : 'right'] += dt; return false; }
      const ahead = Math.abs(off()) < Math.PI / 2;
      if (now.left > 0.4 && now.right > 0.4) {
        if (ahead) return true;
        now.behind = true; now.left = now.right = 0;
      }
      if (offLine(off()) > TURNED_OFF) now.left = now.right = 0;                   // the two have to be compared in one place
      if (now.behind && Math.abs(off()) < NULL) { now.behind = false; now.round = true; }
      return false;
    } },

  { say: () => wrongLine() ?? DRAW,
    hint: 'Stand in the null with the fox ahead, then press Space. The middle mouse button does the same.',
    done: () => good().length > 0 && !wrongLine() },

  { say: () => wrongLine() ?? (!good().length ? DRAW
      : good().length > 1 ? 'These two lines start too close together to show where they cross. Run further to the side (W A S D), find the null again and press Space.'
      : 'The fox is somewhere along that line. To learn how far, run to one side of the line for about 25 seconds (W A S D). Then find the null again and press Space.'),
    hint: 'Press Tab for the big map: the arrow is you. Run across the line, not along it. Before you press Space, check with the sense buttons that the fox is ahead.', wait: 70,
    done: () => crossing() && !wrongLine() },

  { say: () => tooLoud() ? TOO_LOUD
      : !crossing() && dist(fox, player) > 15 ? wrongLine() ?? 'Your map no longer has two lines that cross at the fox. Draw them again: find the null with the fox ahead and press Space, then run to one side and do the same there.'
      : 'The fox is where the two lines cross. Run there, right up to its orange and white flag. Stop now and then to find the null again.',
    hint: 'Look at the map (Tab) for where the lines cross. If the tone gets quieter as you run, check with the sense buttons: the fox may be behind you.', wait: 80,
    done: () => false },                             // finding the fox goes on from any step, see below

  { say: () => 'You found the fox. In a real run you would now listen for the next one. Here, only the finish is left: press B to hear the finish beacon.',
    hint: 'B switches the receiver between the foxes and the finish beacon.', done: () => S.channel === 'beacon' },

  { say: () => drive() < 0.25 ? 'The beacon is far away and faint. Turn the gain up again with the mouse wheel or E.' : wrongLine() ?? 'The finish beacon is found in the same way. Turn to the null, check with the two sense buttons that the beacon is ahead, and press Space.',
    hint: 'Louder with the left button: the beacon is ahead. Louder with the right: turn round to the other null.', wait: 60,
    done: () => good().length > 0 && !wrongLine() },

  { say: () => 'Run along that line to the beacon, which is marked B on the map. From the beacon, follow the tapes to the finish.',
    hint: 'Open the big map with Tab: the arrow is you, and the tapes lead from B to the finish, the double circle.', wait: 150,
    done: () => false },                             // the finish ends the lesson, see below
];
const FOUND = 6;                                     // the first step after the fox

const READ = 2.5;                                    // seconds a step stays up at the least, so that it can be read
let step = 0, now;
export const stepNumber = () => step + 1;            // as the plate shows it
function go(to) {
  if (now) $('lesson').animate({ boxShadow: ['0 0 0 .25em #eef3e6', '0 0 0 .25em transparent'] }, 1200);
  step = to;
  now = { time: 0, ok: false, yaw: player.yaw, turned: 0, still: 0, left: 0, right: 0, behind: false, round: false, loud: false };
}
go(0);

// Once per step of the game. Says whether the lesson is over: at the finish, once the fox is found and the beacon is on.
export function teach(dt) {
  if (fox.found && step < FOUND) go(FOUND);
  // On the wrong frequency nothing counts but coming back.
  const wrong = step < FOUND ? S.channel === 'beacon' && 'This is the finish beacon, which comes later. Press B to go back to the fox.'
    : step > FOUND && S.channel === 'foxes' && 'This is the fox again, which you have found. Press B to go back to the finish beacon.';
  if (!wrong) {
    now.time += dt;
    now.ok ||= steps[step].done(dt);
    if (now.ok && now.time > READ) go(step + 1);
  }
  text('lessonStep', `First lesson · step ${step + 1} of ${steps.length}`);
  text('lessonSays', wrong || steps[step].say());
  text('lessonHint', !wrong && now.time > (steps[step].wait ?? 40) ? steps[step].hint : '');
  return step > FOUND && dist(finish, player) < CFG.finishRadius;
}
