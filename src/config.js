// @ts-check
// Tunables, constants and the seeded random sources shared by every module.

/** @import { Mode, Band, FormatName, RaceName, Format, SavedRun, FoxCode } from './types' */
import { mulberry32 } from './random.js';

// ── URL: ?seed=…&mode=arcade|sim&course=classic|sprint|foxoring&band=80m|2m&play=1&lang=en|sl (see i18n.js), plus ?mute=1 to keep the page silent for automated checks ──
const params = new URLSearchParams(location.search);
/** @type {RaceName[]} */ export const RACES = ['classic', 'sprint', 'foxoring'];          // the formats of a race, as in FORMATS below (which has the lesson's too)
// What the player has chosen is remembered in localStorage, under foxhunt:<name>. Where there is a
// URL parameter for the same thing, the URL wins.
/** @param {string} name */ export const stored = name => { try { return localStorage.getItem('foxhunt:' + name); } catch { return null; } };
/** @param {string} name @param {string} value */ export const keep = (name, value) => { try { localStorage.setItem('foxhunt:' + name, value); } catch { /* storage off */ } };
/** @param {string} name */ export const forget = name => { try { localStorage.removeItem('foxhunt:' + name); } catch { /* storage off */ } };
// An address without a seed opens the course of the run that waits (run.js), if there is one. Only the course is
// looked at here, as everything is made from it; whether the run is sound and can be taken up, run.js says later.
/** @returns {SavedRun | null} */
function waitingCourse() {
  if (params.has('seed') || params.has('lesson')) return null;
  try {
    const run = JSON.parse(/** @type {string} */ (stored('run')));
    return Number.isInteger(run.seed) && run.seed >= 0 && run.seed <= 0xffffffff && RACES.includes(run.format) ? run : null;
  } catch { return null; }
}
const waiting = waitingCourse();
// The band: 80 m, or 2 m if the address says so. A run that waits on this very course is taken up in its own band, as it is in its own
// mode, whatever the address says; a run saved before there were two bands was on 80 m.
/** @type {Record<Band, string>} */ export const BANDS = { '80m': '80 m', '2m': '2 m' };
/** @param {number} seed @param {string} format @returns {SavedRun | null} */
function runHere(seed, format) {
  try { const run = JSON.parse(/** @type {string} */ (stored('run'))); return run.seed === seed && run.format === format ? run : null; } catch { return null; }
}
const askedSeed = params.has('seed') ? (parseInt(/** @type {string} */ (params.get('seed')), 10) >>> 0) : waiting?.seed ?? ((Math.random() * 1e9) >>> 0);
/** @type {Mode} */ const askedMode = params.get('mode') === 'sim' ? 'sim' : 'arcade';
// ?lesson=1 is the first lesson (src/lesson.js). It has a course of its own (FORMATS.lesson below), on 80 m and in Arcade whatever the address says; the course in the
// address is then the one the player came from, and goes back to (`HOME`). This seed has fox 1 140 m from the end of the start corridor (a run of some 40 s), 31° to the right of the way you
// come out and 7 m higher, with no pool, marsh, thicket, stream, fence or building within 6 m of the way there, of the 95 m to either side and on from there to it, or of the 132 m on from it to the beacon,
// and no slope over 0.25 on any of them. From fox 1, fox 2 is 142 m away and 94° off the line you came along, fox 3 143 m and 121° to the other side, the beacon 67°.
// What else the lesson needs to know it works out from the world. (A change to the land or to that format gives the seed another course: look for a new one then.)
export const LESSON = params.has('lesson');
const LESSON_SEED = 872;
// Without ?play=1 the page is the menu: seed, format, band and mode in the address are then only what is chosen there (ASKED, below), and none of it is made into a world. What
// stands behind the menu is a very small piece of forest of its own (FORMATS.menu), with one seed and one place to look from, `MENU_VIEW` (`eyes`: how high above the ground), both chosen by eye (a change to the land or to that format
// asks for new ones). With ?play=1, and where a run waits on the course asked for, it is the page of that course.
/** @type {RaceName} */ const askedFormat = waiting?.format ?? (RACES.includes(/** @type {any} */ (params.get('course'))) ? /** @type {any} */ (params.get('course')) : 'classic');      // Classic unless the address asks for another
const runOnIt = LESSON ? null : runHere(askedSeed, askedFormat);
export const MENU = !LESSON && !params.has('play') && !runOnIt;
const MENU_SEED = 59;
export const MENU_VIEW = { x: -41, z: -31, yaw: 3.4, pitch: -0.25, eyes: 1.2 };
// Where the fox of each format and band stands in that picture, and how it is turned: by eye too. props.js makes them all and shows the one that is chosen.
export const MENU_FOXES = [
  { format: 'classic', band: '80m', x: -39.71, z: -27.41, turn: 1.36 },
  { format: 'classic', band: '2m', x: -39.71, z: -27.41, turn: 1.05 },
  { format: 'sprint', band: '80m', x: -39.75, z: -27.56, turn: 1.36 },
  { format: 'foxoring', band: '80m', x: -39.8, z: -28.03, turn: 3.5 },
];
export const seed = LESSON ? LESSON_SEED : MENU ? MENU_SEED : askedSeed;
/** @type {Mode} */ export const initialMode = LESSON ? 'arcade' : askedMode;
export const MUTED = params.has('mute');
export const APP = location.protocol === 'app:';             // in the program for Windows (desktop/), not on the site
/** @param {string} name @param {number} min @param {number} max @param {number} otherwise */ const storedNumber = (name, min, max, otherwise) => { const v = parseFloat(/** @type {string} */ (stored(name))); return v >= min && v <= max ? v : otherwise; };
// The 2 m receiver's second way to be heard, a tone that rises with the signal: off unless switched on once.
/** @param {boolean} on */ export const keepPitch = on => keep('pitch', on ? 'on' : 'off');
export const initialPitch = stored('pitch') === 'on';
// The view bob: on, unless the system asks for less motion. Kept only once the player has chosen, and then the choice wins. (The tests in Node have no matchMedia.)
/** @param {boolean} on */ export const keepBob = on => keep('bob', on ? 'on' : 'off');
export const initialBob = stored('bob') === 'on' || stored('bob') !== 'off' && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Which receiver you carry, which is a look only: ?rx=rod|loop.
/** @param {'rod' | 'loop'} rx */ export const keepReceiver = rx => keep('receiver', rx);
/** @type {'rod' | 'loop'} */ export const initialReceiver = ['rod', 'loop'].includes(/** @type {any} */ (params.get('rx'))) ? /** @type {any} */ (params.get('rx')) : stored('receiver') === 'loop' ? 'loop' : 'rod';
// How much the picture may cost (src/gfx/quality.js): ?quality=auto|ultra|high|medium|low.
/** @type {(string | null)[]} */ const QUALITIES = ['auto', 'ultra', 'high', 'medium', 'low'];
/** @param {string} q */ export const keepQuality = q => keep('quality', q);
export const initialQuality = [params.get('quality'), stored('quality')].find(q => QUALITIES.includes(q)) ?? 'auto';
// How many of the screen's pixels it has: ?resolution=increased|full|reduced|half. Null as long as the player has chosen none.
/** @type {(string | null)[]} */ export const RESOLUTIONS = ['increased', 'full', 'reduced', 'half'];
/** @param {string} r */ export const keepResolution = r => keep('resolution', r);
export const initialResolution = [params.get('resolution'), stored('resolution')].find(r => RESOLUTIONS.includes(r)) ?? null;
// Whether edges are smoothed (antialiasing) on this page, for tests and comparisons: ?smooth=0|1. Not remembered; null leaves it to quality.js.
export const askedSmooth = params.get('smooth') === '1' ? true : params.get('smooth') === '0' ? false : null;

