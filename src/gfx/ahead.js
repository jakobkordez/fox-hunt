// All that can be made before the ground is there, and asks for its shaders by that: a shader takes the graphics driver a
// quarter of a second or more, and the ground takes the page as long again. What is only made after it holds up the first picture.
// None of these modules draws from the world's `rng`, so they may run in any order, and before the ground, which does.

import './canopy.js';
import './props.js';
import './rocks.js';
import './horizon.js';
import './floor.js';
import './banks.js';
import './life.js';
import './receiverModel.js';
import { warmUp, warmShadows } from './stage.js';
import { warmFinish } from './finish.js';
import { lap } from '../config.js';

warmUp();
warmShadows();
warmFinish();
lap('shaders asked for ahead');
