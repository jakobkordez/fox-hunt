// Paints what soil.js has, off the page. Asked with the two noises the trails' picture is made from.
import { paintSoil, paintTrails } from './soil.js';

onmessage = ({ data: [grain, rock] }) => {
  const all = [paintSoil(), ...paintTrails(grain, rock)];
  postMessage(all, all.map(points => points.buffer));
};
