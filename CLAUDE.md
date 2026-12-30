# Fox Hunt

Browser game about amateur radio direction finding (ARDF). Three.js + WebAudio, bundled with Vite.
See README.md for the file map.

## Running and checking

- Dev server: `npm run dev` (port 5173, also the `fox-hunt` entry in `.claude/launch.json`). An edit does not
  reload the open page (`hmr: false` in `vite.config.js`): reload by hand to see a change.
- **Always test with `?mute=1`** when loading the game in the built-in Browser pane, and close the
  tab when done. The game is all audio; the owner found unmuted test runs far too loud. And with `&play=1`, or the page is the menu, without the course.
- The Browser pane throttles animation frames when hidden, so do not time things with the frame
  loop. Step the simulation yourself: `window.ardf.update(1 / 60)` in a loop.
- `window.ardf` exposes `CFG`, `S` (live state), `world`, `player`, `keys`, `bearings`, `begin(mode)`,
  `update(dt)`, `render()`, `renderStats()` (triangles and draw calls of the last frame), `stage`
  (scene, camera, renderer, sun, clouds), `plants` (`treeCount`, `speciesOf(tree)`, `shapeOf(tree)`),
  `finish` (`glow`, `grade`, `tired`, `nooks`: 0 and `render()` shows the view without it), `receiverLevel()`, `activeFox()`, `surfaceAt(x, z)`,
  `run` (`save()`, `saved()`, `clear()`).
- `window.ardf.drawMap()` draws the map if anything on it has changed (`render()` does not call it).
  Anything new drawn over its base must also be listed in `mapShows()` in `src/map.js`, or it will not
  appear until something else changes. Text goes through `label()`: give it other places to stand (`elsewhere`) for where the map's edge would cut it.
- The map (`src/map.js`) has two bases, small and big, each painted at the screen's own pixels: both on
  the first `drawMap()`, and one again when its `size` in `layout()` changes (window or page zoom). `survey()` works out
  the land's outlines and contours once, in metres; `paintLand(c, v, f)` paints any piece of land.
  Symbols are sized in units (`q` metres or `u` pixels each). In Classic the small map leaves out `TOO_SMALL`.
- A bearing's number is its colour and nothing else (`numberOf()` in `src/map.js`): Arcade sets it, in Simulation the player does (`nameLine()` in `src/main.js`: 1 to 5 for the line being placed or
  the last one, B only while placing), and the game may never hint at or check it. Lines for a found fox are drawn faint, in both modes. While a line is being placed, a right-click takes away the line that `lineAt()`
  finds under it (drawn broken) and the map stays; on empty map it cancels. Delete or Backspace, in both modes, opens the map only to rub out (`rubOut()`; `S.placing` is then `{ rubs: true }`): left or right click. The big map as Tab opens it has no cursor, and says so in its upper margin while there are lines ("Del or Backspace: rub out a line"). To test: `mousemove` and `mousedown` events on `#map`. The chips beside the clock show in both modes, and only what has been found.
- The metres between contours (`CONTOUR` in `src/map.js`) are one number for a course: 5 in Classic, Foxoring and the lesson, however steep the land (ISOM 2017-2, 2.10: the interval is 5 m), and in Sprint 2.5, or 5 where the course is
  steep (ISSprOM 2019-2, 3.2), that is where the lines would lie closer than `CLOSEST` symbol units over the steeper quarter of its land. When the land's forms change, count again how many
  Sprint courses get 5 (one in seven; of the seeds 1 to 300, 44), and look at the steepest Classic maps: seeds 204, 27, 156 and 25 of 1 to 300, whose lines stay apart (on the larger land they get thinner where the big map is under 570 pixels wide: `fine` in `paintLand()`). Ticks stand only on the innermost line round a top (one) or a hollow (two to four).
- The route is `S.route`: x, z, t of one point after the other in whole tenths (metres, seconds), a point every 4 m (`record()` in `src/run.js`, called in `update()`),
  some 10 characters a point in `foxhunt:run` (30 kB for an hour). Only the result screen and the analysis (below) draw it (the result by `drawRoute()` in `src/map.js`, bases `result` and `resultLarge`; `showRoute()` in `src/menu.js`, which also
  has Tab and the click for the big one). Points more than 12 m apart are not joined, so jumping the player leaves a gap; move it in small steps, with an `update()` each, for a line.
  For a made-up route push numbers to `ardf.S.route` (and `{ code, t }` to `ardf.S.punches`) in a running run, then finish as below. The lesson records none.
- The analysis of a run (`#reviewButton` on the result, `data-screen="review"`) is worked out by `src/analysis.js` (numbers only, imports nothing; `test/analysis.js` tries it on made-up runs in `npm test`) and drawn by `src/review.js`. Who is on air at a time is `turnAt()` there, and `activeFox()` asks it too.
  The route has a point every 4 m and none while you stand, so a stop is worked out: what a step of 4 m took beyond the pace of its neighbours, from 5 s (`STOP`), put half-way in it. It may lie 2 m off, and a slow search on the spot counts as moving. Straight lines go through both corridors, as the course's own length does.
  It shows what the foxes sent, never that you heard it. In Foxoring the colour is the strongest fox at the place with all the gain there is (`strongestAt()` in `src/receiver.js`), and none is white. A bearing has its time as `t` (seconds of the run) for the ticks; runs saved before that have none, and get no tick.
  Its map is two canvases: `drawStill()` once for each choice (base `resultReview`), and the moment over it at every step. Finds, numbers and bearings are drawn by the same `drawFoxesAfter()` and `drawBearingAfter()` of `src/map.js` as on the result map: a change there shows in both. While it is up `reviewKey()` has the keys first: R, T and V do nothing.
  To look at it: a made-up route, finish, `#reviewButton`; `play` runs by `requestAnimationFrame`, `scrub` takes the arrow keys.
- A run ends where the player crosses `world.lines.finish` in the direction from the beacon (IARU Region 1, 29.3), if they came into the finish corridor at its mouth: `S.home`, by `homeAfter()` in `src/corridors.js`, saved with the run. The mouth is the line between the corridor's first two stakes
  (`mouthOf()`), some 3 m past the beacon. Going out there, or coming in over the finish line from behind, makes `S.home` false again. The beacon is only a transmitter to home in on (B, its flag, its circle, lines numbered B): nothing is registered there, by the owner's wish, against 27.7 and 27.8, and a fox may be found at any time.
  To finish by script: walk the player (W in `ardf.keys`, `update(1 / 60)`) along `world.corridors[1].pts` from its first point and a metre past the line. A jump over the mouth or the line does not count: it is the step of `update()` that has to cross each of them.
  `S.finalTime` is whole seconds, rounded down there once (29.4): the limit, the best and the result go by it. A run without a fox is not classified (30.1), and never kept as a best; an old best without one is passed over (`readBest()`).
- The tapes hold the body (`holdBody()` in `src/corridors.js`, handed to `moveBody(dt, hold)` by `update()`), and so does the start line, but only backwards, or one step at the start would lead round the corridor (26.7); all other ends are open. `world.stakes`, `world.tapes` and
  `world.lines` (`start`, `away`: the end of the start corridor, with its two posts, and `finish`) are what is drawn, too. No tape hangs where it would lie across a corridor: at a sharp bend (Foxoring 15 has the only one of the seeds 1 to 300) the side goes round it by more stakes, and stays open only where that leaves the way too narrow. `npm run stamina` and `npm run bearings` run without the tapes.
  `npm test` runs both corridors with the game's body (`test/corridors.js`, "corridors can be run").
- The result map also has the player's `bearings`, lowest of what is drawn over the base (`drawBearing` with the look `after`): one for a fox or the beacon ends a little past its distance, a pencil line goes right across.
  `tellBearings()` in `src/menu.js` writes the words under the map (`#bearingsButton`, their switch; hidden without lines, and the map is then larger). The median miss counts only lines whose colour names a fox.
- The quickest way on the result map is `src/quickest.js`, which `npm run stamina` uses too (there by way of the beacon and with nothing kept clear of, as always: its tables must not move by a change made for the map).
  `findWay()` searches a 5 m net and the trails, with `strict` clear of boulders, buildings, pools and tapes, in at the mouth of the finish corridor and down it to the finish line (`homeward()`; with `direct`, once no fox is left and you are in at the mouth, only to the line) and with the net's corners cut; `quickestWay()` runs the four best orders
  with `moveBody` and takes the quickest. They are generators: `inSlices()` drives them 5 ms at a time (1 to 4 s in all; 1.5 ms while a race runs, `IN_RACE`, up to some 7 s in Classic: with 5 ms frames came late). The whole course's (`seekQuickest()` in `src/menu.js`) is worked out once a page, after a finish that is not the lesson's, or before it in test mode. The run borrows `S`, `player` and `keys` and gives them back at
  every `yield`: a new thing in the state that `moveBody` writes belongs in `names` there. `slopeSpeed` repeats `src/body.js`: change both. `ardf.quickest` is null until found, then has `line`, `order`, `time`, `length`, `ends` (where in the line each stop is).
- In test mode the race's map has another, `ardf.ahead`: from where you are through the foxes still to find. `leadFromHere()` (`src/menu.js`), called at every step, on a menu and when test mode goes on, begins a new search when the foxes left are
  others, or you are 30 m off the line or 60 m along it (`OFF`, `ALONG`); one search at a time, and one that is out of date when it ends is thrown away. The net, the ways from each fox and the legs between foxes stay in `kept` until the result is up, so a later search
  takes some 0.1 to 0.6 s in Sprint and 0.5 to 2 s in Classic. Its running is most of that, so from `here` only orders within 3 % of the best by the net are run. The map draws what `restOf()` leaves of the line: from you by the nearest point of the leg to the next fox.
- The course's marks are those of IARU 23.3. A corridor is one dashed line, the "marked route" of the orienteering maps, from mark to mark; the start's has it too, as the rules name no symbol for it. It is
  printed over its trail, which shows in the gaps. In Classic and Foxoring 60 m are hardly longer than the marks at their ends: two short dashes on the big map, the second inside the finish's outer circle, and none on the small one.
- Before the start the map is handed out, as a runner has it then (IARU 26.5, S5.2): on the ready screen of a course's page (below) it lies large in `#handout`, a button; a click or Tab (`mapKey()` in `src/menu.js`) lays it over everything, as on the result screen.
  `drawHandout(el, large)` in `src/map.js` paints it, and it may show only the base: nothing that a race adds. Foxoring has none (F26.5: the map comes after the start) and says so in its place.
  Tab opens it from the page or from the button the screen itself gave the focus, once; then Tab walks through the buttons as on any page until the mouse is next used.
- The "Map symbols" pane is painted by the same code: a `<canvas data-symbol=…>` in `index.html` and an
  entry in `SAMPLES` (`src/map.js`) for each. A new or changed symbol needs both.
- `window.ardf.laps` lists how long each stage of loading took: `[stage, ms since the page opened]`.
  Loading ends at `first frame: on the screen` (in Firefox some shaders are built after it, until `all shaders built`); the map's base is painted after that, on first use
  (`map: base painted`). Shader compiling is the slowest single part: anything new that is only
  made once the game runs should be handed to `warmUp()` (`src/gfx/stage.js`) at load, and to
  `warmShadows()` too if it casts a shadow.
- The driver builds the shaders on other threads for as long as nobody asks for one that is not ready (drawing with it, `getUniforms()`, `LINK_STATUS`): that waits, and
  the page stands still. All but two of what is drawn while loading goes through `drawReady()` (`src/gfx/stage.js`), which takes only what is ready: at each `warmUp()` it draws one of each kind it was given
  into a corner of the hidden picture, on layer 1, for a shader's first draw costs the browser some 35 ms more the first time. The two are the sky's reflection (`reflectSky()`, just before the
  first thing is drawn) and the far trees' pictures (`takePictures`; in Firefox only for the first picture): their shaders are asked for at the start. So what is handed to `warmUp()` must be finished, or say `needsUpdate` when it changes.
- Two things cost about a second each when the shaders are new to the browser (after every deploy that changes one): building them, and drawing with each for the first time, which the card does one after the other. Both go on beside the page only
  if the shaders are asked for early. So all that does not need the ground (props, floor, banks, life, the receiver, the finishing passes, the rock of `src/gfx/rocks.js`) is made before it, in `src/gfx/ahead.js`, and the ground takes that second.
  The largest shaders of all, those of the ground, the trails and the water, are asked for before the course is set: `src/gfx/landMaterials.js`, by `warmEarly()`, which holds nothing back (`rare`), for some water lies in the first view on all of 36 courses tried. In Firefox the first picture comes 0.45 s (Classic) and 0.6 s (Sprint) sooner by it; Chrome takes as long as ever. That file and what it imports (`shading.js`, `nooks.js`) may import nothing of the world:
  what hangs on it comes later as the `value` of a uniform (`uSkyline` from `terrain.js`, `uCanopy` from `canopy.js`, `nookMap` from `contact.js`). Until `reflectSky()` a texture of the same kind and size stands for the sky's reflection (`scene.environment` in `stage.js`), as whether there is one goes into every shader.
  A module may stand in `ahead.js` if it draws nothing from `rng` and imports nothing from `src/gfx/terrain.js`; what it needs of the ground as drawn is handed in by `src/scene.js` (`layGroundWires()`, `sow()`). A material of the land is asked for with a triangle in place
  of the mesh (`warmFor()`: the same attributes in the same order as the mesh, and only if the course has such a thing, or it is a program more). A new material belongs in one of these two places: one asked for in the last step holds up the first picture by itself (one plant shader did, for 0.6 s).
- In Firefox the textures are painted after all that, in `src/gfx/paint.js`: a shader only has to know that there is one. `src/gfx/textures.js` lays them out and puts each painting in line by `later()`, in the order they are written (they draw from one source, and some show an earlier one). Other browsers paint at once, as Chromium took 0.3 s longer the other way. So nothing that runs while a
  module loads may look at a painted canvas, or say `needsUpdate` for a copy of its texture: put that in `later()` too, as the tapes' flag in `src/gfx/props.js` does.
- Each shader more costs Firefox some 0.1 s of the first picture. So things share one where only a constant sets them apart, and `src/gfx/props.js` goes some way for it: a white picture for what has none, bumps of no height, stakes drawn from both sides, a boulder or a beacon's flag as one copy (`InstancedMesh`, whose place is
  in its copy). The moss of `weather()` goes by green over red of a copy's colour, and `grey` says which is none. Before a new material, look whether an old one's shader does: `renderer.info.programs.length` (55 on Classic 336359053, 53 on Sprint).
  Making a shader's text cheaper did not help: the cost lies spread over all of it.
