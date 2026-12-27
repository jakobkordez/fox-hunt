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

- **In Sprint, foxes 4 and 5 transmit weirdly.** The owner heard it on 2026-12-27 and said no more than that; nobody has
  looked into it. A guess to start from, not a finding: their calls, MOH and MO5, are the longest, and a turn is only
  12 s, so see how whole calls are fitted into a turn (`src/audio.js`) and what is left at its end.

## Against the rules

From a review of the game against the IARU Region 1 ARDF Rules, Part B 2026, on 2026-12-27 (courses measured on 60 seeds a
format). Nothing here is decided: each is to fix, or to keep and say on the pages' "What the game simplifies".

- **The finish beacon can be skipped.** 27.7: the beacon "shall be registered as the last one of the transmitters"; 29.3:
  in the corridor only from the beacon towards the finish line. The run ends within `finishRadius` of the finish from any
  side (`update()` in `src/main.js`), and the finish is printed on the map, so nobody has to listen for the beacon. A fix
  lets the beacon be found like a fox and ends the run only after it: the state, the saved run, the messages, the result
  table, and the quickest way, which goes straight to the finish now.
- **Sprint can be played on 2 m.** 14.1 lists sprint for 3.5 MHz only. `bandFor` in `src/config.js` holds only Foxoring to
  80 m. One condition and the menu's words; Sprint bests and links on 2 m would go. Both static pages offer 2 m for Sprint.
- **A run with no fox found can become a best.** 30.1: whoever fails "to find any transmitter other than the finish beacon"
  is not classified. `better` in `finishRace()` does not ask for `found > 0`. A small edit and one message in both languages.
- **On 2 m some transmitters are not clearly heard from the start.** 27.3: all "shall be clearly audible during the whole
  competition from the start point". At the start, best direction, attenuator out, on 40 courses: Classic has 13 of 200
  foxes under the hiss and 27 under 6 dB over it (19 courses with at least one, the beacon on 13); Sprint 2 of 200. A
  stronger `CFG.vhf.power` or a softer `hillShadow`, then `npm run bearings` again; or places chosen by audibility.
- **Classic's transmitters stand closer than allowed.** 20.3: "not less than 400 meters apart", the nearest 750 m from the
  start. The game has 500, 280 and 280 m (two thirds, as the comment in `FORMATS` says; the pages do not). On 60 courses:
  nearest fox to the start 500 to 555 m (median), closest two 281 to 339 m. Following it needs a larger map; else say it.
- **The map cannot be studied before the clock starts.** 26.5: receiver and map ten minutes before the start in Classic;
  S5.2: two minutes in Sprint. The map is part of the race's display and hidden on the start screen. Foxoring is right as
  it is (F26.5: maps after the start).
- **The corridors have the wrong map symbol.** 23.3: "the finish corridor by a dashed line". The map draws two solid lines,
  one along each tape, for both corridors (`paintLand` in `src/map.js`); the sample in "Map symbols" goes with it.
- **The start corridor binds nobody, and its end is not marked.** 26.7: runners "shall run along the starting corridor";
  26.9: its end "shall be clearly marked". The tapes can be stepped through, and the only banner is on the start line.
- **At a transmitter: one registering device, no code number, no sign for the band.** 27.11 wants two or more devices at
  each flag, 27.12 the code number on the flag or device and a sign for the band, S6.6 a symmetrical ground system in
  Sprint. The comment in `src/gfx/props.js` leaves the number out because Simulation should not learn which fox it found,
  but the numbered chip beside the clock lights up in both modes.
- **A few Classic maps have 10 m contours.** The maps' standard has 5 m; `CONTOUR` in `src/map.js` doubles it on steep
  courses (one Classic in seventy-five).
- **Times are compared in fractions of a second.** 29.4: "rounded down to whole seconds". An equal shown time can be a new
  best, and a run 0.4 s over the limit counts as over while the clock shows the limit. Round down once in `finishRace()`.
- **Simplified, and said nowhere a player reads.** Classic's long tones are not in the rules (28.2 has only the call
  signs); Sprint's foxes are as strong as Classic's (S6.1: 0.3 to 1 W against 1 to 5 W), though the pages say they are
  weaker; MO6 to MO8 in Foxoring are made up; Arcade shows your position on the map (T4.2 allows satellite positioning
  only without a map); a pause stops the clock. Whatever above is kept belongs on that list too.
- **Statements on the two static pages.** "Two loops with five foxes each" is what is set out, not what a runner looks for
  (S6.8); Foxoring's range is said to follow the rules "only roughly", and follows them (F27.3). In the code:
  `src/config.js` cites "F29" for Foxoring's band (it is 14.1) and calls the circle's 75 m "from memory" (the review found
  it in the maps' standard: 5.0 mm, a footprint of 75 m; nobody here has seen that text).
- **Not looked at by the review.** Sprint's expected winning time of 15 minutes (S4.3: a run that knows every place takes
  5.4 to 9.7); whether the end of the start corridor can be seen from the start; looks and sound, judged from the code.
