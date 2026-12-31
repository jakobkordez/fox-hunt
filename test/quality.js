// Part of npm test: does the automatic mode (src/gfx/quality.js) end where it should? Made-up computers, for which it is known how long a frame takes at each step,
// play one page after the other with one storage, as a browser would. Each page is a worker of its own, for quality.js and config.js read the storage and the address when they load.

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

// How much of a frame at `low` and `full` is left with fewer pixels and without smoothing: about what was measured. (`increased` is a guess.) What counts below is only that each is less than the one before.
const PIXELS = { increased: 1.8, full: 1, reduced: 0.7, half: 0.53 }, UNSMOOTHED = 0.74;
// `picture`: ms the graphics card takes at high, medium and low. `cap`: no frame is shorter (the screen, or a browser that saves the battery). `rest`: what the processor takes.
const frame = ({ picture = [5, 4, 3], cap = 16.7, rest = 0 }, { level, resolution, smooth }) =>
  Math.max(cap, rest, picture[['high', 'medium', 'low'].indexOf(level === 'ultra' ? 'high' : level)] * PIXELS[resolution] * (smooth ? 1 : UNSMOOTHED));

const SCREENS = [[800, 600], [1920, 1080], [3840, 2160]];

// One page: `does` is a list of [computer, seconds of a race on it], { set } (the level chosen in the settings) and { resolution } (chosen there).
async function page({ storage, search, does }) {
  globalThis.location = { search };
  globalThis.localStorage = { getItem: k => storage[k] ?? null, setItem(k, v) { storage[k] = String(v); }, removeItem(k) { delete storage[k]; } };
  const { quality, shareOf, timesOf } = await import('../src/gfx/quality.js'), been = [];
  const now = () => { const at = quality.level + (quality.resolution === 'full' ? '' : '-' + quality.resolution); if (been.at(-1) !== at) been.push(at); };
  now();
  for (const it of does) {
    if (it.set) quality.set(it.set);
    else if (it.resolution) quality.resolution = it.resolution;
    else for (let left = it[1] * 1000, n = 0; left > 0; n++) { const ms = frame(it[0], quality) * (n % 30 ? 1 + 0.01 * (n % 3 - 1) : 1.6); quality.feed(ms, false); left -= ms; now(); }       // a little uneven, with a hitch now and then
    now();
  }
  return { storage, at: been.at(-1), been, smooth: quality.smooth, next: quality.smoothNext, chosen: quality.chosen, calm: quality.settings.calm, shares: SCREENS.map(size => shareOf(...size)), times: SCREENS.map(size => timesOf(...size, quality.settings.pixels, 16384)) };
}
const open = (storage, does = [], search = '') => new Promise((done, fail) => {
  const worker = new Worker(new URL(import.meta.url), { workerData: { storage: { ...storage }, search, does } });
  worker.on('message', done); worker.on('error', fail);
});

