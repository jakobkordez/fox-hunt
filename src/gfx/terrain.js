// The ground itself, and what lies flat on it: trails, streams and marsh pools.

import * as THREE from 'three';
import { rng, noise, FORMAT, MENU, MENU_FOXES, VHF } from '../config.js';
import { trees, GRID, EXT, GN, GN1, heightRange, heightAt, baseAt, groundAt, benchCells, vegClass, marshAt, fernNoise, litterAt, trails, streams, streamDist, pools, poolAt, POOL, CHANNEL, foxes, beacon } from '../world.js';
import { scene, camera, ORDER, warmFor, drawReady } from './stage.js';
import { MEADOW, meadowAt, meadowTint, tawnyAt } from './shading.js';
import { groundMaterial, trailMaterial, streamMaterial, waterMaterial, NEAR, MARSH, uSkyline, flow } from './landMaterials.js';
import { breathe } from '../breathe.js';
import { brushHeight } from './brush.js';

// The ground takes a second to make. In between, the card is given the shaders that have become ready, to draw with for the first time (drawReady() in stage.js), which costs it as long.
const pause = async () => { await breathe(); drawReady(); };

const TILE = 5;                                  // metres per repeat of the ground grain
const CHANNEL_CLOSED = 0.5, BRUSH_CLOSED = 0.3;    // how closed in (see contact.js) the bottom of a stream's channel is, and the ground under the brush of a thicket

// What the trees drop on the ground: copper leaves under beech and oak, rust-red needles under pine,
// dark brown ones under spruce and fir. Trees of two kinds mingle where their soils meet, and so do these.
const leafFall = new THREE.Color(0x6b5433), pineNeedles = new THREE.Color(0x6d5140), darkNeedles = new THREE.Color(0x463d2f);
const ramp = (v, from, to) => { const k = Math.max(0, Math.min(1, (v - from) / (to - from))); return k * k * (3 - 2 * k); };

