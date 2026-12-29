// @ts-check
// Random numbers from a seed: the same seed always gives the same ones. In a file of its own for those who may not touch the page (gfx/soilWorker.js).
/** @param {number} a */
export function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
