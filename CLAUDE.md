# Fox Hunt

Browser game about amateur radio direction finding (ARDF). Three.js + WebAudio, bundled with Vite.
See README.md for the file map.

## Running and checking

- Dev server: `npm run dev` (port 5173, also the `fox-hunt` entry in `.claude/launch.json`). An edit does not
  reload the open page (`hmr: false` in `vite.config.js`): reload by hand to see a change.
- **Always test with `?mute=1`** when loading the game in the built-in Browser pane, and close the
  tab when done. The game is all audio; the owner found unmuted test runs far too loud.
- The Browser pane throttles animation frames when hidden, so do not time things with the frame
  loop. Step the simulation yourself: `window.ardf.update(1 / 60)` in a loop.
- `window.ardf` exposes `CFG`, `S` (live state), `world`, `player`, `keys`, `bearings`, `begin(mode)`,
  `update(dt)`, `render()`, `renderStats()` (triangles and draw calls of the last frame), `stage`
  (scene, camera, renderer, sun, clouds), `plants` (`treeCount`, `speciesOf(tree)`, `shapeOf(tree)`),
  `finish` (`glow`, `grade`, `nooks`: 0 and `render()` shows the view without it), `receiverLevel()`, `activeFox()`, `surfaceAt(x, z)`,
  `run` (`save()`, `saved()`, `clear()`).
- `window.ardf.drawMap()` draws the map if anything on it has changed (`render()` does not call it).
  Anything new drawn over its base must also be listed in `mapShows()` in `src/map.js`, or it will not
  appear until something else changes.
- The map (`src/map.js`) has two bases, small and big, each painted at the screen's own pixels: both on
  the first `drawMap()`, and one again when its `size` in `layout()` changes (window or page zoom). `survey()` works out
  the land's outlines and contours once, in metres; `paintLand(c, v, f)` paints any piece of land.
  Symbols are sized in units (`q` metres or `u` pixels each). In Classic the small map leaves out `TOO_SMALL`.
- A bearing's number is its colour and nothing else (`numberOf()` in `src/map.js`): Arcade sets it, in Simulation the player does (`nameLine()` in `src/main.js`: 1 to 5 for the line being placed or
  the last one, B only while placing), and the game may never hint at or check it. Lines for a found fox are drawn faint, in both modes. While a line is being placed, a right-click takes away the line that `lineAt()`
  finds under it (drawn broken) and the map stays; on empty map it cancels. To test: `mousemove` and `mousedown` events on `#map`. The chips beside the clock show in both modes, and only what has been found.
- The metres between contours (`CONTOUR` in `src/map.js`) are one number for a course: 2.5 in Sprint, 5 in Classic, and twice that where the course is
  steep, that is where the lines would lie closer than `CLOSEST` symbol units over the steeper quarter of its land. When the land's forms change, count again how many
  courses get which (one in three Sprint, one in twenty Classic). Ticks stand only on the innermost line round a top (one) or a hollow (two to four).
- The route is `S.route`: x, z, t of one point after the other in whole tenths (metres, seconds), a point every 4 m (`record()` in `src/run.js`, called in `update()`),
  some 10 characters a point in `foxhunt:run` (30 kB for an hour). Only the result screen draws it (`drawRoute()` in `src/map.js`, bases `result` and `resultLarge`; `showRoute()` in `src/menu.js`, which also
  has Tab and the click for the big one). Points more than 12 m apart are not joined, so jumping the player leaves a gap; move it in small steps, with an `update()` each, for a line.
  For a made-up route push numbers to `ardf.S.route` (and `{ code, t }` to `ardf.S.punches`) in a running run, then put the player on the finish and call `update()`. The lesson records none.
- The quickest way on the result map is `src/quickest.js`, which `npm run stamina` uses too (there by way of the beacon and with nothing kept clear of, as always: its tables must not move by a change made for the map).
  `findWay()` searches a 5 m net and the trails, with `strict` clear of boulders, buildings and pools, straight to the finish (the race does not ask for the beacon) and with the net's corners cut; `quickestWay()` runs the four best orders
  with `moveBody` and takes the quickest. They are generators: `seekQuickest()` in `src/menu.js` drives them 5 ms at a time (1 to 4 s in all; 1.5 ms while a race runs, `IN_RACE`, some 7 s in Classic: with 5 ms frames came late), once a page: after a finish that is not the lesson's, or as soon as test mode is on and a menu or a race is up. The run borrows `S`, `player` and `keys` and gives them back at
  every `yield`: a new thing in the state that `moveBody` writes belongs in `names` there. `slopeSpeed` repeats `src/body.js`: change both. `ardf.quickest` is null until found, then has `line`, `order`, `time`, `length`.
