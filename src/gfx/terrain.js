// The ground itself, and what lies flat on it: trails, streams and marsh pools.

import * as THREE from 'three';
import { rng, noise } from '../config.js';
import { GRID, EXT, GN, GN1, heightAt, baseAt, groundAt, benchCells, vegClass, marshAt, fernAt, fernNoise, soilAt, trails, streams, streamDist, pools, POOL, CHANNEL } from '../world.js';
import { scene, camera } from './stage.js';
import { dress, MEADOW } from './shading.js';
import { groundDetail, groundNormal, turfDetail, waterNormal } from './textures.js';

const TILE = 5;                                  // metres per repeat of the ground grain

// The grain texture is sampled at three scales and multiplied in, so the ground has detail at
// your feet and no visible repeat in the distance.
function grainAtThreeScales(material) {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      vec3 g1 = texture2D(map, vMapUv).rgb, g2 = texture2D(map, vMapUv * 0.173 + 0.31).rgb, g3 = texture2D(map, vMapUv * 0.027 + 0.63).rgb;
      diffuseColor.rgb *= (0.45 + 1.1 * g1) * (0.65 + 0.7 * g2) * (0.8 + 0.4 * g3);`);
  };
  return material;
}

// The ground cover is fibrous close to (thatch, needles), and drifts between lush and dry far off.
const groundMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: turfDetail, normalMap: groundNormal, normalScale: new THREE.Vector2(0.5, 0.5) });
groundMaterial.onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
    diffuseColor.rgb *= 0.34 + texture2D(map, vMapUv).rgb * 0.92 + texture2D(map, vMapUv * 0.31 + 0.47).rgb * 0.26;
    diffuseColor.rgb *= 0.86 + 0.2 * smoothstep(14.0, 50.0, distance(vCanopyPos.xz, cameraPosition.xz));   // far off it stands in for the grass, whose tips are lighter`);
};
dress(groundMaterial, { canopy: 'full', patchy: true, key: 'ground' });

