// The ground itself, and what lies flat on it: trails, streams and marsh pools.

import * as THREE from 'three';
import { rng, noise } from '../config.js';
import { GRID, EXT, GN, GN1, heightAt, baseAt, groundAt, benchCells, slopeAt, vegClass, marshAt, fernAt, fernNoise, trails, streams, marshes } from '../world.js';
import { scene } from './stage.js';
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
// Where a trail is benched into a slope the cells are cut finer, so the bench and its banks show.
// A finer cell's edge towards a plain one stays a straight line, so the two meet without a gap. ──
{
  const FINE = 4, FN = GN * FINE + 1, pos = [], colr = [], uv = [], nrm = [], extra = new Map();
  const tint = [MEADOW, new THREE.Color(0x5a5236), new THREE.Color(0x454a2c)];   // meadow, forest floor, thicket
  const marsh = new THREE.Color(0x3f4a33), fern = new THREE.Color(0x44592b), scree = new THREE.Color(0x7c705c), c = new THREE.Color();
  const moss = new THREE.Color(0x4b5e2a), litter = new THREE.Color(0x4a3f2c), earth = new THREE.Color(0x6f5d45);
  const cut = (x, z) => groundAt(x, z) - baseAt(x, z);       // how far a bench has moved the ground
  // One vertex: its height, which way it faces, and its colour. `light` is its own lightness.
  function vertex(x, z, light, benched) {
    let sx = (baseAt(x + GRID, z) - baseAt(x - GRID, z)) / (2 * GRID), sz = (baseAt(x, z + GRID) - baseAt(x, z - GRID)) / (2 * GRID), bank = 0;
    const steep = Math.hypot(sx, sz);                // of the hillside itself, before any bench is cut into it
    const y = benched ? groundAt(x, z) : baseAt(x, z);
    if (benched) {                                   // how the bench tilts the ground here, from two points beside this one
      const here = y - baseAt(x, z), bx = (cut(x + 0.5, z) - here) * 2, bz = (cut(x, z + 0.5) - here) * 2;
      sx += bx; sz += bz; bank = Math.hypot(bx, bz);
    }
    const cls = vegClass(x, z), l = Math.hypot(sx, 1, sz);
    c.copy(marshAt(x, z) ? marsh : cls === 1 && fernNoise(x, z) ? fern : tint[cls]);
    if (cls === 1) {                                 // the forest floor is a patchwork: moss here, old needles and leaves there
      const patch = noise(x / 22 + 60, z / 22 + 90), speck = noise(x / 7 + 13, z / 7 + 29);
      c.lerp(moss, Math.max(0, Math.min(0.75, (patch - 0.4) * 2.6)));
      c.lerp(litter, Math.max(0, Math.min(0.6, (speck - 0.52) * 2.4)));
    }
    c.lerp(scree, Math.max(0, Math.min(0.7, (steep - 0.48) * 3)));
    c.lerp(earth, Math.max(0, Math.min(0.8, (bank - 0.15) * 2)));          // the cut and the fill of a bench are bare earth
    c.multiplyScalar(light);
    pos.push(x, y, z); nrm.push(-sx / l, 1 / l, -sz / l); uv.push(x / TILE, z / TILE); colr.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  }
  const benchedCell = (ix, iz) => ix >= 0 && iz >= 0 && ix < GN && iz < GN && benchCells[ix + GN * iz] === 1;
  const grain = new Float32Array(GN1 * GN1);       // each grid corner's own lightness, so the ground is not one flat colour
  for (let iz = 0; iz < GN1; iz++) for (let ix = 0; ix < GN1; ix++) {
    const light = grain[ix + GN1 * iz] = 0.9 + rng() * 0.2;
    vertex(-EXT + ix * GRID, -EXT + iz * GRID, light, benchedCell(ix, iz) || benchedCell(ix - 1, iz) || benchedCell(ix, iz - 1) || benchedCell(ix - 1, iz - 1));
  }
  // A vertex inside a finer cell, counted in steps of a FINE-th of a cell. Corners are the grid's own.
  const fine = (fx, fz) => {
    if (fx % FINE === 0 && fz % FINE === 0) return fx / FINE + GN1 * (fz / FINE);
    const key = fx + FN * fz;
    let v = extra.get(key);
    if (v === undefined) {
      const ix = Math.min(GN - 1, Math.floor(fx / FINE)), iz = Math.min(GN - 1, Math.floor(fz / FINE)), u = fx / FINE - ix, w = fz / FINE - iz, i = ix + GN1 * iz;
      const light = (grain[i] * (1 - u) + grain[i + 1] * u) * (1 - w) + (grain[i + GN1] * (1 - u) + grain[i + GN1 + 1] * u) * w;
      extra.set(key, v = vertex(-EXT + fx / FINE * GRID, -EXT + fz / FINE * GRID, light, true));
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
    if (!benchedCell(ix, iz)) {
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
    position: new THREE.Float32BufferAttribute(pos, 3), normal: new THREE.Float32BufferAttribute(nrm, 3),
    color: new THREE.Float32BufferAttribute(colr, 3), uv: new THREE.Float32BufferAttribute(uv, 2),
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
function ribbons(lines, material, lift, soft) {
  const pos = [], colr = [], uv = [], idx = [], c = new THREE.Color();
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
      if (i) for (let j = 0; j < 4; j++) { const o = base + i * 5 + j; idx.push(o - 5, o - 4, o, o - 4, o + 1, o); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
const flat = { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true };

// Water: dark, glossy, with ripples that drift downstream.
export const waterMaterial = new THREE.MeshStandardMaterial({
  ...flat, color: 0xffffff, roughness: 0.12, metalness: 0, normalMap: waterNormal, normalScale: new THREE.Vector2(0.5, 0.5),
  polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});
ribbons(streams.map(pts => ({ pts, half: 0.8, color: 0x2c4238 })), waterMaterial, 0.05, 0.25).renderOrder = 1;

// Trails: packed earth and gravel, worn into the ground cover.
const trailMaterial = dress(grainAtThreeScales(new THREE.MeshLambertMaterial({
  ...flat, map: groundDetail, normalMap: groundNormal, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
})), { canopy: 'full', key: 'trail' });
ribbons(trails.map(t => ({ pts: t.pts, half: t.type.half, color: t.type.color })), trailMaterial, 0.07, 0.45).renderOrder = 2;

// Marsh pools: patches of standing water where the marsh ground is level.
{
  const pos = [], colr = [], uv = [], idx = [], c = new THREE.Color(0x2a3a30);
  for (const m of marshes) for (let n = Math.round(m.r * 0.9), i = 0; i < n; i++) {
    const a = rng() * 6.283, d = Math.sqrt(rng()) * m.r * 1.1, x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d;
    if (!marshAt(x, z) || slopeAt(x, z) > 0.09) continue;
    const rx = 1.2 + rng() * 2.6, rz = 0.8 + rng() * 1.8, turn = rng() * 3.14, y = groundAt(x, z) + 0.04, base = pos.length / 3;
    pos.push(x, y, z); colr.push(c.r, c.g, c.b, 0.9); uv.push(x / 3, z / 3);
    for (let s = 0; s < 10; s++) {
      const t = s / 10 * 6.283, wob = 0.8 + rng() * 0.4;
      const px = x + (Math.cos(t) * rx * Math.cos(turn) - Math.sin(t) * rz * Math.sin(turn)) * wob;
      const pz = z + (Math.cos(t) * rx * Math.sin(turn) + Math.sin(t) * rz * Math.cos(turn)) * wob;
      pos.push(px, y, pz); colr.push(c.r, c.g, c.b, 0); uv.push(px / 3, pz / 3);
      idx.push(base, base + 1 + s, base + 1 + (s + 1) % 10);
    }
  }
  if (idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const pools = new THREE.Mesh(g, waterMaterial);
    pools.receiveShadow = true; pools.renderOrder = 1;
    scene.add(pools);
  }
}

export function animateTerrain(seconds) {
  waterNormal.offset.set(seconds * 0.03, seconds * 0.11);
}

import { lap } from '../config.js';
lap('terrain');
