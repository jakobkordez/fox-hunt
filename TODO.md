# To do

- **Ring systems that are left on maps.** Counted on the seeds 1 to 300 (what counts is in `CLAUDE.md`): Sprint 16, Classic 35, Foxoring 24, where it was
  31, 101 and 58. Left are mostly tops of separate hills some 110 m across, drawn in on one or two sides, and in Sprint
  a few hollows and round tops with lines 2.5 m apart. On the game's own map they look like real knolls: nothing more need be done.
  Tried, and no help: re-entrants by one more winding noise, more `sway`, `spurs`, `knolls`, `hillFolds` or `crests`; `CFG.nicks` at 0.3 leaves 25 in Classic,
  but more spots steeper than 1.
- **A few trails are still sharply bent.** The trails hang together, no trail is over 0.45 and no road over 0.3 on 600
  courses in Sprint and Classic and 300 in Foxoring (counted after the hills were reshaped). Four roads keep a bend whose
  inner edge is 0.50 to 0.55 (Sprint 546, Classic 493, Foxoring 70 and 120). Paths and small paths have such bends too;
  they were left, for they are too narrow for it to show much, but nobody has looked. Sixteen Classic and eight Foxoring
  courses have a small path with a wall over 0.45 between the arms of a bend. None of the relaid roads was looked at.
- **Water at the brim away from the joins.** Near a join every bank is at least 7 cm over the water now ("room for the water at
  a join" in `src/world.js`). Elsewhere, as the ground is drawn, one place in some 1,200 along the streams (2.1 m out from the middle)
  lies lower than the water, mostly by centimetres, and the rims of the marsh pools lie about level with their water. The same measuring
  could be asked of all streams, but that moves nearly every course a little. `npm test` has only two courses with a join.
- **Loading: what is left now that the last step is short.** The shaders are asked for before the ground is made and draw
  for the first time while it is made, so the last step waits for hardly any. What is left of a load is the game's own
  work, one thing after the other: about 1 s for the world (trails a quarter, stands a fifth), 0.3 s for the textures,
  1 to 2 s for the ground, trails and streams, and about 0.5 s for the last step, most of it the first picture. Making the
  world in a worker while the textures are painted would save about the textures' time, but all of `src/world.js` is
  read as live data by the rest. The start of the sky reflection's shaders leans on private parts of three.js's
  `PMREMGenerator` (it warns and waits as before if those change). Whether a race hitches when a new kind of thing first
  comes into view on Sprint was measured on a busy machine and is not settled, and nobody has timed a load on a slow
  computer or in a browser other than Chromium.
- **A tree can still dim or brighten as it turns into its far picture.** On average a picture matches its shape now
  (each shape has its own measured numbers, `src/gfx/plants.js`), but a shape takes its neighbours' shadows and a picture
  takes none: walking 40 m towards trees facing the sun, a tree changes by 19 levels of green typically and 34 at worst,
  8 of it at the change-over itself; poles 22 and 74. Shading each picture by its neighbours' crowns was tried and is
  kept on the local branch `far-pictures-neighbour-shade` (from 96d9e48): trees' whole change 26 to 15, poles 22 to 13,
  but with the sun behind you 10.6 to 13.1, and it brings the shapes' shadows in earlier, which changes near views.
  At `medium` and `low` the thinned shapes let more sun in than the pictures, taken with all leaves: birch and hazel
  are 11 to 17 brighter than their pictures facing the sun. The leafy, larch and birch poles differ between Sprint and
  Classic of one seed (the leafy pole is 15 off on Sprint).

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