- The "Map symbols" pane is painted by the same code: a `<canvas data-symbol=…>` in `index.html` and an
  entry in `SAMPLES` (`src/map.js`) for each. A new or changed symbol needs both.
- `window.ardf.laps` lists how long each stage of loading took: `[stage, ms since the page opened]`.
  Loading ends at `first frame: drawing`; the map's base is painted after that, on first use
  (`map: base painted`). Shader compiling is the slowest single part: anything new that is only
  made once the game runs should be handed to `warmUp()` (`src/gfx/stage.js`) at load, and to
  `warmShadows()` too if it casts a shadow.
- The full log of a shader that does not build is only fetched with `?test=1` (asking for it holds
  up the first frame); without it, a broken shader is named on the console about 3 s after the
  first frame.
- Keep numbers that depend on the seed out of shader text (use a uniform): a new course would
  otherwise have to compile its shaders again. The height of the valley floor travels as the fog's
  density for this reason; the real density is `HAZE_DENSITY` in `src/gfx/stage.js`.
- `npm test` (Node, no browser, a few seconds) makes the world for five seeds in both formats and
  compares every piece of it (heights, ground, foxes, trails, trees, pools, the next `rng` value …)
  with `test/snapshots.json`; it names each piece that moved, and checks some rules (five foxes, on
  the map, off the trails, apart; nothing in a pool, no trail through a wall, no NaN …). Run it after any change to `src/world.js` or `src/config.js`.
  A difference means seeds now give another course: that has to be intended. If it is, and only the
  pieces you meant to change are listed, `npm run test:update` rewrites the snapshot; commit it with
  the change. A change to the pools also shows in `ground in marshes` and `stream levels`, and
  may show in `streams` (one ends where its pool is) and `ferns` (none stands in water).
- `npm test` also builds the ground and the trails (`test/trails.js` runs `src/gfx/terrain.js` in Node, with stand-ins for the
  modules that need a browser: a new import there needs one too) and fails where a trail is drawn more than 8 cm off the ground ("no trail floats").
- New data exported by `src/world.js` has to be added to `pieces` in `test/worldCase.js`; the test says so.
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
  kind of thing its place there. Making `sky` and `hills` the first again costs some 5 % of a frame in a wood.
- The near trees (`crowd: true` in `instances()`) are also sorted within their patch, by `needOf()` in `src/gfx/stage.js`: a copy out of view is not drawn,
  one whose shadow is out of view is not drawn into the shadow map (looked at again after 2 m or 4°, with that much to spare). So `mesh.count` and the order of the copies change as you turn: do not go by an index.
- Patches of repeated shapes (`src/gfx/instancing.js`) are taken out of the scene while they are out
  of range, so walking the scene finds only the ones being drawn.
- The trails are one mesh (`src/gfx/terrain.js`, `PIECE`, `REACH`, `STRIDE`): its index holds only the
  pieces within 460 m of the player and is rebuilt every 20 m gone, so jump the player and `render()`
  before judging a far view. Road, path and small path share one material; the kind picks the look.
  The strip lies on the ground as drawn (`drawnAt`) and gets more points only where it would be over 2.5 cm off it (`CLOSE`, `FINER`).
- A patch is filled when you first come near it, during the race: `set` in `instances()` may draw no
  random numbers and depend on nothing but its item, and what a patch needs at load (a shader, a
  texture) must show in the first patch of its kind, which is filled at once. `cull()` looks at a patch
  again only after you have gone `due` metres, so whether it shows may depend on your place and the level only.
- What casts a shadow is drawn for it only while the shadow can fall in view: `cull()` and
  `updateGrass()` set `castShadow` every frame by `shadowShows(ball)` (`src/gfx/stage.js`), after
  `look()` has taken up where the camera is. Anything new that moves the camera must do so before `look()`.
- To compare two versions pixel by pixel, hold `performance.now` and `requestAnimationFrame` before the
  modules run, give both the same frames, `render()` and `readPixels` at once. A few pixels may differ
  where crossing cards are equally far away: which is drawn first goes by which patch was filled first.
- Streams run in a channel cut by the same code that benches the trails (end of `src/world.js`).
  Each stream point has `bed`, `y` (water level), `under` and `ford`; `world.crossings` lists where
  a stream meets a trail (`pipe` under a road, `slab` drain under a path, `ford` on a small path).
- A drain's mouths (`a`, `b` of a crossing, with the way `out` each faces) stand where the ground as drawn is down on the stream's bed,
  further out than the points marked `under`; one is null where the stream rises right at the trail (2 in some 3500). `npm test` holds
  every mouth against the ground's mesh ("no drain is buried"). `src/gfx/crossings.js` roofs the drain back to where the bank covers it.