- Whether a shader is ready, or the card is done, the browser says only between two tasks: a loop that asks never hears it. `await breathe()` (`src/breathe.js`) is such a break; `pause()` in `terrain.js` takes one and calls `drawReady()`. (The build has top-level `await` for it.)
  Firefox cannot say it at all (no `KHR_parallel_shader_compile`; three.js then calls every shader ready): any question about one waits for all that have been asked for, some 5 s. So there `drawReady()` does nothing while the world is made, and `countReady()` goes by one fence set
  when all are asked for (`canAsk`, `stillBuilding()` in `src/gfx/stage.js`). More than a few fences or flushes in a row make Firefox wait too, and so does showing a canvas, even an empty one: 0.7 s on some loads. So `#view` is hidden until the first `drawFrame()`. After a change to the loading, time a load there as well: headless, by `--remote-debugging-port` (WebDriver BiDi) and `ardf.laps`.
- So there the first picture waits only for the shaders of what is in it: what stands in the scene is asked for as ever, but what is only handed to `warmUp(more)` is held back until `firstShaders()` knows, and so is a material with `userData.rare` (water, drains, hunting stands, midges, motes). The rest, and the finishing passes of the other levels (`askLater()`),
  is asked for by `buildRest()` after the picture, one at a time, for some 1.5 s (`whenLit()` in `src/main.js`, lap `all shaders built`). Water is one mesh for the course: where no corner of it is in the first view it is hidden until then. Other browsers ask for everything at once, as ever.
- Where the shaders take longer than `SOON` (0.4 s after the last module; Firefox always, others only when the shaders are new to them) the menu, the ready screen or the pause screen comes up before the picture, on a plain ground (`#overlay.unlit`), and `#lighting` counts in the corner.
  A Start or Resume pressed then waits behind the loading screen (`start()`, `starting` in `src/main.js`), the clock with it, until all shaders are built (`whenLit()`); Esc, or leaving the page, takes it back. `ardf.begin()` in a script does not wait. So nothing a menu does may draw with a shader or read the picture back: in Firefox
  the page would stand still until all are built (a change of level therefore takes the far trees' pictures only before the next frame), and so would a test that takes a screenshot then.
- The first frame waits in `whenBuilt()` (`src/main.js`) until the shaders it needs are there (`firstShaders()`: all but those of things out of view), and the loading screen counts them, each once it is built and has drawn (`drawnOf()`); it waits for the paintings of the worker too (`stillPainting()`). No second frame is drawn before the first is on the screen. The menu or the ready screen comes
  when the graphics card is through with that frame (lap `first frame: on the screen`). The kinds left over are then drawn one a frame. A script that calls `ardf.begin()` or `ardf.render()` sooner does not wait.
  Anything that makes the page wait for the card on the way there (reading pixels, a new size for the canvas, drawing the 2D map) waits for all that work too.
- To time loading without the browser's shader cache, wrap `gl.shaderSource` before the modules run and put a number of its own for each load into every `main()`, in a statement the compiler cannot leave out (`if (gl_FragCoord.x < -N.0) return;`, `if (gl_VertexID == -N) return;`), or the driver's own cache still knows it.
  Time a build, not the dev server. A hidden Browser pane gives a page no frames and lets its timers go off once a second, which makes a load look 3 to 5 s longer: put a worker's timers in place of `setTimeout` and `requestAnimationFrame` first. A `getShaderParameter()` of your own waits for the card and spoils the measurement.
- The full log of a shader that does not build is only fetched with `?test=1` (asking for it takes
  some milliseconds a shader); without it, a broken shader is named on the console about 3 s after the
  first frame.
- Keep numbers that depend on the seed out of shader text (use a uniform): a new course would
  otherwise have to compile its shaders again. The height of the valley floor travels as the fog's
  density for this reason; the real density is `HAZE_DENSITY` in `src/gfx/stage.js`.
- `npm run lint` (Oxlint, two seconds) after every change to a `.js` file: nothing else finds a name that was never imported before the line is run (the build does not, and a `try` may hide it: so every finish failed on the live site once, for want of `COURSE_MARK` in
  `src/menu.js`). The rules are in `.oxlintrc.json`, none about style. `Math.random` is an error in `src/` but for the files named there, and `src/world.js` may import nothing of the picture. It does not see the scripts inside `index.html`. `npm run build` lints first, and `vercel.json` names that command, so a mistake found there is not deployed: the version before stays up. After a pull that changes `package.json`, `npm install` first.
- `npm run types` (TypeScript, half a second; `npm run build` runs it too) checks each file that begins with `// @ts-check`, by the JSDoc in it and the types of the data in `src/types.d.ts`: a misspelt field, a missing argument, a mode that does not exist, something that may be null. The other files are not looked at,
  `src/world.js` among them, though it names the types of what it exports. A new field in the world's data, in `S` or in a format belongs in `src/types.d.ts` too, or a checked file that asks for it does not pass. Types are comments only: the built game must stay the same to the byte.
- `npm test` (Node, no browser, some 15 seconds) makes the world for five seeds in Sprint and Classic, two in Foxoring, and the first lesson's course, and
  compares every piece of it (heights, ground, foxes, trails, trees, pools, the next `rng` value …)
  with `test/snapshots.json`; it names each piece that moved, and checks some rules (five foxes, three in the lesson, on
  the map, off the trails, apart; nothing in a pool, no trail through a wall, no NaN …). Run it after any change to `src/world.js` or `src/config.js`.
  A difference means seeds now give another course: that has to be intended. If it is, and only the
  pieces you meant to change are listed, `npm run test:update` rewrites the snapshot; commit it with
  the change. A change to the pools also shows in `ground in marshes` and `stream levels`, and
  may show in `streams` (one ends where its pool is) and `ferns` (none stands in water).
- `npm test` also builds the ground and the trails (`test/trails.js` runs `src/gfx/terrain.js` in Node, with stand-ins for the
  modules that need a browser: a new import there needs one too) and fails where a trail is drawn more than 8 cm off the ground ("no trail floats"),
  or where the ground cuts off a pool whose water still shows by more than a fifth ("no pool has a cut shore").
- New data exported by `src/world.js` has to be added to `pieces` in `test/worldCase.js`; the test says so.
- `npm run race` (`test/race.js`, some 35 seconds) builds the game and plays four whole races in Chrome or Edge without a window, muted: menu, start, foxes, a pause and a reload, the finish on foot, the result, the analysis, the menu again. Run it after a change to `src/main.js`, `src/menu.js`, `src/run.js`,
  `src/review.js` or `index.html`. It presses buttons by real clicks, so one that is covered fails, and so does any error on the page. It does not judge the picture or the sound, sets the player down beside each fox, and does not know the lesson. `-- classic` plays only the races with that in their name.
  With `soft` it does without a graphics card, as on GitHub (a job for each race there, `race` in `ci.yml`): the shaders are built but nothing is drawn in 3D, and it takes three minutes. A script that finds a fox before the race clock has begun (0.05 s after the start) makes a run that is dropped at the next load.
- `npm run check:shaders` checks that the JS and the GLSL wind (below) still give the same numbers, and the clouds too.
- Do not `import()` a source module from the page yourself: after an edit the dev server hands
  out a second copy, and everything it builds (every tree, for one) is then in the scene twice.
- What stands on open land and in marshes (grass, hay, flowers, tussocks, rushes, puddles) is one mesh a square
  and one picture, `meadowPlants` (`src/gfx/textures.js`; tiles by name in `MEADOW_TILES`, each with its own
  random source). A tuft's kind travels in whole fours added to its instance colour (`kindOf` in
  `src/gfx/plants.js`), so a tint must stay below 4. The second card can lie flat and show the plant from above.
  `meadowAt` and `tawnyAt` (`src/gfx/shading.js`) say where it is mown, long, dry or straw-coloured: the ground
  and the tufts both ask them, so that the land looks the same from afar as underfoot. Forest grass keeps `grassTuft`.
- `steadyNoise()` (`src/config.js`) makes a `noise` that remembers its last cell: the same numbers, faster where one question follows another close by. Give each scale one of its own.
  `vegClass` and `marshAt` read their places from rows of numbers (`openPlaces`, `marshPlaces` in `src/world.js`) filled once, when those are made: moving a marsh, the beacon or a clearing later does not reach them.
  The long loops of `src/world.js` and of the ground in `src/gfx/terrain.js` stand in functions of their own because that is faster than as part of the file's own run.
- The motes are strewn with `Math.random`: two loads of one view differ in a few pixels until
  `ardf.life.meshes.motes.material.visible = false`.
- Grass is planted a little in every frame (`plantSquare` is a generator; what is needed at once is
  finished at once, two squares a frame), so call `render()` about 40 times after moving
  the player before judging a screenshot. Hide `#hud` for a clear view (the map, compass,
  crosshair and toast are inside it).
- Shadows fall to the north-west (the sun is low in the south-east); look that way to check them.
  Facing the sun is `player.yaw = 3.79`: that is where the sun shafts and the warm haze show.
- Solid things are drawn from near to far (`ORDER` in `src/gfx/stage.js`, as `renderOrder`): receiver, near trees, far trees, the rest, then sky and
  hills, whose shaders put them at the far end of the depth (`FARTHEST`). The picture does not depend on it, the cost does: give a new
  kind of thing its place there. The ground has a place of its own, after all that stands on it (`ORDER.ground`): among equals three.js goes by the material's number, and the ground's is made early. Drawn before the grass and the undergrowth it costs 2 to 6 % of a frame, 14 % at a pool. Making `sky` and `hills` the first again costs some 5 % of a frame in a wood.
- The near trees (`crowd: true` in `instances()`) are also sorted within their patch, by `needOf()` in `src/gfx/stage.js`: a copy out of view is not drawn,
  one whose shadow is out of view is not drawn into the shadow map (looked at again after 2 m or 4°, with that much to spare). Those that are drawn go from near to far, in rings of 6 m (`RING` in `src/gfx/instancing.js`), first all that cast a shadow:
  leaves behind leaves are then not worked out, 3 to 8 % of a frame in a wood. So `mesh.count` and the order of the copies change as you turn: do not go by an index. (Another order between poles, tall trees and pictures than `ORDER`'s gave nothing.)
- What a wood costs is the pixels of its leaves, those cut away too, and hardly its triangles. So a leaf card is cut close round what is painted on it (`SPRAY_CARDS` and `BOUGH_CUT` in `src/gfx/textures.js`: measure them anew when tiles 1, 5, 7, 12, 13 or 14 are painted otherwise, and let no corner reach out of its tile, or the bark beside it shows as pale chips in the crown).
  `CUT_TO` in `src/gfx/plants.js` is what is left of the tile's square: the order of the cards (`thinLeaves`) and the shade in a crown (`nestle()`) go by the whole one. And a tree's shadow is cast by the first 0.6 of the leaf cards that are drawn (`CASTS`;
  `casts` in the shape's `userData`, which `instances()` sets as the draw range while the shadow map is drawn): that saves up to 5 % in a spruce wood and hardly shows; with 0.4 the wood's floor gets lighter.
- Patches of repeated shapes (`src/gfx/instancing.js`) are taken out of the scene while they are out
  of range, so walking the scene finds only the ones being drawn.
- The trails are one mesh (`src/gfx/terrain.js`, `PIECE`, `REACH`, `STRIDE`): its index holds only the
  pieces within 460 m of the player and is rebuilt every 20 m gone, so jump the player and `render()`
  before judging a far view. Road, path and small path share one material; the kind picks the look.
  The strip lies on the ground as drawn (`drawnAt`) and gets more points only where it would be over 1.8 cm off it (`CLOSE`, `FINER`), asked at the places in `WITHIN`: the quarters of a triangle's sides belong there, or a bank that falls away near a corner is missed.
- A patch is filled when you first come near it, during the race: `set` in `instances()` may draw no
  random numbers and depend on nothing but its item, and what a patch needs at load (a shader, a
  texture) must show in the first patch of its kind, which is filled at once. `cull()` looks at a patch
  again only after you have gone `due` metres, so whether it shows may depend on your place and the level only.
- What casts a shadow is drawn for it only while the shadow can fall in view: `cull()` and
  `updateGrass()` set `castShadow` every frame by `shadowShows(ball)` (`src/gfx/stage.js`), after
  `look()` has taken up where the camera is. Anything new that moves the camera must do so before `look()`.
- To compare two versions pixel by pixel, hold `performance.now` and `requestAnimationFrame` before the
  modules run, give both the same frames, `render()` and `readPixels` at once. A few pixels may differ
  where crossing cards are equally far away: which is drawn first goes by which patch was filled first,
  and by the numbers three.js gives materials and meshes as they are made. If those have changed, give both versions a `setOpaqueSort()` and `setTransparentSort()` that go by `renderOrder`, depth and the shape instead: then not one pixel may differ. The birches' leaves (some 0.1 to 1 % of the pixels) differ between two runs of one version, as the graphics card paints the atlas now one way and now another: make every 2D canvas with `willReadFrequently` for the comparison.
- Streams run in a channel cut by the same code that benches the trails (end of `src/world.js`).
  Each stream point has `bed`, `y` (water level), `under` and `ford`; `world.crossings` lists where
  a stream meets a trail (`pipe` under a road, `slab` drain under a path, `ford` on a small path).
- A drain's mouths (`a`, `b` of a crossing, with the way `out` each faces) stand where the ground as drawn is down on the stream's bed,
  further out than the points marked `under`; one is null where the stream rises right at the trail (2 in some 3500). `npm test` holds
  every mouth against the ground's mesh ("no drain is buried"). Behind a mouth `fill()` in `src/gfx/crossings.js` lays earth over
  the drain, back to the trail or to where the bank covers it: a mesh with the ground's own material and with the looks of the ground's corners near it (found in the scene by its `soil` and `afar`: a new attribute of the ground has to be
  added to `LOOKS` there). It also hides the stream's water, which is drawn up to the trail's bank. `groundAt` knows nothing of it, so there it falls to the stream's bed over the outer half of the trail's bank, by up to 0.6 m in 0.1 m beside a road cut into a steep hillside: a wall in the numbers, a bank in the picture. Where one drain runs under two trails close together no earth is laid between them, and the dug channel shows there as a dry hollow of pale gravel (Classic 241, at 102, -164). Each crossing has a random source of its own.
  As soon as it covers the land it takes the looks of the banks beside it (`covers`), for the ground under it has the pale gravel of a stream's bed up to the trail. What grows on it is `sowed`, which `src/gfx/banks.js` plants.
- A drain costs some 550 to 870 triangles: 290 to 360 in the seven or so bedded stones of each two mouths (`cobble`, 34 faces each before that), 140 to 170 in the wall, 120 in a pipe, 100 to 200 in the earth. `bare()` leaves out the faces that lie in the earth, by the mouth's own height of it: a piece
  moved out of the earth is moved before that. All drains are four meshes, whose index holds those within 200 m (`REACH`, looked at again every 15 m). Where neither the trail nor the banks lie as high as the drain would be, it is built up to a fifth smaller (`low`), or it stands out as a hump.
- The stones along the streams have 33 faces (`lump` in `src/gfx/crossings.js`), those at the drains 34 (`cobble`), both by `stoneOf(rings, grow)`: no underside, and lit as the round form they stand for (`swell`). The corners of `lump` were
  fitted to the stone of 80 faces from above and from the side: evenly spaced ones cut notches into its outline. A change to `swell` or `grow` needs them fitted again. The stepping stones of a ford (`steps`) keep that stone of 80 faces (`full`):
  you stand on them and see their outline against the water, and there are few. They are patches of their own, a draw call or two more where a ford is near.
- The foam's amount is the second number of the `water` attribute (`white` in `src/gfx/terrain.js`): steep places, below a step, below a drain.
- A stream's line is put right only after everything that keeps away from streams has its place ("The streams' lines and ends"
  in `src/world.js`): steps are smoothed and ends cut back from trails. `streamDist` is then the new line and `laidDist` the
  first one, which later planting must ask, or trees move. A first tree that then stands within 1.8 m of the new line is taken away at the very end. One without room for a pool in its marsh is led on to one (`leadOn()`);
  where the marsh has no level place for it at all (a steep one, or one shut in by a trail and a fence: 2 of 600 Classic courses on the 1600 m map) it ends before the last trail it crosses, or runs on out of the marsh to level land.
- A stream that comes to another is led into it by `joinUp()` (beside `leadOn()`): in a bend to a point clear of trails, then up to four points along the other's own line, where the drawn water fades out.
  It takes the way that shares most of them without turning more than some 40° from one point to the next; fewer are left where the two meet in the other's pool, often head-on (the pool's own water lies under both ends there), or where the other bends sharply. From `stream.joint` on its points are copies of
  those of `stream.into` (`on`), with the same `bed` and `y`; `stream.keep` is the last point of the other that must stay: whatever cuts a stream shorter (a pool, `leadOn()`, `joinUp()` itself) has to ask it, or the points that
  one shares have no level (NaN). Only where such a stream finds no place for its pool at all, because another joins it right at its end and a trail runs just beyond (Foxoring 88), does the other give up shared points, down to `stream.met`, where the two meet (end of `leadOn()`). So of two streams that come to each other the lower one is led on first (`joinInTurn()`). A stream is dug (`dig()`) after the one it joins, and neither its bed nor its water rises on the way. `npm test` holds every end and every level against this
  ("streams end in water", "water runs down"); `npm run streams [-- <courses a format, 300>]` counts the ends over many courses and names the odd ones (some 2 minutes).
