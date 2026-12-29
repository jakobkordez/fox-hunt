// npm run kinds: how many trees there are of each kind, against what is wanted (WANTED in src/woods.js). Not part of `npm test`: it judges nothing, it prints tables.
// Look at it after a change to src/woods.js, or to the land. Only the tall trees count: not the poles, nor the young trees of a thicket.
//   npm run kinds [-- <courses a format, 30>]: some 15 s for 30
//   npm run kinds -- <seed> <sprint|classic|foxoring>: how the woods of one course lie, as letters, 20 m each

import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const WORKERS = Math.min(6, availableParallelism());        // never the whole processor

async function oneCourse({ seed, course, map }) {
  globalThis.location = { search: `?seed=${seed}&course=${course}&mode=arcade&mute=1&play=1` };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  const { trees, speciesOf, reigning, litterAt, vegClass, marshAt } = await import('../src/world.js'), { HALF } = await import('../src/config.js');
  if (map) {
    const rows = [], LETTER = { beech: 'b', spruce: 'S', fir: 'F', oak: 'o', pine: 'P', hornbeam: 'h', chestnut: 'c', maple: 'm', ash: 'a', larch: 'L', birch: 'i' };
    for (let z = -HALF + 10; z < HALF; z += 20) { let row = ''; for (let x = -HALF + 10; x < HALF; x += 20) row += ' ' + (vegClass(x, z) !== 1 ? vegClass(x, z) ? ':' : ' ' : marshAt(x, z) ? '~' : LETTER[reigning(x, z).kind]); rows.push(row); }
    return rows.join('\n');
  }
  const all = {}, onMap = {}, astray = {};         // astray: those that stand on the other half's litter, leaves or needles
  let poles = 0;
  for (const t of trees) if (t.cls === 1) {
    if (t.pole) { poles++; continue; }
    const kind = speciesOf(t);
    all[kind] = (all[kind] ?? 0) + 1;
    if (Math.abs(t.x) < HALF && Math.abs(t.z) < HALF) onMap[kind] = (onMap[kind] ?? 0) + 1;
    if (['spruce', 'fir', 'larch', 'pine'].includes(kind) ? litterAt(t.x, t.z) > 0.7 : litterAt(t.x, t.z) < 0.3) astray[kind] = (astray[kind] ?? 0) + 1;
  }
  return { seed, course, all, onMap, astray, poles };
}

if (!isMainThread) parentPort.postMessage(await oneCourse(workerData));
else {
  const [a = '30', course] = process.argv.slice(2);
  const make = data => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: data }); w.on('message', done); w.on('error', fail); });
  if (course) console.log(await make({ seed: +a, course, map: true }) + '\nS spruce  F fir  L larch  P pine  b beech  o oak  h hornbeam  c chestnut  m maple  a ash  i birch   : thicket  ~ marsh');
  else {
    const { WANTED } = await (async () => { globalThis.location = { search: '?seed=1&mute=1&play=1' }; globalThis.localStorage = { getItem: () => null, setItem() {} }; return import('../src/woods.js'); })();
    const queue = ['classic', 'foxoring', 'sprint'].flatMap(format => Array.from({ length: +a }, (_, i) => ({ seed: i + 1, course: format }))), done = [];
    await Promise.all(Array.from({ length: Math.min(queue.length, WORKERS) }, async () => { for (let c; (c = queue.shift());) done.push(await make(c)); }));
    const total = by => Object.values(by).reduce((sum, v) => sum + v, 0), kinds = [...Object.keys(WANTED), 'willow', 'snag'], tidy = v => +v.toFixed(1);
    // Over several courses together each tree counts the same, so a Classic course counts three times as much as a Sprint one.
    const share = (list, which, kind) => 100 * list.reduce((sum, c) => sum + (c[which][kind] ?? 0), 0) / list.reduce((sum, c) => sum + total(c[which]), 0);
    const of = (...formats) => done.filter(c => formats.includes(c.course)), both = of('sprint', 'classic');
    console.log(`Of a hundred tall trees, ${a} Sprint and ${a} Classic courses together; "on the map": without those beyond its edge; "astray": of the kind's own trees, on the wrong litter`);
    console.table(Object.fromEntries(kinds.map(kind => [kind, { wanted: WANTED[kind] ?? '-', reached: tidy(share(both, 'all', kind)), 'on the map': tidy(share(both, 'onMap', kind)),
      sprint: tidy(share(of('sprint'), 'all', kind)), classic: tidy(share(of('classic'), 'all', kind)), foxoring: tidy(share(of('foxoring'), 'all', kind)),
      astray: !WANTED[kind] ? '-' : tidy(100 * both.reduce((sum, c) => sum + (c.astray[kind] ?? 0), 0) / both.reduce((sum, c) => sum + (c.all[kind] ?? 0), 0)) }])));
    for (const format of ['sprint', 'classic', 'foxoring']) {
      const spread = kind => { const v = of(format).map(c => 100 * (c.onMap[kind] ?? 0) / total(c.onMap)).sort((x, y) => x - y), at = p => tidy(v[Math.min(v.length - 1, Math.floor(p * v.length))]); return { least: at(0), 'one in ten': at(0.1), middle: at(0.5), 'nine in ten': at(0.9), most: at(1) }; };
      const most = of(format).map(c => { const [kind, n] = Object.entries(c.onMap).sort((x, y) => y[1] - x[1])[0]; return { seed: c.seed, kind, part: tidy(100 * n / total(c.onMap)) }; }).sort((x, y) => y.part - x.part)[0];
      console.log(`${format}, on the map, from course to course (the most of one kind: ${most.part} % ${most.kind} on seed ${most.seed})`);
      console.table(Object.fromEntries(kinds.map(kind => [kind, spread(kind)])));
    }
  }
}
