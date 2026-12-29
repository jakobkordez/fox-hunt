# To do

- **Ring systems that are left on maps.** Counted on the seeds 1 to 300 (what counts is in `CLAUDE.md`): Sprint 16, Classic 35, Foxoring 24, where it was
  31, 101 and 58. Left are mostly tops of separate hills some 110 m across, drawn in on one or two sides, and in Sprint
  a few hollows and round tops with lines 2.5 m apart. On the game's own map they look like real knolls: nothing more need be done.
  Tried, and no help: re-entrants by one more winding noise, more `sway`, `spurs`, `knolls`, `hillFolds` or `crests`; `CFG.nicks` at 0.3 leaves 25 in Classic,
  but more spots steeper than 1.
- **The shore of a pool that its stream lets down is angular.** At the end of a stream the pool lies as low as the stream's banks ask for ("room for
  the water" in `src/world.js`), by 15 cm or more at one in ten and 37 cm at most. Its bank is steep then, and the ground's net (1.25 m) cuts its water
  off along some straight edges: Foxoring 120, at -494, 359, is the worst seen, Sprint 47, at 11, -161, a mild one. (Pools that crowded each other had
  the same, and keep apart now.)
- **Loading: what is left now that the last step is short.** The shaders are asked for before the ground is made and draw
  for the first time while it is made, so the last step waits for hardly any. What is left of a load is the game's own
  work, one thing after the other: about 1 s for the world (trails a quarter, stands a fifth), 0.3 s for the textures,
  1 to 2 s for the ground, trails and streams, and about 0.5 s for the last step, most of it the first picture. Making the
  world in a worker while the textures are painted would save about the textures' time, but all of `src/world.js` is
  read as live data by the rest. The start of the sky reflection's shaders leans on private parts of three.js's
  `PMREMGenerator` (it warns and waits as before if those change). Whether a race hitches when a new kind of thing first
  comes into view on Sprint was measured on a busy machine and is not settled, and nobody has timed a load on a slow
  computer. Firefox 148 (headless, a build, seed 336359053) takes 4.2 s to the first picture on Sprint and 5.5 to 5.9 s on Classic,
  against 6.2 and 7.2 s before December 29, 2026, and 2.4 and 3.3 s in Edge. It has no `KHR_parallel_shader_compile` and builds the shaders one after the other, 45 to 290 ms each: now 45 before the picture (62 before), and some 10 after it, for 1.2 s more, in which
  a Start already pressed waits. What is left: on Classic the page's own work ends at some 4 s, and the ground's and the trails' shaders, some 0.8 s with the water, are only asked for when `src/gfx/terrain.js` runs. If the materials there were
  made before the world, the shaders would be built sooner (guess: up to 1 s on Classic, less on Sprint). The streams' and the pools' water could be one shader (0.15 s, where both are in the first picture).
  What did not help: making the shaders' text cheaper. The cost lies spread over all of it (the shadow 10 ms, the haze 7, the light of the sky 5); only `dressNoise` in the ground's shader is 90 ms, and written with vectors it was no faster. Painting the textures after the shaders are asked for helps Firefox, but cost Edge 0.3 s, so only Firefox does it.
- **A tree can still dim or brighten a little as it turns into its far picture.** Each picture has its neighbours'
  shade, and numbers for each quality level (`src/gfx/plants.js`), measured anew for the trees of December 2026: facing the
  sun a single tall tree is typically 3 to 6 levels of green (of 255) off at the change-over, nine in ten under 12 to 19, and
  a pole 6 to 9, nine in ten under 20 to 25 (leafy poles at `low` differ most from course to course: 17, nine in ten under 34); seen from the other sides about half of that. What is left: the worst
  single trees are 35 to 47 off and poles 50, for the shade is worked out from discs of leaves, not from the real shadows. And on
  its way through the band facing the sun a tree is for some metres brighter than at either end, by 1 to 3 typically, nine in ten under 10 and 23 at
  worst (ten broadleaf shapes, five trees each, at `high` and `medium`; at `low` hardly), as its own shadow and those of its patch come in one tree after the other. It goes by at most 10 levels a metre walked, typically 2 to 4.
  With each shadow all there by the middle of its tree's turn (`fadingShadow()`) the brightening was half as much with the trees before these, but that shifts shadows on the ground as near as 50 m where such a tree stands sunward, so it was left out.

## Left from the fixes by the rules

The game was reviewed against the IARU Region 1 ARDF Rules, Part B 2026, on 2026-12-27, and everything found was fixed on
2026-12-28. Three things stay as they are on purpose, and the pages say so: Classic's long tones, Arcade showing your
position, and a pause stopping the clock. What the fixes left open:

- **Nobody has heard or played any of it.** On 2 m the receiver is 20 dB more sensitive and a run begins with 10 dB of
  attenuation (the hiss and the tone stand differently to each other at the start than the owner approved). Sprint's
  hiss at the start is 6 dB louder with its higher starting gain. The beacon's beep is the fox's own. No finish was
  played by hand with the mouse held, and the lesson was played only to its second step on its new course.
- **The map.** In Classic and Foxoring the finish corridor is 60 m, hardly longer than the marks at its ends: two short
  dashes on the big map and none on the small one. The small map still draws every other contour.
- **The transmitters.** Not looked at: whether the number plates shimmer while moving, how they look at `medium` and
  `low`, the ground wires on other courses.
- **Sprint.** A run saved before the change would go on 6 dB fainter (all runs and bests saved before the Classic map
  grew were dropped once, so this is past).
- **Classic's larger map.** Loading with cold shaders and the graphics card's time were not measured again;
  open views have 8 % more triangles at `high` and 13 % more at `low`.
- **Not looked at by the review.** Sprint's expected winning time of 15 minutes (S4.3: a run that knows every place takes
  5.4 to 9.7); looks and sound, judged from the code.
