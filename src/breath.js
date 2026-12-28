// The runner's breath, as heard from inside the head: soft noise through a throat and a mouth that change shape between the
// in-breath and the out-breath. There is nothing voiced in it, so it is anybody's. It knows nothing of the game (a context, a place
// to play into, and an effort from 0 to 1), so that it can be rendered offline, without a sound.
//
// Its colour, its rise and its fall are those of real people: measured from three recordings of heavy breathing in the public domain (Wikimedia Commons:
// "Heavy breathing 2", "Heavy breathing 3", "Breathing man"), by thirds of an octave. The two halves of a breath are hardly alike there. The in-breath is a
// high, soft cloud at 2500 to 5000 Hz that swells and fades. The out-breath starts at once, lies at 500 to 1000 Hz and dies away, and there is a pause
// before it and a longer one after it. With both halves alike it sounded like a saw. How it changes with effort is a guess, but for the rates (a runner
// takes some 30 to 45 breaths a minute, and 50 to 60 all out). The receiver's tone is at 700 Hz, and a faint one must stay audible: DIP is for that.

const LOUD = 0.28, IN_LOUD = 0.5;        // how loud at full effort, and an in-breath's share of that
const LOUDER = 1.1;                      // with effort, by this power: a steady run on the level is an effort of 0.23, a sprint soon 1
const FAINT = 0.2;                       // below this effort it fades sooner still: who stands and has rested breathes without a sound
const RATE = [16, 35, 0.6];              // breaths a minute: standing, what full effort adds, and by which power of the effort
const REST = [0.34, 0.06];               // the rest after an out-breath, as a share of the whole, calm and at full effort
const TURN = [0.09, 0.05];               // the pause between the in-breath and the out-breath, likewise
const IN_SHARE = 0.46;                   // the in-breath's share of what is left
const VARY = { long: 0.1, loud: 0.2, colour: 0.05 };      // how far one breath is off the next, either way, as a share
const ROUGH = 0.35;                      // how much of the rough noise there is in an out-breath at full effort: at 2.2 it gurgled
const DIP = { hz: 700, q: 1.6, db: -3 };

// The resonances, from the throat up, and above them where the air is cut off (`TOP`, in slow and in fast air). Fitted with the filters' own
// formulas, to within 1 dB on the whole, to the recordings from 500 to 10000 Hz (a little less at 630 Hz, for the foxes' tone; below 500 Hz they have the room's
// hum, so that is a guess). Each has the place, the sharpness and the height it has in the in-breath and in the out-breath.
const THROAT = [
  { in: { hz: 900, q: 1.0, db: 7.3 }, out: { hz: 540, q: 1.0, db: 14 } },
  { in: { hz: 2580, q: 1.6, db: 9.9 }, out: { hz: 1070, q: 3.7, db: 9 } },
  { in: { hz: 4450, q: 1.3, db: 9.3 }, out: { hz: 2450, q: 2.3, db: 3.9 } },
];
const TOP = { in: [5000, 10500], out: [3000, 6700] };

const mix = (a, b, t) => a + (b - a) * t;
const either = share => 1 + share * (Math.random() * 2 - 1);

// How fast the air goes, 0 to 1, over a half-breath: the in-breath swells and fades, the out-breath is let out at once and dies away.
const flowIn = x => Math.sin(Math.PI * x ** 0.85) ** 0.9;
const flowOut = x => 1.4 * (1 - Math.exp(-10 * x)) * (1 - x) ** 0.9;

// A loop of soft noise: less of it the higher, as of air in a pipe, dull above `top` Hz, and little of the rumble below 300 Hz.
// Its strength wavers by `waver(v)`, where v is a slow noise (mean 0, spread 1) of up to `hz`. The end runs over into the beginning, or the seam would tick.
function airLoop(ctx, seconds, top, hz, waver) {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), seam = Math.floor(0.05 * sr), all = new Float32Array(n + seam);
  const pole = f => 1 - Math.exp(-2 * Math.PI * f / sr), slow = pole(hz), deep = pole(300), dull = pole(top), even = Math.sqrt(3 * 4 / slow);
  let a = 0, b = 0, c = 0, low = 0, air = 0, v1 = 0, v2 = 0;
  for (let i = -sr >> 2; i < all.length; i++) {               // a quarter of a second first, for the filters to settle
    const w = Math.random() * 2 - 1;
    a = 0.99765 * a + 0.099046 * w; b = 0.963 * b + 0.2965164 * w; c = 0.57 * c + 1.0526913 * w;       // pink noise by Paul Kellet's three poles
    const pink = a + b + c + 0.1848 * w;
    low += (pink - low) * deep; air += (pink - low - air) * dull;
    v1 += (Math.random() * 2 - 1 - v1) * slow; v2 += (v1 - v2) * slow;
    if (i >= 0) all[i] = 0.12 * air * waver(v2 * even);
  }
  const buf = ctx.createBuffer(1, n, sr), data = buf.getChannelData(0);
  data.set(all.subarray(0, n));
  for (let i = 0; i < seam; i++) { const t = i / seam * Math.PI / 2; data[i] = all[i] * Math.sin(t) + all[n + i] * Math.cos(t); }
  return buf;
}

