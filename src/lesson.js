// The first lesson (?lesson=1): a page of its own on a fixed course, where a plate in the HUD says one
// thing to do at a time and goes on when it has been done. It is no run: nothing of it is saved, there is
// no time limit, and one fox sends without a pause (`S.onlyFox`, see receiver.js) until it is found; from then
// on they take turns, as in a Classic run. The course is a small one of the lesson's own (FORMATS.lesson in config.js). It only looks at what the player does, and changes nothing in the world.

import { CFG, LESSON, FOX_COLORS, COURSE_COLOR } from './config.js';
import { foxes, beacon, lines, poolAt, vegClass, groundAt } from './world.js';
import { past } from './corridors.js';
import { S, player, bearings } from './state.js';
import { activeFox } from './receiver.js';
import { $, text } from './hud.js';
import { mapIsLarge } from './map.js';
import { tr } from './i18n.js';

// ── where it begins: at the end of the start corridor, which has to be run first ──
const start = lines.away;
// ── which fox: the nearest of those 150 to 240 m from there (a run of about a minute) with no pool and no thicket on the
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
  return near.find(f => dist(f, start) >= 150 && dist(f, start) <= 240 && clearLine(start, f)) ?? near[0];
}
const rad = degrees => degrees * Math.PI / 180;
const NULL = rad(8), LINE = rad(10), TURNED_OFF = rad(25), CROSSING = rad(22);     // how exact the null has to be; a bearing; when you have left the null; how two bearings have to cross
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (p, from) => Math.atan2(from.x - p.x, from.z - p.z);
const offLine = a => Math.min(Math.abs(a), Math.PI - Math.abs(a));                 // from the line, whichever way along it

// The fox to take a bearing on in its turn: the one whose turn comes next, of those not found yet, so that nobody waits longer
// than the turn of the fox just found. That any of them makes a good bearing from there (over 140 m away, so that its direction is
// steady, and well off the line from the start to the found fox, so that whoever came along it has to turn) is up to the seed.
function pickNext(after) {
  const inTurn = foxes.map((_, i) => (after + 1 + i) % foxes.length);
  return inTurn.find(i => !foxes[i].found) ?? inTurn[0];
}
const fox = LESSON ? pickFox() : null;
let next = LESSON ? pickNext(foxes.indexOf(fox)) : 0;
let sought = foxes.indexOf(fox);                                                   // the fox the steps are about: that one, then `next`
if (LESSON) S.onlyFox = sought;

// Which way to run for the second line: 90 m to either side of the first, or only to the one where neither the way there
// nor the way on from there to the fox leads through a thicket or a pool, or over a steep slope. Whoever has drawn the first line faces the fox.
function gentle(a, b) {
  const n = Math.ceil(dist(a, b)), high = i => groundAt(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n);
  for (let i = 0; i < n; i++) if (Math.abs(high(i + 1) - high(i)) > 0.3) return false;
  return true;
}
function wayAside() {
  const d = dist(start, fox), x = (fox.x - start.x) / d * 90, z = (fox.z - start.z) / d * 90;
  const free = [[z, -x], [-z, x]].map(([dx, dz]) => ({ x: start.x + dx, z: start.z + dz })).map(p => [[start, p], [p, fox]].every(([a, b]) => clearLine(a, b) && gentle(a, b)));
  return free[0] === free[1] ? tr('sideways, with A or D,') : free[0] ? tr('sideways to the left, with A,') : tr('sideways to the right, with D,');
}
const ASIDE = LESSON ? wayAside() : '';

// The foxes begin to take turns, with the one just found some way into its own: it has LEFT seconds to go, or up to one call
// more (time to read what is new), and then its closing tone. The cycle begins where the sound says (audio.js).
const LEFT = 24;
function takeTurns() {
  S.raceStart = S.audio.takeTurns(LEFT);
  S.onlyFox = null; sought = next = pickNext(sought);
}

// ── what the player is doing ──
const heard = () => S.channel === 'beacon' ? beacon : foxes[sought];
const off = () => wrap(yawTo(heard(), player) - player.yaw);                       // how far you would have to turn to face it
const misses = b => Math.abs(wrap(yawTo(heard(), b) - b.yaw));
const drawn = () => { const color = S.channel === 'beacon' ? COURSE_COLOR : FOX_COLORS[sought]; return bearings.filter(b => b.color === color); };
const good = () => drawn().filter(b => misses(b) < LINE);
const crossing = () => good().some((a, i, all) => all.slice(0, i).some(b => offLine(wrap(yawTo(fox, a) - yawTo(fox, b))) > CROSSING));

