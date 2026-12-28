# To do

- **Ring systems that are left on maps.** The separate hills are crooked ridges with spurs and re-entrants now, not domes
  (`limbs` in `src/world.js`). Counted on 300 courses a format (what counts is in `CLAUDE.md`): Sprint 114 before and 31
  now, Classic 329 and 91. Left are mostly the topmost lines of hills, some 110 m across (56 in Classic), and round
  broad heights between valleys (29 in Classic, 14 in Sprint); cutting re-entrants into those by one more winding noise
  made more rings, not fewer. Sprint also has 9 round hollows,
  and Foxoring went from 221 ring systems to 58. The new hills were looked at in the game on one Classic course only.
- **A few trails are still sharply bent.** The trails hang together, no trail is over 0.45 and no road over 0.3 on 600
  courses in Sprint and Classic and 300 in Foxoring (counted after the hills were reshaped). Four roads keep a bend whose
  inner edge is 0.50 to 0.55 (Sprint 546, Classic 493, Foxoring 70 and 120). Paths and small paths have such bends too;
  they were left, for they are too narrow for it to show much, but nobody has looked. Sixteen Classic and eight Foxoring
  courses have a small path with a wall over 0.45 between the arms of a bend. None of the relaid roads was looked at.
- **Water at the brim away from the joins.** Near a join every bank is at least 7 cm over the water now ("room for the water at
  a join" in `src/world.js`). Elsewhere, as the ground is drawn, one place in some 1,200 along the streams (2.1 m out from the middle)
  lies lower than the water, mostly by centimetres, and the rims of the marsh pools lie about level with their water. The same measuring
  could be asked of all streams, but that moves nearly every course a little. `npm test` has only two courses with a join.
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

- **A ford's stepping stones** (up to seven) and the stones along the streams still have 80 triangles each
  (`lump` in `src/gfx/crossings.js`); those at the drains have 31 at most (`cobble`).

## Left from the fixes by the rules

The game was reviewed against the IARU Region 1 ARDF Rules, Part B 2026, on 2026-12-27, and everything found was fixed on
2026-12-28. Three things stay as they are on purpose, and the pages say so: Classic's long tones, Arcade showing your
position, and a pause stopping the clock. What the fixes left open:

- **Nobody has heard or played any of it.** On 2 m the receiver is 20 dB more sensitive and a run begins with 10 dB of
  attenuation (the hiss and the tone stand differently to each other at the start than the owner approved). Sprint's
  hiss at the start is 6 dB louder with its higher starting gain. The beacon's beep is the fox's own. No finish was
  played by hand with the mouse held, and the lesson was played only to its second step on its new course.
- **`public/ardf/map.jpg` is an old picture**: the corridors as two solid lines, on a course that no longer exists. The
  other two pictures of the pages are older than the reshaped hills too.
- **The start and the finish.** On Sprint 34 the finish corridor bends so sharply that one piece of tape is left out, a
  small gap in its side.
- **The map.** In Classic and Foxoring the finish corridor is 60 m, hardly longer than the marks at its ends: two short
  dashes on the big map and none on the small one. The small map still draws every other contour. The label of a fox
  near the east edge is cut off on the race's map.
- **The transmitters.** Not looked at: whether the number plates shimmer while moving, how they look at `medium` and
  `low`, the ground wires on other courses.
- **Sprint.** A run saved before the change would go on 6 dB fainter (all runs and bests saved before the Classic map
  grew were dropped once, so this is past).
- **Classic's larger map.** About one course in 140 has a tree branch too close to a boulder, and one in 300 a tree too
  close to a trail, stream or corridor. Loading with cold shaders and the graphics card's time were not measured again;
  open views have 8 % more triangles at `high` and 13 % more at `low`.
- **Not looked at by the review.** Sprint's expected winning time of 15 minutes (S4.3: a run that knows every place takes
  5.4 to 9.7); looks and sound, judged from the code.
