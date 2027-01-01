// All sound, synthesised with WebAudio: the receiver (keyed Morse tone plus hiss) and the world
// around you (footsteps per surface, wind, birds; the breath is made in breath.js).

import { CFG, FOX_CODES, MORSE, MUTED, VHF, mulberry32, noise, seed } from './config.js';
import { S } from './state.js';
import { activeFox } from './receiver.js';
import { makeBreath } from './breath.js';

// The pitch of each fox, and last the beacon's, in Hz: no transmitter is exactly on its frequency. They are the course's own, from
// a random source of their own, and no two are closer than GAP times the spread, so that one can just be told from the next.
function pitches() {
  const own = mulberry32(seed ^ 0x70e5), n = CFG.foxCount + 1, GAP = Math.min(0.28, 1.6 / (n - 1));
  const off = Array.from({ length: n }, () => own() * (2 - (n - 1) * GAP)).sort((a, b) => a - b).map((v, i) => v + i * GAP - 1);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(own() * (i + 1)); [off[i], off[j]] = [off[j], off[i]]; }
  return off.map(v => CFG.toneHz * (1 + v * CFG.toneSpread));
}

// What each fox sends, and last the beacon, and how fast (words a minute): its call sign and MO. On course 599, the best report there is, a contest is on.
// The second fox has a hand key there (`fist`) and is slower, so in Sprint, where a turn is 12 s, its call names it once and not twice: then there is room for two calls.
// Where a fox has long tones (Classic) it begins its minute with VVV there, the sign for a test, and ends it with QRT, "I stop sending" (`edges`).
function messages() {
  const codes = FOX_CODES.slice(0, CFG.foxCount), HAND = 1, SPEEDS = [32, 20, 28, 36, 50, 30, 34, 26];
  if (seed !== 599) return [...codes, 'MO'].map(text => ({ text, wpm: CFG.wpm, fist: false }));
  const short = CFG.slotSeconds > 0 && CFG.slotSeconds < 20;
  return [...codes.map((code, i) => ({ text: i === HAND && short ? `CQ ${code} TEST` : `CQ ${code} ${code} TEST`, wpm: SPEEDS[i], fist: i === HAND, edges: ['VVV', 'QRT'] })), { text: 'R 5NN TU', wpm: 28, fist: false }];
}
// An unsteady hand: how much longer or shorter than it should be each thing comes out, from `least` to `most` times. Dots and dashes stay apart.
const FIST = { '.': [0.75, 1.3], '-': [0.85, 1.35], gap: [0.65, 1.4], space: [0.6, 1.7] }, FIST_CALLS = 4;      // calls before it comes round again
const even = () => 1;
const unsteady = n => { const own = mulberry32(seed ^ 0xf157 ^ n); return what => { const [least, most] = FIST[what]; return least + own() * (most - least); }; };

// One period of the tone, `a` in radians, never over 1. On 80 m it is a pure sine. A small AM set for 2 m adds a little second harmonic,
// in the phase in which a detector's bend makes it (one side of the wave taller), and a little third, which flattens both sides.
const bent = a => Math.sin(a) - CFG.vhf.harmonics[0] * Math.cos(2 * a) + CFG.vhf.harmonics[1] * Math.sin(3 * a);
const peak = VHF ? Math.max(...Array.from({ length: 720 }, (_, i) => Math.abs(bent(i * Math.PI / 360)))) : 1;
const wave = VHF ? a => bent(a) / peak : Math.sin;