// ── ground: coloured by what grows there; steep faces show bare earth, marshes are dark and wet.
// Where a trail's bench or a stream's channel has really moved the ground, the cells are cut finer,
// so the bench and its banks show. Most of a trail on easy ground moves it by less than the width
// of a hand, and is drawn as plainly as the land beside it. A finer cell's edge towards a plain
// one is kept a straight line, so the two meet without a gap. ──
let drawnAt = null;                              // the height of the ground as it is drawn, which between its corners is not quite groundAt(): the water's edge is worked out from it
{
  const FINE = 4, FN = GN * FINE + 1;
  const tint = [MEADOW, new THREE.Color(0x5a5236), new THREE.Color(0x454a2c)];   // meadow, forest floor, thicket
  const mud = new THREE.Color(0x24231a), marsh = new THREE.Color(0x3f4a33), fern = new THREE.Color(0x44592b), scree = new THREE.Color(0x7a5f40), c = new THREE.Color();
  const moss = new THREE.Color(0x4b5e2a), litter = new THREE.Color(0x4a3f2c), earth = new THREE.Color(0x6f5d45), gravel = new THREE.Color(0x77705f);
  const under = new THREE.Color(), sedge = new THREE.Color(0x6e6b3e), bog = new THREE.Color(0x2b3022);
  // How far the benches and channels have moved the ground, at every point a finer cell could
  // have a corner (NaN where none has been). Each is worked out once: the slope they give the
  // ground is read off its neighbours. Plain tables, because they are read half a million times.
  const STEP = GRID / FINE, moved = new Float32Array(FN * FN).fill(NaN);
  const marked = (ix, iz) => ix >= 0 && iz >= 0 && ix < GN && iz < GN && benchCells[ix + GN * iz] === 1;
  const split = new Uint8Array(GN * GN);
  let splits = 0;
  (() => { for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) {       // the long loops each stand in a function of their own, as in world.js
    if (!benchCells[ix + GN * iz]) continue;
    let most = 0;
    for (let j = 0; j <= FINE; j++) for (let i = 0; i <= FINE; i++) {
      const fx = ix * FINE + i, fz = iz * FINE + j, key = fx + FN * fz;
      let v = moved[key];
      if (v !== v) { const x = -EXT + fx * STEP, z = -EXT + fz * STEP; v = moved[key] = groundAt(x, z) - baseAt(x, z); }
      if (v > most) most = v; else if (-v > most) most = -v;
    }
    if (most > 0.035) { split[ix + GN * iz] = 1; splits++; }
  } })();
  const isSplit = (ix, iz) => ix >= 0 && iz >= 0 && ix < GN && iz < GN && split[ix + GN * iz] === 1;
  let tiltX = 0, tiltZ = 0;
  const tilt = (fx, fz, here) => {                 // which way the moved ground slopes at one of those points
    const e = fx < FN - 1 ? moved[fx + 1 + FN * fz] : NaN, w = fx > 0 ? moved[fx - 1 + FN * fz] : NaN, s = fz < FN - 1 ? moved[fx + FN * (fz + 1)] : NaN, n = fz > 0 ? moved[fx + FN * (fz - 1)] : NaN;
    tiltX = e === e && w === w ? (e - w) / (2 * STEP) : e === e ? (e - here) / STEP : w === w ? (here - w) / STEP : 0;
    tiltZ = s === s && n === n ? (s - n) / (2 * STEP) : s === s ? (s - here) / STEP : n === n ? (here - n) / STEP : 0;
  };
  // Room for every corner of the grid and, at the most, a full set for each finer cell.
  const room = GN1 * GN1 + splits * (FINE + 1) * (FINE + 1), pos = new Float32Array(room * 3), nrm = new Float32Array(room * 3), colr = new Float32Array(room * 3), uv = new Float32Array(room * 2), bed = new Uint8Array(room * 4), wooded = new Float32Array(room), marshy = new Uint8Array(room);      // bed: `soil`, in 255ths (the fourth is how open to the sky it is, by its own shape and that of the brush on it; 1 where a mesh has no `soil`)
  let count = 0;
  // One vertex: its height, which way it faces, and its colour. `light` is its own lightness.
  // `here` is how far the ground has been moved at this point (null where nothing has touched it).
  function vertex(x, z, light, here, bx = 0, bz = 0) {
    let sx = (baseAt(x + GRID, z) - baseAt(x - GRID, z)) / (2 * GRID), sz = (baseAt(x, z + GRID) - baseAt(x, z - GRID)) / (2 * GRID), bank = 0;
    const steep = Math.sqrt(sx * sx + sz * sz);      // of the hillside itself, before any bench is cut into it
    const benched = here !== null, y = baseAt(x, z) + (here ?? 0);
    if (benched) { sx += bx; sz += bz; bank = Math.sqrt(bx * bx + bz * bz); }      // how the bench tilts the ground here
    const cls = vegClass(x, z), l = Math.hypot(sx, 1, sz);
    const wetland = marshAt(x, z), lies = cls || wetland ? litterAt(x, z) : 0;      // what the trees there let fall
    const ferny = cls === 1 && !wetland && fernNoise(x, z);
    c.copy(wetland ? marsh : ferny ? fern : tint[cls]);
    if (wetland) c.lerp(bog, 0.6).lerp(sedge, 0.45 * tawnyAt(x, z));      // black wet ground, and drifts of tussocks with their straw
    else if (cls === 0) meadowTint(c, meadowAt(x, z));
    if (cls === 1) {                                 // the forest floor is a patchwork: moss here, old needles and leaves there
      const patch = noise(x / 22 + 60, z / 22 + 90), speck = noise(x / 7 + 13, z / 7 + 29);
      const leafy = Math.max(0, lies), piny = Math.max(0, -lies);
      under.copy(darkNeedles).lerp(leafFall, leafy).lerp(pineNeedles, piny);
      if (!wetland) c.lerp(under, ferny ? 0.4 : 0.8);
      c.lerp(moss, Math.max(0, Math.min(wetland ? 0.75 : 0.5 - 0.2 * leafy, (patch - 0.44) * 2.2)));
      c.lerp(litter, Math.max(0, Math.min(0.3, (speck - 0.52) * 1.6)));
    }
    if (cls === 2 && !wetland) c.lerp(under.copy(darkNeedles).lerp(leafFall, Math.max(0, lies)), 0.55).multiplyScalar(0.95);      // under brush it is the same soil, darker and damp
    c.lerp(scree, Math.max(0, Math.min(0.35, (steep - 0.6) * 1.4)));
    c.lerp(earth, Math.max(0, Math.min(0.8, (bank - 0.15) * 2)));          // the cut and the fill of a bench are bare earth
    if (benched) {                                   // a stream's bed is gravel, and dark where it is wet; a pool's is black mud
      if (wetland && here < -0.04) c.lerp(mud, Math.min(0.85, -here * 5));
      const wet = streamDist(x, z);
      if (wet < 3.2) {                               // its banks are the soil of the place, dark with damp near the water and held together by moss and turf in places
        const green = noise(x / 5 + 33, z / 5 + 51), near = ramp(wet, 3.2, 2.2);
        if (cls === 1 && !wetland) c.lerp(under, 0.6 * near);
        c.lerp(cls === 0 ? MEADOW : moss, 0.8 * near * ramp(green, 0.35, 0.65));
        c.lerp(gravel, 0.8 * ramp(wet, 1.8, 1)).multiplyScalar(cls || wetland ? 0.9 + 0.1 * ramp(wet, 0.9, 2.3) : 0.6 + 0.4 * ramp(wet, 0.9, 2.3));      // where there is soil, the shader wets its edge
      }
    }
    c.multiplyScalar(light);
    const n = count++, o = n * 3;
    if (cls || wetland) { bed[n * 4] = wetland ? 215 : 255; bed[n * 4 + 1] = wetland ? 0 : 255 * Math.max(0, lies); }
    if (benched) bed[n * 4 + 2] = 255 * Math.max(0, 1 - streamDist(x, z) / NEAR);
    bed[n * 4 + 3] = 255 * (1 - (benched && here < 0 && streamDist(x, z) < 3.2 ? CHANNEL_CLOSED * Math.min(1, -here / CHANNEL.depth) : cls === 2 ? BRUSH_CLOSED : 0));
    pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; nrm[o] = -sx / l; nrm[o + 1] = 1 / l; nrm[o + 2] = -sz / l;
    colr[o] = c.r; colr[o + 1] = c.g; colr[o + 2] = c.b; uv[n * 2] = x / TILE; uv[n * 2 + 1] = z / TILE;
    wooded[n] = cls === 0 ? 0 : wetland ? 0.4 : 1;
    if (wetland) marshy[n] = MARSH;
    return n;
  }
  const grain = new Float32Array(GN1 * GN1);       // each grid corner's own lightness, so the ground is not one flat colour
  (() => { for (let iz = 0; iz < GN1; iz++) for (let ix = 0; ix < GN1; ix++) {
    const light = grain[ix + GN1 * iz] = 0.9 + rng() * 0.2;
    const here = marked(ix, iz) || marked(ix - 1, iz) || marked(ix, iz - 1) || marked(ix - 1, iz - 1) ? moved[ix * FINE + FN * iz * FINE] : null;
    if (here === null) vertex(-EXT + ix * GRID, -EXT + iz * GRID, light, null);
    else { tilt(ix * FINE, iz * FINE, here); vertex(-EXT + ix * GRID, -EXT + iz * GRID, light, here, tiltX, tiltZ); }
  } })();
  // A vertex inside a finer cell, counted in steps of a FINE-th of a cell. Corners are the grid's own.
  const extra = new Int32Array(FN * FN).fill(-1);
  const tall = new Float32Array(FN * FN);          // the heights of the finer cells' corners once more, each where it lies: drawnAt() is asked some hundred thousand times
  const fine = (fx, fz) => {
    if (fx % FINE === 0 && fz % FINE === 0) return fx / FINE + GN1 * (fz / FINE);
    const key = fx + FN * fz;
    let v = extra[key];
    if (v < 0) {
      const ix = Math.min(GN - 1, Math.floor(fx / FINE)), iz = Math.min(GN - 1, Math.floor(fz / FINE)), u = fx / FINE - ix, w = fz / FINE - iz, i = ix + GN1 * iz;
      const light = (grain[i] * (1 - u) + grain[i + 1] * u) * (1 - w) + (grain[i + GN1] * (1 - u) + grain[i + GN1 + 1] * u) * w;
      // On an edge shared with a cell that is not cut finer, stay on the straight line between its corners.
      let here = moved[key];
      if (fx % FINE === 0) {
        const cx = fx / FINE;
        if (!isSplit(cx - 1, iz) || !isSplit(cx, iz)) here = moved[fx + FN * iz * FINE] * (1 - w) + moved[fx + FN * (iz + 1) * FINE] * w;
      } else if (fz % FINE === 0) {
        const cz = fz / FINE;
        if (!isSplit(ix, cz - 1) || !isSplit(ix, cz)) here = moved[ix * FINE + FN * fz] * (1 - u) + moved[(ix + 1) * FINE + FN * fz] * u;
      }
      tilt(fx, fz, here);
      v = extra[key] = vertex(-EXT + fx * STEP, -EXT + fz * STEP, light, here, tiltX, tiltZ);
      tall[key] = pos[v * 3 + 1];
    }
    return v;
  };
  // The ground is drawn in tiles of TILE_CELLS × TILE_CELLS cells, so what is behind you is skipped.
  const TILE_CELLS = 32, tiles = new Map();
  for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) {       // how many triangles each will have, so that its list is made in one piece
    const tx = Math.floor(ix / TILE_CELLS), tz = Math.floor(iz / TILE_CELLS), key = tx + 1000 * tz, n = split[ix + GN * iz] ? FINE * FINE * 6 : 6, tile = tiles.get(key);
    if (tile) tile.size += n; else tiles.set(key, { tx, tz, size: n, idx: null, n: 0, lo: Infinity, hi: -Infinity });
  }
  for (const tile of tiles.values()) tile.idx = new Uint32Array(tile.size);
  const quad = (tile, a, b, d, cc) => {
    const { idx } = tile, n = tile.n;
    idx[n] = a; idx[n + 1] = b; idx[n + 2] = d; idx[n + 3] = b; idx[n + 4] = cc; idx[n + 5] = d; tile.n = n + 6;
    const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], yd = pos[d * 3 + 1], yc = pos[cc * 3 + 1];
    tile.lo = Math.min(tile.lo, ya, yb, yd, yc); tile.hi = Math.max(tile.hi, ya, yb, yd, yc);
  };
  await pause();
  (() => { for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) {
    const tile = tiles.get(Math.floor(ix / TILE_CELLS) + 1000 * Math.floor(iz / TILE_CELLS));
    if (!split[ix + GN * iz]) {
      const a = ix + GN1 * iz;
      quad(tile, a, a + GN1, a + 1, a + GN1 + 1);
      continue;
    }
    for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) {
      const fx = ix * FINE + i, fz = iz * FINE + j;
      quad(tile, fine(fx, fz), fine(fx, fz + 1), fine(fx + 1, fz), fine(fx + 1, fz + 1));
    }
  } })();
  await pause();
  // What the ground looks like from far off (see landAfar). Each corner of the grid takes the mean of the nine
  // round it, so that a wood meets a meadow over some metres; the finer cells' corners lie between those.
  const afar = new Float32Array(count * 4), brush = new THREE.Color(0x35471f), whole = new Float32Array(GN1 * GN1 * 4);
  for (let i = 0; i < GN1 * GN1; i++) {
    c.fromArray(colr, i * 3).lerp(brush, 0.72 * wooded[i]);
    c.r *= 1 - 0.42 * (1 - wooded[i]); c.g *= 1 - 0.36 * (1 - wooded[i]); c.b *= 1 - 0.38 * (1 - wooded[i]);      // measured against the standing grass where it ends: there you look at its shaded sides
    whole[i * 4] = c.r; whole[i * 4 + 1] = c.g; whole[i * 4 + 2] = c.b; whole[i * 4 + 3] = wooded[i];
  }
  (() => { for (let iz = 0; iz < GN1; iz++) for (let ix = 0; ix < GN1; ix++) for (let k = 0; k < 4; k++) {
    let sum = 0;
    if (ix > 0 && iz > 0 && ix < GN && iz < GN) {  // the same sum, in the same order, where all nine are there
      const row = GN1 * 4, m = (ix + GN1 * iz) * 4 + k, n = m - row, s = m + row;
      sum = whole[n - 4] + whole[n] + whole[n + 4] + whole[m - 4] + whole[m] + whole[m + 4] + whole[s - 4] + whole[s] + whole[s + 4];
    } else for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) sum += whole[(Math.max(0, Math.min(GN, ix + dx)) + GN1 * Math.max(0, Math.min(GN, iz + dz))) * 4 + k];
    afar[(ix + GN1 * iz) * 4 + k] = sum / 9;
  } })();
  for (let v = GN1 * GN1; v < count; v++) {
    const gx = (pos[v * 3] + EXT) / GRID, gz = (pos[v * 3 + 2] + EXT) / GRID, ix = Math.min(GN - 1, Math.floor(gx)), iz = Math.min(GN - 1, Math.floor(gz)), u = gx - ix, w = gz - iz, i = (ix + GN1 * iz) * 4, j = i + GN1 * 4;
    for (let k = 0; k < 4; k++) afar[v * 4 + k] = (afar[i + k] * (1 - u) + afar[i + 4 + k] * u) * (1 - w) + (afar[j + k] * (1 - u) + afar[j + 4 + k] * u) * w;
  }
  const shared = {
    afar: new THREE.BufferAttribute(afar, 4), beyond: new THREE.BufferAttribute(marshy.slice(0, count), 1),      // none of it is the land beyond: here it says what is marsh
    position: new THREE.BufferAttribute(pos.slice(0, count * 3), 3), normal: new THREE.BufferAttribute(nrm.slice(0, count * 3), 3),
    color: new THREE.BufferAttribute(colr.slice(0, count * 3), 3), soil: new THREE.BufferAttribute(bed.slice(0, count * 4), 4, true), uv: new THREE.BufferAttribute(uv.slice(0, count * 2), 2),
  };
  (() => { for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) if (split[ix + GN * iz])
    for (const i of [ix, ix + 1]) for (const j of [iz, iz + 1]) tall[(i + FN * j) * FINE] = pos[(i + GN1 * j) * 3 + 1]; })();
  drawnAt = (x, z) => {
    const gx = (x + EXT) / GRID, gz = (z + EXT) / GRID, ix = Math.floor(gx), iz = Math.floor(gz), n = isSplit(ix, iz) ? FINE : 1;
    if (n === 1) {                                 // a plain cell: its corners are the grid's own
      const u = gx - ix, w = gz - iz, i = ix + GN1 * iz, b = pos[(i + GN1) * 3 + 1], d = pos[(i + 1) * 3 + 1];
      if (u + w <= 1) { const a = pos[i * 3 + 1]; return a + (d - a) * u + (b - a) * w; }
      const c = pos[(i + GN1 + 1) * 3 + 1];
      return c + (b - c) * (1 - u) + (d - c) * (1 - w);
    }
    const fx = Math.floor((gx - ix) * n), fz = Math.floor((gz - iz) * n), u = (gx - ix) * n - fx, w = (gz - iz) * n - fz;
    const k = ix * FINE + fx + FN * (iz * FINE + fz), b = tall[k + FN], d = tall[k + 1];
    if (u + w <= 1) { const a = tall[k]; return a + (d - a) * u + (b - a) * w; }
    const c = tall[k + FN + 1];
    return c + (b - c) * (1 - u) + (d - c) * (1 - w);
  };
  const side = TILE_CELLS * GRID;
  for (const { tx, tz, idx, lo, hi } of tiles.values()) {
    const g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(shared)) g.setAttribute(name, attribute);     // every tile reads the same vertices
    g.setIndex(new THREE.BufferAttribute(idx.some(v => v >= 65535) ? idx : Uint16Array.from(idx), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-EXT + (tx + 0.5) * side, (lo + hi) / 2, -EXT + (tz + 0.5) * side), Math.hypot(side * 0.71, (hi - lo) / 2));
    const ground = new THREE.Mesh(g, groundMaterial);
    ground.receiveShadow = true; ground.renderOrder = ORDER.ground;
    scene.add(ground);
  }
}