// Far enough to the side of a good line for a second one to cross it.
const aside = () => good().some(b => offLine(wrap(yawTo(fox, b) - yawTo(fox, player))) > CROSSING + rad(3));

// What is wrong with the bearing drawn last, if anything is. One from before this step does not count: nobody had asked for it.
function wrongLine() {
  const last = drawn().at(-1);
  if (!last || now.before.has(last) || misses(last) < LINE) return null;
  return misses(last) > Math.PI - LINE
    ? tr('That line points the wrong way: what you hear is behind you. Press Z to take the line away, turn round to the other quiet spot and press Space again.')
    : tr('That line misses. Press Z to take it away, turn until the tone almost fades, and press Space again.');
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
const TOO_LOUD = tr('The receiver is turned up too high for a clear quiet spot. Turn it down (Gain, at the bottom left) with the mouse wheel or Q until the tone fades again there.');
const CLOSE = tr('You are getting close, and the tone is too loud for a clear quiet spot. Turn the receiver down with the mouse wheel or Q.');
const TOO_FAINT = tr('The tone is too faint. Turn the receiver up (Gain, at the bottom left) with the mouse wheel or E.');

// ── the turns ──
const sending = () => activeFox().index === next;
const seconds = () => {                              // how long the turn of `next` goes on, or until it comes
  const on = activeFox();
  return Math.ceil(on.remaining + (on.index === next ? 0 : (next - on.index - 1 + CFG.foxCount) % CFG.foxCount * CFG.slotSeconds));
};
const counting = () => sending() ? tr('Its turn ends in {s}\u00a0s.', { s: seconds() }) : tr('Fox {on} is sending. Fox {next} in {s}\u00a0s.', { on: activeFox().index + 1, next: next + 1, s: seconds() });
// What is wrong with the line drawn last, which may be on another fox.
function wrongTurn() {
  const last = bearings.at(-1), by = last && !now.before.has(last) ? FOX_COLORS.indexOf(last.color) : -1;
  if (by < 0) return null;
  if (by !== next) return sending() ? tr('That was fox {by}: the line has its colour. Press Z to take it away. Now fox {next} is sending: find its quiet spot and press Space.', { by: by + 1, next: next + 1 })
    : tr('That was fox {by}: the line has its colour. Press Z to take it away and wait for fox {next}.', { by: by + 1, next: next + 1 });
  return wrongLine();
}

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

const atHome = () => S.home || dist(beacon, player) < 5;                             // at the beacon, or in the corridor that begins there

// ── the steps. `done(dt)` is asked in every step of the game; `wait` is how many seconds until the hint shows ──
const HOLD = tr('Hold the left mouse button (or F), then the right (or G). Which is louder?');
const DRAW = tr('Louder with the left button: the fox is ahead. Press Space to draw a line on the map from you towards it. This line is called a bearing.');
const YOU = () => mapIsLarge() ? tr('On the map, the arrow is you.') : tr('Press Tab for the big map: the arrow is you.');
const steps = [
  { say: () => tr('This is the start. Every run begins between two red and white tapes: run along them to the two posts at the end and some ten steps on. Hold W or ↑ to run the way you look, and turn with the mouse or the ← → keys.'),
    hint: () => tr('Hold W to run. A and D step sideways, they do not turn you. If the mouse does not turn you, click in the picture.'), wait: 15,
    done: () => past(start, player) > 8 && dist(start, player) < 30 },          // so far on that the way aside, some steps from now, leads clear of the tapes

  { say: () => tr('You hear a fox: a hidden radio transmitter, sending Morse code. Turn all the way round, with the mouse or the ← → keys. The tone gets louder and quieter.'),
    hint: () => tr('If the mouse does not turn you, click in the picture. If you hear nothing, press + for more volume.'), wait: 20, read: 5,
    done() { now.turned += Math.abs(wrap(player.yaw - now.yaw)); now.yaw = player.yaw; return now.turned > Math.PI; } },      // half a circle has both a loud side and a null in it

  { say: () => tr('Turn slowly until the tone almost fades, and stop there. This quiet spot gives you the direction.'),
    hint: () => tr('The Signal bar at the bottom left shows the same: stop where it is shortest. The ← → keys turn more slowly than the mouse.'), read: 5,
    done: resting },

  { say: () => now.behind ? tr('Louder with the right button: the fox is behind you. Turn round, half a circle, until the tone almost fades again.')
      : offLine(off()) > TURNED_OFF ? tr('You have turned away from the quiet spot. Turn slowly until the tone almost fades again.')
      : now.round ? `${tr('This is the other quiet spot, so the fox should now be ahead. Check it.')} ${HOLD}`
      : `${tr('This is the quiet spot: the fox is straight ahead or straight behind. The two mouse buttons tell which.')} ${HOLD}`,
    hint: () => now.behind ? tr('There are two quiet spots, half a circle apart. Turn until the tone has been loud and fades again, and stop there.')
      : tr('Hold one button at a time, for a second or two, without turning. The Signal bar shows which is louder.'),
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
    hint: () => tr('Turn to the quiet spot with the fox ahead, then press Space. The middle mouse button does the same.'),
    done: () => good().some(b => !now.before.has(b)) && !wrongLine() },

  { say: () => wrongLine() ?? (!good().length ? DRAW
      : aside() ? tr('That is far enough. Find the quiet spot again, check with the two mouse buttons that the fox is ahead, and press Space.')
      : good().length > 1 ? tr('These two lines start too close together. Run further sideways (A or D), then find the quiet spot again and press Space.')
      : tr('The fox is somewhere along that line. A second line from another place shows where. Run {aside} for about 25 seconds.', { aside: ASIDE })),
    hint: () => aside() ? tr('Turn until the tone almost fades. If it is louder with the right button, turn round to the other quiet spot. Then press Space.')
      : `${YOU()} ${tr('Run away from the line, not along it.')}`, wait: 45,
    done() {
      if (!now.aside && aside()) { now.aside = true; now.time = 0; }
      return crossing() && !wrongLine();
    } },

  { say: () => tooLoud() ? CLOSE
      : !crossing() && dist(fox, player) > 15 ? wrongLine() ?? tr('Your map no longer has two lines that cross at the fox. Draw them again: one here, and one from further to the side.')
      : leaving() ? tr('The fox is getting further away. Stop, find the quiet spot and check with the two mouse buttons: the fox may be behind you.')
      : tr('The fox is where the two lines cross. Run there, right up to its orange and white flag. Stop now and then to find the quiet spot again.'),
    hint: () => `${YOU()} ${tr('Run to where the lines cross, then look for the flag.')}`, wait: 60,
    done: () => false },                             // finding the fox goes on from any step, see below

  { say: () => wrongTurn() ?? (now.phase === 'listen' ? tr('You found the fox. There {n:is|are} {count} on this course, and now they take turns, {s} seconds each. Listen: a long tone ends this turn, and another opens the next.',
        { n: CFG.foxCount, count: ['', '', tr('two'), tr('three'), tr('four'), tr('five')][CFG.foxCount], s: CFG.slotSeconds })
      : tooFaint() ? sending() ? TOO_FAINT : tr('Next, a bearing on fox {next}. It is further away and will be faint: turn the receiver up with the mouse wheel or E before its turn.', { next: next + 1 })
      : sending() ? tooLoud() ? TOO_LOUD
        : `${now.missed ? tr('That turn is over. Now fox {next} is sending: take the bearing on this one instead.', { next: next + 1 }) : tr('This is fox {next}.', { next: next + 1 })} ${tr('Find its quiet spot, check with the two mouse buttons and press Space.')}`
      : now.phase === 'over' ? tr('That turn is over, and the fox you have found is sending again. Wait for fox {next}, and be ready to find its quiet spot.', { next: next + 1 })
      : tr('Now take a bearing on fox {next}. Wait for its turn: “On air” at the bottom left shows which fox sends. Then find its quiet spot, check with the two mouse buttons and press Space.', { next: next + 1 })),
    hint: () => now.phase === 'listen' || now.faint ? ''
      : now.phase === 'on' ? tr('There is no hurry: a turn is long. If you do not finish in this one, another fox comes after it.')
      : now.phase === 'over' ? tr('A long tone opens each turn. Begin to turn as soon as you hear it.')
      : tr('You can hear it too: the number of short beeps at the end of a call is the fox’s number. Listen for {next}.', { next: next + 1 }), wait: 8,
    done() {
      const on = sending();
      // First time to read and listen. The task does not come up in the last seconds of the very turn it is about.
      if (now.phase === 'listen') {
        if (now.time > 9 && !(on && seconds() < 9)) {
          now.phase = on ? 'on' : 'wait'; now.time = 0;
          for (const b of bearings) if (b.color !== FOX_COLORS[next]) now.before.add(b);      // nobody had asked for these
        }
      } else if (on && now.phase !== 'on') { now.phase = 'on'; now.time = 0; }
      else if (!on && now.phase === 'on') {                                        // not done in that turn: go on with the fox whose turn comes now, or next
        sought = next = pickNext(next); now.missed = sending(); now.phase = now.missed ? 'on' : 'over'; now.time = 0;
        for (const b of bearings) now.before.add(b);
      }
      return good().some(b => !now.before.has(b)) && !wrongTurn();
    } },

  { say: () => tr('That is a bearing on fox {next}. In a run you would take a second one from elsewhere and go there. Here, only the finish is left: press B to hear the finish beacon.', { next: next + 1 }),
    hint: () => tr('The beacon is a transmitter near the finish that sends all the time. B switches the receiver between the foxes and it.'), done: () => S.channel === 'beacon' },

  { say: () => wrongLine() ?? tr('The finish beacon is found in the same way. Turn to the quiet spot, check with the two mouse buttons that the beacon is ahead, and press Space.'),
    hint: () => tr('Louder with the left button: the beacon is ahead. Louder with the right: turn round to the other quiet spot.'), wait: 45,
    done: () => good().some(b => !now.before.has(b)) && !wrongLine() },

  { say: () => atHome() ? tr('The corridor to the finish begins here, at the beacon. Run between the red and white tapes to the finish line: that ends a run.')
      : leaving() ? tr('The beacon is getting further away. Stop, find the quiet spot and check with the two mouse buttons: the beacon may be behind you.')
      : tr('Run along that line to the beacon, up to its orange and white flag. On the map it is the circle marked B.'),
    hint: () => atHome() ? `${YOU()} ${tr('The finish is the double circle.')}`
      : `${YOU()} ${tr('Run to the circle marked B.')}`, wait: 45,
    done() { if (now.there !== atHome()) { now.there = !now.there; now.time = 0; } return false; } },      // crossing the finish line ends the lesson (main.js)
];
const TURNS = 7, BEACON = 8;                         // the first step after the fox, and the one that asks for the beacon

const READ = 2.5;                                    // seconds a step stays up at the least, so that it can be read: `read` says more for one that can be passed by chance
let step = 0, now;
export const stepNumber = () => step + 1;            // as the plate shows it
export const wantsFinish = () => step > BEACON;      // before that, the finish line ends nothing
function go(to) {
  if (now) $('lesson').animate({ boxShadow: ['0 0 0 .25em #eef3e6', '0 0 0 .25em transparent'] }, 1200);
  step = to;
  now = { time: 0, ok: false, before: new Set(bearings), yaw: player.yaw, turned: 0, still: 0, left: 0, right: 0, behind: false, round: false,
    loud: false, faint: false, aside: false, near: Infinity, far: 0, leaving: false, there: false, phase: 'listen', missed: false };
}
go(0);

// Once per step of the game.
export function teach(dt) {
  if (fox.found && step < TURNS) { takeTurns(); go(TURNS); }
  if (atHome() && step > BEACON && step < steps.length - 1) go(steps.length - 1);      // run up to without a bearing
  // On the wrong frequency nothing counts but coming back.
  const wrong = step < BEACON ? S.channel === 'beacon' && (step < TURNS ? tr('This is the finish beacon, which comes later. Press B to go back to the fox.') : tr('This is the finish beacon, which comes later. Press B to go back to the foxes.'))
    : step > BEACON && S.channel === 'foxes' && tr('These are the foxes again. Press B to go back to the finish beacon.');
  // Nor does it with a tone that can hardly be heard. Before the fox is near, one that is too loud is only spoken of.
  // While the foxes take turns the step sees to that itself: waiting goes on all the same.
  const faint = !wrong && step !== TURNS && step !== BEACON && !atHome() && tooFaint() && TOO_FAINT;
  if (!wrong && !faint) {
    now.time += dt;
    now.ok ||= steps[step].done(dt);
    if (now.ok && now.time > (steps[step].read ?? READ)) go(step + 1);
  }
  text('lessonStep', tr('First lesson · step {step} of {all}', { step: step + 1, all: steps.length }));
  text('lessonSays', wrong || faint || (step < 6 || step === BEACON + 1) && tooLoud() && TOO_LOUD || steps[step].say());
  text('lessonCount', step === TURNS && !wrong && now.phase !== 'listen' ? counting() : '');
  text('lessonHint', !wrong && !faint && now.time > (steps[step].wait ?? 25) ? steps[step].hint() : '');
}