// `ran`: seconds the run has gone on already, if it was taken up again after a refresh.
export function initAudio(ran = 0) {
  const ctx = new AudioContext();
  const sr = ctx.sampleRate, ramp = 0.005, hz = pitches();
  const writeTone = (data, t, len, hz) => {
    const w = 2 * Math.PI * hz / sr, i0 = Math.floor(t * sr), i1 = Math.min(data.length, Math.floor((t + len) * sr));
    for (let i = i0; i < i1; i++) {
      const tt = i / sr - t;
      data[i] = wave(w * i) * Math.min(1, tt / ramp, (len - tt) / ramp);
    }
  };
  // How long a message is in Morse units, with the word gap after it. (The gap between two words is the one after a letter and 4 more.)
  const wordUnits = text => [...text].reduce((n, ch) => n + (ch === ' ' ? 4 : [...MORSE[ch]].reduce((m, sym) => m + (sym === '-' ? 4 : 2), 2)), 4);
  const unitOf = wpm => 1.2 / wpm;                         // seconds
  const sending = ({ text, wpm }) => (wordUnits(text) - 7) * unitOf(wpm);    // seconds from its first key-down to its last key-up
  const LEAD = 0.25;                                       // seconds of silence a buffer begins with
  // The message once, from `t` on: tells `tone` of each key-down, returns when the gap after its last letter ends. `hand` is `even` or an unsteady one.
  const key = (text, unit, t, hand, tone) => {
    for (const ch of text) {
      if (ch === ' ') { t += 4 * unit * hand('space'); continue; }
      for (const sym of MORSE[ch]) { const len = (sym === '-' ? 3 : 1) * unit * hand(sym); tone(t, len); t += len + unit * hand('gap'); }
      t += 2 * unit * hand('space');
    }
    return t;
  };
  // A loop of the message, one every `seconds`. By hand no two are alike, but each takes as long as an even one would.
  const keyed = ({ text, wpm, fist }, seconds, hz, calls = fist ? FIST_CALLS : 1, lead = LEAD) => {
    const unit = unitOf(wpm), buf = ctx.createBuffer(1, Math.round(calls * seconds * sr), sr), data = buf.getChannelData(0);
    for (let n = 0; n < calls; n++) {
      const hand = () => fist ? unsteady(n) : even, slower = fist ? key(text, 1, 0, hand(), () => {}) / (wordUnits(text) - 4) : 1;
      key(text, unit / slower, n * seconds + lead, hand(), (t, len) => writeTone(data, t, len, hz));
    }
    return buf;
  };
  const sent = messages(), beacon = sent[CFG.foxCount];
  // What a fox's minute begins and ends with, where it does: the two long tones, or the two words in their place. The first word has the
  // LEAD before it, or the gate, which takes a moment to open, would swallow its first dot; both have a letter's gap after them, for an unsteady hand may end late.
  const edges = sent.slice(0, CFG.foxCount).map((what, i) => (CFG.longTone ?? []).slice(0, 2).map((len, end) => {
    if (what.edges) {
      const word = { ...what, text: what.edges[end] }, lead = end ? 0 : LEAD;
      return keyed(word, lead + sending(word) + 3 * unitOf(word.wpm), hz[i], 1, lead);
    }
    const buf = ctx.createBuffer(1, Math.round(len * sr), sr);
    writeTone(buf.getChannelData(0), 0, len, hz[i]);
    return buf;
  }));
  // Each fox repeats its call sign for the whole of its slot. Its loop is stretched a little so
  // that a whole number of repeats fills the slot: every slot then starts on a clean call sign,
  // and the receiver only has to open the right fox's gate at the right time.
  const every = sent.slice(0, CFG.foxCount).map((what, i) => {      // seconds from one call to the next
    const own = wordUnits(what.text) * unitOf(what.wpm), natural = own + LEAD;
    if (CFG.longTone) {            // whole calls between the two edges, with the same pause before, between and after them
      const call = sending(what), room = CFG.slotSeconds - edges[i][0].duration - edges[i][1].duration - (CFG.longTone[2] ?? 0);
      return (room + call) / Math.floor((room + call) / natural);
    }
    if (!CFG.slotSeconds) return natural;      // foxoring: call after call
    // Sprint: as many whole calls as have room with a word's gap (7 units) after each, evenly spaced. The LEAD is a part of that gap here and not
    // on top of it: MO5 fills a third of the 12 s to the unit, so all five foxes send three calls, one every 4 s. (The 1e-6 is for rounding.)
    return CFG.slotSeconds / Math.max(1, Math.floor(CFG.slotSeconds / own + 1e-6));
  });
  const foxBufs = every.map((seconds, i) => keyed(sent[i], seconds, hz[i]));
  // Finish beacon: "MO" continuously on its own frequency.
  const beaconBuf = keyed(beacon, wordUnits(beacon.text) * unitOf(beacon.wpm) + LEAD, hz[CFG.foxCount]);
  const noiseBuf = ctx.createBuffer(1, sr * 4, sr);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // Two buses: the receiver (headphones) and the world around you.
  const master = ctx.createGain(); master.gain.value = MUTED ? 0 : CFG.volume; master.connect(ctx.destination);
  const bus = v => { const g = ctx.createGain(); g.gain.value = v; g.connect(master); return g; };
  const rxBus = bus(1), worldBus = bus(CFG.worldVolume);
  const mkGain = dest => { const g = ctx.createGain(); g.gain.value = 0; g.connect(dest); return g; };
  const filter = (type, freq, q, dest) => {
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; f.connect(dest); return f;
  };
  const foxGains = foxBufs.map(() => mkGain(rxBus)), beaconGain = mkGain(rxBus), noiseGain = mkGain(rxBus);
  const windGain = mkGain(worldBus);
  const hissBp = filter('bandpass', ...(VHF ? CFG.vhf.hissBand : [CFG.toneHz, 1.6]), noiseGain);
  const windLp = filter('lowpass', 350, 0.5, windGain);
  const t0 = ctx.currentTime + 0.05;
  const into = b => ran % b.duration;              // the call signs go on from where they would be by now
  const calls = CFG.longTone ? [] : foxBufs.map((b, i) => [b, foxGains[i], into(b)]);
  for (const [buffer, dest, offset] of [...calls, [beaconBuf, beaconGain, into(beaconBuf)], [noiseBuf, hissBp, 0], [noiseBuf, windLp, 0.9]]) {
    const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; src.connect(dest); src.start(t0, offset);
  }
  const keyer = CFG.longTone ? slotKeyer(ctx, t0, ran, foxGains, foxBufs.map((calls, i) => ({ long: edges[i], calls, first: every[i] - sending(sent[i]) - LEAD, tail: LEAD })), S.onlyFox) : null;
  keyer?.keyAhead();
  // The pitch tone of 2 m: a plain tone that goes up with the strength of the carrier, whatever its keying.
  let pitch = null;
  if (VHF) { const o = ctx.createOscillator(); pitch = { o, gain: mkGain(rxBus) }; o.frequency.value = CFG.vhf.pitchHz[0]; o.connect(pitch.gain); o.start(t0); }
  return { ctx, master, rxBus, pitch, worldBus, foxGains, beaconGain, noiseGain, windGain, windLp, breathe: makeBreath(ctx, worldBus, t0), noiseBuf, t0, keyAhead: keyer?.keyAhead, takeTurns: keyer?.takeTurns };
}