lap('terrain: ground');
// ── the land beyond: a coarse ring of the same hills, running out until the haze has taken it.
// Nobody gets near it, so it is coloured as forest seen from far away: canopy, not forest floor. Its
// surface is that of the crowns too, uneven and some metres up, so the hills out there are not bald.
// `beyond` says how the ground's shader draws it: 0 to 1 over the first stretch, and on to 2 where it
// has sunk into the mist, in some places sooner than in others, in hollows before hilltops. ──
{
  const STEP = 25, RING = 500, L = EXT + RING, n = Math.round(2 * L / STEP), n1 = n + 1;
  const pos = [], colr = [], uv = [], beyond = [], afar = [], idx = [], at = new Int32Array(n1 * n1).fill(-1), middle = (heightRange.min + heightRange.max) / 2;
  const tint = [new THREE.Color(0x5b7030), new THREE.Color(0x27391d), new THREE.Color(0x24351b)], c = new THREE.Color();
  const inner = EXT - STEP;                        // the ring starts one step inside the fine ground, tucked under it
  for (let iz = 0; iz < n1; iz++) for (let ix = 0; ix < n1; ix++) {
    const x = -L + ix * STEP, z = -L + iz * STEP, m = Math.max(Math.abs(x), Math.abs(z));
    if (m < inner - 1) continue;
    at[ix + n1 * iz] = pos.length / 3;
    const cls = vegClass(x, z), y = m <= EXT ? groundAt(x, z) - 1.5 : heightAt(x, z), out = ramp(m, EXT, EXT + 75);
    const crowns = cls ? out * (5 + 14 * noise(x / 34 + 12, z / 34 + 48)) : 0;
    pos.push(x, y + crowns, z); uv.push(x / TILE, z / TILE);
    c.copy(tint[cls]).multiplyScalar(0.9 + rng() * 0.2);
    // the distance goes round the corners, so that the mist does not lie in a square
    const far = Math.pow(x ** 4 + z ** 4, 0.25) + 260 * (noise(x / 150 + 5, z / 150 + 66) - 0.5) - Math.max(-60, Math.min(120, (y - middle) * 3));
    beyond.push(out + Math.max(ramp(far, EXT + 90, L - 40), ramp(m, L - 130, L - STEP)));
    colr.push(c.r, c.g, c.b); afar.push(c.r, c.g, c.b, cls ? 1 : 0);
  }
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const a = at[ix + n1 * iz], b = at[ix + n1 * (iz + 1)], d = at[ix + 1 + n1 * iz], cc = at[ix + 1 + n1 * (iz + 1)];
    if (a >= 0 && b >= 0 && d >= 0 && cc >= 0) idx.push(a, b, d, b, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('afar', new THREE.Float32BufferAttribute(afar, 4));
  g.setAttribute('beyond', new THREE.Float32BufferAttribute(beyond, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, groundMaterial);
  mesh.renderOrder = ORDER.ground;
  scene.add(mesh);
}

lap('terrain: land beyond');
await pause();
// How high the land stands, trees and all: metres above the sea, and whether that is a crown (1) or the ground (0). Crowns are
// put in one by one, so that the mirrored line of the trees goes up and down as the real one does.
uSkyline.value = (() => {
  if (!pools.length && !streams.length) return null;
  const N = 512, CELL = 2 * EXT / N, tops = new Float32Array(N * N), wood = new Float32Array(N * N), at = i => (i + 0.5) * CELL - EXT;
  for (let z = 0, i = 0; z < N; z++) for (let x = 0; x < N; x++, i++) tops[i] = groundAt(at(x), at(z));
  const ground = tops.slice();
  // The brush of a thicket near the water
  const near = new Uint8Array(N * N), mark = (p, r) => {
    const x1 = Math.min(N - 1, Math.floor((p.x + r + EXT) / CELL)), z1 = Math.min(N - 1, Math.floor((p.z + r + EXT) / CELL)), x0 = Math.max(0, Math.floor((p.x - r + EXT) / CELL));
    for (let z = Math.max(0, Math.floor((p.z - r + EXT) / CELL)); z <= z1; z++) near.fill(1, z * N + x0, z * N + x1 + 1);
  };
  for (const p of pools) mark(p, 24);
  for (const pts of streams) for (let i = 0; i < pts.length; i += 6) mark(pts[i], 12);
  for (let z = 0, i = 0; z < N; z++) for (let x = 0; x < N; x++, i++) if (near[i] && vegClass(at(x), at(z)) === 2 && !(streamDist(at(x), at(z)) < 2.2) && !poolAt(at(x), at(z))) {
    tops[i] += brushHeight(at(x), at(z)) - 0.1; wood[i] = 1;
  }
  for (const t of trees) {
    const r = Math.max(CELL / 2, (t.cls === 2 ? 4.4 : t.pole ? 1.3 : 3.3) * t.k), high = 10.5 * (t.cls === 2 ? 1 : t.pole ? 1.2 : 1.5) * t.k * (0.88 + t.sat * 0.28);      // `tall` in plants.js, on the whole
    const x0 = Math.max(0, Math.floor((t.x - r + EXT) / CELL)), x1 = Math.min(N - 1, Math.floor((t.x + r + EXT) / CELL)), z0 = Math.max(0, Math.floor((t.z - r + EXT) / CELL)), z1 = Math.min(N - 1, Math.floor((t.z + r + EXT) / CELL));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const out = Math.hypot(at(x) - t.x, at(z) - t.z) / r, i = z * N + x;
      if (out > 1.2) continue;
      tops[i] = Math.max(tops[i], ground[i] + high * (1 - 0.55 * out)); wood[i] = 1;
    }
  }
  const data = new Uint16Array(2 * N * N);
  for (let i = 0; i < N * N; i++) { data[2 * i] = THREE.DataUtils.toHalfFloat(tops[i]); data[2 * i + 1] = THREE.DataUtils.toHalfFloat(wood[i]); }
  const map = new THREE.DataTexture(data, N, N, THREE.RGFormat, THREE.HalfFloatType);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
})();
lap('terrain: skyline for the water');
await pause();
for (const [there, material] of [[streams, streamMaterial], [pools, waterMaterial]]) if (there.length) warmFor(material, { position: [3], color: [4], uv: [2], water: [4], normal: [3] });
// Every point of a sheet of water has { x, y, z }, its colour and how much of it shows, and its `water`: how deep it is there (0 to 1), how white, how stony its bed,
// and `still` (streams only): 0 on its way, 1 where it comes into its pool, 2 where only the pool's own water is left.
const BOTTOM = new THREE.Color(0x4a4a30), DEPTHS = new THREE.Color(0x1d2a20);
function sheetOf(pos, colr, uv, body, idx, material, order) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('water', new THREE.Float32BufferAttribute(body, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true; mesh.renderOrder = order;
  scene.add(mesh);
}

// How far a stream's water at `at` has turned into its pool's: it calms down over the last metres
// before the pool (0 to 1), and then thins out over the pool's own sheet (1 to 2).
const MOUTH = 1.08, CALMING = 5;
const outOf = (pool, x, z) => { const dx = x - pool.x, dz = z - pool.z; return Math.hypot((dx * pool.cos + dz * pool.sin) / pool.rx, (dz * pool.cos - dx * pool.sin) / pool.rz); };      // 1: on its shore
function stillness(pool, at) {
  const k = outOf(pool, at.x, at.z);
  return k > MOUTH ? Math.max(0, 1 - Math.hypot(at.x - pool.x, at.z - pool.z) * (1 - MOUTH / k) / CALMING) : 1 + Math.min(1, (MOUTH - k) / (MOUTH - 0.2));
}

// Streams. The water is a strip that is level from side to side and lies in the stream's channel
// at the height the world gives it. The ground's finest cells are over a metre wide and would cut
// it off in a zigzag, so the strip is only as wide as it can be without touching them: at each
// point it is measured how far out the ground as drawn comes up through the water, and the edge is
// a smooth line inside all of that. Where the stream runs under a trail there is no water.
{
  const pos = [], colr = [], uv = [], body = [], idx = [], c = new THREE.Color(), W = CHANNEL.flat + CHANNEL.bank, ACROSS = [1, 0.7, 0.4, 0, -0.4, -0.7, -1], N = ACROSS.length;
  for (const pts of streams) {
    const pool = pts.pool ?? pts.into?.pool;       // the one it comes to: its own, or that of the stream it joins, for some meet only there
    const n = pts.length, across = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [-(b.z - a.z) / l, (b.x - a.x) / l]; });
    // how far out the water reaches at the point `at` (a half is half-way to the next), on one side
    const reach = (at, side) => {
      const i = Math.floor(at), j = Math.min(n - 1, Math.ceil(at)), p = pts[i], q = pts[j], y = (p.y + q.y) / 2, x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, nx = (across[i][0] + across[j][0]) / 2 * side, nz = (across[i][1] + across[j][1]) / 2 * side;
      if (p.under || q.under) return 0.42;           // no wider than the drain
      let s = 0.3, under = y - 0.01 - drawnAt(x + nx * s, z + nz * s);
      while (s < W && under > 0) {
        const out = Math.min(W, s + 0.16), then = y - 0.01 - drawnAt(x + nx * out, z + nz * out);
        if (then <= 0) return s + (out - s) * under / (under - then);
        s = out; under = then;
      }
      return s;
    };
    const edges = [1, -1].map(side => {
      const out = [...Array(2 * n - 1)].map((_, k) => reach(k / 2, side)), least = out.map((_, k) => Math.min(...out.slice(Math.max(0, k - 1), k + 2)));
      return pts.map((_, i) => { const k = 2 * i, of = d => least[Math.max(0, Math.min(2 * n - 2, k + d))]; return (of(-2) + 2 * of(-1) + 2 * of(0) + 2 * of(1) + of(2)) / 8; });
    });
    for (const edge of edges) for (let i = 0; i < 10; i++) edge[i] *= 0.4 + 0.06 * i;       // it rises as a trickle
    edges.forEach((edge, side) => edge.forEach((_, i) => { if (!pts[i].under) edge[i] *= pts[i].ford || pool && stillness(pool, pts[i]) > 0 ? 0.95 : 0.7 + 0.3 * Math.min(1, Math.max(0, 1.7 * noise(pts[i].x / 4.2 + side * 40, pts[i].z / 4.2) - 0.25)); }));      // and no bank is quite straight: here and there it is a good deal narrower, but not at a ford or a pool
    // At the inside of a sharp bend the strip ends where it would fold over itself: a face turned over shows as a white splinter. (What is beyond lies under its neighbours, or under the stream it joins.)
    edges.forEach((edge, side) => { for (let i = 1; i < n; i++) {
      const dx = pts[i].x - pts[i - 1].x, dz = pts[i].z - pts[i - 1].z, closing = ((across[i - 1][0] - across[i][0]) * dx + (across[i - 1][1] - across[i][1]) * dz) * (side ? -1 : 1);      // how much nearer the two rows are to each other a metre out on this side
      if (closing > 0) { const most = 0.9 * (dx * dx + dz * dz) / closing; edge[i - 1] = Math.min(edge[i - 1], most); edge[i] = Math.min(edge[i], most); }
    } });
    let run = 0, before = -1;
    pts.forEach((p, i) => {
      if (i) run += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      // one point inside each end of a drain is kept, so the water runs in at its mouth
      if (p.under && (pts[i - 1]?.under ?? true) && (pts[i + 1]?.under ?? true)) { before = -1; return; }
      const [nx, nz] = across[i];
      const ends = Math.min(1, i / 2.5, pts.pool ? 1 : (n - 1 - i) / 4);      // a stream fades out where it ends
      const still = pool ? stillness(pool, p) : 0;             // and into the sheet of its pool if it has one
      const drop = (a, b) => (pts[Math.max(0, i + a)].y - pts[Math.min(n - 1, i + b)].y) / (b - a) / 1.5, fall = drop(-2, 2), here = drop(-1, 1);
      const below = p.under ? 0 : [1, 2, 3, 4].find(k => pts[i - k]?.under) ?? 0;              // how many points below a drain
      // White where the bed steepens, most of all just below a step, where the quick water runs into the slower; hardly any on a ford.
      const steep = Math.max(0, Math.min(0.55, (here - 0.15) / 0.5)), step = Math.max(0, Math.min(0.6, (drop(-2, 0) - drop(0, 2) - 0.04) * 3.5));
      const white = Math.max(below ? 0.95 - below * 0.2 : 0, Math.min(0.9, steep + step) * (p.ford ? 0.3 : 1));
      const stony = Math.max(0, Math.min(1, 0.38 + fall * 5 + (noise(p.x / 9 + 71, p.z / 9 + 37) - 0.5) * 1.6 + (p.ford ? 0.5 : 0))), row = pos.length / 3;
      for (const k of ACROSS) {
        const s = Math.abs(k) * edges[k < 0 ? 1 : 0][i] * Math.sign(k), x = p.x + nx * s, z = p.z + nz * s, deep = Math.max(0, Math.min(1, (p.y - drawnAt(x, z)) / CHANNEL.water));
        c.copy(BOTTOM).lerp(DEPTHS, deep);
        pos.push(x, p.y, z); colr.push(c.r, c.g, c.b, Math.abs(k) === 1 ? 0 : ends); uv.push(s / 3, run / 3); body.push(deep, white * ends * (1 - Math.min(1, still)), stony, still);
      }
      if (before >= 0) for (let j = 0; j < N - 1; j++) idx.push(before + j, row + j, before + j + 1, before + j + 1, row + j, row + j + 1);
      before = row;
    });
  }
  if (idx.length) sheetOf(pos, colr, uv, body, idx, streamMaterial, 3);      // after the trails, which a ford's water lies over
}

