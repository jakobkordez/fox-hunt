// Makes the land on the horizon (farLand.js) off the page.
import { makeFarLand } from './farLand.js';

onmessage = ({ data }) => {
  const land = makeFarLand(data);
  postMessage(land, [land.position.buffer, land.colour.buffer, land.index.buffer]);
};
