# To do

- **Ring systems that are left on maps.** The broad heights between valleys are drawn out along a grain now and carry a
  crest (`grain`, `sway`, `crests` in `CFG`), and the start no longer stands on a pedestal. Counted on 300 courses a
  format (three or more closed contours inside each other, each at least 0.8 round, the outer one 100 m across or more):
  Sprint 101 before and 62 now, Classic 263 and 179. Most of what is left is on the separate hills (30 Sprint, 145
  Classic), which were not changed, and bending them more (`hillFolds` 56) did not help; Sprint's broad heights barely
  improved (30 to 25). The land also came out gentler than meant: Sprint's median slope 0.139 to 0.117, its 90th
  percentile 0.32 to 0.28; steeper versions gave more steep trails. Course 235 Classic has a trail 8 cm above the ground
  at 391.5, 607.4, right at the test's limit (it is not one of the ten courses `npm test` makes).
- **More Sprint courses have a steep trail since the hills were reshaped.** Courses with a trail steeper than 0.45 over
  10 m went from 5 to 12 of 300 on Sprint (Classic 31, as before); about half the places are on or beside a hill. The
  worst is a road at 0.78 on course 20 Classic, -287, 140. A higher price for steep ground, a wider search and a wider
  way round hills in `easeClimb()` were tried and left 10 to 13 courses.
- **Where two streams join, the backed-up water can stand above the lower bank.** Every stream ends in a stream, a
  pool or off the map now (`joinUp()`, `npm run streams`), and no water rises on its way down. Measured 2.1 m out from the
  stream's middle, the water at a join stands 0.25 m over the bank on course 28 Classic, 0.11 m on course 180 Classic
  and 0.10 m on course 107 Sprint (the first looked right from the bank; the other two were not looked at). 69 of the
  226 joining streams share only one point with the other, so the joint has little overlap there.
- **The README's pictures show the land before the hills were reshaped.** `docs/forest-trail.jpg`, `docs/map.jpg`,
  `docs/valleys.jpg` and `public/share.jpg` were taken on course 336359053 a day earlier; the places still exist but
  look different, and the map in the picture is no longer the course's map.
- **A branch passes straight through a boulder.** Seen once: course 5 Sprint, the boulder at -297, -1, seen from
  -292, -1, yaw 1.5. Probably the stands in `src/world.js` leave room for trunks but not for low branches: about
  1.5 m more round large boulders would do. It moves `trees` in the snapshot.
- **Loading: what is left after the shaders were unblocked.** The page no longer stands still for the shaders and the
  loading screen counts them; cold, the first picture comes 0.25 to 0.55 s sooner, warm there is no gain. What is left
  is mostly the game's own code: making the world and painting the textures (about 2.7 s of a cold Classic load). The
  ten slowest programs take 0.2 to 0.5 s each cold: four Standard materials, three textured Lambert ones, the water's
  front and back versions. The early start of the sky reflection's shaders leans on private parts of three.js's
  `PMREMGenerator` (it warns and waits as before if those change). Whether a race hitches when a new kind of thing
  first comes into view on Sprint was measured on a busy machine and is not settled.
- **A drain's crossing costs some 1,400 triangles.** The stair of stones is gone: a mouth is a low wall in an earth bank
  now (`src/gfx/crossings.js`). The rounded stones, at up to 80 triangles each, are the first place to save. Where a road
  lies hardly higher than its pipe (Classic 336359053 before the land changed, -393, 277) the earth over it is a
  visible hump; in sun the fill can be a little brighter than the damp bank beside it, and nothing grows on it.