- The foam's amount is the second number of the `water` attribute (`white` in `src/gfx/terrain.js`): steep places, below a step, below a drain.
- A stream's line is put right only after everything that keeps away from streams has its place ("The streams' lines and ends"
  in `src/world.js`): steps are smoothed and ends cut back from trails. `streamDist` is then the new line and `laidDist` the
  first one, which later planting must ask, or trees move. One without room for a pool in its marsh is led on to one (`leadOn()`).
- Boulders that overlap are moved apart after everything is planted ("Boulders apart" in `src/world.js`); `obstacles` holds the same boulders in the same order.
- A building is moved off trails last (after the trees), counting a trail's whole width; a dead-end path that still runs into one is cut short.
- The strip of stream water (`src/gfx/terrain.js`) is drawn narrower than the channel: its edge is measured
  against the ground as drawn (`drawnAt`, whose cells are 1.25 m wide), or the ground would cut it off in a
  zigzag. Where you get your feet wet (`waterAt`) does not follow from it. The pebbles seen through the water
  are painted by the water's own shader. Water has no `dress()`: it reads the canopy map itself, above the water
  and along the mirrored line of sight (woods are mirrored dark). The fourth number of its `water` attribute
  (`stillness()`) calms a stream over its last metres before a pool, so that the two meet without a line.
- Plants of the banks (`src/gfx/banks.js`) grow in clumps, thick inside bends and on flat banks, none on steep ones. They are laid a 60 m square a frame as you come near, like the forest floor.
- Marsh pools are hollows in the same pass (`world.pools`: an ellipse and a water `level` each;
  `poolAt(x, z)`). They draw from a random source of their own, so adding or changing them
  moves nothing else a seed gives but what is named at `npm test` above. A stream that ends in a marsh runs into one (`stream.pool`).
  A fence that meets one is cut back from its water at the very end of `src/world.js` (planting asks where the fences first ran), so a change to the pools may show in the fences too.
- The forest is planted twice in `src/world.js`: the first trees draw from `rng` (leave them, all else hangs on it), and at the end of the file
  come the stands (`standAt`, `CFG.stands`): tall trees and thin poles (`pole: true`, dense where `standAt` is high; `pole: false` for the tall
  ones), from a source of their own, so changing them moves only `trees` at `npm test`. All block you, and leave 0.4 m to spare between trunks.
  Poles have five cheap shapes (`pole` in `src/gfx/plants.js`), turn into pictures at 64 m (`POLES`; 32 m at the lower levels), on narrower cards, and are not drawn past
  about 330 m, or past 118 m at `medium` and 78 m at `low`. `speciesOf` gives a pole its species, `shapeOf` calls it `pole` and names the shape: `poleShape` lets a 40 m patch
  have only one of spruce and larch, and one of beech and birch, which keeps the draw calls down. `standPole` stretches and leans each one its own way. A pole's cost is the area
  of its leaf cards (20 to 45 m²): keep it. At the lower levels its top three cards stay, then numbers 13, 5, 18, 10 … from the top (`thinLeaves`): big ones belong there.
- Far trees are pictures of the real tree shapes, taken once at load (`takePictures` in
  `src/gfx/plants.js`): change a shape or an atlas tile and its far version follows.
  There are two pictures a shape, one for each crossed card. How thin a card is drawn goes in steps of the antialiasing's samples, quarters with four (`volume: 'card'`
  in `dress()`): any other alpha makes the graphics card lay a chequered pattern over far trees. To compare the two
  versions, stand inside the change-over band, where both are in the scene, and set each material's `uFade` by hand.
- Shape and picture change over in the same steps of the antialiasing's samples (`patch` in `dress()`): first the picture comes in, then the shape goes,
  each tree in its own stretch of the band (`TURNS`). Do not leave out pixels by a pattern there: a patch goes by the distance to its middle,
  so at `low` trees 20 m from you are in the band, and the pattern shows as a dotted screen. The shape's shadow comes and goes with it (`fadingShadow` with a `patch`).
- Leaves part at the camera: `part` in `dress()` (`src/gfx/shading.js`) thins a material out from about 1.6 m
  of the eye and has it gone by 0.5 m, in pieces a few pixels wide at any distance (`part: true` for tree
  leaves, sparing bark; `part: 'all'`, from 0.95 m to 0.45 m, for the thicket brush).
  Grass and other tufts follow the slope at their foot (up to a slope of 1.2), the brush only up to `BRUSH_SLOPE`: on steeper ground a bush stands deeper instead.
- Each tile of the tree atlas (`src/gfx/textures.js`) but birch bark draws from a random source of
  its own. The `skip()` calls stand for what the old tiles drew from the common one: leave them, or
  every texture painted after the atlas changes.