// ── trails ──
// Strips draped on the ground, in three kinds that are told apart by how they are worn: a road of
// gravel with two wheel tracks and grass between them, a path of trodden earth, and a small path
// that is hardly more than flattened grass or parted litter. Each strip reaches SOFT past the edge
// the game gives the trail, and its ragged rim lies in that.
//
// Trails of one kind that run on into each other are drawn as one line, so nothing marks the place.
// Where a narrower one meets a wider one it stops at its edge, and an end that meets another trail
// is round. An end that leads nowhere fades out.
//
// All of them together are one mesh, of which only the pieces near you are drawn: its index is put
// together again from those pieces each time you have gone some way (`trailsNear(x, z)`). The
// pieces are PIECE points long and share their corners, so they meet without a seam, and they are
// always put together in the same order, so where two lines cross, the same one always lies on top.
const PIECE = 32, REACH = 460, STRIDE = 20;      // points in a piece; metres to the farthest thing drawn; metres you go before it is looked at again
const CLOSE = 0.018, FINER = 5;                  // metres a strip may be off the ground before it gets more points, and how often its spacing may be halved for that
const SOFT = 0.45, LIFT = 0.07, SURFACE = 2.4;   // metres: the rim outside a trail's edge, how high the strip lies over the ground, one repeat of its texture
export const TRAIL_LIFT = LIFT;                  // for test/trails.js

