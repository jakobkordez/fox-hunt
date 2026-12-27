# To do

- **Ring systems that are left on maps.** The broad heights between valleys are drawn out along a grain now and carry a
  crest (`grain`, `sway`, `crests` in `CFG`), and the start no longer stands on a pedestal. Counted on 300 courses a
  format (three or more closed contours inside each other, each at least 0.8 round, the outer one 100 m across or more):
  Sprint 101 before and 62 now, Classic 263 and 179. Most of what is left is on the separate hills (30 Sprint, 145
  Classic), which were not changed, and bending them more (`hillFolds` 56) did not help; Sprint's broad heights barely
  improved (30 to 25). The land also came out gentler than meant: Sprint's median slope 0.139 to 0.117, its 90th
  percentile 0.32 to 0.28; steeper versions gave more steep trails.
- **Some dead-end spurs start a few metres off the trail they should join.** Trails that do not all hang together
  show on 5 of 300 Sprint and 27 of 300 Classic courses (course 119 Classic: a gap of 4.5 m); probably `skirtHills()`,
  which also pushes a trail's first point off a hill. Since steep stretches are laid again (`layAnew()`, `hairpins()`)
  no trail is over 0.45, but two Classic courses keep a road over 0.3: course 95 (0.41, near -45, 319: the new line met
  itself) and course 27 (0.32); seven Classic courses have a tight road bend with a steep inner edge.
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
- **A tree can still dim or brighten as it turns into its far picture.** On average a picture matches its shape now
  (each shape has its own measured numbers, `src/gfx/plants.js`), but a shape takes its neighbours' shadows and a picture
  takes none: walking 40 m towards trees facing the sun, a tree changes by 19 levels of green typically and 34 at worst,
  8 of it at the change-over itself; poles 22 and 74. Shading each picture by its neighbours' crowns was tried and is
  kept on the local branch `far-pictures-neighbour-shade` (from 96d9e48): trees' whole change 26 to 15, poles 22 to 13,
  but with the sun behind you 10.6 to 13.1, and it brings the shapes' shadows in earlier, which changes near views.
  At `medium` and `low` the thinned shapes let more sun in than the pictures, taken with all leaves: birch and hazel
  are 11 to 17 brighter than their pictures facing the sun. The leafy, larch and birch poles differ between Sprint and
  Classic of one seed (the leafy pole is 15 off on Sprint).

- **A drain's crossing costs some 1,400 triangles.** The stair of stones is gone: a mouth is a low wall in an earth bank
  now (`src/gfx/crossings.js`). The rounded stones, at up to 80 triangles each, are the first place to save. Where a road
  lies hardly higher than its pipe (Classic 336359053 before the land changed, -393, 277) the earth over it is a
  visible hump; in sun the fill can be a little brighter than the damp bank beside it, and nothing grows on it.