// The keying of a format with long tones. A slot is a long tone, the fox's loop of calls and a long tone, each started and
// stopped by the audio clock at times worked out from the start of the run, so nothing adds up and a pause holds it all.
// Of each fox: `long`, its two long tones (or words in their place); `calls`, its loop; `first`, the seconds from the opening tone to the loop's start;
// and `tail`, the seconds before the closing tone at which the loop stops.
// `keyAhead` sees to it that the coming slot is laid out a whole slot ahead: called often, it acts once a slot.
// `only` (the first lesson): the one fox that sends for now, call after call without a long tone, until `takeTurns` is called.
function slotKeyer(ctx, t0, ran, foxGains, loops, only) {
  const slot = CFG.slotSeconds, hush = CFG.longTone[2] ?? 0;     // hush: the silence a slot ends with
  let start = t0 - ran, next = Math.floor(ran / slot), alone = null;
  const play = (buffer, dest, from, to, loop, earliest) => {
    const at = Math.max(from, earliest);           // later than `from` if the run is taken up in the middle of it
    if (at >= to) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = loop; src.connect(dest);
    src.start(at, (at - from) % buffer.duration); src.stop(to);
  };
  // A gate that nothing plays into is put to sleep by the browser and works off none of the levels it is sent: they would pile up
  // for four minutes until its fox is on again. So a silent loop runs into all of them.
  const silence = ctx.createBufferSource();
  silence.buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); silence.loop = true;
  foxGains.forEach(g => silence.connect(g)); silence.start(t0);
  if (only !== null) {
    alone = ctx.createBufferSource();
    alone.buffer = loops[only].calls; alone.loop = true; alone.connect(foxGains[only]); alone.start(t0);
  }
  // From now on they take turns. The one that has been sending alone is in the middle of its turn, with `left` seconds to go, or up to
  // one call more: its slot is put where its calls are in step with those already running, which go on to the closing tone.
  // Returns when the first slot of the cycle would have begun: the new start of the run.
  const takeTurns = left => {
    const { long: [opening, closing], calls, first, tail } = loops[only], inStep = t0 - first - opening.duration;
    const from = inStep + Math.ceil((ctx.currentTime + left - slot - inStep) / calls.duration) * calls.duration, end = from + slot - hush;
    alone.stop(end - closing.duration - tail); alone = null;
    play(closing, foxGains[only], end - closing.duration, end, false, 0);
    start = from - only * slot; next = only + 1;
    keyAhead();
    return start;
  };
  const keyAhead = () => {
    while (!alone && start + next * slot < ctx.currentTime + slot) {
      const fox = next % loops.length, from = start + next * slot, to = from + slot, earliest = Math.max(t0, ctx.currentTime);
      const { long: [opening, closing], calls, first, tail } = loops[fox];
      const callsTo = to - hush - closing.duration, callsFrom = from + opening.duration;
      play(opening, foxGains[fox], from, callsFrom, false, earliest);
      play(calls, foxGains[fox], callsFrom + first, callsTo - tail, true, earliest);
      play(closing, foxGains[fox], callsTo, to - hush, false, earliest);
      next++;
    }
  };
  return { keyAhead, takeTurns };
}