const trailsNear = await (async () => {
  // Trails of one kind joined where they run on into each other: at each place where ends meet,
  // the two that bend least, as long as they do not turn sharply.
  const lines = trails.map(({ pts, type }) => ({ pts, half: type.half })), ends = new Map();
  const direction = (pts, last) => {               // which way an end points, looking out of it
    const a = last ? pts.at(-1) : pts[0], b = last ? pts[Math.max(0, pts.length - 5)] : pts[Math.min(pts.length - 1, 4)], l = Math.hypot(a.x - b.x, a.z - b.z) || 1;
    return [(a.x - b.x) / l, (a.z - b.z) / l];
  };
  for (const line of lines) for (const last of [false, true]) {
    const p = last ? line.pts.at(-1) : line.pts[0], key = `${line.half} ${p.x.toFixed(1)} ${p.z.toFixed(1)}`;
    if (!ends.has(key)) ends.set(key, []);
    ends.get(key).push({ line, at: p, dir: direction(line.pts, last) });
  }
  for (const meeting of ends.values()) {
    const pairs = [];
    for (let i = 0; i < meeting.length; i++) for (let j = 0; j < i; j++) pairs.push([meeting[i], meeting[j], meeting[i].dir[0] * meeting[j].dir[0] + meeting[i].dir[1] * meeting[j].dir[1]]);
    pairs.sort((p, q) => p[2] - q[2]);
    const used = new Set();
    for (const [p, q, bend] of pairs) {
      const whole = l => { while (l.into) l = l.into; return l; }, a = whole(p.line), b = whole(q.line);
      if (bend > -0.5 || used.has(p) || used.has(q) || a === b) continue;
      used.add(p); used.add(q);
      const is = r => Math.hypot(r.x - p.at.x, r.z - p.at.z) < 0.2;      // where they meet, kept from the start: the points of a line joined before no longer end where its own did
      const first = is(a.pts.at(-1)) ? a.pts : [...a.pts].reverse(), second = is(b.pts[0]) ? b.pts : [...b.pts].reverse();
      a.pts = [...first, ...second.slice(1)]; b.into = a;
    }
  }
  const drawnLines = lines.filter(l => !l.into).sort((a, b) => a.half - b.half);      // the widest last, so it lies on top

  // Every point of them, to find what passes close to a place.
  const CELL = 4, spots = new Map(), spot = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
  drawnLines.forEach((line, id) => { for (const p of line.pts) { const k = spot(p.x, p.z), here = spots.get(k); if (here) here.push(p.x, p.z, id); else spots.set(k, [p.x, p.z, id]); } });
  const beside = { gap: 0, wider: 0 };             // metres to the edge of the nearest other line, and to that of the nearest wider one
  const lookBeside = (x, z, id) => {
    beside.gap = beside.wider = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const here = spots.get(spot(x + i * CELL, z + j * CELL));
      if (here) for (let k = 0; k < here.length; k += 3) {
        if (here[k + 2] === id) continue;
        const half = drawnLines[here[k + 2]].half, d = Math.hypot(here[k] - x, here[k + 1] - z) - half;
        if (d < beside.gap) beside.gap = d;
        if (half > drawnLines[id].half && d < beside.wider) beside.wider = d;
      }
    }
  };

  // A strip lies on the ground as it is drawn, not on groundAt(): a bank or a channel falls away in creases
  // there, up to a hand's width off. Its points are a metre apart, and closer only where that leaves the ground.
  const heightIn = (r, s) => drawnAt(r.x + r.nx * s, r.z + r.nz * s);
  const WITHIN = [[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7],
    [0.25, 0.75, 0], [0.75, 0.25, 0], [0, 0.25, 0.75], [0, 0.75, 0.25], [0.25, 0, 0.75], [0.75, 0, 0.25]];      // where a triangle is held against the ground: the quarters of its sides too, for a bank can fall away between a corner and the middle of a side
  const between = (a, b, f) => {
    const mix = (from, to) => from + (to - from) * f;
    return { x: mix(a.x, b.x), z: mix(a.z, b.z), nx: mix(a.nx, b.nx), nz: mix(a.nz, b.nz), over: mix(a.over, b.over), run: mix(a.run, b.run), strength: mix(a.strength, b.strength),
      forest: mix(a.forest, b.forest), worn: mix(a.worn, b.worn), wet: mix(a.wet, b.wet), r: mix(a.r, b.r), g: mix(a.g, b.g), b: mix(a.b, b.b) };
  };
  const pos = [], colr = [], uv = [], trail = [], land = [], idx = [], pieces = [], c = new THREE.Color();
  const drape = ({ pts, half }, id) => {
    const n = pts.length, meets = [pts[0], pts[n - 1]].map(p => { lookBeside(p.x, p.z, id); return beside.gap < 0.6; });
    const across = half > 1.2 ? [half + SOFT, half * 0.7, 0, -half * 0.7, -half - SOFT] : [half + SOFT, 0, -half - SOFT], W = across.length;      // the bench is level from side to side, so a narrow trail needs no more
    // what grows round each point, evened out along the line
    const trees = pts.map(p => vegClass(p.x, p.z) ? 1 : 0), marshy = pts.map(p => marshAt(p.x, p.z) ? 1 : 0);
    const even = (list, i) => { let sum = 0, count = 0; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) { sum += list[k]; count++; } return sum / count; };
    let run = 0, rows = 0, before = null;
    // One row of points from side to side. `s` lists how far out each is, `y` how high; what the shader wants to know is the same all along it.
    const finish = r => {
      r.s = []; r.y = [];
      const fill = (s0, y0, s1, y1, deep) => {      // the points between two of them
        const off = f => Math.abs(y0 + (y1 - y0) * f - heightIn(r, s0 + (s1 - s0) * f)) > CLOSE;
        if (deep && (off(0.25) || off(0.5) || off(0.75))) {
          const s = (s0 + s1) / 2, y = heightIn(r, s);
          fill(s0, y0, s, y, deep - 1); fill(s, y, s1, y1, deep - 1);
        } else { r.s.push(s1); r.y.push(y1); }
      };
      let y0 = heightIn(r, across[0]);
      r.s.push(across[0]); r.y.push(y0);
      for (let k = 1; k < W; k++) { const y1 = heightIn(r, across[k]); fill(across[k - 1], y0, across[k], y1, FINER); y0 = y1; }
      return r;
    };
    const put = r => {
      r.base = pos.length / 3;
      r.s.forEach((s, k) => {
        const px = r.x + r.nx * s, pz = r.z + r.nz * s;
        pos.push(px, r.y[k] + LIFT, pz); colr.push(r.r, r.g, r.b, r.strength); uv.push(px / SURFACE, pz / SURFACE);
        trail.push(s, r.over, r.run, half); land.push(r.forest, r.worn, r.wet);
      });
      return r;
    };
    // The strip between two rows, with more rows in between where the ground bends more than that.
    const join = (a, b, deep) => {
      const made = [];                             // three corners to a triangle: which row (0: a, 1: b), and which of its points
      for (let i = 0, j = 0, m = a.s.length - 1, n = b.s.length - 1; i < m || j < n;) {      // the rows need not have the same number of points
        if (j === n || i < m && a.s[i + 1] >= b.s[j + 1]) { made.push(0, i, 1, j, 0, i + 1); i++; }
        else { made.push(0, i, 1, j, 1, j + 1); j++; }
      }
      for (let t = 0; deep && t < made.length; t += 6) for (let h = 0, of0 = made[t], of1 = made[t + 2], of2 = made[t + 4], r0 = of0 ? b : a, r1 = of1 ? b : a, r2 = of2 ? b : a,
        s0 = r0.s[made[t + 1]], s1 = r1.s[made[t + 3]], s2 = r2.s[made[t + 5]], y0 = r0.y[made[t + 1]], y1 = r1.y[made[t + 3]], y2 = r2.y[made[t + 5]]; h < WITHIN.length; h++) {
        const w = WITHIN[h], f = w[0] * of0 + w[1] * of1 + w[2] * of2, s = w[0] * s0 + w[1] * s1 + w[2] * s2, y = w[0] * y0 + w[1] * y1 + w[2] * y2;
        const l = 1 - f, x = a.x * l + b.x * f + (a.nx * l + b.nx * f) * s, z = a.z * l + b.z * f + (a.nz * l + b.nz * f) * s;
        if (Math.abs(y - drawnAt(x, z)) <= CLOSE) continue;
        const r = put(finish(between(a, b, 0.5)));
        join(a, r, deep - 1); join(r, b, deep - 1);
        return;
      }
      for (let k = 0; k < made.length; k += 2) idx.push((made[k] ? b : a).base + made[k + 1]);
    };
    const row = (i, x, z, nx, nz, over, strength) => {
      const p = pts[i], forest = even(trees, i), lies = litterAt(p.x, p.z);
      lookBeside(x, z, id);
      const worn = ramp(beside.gap, 0.6, 3.4) * (meets[0] ? 1 : ramp(i, 0, 6)) * (meets[1] ? 1 : ramp(n - 1 - i, 0, 6));
      c.copy(darkNeedles).lerp(leafFall, Math.max(0, lies)).lerp(pineNeedles, Math.max(0, -lies)).lerp(MEADOW, 1 - forest);
      strength *= ramp(beside.wider, -0.55, -0.1);
      const here = put(finish({ x, z, nx, nz, over, run, strength, forest, worn, wet: even(marshy, i), r: c.r, g: c.g, b: c.b }));
      if (before) join(before, here, FINER);
      before = here;
      if (rows % PIECE === 0) { if (rows) pieces.at(-1).to = idx.length; pieces.push({ from: idx.length, points: [] }); }
      pieces.at(-1).points.push({ x, z }); pieces.at(-1).to = idx.length;
      rows++;
    };
    const cap = half + SOFT;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
      if (i) run += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      if (!i && meets[0]) for (const o of [cap, cap / 2]) { run = -o; row(i, p.x - tx * o, p.z - tz * o, -tz, tx, o, 1); run = 0; }
      row(i, p.x, p.z, -tz, tx, 0, Math.min(1, meets[0] ? 1 : i / 4, meets[1] ? 1 : (n - 1 - i) / 4));
      if (i === n - 1 && meets[1]) for (const o of [cap / 2, cap]) { run += cap / 2; row(i, p.x + tx * o, p.z + tz * o, -tz, tx, o, 1); }
    });
  };
  for (const [id, line] of drawnLines.entries()) { drape(line, id); if (id % 12 === 11) await pause(); }
  for (const piece of pieces) {                    // a circle round each piece
    const mid = piece.points[piece.points.length >> 1];
    Object.assign(piece, { x: mid.x, z: mid.z, r: Math.max(...piece.points.map(p => Math.hypot(p.x - mid.x, p.z - mid.z))) + 4, points: null });
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', pos, 3], ['color', colr, 4], ['uv', uv, 2], ['trail', trail, 4], ['land', land, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.setIndex(idx);
  g.computeVertexNormals();
  const all = Uint32Array.from(idx), drawn = new THREE.BufferAttribute(all.slice(), 1).setUsage(THREE.DynamicDrawUsage);
  g.setIndex(drawn);
  g.userData.all = all;                            // for test/trails.js
  const mesh = new THREE.Mesh(g, trailMaterial);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;                      // there is always a part of it round you
  mesh.renderOrder = 2;
  scene.add(mesh);
  let atX = Infinity, atZ = Infinity;
  return (x, z) => {
    if (Math.hypot(x - atX, z - atZ) < STRIDE) return;
    atX = x; atZ = z;
    let n = 0;
    for (const { from, to, x: px, z: pz, r } of pieces) if (Math.hypot(px - x, pz - z) - r < REACH + STRIDE) { drawn.array.set(all.subarray(from, to), n); n += to - from; }
    drawn.clearUpdateRanges(); drawn.addUpdateRange(0, n); drawn.needsUpdate = true;
    g.setDrawRange(0, n);
  };
})();