- Along every stream, and round every pool, the ground is measured as drawn ("room for the water" in `src/world.js`), and where it is less than 8 cm (`BRIM`) above a stream's water, or 6 cm (`POOL_BRIM`) above a pool's, the water is let down: the bed that holds it up is cut deeper from there on,
  or the pool lies lower (`setLevels()` works a stream's heights out again). Beside a stream that is asked 2.1, 2.5 and 3 m from its middle, at each point and half-way to the next; round a pool in 48 directions, of the highest ground from the furthest line of its shore to a metre beyond: only that keeps water in,
  and the rim itself may lie a little lower between the points of the ground's net. Two pools whose hollows meet are let down to one level at most, not further; hardly any do (`LAND` in "Marsh pools": a random pool keeps its hollow 1 m from
  those before it, or is made smaller, or left out), for round a pool let down far the ground's net comes up through the water well inside its ellipse, and what is drawn of it is smaller. Where a stream has nothing beside it but its own channel, the land without the channel tells first (`SAG`), for `groundAt` is dear: without that a world takes some 8 % longer to make.
  A channel gets deeper by it and never wider. `npm test` asks for 5 cm and 3 cm ("no water over its bank", `lowestBanks()` in `test/streams.js`; near the joins too "no water over its bank at a join", `banksAtJoins()`; only two of its courses have one). Between two channels just above a join `groundAt` has a ridge too thin to be drawn:
  `midstream()` keeps plants off it.
- Boulders that overlap are moved apart after everything is planted ("Boulders apart" in `src/world.js`); `obstacles` holds the same boulders in the same order.
- Low branches keep out of boulders by `branchRoom(tree, r)` (`src/world.js`): how far beyond a boulder's `r` a trunk has to stand. A tree of the stands that is nearer is not planted; for a first tree
  the boulder is moved instead (end of "Boulders apart"), up to 5 m, or stays where there is no place; one that was moved in among trees of the stands and finds none is left out. Its numbers were measured from the shapes in `src/gfx/plants.js`, and which kinds have low branches is `LOW_BRANCHES` beside it: change them with those.
- A building is moved off trails last (after the trees), counting a trail's whole width; a dead-end path that still runs into one is cut short.
- Buildings with `walls` in `BUILDINGS` (hayrack, church, tower, bee house, ruin) block you only there: boxes in the building's own frame, which `BUILD` in `src/gfx/props.js` is drawn to. Change both together: between 0.3 and 1.85 m nothing drawn may stand more than 0.3 m outside a box,
  or your eyes go into it (so the tower has no crossed braces on its lowest storey). `inBlock()` first asks a table of 16 m squares (`byBlock`): a footprint that is added or moved goes through `noteBlock()`, or you walk through it.