- Two paintings are read back while loading, `forestSoil` and the leaves in `trailSurface`: their canvases are made with
  `willReadFrequently`, and turning that on or off for any canvas may change its pixels. So does leaving shapes that lie
  off the canvas out of a path they share with others (tried on `forestSoil`): compare hashes of the pixels.
- The wind is `gustAt(x, z, t)` in `src/gfx/shading.js`, once in JS and once in GLSL with the same
  numbers: change both (`npm run check:shaders` compares them). In a shader, `windIn(instanceMatrix)` is its direction for a turned copy.
- The forest floor's litter (`src/gfx/floor.js`) is laid square by square as you come near, one square
  a layer a frame, and dropped when you are 60 m out of its reach (`drop` in `instancing.js`; the plants
  of the banks likewise); `render()` some 40 times after a jump, as for the grass. What lies
  where follows the trees: `speciesOf`, and `soilAt` (`src/world.js`) for the colour of the ground.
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
- Nooks (less light where things meet): `ardf.finish.nooks` is one live knob for all of it (1 as made, 0 the view without; turning it colours the crowns and takes the far trees' pictures again, some 7 ms). The deepest nook loses `DEPTH` of the sky's light and
  `SUN_DEPTH` of the sun's (`src/gfx/contact.js`; `DIM` is the GLSL, for `dress()` and `shelter()` alike). On the ground and what is low on it, it comes from a map of what stands within 60 m, painted again every 8 m: a tight spot round each thing and a wide faint one (`WIDE`, `FAINT`);
  anything new that stands on the ground is told to it with `standing(list, how)`. `WOOD` is the map's mean in a wood, taken off again under trees, so that nothing is left at the map's edge and no ring shows: after a change to the spots measure it again (0.2 to 0.43 in five woods).
  Trunk feet are in `dress()` (`closed` for a shape's own nooks, `UNDERSIDE` for rocks and logs, `small` for tufts, which ask both maps at their corners only), stream channels and brush in the ground's `soil.w`, walls, eaves and porch in `shelter()` (`src/gfx/props.js`; a new building needs its line in `ROOFED`),
  crowns in the shapes' colours (`nestle()`, `CROWN_DEEP`, `CROWN_OPEN` in `src/gfx/plants.js`), so the far pictures have them too.
- Leaves let the sun through (`through` in `dress()`): seen against the sun they glow, by `leafLight` in `src/gfx/shading.js` (`ardf.plants.leafLight.value = 0` and `render()` shows the
  view without it), from the light three.js has just worked out, so shadows and clouds hold for it. Each kind has a share; in the tree atlas each tile has one (`TILE_THROUGH`, bark 0): a new tile needs its own.
  How much is worked out in the vertex shader. The far pictures have shares of their own (`FOREST.through` … in `src/gfx/plants.js`), measured against the shapes in the change-over band: change a crown's look and measure again.
- A uniform that all materials share goes through `THREE.UniformsUtils.clone`, which `stage.js` wraps:
  three.js would otherwise give each material a copy of its own.
- Haze and mist replace three.js's fog shader chunks for every material (`src/gfx/stage.js`), and
  the canvas keeps an alpha channel that `src/gfx/finish.js` reads and then fills in.
- The HUD (`src/hud.js`, styles in `index.html`) writes to the page only when a value has changed: use
  its `text()` and `style()` helpers. It is sized in em from the window, but stops at 11.5 px (its small writing, `--small`, at 11) down to about 770 x 575. `updateHud` runs in `update()`;
  the compass and map are drawn by `frame()`, so after stepping call `ardf.drawCompass()` and
  `ardf.drawMap()` before a screenshot. The pane may hold back CSS fades and `resize` while hidden.
- H lists the keys for the first minutes in a race (`#keysHint`); all of them are in the Keys pane, where a new key belongs. The list also shows for the first 25 s, unless it was once put away
  with H in that time, or in the settings (`foxhunt:keys` in localStorage).
- The menus are `#overlay` in `index.html`, driven by `src/menu.js`; `src/main.js` holds what their
  buttons do to the race. `#overlay[data-screen]` is `loading`, `menu`, `paused`, `finished` or `failed`,
  and `.onMenu`, `.onPaused`, `.onEither` (those two), `.onFinished` … mark what belongs to which. Beside
  it, one `.pane` at a time: `guide`, `keyTable`, `legend`, `settings` (`[data-pane=…]` opens it, Esc closes it).
  While a menu is up the HUD is hidden, all but its messages; one that is only about the running race
  (`showToast(text, true)`) goes too. `ardf.begin(mode)` starts or resumes a race
  without clicking (on the result screen it loads a new course instead); by hand it is `[data-start]`, `[data-new]`, `[data-again]`. On the start screen
  `[data-start]` first looks at the course field (`takeCourse()`): with another course typed there it opens that
  one's start screen, with nonsense it says so, and neither starts a race. `begin()` does not look at the field.
- Leaving the page pauses a running race: on `blur` of the window, and when the tab turns hidden. Only the
  event counts, not how the page is when it loads, so a pane that is hidden or unfocused all along runs on. A pane
  that had the focus (a `computer` click gives it) or was on screen can lose it half-way: then
  `ardf.S.state` is `paused` and `ardf.S.left` is true (false for a pause by Esc), and the race clock
  stands still. `ardf.begin(ardf.S.mode)` goes on. So does Esc on the pause screen, with no pane open and once the sound has been started
  on this page: Esc is no click to a browser, so it may not start the sound, and the mouse is not asked for (`begin(mode, false)`).
- What a run counts as (`S.assisted`, `S.tested`) is marked only while `S.state` is `running`, or on Resume. T in a
  pause or on the start screen presses the other mode button, and does nothing where those are not shown. X (test mode) works
  in a race, on those two screens, and wherever the settings are open; not on the result or failure screen. In a running run the first T
  from Simulation to Arcade, and the first X that turns test mode on, only ask, as R does (below); not where the run counts so already.
- Messages the running race gives by itself: the time limit (`tellLimit` in `src/hud.js`, worked out from the run's time, so nothing is saved),
  the finish with foxes missing (`tellFinish`, Arcade), and "Click to look around" (`tellLook`, both in `src/main.js`), which stands as long as the mouse is
  not held: under automation that is always. `standToast()` is for such a standing message; any other covers it for its time.
- Remembered in localStorage (`stored` / `keep` in `src/config.js`), all under `foxhunt:`: `quality`, `auto`, `volume`,
  `mouse` (times `CFG.mouseSens`), `receiver`, `pitch`, `keys`, `test`, `guide` (`seen` once How to play has been closed
  or a race started; until then it stands open), `run` (below), and `<format>:<seed>:<mode>` for a best run. The browser
  keeps them between test runs: clear what you changed, `foxhunt:test` above all.
- The run in progress is saved as `foxhunt:run` (`src/run.js`): on a pause, when a fox is found, on `pagehide`, when the
  picture is lost, and every 5 s of a race. A page that opens the same seed and format comes up `paused` in it, in the saved mode
  whatever the address says; `S.raceStart` is then minus the time run, until the first `begin()` starts the sound. It goes at the
  finish, with a new course and with "Start this course again" in a pause; an address without a seed opens the
  course of the waiting run (`waitingCourse()` in `src/config.js`), and another course's start screen offers the way back to it (`#waiting`) until a run started there takes its place. What a run gains that the player would miss has to be
  added to `save()`, `sound()` and `restore()`, and `VERSION` counted up. `ardf.run` has `save()`, `saved()` and `clear()` (which
  also stops the saving until the next `begin()`). Clear `foxhunt:run` after tests, or the next page starts in that run.
- R in a run (`running` or `paused`) only asks; a second R within 3 s opens the new course. Keys other than those for moving
  and listening, a pause and Resume forget the first (`sure(key)` in `src/main.js`; one key is asked about at a time). Where no run is on, R is immediate;
  on the screen for a lost picture it reloads the page. The pause screen's `[data-again]` and `[data-new]` ask too: they need a second click within 3 s.
- The page starts at `src/boot.js`, which imports the game in five parts with a pause after each, so that the
  loading screen can be drawn. The parts must stay a beginning of the order in which `src/main.js` would
  run the modules anyway: `rng` is shared, and drawing from it in another order gives other colours.
  The build is one file all the same (`codeSplitting: false`), and the dev server asks for all modules at once.
- `src/fail.js` has the screen for a browser without WebGL 2, for an error while loading and for a lost
  picture. To see them: make `getContext` return null before the modules run; throw in a module;
  `ardf.stage.renderer.forceContextLoss()`. A lost picture is not taken back, only reloaded.
- Pointer lock does not engage under automation; mouse-look cannot be tested that way.
- Test mode (`?test=1`, the X key, or the settings): endless stamina, a 14 m/s sprint, and every fox and the quickest way
  (from the start through all five, whatever is found) shown on the map; such a run is not saved as a best. It is remembered, so switch it off when done
  (that also takes `test=1` out of the address).
- The band is `bandName` (`80m`, `2m`) and `VHF` in `src/config.js`: `band=2m` in the address, fixed for a page, as the format is. A run saved on
  the page's own course decides it over the address; a saved run without `band` is on 80 m, so `VERSION` stayed 2. Bests on 2 m have `:2m` at the end of their key, those on 80 m the keys
  they always had. The course does not depend on it. Mark what the page shows on one band only `.only80` or `.only2`. The lesson is always on 80 m.
- 2 m was checked against published sources: `docs/two-metres.md` lists them, and says which numbers of `CFG.vhf` come from one and which are guesses. Keep it true.
- 2 m is `src/twoMetres.js`: `arrivals(k, x, z)` gives the paths of transmitter `k` (5 is the beacon) at a place, the direct one, those off up to `mirrors`
  slopes (`findMirrors`, once a transmitter) and those off what stands within some tens of metres (`addNear`, kind `near`: edges of woods, buildings, fences; a noise of the place says which shine); `heardAt()` is what the beam makes of them. All of it follows from the place alone. The dear part, what the
  land takes off each path, is worked out at the corners of a 6 m net and read between them. `prepare()` finds the slopes after the first picture.
  Its numbers are `CFG.vhf`: `hillShadow`, `reflect` and `nearEdge` say most about how often a bearing lies. `thins()` is the loss with distance, `distanceFor()` its inverse.
- `npm run bearings` (`test/bearings.js`, no pass or fail) tables the errors of bearings and sends a runner round by ear on both bands; `-- 20 table hillShadow=1,reflect=0.5` tries other
  numbers in seconds. Wanted (made up: no source says how often a bearing lies): true within 15° on two thirds to three quarters of the land, over 30° off on a sixth, and the runner in time on 8 of 10 Sprint courses. In Classic he needs about twice as long as on 80 m, and is in time on half.
  He does not know a jumping bearing from a steady one, as a person would.
  Run it after a change to the land too.
- With test mode on, the map on 2 m shows the paths at your place (`drawPaths` in `src/map.js`; white off a slope, orange off something close by), and `ardf.paths()` gives them in either case (none on 80 m).
- The pitch tone of 2 m (`S.pitch`, `foxhunt:pitch`; F, the left mouse button or the settings; off at first) is one oscillator, `S.audio.pitch`, that follows the carrier after the attenuator: `pitchHz`, `pitchDb`,
  `pitchLoud`. While it is on the Morse tone goes down to `pitchDuck`; the two peaks must stay under 1 together, the loudest the tone is on 80 m.
- The sound of 2 m is five more numbers of `CFG.vhf`, to tune by ear. The hiss goes by the carrier after the attenuator (`beamLevel()` in `src/receiver.js`), which is on for a fox's whole turn, so it must
  not move with the Morse, nor in Classic's gap. To measure, keep `?mute=1` and connect `ardf.S.audio.noiseGain`, the fox gains and `rxBus` to an `AudioWorkletNode` without outputs; stand still and set `ardf.S.gainDb`:
  - `hiss`: how loud with no carrier (`gainDb = -300`; to hear it, the attenuator all the way in). 0.22 is -27 dB RMS, 20 dB under a fox at full signal; keep it 12 dB under.
  - `hissHalf`: the carrier that halves it. The carrier is `Math.atanh(ardf.receiverLevel().level)`; to hear it, take the attenuator out step by step while a fox sends.
  - `hissBand`: its colour, middle (Hz) and Q. A wider band (smaller Q) is also louder: measure `hiss` again.
  - `harmonics`: second and third of the tone, as parts of the fundamental, built into the buffers when the sound starts (`wave` in `src/audio.js`, the peak kept at 1). Measure at 700, 1400 and 2100 Hz in one key-down.
- 80 m must stay as it is: to check, import `src/receiver.js` and an older copy of `src` in Node (`location` and `localStorage` as in `test/bearings.js`), give both the same
  `player`, `S.gainDb`, `sense`, `rxAngle`, `channel` and `raceStart`, and compare `receiverLevel()` bit by bit.
- Only the band's own receivers are built: rod and loop on 80 m, `beam` on 2 m, which has no whip, sense buttons or arrow. `?rx=` and V choose nothing there; G and the right mouse button do nothing, F and the left one switch the pitch tone.
  `S.gainDb` runs from -95 to 25 there in steps of 5, and the HUD shows it as an attenuator of 120 dB (`gainMax` is 0 dB).
- `?rx=rod|loop` picks the receiver model (a look only; V swaps it in game, and the choice is remembered).
- The receiver model (`src/gfx/receiverModel.js`) shows what the player has set (gain, sense, foxes or beacon)
  and nothing of the signal, in either mode: Simulation has only ears. Its bob and lag are for the eye:
  `moveReceiver(dt)`, called in `update()`, reads the state and writes none of it. Keep the sideways turn
  (`LAG.yaw`, 1.5°) small, or it would seem to point where the null is not.
- All that is printed, painted or worn on a receiver is one picture, `receiverSkin()` at the end of
  `src/gfx/textures.js`, laid out by `SKIN`. Both use one shader, which also works out the receiver's shadow on
  itself from plain shapes (`shades` in `rod` and `loop`: change them with the body). It is drawn in front of
  everything by its depth, so nothing in the world can cut into it, or cover it.
- `?quality=auto|high|medium|low` sets how much the picture may cost (`src/gfx/quality.js`; the row
  "Graphics" in the settings, and the choice is remembered, so say `&quality=high` when comparing views).
  `high` is the full picture. Lower levels have fewer pixels, a smaller shadow square, thinner grass
  that reaches less far, and simple trees, undergrowth and ferns sooner; `low` has no glow, sun shafts
  or grading. The brush in a thicket is an obstacle and stays whole.
- The lower levels also pay for the stands with fewer trees far off (`thin`: `mesh.count` of a far patch, whose copies are sorted for it;
  one that comes in grows to its width over 8 m, in the shader of the far pictures) and fewer leaf cards on the near ones (`leaves`: the draw range of the shape, whose triangles
  `thinLeaves` in `src/gfx/plants.js` puts in order after the far pictures are taken: `needsUpdate`, or the old order is drawn and trees lose their tops). Trees block you, so all are drawn up to `full` metres: 46 at `low`, 60 at `medium`.
- `window.ardf.quality`: `level`, `mode`, `settings`, `set(mode)`, and `feed(ms, hidden)`, which takes the
  time of one race frame: call it with made-up times to drive the automatic mode. That mode goes down
  a level after 3 s under 40 frames a second (plus 2 s it ignores at the start and after a change), and
  tries the next level up after 45 s of full speed, each level once only. If the lowest is slow too, it
  goes to the highest one that was as fast (a 30 Hz cap, a slow processor) and takes that for full speed.
  Where it settled is `foxhunt:auto` (`medium`, or `high 33.3` with the ms a frame took), and the next
  page starts there: clear it after driving `feed`. `quality.set('auto')` starts again from `high`.
- A level may change nothing that needs a new shader, and `follow(fn)` is how a module hears of a
  change. For a material that dissolves with distance, `reach` in `dress()` shrinks the fade and the
  range `instances()` draws it in together.
- `gl.finish()` does not wait for the GPU here: time it with `EXT_disjoint_timer_query_webgl2`.
  The graphics card slows its clock when it has little to do, and waits for the processor: times then differ by a factor of two. Before each query draw
  some 18 ms of something fixed and heavy in the same context, time that too, and take only samples in which it took as long as ever: then runs agree within 1 or 2 %.
  If something else uses the card at the same time, whatever disturbs a sample adds to it: take 80 or more in turn, and compare the fastest tenth.
- The first lesson (`src/lesson.js`, steps and texts in `steps`) is a page of its own, `?lesson=1&mute=1`: course 198 (`LESSON_SEED`; the reasons for it are beside it: choose anew when the land changes) in Arcade, and
  one fox on air all the time (`S.onlyFox`, null in a real run) until it is found. Then the foxes take turns for one step, which asks for a
  bearing on fox `next` (`pickNext()`); the cycle hangs on the audio clock, so move `S.raceStart` by whole slots to test it without waiting. Drive it like a run (`ardf.keys`, key events, `ardf.update`) and read
  `#lessonStep`, `#lessonSays`, `#lessonCount`. It must leave `foxhunt:run` and the bests alone; `seed`, `mode` and `course` in its address are the course it goes
  back to. Mark what a menu shows only there `.inLesson`, only elsewhere `.notLesson`.
- In Classic a fox begins and ends its minute with a long tone: the two lengths, and the silence before the next fox, are `longTone` in `FORMATS` (`src/config.js`), and `slotKeyer()` in `src/audio.js` lays out
  each minute (tone, whole calls, tone) one ahead, by the audio clock from the start of the run, for the fox whose minute it is: moving `S.raceStart` by hand there leaves the sound behind (in Sprint it does not).
  To check the signal without sound, keep `?mute=1` and connect `ardf.S.audio.foxGains[i]` (before the muted `master`) to an `AudioWorkletNode` without outputs that notes when the tone starts and stops.
- `src/analytics.js` adds Umami's script with the first picture, if the build had `VITE_ANALYTICS_URL` and
  `VITE_ANALYTICS_ID` (both are in `.env.production`, which is in the repo: neither is a secret); `track(name, data)` sends an event, and does nothing without the script. It is off on the dev server, at a
  local address, and on a page opened with `?mute=1` or `?test=1`: tests must keep `?mute=1`, on the live site above all, or they count as visits.
- A phone or a tablet without a mouse gets a screen of its own (`#overlay[data-screen=touch]`, `askForComputer()` in `src/fail.js`) before
  any part of the game runs. `onlyTouch()` in `src/boot.js` decides, by the pointers and the size of the screen. To see it: `resize_window`
  preset `mobile` in the Browser pane, then reload. "Open it anyway" (`#openAnyway`) gets past it, and holds for the tab
  (`foxhunt:anyway` in sessionStorage: remove it to be asked again). Only on that screen is Umami's script added without a picture.
- A fixed course for comparisons: `?seed=336359053&course=sprint&mode=arcade&mute=1`. Places on it (x, z, worked out from the
  world's data; they move when the terrain or the trails do):
  - Sprint: meadow 0, 160 · forest (rich soil) -260, 100 · thicket -330, 240 · drain under a path 275, -27 · pools at a stream's end 334, 101,
    340, 1 and -97, 125 · marshes those three, -296, -255 and -309, -34 · road across the steepest slope it has -326, -133 · highest point 86 m at -100, 45 (in the wood) ·
    open top with a view 30, 130 · lodge -315, -158. It has no ford now: for one take Classic.
  - Classic: meadow under a high slope -700, 610 · beech wood 170, 700 · pine wood 520, -240 · spruce wood -700, 470 · highest point 98 m, at the edge
    of the wood 30, 350, on a hill with two tops · open slope below its lower top, with a view, -10, 280 · valley floor -690, 630 · a stream's end in a pool -393, -309 ·
    road across a steep slope 211, -394 · small path across one -130, 677 · drain under a path -291, -67 · pipes under a road -393, 277 and -124, 610 · fords -386, 141 and -238, 198.
- The land's forms are added up in `heightAt()` (`src/world.js`), and how high each is, is a number in `CFG`: `landRise` (the whole map),
  `valleyDepth` (valleys some 400 m apart, along where a slow noise passes its middle), `spurs` and `knolls` (100 m and 50 m across: spurs, re-entrants,
  knolls, saddles), `terraces` (steps on some hillsides, 0 to 1). The two smaller sizes fade out on valley floors, in quiet patches and
  round the start (`forms`, `home`), and lose a quarter on the hills. Slopes are 0.13 in the middle, 0.33 at the 90th percentile and at most about 1; turn a number up and look at trails, buildings and the race's time again.
- The separate hills (`hills`, 2 on Sprint and 6 on Classic, and 7 beyond the map) are each a ridge with a long flank and a short one and a second, lower top; the numbers of each come from a
  source of their own (`gentle`, `off`, `aside`, `low`, `small`). `CFG.hillFolds` bends their lines by a slow noise: over some 55 m they fold and get cliffs. `onHill` and the trails go by a circle
  round each top (`tops`), not by the real outline. The large round heights some maps still have are no hills but the broad land between valleys (`valleyDepth`).
- Climbing costs stamina by grade times the pace the hill leaves you (`climb` in `src/body.js`, `CFG.climbEffort`), so 40 m of height takes a half to two thirds of the bar at a
  run whether it is steep or not; at a walk (exhausted) it costs nothing, so no spell of exhaustion lasts over 16 s on any slope. After a change to the land or to these numbers run
  `npm run stamina` (`test/stamina.js`, no pass or fail): the game's own `moveBody` runs 100 courses a format in Node, by the quickest line, by the trails and straight, and tables
  the time exhausted and the share of the limit. Wanted: `quickest` and `trails` never exhausted on nine courses in ten, and the level-ground table as it was.
- A trail finds its own way over the land (`easeClimb()` in `src/world.js`, `EASY`): the easiest line within 75 m of where it was laid. Junctions, foxes and
  buildings ask for gentle ground (`slopeAt`, `fallAt`), and which places a path joins counts a metre of height as four along (`wayTo`).

## Conventions

- World generation is deterministic per seed: draw only from `rng` / `noise` in `src/config.js`,
  or from a source of its own made from the seed (`mulberry32(seed ^ …)`, as the pools do).
- `src/world.js` is data only (no rendering); `src/scene.js` and `src/gfx/` draw it.
- No image or model files: textures are painted in `src/gfx/textures.js`, shapes are built in code. (`public/share.jpg` is no game asset: only the page's `og:image` names it, for links shared elsewhere.)
- The installed Three.js is r188. Check `node_modules/three/src` before relying on an API from
  memory (for example `PCFSoftShadowMap` is still exported, but only gives a warning and `PCFShadowMap`).
- Two modes must keep working: Arcade (assists) and Simulation (clock, compass and audio only:
  no signal meter, no on-air display, no position or found foxes on the map).