// ── ground: coloured by what grows there; steep faces show bare earth, marshes are dark and wet.
// Where a trail's bench or a stream's channel has really moved the ground, the cells are cut finer,
// so the bench and its banks show. Most of a trail on easy ground moves it by less than the width
// of a hand, and is drawn as plainly as the land beside it. A finer cell's edge towards a plain
// one is kept a straight line, so the two meet without a gap. ──
{
  const FINE = 4, FN = GN * FINE + 1;
  const tint = [MEADOW, new THREE.Color(0x5a5236), new THREE.Color(0x454a2c)];   // meadow, forest floor, thicket
  const mud = new THREE.Color(0x24231a), marsh = new THREE.Color(0x3f4a33), fern = new THREE.Color(0x44592b), scree = new THREE.Color(0x7c705c), c = new THREE.Color();
  const moss = new THREE.Color(0x4b5e2a), litter = new THREE.Color(0x4a3f2c), earth = new THREE.Color(0x6f5d45), gravel = new THREE.Color(0x77705f);
  // What the trees drop on it: copper leaves under beech and oak, rust-red needles under pine, dark
  // brown ones under spruce and fir. Trees of two kinds mingle where their soils meet, and so do these.
  const leafFall = new THREE.Color(0x6b5433), pineNeedles = new THREE.Color(0x6d5140), darkNeedles = new THREE.Color(0x463d2f), under = new THREE.Color();
  const ramp = (v, from, to) => { const k = Math.max(0, Math.min(1, (v - from) / (to - from))); return k * k * (3 - 2 * k); };
  // How far the benches and channels have moved the ground, at every point a finer cell could
  // have a corner (NaN where none has been). Each is worked out once: the slope they give the
  // ground is read off its neighbours. Plain tables, because they are read half a million times.
  const STEP = GRID / FINE, moved = new Float32Array(FN * FN).fill(NaN);
  const marked = (ix, iz) => ix >= 0 && iz >= 0 && ix < GN && iz < GN && benchCells[ix + GN * iz] === 1;
  const split = new Uint8Array(GN * GN);
  let splits = 0;
  for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) {
    if (!benchCells[ix + GN * iz]) continue;
    let most = 0;
    for (let j = 0; j <= FINE; j++) for (let i = 0; i <= FINE; i++) {
      const fx = ix * FINE + i, fz = iz * FINE + j, key = fx + FN * fz;
      let v = moved[key];
      if (v !== v) { const x = -EXT + fx * STEP, z = -EXT + fz * STEP; v = moved[key] = groundAt(x, z) - baseAt(x, z); }
      if (v > most) most = v; else if (-v > most) most = -v;
    }
    if (most > 0.035) { split[ix + GN * iz] = 1; splits++; }
  }
  const isSplit = (ix, iz) => ix >= 0 && iz >= 0 && ix < GN && iz < GN && split[ix + GN * iz] === 1;
  let tiltX = 0, tiltZ = 0;
  const tilt = (fx, fz, here) => {                 // which way the moved ground slopes at one of those points
    const e = fx < FN - 1 ? moved[fx + 1 + FN * fz] : NaN, w = fx > 0 ? moved[fx - 1 + FN * fz] : NaN, s = fz < FN - 1 ? moved[fx + FN * (fz + 1)] : NaN, n = fz > 0 ? moved[fx + FN * (fz - 1)] : NaN;
    tiltX = e === e && w === w ? (e - w) / (2 * STEP) : e === e ? (e - here) / STEP : w === w ? (here - w) / STEP : 0;
    tiltZ = s === s && n === n ? (s - n) / (2 * STEP) : s === s ? (s - here) / STEP : n === n ? (here - n) / STEP : 0;
  };
  // Room for every corner of the grid and, at the most, a full set for each finer cell.
  const room = GN1 * GN1 + splits * (FINE + 1) * (FINE + 1), pos = new Float32Array(room * 3), nrm = new Float32Array(room * 3), colr = new Float32Array(room * 3), uv = new Float32Array(room * 2);
  let count = 0;
  // One vertex: its height, which way it faces, and its colour. `light` is its own lightness.
  // `here` is how far the ground has been moved at this point (null where nothing has touched it).
  function vertex(x, z, light, here, bx = 0, bz = 0) {
    let sx = (baseAt(x + GRID, z) - baseAt(x - GRID, z)) / (2 * GRID), sz = (baseAt(x, z + GRID) - baseAt(x, z - GRID)) / (2 * GRID), bank = 0;
    const steep = Math.sqrt(sx * sx + sz * sz);      // of the hillside itself, before any bench is cut into it
    const benched = here !== null, y = baseAt(x, z) + (here ?? 0);
    if (benched) { sx += bx; sz += bz; bank = Math.sqrt(bx * bx + bz * bz); }      // how the bench tilts the ground here
    const cls = vegClass(x, z), l = Math.hypot(sx, 1, sz);
    const wetland = marshAt(x, z);
    const ferny = cls === 1 && !wetland && fernNoise(x, z);
    c.copy(wetland ? marsh : ferny ? fern : tint[cls]);
    if (cls === 1) {                                 // the forest floor is a patchwork: moss here, old needles and leaves there
      const patch = noise(x / 22 + 60, z / 22 + 90), speck = noise(x / 7 + 13, z / 7 + 29);
      const soil = soilAt(x, z), leafy = ramp(soil, 0.52, 0.36), piny = ramp(soil, 0.58, 0.74);
      under.copy(darkNeedles).lerp(leafFall, leafy).lerp(pineNeedles, piny);
      if (!wetland) c.lerp(under, ferny ? 0.4 : 0.8);
      c.lerp(moss, Math.max(0, Math.min(wetland ? 0.75 : 0.5 - 0.2 * leafy, (patch - 0.44) * 2.2)));
      c.lerp(litter, Math.max(0, Math.min(0.3, (speck - 0.52) * 1.6)));
    }
    c.lerp(scree, Math.max(0, Math.min(0.7, (steep - 0.48) * 3)));
    c.lerp(earth, Math.max(0, Math.min(0.8, (bank - 0.15) * 2)));          // the cut and the fill of a bench are bare earth
    if (benched) {                                   // a stream's bed is gravel, and dark where it is wet; a pool's is black mud
      if (wetland && here < -0.04) c.lerp(mud, Math.min(0.85, -here * 5));
      const wet = streamDist(x, z);
      if (wet < 2.2) c.lerp(gravel, Math.min(0.85, (2.2 - wet) / 0.9)).multiplyScalar(0.62 + 0.38 * Math.max(0, Math.min(1, (wet - 0.9) / 0.8)));
    }
    c.multiplyScalar(light);
    const n = count++, o = n * 3;
    pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; nrm[o] = -sx / l; nrm[o + 1] = 1 / l; nrm[o + 2] = -sz / l;
    colr[o] = c.r; colr[o + 1] = c.g; colr[o + 2] = c.b; uv[n * 2] = x / TILE; uv[n * 2 + 1] = z / TILE;
    return n;
  }
  const grain = new Float32Array(GN1 * GN1);       // each grid corner's own lightness, so the ground is not one flat colour
  for (let iz = 0; iz < GN1; iz++) for (let ix = 0; ix < GN1; ix++) {
    const light = grain[ix + GN1 * iz] = 0.9 + rng() * 0.2;
    const here = marked(ix, iz) || marked(ix - 1, iz) || marked(ix, iz - 1) || marked(ix - 1, iz - 1) ? moved[ix * FINE + FN * iz * FINE] : null;
    if (here === null) vertex(-EXT + ix * GRID, -EXT + iz * GRID, light, null);
    else { tilt(ix * FINE, iz * FINE, here); vertex(-EXT + ix * GRID, -EXT + iz * GRID, light, here, tiltX, tiltZ); }
  }
  // A vertex inside a finer cell, counted in steps of a FINE-th of a cell. Corners are the grid's own.
  const extra = new Int32Array(FN * FN).fill(-1);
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
    }
    return v;
  };
  // The ground is drawn in tiles of TILE_CELLS × TILE_CELLS cells, so what is behind you is skipped.
  const TILE_CELLS = 32, tiles = new Map();
  const quad = (tile, a, b, d, cc) => {
    tile.idx.push(a, b, d, b, cc, d);
    for (const v of [a, b, d, cc]) { const y = pos[v * 3 + 1]; if (y < tile.lo) tile.lo = y; if (y > tile.hi) tile.hi = y; }
  };
  for (let iz = 0; iz < GN; iz++) for (let ix = 0; ix < GN; ix++) {
    const tx = Math.floor(ix / TILE_CELLS), tz = Math.floor(iz / TILE_CELLS), key = tx + 1000 * tz;
    if (!tiles.has(key)) tiles.set(key, { tx, tz, idx: [], lo: Infinity, hi: -Infinity });
    const tile = tiles.get(key);
    if (!split[ix + GN * iz]) {
      const a = ix + GN1 * iz;
      quad(tile, a, a + GN1, a + 1, a + GN1 + 1);
      continue;
    }
    for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) {
      const fx = ix * FINE + i, fz = iz * FINE + j;
      quad(tile, fine(fx, fz), fine(fx, fz + 1), fine(fx + 1, fz), fine(fx + 1, fz + 1));
    }
  }
  const shared = {
    position: new THREE.BufferAttribute(pos.slice(0, count * 3), 3), normal: new THREE.BufferAttribute(nrm.slice(0, count * 3), 3),
    color: new THREE.BufferAttribute(colr.slice(0, count * 3), 3), uv: new THREE.BufferAttribute(uv.slice(0, count * 2), 2),
  };
  const side = TILE_CELLS * GRID;
  for (const { tx, tz, idx, lo, hi } of tiles.values()) {
    const g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(shared)) g.setAttribute(name, attribute);     // every tile reads the same vertices
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-EXT + (tx + 0.5) * side, (lo + hi) / 2, -EXT + (tz + 0.5) * side), Math.hypot(side * 0.71, (hi - lo) / 2));
    const ground = new THREE.Mesh(g, groundMaterial);
    ground.receiveShadow = true;
    scene.add(ground);
  }
}