- A double hayrack is a barn changed at the very end of the planting ("Hayracks" in `src/world.js`), so that all else stays where it was. Nine in ten try, and it stays a barn where it would stand in a trail or a fence (82 % are hayracks in Sprint, 64 % in Foxoring, one of Classic's two).
- Church, tower, bee houses and ruins are the landmarks: `landmarks` of them (`FORMATS`; 2 in Sprint, 6 in Classic, 3 in Foxoring, none in the lesson), in `cabins` after the first `CFG.cabinCount`, from a source of their own, set when all else has its place. They keep so far from boulders that may still be moved
  (`restless`; near a stream every tree counts as one with low branches, for its kind is not settled yet), stream ends, marshes, stands, fences and foxes (`isShut`, `isFree`) that only trees and ferns give way: whatever is placed or moved after them has to be kept away from there too. `shun` makes their trails go round all that.
  After a change to any of it compare some 60 seeds a format with the version before: only ground, trails (added ones, and a hayrack's last steps), vegetation, trees, ferns, cabins and footprints may differ. The clearings of church and tower come to `openPlaces` by `openUp()`, which has room for two. In `src/twoMetres.js` the landmarks stand last in `things`, for a thing's place there says where it shines.
- Church and tower are there to be seen from afar, over trees of some 18 m. Of the open land and trails 150 to 350 m away the tower's top (25 m) shows on some 21 %, with 19 m on 10 to 13 %; the church (17 m) on 6 to 10 %, and a clearing of 40 m instead of 20 gives it only 3 to 5 more. (By lines of sight past rough crowns, 24 courses a format.)
- No tree stands in a ruin (`inRuin()`), and the net of the quickest way has no place in one: a search from inside goes out by a gap (`walled()` in `src/quickest.js`). The runner of `npm run stamina -- foxoring` goes blindly from a fox to his next line and stays in a ruin's corner on seed 18: 39 of 40 in time is no fault of the course.
- The ruin and the tower have the symbols 523 and 524 of ISOM 2017-2 (`ruinMark()`, `towerMark()` in `src/map.js`, sized by `MM`); the church is its `walls` filled as one path, or seams show.
- For the larger buildings `src/gfx/props.js` has parts of any outline: `sheet()` (a flat piece of roof or wall by its corners), `wallsRound()`, `cut()` (a board with holes), `arch()`, `bow()` (a curved timber), and `k.board()` for lying timbers, so that the grain runs along them. `k.frame(…, under, true)` says that the ridge over a part runs from front to back
  (`ENDWISE`); `OPEN` is for parts with no eaves over them. `hiveFronts()` and `rubbleMap()` (`src/gfx/textures.js`) are painted only where the course has a bee house or a ruin. How dark the ground is beside the parts of a hayrack, tower or ruin is `LIGHT` in `src/gfx/contact.js`.
- The strip of stream water (`src/gfx/terrain.js`) is drawn narrower than the channel: its edge is measured
  against the ground as drawn (`drawnAt`, whose cells are 1.25 m wide), or the ground would cut it off in a
  zigzag. Where you get your feet wet (`waterAt`) does not follow from it. The pebbles seen through the water
  are painted by the water's own shader, and so is the bed of a pool. Water has no `dress()`: it reads the canopy map itself. The fourth number of its `water` attribute
  (`stillness()`) calms a stream over its last metres before a pool, its own or that of the stream it joins, so that the two meet without a line. At the inside of a sharp bend the strip is cut short where it would fold over itself:
  a face turned over shows as a white splinter.
- Plants of the banks (`src/gfx/banks.js`) grow in clumps, thick inside bends and on flat banks, none on steep ones. They are laid a 60 m square a frame as you come near, like the forest floor.
- Streams and pools share one shader (`src/gfx/landMaterials.js`); the uniform `uRuns` picks the look. So both have to have the same settings: neither has a `side`, the strip of a stream is wound to face up, and its ripples have a `normalScale` below 0, or they would lie the other way round.
- Water mirrors without a second drawing of the scene: `mirrored()` (`src/gfx/landMaterials.js`) follows the mirrored line of sight over a picture of
  how high the land and its crowns stand (`skyline`, made at load from `trees` and, near water, the thicket's brush: a new height or crown width in
  `src/gfx/plants.js` belongs there too), and where nothing is in the way it takes the sky's own colour, `skyAt()` in `SKY_GLSL` (`src/gfx/stage.js`), which
  the sky is drawn with. A change to the sky so shows in the water by itself. Tufts, rushes, stones and buildings have no mirror image. The numbers are `MIRROR`, `RIPPLES`
  and `GLITTER` beside it, and `mirror` in `src/gfx/quality.js`. The share of the mirror is worked into the water's alpha: a pool's shore is where `surface` runs out.
- Marsh pools are hollows in the same pass (`world.pools`: an ellipse and a water `level` each;
  `poolAt(x, z)`). They draw from a random source of their own, so adding or changing them
  moves nothing else a seed gives but what is named at `npm test` above. A pool's level is 4 cm under the lowest land round it at first, and may be let down once the streams are dug ("room for the water", above). A stream that ends in a marsh runs into one (`stream.pool`).
  A fence that meets one is cut back from its water at the very end of `src/world.js` (planting asks where the fences first ran), so a change to the pools may show in the fences too.
- A pool's water (`src/gfx/terrain.js`, "Marsh pools") ends inside the ground as drawn, as a stream's does: in 96 directions it is measured how far out `drawnAt` comes up through the level, `inside()` lays a smooth line under all of that (`rim`), and the water thins out over the last 15 cm before it (`BRINK`)
  or over its last 5 cm of depth, whichever comes first. So the shore you see is never the edge of the ground's triangles, which are straight, 1.25 m long and cut through nearly every pool's; it lies some 0.2 m inside them, and 0.3 m inside `poolAt()`, which is where your feet get wet. At the mouth of a stream the line is narrower than the channel; the stream's own strip lies over the gap.
- No tree hangs into a trail, or between the tapes of a corridor, from 0.3 to 2.4 m above the ground there and 0.2 m to either side ("Trails clear of branches", the last step of `src/world.js`; the first planting and the stands ask only for 1.6 m from a trunk to a trail's edge).
  A tree that would is moved to the nearest place that is as good as its own, where it stays of its kind: some 90 a course in Sprint and 510 in Classic, by 0.25 m in the middle, for a tree's shape goes by its place and a step often gives it one with a high crown. Those stay as near as they were, so no bare strip shows and crowns
  close over the trail. One without such a place is left out (1 to 2 in Sprint, 5 to 8 in Classic, of 140 000). It comes last, so of a course only `trees` hangs on it; boulders have their places by then, and a moved tree keeps clear of them by `branchRoom()`. It takes some 90 ms at load in Classic.
  Before it, 23 trees a course in Sprint and 131 in Classic hung in, four in five of them spruces (the shapes `open` and `old` have boughs down to the ground), the rest mostly hazels; half reached past the trail's middle. Brush and saplings beside a trail reach in by some 0.1 m, 0.4 at the most: left as it is.
- Which shape a tree takes and how it stands (`shapeOf()`, `stanceOf()`: size, girth, lean) is in `src/woods.js` too, for the world asks it as the picture does. `GROWTH` there has a row of numbers for each shape, `low`: how far it reaches from its stem at the heights `LOW_UP`. Change a shape and `npm test` says what its row is now
  ("low branches as measured"); it also holds the trees as drawn against the trails ("no branch in a trail": `test/branches.js` runs `src/gfx/plants.js` in Node as far as its trees are planted; a new import there that shapes are built by has to be added to `real()`).
- Which kind of tree grows where is `src/woods.js`, and nothing else says so: `speciesOf(tree)`, handed on by `src/world.js` (whose `branchRoom()` asks it) and `src/gfx/plants.js`. It goes by the place alone, not by the tree's colours, so whoever has only a place (`{ x, z }`: the litter, falling leaves, seedlings) gets the very kind
  that stands there. How poor the ground is and how high it lies give a place its wood (`WOODS`), and a noise the kinds in it, in groups. Height is the share of the course's land that lies lower, not metres. How many there are of each is `WANTED`, the shares of Slovenia's forests; `npm run kinds` tables wanted and reached, within 0.6 of a hundred for each kind
  over 30 Sprint and 30 Classic courses. From course to course they differ, in Sprint above all: beech 15 to 45, spruce 20 to 49. After a change to `WOODS`, to the lines between the woods, or to the land's heights run it again. A new kind also needs its line in `SPECIES` (`src/gfx/plants.js`) and in `GROWTH` (`src/woods.js`), in `TILES` (`src/gfx/floor.js`), in `BROADLEAF` (`src/gfx/life.js`) or `CONIFERS`, and in `LETTER` of `test/kinds.js`.
  `speciesOf` asks where the streams run, so it may only be asked once their lines are final (after "trail benches"): asked sooner, the answer may not be the kind that is drawn. `npm test` holds that ("a tree stays of its kind").
  `litterAt(x, z)` is what the ground is coloured by: 1 leaves, 0 needles, -1 pine needles. It follows the same lines, so change it with them. All of it costs some 25 ms more at load in Classic than the simpler rule before it.
- The forest is planted twice in `src/world.js`: the first trees draw from `rng` (leave them, all else hangs on it), and at the end of the file
  come the stands (`standAt`, `CFG.stands`): tall trees and thin poles (`pole: true`, dense where `standAt` is high; `pole: false` for the tall
  ones), from a source of their own, so changing them moves only `trees` at `npm test`. All block you, and leave 0.4 m to spare between trunks.
  Poles have five cheap shapes (`pole` in `src/gfx/plants.js`), turn into pictures at 64 m (`POLES`; 32 m at the lower levels), and are not drawn past
  about 330 m, or past 118 m at `medium` and 78 m at `low`. `speciesOf` gives a pole its species, `shapeOf` calls it `pole` and names the shape: `poleShape` lets a 40 m patch
  have only one of spruce and larch, and one of beech and birch, by the wood at its middle (`reigning()`), which keeps the draw calls down. Oak, hornbeam, maple, ash and chestnut poles have the beech's shape. `stanceOf()` stretches and leans each one its own way. A pole's cost is the area
  of its leaf cards: keep it.
- The tree shapes (`src/gfx/plants.js`) are about 10.5 m tall; `tall` in `GROWTH` (`src/woods.js`, 1.1 to 1.6) makes them some 18 m in the wood, so an area in the wood is that of the shape times `tall`². Trees block you as before: the trunks' radii in `src/world.js` know nothing of it.
  A shape is wood (`tube()`: a stem that bends and tapers) and cards of leaves of eight triangles at most, each with the outline of what is painted on it, for sky on a card costs as much as leaves.
  Broadleaves grow from a skeleton: a trunk (`bole()`), limbs, and leaves only as round heads that run into one another (`heads()`, `billows()`, `carried()`). Conifers are whorls of boughs (`needleTree()`).
- Judge a tree at 8, 30, 60, 110 and 135 m, and past its change-over, not only near by: most trees you see are far. The first new conifers were fine at 16 m and bare poles from 40 m on, for flat boughs show nothing from the side. What closes a crown to eyes beside it are the twigs that hang across under the boughs (`drape()`)
  and before the trunk (`inside()`). Wanted, seen from the side at the coarseness of the change-over: 0.8 or more of the inner 70 % of a spruce's or fir's crown filled, the trunk showing over at most 0.15 of its height in it.
  Look at crowns against the sky, too, for ruler-straight edges: they are folds of a card seen from the side. So a conifer's card is never folded along its wood where both halves can fall on one side, and a leaf card (`puff()`) is nearly flat: `dome` at most 0.25
  (with 0.4 to 0.7 the beeches had them all over: Classic 336359053, at 22, 375, `yaw` 2.5).
- Hornbeam, maple, ash and chestnut have two shapes each, a broad one and one for the crowd. Which one goes by the patch (`byPatch` in `GROWTH`), not by the tree, so that a kind among others costs one draw call a patch and not two; at the forest's edge it is always the broad one.
  What tells them apart from afar is the crown (`billows()` with `flat` under 1 lays a maple's leaves in layers; an ash has small tufts with sky between them, and by `sparse` in its `userData` keeps more of its cards at the lower levels), from near by the stem: `tube()` and `bole()` take `twist` (radians a metre, bark and all: the chestnut) and
  `flutes` (ridges and clefts: the hornbeam), with a ring every `rings` metres and four sides to a ridge, or the ridges are not seen. Without them a tube is what it always was, to the last bit.
- The outlines of the cards are in `src/gfx/textures.js` (`KITE`, `GABLE`, `CLUMP`, `BOUGHS`, `BOUGH_CUT`, `DEAD_TWIG` for the needles and boughs, `SPRAYS`, `SPRAY_CARDS` for the leaves): the painting has to end inside them and the cards go by them, so change both together. Needles have to hold as a mass where they start from the wood, and part only towards
  their tips: thin ones all over fall under the cut in the coarser copies, and the bough is gone from afar.
- A card seen edge-on is gone all at once (`faces < 0.25` in `dress()`, and in `pictureMaterial` for the far pictures: keep the two alike). Dimmed little by little, as other leaves still are, it fell under the cut the sooner the coarser the copy of the atlas, and far conifers lost most of their boughs.
  Bark is left out of that, or whoever looks up along a trunk sees through it.
- What a shape keeps at the lower levels (`leaves` in `src/gfx/quality.js`) `thinLeaves()` decides: a conifer's cards come in the order of their rank (the builder says it; `kept` in `geo.userData` turns the level's share into the shape's own), a broadleaf's biggest third first, so that every limb has some, and its three topmost always.
  Dead branches always stay.
- Far trees are pictures of the real tree shapes (`takePictures` in
  `src/gfx/plants.js`): change a shape or an atlas tile and its far version follows.
  Each is taken from 8 sides over half a turn, 12 for pines, poles and the forked beech, which differ most from side to side; from behind it is the same one the other way round. A tree is one card that turns to you about its own stem (`FACE`)
  and has the picture of the side you see; over `NEXT` of the way between two sides the one goes over into the other. At five heights the card is only as wide as the shape is there (`widths()`, `ROWS`), which saves 2 to 4 % of a frame. The card bends with the wind as the shape does (`leaning()` in `src/gfx/shading.js`). It must have a `normal`, though `ROUND` does not read it: without one three.js lights the card flat.
- The pictures are taken with the leaves of the quality level, and again when that changes, or the height of the view by a quarter: at `high` the leaves' edges are cut sharp, so a shape has fewer the farther off it is, and its picture has them as they are at the change-over (`cutAfar` in `src/gfx/stage.js`).
  How thin a card is drawn goes in steps of the antialiasing's samples, quarters with four (`volume: 'card'` in `dress()`): any other alpha makes the graphics card lay a chequered pattern over far trees. To compare the two
  versions, stand inside the change-over band, where both are in the scene, and set each material's `uFade` by hand.
  A shape and its picture share 0.8 or more of their form (what both fill, by what either does, softened to half a metre) and a shape's pictures fill 0.85 to 1.06 of what it fills, at every level. (Compare them at the level's own distance, `fade` times `reach`: farther off the soft leaves of `medium` and `low` have thinned out, and the picture seems to fill up to twice as much.) Two crossed cards with one picture each, as it was, shared 0.43 to 0.87 and filled up to twice as much: trees changed their shape as you came near.
  They are one texture, 2560 x 2180 (28 MiB) on a course with few shapes and 2560 x 2920 (38 MiB) with every one. Nothing that asks WebGL for a setting may be used to take them (three.js's `copyTextureToTexture` does): the page would wait 50 ms for the answer while it loads.
- The forest's trees change over at 138 m at `high`, thickets at 115 m, poles at 64 m (`fade` in `src/gfx/plants.js`), nearer at the lower levels by `reach` in `src/gfx/quality.js`: 84, 68 and 32 m at `medium`, 80, 68 and 32 m at `low`. The band may not begin nearer than half a patch's diagonal (71, 57 and 28 m),
  or pictures would stand beside you. At `high` 7 m of the forest's distance are some 3 % of a frame in a beech wood; what you see of them is a tree's shadow on a meadow, which goes with the shape.
- Shape and picture change over in the same steps of the antialiasing's samples (`patch` in `dress()`): first the picture comes in, then the shape goes,
  each tree in its own stretch of the band (`TURNS`). Do not leave out pixels by a pattern there: a patch goes by the distance to its middle,
  so at `low` trees 20 m from you are in the band, and the pattern shows as a dotted screen. The shape's shadow comes and goes with it (`fadingShadow` with a `patch`).
  Having each shadow all there by the middle of its tree's turn halves the brightening on the way through the band, but shifts shadows on the ground as near as 50 m: left out.
- All else that fades out by distance (`fadeOut` in `dress()` without a `patch`: undergrowth, brush, ferns, plants of the banks, branches, litter, cones) goes
  in the same steps, each copy by its own distance and in its own stretch of the band; `fadeOut` turns `alphaToCoverage` on by itself. With fewer than four samples a pixel
  the copy shrinks to nothing instead (to see it: `antialias: false` in `src/gfx/stage.js` for a moment), so a shader that moves its points by itself must do so in proportion to `transformed`,
  as `src/gfx/banks.js` does. Only shadows still leave out points by a pattern (`fadingShadow`): the shadow map has no samples, and its softening hides it.
  To test a fade with the camera still, move its `uFade.value.x` (`ardf.stage.renderer.properties.get(material).uniforms`) by half a metre at a time.
- Leaves part at the camera: `part` in `dress()` (`src/gfx/shading.js`) thins a material out from about 1.6 m
  of the eye and has it gone by 0.5 m, in pieces a few pixels wide at any distance (`part: true` for tree
  leaves, sparing bark; `part: 'all'`, from 0.95 m to 0.45 m, for the thicket brush).
  Grass and other tufts follow the slope at their foot (up to a slope of 1.2), the brush only up to `BRUSH_SLOPE`: on steeper ground a bush stands deeper instead.
- A fox may stand in a thicket, whose brush is taller than its flag (`src/gfx/brush.js`): none grows within 3 m (`BARE`), and it is kept below the line of sight up to 10 m and as tall as ever from 14 m on (5 and 8 m in Foxoring, where the ear has to find the place).
  Only the look changes: it is a thicket to your feet all the same. Brush is drawn within some 45 m only, so a flag further off would show through a thicket and be covered as you came closer: `updateMarks()` in `src/gfx/props.js` does not draw it (nor the case and the signs; the antenna stays)
  while `behindBrush()` finds 4 m of undrawn brush in the line from your eyes. Ask `brushHeight()` for how tall brush is. To test: seed 728571600, Classic, fox 2 at 270, -593.
- The tree atlas has 16 tiles in four rows (`ATLAS_ROWS` in `src/gfx/stage.js`): which tile a place of it belongs to says `tileAt(u, v)`, and which are bark `BARK_TILES`; do not work either out anew. Another row costs some 5 MiB. Between two builds up to some 170 pixels at the rims of a tile's leaves may differ though its painting did not change: that is the rasterising, not a fault.
- Each tile of the tree atlas (`src/gfx/textures.js`) but birch bark draws from a random source of
  its own. The `skip()` calls stand for what the old tiles drew from the common one: leave them, or
  every texture painted after the atlas changes.
- Bark is never cut out, though it shares the atlas and the shader with the leaves (`WHOLE_BARK` in `src/gfx/stage.js`, for the shapes and their pictures): the coarser copies of the atlas used from some 50 m on have the see-through tiles beside it mixed in, and trunks had a gap at
  every join of their bark. Which tile a triangle has, its corners say (`vTile`), not the place in the texture: a pixel at a triangle's edge may look beyond the tile. All corners of a triangle must lie in one tile, and a new tile of bark belongs in `BARK_TILES` there: a tile of leaves in it comes out as solid boxes from 80 m on.
- Two paintings are read back while loading, `forestSoil` and the leaves in `trailSurface`: `src/gfx/soil.js` paints them in a worker (`soilWorker.js`, inside the one file of the build) while the course is set, and on the page where there is no worker. They may import nothing that touches the page
  (so `mulberry32` is in `src/random.js`). Their canvases are made with `willReadFrequently`, and turning that on or off for any canvas may change its pixels. So does leaving shapes that lie
  off the canvas out of a path they share with others (tried on `forestSoil`): compare hashes of the pixels.
- The wind is `gustAt(x, z, t)` in `src/gfx/shading.js`, once in JS and once in GLSL with the same
  numbers: change both (`npm run check:shaders` compares them). In a shader, `windIn(instanceMatrix)` is its direction for a turned copy.
- The forest floor's litter (`src/gfx/floor.js`) is laid square by square as you come near, one square
  a layer a frame, and dropped when you are 60 m out of its reach (`drop` in `instancing.js`; the plants
  of the banks likewise); `render()` some 40 times after a jump, as for the grass. What lies
  where follows the trees: `speciesOf`, and `litterAt` for the colour of the ground (both `src/woods.js`).
- The soil itself, within 26 m, is `forestSoil` (`src/gfx/textures.js`: needles in one half, leaves in the other,
  2 m a repeat), laid by the ground's shader where the mesh's `soil` attribute says so (`src/gfx/terrain.js`; four bytes: how much, all of it in
  forest and thicket and most in a marsh, how much of it is leaves, how near a stream, one spare). It runs down to the last half metre of a stream's bank,
  which is wet earth. On a slope over 0.3 it is laid along the slope, not from above, and from about 0.5 bare earth shows through it.
  From 47 m on the ground takes a second colour, `afar` (woods by their undergrowth, meadows as dark as their grass),
  and the land outside the map (`beyond`) is mottled like crowns and sinks into the colour under the horizon
  (`landAfar`, `landBeyond`): judge a change to the ground's colours from both near and far.
- Far meadows have a grain of their own where you see them face-on, across a valley (`faceOn` in `landAfar`); seen along the ground they keep the old, coarser tufts.
- `window.ardf.life` (`src/gfx/life.js`) moves the leaves, butterflies and birds on without waiting:
  `life.step(seconds)`, then `render()`; `life.counts` says what is alive, `life.meshes` hides a kind.
  Midges and wind run on the wall clock in the shaders: replace `performance.now` in the page to
  hold it still or set it.
- `life` also has the splashes (`drops`, `rings`) and the motes in the sunbeams. A splash comes when
  `S.stepDist` starts over: hold W in `ardf.keys`, then `update(1 / 60)` and `life.step(1 / 60)` in
  turn. How many there are goes by `splash` and `motes` in `src/gfx/quality.js`. Look for motes in a wood, facing the sun.
- The clouds' shade on the land is in every lit material by way of three.js's own light chunks
  (`src/gfx/stage.js`, "clouds"), not in `dress()`. The sky and the shade use one GLSL function;
  `skyCloud` in JS must bend the sky as the sky shader does (`npm run check:shaders`). An unlit
  material gets no shade by itself. `ardf.stage.clouds.shade = 0` and `render()` turns it off, to compare.
- How dark the shade is, is set by `shadeLight` in `src/gfx/stage.js` (more is lighter; `ardf.stage.shadeLight.value = 0` and
  `render()` shows the shade without it). The end of `dress()` adds that much sky light, and dulls the greens, only where
  the sun is kept off: in a wood in full, in the open a tenth. Water and the receiver do not take part.
- Nooks (less light where things meet): `ardf.finish.nooks` is one live knob for all of it (1 as made, 0 the view without; turning it colours the crowns and takes the far trees' pictures again, some 2 ms). The deepest nook loses `DEPTH` of the sky's light and
  `SUN_DEPTH` of the sun's (`src/gfx/nooks.js`; `DIM` is the GLSL, for `dress()` and `shelter()` alike). On the ground and what is low on it, it comes from a map of what stands within 60 m, painted again every 8 m: a tight spot round each thing and a wide faint one (`WIDE`, `FAINT`);
  anything new that stands on the ground is told to it with `standing(list, how)`. `WOOD` is the map's mean in a wood, taken off again under trees, so that nothing is left at the map's edge and no ring shows: after a change to the spots measure it again (0.2 to 0.43 in five woods).
  Trunk feet are in `dress()` (`closed` for a shape's own nooks, `UNDERSIDE` for rocks and logs, `small` for tufts, which ask both maps at their corners only), stream channels and brush in the ground's `soil.w`, walls, eaves and porch in `shelter()` (`src/gfx/props.js`; a new building needs its line in `ROOFED`),
  crowns in the shapes' colours (`nestle()`, `CROWN_DEEP`, `CROWN_OPEN` in `src/gfx/plants.js`), so the far pictures have them too.
- Leaves let the sun through (`through` in `dress()`): seen against the sun they glow, by `leafLight` in `src/gfx/shading.js` (`ardf.plants.leafLight.value = 0` and `render()` shows the
  view without it), from the light three.js has just worked out, so shadows and clouds hold for it. Each kind has a share; in the tree atlas each tile has one (`TILE_THROUGH`, bark 0): a new tile needs its own.
  How much is worked out in the vertex shader. The far pictures have shares of their own (next bullet).
- A far picture is made as bright as its shape by five numbers a shape (`FOREST.like`, `THICKET.like`, `POLES.like` in `src/gfx/plants.js`: red, green, blue, the share of the sun its leaves let through, how far it faces you).
  There is a set for each quality level (`alike` in `src/gfx/quality.js`), as the shapes have fewer leaves and other shadows there; they are in one uniform a material, `uLike`, two rows a picture, which a change of level fills anew. A shape in both forest and thicket has two pictures. The arrays are `MOST` long on every course, or the shaders would differ from course to course.
  `MOST` is 40, and with every shape on the course 38 are taken: nothing warns when there are more, the far trees beyond it are only drawn wrong. So a shape more, or one of the forest's kinds in the thickets too, may need it raised.
  Change a crown, its light, its occlusion, `CASTS`, or the `leaves`, `shadow` or `reach` of a level, and measure that shape again: stand so that the middle of a real tree's patch (the change-over and the shadows go by it, not by the tree) is 5 m inside the band's near end, where all shadows are in, `render()` once, hold the
  shadow map (`shadowMap.autoUpdate = false`), hide all else, and draw the tree alone as shape and as picture (`uFade` by hand), over black and over white, which gives its mean colour without the background. Do it facing the sun, across it and away, with some
  thirty trees a shape, on both formats, and take the middle: with eight, where they happen to stand is worth 10 levels against the sun; poles stand in clumps, so take them on six courses. Try the numbers on courses they were not made from. (Towards the sun and away from it the shadow map reaches the middle of the band at `high` and `medium`: 138 m of ground are 61 m of its square. How a picture has its neighbours' shade, and what holds beyond the square, is in the next two bullets: turn `shaded` for that, not these.) Turning the first four numbers and the fifth a little at a time gives the slopes to solve for; two rounds are enough. Hold the clouds off (`clouds.shade = 0`).
  The numbers there are now come from 450 to 570 trees a broadleaf shape on 14 courses (poles 800 on 18), some 90 a conifer on eight (poles twelve), and 250 to 280 a shape of hornbeam, maple, ash and chestnut on 14: eight courses are too few, poles above all differ from one to the next.
  On two seeds they were not made from (1234 and 77, some 140 trees a shape) the four kinds are 1 to 3.5 levels of 255 off in their worst colour and 6 at most (ash at `medium`). The others were made in the woods before `src/woods.js` and measured again in those of now, 150 to 330 trees a shape on 10 to 18 courses (poles 350 to 660):
  1.5 to 3 levels off and 5 at most, poles at `low` 4.5 and 6. Only the umbrella pine was over 5; it was solved anew (`high` and `medium`) and is 2.5 off since. A single course may be 10 off, or 18 for poles at `low`, too bright on some and too dark on others, so do not solve finer, and judge no shape by one or two courses. What a change of a shape does is best measured on the same trees before and after it.
  The share of the sun let through may be less than 0: a crown whose bright side you do not see.
- A shape takes its neighbours' shadows, a picture takes none: so each picture has two numbers of its own (`sunOn()` in `src/gfx/plants.js`, 0 to 1), how much sun the tall trees sunward of it leave to its crown, and is darker or brighter than the usual picture
  by that, as far as the shadow square reaches: `lets.y` with all of those trees, `lets.z` with those only that are shapes when it changes over as you come towards the sun, for a picture throws no shade. It is worked out for a patch when you
  come within 215 m of it (`shadeNear()`, a millisecond a frame, some 15 to 23 ms in all after a jump): `render()` some 40 times after one.
- At `high` the shadows fade out from 155 to 190 m of ground towards the sun (from 0.8 of their square on), and a patch of the forest is 100 m wide: so in the far third of each the trees change over where a shape has little shade or none, not even its own. So a picture's leaves have to let through
  some 0.6 more there, which on a broadleaf against the sun is worth 25 to 38 levels of 255. `FOREST.shaded` and its like (five numbers a level) say what sun is the usual, how much it counts for the light on a picture and for what comes through, and what is added beyond the square, for both. They were solved with the five numbers of `like` left as they are, on 6 or 8 courses a level, and tried on 13 others.
  The usual tree is 4 to 5 levels off in its worst colour facing the sun, one in ten more than 9 to 11, the worst of 1000 some 21 at `high` and 35 at the lower levels; across the sun, aslant to it and away from it less. Poles are worse (7 to 11, 18 to 28, the worst 38 to 60), broadleaved ones that stand free above all: the pictures of all poles share these numbers.
  A better estimate of the neighbours' shade is not worth making: with rays through the real leaves of the neighbours the forest's trees come out less than one level better.
- A uniform that all materials share goes through `THREE.UniformsUtils.clone`, which `stage.js` wraps:
  three.js would otherwise give each material a copy of its own.
- Haze and mist replace three.js's fog shader chunks for every material (`src/gfx/stage.js`), and
  the canvas keeps an alpha channel that `src/gfx/finish.js` reads and then fills in.
- Low stamina shows in both modes, and only from `CFG.lowStamina` (0.35) down: all of it follows `tiredness()` (`src/state.js`, 0 to 1, from `S.stamina` alone, so nothing jumps where `S.exhausted` ends; it rises fast at first, 0.67 at a stamina of 0.2). The picture gets darker edges that swell and ease with `S.breathPhase`,
  and paler colours (`EDGES`, `PULSE`, `PALE` in `src/gfx/finish.js`, in the last draw; `TIRED` is the GLSL); at `low` only the edges, which `seal` takes off the picture by its blending, without a copy; the receiver heaves further (`HEAVE` in `src/gfx/receiverModel.js`); the bar is amber, and red while exhausted.
  It has to be seen past the HUD: a first version, with 0.33, 0.18 and 0.2 and dark in the corners alone, where the plates lie, was barely noticeable to the owner. So the dark takes in the sides too. No blur, no movement of the camera, no red picture.
  With none left and the lungs empty the corners keep 0.28 of their light, the sides 0.5, the top 0.75 (lungs full 0.61, 0.73, 0.87), and the middle all of it, out to a quarter of the width from it. That must stay so, for a fox's mark has to be found there: 10 m away, in the middle and half-way to the side, a Sprint stand keeps 0.87 to 0.95
  of its contrast against what is behind it and a Foxoring stake 0.80 to 0.93, in brightness alone 0.92 to 1. What it loses is the colour (`PALE`).
  To look at it: test mode off (it holds the stamina at 1), set `ardf.S.stamina`, `S.breath` and `S.breathPhase` (0.25 lungs full, 0.75 empty) and `render()`; `ardf.finish.tired = 0` is the picture without it.
  In a pause it stands still. After the finish `rest()` (`src/body.js`, called by `frame()`) gives the stamina back as standing does, so that the picture behind the result is clear again after some 5 s.
- The HUD (`src/hud.js`, styles in `index.html`) writes to the page only when a value has changed: use
  its `text()` and `style()` helpers. It is sized in em from the window, but stops at 11.5 px (its small writing, `--small`, at 11) down to about 770 x 575. `updateHud` runs in `update()`;
  the compass and map are drawn by `frame()`, so after stepping call `ardf.drawCompass()` and
  `ardf.drawMap()` before a screenshot. The pane may hold back CSS fades and `resize` while hidden.
- The keys for the first minutes are listed in a race (`#keysHint`) until H puts the list away; all of them are in the Keys pane, where a new key belongs. H, or the settings, shows or hides it for good
  (`foxhunt:keys` in localStorage); the first lesson begins without it, and H there stores nothing.
- The menu is a page of its own (`MENU` in `src/config.js`), as the lesson is: any address without `play=1`, but for a saved run on its course, or a waiting run where it names no seed. Its seed, format, band and mode are only what is chosen there (`ASKED`), and no course is made: behind it stands `FORMATS.menu`, 240 m
  across with a `margin` of 130 m round it (250 m in a race), without foxes, seen from `MENU_VIEW`. `MENU_SEED` and that view were chosen by eye: after a change to the land or to that format look again, at 2560x1080 and 1024x1100 too. The camera stands still, `eyes` metres above the ground (low, or a stake of 0.7 m would be small); receiver, tapes and gates are left out, so 43 shaders are built and not 53 to 55.
  Before you stands fox 1 of the chosen format and band. `MENU_FOXES` (`src/config.js`) has a place for each of the four, chosen by eye; all are made at load, `sayChoice()` says which one shows (`showMenuFox()` in `src/gfx/props.js`; on a course's page it does nothing). The meadow is trodden down there (`fromMenuFox()` in `src/gfx/plants.js`).
  Where they stand and how they are turned hangs on the ground (the case must neither float nor sink) and on 800x600 with both notes up, where nothing of them may be hidden: look there again after a change, and at the wire, which goes up between the header's words.
  `world.foxes` is empty there and the start, beacon and finish stand for nothing: ask `MENU` before going by them. `npm test` has no case for it, as the rules of a course do not fit.
- Start (`takeCourse()` in `src/menu.js`) opens the course's page, the same address with `play=1`. After loading comes the ready screen (`data-screen="ready"`): the map, the course's numbers, and "Start the clock", which begins the race. No page may start sound or take the mouse by itself, so that click is needed.
  "Start this course again" leads to that screen, "New course" on the result, and R, to the menu with a new number and the same choice. On the menu Random and R only put a number in the field. "Back to the menu" on the ready screen keeps the number. In a pause (`backToMenu()` in `src/main.js`) it saves the run and takes a new number, for with
  its own the address would open the run again: the menu then has the way back to it (`#waiting`). It asks only where the run cannot be saved. A page the browser's Back shows as it was left gives way to a run saved since by another page (`giveWay()` in `src/run.js`).
  The mode is chosen in the menu, and in a pause; the ready screen only names it. `ardf.begin()` on the menu opens the course's page; there it starts the race, as ever.
- The menus are `#overlay` in `index.html`, driven by `src/menu.js`; `src/main.js` holds what their
  buttons do to the race. `#overlay[data-screen]` is `loading`, `menu`, `ready`, `paused`, `finished`, `failed` or `touch`; before a race `S.state` is `menu` on either page (`HOME_SCREEN` is the screen for it). `.onMenu`, `.onReady` (the lesson's too), `.onPaused`, `.onFinished`,
  `.onBand` (menu and paused, which have the band), `.onHome` (menu and ready), `.onEither` (menu, ready and paused) and `.onAny` (all but loading, failed and touch) mark what belongs to which. On the menu and in a pause it is a grid of four rows: `#top` (heading, tabs, languages) on the picture, the place of the panes, `#notes` (`#waiting`, `.testNote`), and `#sheet`, the band along the bottom, `--slip` high.
  One `.pane` at a time hangs from the tabs: `guide`, `keyTable`, `legend`, `settings` (`[data-pane=…]` opens it, Esc closes it); it scrolls where it is too long, and never covers the band. Ready and result fill the window: map or pane at the left, `#top` and `#sheet` in one column at the right
  (`showScreen()` puts the tabs, `#menuNav`, where they are seen, so that Tab goes in that order).
- All colours of the menus are variables at the top of their styles (`#overlay` in `index.html`): solid dark grey without a tint (the owner wants no green in it), off-white writing, and one accent, the HUD's yellow, for the main button of a screen, what is chosen, the open tab and the focus. Red only ends a run or warns, fox colours are only for foxes, and
  the only light thing is a real map on its paper, with its purple. The owner turned down paper and purple for the menus. No see-through plates, corners of 2 px at the most, writing at 4.5:1 or more.
- Nothing on the band may move when a choice is made: what is said of each choice (`.says`) lies in one cell of the grid, all of them at once and only the chosen one visible, so the longest holds the room. The band's part (`#bandCell`) is hidden but for Classic, and keeps its place. The main button (`.main`) has one place and size, in the menu and in a pause. A new text there has to fit in both languages at 800x600.
  The length and time limit it gives for each format are rough numbers over 60 courses: count again if a format changes.
- While a menu is up the HUD is hidden, all but its messages; one that is only about the running race
  (`showToast(text, true)`) goes too. `ardf.begin(mode)` starts or resumes a race
  without clicking (on the result screen it goes to the menu with a new number instead); by hand it is `[data-start]`, `[data-new]`, `[data-again]`, `[data-leave]`.
- A click on a format or a band only sets `pick` (`src/menu.js`), and `sayChoice()` puts all on the menu and in its panes that goes by it right, from `FORMATS` alone (the classes on `body` behind `.only2`, `.onlyFoxoring` … too). `wanted()` is the course asked for (field, format, band); with nonsense in the field Start says so and stays.
  The choice is written into the address as it is made (`rememberChoice()`), so Back, the first lesson and another language keep it. Whatever new the menu shows of a format belongs in `sayChoice()`. A line that shows in one format only must take no row of its own, or the buttons jump.
  To see where a button leads without loading: `navigation.addEventListener('navigate', e => e.preventDefault())`.
- Leaving the page pauses a running race: on `blur` of the window, and when the tab turns hidden. Only the
  event counts, not how the page is when it loads, so a pane that is hidden or unfocused all along runs on. A pane
  that had the focus (a `computer` click gives it) or was on screen can lose it half-way: then
  `ardf.S.state` is `paused` and `ardf.S.left` is true (false for a pause by Esc), and the race clock
  stands still. `ardf.begin(ardf.S.mode)` goes on. So does Esc on the pause screen, with no pane open and once the sound has been started
  on this page: Esc is no click to a browser, so it may not start the sound, and the mouse is not asked for (`begin(mode, false)`).
- What a run counts as (`S.assisted`, `S.tested`) is marked only while `S.state` is `running`, or on Resume. T in a
  pause or on the menu presses the other mode button, and does nothing where those are not shown. In a running run the first T
  from Simulation to Arcade asks, as R does (below); not where the run counts so already. Test mode has no key (the owner wanted none): it is switched in the settings only, so never while a race runs.
- Messages the running race gives by itself: the time limit (`tellLimit` in `src/hud.js`, worked out from the run's time, so nothing is saved),
  what is asked at the finish (`tellFinish`; that foxes are missing is said in Arcade only), a tape pushed against (`tellHeld`), what tires you and why you only walk (`tellTired`: a sprint below `CFG.lowStamina`, and `S.exhausted`; once a browser each, never in test mode, and only when no other message is up), and "Click to look around" (`tellLook`, all in `src/main.js`), which stands as long as the mouse is
  not held: under automation that is always. `standToast()` is for such a standing message; any other covers it for its time.
- Remembered in localStorage (`stored` / `keep` in `src/config.js`), all under `foxhunt:`: `quality`, `resolution` (only once chosen), `auto`, `volume`,
  `mouse` (times `CFG.mouseSens`), `receiver`, `pitch`, `bob` (only once chosen), `keys`, `test`, `guide` (`seen` once a race or the lesson has been
  started; until then First lesson is the menu's main button, with a line for newcomers: `suggestLesson()`), `tired` and `spent` (`told` once `tellTired()` has said it), `run` (below), and `<format>:<seed>:<mode>` for a best run. The browser
  keeps them between test runs: clear what you changed, `foxhunt:test` above all.
- The run in progress is saved as `foxhunt:run` (`src/run.js`): on a pause, when a fox is found, on `pagehide`, when the
  picture is lost, and every 5 s of a race. A page that opens the same seed and format, with `play=1` or without, comes up `paused` in it, in the saved mode
  whatever the address says; `S.raceStart` is then minus the time run, until the first `begin()` starts the sound. It goes at the
  finish, with a new course (R) and with "Start this course again" in a pause; an address without a seed opens the
  course of the waiting run (`waitingCourse()` in `src/config.js`), and the menu, or another course's ready screen, offers the way back to it (`#waiting`) until a run started there takes its place. What a run gains that the player would miss has to be
  added to `save()`, `sound()` and `restore()`, and `VERSION` counted up. `ardf.run` has `save()`, `saved()` and `clear()` (which
  also stops the saving until the next `begin()`). A run also has `mark` (`COURSE_MARK` in `src/run.js`): a number made from where the foxes, the beacon, the finish and the trails are. Where the seed gives another course now than when the run was saved (the land or the format was changed),
  it is dropped at load and the page comes up as without it; a best run has the mark too, and one with another or none is passed over and written over by the next. So such a change needs no new `VERSION`. Clear `foxhunt:run` after tests, or the next page starts in that run.
- What would end a run or change what it counts as asks first (`src/ask.js`; its texts are in `QUESTIONS`), and yes is never the same key or click again. In a race (R, T) that is a prompt, `#askRace`:
  Enter is yes; Esc is no and does not pause; a key that does something else (`ACTS`) is no and does its own work; moving, turning, listening and volume leave it standing; the same key asks anew; after 8 s (`LAPSE`) it is a no.
  With the mouse held Esc reaches the page as the mouse's release (`pointerlockchange` in `src/main.js`), which drops the question and leaves the mouse free, with "Click to look around".
  In a pause (R, `[data-again]`, and where the run cannot be saved `[data-leave]` and `[data-lesson]` in How to play) it is `#askMenu`, a modal `<dialog>` in the middle of the picture, over the band, never under the mouse that asked: two buttons, the focus on the one for no, Esc is no, Enter is yes.
  Only where a button was pressed by the keyboard, or after Tab, does Enter press the button with the focus: a second Enter must not confirm. `element.click()` in a script counts as the keyboard. Nothing else hears a key while it is up.
  A pause, the finish, `begin()` and a lost picture take a question away (`dropQuestion()`). Where no run is on, R is immediate; on the screen for a lost picture it reloads the page.
- The page starts at `src/boot.js`, which imports the game in five parts with a pause after each, so that the
  loading screen can be drawn. What draws from `rng` must stay in the order in which `src/main.js` would
  run it anyway (`world.js`, then `terrain.js`): it is shared, and drawing from it in another order gives other colours. The rest may be moved. The textures and the stage come first, before the world: the card then paints and builds while
  the course is set (in Firefox they are painted only after the plants and `ahead.js`). So `src/gfx/stage.js` knows nothing of the land; `setLand()` tells it, from `src/gfx/contact.js`.
  The build is one file all the same (`codeSplitting: false`), and the dev server asks for all modules at once.
- `src/fail.js` has the screen for a browser without WebGL 2, for an error while loading and for a lost
  picture. To see them: make `getContext` return null before the modules run; throw in a module;
  `ardf.stage.renderer.forceContextLoss()`. A lost picture is not taken back, only reloaded.
- Pointer lock does not engage under automation; mouse-look cannot be tested that way.
- Test mode (`?test=1`, or the settings; no key): endless stamina, a 14 m/s sprint, and every fox and the quickest way
  (from where you are through the foxes still to find) shown on the map; such a run is not saved as a best. It is remembered, so switch it off when done
  (that also takes `test=1` out of the address).
- The band is `bandName` (`80m`, `2m`) and `VHF` in `src/config.js`: `band=2m` in the address, fixed for a page, as the format is. A run saved on
  the page's own course decides it over the address; a saved run without `band` is on 80 m, so `VERSION` was not counted up for it (it is 4 since the run has the course's mark, and older ones are dropped). Bests on 2 m have `:2m` at the end of their key, those on 80 m the keys
  they always had. The course does not depend on it. Mark what the page shows on one band only `.only80` or `.only2`. The lesson is always on 80 m, and so are Sprint and Foxoring
  (`bandFor()`: IARU part B, 14.1, has only Classic on 2 m too): `band=2m` does nothing there, and the menu shows the bands only while Classic is chosen (one chosen before is kept for then). A run saved on 2 m in Sprint, from before that, is dropped at load (`sound()` in
  `src/run.js`), and a best of that time (`sprint:<seed>:<mode>:2m`) stays in the storage and is never shown.
- How strong a transmitter is on 80 m is `refDistance` (100; Sprint has 50 in `FORMATS`, the beacon too, for a quarter of Classic's power, 6 dB: IARU S6.1), and Sprint's `startGain` of 6 dB makes up for it at the start. Foxoring's foxes have `weak` instead.
- 2 m was checked against published sources: `docs/two-metres.md` lists them, and says which numbers of `CFG.vhf` come from one and which are guesses. Keep it true.
- 2 m is `src/twoMetres.js`: `arrivals(k, x, z)` gives the paths of transmitter `k` (5 is the beacon) at a place, the direct one, those off up to `mirrors`
  slopes (`findMirrors`, once a transmitter) and those off what stands within some tens of metres (`addNear`, kind `near`: edges of woods, buildings, fences; a noise of the place says which shine); `heardAt()` is what the beam makes of them. All of it follows from the place alone. The dear part, what the
  land takes off each path, is worked out at the corners of a 6 m net and read between them. `prepare()` finds the slopes after the first picture.
  What hills, forest and distance take is in `src/vhfPath.js`, for `src/world.js` asks it too: in Classic a fox (and the finish, for the beacon) is only put where it is clearly heard at the start on 2 m with the attenuator out (IARU 27.3; `heardFrom()`, `clear`, `spare`), whichever band the page is on.
  So a change to `power`, `fall`, `hillShadow`, `forestLoss`, `forestMost` or `gain` moves transmitters on some Classic courses, on 80 m too (`npm run test:update`). `npm test` holds the rule ("heard at the start on 2 m").
  Its numbers are `CFG.vhf`: `hillShadow`, `reflect` and `nearEdge` say most about how often a bearing lies. `thins()` is the loss with distance, `distanceFor()` its inverse.
- `npm run bearings` (`test/bearings.js`, no pass or fail) tables the errors of bearings and sends a runner round by ear: the table is for Classic, the runner goes on both bands in Classic and on 80 m in Sprint, which has no 2 m (as Foxoring, which is not in it); `-- 20 table hillShadow=1,reflect=0.5` tries other
  numbers in seconds. Wanted (made up: no source says how often a bearing lies): true within 15° on two thirds to three quarters of the land, over 30° off on a sixth, and the runner needs about twice as long as on 80 m, and is in time on half.
  With the drawn-out heights (courses 1 to 20) it is a little easier than that: within 15° on 78 %, over 30° on 14 %, in time on 13 of 20 (27 of the first 40), and 1.8 times as long as on 80 m. In Sprint on 80 m he is in time on 20 of 20.
  He does not know a jumping bearing from a steady one, as a person would.
  Run it after a change to the land too.
- With test mode on, the map on 2 m shows the paths at your place (`drawPaths` in `src/map.js`; white off a slope, orange off something close by), and `ardf.paths()` gives them in either case (none on 80 m).
- The pitch tone of 2 m (`S.pitch`, `foxhunt:pitch`; switched in the settings only, the owner wanted no key for it; off at first) is one oscillator, `S.audio.pitch`, that follows the carrier after the attenuator: `pitchHz`, `pitchDb`,
  `pitchLoud`. While it is on the Morse tone goes down to `pitchDuck`; the two peaks must stay under 1 together, the loudest the tone is on 80 m.
- The sound of 2 m is five more numbers of `CFG.vhf`, to tune by ear. The hiss goes by the carrier after the attenuator (`beamLevel()` in `src/receiver.js`), which is on for a fox's whole turn, so it must
  not move with the Morse, nor in Classic's gap. To measure, keep `?mute=1` and connect `ardf.S.audio.noiseGain`, the fox gains and `rxBus` to an `AudioWorkletNode` without outputs; stand still and set `ardf.S.gainDb`:
  - `hiss`: how loud with no carrier (`gainDb = -300`; to hear it, the attenuator all the way in). 0.22 is -27 dB RMS, 20 dB under a fox at full signal; keep it 12 dB under.
  - `hissHalf`: the carrier that halves it. The carrier is `Math.atanh(ardf.receiverLevel().level)`; to hear it, take the attenuator out step by step while a fox sends.
  - `hissBand`: its colour, middle (Hz) and Q. A wider band (smaller Q) is also louder: measure `hiss` again.
  - `harmonics`: second and third of the tone, as parts of the fundamental, built into the buffers when the sound starts (`wave` in `src/audio.js`, the peak kept at 1). Measure in one key-down at the fox's own pitch (`pitches()`, some 10 Hz off 700 at most) and at twice and three times that.
- 80 m must stay as it is: to check, import `src/receiver.js` and an older copy of `src` in Node (`location` and `localStorage` as in `test/bearings.js`), give both the same
  `player`, `S.gainDb`, `sense`, `rxAngle`, `channel` and `raceStart`, and compare `receiverLevel()` bit by bit.
- Only the band's own receivers are built: rod and loop on 80 m, `beam` on 2 m, which has no whip, sense buttons or arrow. `?rx=` and V choose nothing there; F, G and the mouse buttons do nothing.
  `S.gainDb` runs from -75 to 45 there in steps of 5 (`VHF_GAIN` in `src/config.js`), and the HUD shows it as an attenuator of 120 dB (`gainMax` is 0 dB). A run begins at 35.
- `?rx=rod|loop` picks the receiver model (a look only; V swaps it in game, and the choice is remembered).
- The receiver model (`src/gfx/receiverModel.js`) shows what the player has set (gain, sense, foxes or beacon)
  and nothing of the signal, in either mode: Simulation has only ears. Its bob and lag are for the eye:
  `moveReceiver(dt)`, called in `update()`, reads the state and writes none of it. Keep the sideways turn
  (`LAG.yaw`, 1.5°) small, or it would seem to point where the null is not.
- The view bob is `moveEyes(dt)` in `src/scene.js`, called in `update()` and only read in `arrange()`: the camera's height, and nothing else of it, goes 1.1 (walk), 1.8 (run) and 2.2 cm (sprint) each way (`BOB`) about 1.7 m, the same on all ground.
  It and the receiver go by one stride, `strideNow()` in `src/body.js`, from the metres (`S.stepDist`) that sound the footsteps; how long a step is, is `GAIT_STRIDE` in `src/config.js`. It must not take `S.bobAmp`, which has the lurch of rough ground, and must not grow with `tiredness()`.
  What tips over at a threshold of height must not follow it: `updateMarks()` is asked before it is added. The shadow square may (it goes by whole texels), and so may the rest of what reads `camera.position`: it moves less than running does.
  Standing, the height is ground + 1.7 to the last digit, some 0.4 s of `update()` after a stop; `ardf.S.bob = false` takes it out at once. On unless the system asks for reduced motion (`initialBob`); a choice in the settings wins.
- All that is printed, painted or worn on a receiver is one picture, `receiverSkin()` at the end of
  `src/gfx/textures.js`, laid out by `SKIN`. Both use one shader, which also works out the receiver's shadow on
  itself from plain shapes (`shades` in `rod` and `loop`: change them with the body). It is drawn in front of
  everything by its depth, so nothing in the world can cut into it, or cover it.
- `?quality=auto|high|medium|low` sets how much the picture may cost (`src/gfx/quality.js`; the row
  "Graphics" in the settings, and the choice is remembered, so say `&quality=high` when comparing views).
  `high` is the full picture. Lower levels have a smaller shadow square, thinner grass
  that reaches less far, and simple trees, undergrowth and ferns sooner; `low` has no glow, sun shafts
  or grading. The brush in a thicket is an obstacle and stays whole. No level changes the number of pixels.
- That is `?resolution=full|reduced|half`, the row under it: `full` unless the player, or Auto as its last steps, lowers it (say `&resolution=full` too when comparing). The canvas always has the screen's own pixels (`resize()` in `src/gfx/stage.js`; three.js's pixel ratio stays 1, so its sizes are device pixels), also where a CSS
  pixel is no whole number of them. With `reduced` the world is drawn into the canvas's lower left corner, `drawn` pixels (`stage.js`): 0.67 of the screen's a side, 1.4 million at the most (`SIDE`, `MOST` in `src/gfx/quality.js`); with `half` 0.5 a side, and that limit smaller by as much, 0.78 million. `settings.reduced` is true for both, `settings.resolution` says which.
  `src/gfx/finish.js` copies the corner and enlarges it in the last draw (`LARGER`, in `developLarger`, or `enlarge` where there is no glow or grading). What asks how large the picture is, asks `drawn`, not the canvas or `getDrawingBufferSize()`. Do not draw the world into a render target instead: every shader would be built again for it.
- To judge the enlarging, hold the clock, draw one view at `full` and at `reduced` at the same level, and compare: against plain bilinear stretching the error is 2 to 9 % less, and the edges have 0.78 of their full strength, not 0.57.
- Whether edges are smoothed (`antialias` in `src/gfx/stage.js`) is fixed when the page loads: `quality.smooth` says so, and `?smooth=0|1` sets it for a test, without being remembered. Without it `SAMPLES` is 1: a leaf's pixel is there or not, shape and picture of a tree change over at once (the picture first), and what fades out by distance shrinks.
  Another place for the cut than the half (0.6 to 0.75, for all or for bark alone) was further from the smoothed picture on 11 views. What is thinner than a pixel breaks up or goes: at half the pixels of 1920 x 1080 the wire of every fox, far poles, and from some 15 m a Foxoring stake; at 10 m that stake is whole, on 1366 x 768 too. Shader text for four samples must not change for any of this.
- At `medium` and `low` the cut edges of leaves, grass and ferns are drawn soft where they are finer than a pixel (`calm` in `src/gfx/quality.js`, `uCalm` at the end of `dress()`; 0 at `high`, which draws as it would without it).
  With `reduced` and `half` it is at least 0.75 at every level, `high` too. Cut sharp, thin blades come out as whole pixels or not at all, which is grain, the worse the bigger the pixels. The picture's alpha is then the share of a pixel's samples, in quarters,
  and its colour is made lighter again by what black the smaller copies of a texture (mipmaps) have mixed in from between the leaves. Soft edges hide less of what is behind them, so they cost some 8 %.
  To judge grain, compare with the same level drawn with 16 times the pixels and averaged down, at 1920 x 1080, and look at what changes when `player.yaw` turns by 0.0006.
- The lower levels also pay for the stands with fewer trees far off (`thin`: `mesh.count` of a far patch, whose copies are sorted for it;
  one that comes in does so in quarters over 8 m, `GROW`, in the shader of the far pictures) and fewer leaf cards on the near ones (`leaves`: the draw range of the shape, whose triangles
  `thinLeaves` in `src/gfx/plants.js` puts in order before anything is drawn with them). Trees block you, so all are drawn up to `full` metres: 46 at `low`, 60 at `medium`. Both are as low as they go: fewer far trees at `low` than a quarter leave
  holes in a wood seen across a meadow (for 2.5 % of a frame), fewer than 0.45 of the cards open the crowns, birches first (1 to 4 %).
- `window.ardf.quality`: `level`, `mode`, `settings`, `set(mode)`, `resolution` (what is drawn now; setting it is the player's choice), `chosen` (that choice, or null), `smooth` and `smoothNext` (this page's edges, the next page's),
  and `feed(ms, hidden)`, which takes the
  time of one race frame: call it with made-up times to drive the automatic mode. That mode goes down
  a step after 3 s under 40 frames a second (plus 2 s it ignores at the start and after a change), and
  tries the next step up after 45 s of full speed, each step once only. The steps are the three levels, and below them `low` with the reduced
  resolution (`low-reduced`) and with half the pixels a side (`low-half`), but only while `chosen` is null: a choice holds, in every mode, and only clearing `foxhunt:resolution` takes it back. If the last step is slow too, it
  goes to the highest one that was as fast (a 30 Hz cap, a slow processor) and takes that for full speed.
  Where it settled is `foxhunt:auto` (`medium`, `low-reduced`, or `high 33.3` with the ms a frame took), and the next
  page starts there: clear it after driving `feed`. `quality.set('auto')` starts again from `high`.
- If `low-half` is too slow and no step above was as fast, `foxhunt:auto` becomes `low-plain`: this page goes on, the next one is `low-half` without smoothed edges. (A page that began at `low-half` times `low-reduced` first, or a 30 Hz cap would cost it the smoothing.) A plain page never changes its step and holds nothing.
  After 45 s of full speed on it `low-half once` is remembered: the next page tries smoothing again, and if that is over 20 ms a frame, `low-plain once` is for good. `once` goes when a page has run at full speed at `low-reduced` or higher, and with any choice in the settings, which also brings smoothing back from the next page on.
  `low-plain` counts only in mode auto with no resolution chosen. A `held` time beside `low-reduced` is not taken up at load: it may be from before there was a `low-half`.
  `test/quality.js` (in `npm test`) plays made-up computers through page after page, each page a worker: a new rule belongs there, and what the settings say of it in `showPicture()` (`src/menu.js`).
- A level or the resolution may change nothing that needs a new shader (`warmFinish()` asks for all the finishing passes at load), and `follow(fn)` is how a module hears of a
  change. For a material that dissolves with distance, `reach` in `dress()` shrinks the fade and the
  range `instances()` draws it in together.
- `gl.finish()` does not wait for the GPU here: time it with `EXT_disjoint_timer_query_webgl2`.
  The graphics card slows its clock when it has little to do, and waits for the processor: times then differ by a factor of two. Before each query draw
  some 18 ms of something fixed and heavy in the same context, time that too, and take only samples in which it took as long as ever: then runs agree within 1 or 2 %.
  If something else uses the card at the same time, whatever disturbs a sample adds to it: take 80 or more in turn, and compare the fastest tenth. Change versions every dozen frames at one view, and have the old one in it twice: how far it is from itself is the error (under 2 %; whole rounds a version were 20 % apart).
- The first lesson (`src/lesson.js`, steps and texts in `steps`) is a page of its own, `?lesson=1&mute=1`, always on 80 m and in Arcade (`setMode()` lets nothing else through). Its course is `FORMATS.lesson`: 500 m across, three foxes, Classic's turns of a minute with
  the long tones; no address and no button gives it to a race. `LESSON_SEED` has the reasons for it beside it: choose anew when the land or that format changes. `npm test` holds the course as the case `lesson`.
  One fox is on air all the time (`S.onlyFox`, null in a real run), call after call, until it is found. Then `S.audio.takeTurns(LEFT)` puts it some `LEFT` seconds before the end of its turn, in step with the calls already running, and returns the
  new `S.raceStart`: do not set that by hand, the sound would stay behind. The step after it asks for a bearing on fox `next` (`pickNext()`: the next one in turn), and goes on to the one after when a turn passes without a line, so that no wait is longer than a minute.
  To test without waiting, put a clock of your own in place of the audio's (`Object.defineProperty(ardf.S.audio.ctx, 'currentTime', { get: () => t })`), hold `requestAnimationFrame`, and move `t` on by 1/60 with each `ardf.update(1 / 60)`. Drive it like a run (`ardf.keys`, key events, `ardf.update`) and read
  `#lessonStep`, `#lessonSays`, `#lessonCount`. It must leave `foxhunt:run` and the bests alone; `seed`, `mode` and `course` in its address are the course it goes
  back to. Mark what a menu shows only there `.inLesson`, only elsewhere `.notLesson`.
- Each fox and the beacon has a pitch of its own, a little off `toneHz`, fixed for a course: `CFG.toneSpread` (0 for none) and `pitches()` in `src/audio.js`.
- Foxoring is the third format of a race (`course=foxoring`; `RACES` in `src/config.js` lists them, and where this file says "both formats" it means the two others). Its numbers, each with its source or marked as a guess, stand in `FORMATS.foxoring`: 8 foxes,
  1200 m, `slotSeconds` 0 (nobody takes turns), always on 80 m (`bandFor()`), `circle`, `weak`, `startGain`, `toneSpread`. Code that differs asks `CFG.weak` or `CFG.circle`, not the name.
  All foxes send, call after call: `receiverLevel()` gives `levels`, one a fox, which add up to `level` (under 1, as the audio stage saturates on their sum), and `updateSound()` opens every gate by them. `fieldOf(d)` is a fox's strength.
  `activeFox()` is the nearest one there, with `heard`: strong enough at the gain as it is, whichever way you look. Arcade's on-air line and the colour of a bearing go by it; with none heard Space draws nothing.
- The circles are `world.circles` (empty in the other formats), in the order of the foxes, from a random source of their own. They are part of the map's base in both modes and give nothing away, so `mapShows()` need not know them; their numbers are left out on the result map, where
  each fox has its own. Mark what the page shows in Foxoring only `.onlyFoxoring`, elsewhere only `.notFoxoring`. The number keys go to `LAST_KEY` (8 there), written into every `.lastKey`. Colours and call signs beyond five are guesses: see `FOX_COLORS`.
  How a fox is marked is `marker` in `FORMATS`, drawn in "controls" of `src/gfx/props.js` (`controls(marker, vhf)`, which asks neither `FORMAT` nor `VHF`, for the menu has all four kinds), where the rules stand by number: a flag (none given: Classic, the lesson, and every beacon), `stand` (Sprint: red and white stripes, no flag),
  `stake` (Foxoring: a small box with 30 cm of antenna and a stake 0.7 m high with two registering devices, one of them red, to be seen from some 10 m and not from 30; found within `FORMAT.punchRadius`, 1.2 m, where the others have 2.5). On 2 m the wire is a turnstile on a mast, 2.5 m up as `SENDER` in `src/twoMetres.js` has it. Words that differ in Sprint: `.onlySprint`, `.notSprint`.
  Round each stake is the code number (MO on the beacon) and the band, all from one small canvas (`plates()`), in both modes. In Foxoring the signs, the second device and the thin stake are chosen so that the whole changes no more pixels at 30 m than the single device did
  (hide the group and count: about 39 in a meadow, 22 in a wood, at 1080p): measure again after a change. Sprint's ground wires (`radials()`, 80 m only) lie on `wireGround` of `src/gfx/terrain.js`, the drawn ground's height round each antenna.
  To test: walk the player to `ardf.world.circles[i]` in small steps. `npm run stamina -- foxoring` sends a runner from circle to circle who looks for the fox in each: he needs about 56 % of the limit (25 of 45 minutes), 65 % at the most on 30 courses.
- In Sprint every fox sends three whole calls in its 12 s, one every 4 s, the first 0.25 s into its turn: a loop that runs all the time, with the gate opened by `activeFox()`. MO5 has just room for three (at `CFG.wpm` 12 it and
  the 7 units of a word's gap are 4.0 s): a longer call or a slower speed would leave some foxes with two calls and gaps of nearly 3 s, as foxes 4 and 5 once had.
- In Classic a fox begins and ends its minute with a long tone: the two lengths, and the silence before the next fox, are `longTone` in `FORMATS` (`src/config.js`), and `slotKeyer()` in `src/audio.js` lays out
  each minute (tone, whole calls, tone) one ahead, by the audio clock from the start of the run, for the fox whose minute it is: moving `S.raceStart` by hand there leaves the sound behind (in Sprint it does not).
  To check the signal without sound, keep `?mute=1` and connect `ardf.S.audio.foxGains[i]` (before the muted `master`) to an `AudioWorkletNode` without outputs that notes when the tone starts and stops.
- The breath is `src/breath.js`: a loop of soft noise through three resonances, a dip at 800 Hz and a lowpass, all made once; `step(effort, dt)`, called by `updateSound()` with `S.breath`, moves them and returns `S.breathPhase`, whose sine is how full the lungs are (0.25 is the turn, 0.75 the rest).
  `THROAT`, `DIP`, `TOP`, `flowIn` and `flowOut` are fitted to recordings of real people (named at the top of the file), less the treble that does not reach one's own ears: two tones of the mouth near 570 and 1050 Hz with a dip between them; the in-breath soft, up to 3000 Hz, swelling and fading; the out-breath low, there at once and dying away; a pause before it and after it.
  Do not turn those by feel. What the owner heard in others: "something in his mouth" (first resonance at 340 Hz, narrow high ones at 1100 and 2500, a fluttering layer), "sawing wood" (both halves alike, bright, no pause), "white noise, harsh" (fitted by thirds of an octave, so without the dip, and with all the treble of a microphone before the mouth).
  This one is the owner's choice: the steady run (an effort of 0.23) is "perfect". Beside it a version whose exhausted part was 6 dB quieter, no brighter than the run and with longer pauses (0e8f080) was tried and not kept.
  By ear go `LOUD` and `LOUDER` (how much a sprint is louder than a run), `IN_LOUD`, `RATE`, `REST`, `TURN` and `VARY`. Add nothing even (a voice). Keep its energy in 600 to 850 Hz, where the foxes' tones are, under that of the plain hiss before it (da3caab): it is 0.5 dB under at a run (0.23) and 4.5 dB at full effort.
- `src/breath.js` imports nothing, so it can be judged without a sound: in a page `makeBreath(ctx, ctx.destination)` with an `OfflineAudioContext`, `step()` once and then at every 1/60 s in `ctx.suspend(t).then(() => { step(effort, 1 / 60); ctx.resume(); })`, then `startRendering()`: 40 s take half a second.
- `src/analytics.js` adds Umami's script with the first picture, if the build had `VITE_ANALYTICS_URL` and
  `VITE_ANALYTICS_ID` (both are in `.env.production`, which is in the repo: neither is a secret); `track(name, data)` sends an event, and does nothing without the script. It is off on the dev server, at a
  local address, and on a page opened with `?mute=1` or `?test=1`: tests must keep `?mute=1`, on the live site above all, or they count as visits.
- The program for Windows (`desktop/`, README "As a program for Windows") is Electron round the normal build: what is in `dist/` is the game there too. It has its own `package.json`, so that the site's `npm ci` fetches no Electron; the version is the root's alone, handed on by `electron-builder.config.js`.
  Install in it with `cd desktop`, never by `npm install --prefix desktop` from the root: that makes the whole repository a dependency of it, and the program twice as large.
  The page is at `app://foxhunt/` there: `APP` in `src/config.js`, `.onlyApp` for what only shows there (so far Quit, on the menu). There is no preload script: `window.close()` is enough. `POLICY` in `desktop/main.js` lets a page load nothing from the network, and `wanted()` grants the mouse lock and no other permission: a new thing that needs either fails only there.
  On `/ardf/` its console names Umami's script as blocked: that is meant.
- To test it: `npm run desktop`, or `desktop/out/win-unpacked/Fox Hunt.exe` after `npm run desktop:build`, always with `--mute-audio` and a `--user-data-dir` of your own, or it plays in the owner's saves. Drive it with `--remote-debugging-port=9333`. Keys sent that way (`Input.dispatchKeyEvent`) reach the page only:
  F11, and Esc letting the mouse go, need a real key, or `WM_KEYDOWN` posted to the window. One started as `Fox-Hunt-Portable-….exe` runs in a process of its own beneath it.
- Languages: English is the source and stays where it is; the English text itself is the key in `src/lang/sl.js` (one file a language, found by itself; that file's top has the words of the sport and their sources).
  In code every text goes through `tr('Fox {n} found', { n })` (`src/i18n.js`), written out in the call; numbers in it get the language's decimal sign, others go through `num()`. `{n:fox|foxes}` is chosen by `n`: two forms in English, four in Slovenian
  (1, 2, 3 and 4, the rest). In `index.html` an element with text has `data-t`: its whole inside, tags too, is the key; `title` and `aria-label` are taken by themselves. What is seen before the JS file has come is `data-t="early"` (or `early('…')` there), put into the page by
  `earlyWords` in `vite.config.js`: a dictionary edited while the dev server runs shows there only after a restart. `npm test` (`test/words.js`) names each text without an entry, each entry nobody asks for, other values or tags than in the English, and unmarked words in `index.html`.
- Which language is decided in the head of `index.html`, for as long as the page is there: `?lang=sl|en`, else `foxhunt:lang`, else the browser's. The settings and "EN SL" on the menu store it and load the page again (a run comes back paused). To test: `&lang=sl`, which stays in the address, and stores nothing.
  Look at both 1366x768 and 800x600: Slovenian is longer. `keys` in a dictionary says which printed keys go by their letter (Z and − are elsewhere on a Slovenian keyboard). The player is never "he" or "she". The compass's letters are one entry, `N NE E SE S SW W NW`.
  The receiver's print, Morse calls and `ardf.laps` are the same in every language. `public/sl/ardf/index.html` is the Slovenian page about the sport: change it with the English one.
- For search engines: the head of `index.html` has the title, the description (also in the Open Graph and Twitter tags and in the JSON-LD: change all together) and the canonical address `https://ardf.jkob.cc/`, which holds for every
  address parameter, the lesson's too. A new parameter that shows a page of its own words would need another. `public/` is copied to the site's root: `robots.txt`, `sitemap.xml`, icons (all drawn from `favicon.svg`), `site.webmanifest`, and `ardf/index.html`,
  the page "What is ARDF?": static, no code of the game, with Umami's tag written out (address and id as in `.env.production`; it counts on `ardf.jkob.cc` only). A new public page goes into `sitemap.xml` with a canonical of its own, and a changed one gets a new `lastmod`.
  What it says the game simplifies must stay true. The dev server serves it at `/ardf/` too (`publicPages` in `vite.config.js`: a folder of `public/` with an `index.html`; without it the link only loaded the game again). The menu's link to it is `#about`; the phone's screen and `<noscript>` have one too.
- A phone or a tablet without a mouse gets a screen of its own (`#overlay[data-screen=touch]`, `askForComputer()` in `src/fail.js`) before
  any part of the game runs. `onlyTouch()` in `src/boot.js` decides, by the pointers and the size of the screen. To see it: `resize_window`
  preset `mobile` in the Browser pane, then reload. "Open it anyway" (`#openAnyway`) gets past it, and holds for the tab
  (`foxhunt:anyway` in sessionStorage: remove it to be asked again). Only on that screen is Umami's script added without a picture.
- A fixed course for comparisons: `?seed=336359053&course=sprint&mode=arcade&mute=1&play=1`. Places on it (x, z, worked out from the
  world's data; they move when the terrain or the trails do):
  - Sprint: meadow 70, 110 · beech wood 200, 360 and -370, -190 · fir with beech -180, 90 · spruce wood 180, -220 · pine wood -70, 100 · larch among spruce -110, 170 · oak wood 290, 340 · chestnut 350, 350 · ash near a stream 270, 230 · thicket -170, -190 · pools at a stream's end -368, 271 and 305, 188 ·
    marshes those two, 322, -218 and 334, 314 · highest point 88 m at -200, 70 (in the wood) · open top -320, 40 · meadow under a high slope 70, 10 · lodge -324, 24 · hills -94, 34 and 157, 84 ·
    drain under a path 131, -34 · fords 222, 211 and 86, -36. For a pipe under a road take Classic. Hayrack 283, -321 · bee house 66, -7 · ruin -206, -44 (for a church and a tower take seed 2024: -100, 0 and 240, 120).
  - Classic: meadow under a high slope -720, 40 · beech wood -760, 360 · fir -260, -460 · spruce wood -540, 580 · pine wood -80, 280 and -630, 550 · larch -750, 520 · oak wood 620, 440 · hornbeam -300, -810 · chestnut 720, 470 · maple 720, -640 · ash 780, 80 · birch 80, -330 · highest point 108 m at -250, 70 (in the wood, on a hill) ·
    open slope high up -530, 470 · open hill 22, 375 · lowest ground 820, 220 (in the wood) · a stream's end in a pool -495, 167 · road across a very steep slope -598, 168 · small path across one 707, -35 ·
    drains under a path -686, -368 and -197, 557 · pipes under a road -291, -81 and 238, 151 · fords -250, 322 and 130, 140. Hayrack -301, -707 · church -760, -200 · tower -280, 120 · bee houses -51, -378 and 79, -235 · ruins 494, 652 and -92, 433.
- The land's forms are added up in `heightAt()` (`src/world.js`), and how high each is, is a number in `CFG`: `landRise` (the whole map),
  `valleyDepth` (valleys some 400 m apart, along where a slow noise passes its middle, and the broad heights between them), `spurs` and `knolls` (100 m and 50 m across: spurs, re-entrants,
  knolls, saddles), `terraces` (steps on some hillsides, 0 to 1). The two smaller sizes fade out on valley floors, in quiet patches and
  round the start (`forms`, `home`), and lose a quarter on the hills. Slopes are 0.11 (Sprint) and 0.12 (Classic) in the middle, 0.30 and 0.31 at the 90th percentile and at most about 1, over it in spots on one Sprint course in fourteen and two Classic courses in five; turn a number up and look at trails, buildings and the race's time again.
- The separate hills (`hills`, 2 on Sprint and 7 on Classic, and 7 beyond the map) are each made of eight `limbs` (straight pieces of ridge, `upHill()`), not of a dome: a crooked main ridge (the first `RIDGE`: a shoulder, the top,
  a saddle, a second, lower top, and both ends running out to the foot) and three spurs, with the re-entrants left open between them, so that few level lines close round a hill. The main ridge sets out towards the highest land near by. The numbers of each come from a
  source of their own (`some()`). Re-entrants (`nicks`, two at each of the two tops, in the widest gaps between the limbs) reach right up to the tops, so that the lines round a top are drawn in there; narrow ones that are
  deep close to the top do most, wider ones (0.36 of `r` for 0.3) left more rings. `CFG.nicks` at 0.3 leaves fewer rings still (25 for 35 in Classic) but more spots over a slope of 1. Wider limbs (`wide`) close to rings again; higher or narrower ones are steeper. Only the spurs are rounded into the ridge: rounding all of them together raised a cone, and so a target, at each corner. `CFG.hillFolds` bends their lines by a slow
  noise, less on small hills (`fold`): over some 55 m they fold and get cliffs. `onHill` and the trails go by a circle round each of the two tops (`tops`), not by the real outline: spurs and the ends of the ridge reach beyond it, and trails may cross them there.
- "Ring systems" are three or more closed contours in one another, each at least 0.8 round (4 pi area / length²), the outer one 100 m across or more. On the seeds 1 to 300 there are 16 in Sprint (5 on broad heights, 8 hollows), 35 in Classic (23 on separate hills, 7 on
  broad heights, 5 hollows) and 24 in Foxoring. Before the nicks, draws and outlets and with `grain` at 1.6 it was 31, 101 and 58, before the hills had limbs 114, 329 (on 1600 m) and 221. Two sets of 300 courses that hardly differ can be 5 to 10 apart.
  The net of the `spur` noise is turned with the grain, as the valleys' is: askew to it, broad heights came out round half as often again. `crests` at 0.4 instead of 0.3 took a third of those away; at 0.55 there are more hollows. More `sway`, `spurs`, `knolls` or `hillFolds` give no fewer rings.
- `cutDraws()` looks at the land as made so far, on a net of 25 m: a round top away from the hills gets two re-entrants (`CFG.draws`) where it falls the most, a round hollow a way out over the lowest place of its rim (`CFG.outlets`). At most 4 and 6 m deep: deeper ones made cliffs.
  `heightAt()` finds those near a place by squares (`drawsBy`); they fade out round the start like the rest (`home`).
- The broad heights are shaped in `broadAt()`: `grain` draws them (and `landRise`) out along a direction each course has of its own, `sway` bends their outlines and the valleys, and `crests` lets them fall off from a winding crest.
  The slow noises also begin somewhere else on each course: a noise is highest and lowest on the corners of its square net, and is round there. Drawing the heights out by making them narrower steepens the trails:
  that took the Classic courses with a trail over 0.45 from 31 to 79 of 300. So `grain` only makes them longer (`VALLEYS` is the distance across it). That also makes the land gentler: with `grain` from 1.6 to 2.2 `valleyDepth` went from 40 to 41.
- Climbing costs stamina by grade times the pace the hill leaves you (`climb` in `src/body.js`, `CFG.climbEffort`), so 40 m of height takes a half to two thirds of the bar at a
  run whether it is steep or not; at a walk (exhausted) it costs nothing, so no spell of exhaustion lasts over 16 s on any slope. After a change to the land or to these numbers run
  `npm run stamina` (`test/stamina.js`, no pass or fail): the game's own `moveBody` runs 100 courses a format in Node, by the quickest line, by the trails and straight, and tables
  the time exhausted and the share of the limit. Wanted: `quickest` and `trails` never exhausted on nine courses in ten, and the level-ground table as it was.
- A steady run gives stamina back by `CFG.runRecover` on top of its effort (the owner found the refill too slow): an empty bar is full after a minute on the flat, 60 to 75 s on a real course in the middle (170 s without it), against 14 s standing.
  It is added only where a run recovers anyway, and fades to nothing at break-even, so climbs, rough ground and the sprint (28 s from a full bar) cost what they did. It is not part of `effort`, or the breath of a steady run would change.
- Classic's distances are the rules' own (IARU part B, 20.3: transmitters and the finish beacon 400 m apart, the nearest 750 m from the start), and `firm` in `FORMATS` says that `pick()` may not bend them: where a fox has no good place left, all five are
  placed anew (6 of 300 courses, four times at most). They are what the size of the map comes from: with 1600 m one course in twelve was placed anew and the last fox had a seventeenth of the map to be on, with 1700 m it has a ninth. What stands on the land
  (`cabins`, `junctions` … in `FORMATS`) was raised with its area: do so again if the size changes. The course is 4.0 km in the middle (3.2 to 5.1), the limit 45 to 70 minutes, most often 50 or 55, by `limitPace` as before: the rules leave the limit to the
  siting referee (21.2). The lesson is a small Classic and does not follow 20.3. `npm test` holds all this for its courses ("750 m from the start", "400 m apart").
- A trail finds its own way over the land (`easeClimb()` in `src/world.js`, `EASY`): the easiest line within 75 m of where it was laid. Junctions, foxes and
  buildings ask for gentle ground (`slopeAt`, `fallAt`), and which places a path joins counts a metre of height as four along (`wayTo`).
- Where that line still comes out steeper over 10 m than `GRADE.most` (0.27 on a road, 0.4 on a path, 0.42 on a small path; the baseAt ground), `layAnew()` lays the stretch again, 130 m to either side of it:
  `hairpins()` looks among all ways over a 7 m net and knows its heading, so it can go aslant, turn back on itself or go round the back of a hill, which `easeClimb()`, always going on towards its end, cannot.
  A sharp turn costs more the steeper the ground, and a line whose arms make a wall between them (`pinch()`, over `GRADE.wall`) or that meets itself is not taken: the old one then stays, steep as it is.
  It draws nothing from `rng`, but a trail it moves moves the spurs that start there and what is planted beside it. Where a trail is still over `most` by more than `spare` after that, longer and shorter stretches and more land are tried (`further`: two lots, the second only where the first was not enough). A road's bend whose inner edge is steeper than `inner` (0.5 over 5 m: the inner edge
  is shorter than the middle but climbs as much) is eased a little (`openBends()`), which may make the road up to 0.3 there. On the seeds 1 to 600 in Sprint and Classic and 1 to 300 in Foxoring no trail is over 0.45 and no road over 0.3.
- Inside a bend the nearest point of a trail leaps from one arm to the other, and the ground cut level to it once leapt too: a cliff of 1 to 1.5 m half way between the arms, 1 to 2 m beside the trail, some nine a course in Classic, over which your eyes jumped in one frame.
  `inBend()` (at the benches, end of `src/world.js`; its numbers are `BEND`) leads the ground over from one arm to the other. It asks how much nearer another part of the trail is than if the trail ran straight, so a straight stretch or an easy bend stays bit for bit as it was,
  and it moves no trail. This step of the finished `groundAt()` (over 0.1 m) is what tells a bad bend from a good one: a bank has up to some 0.35, a cliff more. `npm test` holds it ("no cliff in a bend"). `inner` and `wall` in `GRADE` only choose between lines: a bend over them that was looked at in the game
  (up to 0.61 on a road, 0.86 on a path, walls up to 0.76 on a small path) looks and runs well since then. Do not count them as faults. The channel of a stream beside a road's drain has steps of up to 0.5 too: those are the stream's.
- The trails are one net. Each has `from` and `to`, the places its first and last points lie at; a dead-end spur has no `to`, and its `from` is the trail it branches off, laid for good before it. Nothing may move a first point
  afterwards, nor the last of one with a `to`: `skirtHills()` therefore takes a hill no wider than to the path's own end. A spur whose start is cut away with its trail at a building goes too. `npm test` holds this ("trails hang together").

## Conventions

- World generation is deterministic per seed: draw only from `rng` / `noise` in `src/config.js`,
  or from a source of its own made from the seed (`mulberry32(seed ^ …)`, as the pools do).
- `src/world.js` is data only (no rendering); `src/scene.js` and `src/gfx/` draw it.
- No image or model files: textures are painted in `src/gfx/textures.js`, shapes are built in code. (What is in `public/` is no game asset: `share.jpg` is the `og:image` for links shared elsewhere, the rest is for search engines, below.)
- The installed Three.js is r188. Check `node_modules/three/src` before relying on an API from
  memory (for example `PCFSoftShadowMap` is still exported, but only gives a warning and `PCFShadowMap`).
- Texts are for people who know neither radio nor games: the player reads "Assisted" for Arcade and "Realistic" for Simulation ("S pomočjo", "Realistično"; the owner's choice) (those two names, `arcade` and `sim` stay in the code, the address, the storage and this file), "quiet spot" for null, "the two mouse buttons" for sense.
  The words of the trade that stay (bearing, gain, attenuator, beacon) are explained where a player first needs them; "null" stands once, in brackets, in How to play.
- Four things differ from the IARU rules on purpose, and the pages say so: Classic's long tones, Arcade showing your position, a pause stopping the clock, and no registering at the finish beacon.
- Two modes must keep working: Arcade (assists) and Simulation (clock, compass, the stamina bar and audio only:
  no signal meter, no on-air display, no position or found foxes on the map; the owner asked for the stamina bar there).