// ── footsteps: a short burst of filtered noise, shaped per surface ──
const STEP_SOUNDS = {
  gravel:  { type: 'bandpass', freq: 2200, q: 0.9, dur: 0.11, vol: 0.50 },   // forest road
  dirt:    { type: 'lowpass',  freq: 700,  q: 0.7, dur: 0.07, vol: 0.50 },   // paths
  grass:   { type: 'bandpass', freq: 3400, q: 0.7, dur: 0.12, vol: 0.20 },   // open land
  forest:  { type: 'lowpass',  freq: 480,  q: 0.7, dur: 0.08, vol: 0.55 },   // forest floor
  thicket: { type: 'highpass', freq: 1800, q: 0.7, dur: 0.20, vol: 0.32 },   // pushing through branches
  fern:    { type: 'highpass', freq: 2600, q: 0.7, dur: 0.15, vol: 0.20 },   // brushing through fronds
  marsh:   { type: 'lowpass',  freq: 380,  q: 1.4, dur: 0.17, vol: 0.60 },   // squelch
  water:   { type: 'bandpass', freq: 1400, q: 0.6, dur: 0.24, vol: 0.50 },   // splash
  twig:    { type: 'highpass', freq: 3200, q: 0.7, dur: 0.03, vol: 0.35 },
  drip:    { type: 'bandpass', freq: 2600, q: 2.0, dur: 0.09, vol: 0.22 },
};
function noiseBurst(s, scale = 1, delay = 0) {
  const { ctx, worldBus, noiseBuf } = S.audio, t = ctx.currentTime + delay;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noiseBuf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  f.type = s.type; f.frequency.value = s.freq * (0.85 + Math.random() * 0.3); f.Q.value = s.q;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(s.vol * scale, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.001, t + s.dur);
  src.connect(f); f.connect(g); g.connect(worldBus);
  src.start(t, Math.random() * 3); src.stop(t + s.dur + 0.05);
}
export function footstep(surface, hard) {
  noiseBurst(STEP_SOUNDS[surface], hard ? 1.3 : 1);
  if (surface === 'forest' && Math.random() < 0.22) noiseBurst(STEP_SOUNDS.twig, 1, 0.02);
  if (surface === 'marsh' || surface === 'water') noiseBurst(STEP_SOUNDS.drip, 1, 0.06 + Math.random() * 0.05);
}

