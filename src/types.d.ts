// What the pieces of data look like that the modules hand to one another: for `npm run types` only, nothing of it is in the game.
// A file that begins with `// @ts-check` is held against this; one that does not may still name a type, as src/world.js does for what it exports.
// Lengths are in metres, angles in radians, times in seconds, unless it says otherwise. A new field in the data belongs here too.

export interface Place { x: number; z: number }
export interface Round extends Place { r: number }
/** [x, z] */
export type Pair = [number, number];

export type Mode = 'arcade' | 'sim';
export type FormatName = 'classic' | 'sprint' | 'foxoring' | 'lesson' | 'menu';
export type RaceName = 'classic' | 'sprint' | 'foxoring';
export type Band = '80m' | '2m';
export type FoxCode = 'MOE' | 'MOI' | 'MOS' | 'MOH' | 'MO5' | 'MO6' | 'MO7' | 'MO8';

// ── src/config.js ──
export interface Format {
  foxes: number; worldSize: number; slotSeconds: number;
  foxFromStart: number; foxApart: number; foxFromBeacon: number;
  cabins: number; boulders: number; junctions: number; links: number; spurs: number; streams: number; marshes: number; fences: number;
  hills: number; gullies: number; stands: number; logStacks: number; landmarks: number;
  /** the distances are never bent */
  firm?: boolean;
  /** land beyond the map, 250 if it does not say */
  margin?: number;
  marker?: 'stand' | 'stake';
  refDistance?: number; startGain?: number; punchRadius?: number; toneSpread?: number;
  foxOffTrail?: Pair;
  /** seconds: the opening tone, the closing tone, the silence after it */
  longTone?: [number, number, number];
  circle?: { radius: number; off: Pair };
  weak?: { near: number; range: number; heard: number };
}

// ── src/world.js ──
export interface Fox extends Place { code: FoxCode; color: string; found: boolean }
export interface Circle extends Round { code: FoxCode }
export interface TrailType { name: 'road' | 'path' | 'small path'; half: number; speed: number; color: number; dash: number[]; line: number }
/** `from`: where it begins, a node or the trail it branches off. `to`: the node it ends at; a dead-end spur has none. */
export interface Trail { type: TrailType; pts: Place[]; from: Place | Trail; to?: Place }
/** `box`: xMin, xMax, zMin, zMax */
export interface Corridor { pts: Place[]; half: number; box: number[] }
export interface Tape { a: Place; b: Place }
/** Across a corridor, from `a` to `b`; (ux, uz) is the way you run, `half` half its length. */
export interface Line extends Tape, Place { ux: number; uz: number; half: number }
export interface Lines { start: Line; away: Line; finish: Line }
export interface Hill extends Round {
  h: number; long: number; turn: number; fold: number; far: number; limbs: number[][];
  nicks: { x: number; z: number; cx: number; cz: number; w: number; full: number; deep: number }[];
}
export interface Gully { ax: number; az: number; bx: number; bz: number; w: number; depth: number }
export interface Cabin extends Place {
  kind: 'cabin' | 'lodge' | 'barn' | 'hayrack' | 'church' | 'tower' | 'beehouse' | 'ruin';
  rot: number; door?: Place; yard?: { hw: number; back: number; front: number };
}
export interface Outbuilding extends Place { kind: 'woodshed' | 'outhouse' | 'woodpile'; rot: number; home: number }
/** A box on the ground you cannot walk through; `r` reaches its corners. */
export interface Block extends Round { rot: number; cos: number; sin: number; hw: number; hd: number }
/** `bed` and `y` (the water) are heights. */
export interface StreamPoint extends Place { bed: number; y: number; ford: boolean | 'between'; under: boolean | 'between'; out: number; trail: object | null; on?: StreamPoint }
/** A row of points that also says where it ends. */
export interface Stream extends Array<StreamPoint> { endsInMarsh?: boolean; pool?: Pool; into?: Stream; joint?: number; keep?: number; met?: number }
export interface Pool extends Place { rx: number; rz: number; cos: number; sin: number; level: number; depth: number }
export interface Mouth extends Place { y: number; out: number[] }
export interface Crossing extends Place {
  kind: 'pipe' | 'slab' | 'ford'; y: number; dir: number[]; along: number[]; level: number; half: number;
  a?: Mouth | null; b?: Mouth | null;
}
export interface Tree extends Place { k: number; cls: number; rot: number; hue: number; sat: number; lit: number; pole?: boolean }
export interface Fern extends Place { k: number; rot: number }
export interface Reed extends Place { k: number }
export interface HuntingStand extends Place { rot: number }
export interface LogStack extends Place { rot: number; big: boolean }
/** What `import * as world from './world.js'` gives: handed to those who may not import it. */
export type World = typeof import('./world.js');