lap('terrain: ground');
// ── the land beyond: a coarse ring of the same hills, running out until the haze has taken it.
// Nobody gets near it, so it is coloured as forest seen from far away: canopy, not forest floor. ──
{
  const STEP = 25, RING = 500, L = EXT + RING, n = Math.round(2 * L / STEP), n1 = n + 1;
  const pos = [], colr = [], uv = [], idx = [], at = new Int32Array(n1 * n1).fill(-1);
  const tint = [new THREE.Color(0x5b7030), new THREE.Color(0x27391d), new THREE.Color(0x24351b)], c = new THREE.Color();
  const inner = EXT - STEP;                        // the ring starts one step inside the fine ground, tucked under it
  for (let iz = 0; iz < n1; iz++) for (let ix = 0; ix < n1; ix++) {
    const x = -L + ix * STEP, z = -L + iz * STEP, m = Math.max(Math.abs(x), Math.abs(z));
    if (m < inner - 1) continue;
    at[ix + n1 * iz] = pos.length / 3;
    pos.push(x, m <= EXT ? groundAt(x, z) - 1.5 : heightAt(x, z), z); uv.push(x / TILE, z / TILE);
    c.copy(tint[vegClass(x, z)]).multiplyScalar(0.9 + rng() * 0.2);
    colr.push(c.r, c.g, c.b);
  }
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const a = at[ix + n1 * iz], b = at[ix + n1 * (iz + 1)], d = at[ix + 1 + n1 * iz], cc = at[ix + 1 + n1 * (iz + 1)];
    if (a >= 0 && b >= 0 && d >= 0 && cc >= 0) idx.push(a, b, d, b, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, groundMaterial));
}

