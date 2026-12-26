// npm run check:shaders: the wind is written twice in src/gfx/shading.js, in JS for the things moved
// by script and in GLSL for the shaders. The GLSL one happens to be valid JS once dot(), vec2() and
// smoothstep() exist, so both are run as they stand in the file and must give the same numbers.

import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/gfx/shading.js', import.meta.url), 'utf8');
const find = (what, pattern) => {
  const m = source.match(pattern);
  if (!m) throw new Error(`Could not find ${what} in src/gfx/shading.js: if it was rewritten, bring test/shaders.js up to date.`);
  return m.slice(1);
};
const [jsBody] = find('gustAt in JS', /export const gustAt = \(x, z, t\) => \{([\s\S]*?)\n\};/);
const [glBody] = find('gustAt in GLSL', /float gustAt\(vec2 p\) \{([\s\S]*?)\n\s*\}/);
const wind = find('WIND', /export const WIND = \{ x: ([-\d.]+), z: ([-\d.]+) \}/).map(Number);
const windTo = find('WIND_TO', /const vec2 WIND_TO = vec2\(([-\d.]+), ([-\d.]+)\)/).map(Number);

const js = new Function('x', 'z', 't', jsBody);
const glsl = new Function('p', 'uWind', 'sin', 'cos', 'vec2', 'dot', 'smoothstep', glBody);
const shader = (x, z, t) => glsl([x, z], t, Math.sin, Math.cos, (a, b) => [a, b], (a, b) => a[0] * b[0] + a[1] * b[1],
  (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); });

let worst = { off: 0 };
for (let i = 0; i < 20000; i++) {
  const at = [(i * 0.618034 % 1 - 0.5) * 2000, (i * 0.754878 % 1 - 0.5) * 2000, i * 0.569840 % 1 * 600], a = js(...at), b = shader(...at), off = Math.abs(a - b);
  if (!(off <= worst.off)) worst = { off, at, a, b };
}
const failures = [];
if (!(worst.off < 1e-9)) failures.push(`gustAt differs: at x, z, t = ${worst.at.map(v => v.toFixed(2))} JS gives ${worst.a} and GLSL ${worst.b}`);
if (wind.some((v, i) => v !== windTo[i])) failures.push(`the wind's direction differs: WIND is ${wind} and WIND_TO is ${windTo}`);
console.log(failures.length ? failures.join('\n') : 'The wind is the same in JS and in GLSL.');
process.exitCode = failures.length ? 1 : 0;
