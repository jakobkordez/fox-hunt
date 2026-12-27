// Tunables, constants and the seeded random sources shared by every module.

// ── URL: ?seed=…&mode=arcade|sim&course=sprint|classic, plus ?mute=1 to keep the page silent for automated checks ──
const params = new URLSearchParams(location.search);
// What the player has chosen is remembered in localStorage, under foxhunt:<name>. Where there is a
// URL parameter for the same thing, the URL wins.
export const stored = name => { try { return localStorage.getItem('foxhunt:' + name); } catch { return null; } };
export const keep = (name, value) => { try { localStorage.setItem('foxhunt:' + name, value); } catch { /* storage off */ } };
export const forget = name => { try { localStorage.removeItem('foxhunt:' + name); } catch { /* storage off */ } };
// An address without a seed opens the course of the run that waits (run.js), if there is one. Only the course is
// looked at here, as everything is made from it; whether the run is sound and can be taken up, run.js says later.
function waitingCourse() {
  if (params.has('seed') || params.has('lesson')) return null;
  try {
    const run = JSON.parse(stored('run'));
    return Number.isInteger(run.seed) && run.seed >= 0 && run.seed <= 0xffffffff && ['sprint', 'classic'].includes(run.format) ? run : null;
  } catch { return null; }
}
const waiting = waitingCourse();
const askedSeed = params.has('seed') ? (parseInt(params.get('seed'), 10) >>> 0) : waiting?.seed ?? ((Math.random() * 1e9) >>> 0);
const askedMode = params.get('mode') === 'sim' ? 'sim' : 'arcade';
// ?lesson=1 is the first lesson (src/lesson.js). It has a course of its own, a Sprint in Arcade; the course in the
// address is then the one the player came from, and goes back to (`HOME`). This seed has a fox 152 m from the start,
// a little to the right of the way you face and 15 m higher up an even slope, with no pool, thicket, stream or fence on the way there, 90 m to either side, or on from it to the beacon;
// what else the lesson needs to know it works out from the world. (A change to the land gives the seed another course: look for a new one then.)
export const LESSON = params.has('lesson');
const LESSON_SEED = 100;
export const seed = LESSON ? LESSON_SEED : askedSeed;
export const initialMode = LESSON ? 'arcade' : askedMode;
export const MUTED = params.has('mute');
const storedNumber = (name, min, max, otherwise) => { const v = parseFloat(stored(name)); return v >= min && v <= max ? v : otherwise; };
// Which receiver you carry, which is a look only: ?rx=rod|loop.
export const keepReceiver = rx => keep('receiver', rx);
export const initialReceiver = ['rod', 'loop'].includes(params.get('rx')) ? params.get('rx') : stored('receiver') === 'loop' ? 'loop' : 'rod';
// How much the picture may cost (src/gfx/quality.js): ?quality=auto|high|medium|low.
const QUALITIES = ['auto', 'high', 'medium', 'low'];
export const keepQuality = q => keep('quality', q);
export const initialQuality = [params.get('quality'), stored('quality')].find(q => QUALITIES.includes(q)) ?? 'auto';

// How long each stage of loading took: laps[i] = [what had just finished, milliseconds since the page opened].
export const laps = [];
export const lap = name => laps.push([name, Math.round(performance.now())]);
lap('page and libraries');
export const TEST = params.has('test');          // ?test=1 starts in test mode (X, or the settings, switch it), and has shader errors read as they happen
export const initialTest = !LESSON && (TEST || stored('test') === 'on');
let testInUrl = TEST;
// Switching test mode off takes it out of the page's address too, or a reload or the next course would start with it again.
export function keepTest(on) {
  keep('test', on ? 'on' : 'off');
  if (on || !testInUrl) return;
  testInUrl = false;
  const url = new URL(location.href);
  url.searchParams.delete('test');
  try { history.replaceState(null, '', url); } catch { /* file:// */ }
}

