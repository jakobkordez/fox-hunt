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
- **A few Classic streams stop short of the stream they join.** 5 of 300 courses, where it was 1: courses 18, 42 and
  206 Classic end some 6 to 10 m short, cut back beside a trail; on course 7 one runs into the limit of 800 steps.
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
- **The stones behind a drain's mouth look like a stone stair.** Seen from the trail above, they make a stepped apron
  up to about 3 m long: plainest on course 336359053 Classic near -48, 513 and at the road near 162, 524. The ground's
  1.25 m cells do not allow a steeper bank; the roof of the drain is built in `src/gfx/crossings.js`.
- **Pine stands still show bare stems at eye level.** The young pine has 48 triangles and a crown that starts high:
  see course 336359053 Sprint at 315, -105, worst at `low` and `medium`. About 20 more triangles a pine would give it
  whorls of dead branches at eye level (`pole` shapes in `src/gfx/plants.js`); the limit so far was no more triangles
  and no more leaf-card area than before.
