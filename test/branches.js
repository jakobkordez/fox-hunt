// Do branches hang into the trails? `npm test` asks this of the trees as they are drawn: src/gfx/plants.js is run as it stands, up to where it has handed all its
// trees to instances(), each with its shape and the function that says how it stands. Paint and light have stand-ins that do nothing.

import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { Color, Object3D, Vector3 } from 'three';

// What the shapes are built by, from two files that otherwise paint and draw: how their pictures are laid out in the atlas.
const sourceOf = name => readFileSync(new URL(`../src/gfx/${name}.js`, import.meta.url), 'utf8').replaceAll('\r', '');
const cut = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
const real = () => {
  const textures = sourceOf('textures');
  return {
    './stage.js': sourceOf('stage').split('\n').filter(line => /^export const (ATLAS_ROWS|tileAt) =/.test(line)).join('\n') + '\nexport const ORDER = {};',
    './textures.js': `const ATLAS_ROWS = 4;\n${cut(textures, 'export const BOUGH_FOOT', 'const strokeColour')}\n${cut(textures, 'export function atlasTile', '\n\n')}`,
    './instancing.js': 'export const instances = (geo, material, trees, stand) => globalThis.standing.push({ geo, trees, stand });',
    './shading.js': 'export const TILE_THROUGH = new Proxy([], { get() { throw new Error("all trees stand"); } });',      // it is asked for next, for the pictures of far trees: they need a graphics card, so here it ends
  };
};

// All trees as { geo, trees, stand(tree, object, colour) }, or null on a version of Node that cannot put in the stand-ins (before 22.15).
export async function treesAsDrawn() {
  if (!nodeModule.registerHooks) return null;
  const known = real(), urls = {};
  const nothing = 'const nothing = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : nothing, apply: () => nothing, construct: () => nothing });';
  for (const [, names, file] of sourceOf('plants').matchAll(/^import \{ (.+) \} from '(\.\/(?!brush)\w+\.js)';/gm)) {
    const has = known[file] ?? '', rest = names.split(', ').filter(name => !new RegExp(`(const|function|,) ${name}( =|\\()`).test(has));
    urls[file] = 'data:text/javascript,' + encodeURIComponent([nothing, has, ...rest.map(name => `export const ${name} = nothing;`)].join('\n'));
  }
  nodeModule.registerHooks({ resolve: (name, context, next) => urls[name] && context.parentURL?.endsWith('/gfx/plants.js') ? { url: urls[name], shortCircuit: true } : next(name, context) });
  const standing = globalThis.standing = [];
  await import('../src/gfx/plants.js').catch(error => { if (error.message !== 'all trees stand') throw error; });
  return standing;
}

// Calls fn(x, y, z) all over a triangle, at places `step` or less apart.
function strewn([ax, ay, az], [bx, by, bz], [cx, cy, cz], step, fn) {
  const n = Math.max(1, Math.ceil(Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az), Math.hypot(cx - bx, cy - by, cz - bz)) / step));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) fn(ax + ((bx - ax) * i + (cx - ax) * j) / n, ay + ((by - ay) * i + (cy - ay) * j) / n, az + ((bz - az) * i + (cz - az) * j) / n);
}

// The shapes whose branches reach another way than GROWTH in src/woods.js says: { kind, shape, now }, with the numbers as they are now.
export async function wrongReach(standing, shapeOf) {
  const { GROWTH, LOW_UP } = await import('../src/woods.js'), wrong = [];       // not sooner: it wants the page's address
  for (const { geo: { attributes: { position }, index: { array: v } }, trees } of standing) {
    const [kind, shape] = shapeOf(trees[0]), far = LOW_UP.map(() => 0), at = i => new Vector3().fromBufferAttribute(position, v[i]).toArray();
    for (let i = 0; i < v.length; i += 3) strewn(at(i), at(i + 1), at(i + 2), 0.12, (x, y, z) => { const row = LOW_UP.findIndex(up => y <= up); if (y > -0.2 && row >= 0) far[row] = Math.max(far[row], Math.hypot(x, z)); });
    if (far.some((r, i) => r > GROWTH[kind].low[shape][i] + 0.02 || r < GROWTH[kind].low[shape][i] - 0.2)) wrong.push({ kind, shape, now: far.map(r => Math.ceil(r * 10 - 0.1) / 10) });
  }
  return wrong;
}

// The trees with wood or leaves over a trail, or between the tapes of a corridor, from 0.3 to 2.3 m above the ground there: { tree, inside (metres, from the edge), at }.
export function overTrails({ trailEdge, corridorDist, corridors, groundAt }, standing) {
  const taped = Math.max(2, Math.min(...corridors.map(c => c.half)) + 0.9), place = new Object3D(), colour = new Color(), corner = new Vector3(), found = [];
  for (const { geo: { attributes: { position }, index: { array: v } }, trees, stand } of standing) {
    const low = [];                                // its triangles, the lowest first
    for (let i = 0; i < v.length; i += 3) low.push({ i, y: Math.min(position.getY(v[i]), position.getY(v[i + 1]), position.getY(v[i + 2])) });
    low.sort((a, b) => a.y - b.y);
    for (const tree of trees) {
      const edge = trailEdge(tree.x, tree.z), corridor = corridorDist(tree.x, tree.z) < 12;
      if (edge > 8) continue;
      stand(tree, place, colour); place.updateMatrix();
      const at = i => corner.fromBufferAttribute(position, v[i]).applyMatrix4(place.matrix).toArray(), top = groundAt(tree.x, tree.z) + 2.3 + 1.2 * (edge + 2);
      const short = (x, z) => !corridor && Math.hypot(x - tree.x, z - tree.z) < edge;                // it cannot be over the trail there
      let worst = null;
      for (const { i, y } of low) {
        if (place.position.y + (y - 1) * place.scale.y > top) break;                                 // 1: what a lean may bring down
        const a = at(i), b = at(i + 1), c = at(i + 2);
        if ([a, b, c].every(p => short(p[0], p[2]))) continue;
        strewn(a, b, c, 0.3, (x, y, z) => {
          if (short(x, z)) return;
          const inside = Math.max(-trailEdge(x, z), corridor ? taped - corridorDist(x, z) : -1);
          if (inside <= (worst?.inside ?? 0)) return;
          const up = y - groundAt(x, z);
          if (up > 0.3 && up < 2.3) worst = { tree, inside, at: { x, z } };
        });
      }
      if (worst) found.push(worst);
    }
  }
  return found;
}