// Makes the breath and returns its step(effort, dt), to be called once a simulation step. That moves the breath on and returns where the chest is,
// 0 to 1: up from 0.75 by way of 1 (which is 0) to 0.25 on the in-breath, where it turns, down to 0.75 on the out-breath, and there it rests. So its sine is how full the lungs are.
export function makeBreath(ctx, dest, t0 = 0) {
  const filter = (type, hz, q, to) => {
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; f.connect(to); return f;
  };
  const gain = to => { const g = ctx.createGain(); g.gain.value = 0; g.connect(to); return g; };
  const flow = gain(dest), soft = filter('lowpass', 1500, 0.5, flow), dip = filter('peaking', DIP.hz, DIP.q, soft);
  dip.gain.value = DIP.db;
  let into = dip;
  const throat = THROAT.map(r => (into = filter('peaking', r.in.hz, r.in.q, into)));
  const rough = gain(throat[0]);              // from the throat, so past the resonances of the mouth
  const play = (buffer, to) => { const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; src.connect(to); src.start(t0); };
  play(airLoop(ctx, 6, 12000, 7, v => Math.max(0.2, 1 + 0.16 * v)), into);
  // The rough one flutters, some 40 times a second and never evenly: a rattle in the throat. An even flutter would be a voice.
  play(airLoop(ctx, 3.7, 700, 40, v => 0.7 + 0.6 * Math.max(-1, Math.min(2, v))), rough);

  let part = 0, at, own;                      // part: 0 in, 1 the turn, 2 out, 3 rest; at: seconds into it; own: what this one breath has of its own
  const draw = () => { own = { long: either(VARY.long), share: either(VARY.long / 2), loud: [either(VARY.loud), either(VARY.loud)], colour: either(VARY.colour) }; };
  const lengths = effort => {
    const whole = 60 * own.long / (RATE[0] + RATE[1] * effort ** RATE[2]), rest = whole * mix(...REST, effort ** 0.7), turn = whole * mix(...TURN, effort);
    const inn = (whole - rest - turn) * IN_SHARE * own.share;
    return [inn, turn, whole - rest - turn - inn, rest];
  };
  draw();
  at = lengths(0)[0] / 2;                     // the first one is half-way in: its place is 0, as S.breathPhase begins with

  const loudness = effort => LOUD * effort ** LOUDER * Math.min(1, effort / FAINT) ** 0.6;
  return function step(effort, dt) {
    let long = lengths(effort);
    for (at += dt; at >= long[part];) {
      at -= long[part]; part = (part + 1) % 4;
      if (!part) { draw(); long = lengths(effort); }
    }
    const x = at / long[part], now = ctx.currentTime, out = part === 1 || part === 2, half = out ? 'out' : 'in';      // in a pause the mouth takes the shape of what comes
    const air = part === 0 ? flowIn(x) : part === 2 ? flowOut(x) : 0;
    const to = (param, value, slow) => param.setTargetAtTime(value, now, slow);
    to(flow.gain, loudness(effort) * own.loud[out ? 1 : 0] * air * (out ? 1 : IN_LOUD), 0.02);
    to(soft.frequency, mix(...TOP[half], air * (0.6 + 0.4 * effort)), 0.03);             // fast air hisses higher than slow air
    to(rough.gain, out ? ROUGH * effort ** 2.5 * air : 0, 0.03);
    THROAT.forEach((r, i) => {
      to(throat[i].frequency, r[half].hz * own.colour, 0.03);
      to(throat[i].Q, r[half].q, 0.03);
      to(throat[i].gain, r[half].db, 0.03);
    });
    return part === 0 ? (0.75 + x / 2) % 1 : part === 1 ? 0.25 : part === 2 ? 0.25 + x / 2 : 0.75;
  };
}
