// Where the trees close off the sky, for all shaders that ask (`coverAt()` in shading.js).

import * as THREE from 'three';
import { EXT, lap } from '../config.js';
import { trees } from '../world.js';
import { uCanopy } from './shading.js';

// ── canopy map: how much of the sky the trees close off, over the whole ground ──
const N = 512, CELL = 2 * EXT / N;
// Every point of `to` is the mean of the nine round it in `from`, or of as many as there are at the border.
function soften(from, to, n) {
  const some = (x, z) => {
    let v = 0, count = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const px = x + dx, pz = z + dz;
      if (px >= 0 && pz >= 0 && px < n && pz < n) { v += from[pz * n + px]; count++; }
    }
    return v / count;
  };
  for (let k = 0; k < n; k++) { to[k] = some(k, 0); to[(n - 1) * n + k] = some(k, n - 1); to[k * n] = some(0, k); to[k * n + n - 1] = some(n - 1, k); }
  for (let z = 1; z < n - 1; z++) for (let i = z * n + 1, end = z * n + n - 1; i < end; i++)
    to[i] = (from[i - n - 1] + from[i - n] + from[i - n + 1] + from[i - 1] + from[i] + from[i + 1] + from[i + n - 1] + from[i + n] + from[i + n + 1]) / 9;
}
export const canopyMap = (() => {
  const sum = new Float32Array(N * N);
  for (const t of trees) {                       // as wide as the crowns of plants.js are on the whole; a thicket's are narrower (2.8), but its brush closes it as well
    const r = (t.cls === 2 ? 4.4 : t.pole ? 1.3 : 3.3) * t.k, area = Math.PI * r * r / (CELL * CELL);
    const fx = (t.x + EXT) / CELL - 0.5, fz = (t.z + EXT) / CELL - 0.5, ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz;
    const add = (x, z, w) => { if (x >= 0 && z >= 0 && x < N && z < N) sum[z * N + x] += area * w; };
    add(ix, iz, (1 - ax) * (1 - az)); add(ix + 1, iz, ax * (1 - az)); add(ix, iz + 1, (1 - ax) * az); add(ix + 1, iz + 1, ax * az);
  }
  let a = new Float32Array(N * N), b = new Float32Array(N * N);
  for (let i = 0; i < a.length; i++) a[i] = Math.min(1, sum[i] * 1.5);
  for (let pass = 0; pass < 2; pass++) { soften(a, b, N); [a, b] = [b, a]; }       // the shade of a wood has no hard edge
  const bytes = new Uint8Array(N * N);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(a[i] * 255);
  const tex = new THREE.DataTexture(bytes, N, N, THREE.RedFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
})();
uCanopy.value = canopyMap;
lap('canopy map');
