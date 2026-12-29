// In Firefox the textures are painted here, once every shader but the ground's has been asked for (ahead.js): those are then built while the page paints. (`later()` in textures.js)

import { paintAll } from './textures.js';
import { drawReady } from './stage.js';
import { breathe } from '../breathe.js';
import { lap } from '../config.js';

await paintAll(async () => { await breathe(); drawReady(); });
lap('textures');