// The two race formats. Both have five foxes taking turns on one frequency. The distances are the
// course-setting rules: how far a fox must be from the start, from the other foxes and from the
// finish beacon. Classic is real ARDF scaled to about two thirds (real: 750 / 400 / 400 m).
export const FORMATS = {
  sprint: {
    label: 'Sprint', worldSize: 800, slotSeconds: 12, foxFromStart: 150, foxApart: 130, foxFromBeacon: 130,
    cabins: 3, boulders: 16, junctions: 8, links: 8, spurs: 6, streams: 3, marshes: 2, fences: 3, hills: 2, gullies: 1, stands: 3, logStacks: 4,
  },
  classic: {
    label: 'Classic', worldSize: 1600, slotSeconds: 60, foxFromStart: 500, foxApart: 280, foxFromBeacon: 280,
    // Seconds of steady tone that a fox begins and ends its minute with. The lengths are from the owner's memory of real
    // transmitters, not from any rule: tune them by ear. Without this line (as in Sprint) there are only call signs.
    // The third number is the silence after the closing tone, before the next fox comes on.
    longTone: [1, 1.5, 0.2],
    cabins: 6, boulders: 60, junctions: 30, links: 28, spurs: 22, streams: 9, marshes: 6, fences: 10, hills: 6, gullies: 3, stands: 8, logStacks: 12,
  },
};
const askedFormat = waiting?.format ?? (params.get('course') === 'classic' ? 'classic' : 'sprint');
export const formatName = LESSON ? 'sprint' : askedFormat;
export const FORMAT = FORMATS[formatName];
export const query = (s, m, c = formatName) => `?seed=${s}&mode=${m}&course=${c}${MUTED ? '&mute=1' : ''}${testInUrl ? '&test=1' : ''}`;
export const HOME = query(askedSeed, askedMode, askedFormat);
export const isHome = run => run?.seed === askedSeed && run.format === askedFormat;      // whether a saved run (run.js) is on that course

export const CFG = {
  worldSize: FORMAT.worldSize,       // metres, square
  // the forms of the land, each a number of metres from its lowest to its highest (heightAt in world.js): 0 leaves that form out
  landRise: 44,          // the lie of the land: one long rise and fall, some 700 m from bottom to top, and more along the grain
  valleyDepth: 40,       // valleys, some 400 m from one to the next, and the broad heights between them
  grain: 1.6,            // how much longer those two are along the grain of the land than across it; at 1 they are round. Each course has a grain of its own
  sway: 100,             // metres: how far the lines of the valleys and heights are pushed about, from one side to the other
  crests: 0.3,           // how much of its height a broad height loses away from the crest that winds over it: at 0 it has a flat top
  spurs: 18,             // spurs and re-entrants on the hillsides, and knolls and saddles on the heights, some 100 m across
  knolls: 7,             // the same again, half as large
  terraces: 0.6,         // how level the steps on some of the hillsides are: 0 none, 1 quite level
  hillFolds: 48,         // how far the lines of the separate hills are pushed about, from one side to the other: at 0 they are smooth ovals, from some 55 on they fold over each other
  hillCount: FORMAT.hills, gullyCount: FORMAT.gullies,   // the few steep things set down on it
  foxCount: 5,
  slotSeconds: FORMAT.slotSeconds,   // each fox's time on air per cycle
  longTone: FORMAT.longTone,         // the steady tones at its start and end, if the format has them
  foxOffTrail: [4, 12],  // metres: a fox stands this far from the edge of the nearest trail
  startCorridor: 50,     // metres of taped corridor out of the start
  finishCorridor: 60,    // metres of taped corridor from the beacon to the finish line
  limitPace: 1.3,        // m/s along the shortest route that still makes the time limit
  wpm: 12,
  toneHz: 700,
  toneSpread: 0.015,     // how far off that each fox and the beacon may be, either way, as a share of it (0.015 is some 10 Hz): 0 puts all exactly on it
  volume: storedNumber('volume', 0.01, 1, 0.12),   // master output level (the - and + keys and the settings change it)
  worldVolume: 0.8,      // footsteps, wind, birds and breathing, relative to the receiver
  runSpeed: 3.8,         // m/s, steady run in open forest on the flat
  sprintSpeed: 5.6,      // m/s with Shift held
  testSprint: 14,        // m/s with Shift held in test mode, for getting round the map quickly
  walkSpeed: 2.0,        // m/s when exhausted
  keyTurnRate: 0.45,     // rad/s for arrow keys
  mouseSens: 0.0018,     // rad per pixel, times the player's own setting:
  mouseScale: storedNumber('mouse', 0.25, 4, 1),
  punchRadius: 2.5,      // metres
  finishRadius: 4,
  gainMin: -40, gainMax: 24, gainStep: 2,   // dB
  refDistance: 100,      // metres at which 0 dB gain just reaches full volume
  nullFloor: 0.02,       // leakage in the ferrite null (≈ -34 dB)
  senseFloor: 0.12,      // front/back ratio of the sense cardioid (≈ -18 dB)
  // stamina: effort 0.45 is break-even; above it stamina drains, below it recovers.
  // climbEffort: what a climb adds, times its grade and the pace the hill leaves you (body.js); `npm run stamina` shows what that comes to
  staminaDrain: 0.065, staminaRecover: 0.16, climbEffort: 1.1,
  // world content
  treeDensity: 0.023,    // candidate trees per square metre: all of them grow in a thicket
  forestFill: 0.6,       // the share of them that grow in forest you can run through
  stands: { cell: 3.1, poles: 0.85, few: 0.06, tall: 0.025 },   // what grows between those: one place a cell of so many metres, and the share of them taken by poles in the thick of a pole wood and in high forest, and by tall trees
  cabinCount: FORMAT.cabins, boulderCount: FORMAT.boulders,
  junctionCount: FORMAT.junctions, extraLinks: FORMAT.links, spurCount: FORMAT.spurs,     // trail network size
  streamCount: FORMAT.streams, extraMarshes: FORMAT.marshes, fenceCount: FORMAT.fences,
};

