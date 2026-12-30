// npm test: does a seed still give the same course?
// Makes the world for a fixed set of seeds in Sprint and Classic, for two in Foxoring, and the first lesson's course, without a browser, and compares every
// piece of it with test/snapshots.json. `npm run test:update` writes that file anew. Before that, test/words.js looks at the dictionaries and
// test/analysis.js at what is made of a run after the finish, and test/quality.js at the automatic mode of the graphics.

import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { checkWords } from './words.js';
import { checkAnalysis } from './analysis.js';
import { checkQuality } from './quality.js';

const SEEDS = [336359053, 109747996, 1001, 2024, 7], COURSES = ['sprint', 'classic'], FOXORING = [336359053, 2024];
const FILE = new URL('./snapshots.json', import.meta.url);
const update = process.argv.includes('--update'), began = performance.now();

// Rules that a course is known to break as the generator stands: 'seed course' → { rule: [the texts reported] }.
// None today. Such a rule is listed here, not mended: mending the generator would change the course those seeds give.
const KNOWN = {};

// After them the course of the first lesson, whose seed is its own, and Foxoring's.
const cases = [...SEEDS.flatMap(seed => COURSES.map(course => ({ name: `${seed} ${course}`, seed, course }))), { name: 'lesson', lesson: true },
  ...FOXORING.map(seed => ({ name: `${seed} foxoring`, seed, course: 'foxoring' }))];
const make = c => new Promise((done, fail) => {
  const worker = new Worker(new URL('./worldCase.js', import.meta.url), { workerData: c });
  let result = null;
  worker.on('message', m => { result = m; });
  worker.on('error', fail);
  worker.on('exit', code => result ? done(result) : fail(new Error(`${c.name}: the worker ended (${code}) without a result`)));
});

const badWords = await checkWords(), badAnalysis = checkAnalysis(), badQuality = await checkQuality();
const results = {}, queue = [...cases];
await Promise.all(Array.from({ length: Math.min(cases.length, availableParallelism()) }, async () => {
  for (let c; (c = queue.shift());) results[c.name] = await make(c).catch(error => ({ error }));
}));

let old = {};
try { old = JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const show = p => p ? `${p.count} (${p.hash})${p.at ? ` at ${p.at}` : ''}` : 'nothing';
let changed = 0, broken = 0;
for (const { name } of cases) {
  const { error, hashes, problems } = results[name], lines = [];
  if (error) { broken++; console.log(`FAIL  ${name}\n        could not make the world: ${error.stack ?? error}`); continue; }
  const before = changed, was = old[name] ?? {}, all = [...new Set([...Object.keys(was), ...Object.keys(hashes)])];
  if (!old[name]) { changed++; lines.push('not in the snapshot'); }
  else for (const piece of all) if (was[piece]?.hash !== hashes[piece]?.hash || was[piece]?.count !== hashes[piece]?.count) {
    changed++;
    lines.push(`${piece} differs: was ${show(was[piece])}, now ${show(hashes[piece])}`);
  }
  let bad = 0;
  for (const p of problems) {
    const known = KNOWN[name]?.[p.rule]?.includes(p.text);
    if (!known) bad++;
    lines.push(`${known ? 'known exception' : 'RULE BROKEN'}, ${p.rule}: ${p.text}`);
  }
  broken += bad;
  const verdict = bad || (changed > before && !update) ? 'FAIL' : 'ok  ';
  console.log([`${verdict}  ${name}`, ...lines].join('\n        '));
}

const seconds = ((performance.now() - began) / 1000).toFixed(1);
if (update && !cases.some(c => results[c.name].error)) {
  writeFileSync(FILE, JSON.stringify(Object.fromEntries(cases.map(c => [c.name, results[c.name].hashes])), null, 1) + '\n');
  console.log(`\nSnapshot written: ${changed} differences from the one before. ${seconds} s`);
} else if (changed) console.log(`\n${changed} differences from test/snapshots.json. If they are intended, run npm run test:update.`);
if (broken) console.log(`\n${broken} problems besides the snapshot (see above).`);
if (!update && !changed && !broken) console.log(`\nAll ${cases.length} courses are as they were. ${seconds} s`);
process.exitCode = badWords || badAnalysis || badQuality || broken || (changed && !update) ? 1 : 0;