export async function checkQuality() {
  const problems = [];
  let checks = 0;
  const is = (what, got, wanted) => { checks++; if (JSON.stringify(got) !== JSON.stringify(wanted)) problems.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`); };
  const AUTO = 'foxhunt:auto', auto = value => ({ [AUTO]: value });
  // Pages one after the other: [what is done there, where it ends, what is remembered then, whether it is smoothed]
  const story = async (name, storage, ...pages) => {
    for (const [i, [does, at, remembered, smooth = true, search = '']] of pages.entries()) {
      const p = await open(storage, does, search), what = `${name}, page ${i + 1}`;
      is(`${what}, ends at`, p.at, at); is(`${what}, remembered`, p.storage[AUTO] ?? null, remembered); is(`${what}, smoothed`, p.smooth, smooth);
      storage = p.storage;
    }
  };
  const fast = {}, weak = { picture: [120, 90, 60] };       // weak: 32 ms at low-half, 24 without smoothing
  const middling = { picture: [30, 21, 16] }, slow = { picture: [50, 35, 22] }, slower = { picture: [70, 50, 33] }, slowest = { picture: [90, 65, 42] };
  const capped = { cap: 33.3 }, slowProcessor = { rest: 40, picture: [35, 30, 25] };

  await Promise.all([
    // ── where each ends ──
    story('a fast computer', {}, [[[fast, 300]], 'high', null], [[[fast, 60]], 'high', null]),
    story('medium is enough', {}, [[[middling, 40]], 'medium', 'medium'], [[[middling, 40]], 'medium', 'medium']),
    story('low is enough', {}, [[[slow, 40]], 'low', 'low']),
    story('fewer pixels are enough', {}, [[[slower, 40]], 'low-reduced', 'low-reduced'], [[[slower, 40]], 'low-reduced', 'low-reduced']),
    story('half the pixels are enough', {}, [[[slowest, 60]], 'low-half', 'low-half'], [[[slowest, 40]], 'low-half', 'low-half']),
    story('not even they are', {}, [[[weak, 300]], 'low-half', 'low-plain'], [[], 'low-half', 'low-plain', false], [[[weak, 300]], 'low-half', 'low-plain', false]),
    // ── slow for another reason ──
    story('held to 30 frames', {}, [[[capped, 60]], 'high', 'high 33.3'], [[[capped, 300]], 'high', 'high 33.3'], [[[fast, 100]], 'high', 'high']),
    story('a slow processor', {}, [[[slowProcessor, 100]], 'high', 'high 40.0']),
    story('held to 30 frames, but high is slower than that', {}, [[[{ cap: 33.3, picture: [60, 45, 30] }, 60]], 'low', 'low 33.3']),
    story('held to 30 frames on a page that begins at the last step', auto('low-half'), [[[capped, 400]], 'high', 'high 33.3']),
    story('held to 30 frames half-way through a race at the last step', {}, [[[slowest, 60], [{ ...slowest, cap: 33.3 }, 40]], 'low-reduced', 'low-reduced 33.3']),
    story('too slow on a page that begins at the last step', auto('low-half'), [[[weak, 60]], 'low-half', 'low-plain'], [[], 'low-half', 'low-plain', false]),
    // ── back from plain ──
    story('fast enough for a while, then not', auto('low-plain'), [[[fast, 40]], 'low-half', 'low-plain', false], [[[fast, 60]], 'low-half', 'low-half once', false], [[], 'low-half', 'low-half once'],
      [[[weak, 60]], 'low-half', 'low-plain once'], [[[fast, 400]], 'low-half', 'low-plain once', false], [[[fast, 400]], 'low-half', 'low-plain once', false]),
    story('tried once, and a little too slow', auto('low-half once'), [[[{ picture: [90, 65, 42.5] }, 60]], 'low-half', 'low-plain once'], [[], 'low-half', 'low-plain once', false]),
    story('tried once, and good', auto('low-half once'), [[[{ picture: [60, 40, 27] }, 80]], 'low-reduced', 'low-reduced once'], [[[{ picture: [60, 40, 27] }, 40]], 'low-reduced', 'low-reduced once']),
    story('tried once, and fast', auto('low-half once'), [[[fast, 110]], 'low', 'low'], [[[fast, 110]], 'high', 'high']),
    story('slow for a moment only', {}, [[[weak, 60], [fast, 60]], 'low-reduced', 'low-reduced']),
    // ── the player's choice ──
    ...['increased', 'full', 'reduced', 'half'].map(r => { const at = r === 'full' ? 'low' : `low-${r}`; return story(`${r} chosen`, { 'foxhunt:resolution': r }, [[[weak, 300]], at, `low ${(60 * PIXELS[r]).toFixed(1)}`]); }),
    story('high chosen', { 'foxhunt:quality': 'high' }, [[[weak, 300]], 'high', null]),
    story('ultra chosen: it stays, however slow', { 'foxhunt:quality': 'ultra' }, [[[weak, 300]], 'ultra', null]),
    story('auto chosen after ultra begins at high', { 'foxhunt:quality': 'ultra' }, [[{ set: 'auto' }, [fast, 300]], 'high', 'high']),
    story('high chosen, on a plain page', auto('low-plain'), [[{ set: 'high' }, [weak, 60]], 'high', 'high', false], [[], 'high', 'high']),
    story('auto chosen anew, on a plain page', auto('low-plain once'), [[{ set: 'auto' }], 'high', 'high', false], [[], 'high', 'high']),
    story('auto chosen anew, and too slow again without smoothing', auto('low-plain once'), [[{ set: 'auto' }, [{ picture: [300, 200, 100] }, 60]], 'low-half', 'low-plain', false], [[], 'low-half', 'low-plain', false]),
    ...['increased', 'full', 'reduced', 'half'].map(r => { const at = r === 'full' ? 'low' : `low-${r}`; return story(`${r} chosen on a plain page`, auto('low-plain'), [[{ resolution: r }], at, 'low', false], [[], at, 'low']); }),
    story('a choice and what was remembered before it', { ...auto('low-plain'), 'foxhunt:resolution': 'full' }, [[], 'low', 'low-plain']),
    // ── what an older game has remembered, and nonsense ──
    story('old: low-reduced', auto('low-reduced'), [[[slower, 40]], 'low-reduced', 'low-reduced']),
    story('old: held at low-reduced, then the last step', auto('low-reduced 29.4'), [[[slowest, 60]], 'low-half', 'low-half']),
    story('old: high 33.3', auto('high 33.3'), [[[capped, 100]], 'high', 'high 33.3']),
    story('old: medium', auto('medium'), [[[middling, 20]], 'medium', 'medium']),
    ...['', 'nonsense', 'constructor', 'low-', ' once', 'plain', 'ultra'].map(v => story(`nonsense: "${v}"`, auto(v), [[], 'high', v])),
    story('nonsense after a step', auto('medium x once y'), [[], 'medium', 'medium x once y']),
    story('nonsense after plain', auto('low-plain 40.0 x'), [[[fast, 60]], 'low-half', 'low-half once', false]),
    // ── the address ──
    story('?smooth=0', {}, [[], 'high', null, false, '?smooth=0'], [[], 'high', null]),
    story('?smooth=1', auto('low-plain'), [[], 'low-half', 'low-plain', true, '?smooth=1'], [[], 'low-half', 'low-plain', false]),
    story('?smooth=nonsense', {}, [[], 'high', null, true, '?smooth=2']),
    story('?quality=high', auto('low-plain'), [[], 'high', 'low-plain', true, '?quality=high']),
    story('?resolution=half', {}, [[], 'high-half', null, true, '?resolution=half']),
    story('?resolution=nonsense', auto('low-plain'), [[], 'low-half', 'low-plain', false, '?resolution=quarter']),
  ]);

  // The way down is one step after the other, and the way up from a held step too.
  is('the way down', (await open({}, [[weak, 300]])).been, ['high', 'medium', 'low', 'low-reduced', 'low-half']);
  is('the way of a page too slow at the last step from its start', (await open(auto('low-half'), [[weak, 300]])).been, ['low-half', 'low-reduced', 'low-half']);
  // How many pixels are left: at `half` the same share of those of `reduced` on every screen.
  const [increased, full, reduced, half] = await Promise.all(['increased', 'full', 'reduced', 'half'].map(r => open({ 'foxhunt:resolution': r })));
  is('the share at full', full.shares, [1, 1, 1]);
  is('the share at increased', increased.shares, [1, 1, 1]);
  is('times the pixels a side at increased', increased.times, [Math.SQRT2, Math.SQRT2, 1]);
  is('times the pixels a side at full, reduced and half', [full, reduced, half].map(p => p.times), Array(3).fill([1, 1, 1]));
  is('ultra has the pixels of the screen', (await open({ 'foxhunt:quality': 'ultra' })).times, [1, 1, 1]);
  is('the share at reduced', reduced.shares, [0.67, 0.67, Math.sqrt(1.4e6 / (3840 * 2160))]);
  is('the share at half', half.shares.map((s, i) => +(s / reduced.shares[i]).toFixed(6)), Array(3).fill(+(0.5 / 0.67).toFixed(6)));
  is('soft edges at half', [full.calm, half.calm], [0, 0.75]);

  console.log(`${problems.length ? 'FAIL' : 'ok  '}  the automatic mode of the graphics: ${checks} checks${problems.map(p => '\n        ' + p).join('')}`);
  return problems.length;
}

if (!isMainThread && workerData?.does) parentPort.postMessage(await page(workerData));
