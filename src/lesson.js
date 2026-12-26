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
const NULL = rad(8), LINE = rad(10), TURNED_OFF = rad(25), CROSSING = rad(22);     // how exact the null has to be; a bearing; when you have left the null; how two bearings have to cross
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (p, from) => Math.atan2(from.x - p.x, from.z - p.z);
const offLine = a => Math.min(Math.abs(a), Math.PI - Math.abs(a));                 // from the line, whichever way along it
const heard = () => S.channel === 'beacon' ? beacon : fox;
const off = () => wrap(yawTo(heard(), player) - player.yaw);                       // how far you would have to turn to face it
const misses = b => Math.abs(wrap(yawTo(heard(), b) - b.yaw));
const drawn = () => { const color = S.channel === 'beacon' ? COURSE_COLOR : FOX_COLORS[S.onlyFox]; return bearings.filter(b => b.color === color); };
const good = () => drawn().filter(b => misses(b) < LINE);
const crossing = () => good().some((a, i, all) => all.slice(0, i).some(b => offLine(wrap(yawTo(fox, a) - yawTo(fox, b))) > CROSSING));

// Far enough to the side of a good line for a second one to cross it.
const aside = () => good().some(b => offLine(wrap(yawTo(fox, b) - yawTo(fox, player))) > CROSSING + rad(3));

// What is wrong with the bearing drawn last, if anything is. One from before this step does not count: nobody had asked for it.
function wrongLine() {
  const last = drawn().at(-1);
  if (!last || now.before.has(last) || misses(last) < LINE) return null;
  return misses(last) > Math.PI - LINE
    ? 'That line points the wrong way: what you hear is behind you. Press Z to take the line away, turn round to the other null and press Space again.'
    : 'That line misses. Press Z to take it away, turn until the tone almost fades, and press Space again.';
}
const drive = () => 10 ** (S.gainDb / 20) * CFG.refDistance / dist(heard(), player);         // how hard the receiver is driven: from 1 on it saturates
// Turned up so far, or so close, that the null gets narrow. Not in the last metres, where the flag can be seen.
function tooLoud() {
  now.loud = dist(heard(), player) > 15 && drive() > (now.loud ? 1.3 : 2);
  return now.loud;
}
function tooFaint() {
  now.faint = drive() < (now.faint ? 0.2 : 0.12);
  return now.faint;
}
const TOO_LOUD = 'The receiver is turned up too high for a clear null. Turn the gain down with the mouse wheel or Q until the tone fades again in the null.';
const CLOSE = 'You are getting close, and the tone is too loud for a clear null. Turn the gain down with the mouse wheel or Q.';
const TOO_FAINT = 'The tone is too faint. Turn the gain up with the mouse wheel or E.';

// Standing in the null, whichever of the two, and not just turning past it.
function resting(dt) {
  now.still = !S.sense && offLine(off()) < NULL ? now.still + dt : 0;
  return now.still > 0.8;
}
// Running the wrong way: 30 m further off than you have been in this step, until you have come 10 m back.
function leaving() {
  const d = dist(heard(), player);
  now.near = Math.min(now.near, d); now.far = Math.max(now.far, d);
  if (!now.leaving && d > now.near + 30) { now.leaving = true; now.far = d; }
  if (now.leaving && d < now.far - 10) { now.leaving = false; now.near = d; }
  return now.leaving;
}