// How long each stage of loading took: laps[i] = [what had just finished, milliseconds since the page opened].
/** @type {[string, number][]} */ export const laps = [];
/** @param {string} name */ export const lap = name => laps.push([name, Math.round(performance.now())]);
lap('page and libraries');
export const TEST = params.has('test');          // ?test=1 starts in test mode (the settings switch it), and has shader errors read as they happen
export const initialTest = !LESSON && (TEST || stored('test') === 'on');
let testInUrl = TEST;
// Switching test mode off takes it out of the page's address too, or a reload or the next course would start with it again.
/** @param {boolean} on */
export function keepTest(on) {
  keep('test', on ? 'on' : 'off');
  if (on || !testInUrl) return;
  testInUrl = false;
  const url = new URL(location.href);
  url.searchParams.delete('test');
  try { history.replaceState(null, '', url); } catch { /* file:// */ }
}

// The three race formats, and the course of the first lesson. The foxes of a course (`foxes` of them) take turns on one frequency, but in Foxoring all send all the time. The distances are the
// course-setting rules: how far a fox must be from the start, from the other foxes and from the
// finish beacon, in metres. The lesson is a small Classic: its distances are its own, far under the rules'.
// `landmarks`: how many there are of a church, a lookout tower, bee houses and ruins (a guess; "Landmarks" in world.js).
/** @type {Record<FormatName, Format>} */
export const FORMATS = {
  // Sprint is always on 80 m (IARU part B, 14.1: "sprint (amateur radio band 3,5 MHz)", and no other).
  sprint: {
    // The field of a transmitter at 100 m, where Classic's 100 stands for its 1 to 5 W (IARU T2.6). S6.1: "Transmitters with a lower output power (0.3...1W) shall be used in the sprint
    // competitions", the beacon among them. A choice within the two ranges: the middle of each by ratio, 2.2 W and 0.55 W. That is a quarter of the power, 6 dB less, and so half the field.
    refDistance: 50,
    startGain: 6,                      // dB: those 6 dB, so that a run begins as loud as it would with Classic's transmitters
    foxes: 5, worldSize: 800, slotSeconds: 12, foxFromStart: 150, foxApart: 130, foxFromBeacon: 130,
    marker: 'stand',                   // how a fox is marked (gfx/props.js): no flag, a stand in red and white stripes (IARU S6.5). Without this line it has a flag, as the beacon has everywhere
    cabins: 3, boulders: 16, junctions: 8, links: 8, spurs: 6, streams: 3, marshes: 2, fences: 3, hills: 2, gullies: 1, stands: 3, logStacks: 4, landmarks: 2,
  },
  classic: {
    // IARU part B, 20.3: "Transmitters including the finish beacon shall be located not less than 400 meters apart. The transmitter nearest to the start shall be located not less
    // than 750 meters from the start." The beacon is a transmitter too, and keeps the 750 m by way of the finish, which is over half the map from the start. `firm`: these are never bent.
    // worldSize: a choice. The smallest map (in steps of 100 m) on which five foxes hardly ever have to be placed anew (6 of 300 courses; on 1600 m one in twelve) and on which courses still differ: when the
    // last fox is placed, a ninth of the map is far enough from all else, on 1600 m a seventeenth. What is counted below stands as thick on the land as it did on the 1600 m that Classic once had.
    foxes: 5, worldSize: 1700, slotSeconds: 60, foxFromStart: 750, foxApart: 400, foxFromBeacon: 400, firm: true,
    // Seconds of steady tone that a fox begins and ends its minute with. The lengths are from the owner's memory of real
    // transmitters, not from any rule: tune them by ear. Without this line (as in Sprint) there are only call signs.
    // The third number is the silence after the closing tone, before the next fox comes on.
    longTone: [1, 1.5, 0.2],
    cabins: 7, boulders: 68, junctions: 34, links: 32, spurs: 25, streams: 10, marshes: 7, fences: 11, hills: 7, gullies: 3, stands: 9, logStacks: 14, landmarks: 6,
  },
  // Foxoring: many weak transmitters that send without a pause, each somewhere in a circle printed on the map. It is always on 80 m.
  // IARU = the rules of IARU Region 1, part B, appendix 6, as of 1 November 2026. USA = the ARRL's rules of 2024, appendix 6. ZRS = the results of the Slovenian foxoring competition of 2026.
  //  - foxes: IARU gives 8 to 10 for men of 21 (M21), 6 to 8 or 10 for most others; ZRS had 10, 8 and 6. 8 is the least M21 has, and what the colours, the keys and the clock's boxes can carry.
  //  - foxFromStart, foxApart, foxFromBeacon: IARU F20.3, not less than 250 m each, and here not scaled down as Classic's are.
  //  - worldSize: a guess. The smallest land on which 8 foxes that far apart have room: the shortest way round comes to some 3 km, as in ZRS (over 3.3 km for 10 foxes, straight from one to the next).
  //    IARU's 7 to 9 km for M21 are a longer way, measured otherwise, and too long to play.
  //  - foxOffTrail: a guess. Further from the trails than in the other formats, or running along them would do.
  //  - marker: no flag, only a small transmitter and two registering devices on a low stake (IARU F27.9, 27.11, FT2.6). The rules do not say how well it is hidden, nor how the devices look: guesses.
  foxoring: {
    marker: 'stake',
    foxes: 8, worldSize: 1200, slotSeconds: 0, foxFromStart: 250, foxApart: 250, foxFromBeacon: 250, foxOffTrail: [6, 45],
    // The circle on the map, in metres on the ground. IARU F23.3 asks for the orienteering maps' own circle and gives no size.
    // 75 m across is the footprint of symbol 703 in ISOM 2017-2, as a search quotes the O-Map Wiki (omapwiki.orienteering.sport); the review of the game says 5.0 mm at 1:15000, which comes to the same. Neither the standard nor that page was read here. The number beside it is a guess too: the rules only ask for the circle.
    // How far the fox is from its middle: IARU only says "close to" it and that the fox is clearly heard there, as it is at 30 m. So at most 30 m; the least is a guess.
    circle: { radius: 37.5, off: [10, 30] },
    // How near counts as found. The others have 2.5 m; here that found a fox before it was seen, as there is no flag to run to: so right up to the stake
    // of the registering device (IARU F27.9: within a metre of the transmitter). The owner's wish; 40 courses have no fox that cannot be come within 0.3 m of.
    punchRadius: 1.2,
    // How strong a fox is, over the distance d in metres: near / d / (1 + (d / range)³), where a fox of the other formats has `refDistance` / d.
    // IARU F27.3: clearly heard at 30 m, not at all at 250 m (10 mW into 30 cm of wire, where a Classic fox has 1 to 5 W); USA F1.2: just barely at 100 m. 1 / d alone falls too slowly for the first two.
    // These are fitted to that by the numbers: with all the gain the tone sinks into the hiss at some 130 m. `heard`: the level at which Arcade says that a fox is heard (a guess, -34 dB).
    weak: { near: 1.9, range: 60, heard: 0.02 },
    startGain: 12,                     // dB: a guess. At 0 dB Arcade loses a fox some 55 m off, at this 85
    toneSpread: 0.08,                  // IARU FT2.9 wants neighbours on different frequencies: here one dial hears them all, and they differ in pitch, by 11 Hz at the least
    cabins: 4, boulders: 32, junctions: 17, links: 16, spurs: 12, streams: 5, marshes: 4, fences: 6, hills: 4, gullies: 2, stands: 5, logStacks: 7, landmarks: 3,
  },
  // Only the first lesson has this one: Classic's turns of a minute with their long tones, on a piece of the same forest a tenth as large.
  // Three foxes, for with two there is hardly anything to tell apart, and with five one is silent for four minutes. For two, set `foxes` to 2
  // (and look for another LESSON_SEED: the third fox gone, all that is placed after it moves).
  lesson: {
    foxes: 3, worldSize: 500, slotSeconds: 60, foxFromStart: 150, foxApart: 140, foxFromBeacon: 100,
    longTone: [1, 1.5, 0.2],
    cabins: 2, boulders: 6, junctions: 4, links: 3, spurs: 3, streams: 1, marshes: 1, fences: 1, hills: 1, gullies: 0, stands: 1, logStacks: 2, landmarks: 0,
  },
  // What stands behind the menu: no course, only what is seen from one place. The land ends 130 m past the map, not 250: from there on the wood hides it.
  menu: {
    foxes: 0, worldSize: 240, margin: 130, slotSeconds: 0, foxFromStart: 0, foxApart: 0, foxFromBeacon: 0,
    cabins: 0, boulders: 5, junctions: 2, links: 0, spurs: 0, streams: 0, marshes: 0, fences: 0, hills: 0, gullies: 0, stands: 0, logStacks: 0, landmarks: 0,
  },
};
/** @type {FormatName} */ export const formatName = LESSON ? 'lesson' : MENU ? 'menu' : askedFormat;
/** @param {string | null | undefined} name @returns {Band} */ const bandOf = name => name === '2m' ? '2m' : '80m';
/** @param {string} format @param {Band} band @returns {Band} */ export const bandFor = (format, band) => format === 'classic' ? band : '80m';       // only Classic is held on 2 m too (IARU part B, 14.1)
const askedBand = bandFor(askedFormat, bandOf(runOnIt ? runOnIt.band : params.get('band')));
export const bandName = LESSON || MENU ? '80m' : askedBand;        // the first lesson is about the null, so it stays on 80 m
export const ASKED = { seed: askedSeed, format: askedFormat, band: askedBand, mode: askedMode };      // the menu starts from it
export const VHF = bandName === '2m';
export const FORMAT = FORMATS[formatName];
// The language stays in the address only if it came in it: a link to a course does not choose one for whoever gets it.
const langInUrl = /^\w+$/.test(params.get('lang') ?? '') ? `&lang=${params.get('lang')}` : '';
// The address of the menu with a course chosen; `play`: of that course's own page.
/** @param {number} s @param {Mode} m @param {string} c @param {Band} b */ export const query = (s, m, c, b, play = false) => `?seed=${s}&mode=${m}&course=${c}${bandFor(c, b) === '2m' ? '&band=2m' : ''}${play ? '&play=1' : ''}${MUTED ? '&mute=1' : ''}${testInUrl ? '&test=1' : ''}${langInUrl}`;
export const HOME = query(askedSeed, askedMode, askedFormat, askedBand);
/** @param {SavedRun | null} run */ export const isHome = run => run?.seed === askedSeed && run.format === askedFormat;      // whether a saved run (run.js) is on that course