lap('terrain: land beyond');
// ── ribbons draped on the ground, fading out at both edges ──
// lines: { pts, half, color }. `soft` is the width of the fade outside the nominal edge.
// All of them together are one mesh, of which only the pieces near you are drawn: its index is put
// together again from those pieces each time you have gone some way (`near(x, z)`). The pieces are
// PIECE points long and share their corners, so they meet without a seam, and they are always put
// together in the same order, so where two lines cross, the same one always lies on top.
const PIECE = 32, REACH = 460, STRIDE = 20;      // points in a piece; metres to the farthest thing drawn; metres you go before it is looked at again
function ribbons(lines, material, lift, soft) {
  const pos = [], colr = [], uv = [], idx = [], pieces = [], c = new THREE.Color();
  for (const { pts, half, color } of lines) {
    const base = pos.length / 3;
    let run = 0;
    c.set(color);
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      if (i) run += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const ends = Math.min(1, i / 3, (pts.length - 1 - i) / 3);            // fade in and out along the first metres
      for (const [s, alpha] of [[half + soft, 0], [half * 0.8, 1], [0, 1], [-half * 0.8, 1], [-half - soft, 0]]) {
        const x = p.x + nx * s, z = p.z + nz * s;
        pos.push(x, groundAt(x, z) + lift, z); colr.push(c.r, c.g, c.b, alpha * ends); uv.push(s / TILE * 2.5, run / TILE * 2.5);
      }
      if (i) for (let j = 0; j < 4; j++) { const o = base + i * 5 + j; idx.push(o - 5, o, o - 4, o - 4, o, o + 1); }
      if (i % PIECE === 0) { if (i) pieces.at(-1).to = idx.length; pieces.push({ from: idx.length, points: [] }); }
      pieces.at(-1).points.push(p); pieces.at(-1).to = idx.length;
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  for (const piece of pieces) {                    // a circle round each piece
    const mid = piece.points[piece.points.length >> 1];
    Object.assign(piece, { x: mid.x, z: mid.z, r: Math.max(...piece.points.map(p => Math.hypot(p.x - mid.x, p.z - mid.z))) + 4, points: null });
  }
  const all = Uint32Array.from(idx), drawn = new THREE.BufferAttribute(all.slice(), 1).setUsage(THREE.DynamicDrawUsage);
  g.setIndex(drawn);
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;                      // there is always a part of it round you
  scene.add(mesh);
  let atX = Infinity, atZ = Infinity;
  mesh.userData.near = (x, z) => {
    if (Math.hypot(x - atX, z - atZ) < STRIDE) return;
    atX = x; atZ = z;
    let n = 0;
    for (const { from, to, x: px, z: pz, r } of pieces) if (Math.hypot(px - x, pz - z) - r < REACH + STRIDE) { drawn.array.set(all.subarray(from, to), n); n += to - from; }
    drawn.clearUpdateRanges(); drawn.addUpdateRange(0, n); drawn.needsUpdate = true;
    g.setDrawRange(0, n);
  };
  return mesh;
}
const flat = { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true };

// Water: dark, glossy, with ripples that drift downstream.
export const waterMaterial = new THREE.MeshStandardMaterial({
  ...flat, color: 0xffffff, roughness: 0.12, metalness: 0, normalMap: waterNormal, normalScale: new THREE.Vector2(0.5, 0.5),
  polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});

// Streams. The water is a strip that is level from side to side and lies in the stream's channel
// at the height the world gives it; the strip is as wide as the channel, and the banks cut it off
// where they rise through it. Where the stream runs under a trail there is none. Ripples run
// downstream in two layers; from above you see into the water, at a low angle it mirrors the sky;
// where the stream falls faster, and where it comes out of a drain, it breaks white.
const flow = { value: 0 };
export const streamMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xffffff, roughness: 0.07, metalness: 0,
  normalMap: waterNormal, normalScale: new THREE.Vector2(0.55, 0.55),
});
streamMaterial.onBeforeCompile = shader => {
  shader.uniforms.uFlow = flow;
  shader.vertexShader = 'attribute float foam;\nvarying float vFoam;\nvarying vec2 vWater;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFoam = foam; vWater = uv;');
  shader.fragmentShader = 'uniform float uFlow;\nvarying float vFoam;\nvarying vec2 vWater;\n' + shader.fragmentShader
    .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', /* glsl */`
      vec3 mapN = texture2D(normalMap, vWater * vec2(1.0, 0.55) + vec2(0.0, -uFlow * 0.3)).xyz + texture2D(normalMap, vWater * vec2(2.3, 1.2) + vec2(0.37, -uFlow * 0.52)).xyz - 1.0;`) + /* glsl */`
      {
        float down = abs(dot(normalize(vViewPosition), normal));            // 1 looking straight down into it
        float churn = texture2D(normalMap, vWater * vec2(3.1, 2.3) + vec2(0.0, -uFlow * 0.9)).r * 0.6 + texture2D(normalMap, vWater * vec2(1.3, 0.9) + vec2(0.4, -uFlow * 0.5)).g * 0.4;
        float white = min(1.0, vFoam * 1.3) * smoothstep(0.6 - 0.12 * vFoam, 0.72 - 0.12 * vFoam, churn) * 0.75;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.9), white);
        diffuseColor.a *= mix(mix(0.97, 0.5, down * down), 1.0, white);
      }`);
  if (!shader.fragmentShader.includes('uFlow * 0.52')) console.warn('stream water: the shader has changed, the ripples will not run');
};
{
  const pos = [], colr = [], uv = [], foam = [], idx = [], c = new THREE.Color(0x2a3a2c), W = CHANNEL.flat + CHANNEL.bank;
  for (const pts of streams) {
    let run = 0, before = -1;
    pts.forEach((p, i) => {
      if (i) run += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      // one point inside each end of a drain is kept, so the water runs in at its mouth
      if (p.under && (pts[i - 1]?.under ?? true) && (pts[i + 1]?.under ?? true)) { before = -1; return; }
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
      const ends = Math.min(1, i / 4, pts.pool ? 1 : (pts.length - 1 - i) / 4);      // a stream fades out where it ends, unless that is in a pool
      const fall = (pts[Math.max(0, i - 2)].y - pts[Math.min(pts.length - 1, i + 2)].y) / 6;
      const below = p.under ? 0 : [1, 2, 3].find(k => pts[i - k]?.under) ?? 0;                 // how many points below a drain
      const white = Math.max(below ? 0.95 - below * 0.25 : 0, p.ford ? 0.3 : 0, Math.max(0, Math.min(0.6, (fall - 0.17) / 0.3)));
      const row = pos.length / 3;
      const narrow = p.under ? 0.22 : 1;             // at the mouth of a drain the water is no wider than the drain
      for (const [s, alpha] of [[W * narrow, 0], [W * 0.62 * narrow, 1], [0, 1], [-W * 0.62 * narrow, 1], [-W * narrow, 0]]) {
        pos.push(p.x + nx * s, p.y, p.z + nz * s); colr.push(c.r, c.g, c.b, alpha * ends); uv.push(s / 3, run / 3); foam.push(white * ends);
      }
      if (before >= 0) for (let j = 0; j < 4; j++) idx.push(before + j, before + j + 1, row + j, before + j + 1, row + j + 1, row + j);
      before = row;
    });
  }
  if (idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('foam', new THREE.Float32BufferAttribute(foam, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const water = new THREE.Mesh(g, streamMaterial);
    water.receiveShadow = true; water.renderOrder = 3;      // after the trails, which a ford's water lies over
    scene.add(water);
  }
}

// Trails: packed earth and gravel, worn into the ground cover.
const trailMaterial = dress(grainAtThreeScales(new THREE.MeshLambertMaterial({
  ...flat, side: THREE.FrontSide, map: groundDetail, normalMap: groundNormal, polygonOffsetFactor: -3, polygonOffsetUnits: -3,      // only ever seen from above
})), { canopy: 'full', key: 'trail' });
const trailMesh = ribbons(trails.map(t => ({ pts: t.pts, half: t.type.half, color: t.type.color })), trailMaterial, 0.07, 0.45);
trailMesh.renderOrder = 2;

// Marsh pools: level water lying in the hollows the world has made for it. Each sheet reaches as
// far as a pool's shore can be. The ground, whose finest cells are over a metre wide, would cut it
// off along straight edges, so the water thins out to nothing over its last few centimetres of
// depth, and what you see as the shore is that smooth line and not the cut.
if (pools.length) {
  const pos = [], colr = [], uv = [], idx = [], deep = new THREE.Color(0x26342c), shallow = new THREE.Color(0x3b4631), c = new THREE.Color(), AROUND = 24;
  const RINGS = [0.7, 0.9, 1.0, 1.08, 1.16, 1.23, POOL.shore];        // closest together where the shore can be
  for (const p of pools) {
    const base = pos.length / 3, y = p.level;
    pos.push(p.x, y, p.z); colr.push(deep.r, deep.g, deep.b, 0.93); uv.push(p.x / 3, p.z / 3);
    for (const k of RINGS) for (let s = 0; s < AROUND; s++) {
      const t = s / AROUND * 6.283, ex = Math.cos(t) * p.rx * k, ez = Math.sin(t) * p.rz * k, x = p.x + ex * p.cos - ez * p.sin, z = p.z + ex * p.sin + ez * p.cos;
      const out = Math.max(0, (k - 0.7) / (POOL.shore - 0.7)), wet = Math.max(0, Math.min(1, (y - groundAt(x, z) - 0.005) / 0.05));
      c.copy(deep).lerp(shallow, out);
      pos.push(x, y, z); colr.push(c.r, c.g, c.b, (0.9 - 0.28 * out) * wet * wet * (3 - 2 * wet)); uv.push(x / 3, z / 3);
    }
    for (let s = 0; s < AROUND; s++) {
      const n = (s + 1) % AROUND;
      idx.push(base, base + 1 + n, base + 1 + s);
      for (let r = 1; r < RINGS.length; r++) { const a = base + 1 + s + (r - 1) * AROUND, b = base + 1 + n + (r - 1) * AROUND; idx.push(a, b, b + AROUND, a, b + AROUND, a + AROUND); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const sheet = new THREE.Mesh(g, waterMaterial);
  sheet.receiveShadow = true; sheet.renderOrder = 1;
  scene.add(sheet);
}

// Being see-through and two-sided, streams and pools are drawn whole and twice a frame, back and
// then front. You only ever see them from above, so the lower quality levels draw just that side:
// the back of the streams, as their strips happen to be wound, and the front of the pools. (See
// scene.js. The trails are one-sided at every level.)
export function drawSides({ bothSides }) {
  for (const [material, above] of [[streamMaterial, THREE.BackSide], [waterMaterial, THREE.FrontSide]]) {
    material.side = bothSides ? THREE.DoubleSide : above;
    material.needsUpdate = true;
  }
}

export function animateTerrain(seconds) {
  waterNormal.offset.set(seconds * 0.03, seconds * 0.11);
  flow.value = seconds;
  trailMesh.userData.near(camera.position.x, camera.position.z);
}

import { lap } from '../config.js';
lap('terrain');