// Marsh pools: level water lying in the hollows the world has made for it. The water thins out to
// nothing over its last few centimetres of depth, and what you see as the shore is that smooth line.
// But the ground's finest cells are over a metre wide: where a bank is steep they cut the water off
// further in, along straight edges. So in each direction it is measured how far out the ground as
// drawn comes up through the water, and a smooth line inside all of that (`rim`) is the sheet's end:
// over the last BRINK metres before it the water thins out too.
if (pools.length) {
  const pos = [], colr = [], uv = [], body = [], idx = [], c = new THREE.Color(), AROUND = 48, BRINK = 0.15;
  const RINGS = [0.6, 0.78, 0.87, 0.93, 0.965, 1];        // as parts of the way to the rim: closest together where the shore is
  // A smooth line round the pool that is nowhere over `list`: the mean of the least of it within `w` directions to either side.
  const inside = (list, w) => {
    const near = Array.from({ length: 2 * w + 1 }, (_, i) => i - w), least = list.map((_, s) => Math.min(...near.map(d => list[(s + d + AROUND) % AROUND])));
    return least.map((_, s) => near.reduce((sum, d) => sum + (w + 1 - Math.abs(d)) * least[(s + d + AROUND) % AROUND], 0) / (w + 1) ** 2);
  };
  for (const p of pools) {
    const fed = streams.some(pts => pts.pool === p);
    const base = pos.length / 3, y = p.level;
    const ways = Array.from({ length: 2 * AROUND }, (_, s) => { const t = s / AROUND * Math.PI, ex = Math.cos(t) * p.rx, ez = Math.sin(t) * p.rz; return { x: ex * p.cos - ez * p.sin, z: ex * p.sin + ez * p.cos, long: Math.hypot(ex, ez) }; });
    // how far out the water reaches in each direction, and half-way to the next (1: the pool's own ellipse)
    const out = ways.map(({ x, z, long }) => {
      const under = k => y - 0.01 - drawnAt(p.x + x * k, p.z + z * k), step = 0.25 / long;
      let k = 0.4, now = under(k);
      while (k < POOL.shore && now > 0) {
        const next = Math.min(POOL.shore, k + step), then = under(next);
        if (then <= 0) return k + (next - k) * now / (now - then);
        k = next; now = then;
      }
      return k;
    });
    const reach = Array.from({ length: AROUND }, (_, s) => Math.min(out[2 * s], out[2 * s + 1], out[(2 * s + 2 * AROUND - 1) % (2 * AROUND)]));
    const rough = inside(reach, 3), rest = inside(reach.map((k, s) => k - rough[s]), 2), rim = rough.map((k, s) => k + rest[s]);      // and once more in what is left between the two, or the water would shrink from its bank
    pos.push(p.x, y, p.z); colr.push(DEPTHS.r, DEPTHS.g, DEPTHS.b, 1); uv.push(p.x / 3, p.z / 3); body.push(1, 0, 0, 0);
    for (const part of RINGS) for (let s = 0; s < AROUND; s++) {
      const k = rim[s] * part, way = ways[2 * s], x = p.x + way.x * k, z = p.z + way.z * k;
      const under = part < 1 ? y - groundAt(x, z) : 0, mouth = fed && streamDist(x, z) < CHANNEL.flat + CHANNEL.bank ? Math.min(1, (POOL.shore - k) / (POOL.shore - MOUTH)) : 1,      // the sheet has no edge under the stream that runs in
        wet = Math.max(0, Math.min(1, (under - 0.005) / 0.05, (rim[s] - k) * way.long / BRINK)) * mouth, deep = Math.max(0, Math.min(1, under / 0.2));
      c.copy(BOTTOM).lerp(DEPTHS, deep);
      pos.push(x, y, z); colr.push(c.r, c.g, c.b, wet * wet * (3 - 2 * wet)); uv.push(x / 3, z / 3); body.push(deep, 0, 0, 0);
    }
    for (let s = 0; s < AROUND; s++) {
      const n = (s + 1) % AROUND;
      idx.push(base, base + 1 + n, base + 1 + s);
      for (let r = 1; r < RINGS.length; r++) { const a = base + 1 + s + (r - 1) * AROUND, b = base + 1 + n + (r - 1) * AROUND; idx.push(a, b, b + AROUND, a, b + AROUND, a + AROUND); }
    }
  }
  sheetOf(pos, colr, uv, body, idx, waterMaterial, 1);
}
// What is kept of it: the four metres round each of Sprint's vertical antennas, whose ground wires lie there (props.js).
const wired = MENU ? MENU_FOXES.filter(p => p.format === 'sprint') : FORMAT.marker === 'stand' && !VHF ? [...foxes, beacon] : [];
export const wireGround = new Map(wired.map(p => {
  const STEP = 0.25, N = 33, h = new Float32Array(N * N), x0 = p.x - 4, z0 = p.z - 4;
  for (let i = 0; i < N * N; i++) h[i] = drawnAt(x0 + (i % N) * STEP, z0 + Math.floor(i / N) * STEP);
  return [p, (x, z) => {
    const gx = (x - x0) / STEP, gz = (z - z0) / STEP, ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, w = gz - iz, i = ix + N * iz;
    return (h[i] * (1 - u) + h[i + 1] * u) * (1 - w) + (h[i + N] * (1 - u) + h[i + N + 1] * u) * w;
  }];
}));
drawnAt = null;                                  // it holds on to the whole ground

export function animateTerrain(seconds) {
  flow.value = seconds;
  trailsNear(camera.position.x, camera.position.z);
}

import { lap } from '../config.js';
drawReady();
lap('terrain');
