// Does every trail lie on the ground? `npm test` asks this of the meshes themselves: src/gfx/terrain.js
// is run as it stands, with stand-ins for the modules that need a browser (none of them has a say in
// where a trail or the ground lies), and its trails are held against its ground. So are the marsh pools: `shoreCut`.

import * as nodeModule from 'node:module';

const THREE_URL = import.meta.resolve('three');
const STAND_INS = {
  './stage.js': `import { Scene, PerspectiveCamera } from '${THREE_URL}'; export const scene = new Scene(), camera = new PerspectiveCamera(), ORDER = {}, drawReady = () => {}, warmFor = () => {};`,
  './landMaterials.js': 'export const NEAR = 4, MARSH = 200, groundMaterial = undefined, trailMaterial = undefined, streamMaterial = undefined, waterMaterial = undefined, uSkyline = {}, flow = {};',
  './shading.js': `import { Color } from '${THREE_URL}'; export const MEADOW = new Color(), meadowTint = () => {}, meadowAt = () => 0, tawnyAt = () => 0;`,
};
const urlOf = name => 'data:text/javascript,' + encodeURIComponent(STAND_INS[name]);

// How far the trails are off the ground, at the worst: { off (metres; more than 0 is above it), x, z }, with
// `groundAsDrawn(x, z)`, the height of the ground's own triangles, for other rules to ask, and `cut`, where the ground cuts off a pool's water the hardest; or
// null on a version of Node that cannot put in the stand-ins (before 22.15).
export async function trailsOffGround({ GRID, EXT }) {
  if (!nodeModule.registerHooks) return null;
  nodeModule.registerHooks({ resolve: (name, context, next) => STAND_INS[name] && context.parentURL?.endsWith('/gfx/terrain.js') ? { url: urlOf(name), shortCircuit: true } : next(name, context) });
  const { TRAIL_LIFT } = await import('../src/gfx/terrain.js'), { scene } = await import(urlOf('./stage.js'));
  const has = name => scene.children.map(mesh => mesh.geometry).filter(g => g.attributes[name]);

  // the ground's triangles, by the square of the grid they are in
  const cells = new Map(), cell = (x, z) => Math.floor((x + EXT) / GRID) * 4096 + Math.floor((z + EXT) / GRID);
  const at = has('soil')[0].attributes.position.array;            // every tile of it reads the same vertices
  for (const { index: { array: v } } of has('soil')) for (let i = 0; i < v.length; i += 3) {
    const [a, b, c] = [v[i] * 3, v[i + 1] * 3, v[i + 2] * 3], k = cell((at[a] + at[b] + at[c]) / 3, (at[a + 2] + at[b + 2] + at[c + 2]) / 3);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(a, b, c);
  }
  const groundAsDrawn = (x, z) => {
    const list = cells.get(cell(x, z)) ?? [];
    for (let i = 0; i < list.length; i += 3) {
      const [a, b, c] = [list[i], list[i + 1], list[i + 2]], bx = at[b] - at[a], bz = at[b + 2] - at[a + 2], cx = at[c] - at[a], cz = at[c + 2] - at[a + 2], px = x - at[a], pz = z - at[a + 2];
      const area = bx * cz - cx * bz, u = (px * cz - pz * cx) / area, w = (pz * bx - px * bz) / area;
      if (u > -1e-4 && w > -1e-4 && u + w < 1.0001) return at[a + 1] + u * (at[b + 1] - at[a + 1]) + w * (at[c + 1] - at[a + 1]);
    }
    return NaN;
  };

  const cut = shoreCut(scene, groundAsDrawn);
  let worst = { off: 0, x: 0, z: 0 };
  const [{ attributes: { position, color }, userData: { all } }] = has('trail'), p = position.array, N = 4;
  for (let i = 0; i < all.length; i += 3) {
    const t = [all[i], all[i + 1], all[i + 2]];
    if (t.every(v => color.array[v * 4 + 3] < 0.05)) continue;    // not to be seen: it has faded out, or lies on a wider one
    for (let a = 0; a <= N; a++) for (let b = 0; b <= N - a; b++) {
      const w = [a / N, b / N, (N - a - b) / N], [x, y, z] = [0, 1, 2].map(k => t.reduce((sum, v, n) => sum + p[v * 3 + k] * w[n], 0));
      const off = y - TRAIL_LIFT - groundAsDrawn(x, z);
      if (!(Math.abs(off) <= Math.abs(worst.off))) worst = { off, x, z };       // a NaN counts as the worst too
      if (off !== off) return { ...worst, groundAsDrawn, cut };
    }
  }
  return { ...worst, groundAsDrawn, cut };
}

// A pool's water thins out before the ground as drawn comes up through it. Where it does not, the shore you see is the edge of the ground's
// triangles, straight and angular: { shows (how much of the water is still there where the ground is above it, 0 to 1), x, z }, at the worst.
function shoreCut(scene, groundAsDrawn) {
  let worst = { shows: 0, x: 0, z: 0 };
  const sheet = scene.children.find(mesh => mesh.geometry.attributes.water && mesh.renderOrder === 1)?.geometry;       // the streams' is drawn after it
  if (!sheet) return worst;
  const p = sheet.attributes.position.array, c = sheet.attributes.color.array, v = sheet.index.array;
  for (let i = 0; i < v.length; i += 3) for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]]) {
    const mean = (list, size, at) => w[0] * list[v[i] * size + at] + w[1] * list[v[i + 1] * size + at] + w[2] * list[v[i + 2] * size + at], shows = mean(c, 4, 3);
    if (shows <= worst.shows) continue;
    const x = mean(p, 3, 0), z = mean(p, 3, 2);
    if (!(groundAsDrawn(x, z) < p[v[i] * 3 + 1])) worst = { shows, x, z };
  }
  return worst;
}