function birdsong() {
  const { ctx, worldBus } = S.audio, pan = ctx.createStereoPanner(), notes = 2 + Math.floor(Math.random() * 4);
  pan.pan.value = Math.random() * 2 - 1; pan.connect(worldBus);
  const f0 = 2400 + Math.random() * 2600, vol = 0.03 + Math.random() * 0.06;
  let t = ctx.currentTime + 0.05;
  for (let i = 0; i < notes; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), len = 0.05 + Math.random() * 0.08;
    o.frequency.setValueAtTime(f0 * (0.9 + Math.random() * 0.2), t);
    o.frequency.exponentialRampToValueAtTime(f0 * (0.7 + Math.random() * 0.7), t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(g); g.connect(pan); o.start(t); o.stop(t + len + 0.02);
    t += len + 0.03 + Math.random() * 0.07;
  }
}

// The punch at a control, straight to the master bus.
export function beep(freq, dur) {
  if (!S.audio) return;
  const { ctx, master } = S.audio, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = freq; g.gain.value = 0.5;
  g.gain.setTargetAtTime(0, ctx.currentTime + dur, 0.02);
  o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + dur + 0.15);
}

// Once per simulation step: set the receiver levels and move the ambience along.
export function updateSound(rx, dt) {
  const a = S.audio, now = a.ctx.currentTime;
  const onAir = S.channel === 'foxes' ? activeFox().index : -1;
  let loud = rx.level;
  if (a.pitch) {
    const { pitchHz: [low, high], pitchDb: [from, to], pitchLoud, pitchDuck } = CFG.vhf, up = (20 * Math.log10(Math.max(1e-6, rx.carrier)) - from) / (to - from);
    if (S.pitch) loud *= pitchDuck;
    a.pitch.o.frequency.setTargetAtTime(low * (high / low) ** Math.max(0, Math.min(1, up)), now, 0.03);
    a.pitch.gain.gain.setTargetAtTime(S.pitch && up > 0 ? pitchLoud * Math.min(1, up * 10) : 0, now, 0.03);
  }
  a.keyAhead?.();
  a.foxGains.forEach((g, i) => g.gain.setTargetAtTime(rx.levels ? rx.levels[i] : i === onAir ? loud : 0, now, 0.02));
  a.beaconGain.gain.setTargetAtTime(S.channel === 'beacon' ? loud : 0, now, 0.02);
  a.noiseGain.gain.setTargetAtTime(rx.noise, now, 0.05);
  // gusting wind, the odd bird
  a.windGain.gain.setTargetAtTime(0.10 + 0.14 * noise(now * 0.13, 3.3), now, 0.3);
  a.windLp.frequency.setTargetAtTime(220 + 380 * noise(now * 0.09, 8.1), now, 0.3);
  if (now > S.nextBird) { birdsong(); S.nextBird = now + 2 + Math.random() * 8; }
  S.breathPhase = a.breathe(S.breath, dt);        // the receiver in your hand goes up and down with it
}
