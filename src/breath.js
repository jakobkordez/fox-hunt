// The runner's breath, as heard from inside the head: soft noise through a throat and a mouth that change shape between the
// in-breath and the out-breath. There is nothing voiced in it, so it is anybody's. It knows nothing of the game (a context, a place
// to play into, and an effort from 0 to 1), so that it can be rendered offline, without a sound.
//
// All numbers here are guesses, set by measuring and by looking at spectrograms, but for the rates (a runner takes some 30 to 45
// breaths a minute, and 55 to 60 all out). What binds them: the receiver's tone is at 700 Hz, and a faint one must stay audible. So
// no resonance lies in 600 to 850 Hz, and DIP takes out a little more there.

const LOUD = 0.34, IN_LOUD = 0.72;       // how loud at full effort, and an in-breath's share of that
const LOUDER = 0.95;                     // with effort, by this power: a steady run on the level is an effort of 0.23, a sprint soon 1
const FAINT = 0.2;                       // below this effort it fades sooner still: who stands and has rested breathes without a sound
const RATE = [15, 42, 0.6];              // breaths a minute: standing, what full effort adds, and by which power of the effort
const REST = 0.34;                       // the rest after an out-breath, as a share of the whole, when calm; none at full effort
const IN_SHARE = [0.4, 0.46];            // the in-breath's share of the rest of it, calm and at full effort
const VARY = { long: 0.1, loud: 0.2, colour: 0.05 };      // how far one breath is off the next, either way, as a share
const ROUGH = 0.35;                      // how much of the rough noise there is in an out-breath at full effort: at 2.2 it gurgled
const DIP = { hz: 700, q: 1.6, db: -3 };  // a deeper one sounds hollow

// The resonances, from the throat up, of a mouth that is wide open. Each glides a little, from its first frequency to its second, in the course of a
// half-breath. `db`: how far it stands out, calm and at full effort. They are wide and low, for an open throat hardly rings. The first says how open the mouth
// is: at 340 Hz, with the others narrow and twice as high, it sounded as if the runner had something in the mouth.
const THROAT = [
  { q: 1.6, in: { hz: [1020, 1050], db: [2, 3] }, out: { hz: [980, 940], db: [5, 8] } },
  { q: 1.8, in: { hz: [1750, 1850], db: [6, 8] }, out: { hz: [1450, 1380], db: [5, 7] } },
  { q: 2.2, in: { hz: [2900, 3000], db: [5, 7] }, out: { hz: [2700, 2620], db: [4, 6] } },
];

const mix = (a, b, t) => a + (b - a) * t;
const either = share => 1 + share * (Math.random() * 2 - 1);

// How fast the air goes, 0 to 1, over a half-breath: drawn in ever faster and cut off, let out at once and then for long.
// The harder the effort, the sooner it is in full flow and the longer it stays there: the exhausted have no gap between their breaths.
const flowIn = (x, effort) => Math.sin(Math.PI * x ** mix(1.5, 1.05, effort));
const flowOut = (x, effort) => mix(1.55, 1.4, effort) * (1 - Math.exp(-9 * x)) * (1 - x) ** mix(1.2, 0.8, effort);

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
// 0 to 1: up from 0.75 by way of 1 (which is 0) to 0.25 on the in-breath, down to 0.75 on the out-breath, and there it rests. So its sine is how full the lungs are.
export function makeBreath(ctx, dest, t0 = 0) {
  const filter = (type, hz, q, to) => {
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; f.connect(to); return f;
  };
  const gain = to => { const g = ctx.createGain(); g.gain.value = 0; g.connect(to); return g; };
  const flow = gain(dest), soft = filter('lowpass', 1500, 0.5, flow), dip = filter('peaking', DIP.hz, DIP.q, soft);
  dip.gain.value = DIP.db;
  let into = dip;
  const throat = THROAT.map(r => (into = filter('peaking', r.in.hz[0], r.q, into)));
  const rough = gain(throat[0]);              // from the throat, so past the resonances of the mouth
  const play = (buffer, to) => { const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; src.connect(to); src.start(t0); };
  play(airLoop(ctx, 6, 12000, 7, v => Math.max(0.2, 1 + 0.16 * v)), into);
  // The rough one flutters, some 40 times a second and never evenly: a rattle in the throat. An even flutter would be a voice.
  play(airLoop(ctx, 3.7, 700, 40, v => 0.7 + 0.6 * Math.max(-1, Math.min(2, v))), rough);

  let part = 0, at, own;                      // part: 0 in, 1 out, 2 rest; at: seconds into it; own: what this one breath has of its own
  const draw = () => { own = { long: either(VARY.long), share: either(VARY.long / 2), loud: [either(VARY.loud), either(VARY.loud)], colour: either(VARY.colour) }; };
  const lengths = effort => {
    const whole = 60 * own.long / (RATE[0] + RATE[1] * effort ** RATE[2]), rest = whole * REST * (1 - effort) ** 1.5;
    const inn = (whole - rest) * mix(...IN_SHARE, effort) * own.share;
    return [inn, whole - rest - inn, rest];
  };
  draw();
  at = lengths(0)[0] / 2;                     // the first one is half-way in: its place is 0, as S.breathPhase begins with

  const loudness = effort => LOUD * effort ** LOUDER * Math.min(1, effort / FAINT) ** 0.6;
  return function step(effort, dt) {
    let long = lengths(effort);
    for (at += dt; at >= long[part];) {
      at -= long[part]; part = (part + 1) % 3;
      if (!part) { draw(); long = lengths(effort); }
    }
    const x = part < 2 ? at / long[part] : 1, now = ctx.currentTime;
    const air = part ? flowOut(x, effort) : flowIn(x, effort), loud = own.loud[part ? 1 : 0];
    const to = (param, value, slow) => param.setTargetAtTime(value, now, slow);
    to(flow.gain, loudness(effort) * loud * air * (part ? 1 : IN_LOUD), 0.025);
    // fast air hisses higher than slow air; much lower than this, and it is breath through a cloth
    to(soft.frequency, (part ? 2400 : 3000) + (part ? 5200 : 6000) * air * (0.6 + 0.4 * effort), 0.03);
    to(rough.gain, part ? ROUGH * effort ** 2.5 * air : 0, 0.03);
    // The throat glides from one shape into the other, and takes that of the coming in-breath in the rest.
    THROAT.forEach((r, i) => {
      const { hz, db } = r[part === 1 ? 'out' : 'in'];
      to(throat[i].frequency, mix(...hz, part < 2 ? x : 0) * own.colour, 0.05);
      to(throat[i].gain, mix(...db, effort), 0.05);
    });
    return part === 0 ? (0.75 + x / 2) % 1 : part === 1 ? 0.25 + x / 2 : 0.75;
  };
}
