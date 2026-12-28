# To do

- **Ring systems that are left on maps.** The separate hills are crooked ridges with spurs and re-entrants now, not domes
  (`limbs` in `src/world.js`). Counted on 300 courses a format (what counts is in `CLAUDE.md`): Sprint 114 before and 31
  now, Classic 329 and 91. Left are mostly the topmost lines of hills, some 110 m across (56 in Classic), and round
  broad heights between valleys (29 in Classic, 14 in Sprint); cutting re-entrants into those by one more winding noise
  made more rings, not fewer. Sprint also has 9 round hollows. On the seeds 301 to 600 two courses have a trail over
  0.45 (327 Sprint 0.49, 458 Classic 0.55), where `layAnew()` takes no line; neither is on a hill.
  The new land also meets rare cases of the streams' code (3 of 600 Classic courses, none before): courses 82 and 223
  have a stream that ends nowhere in its marsh, and on course 402 three points of a joining stream have no level (NaN).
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

## Against the rules

What is left from a review of the game against the IARU Region 1 ARDF Rules, Part B 2026, on 2026-12-27. The owner asked
on 2026-12-28 for all of it to be fixed. Three things stay as they are on purpose and only have to be said on the pages:
Classic's long tones, Arcade showing your position, and a pause stopping the clock.

- **The finish beacon can be skipped.** 27.7: the beacon "shall be registered as the last one of the transmitters"; 29.3:
  in the corridor only from the beacon towards the finish line. The run ends within `finishRadius` of the finish from any
  side (`update()` in `src/main.js`), and the finish is printed on the map, so nobody has to listen for the beacon. A fix
  lets the beacon be found like a fox and ends the run only after it: the state, the saved run, the messages, the result
  table, and the quickest way, which goes straight to the finish now.
- **A run with no fox found can become a best.** 30.1: whoever fails "to find any transmitter other than the finish beacon"
  is not classified. `better` in `finishRace()` does not ask for `found > 0`. A small edit and one message in both languages.
- **The start corridor binds nobody, and its end is not marked.** 26.7: runners "shall run along the starting corridor";
  26.9: its end "shall be clearly marked". The tapes can be stepped through, and the only banner is on the start line.
- **Times are compared in fractions of a second.** 29.4: "rounded down to whole seconds". An equal shown time can be a new
  best, and a run 0.4 s over the limit counts as over while the clock shows the limit. Round down once in `finishRace()`.
- **Classic's transmitters stand closer than allowed.** 20.3: "not less than 400 meters apart", the nearest 750 m from the
  start. The game has 500, 280 and 280 m (two thirds, as the comment in `FORMATS` says; the pages do not). On 60 courses:
  nearest fox to the start 500 to 555 m (median), closest two 281 to 339 m. Following it needs a larger map.
- **On 2 m some transmitters are not clearly heard from the start.** 27.3: all "shall be clearly audible during the whole
  competition from the start point". At the start, best direction, attenuator out, on 40 Classic courses: 13 of 200
  foxes under the hiss and 27 under 6 dB over it (19 courses with at least one, the beacon on 13). A stronger
  `CFG.vhf.power` or a softer `hillShadow`, then `npm run bearings` again; or places chosen by audibility. To do after
  Classic's distances, which move every fox.
- **The two static pages are behind the game** (`public/ardf/index.html`, `public/sl/ardf/index.html`; a new `lastmod` in
  `sitemap.xml` with them). They still offer 2 m for Sprint (it is 80 m only now, as Foxoring). "Two loops with five foxes
  each" is what is set out, not what a runner looks for (S6.8); Foxoring's range is said to follow the rules "only
  roughly", and follows them (F27.3). The map section should say that the corridors are printed as a dashed line and that
  the map is handed out before the start (ten minutes in Classic, two in Sprint, after the start in Foxoring; the game
  does the same without a countdown). `public/ardf/map.jpg` shows the old corridor lines. "What the game simplifies"
  should name Classic's long tones (28.2 has only the call signs), MO6 to MO8 in Foxoring (made up), Arcade's position
  on the map (T4.2 allows satellite positioning only without a map), the pause that stops the clock, and whatever above
  is kept.
- **Left from the map's fixes.** In Classic and Foxoring the finish corridor is 60 m, hardly longer than the marks at its
  ends: two short dashes on the big map and none on the small one. The small map still draws every other contour.
- **Left from the transmitters' fixes.** Not looked at: whether the number plates shimmer while moving, how they look at
  `medium` and `low`, the ground wires on other courses. The finish corridor's last stake stands right beside the
  beacon's flag, so from some sides the tape covers the flag or its MO plate.
- **Left from Sprint's fixes.** The hiss at the start is 6 dB louder with the higher starting gain: nobody has heard it. A
  run saved on Sprint before the change goes on with its old gain, 6 dB fainter.
- **Not looked at by the review.** Sprint's expected winning time of 15 minutes (S4.3: a run that knows every place takes
  5.4 to 9.7); whether the end of the start corridor can be seen from the start; looks and sound, judged from the code.