// ── the steps. `done(dt)` is asked in every step of the game; `wait` is how many seconds until the hint shows ──
const HOLD = 'Hold the left mouse button (or F), then the right (or G). Which is louder?';
const DRAW = 'Louder with the left button: the fox is ahead. Press Space to draw a line on the map from you towards it. This line is called a bearing.';
const steps = [
  { say: () => 'You hear a fox: a hidden radio transmitter, sending Morse code. Turn all the way round, with the mouse or the ← → keys. The tone gets louder and quieter.',
    hint: () => 'If the mouse does not turn you, click in the picture. If you hear nothing, press + for more volume.', wait: 20, read: 5,
    done() { now.turned += Math.abs(wrap(player.yaw - now.yaw)); now.yaw = player.yaw; return now.turned > Math.PI; } },      // half a circle has both a loud side and a null in it

  { say: () => 'Turn slowly until the tone almost fades, and stop there. This quiet spot is called the null.',
    hint: () => 'The Signal bar at the bottom left shows the same: stop where it is shortest. The ← → keys turn more slowly than the mouse.', read: 5,
    done: resting },

  { say: () => now.behind ? 'Louder with the right button: the fox is behind you. Turn round, half a circle, until the tone almost fades again.'
      : offLine(off()) > TURNED_OFF && !S.sense ? 'You have turned out of the null. Turn slowly until the tone almost fades again.'
      : now.round ? `This is the other null, so the fox should now be ahead. Check it. ${HOLD}`
      : `This is the null: the fox is straight ahead or straight behind. The two sense buttons tell which. ${HOLD}`,
    hint: () => now.behind ? 'There are two nulls, half a circle apart. Turn until the tone has been loud and fades again, and stop there.'
      : 'Hold one button at a time, for a second or two, without turning. The Signal bar shows which is louder.',
    done(dt) {
      if (S.sense) { if (offLine(off()) < TURNED_OFF) now[S.senseDir === 1 ? 'left' : 'right'] += dt; now.still = 0; return false; }
      const ahead = Math.abs(off()) < Math.PI / 2;
      if (now.left > 0.4 && now.right > 0.4) {
        if (ahead) return true;
        now.behind = true; now.left = now.right = now.time = 0;
      }
      if (offLine(off()) > TURNED_OFF) now.left = now.right = 0;                   // the two have to be compared in one place
      if (resting(dt) && now.behind && ahead) { now.behind = false; now.round = true; now.time = 0; }
      return false;
    } },

  { say: () => wrongLine() ?? DRAW,
    hint: () => 'Stand in the null with the fox ahead, then press Space. The middle mouse button does the same.',
    done: () => good().some(b => !now.before.has(b)) && !wrongLine() },

  { say: () => wrongLine() ?? (!good().length ? DRAW
      : aside() ? 'That is far enough. Find the null again, check with the sense buttons that the fox is ahead, and press Space.'
      : good().length > 1 ? 'These two lines start too close together. Run further sideways (A or D), then find the null again and press Space.'
      : 'The fox is somewhere along that line. A second line from another place shows where. Run sideways, with A or D, for about 25 seconds.'),
    hint: () => aside() ? 'Turn until the tone almost fades. If it is louder with the right button, turn round to the other null. Then press Space.'
      : 'Press Tab for the big map: the arrow is you. Run away from the line, not along it.', wait: 45,
    done() {
      if (!now.aside && aside()) { now.aside = true; now.time = 0; }
      return crossing() && !wrongLine();
    } },

  { say: () => tooLoud() ? CLOSE
      : !crossing() && dist(fox, player) > 15 ? wrongLine() ?? 'Your map no longer has two lines that cross at the fox. Draw them again: one here, and one from further to the side.'
      : leaving() ? 'The fox is getting further away. Stop, find the null and check with the sense buttons: the fox may be behind you.'
      : 'The fox is where the two lines cross. Run there, right up to its orange and white flag. Stop now and then to find the null again.',
    hint: () => 'Press Tab for the big map: the arrow is you. Run to where the lines cross, then look for the flag.', wait: 60,
    done: () => false },                             // finding the fox goes on from any step, see below

  { say: () => 'You found the fox. In a real run you would now listen for the next one. Here, only the finish is left: press B to hear the finish beacon.',
    hint: () => 'B switches the receiver between the foxes and the finish beacon.', done: () => S.channel === 'beacon' },

  { say: () => wrongLine() ?? 'The finish beacon is found in the same way. Turn to the null, check with the two sense buttons that the beacon is ahead, and press Space.',
    hint: () => 'Louder with the left button: the beacon is ahead. Louder with the right: turn round to the other null.', wait: 45,
    done: () => good().some(b => !now.before.has(b)) && !wrongLine() },

  { say: () => now.there ? 'This is the beacon. Now follow the red and white tapes to the finish.'
      : leaving() ? 'The beacon is getting further away. Stop, find the null and check with the sense buttons: the beacon may be behind you.'
      : 'Run along that line to the beacon. It is the circle marked B on the map, and has an orange and white flag too.',
    hint: () => now.there ? 'Press Tab for the big map: the arrow is you, and the finish is the double circle.'
      : 'Press Tab for the big map: the arrow is you. Run to the circle marked B.', wait: 45,
    done() { if (!now.there && dist(beacon, player) < 12) { now.there = true; now.time = 0; } return false; } },      // the finish ends the lesson, see below
];
const FOUND = 6;                                     // the first step after the fox

const READ = 2.5;                                    // seconds a step stays up at the least, so that it can be read: `read` says more for one that can be passed by chance
let step = 0, now;
export const stepNumber = () => step + 1;            // as the plate shows it
function go(to) {
  if (now) $('lesson').animate({ boxShadow: ['0 0 0 .25em #eef3e6', '0 0 0 .25em transparent'] }, 1200);
  step = to;
  now = { time: 0, ok: false, before: new Set(bearings), yaw: player.yaw, turned: 0, still: 0, left: 0, right: 0, behind: false, round: false,
    loud: false, faint: false, aside: false, near: Infinity, far: 0, leaving: false, there: false };
}
go(0);

// Once per step of the game. Says whether the lesson is over: at the finish, once the fox is found and the beacon is on.
export function teach(dt) {
  if (fox.found && step < FOUND) go(FOUND);
  // On the wrong frequency nothing counts but coming back.
  const wrong = step < FOUND ? S.channel === 'beacon' && 'This is the finish beacon, which comes later. Press B to go back to the fox.'
    : step > FOUND && S.channel === 'foxes' && 'This is the fox again, which you have found. Press B to go back to the finish beacon.';
  // Nor does it with a tone that can hardly be heard. Before the fox is near, one that is too loud is only spoken of.
  const faint = !wrong && step !== FOUND && !now.there && tooFaint() && TOO_FAINT;
  if (!wrong && !faint) {
    now.time += dt;
    now.ok ||= steps[step].done(dt);
    if (now.ok && now.time > (steps[step].read ?? READ)) go(step + 1);
  }
  text('lessonStep', `First lesson · step ${step + 1} of ${steps.length}`);
  text('lessonSays', wrong || faint || (step < 5 || step === FOUND + 1) && tooLoud() && TOO_LOUD || steps[step].say());
  text('lessonHint', !wrong && !faint && now.time > (steps[step].wait ?? 25) ? steps[step].hint() : '');
  return step > FOUND && dist(finish, player) < CFG.finishRadius;
}