export const GAIT_SPEED  = [0, CFG.walkSpeed, CFG.runSpeed, CFG.sprintSpeed];   // stand, walk, run, sprint
export const GAIT_EFFORT = [0, 0.25, 0.42, 1.0];
export const GAIT_STRIDE = [1, 0.75, 1.15, 1.5];                                // metres per footstep

export const FOX_CODES  = ['MOE', 'MOI', 'MOS', 'MOH', 'MO5'];
export const FOX_COLORS = ['#d62828', '#1d6fd6', '#168a40', '#a3169a', '#c77700'];
export const COURSE_COLOR = '#c0168f', PENCIL = '#2b2b2b';
export const MORSE = { M: '--', O: '---', E: '.', I: '..', S: '...', H: '....', 5: '.....' };
export const CYCLE = CFG.foxCount * CFG.slotSeconds;
export const HALF = CFG.worldSize / 2;

// ── seeded randomness: the same seed always gives the same course ──
export function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rng = mulberry32(seed);

function makeNoise(s) {                       // smooth value noise, 0 … 1
  const own = Math.imul(s, 1274126177);
  const h = (ix, iz) => {
    let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ own;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  };
  const sm = t => t * t * (3 - 2 * t);
  const at = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z), fx = sm(x - ix), fz = sm(z - iz);
    const a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const remembering = () => {
    const was = new Float64Array(6).fill(NaN);   // the cell asked for last: ix, iz, and what its four corners come to
    return (x, z) => {
      const ix = Math.floor(x), iz = Math.floor(z), fx = sm(x - ix), fz = sm(z - iz);
      if (was[0] !== ix || was[1] !== iz) {
        const a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1);
        was[0] = ix; was[1] = iz; was[2] = a; was[3] = b - a; was[4] = c - a; was[5] = a - b - c + d;
      }
      return was[2] + was[3] * fx + was[4] * fz + was[5] * fx * fz;
    };
  };
  return { at, remembering };
}
const { at, remembering } = makeNoise(seed);
export const noise = at;
// The same noise to the last bit, for a question asked at one place after another close by: each function
// made here keeps the cell it was last asked about. Give every scale (`x / 45`, `x / 120` …) one of its own.
export const steadyNoise = remembering;