// ── src/state.js ──
export interface Player extends Place { yaw: number; pitch: number }
export interface Punch { code: FoxCode; t: number }
/** `t`: the run's time it was taken at; none in a run saved before lines had one. */
export interface Bearing extends Place { yaw: number; color: string; t?: number }
export interface State {
  state: 'menu' | 'running' | 'paused' | 'finished' | 'lost';
  mode: Mode;
  rx: 'rod' | 'loop'; gainDb: number; pitch: boolean; channel: 'foxes' | 'beacon'; onlyFox: number | null; sense: boolean; senseDir: number; rxAngle: number;
  stamina: number; exhausted: boolean; breath: number; breathPhase: number;
  test: boolean; tested: boolean; stepDist: number; bobAmp: number; bob: boolean;
  raceStart: number; finalTime: number; assisted: boolean; left: boolean; punches: Punch[]; home: boolean;
  /** x, z, t of one point after the other, in tenths */
  route: number[];
  placing: { yaw: number; color: string; rubs?: undefined } | { rubs: true; yaw?: undefined; color?: undefined } | null; ghost: Place | null;
  /** null until the first click */
  audio: ReturnType<typeof import('./audio.js').initAudio> | null;
  nextBird: number;
}
/** What is under your feet (src/body.js). */
export interface Surface { name: 'water' | 'gravel' | 'dirt' | 'marsh' | 'thicket' | 'fern' | 'grass' | 'forest'; speed: number; effort: number }

// ── src/quickest.js ──
/** A way: `order` has the foxes' indices, `ends` where in the line each stop is: the foxes (none where it is `direct`), the mouth of the finish corridor, the finish. */
export interface QuickWay { order: number[]; direct: boolean; line: Pair[]; ends: number[]; length: number; time: number }

// ── src/twoMetres.js ──
/** One way a transmitter comes in by: from the direction (ux, uz), off what stands at x, z; `loss` in dB. */
export interface Path extends Place { kind: 'direct' | 'reflection' | 'near'; ux: number; uz: number; loss: number; power: number }

// ── src/analysis.js: times in seconds of the run, a fox by its index, -1 for none ──
export interface Span { from: number; to: number }
/** Where you were at `t`, `l` metres gone. */
export interface Moment extends Place { t: number; l: number }
/** `run`: come to from the point before, not over a gap in the route */
export interface RoutePoint extends Moment { run: boolean }
export interface Spell extends Place, Span {}
export interface Turn extends Span { fox: number }
export interface Stop extends Spell { time: number; parts: { fox: number; time: number }[] }
/** `goal`: the fox it leads to, -1 for the finish */
export interface Leg extends Span { goal: number; time: number; length: number; straight: number; standing: number; turns: number; heard: number }
export interface Piece extends Turn { leg: number; lines: Moment[][] }

// ── src/run.js ──
export interface SavedRun {
  version: number; seed: number; mark: number; format: RaceName; band?: Band; mode: Mode; time: number; player: Player;
  stamina: number; exhausted: boolean; gain: number; channel: State['channel']; assisted: boolean; tested: boolean;
  punches: Punch[]; home?: boolean; bearings: Bearing[]; route: number[];
}