// The 2 m receiver's attenuator, all the way in and all the way out, in dB: how weak a wave it hears at the best is the second. With 45 the straight wave of a transmitter 1500 m off with nothing in the way
// is 39 dB more than it takes to be clearly heard. A watt (IARU T2.8: 0.25 to 1 W) into a plain AM receiver makes that 36 to 44 dB, a quarter of one 6 dB less (docs/two-metres.md). It was 25, and half the transmitters could not be heard at the start.
const VHF_GAIN = [-75, 45];

export const CFG = {
  worldSize: FORMAT.worldSize,       // metres, square
  // the forms of the land, each a number of metres from its lowest to its highest (heightAt in world.js): 0 leaves that form out
  landRise: 44,          // the lie of the land: one long rise and fall, some 700 m from bottom to top, and more along the grain
  valleyDepth: 41,       // valleys, some 400 m from one to the next, and the broad heights between them
  grain: 2.2,            // how much longer those two are along the grain of the land than across it; at 1 they are round (at 1.6 many broad heights still were). Each course has a grain of its own
  sway: 100,             // metres: how far the lines of the valleys and heights are pushed about, from one side to the other
  crests: 0.4,           // how much of its height a broad height loses away from the crest that winds over it: at 0 it has a flat top
  spurs: 18,             // spurs and re-entrants on the hillsides, and knolls and saddles on the heights, some 100 m across
  knolls: 7,             // the same again, half as large
  terraces: 0.6,         // how level the steps on some of the hillsides are: 0 none, 1 quite level
  hillFolds: 36,         // how far the lines of the separate hills are pushed about, from one side to the other: at 0 their ridges are straight pieces, from some 55 on the lines fold over each other
  nicks: 0.25,           // how deep the re-entrants are that reach up to the tops of the separate hills, as a share of the hill's height there
  draws: 0.5,            // and those that reach up to the round tops of the broad heights, as a share of how far the ground falls within 80 m of the top (4 m at the most)
  outlets: 1.2,          // how deep the way out of a round hollow is cut, as a share of how deep the hollow is (6 m at the most)
  hillCount: FORMAT.hills, gullyCount: FORMAT.gullies,   // the few steep things set down on it
  foxCount: FORMAT.foxes,
  slotSeconds: FORMAT.slotSeconds,   // each fox's time on air per cycle
  longTone: FORMAT.longTone,         // the steady tones at its start and end, if the format has them
  weak: FORMAT.weak, circle: FORMAT.circle,       // foxoring only
  startGain: VHF ? 35 : FORMAT.startGain ?? 0,   // dB. On 2 m the attenuator is out but for 10: so four in five transmitters are clearly heard as a run begins, all of them faintly at least, and one in twenty is loud all round
  foxOffTrail: FORMAT.foxOffTrail ?? [4, 12],  // metres: a fox stands this far from the edge of the nearest trail
  startCorridor: 50,     // metres of taped corridor out of the start
  finishCorridor: 60,    // metres of taped corridor from the beacon to the finish line
  limitPace: 1.3,        // m/s along the shortest route that still makes the time limit
  wpm: 12,
  toneHz: 700,
  toneSpread: FORMAT.toneSpread ?? 0.015,     // how far off that each fox and the beacon may be, either way, as a share of it (0.015 is some 10 Hz): 0 puts all exactly on it
  volume: storedNumber('volume', 0.01, 1, 0.12),   // master output level (the - and + keys and the settings change it)
  worldVolume: 0.8,      // footsteps, wind, birds and breathing, relative to the receiver
  runSpeed: 3.8,         // m/s, steady run in open forest on the flat
  sprintSpeed: 5.6,      // m/s with Shift held
  testSprint: 14,        // m/s with Shift held in test mode, for getting round the map quickly
  walkSpeed: 2.0,        // m/s when exhausted
  keyTurnRate: 0.45,     // rad/s for arrow keys
  mouseSens: 0.0018,     // rad per pixel, times the player's own setting:
  mouseScale: storedNumber('mouse', 0.25, 4, 1),
  punchRadius: FORMAT.punchRadius ?? 2.5,      // metres: how near a fox you have to come for it to count as found
  gainMin: VHF ? VHF_GAIN[0] : -40, gainMax: VHF ? VHF_GAIN[1] : 24, gainStep: VHF ? 5 : 2,   // dB. On 2 m an attenuator of 120 dB in steps of 5, as the FoxRex 144 has
  refDistance: FORMAT.refDistance ?? 100,      // metres at which 0 dB gain just reaches full volume: how strong a transmitter is
  nullFloor: 0.02,       // leakage in the ferrite null (≈ -34 dB)
  senseFloor: 0.12,      // front/back ratio of the sense cardioid (≈ -18 dB)
  // 2 m (src/twoMetres.js): what makes a bearing lie, and how often. `npm run bearings` shows what a change comes to. docs/two-metres.md says which
  // of these numbers come from a source and which are guesses
  vhf: {
    power: 20,           // dB: how much stronger a transmitter is than on 80 m, 20 m from it with nothing in the way
    gain: VHF_GAIN,
    clear: 0.213,        // the carrier, after the attenuator, at which a transmitter is clearly audible: the tone 10 dB over the hiss, as the sensitivity of a receiver is given (10 dB of signal over noise)
    spare: 3,            // dB more than that by the straight way alone, for a Classic transmitter to be put somewhere (vhfPath.js, world.js): two ways that meet at the start can take some away
    fall: 10,            // dB weaker for twice the distance, from 20 to 300 m (W0QE); 6, as in free space, nearer and further
    hillShadow: 1.2,       // times the loss over a knife edge, for a hill in the way: 0 lets the wave through, 2 makes every hill a wall
    forestLoss: 5, forestMost: 11,    // dB the first 100 m of forest on the way would take, and what it comes to in the end (ITU-R P.833)
    reflect: 0.85,       // how much of the wave a steep face throws back (1 is a perfect mirror). More: more bearings that lie
    mirrors: 14,         // faces kept for each transmitter, the best lit
    steepFrom: 0.16, steepFull: 0.42,  // the slope from which a hillside begins to reflect, and at which it does so in full
    faceSize: 45,        // metres: how large a face is. A smaller one catches less of the wave
    mirrorTurn: 5,       // how badly a face does that looks the wrong way: more makes each hillside heard from fewer places
    ripple: 5,           // dB up and down over a few metres, where two paths of like strength meet
    nearEdge: 0.9, nearHouse: 1, nearFence: 0.6,   // how much of the wave the edge of a wood, a building and a fence close by throw back at the most: it comes and goes over a few metres
    nearWet: 0.4,        // so much more of it in a marsh
    // the sound of the receiver (audio.js): to tune by ear. CLAUDE.md says how to measure each
    hiss: 0.22,          // how loud the set hisses with no carrier. Twice as much is 6 dB louder; 0 is no hiss at all
    hissHalf: 0.3,       // the carrier, after the attenuator, that halves the hiss (at 1 the tone is at three quarters of full volume). Less: a faint fox already quiets it
    hissBand: [1200, 0.6],   // its colour: the middle of the band in Hz, and how narrow (Q). 80 m has 700 and 1.6, a hollow rush round the tone
    pitchHz: [300, 2000], pitchDb: [-30, 6],   // the pitch tone: from the first to the second, as the carrier goes from the one level to the other (after the attenuator; at 0 the tone is at three quarters of full volume)
    pitchLoud: 0.22, pitchDuck: 0.7,           // how loud it is, always the same, and what the Morse tone is turned down to beside it: together they stay under 1
    harmonics: [0.15, 0.08],   // the second and the third harmonic of the tone, as parts of the fundamental. 0, 0 is the pure tone of 80 m
  },
  // stamina: effort 0.45 is break-even; above it stamina drains, below it recovers.
  // climbEffort: what a climb adds, times its grade and the pace the hill leaves you (body.js); `npm run stamina` shows what that comes to
  staminaDrain: 0.065, staminaRecover: 0.16, climbEffort: 1.1,
  runRecover: 0.012,     // so much more a second a steady run on the flat gives back: an empty bar is full again after a minute of it (without this, three and a half)
  lowStamina: 0.35,      // below it you see that you tire (`tiredness()` in state.js), more and more down to 0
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
export const GAIT_STRIDE = [1, 0.9, 1.35, 1.8];                                 // metres per footstep: on the flat some 130, 165 and 180 steps a minute

// The rules have call signs for five. The other three are a guess that goes on in the same way: MO and the Morse digit.
/** @type {FoxCode[]} */ export const FOX_CODES  = ['MOE', 'MOI', 'MOS', 'MOH', 'MO5', 'MO6', 'MO7', 'MO8'];
// The last three were looked for by the numbers: to eyes that miss a kind of colour, no two of the eight are harder to tell apart than the closest two of the first five.
export const FOX_COLORS = ['#d62828', '#1d6fd6', '#168a40', '#a3169a', '#c77700', '#3214d2', '#645064', '#7d2800'];
export const LAST_KEY = Math.max(5, CFG.foxCount);        // the number keys that give a bearing its fox: 1 to this
export const COURSE_COLOR = '#c0168f', PENCIL = '#2b2b2b';
export const MORSE = { M: '--', O: '---', E: '.', I: '..', S: '...', H: '....', 5: '.....', 6: '-....', 7: '--...', 8: '---..', C: '-.-.', N: '-.', Q: '--.-', R: '.-.', T: '-', U: '..-', V: '...-' };
export const HALF = CFG.worldSize / 2, EXT = HALF + (FORMAT.margin ?? 250);      // metres from the middle to the edge of the map, and to that of the ground
export const BEYOND = EXT + 500;                 // and to the edge of the land drawn round it (terrain.js)

// ── seeded randomness: the same seed always gives the same course ──
export { mulberry32 };
export const rng = mulberry32(seed);

/** @param {number} s */
function makeNoise(s) {                       // smooth value noise, 0 … 1
  const own = Math.imul(s, 1274126177);
  /** @param {number} ix @param {number} iz */
  const h = (ix, iz) => {
    let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ own;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  };
  /** @param {number} t */
  const sm = t => t * t * (3 - 2 * t);
  /** @param {number} x @param {number} z */
  const at = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z), fx = sm(x - ix), fz = sm(z - iz);
    const a = h(ix, iz), b = h(ix + 1, iz), c = h(ix, iz + 1), d = h(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const remembering = () => {
    const was = new Float64Array(6).fill(NaN);   // the cell asked for last: ix, iz, and what its four corners come to
    /** @param {number} x @param {number} z */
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
