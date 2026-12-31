# Fox Hunt

A first-person 3D game about amateur radio direction finding (ARDF), played in the browser. ARDF is a
sport: small radio transmitters, the "foxes", are hidden in a forest, and you find them on foot with a
handheld receiver, a map and a compass. Here there are five foxes, taking turns on one frequency, in the
80 m band or, in Classic, the 2 m band, or, in Foxoring, eight weak ones that send all the time. You listen, turn until the tone fades, draw bearings on the map, run to each fox, and then
follow the finish beacon home before the time limit.

Play it: <https://ardf.jkob.cc/>

What the sport is, how bearings are taken on both bands, and what the game simplifies: <https://ardf.jkob.cc/ardf/>

![A path out of a wood towards a meadow, against the morning sun, with mountains behind, the receiver in the hand, the clock, the compass and the map](docs/forest-trail.jpg)

*A run in Assisted: fox 1 is on air, and the yellow bar shows how strongly the receiver hears it. Fox 4 has been found, and the small map has two bearings on fox 1.*

![The big map: two faint purple bearings cross at fox 4, which is circled, two orange ones cross where fox 5 must be, and there is one each for foxes 1 and 2](docs/map.jpg)

*The big map. The two purple bearings crossed at fox 4, which has been found, so they are faint now. The two orange ones say where to look for fox 5.
Foxes 1 and 2 need a second bearing, and fox 3 has none yet.*

![A view from a flowering hillside over woods and meadows in the valley to a ridged hill, with mist and mountains behind](docs/valleys.jpg)

*The land seen from a hillside of a Classic course.*

![A marsh pool among tall grass, rushes and cottongrass at the edge of a wood of spruces and pines, against the sun, with the sky and the trees mirrored in it](docs/pool.jpg)

*Streams often end in a marsh, in a pool like this one.*

There are two modes:

- **Assisted**: the game shows a signal meter, the antenna pattern, which fox is on air,
  and your position and the foxes you have found on the map.
- **Realistic**: as in a race, you have a clock, a compass, a plain map and your ears.

Both show your stamina.

And three formats, the first two with five foxes:

- **Sprint**: each fox sends for 12 seconds at a time, on a map 800 m across. Its transmitters are weaker than Classic's (a quarter of the power). Always on 80 m.
- **Classic**: each fox sends for 60 seconds at a time, on a map 1700 m across, with the foxes as far apart and from the start as the rules ask (400 m and 750 m). A long tone opens and closes its minute.
- **Foxoring**: eight weak foxes send all the time, on a map 1200 m across, and each is heard only from some 100 m. A numbered circle on the map says where to look for each. Always on 80 m.

And two bands. By the sport's rules only Classic is held on both, on the same courses:

- **80 m** (3.5 MHz): you turn for the quiet spot, the null, and a bearing is true wherever you take it.
- **2 m** (144 MHz): see [below](#on-2-m).

The menu is quick to load, as only a small piece of forest stands behind it. Start then makes the course you have chosen and hands you its map with the distance and the time limit (in Foxoring you get the map after the start), and the clock runs from "Start the clock". "Back to the menu" in a pause keeps the run: the menu has the way back to it, until you start another.

## How to play

Wear headphones: the game is played by ear. It needs a computer with a keyboard and a mouse; a phone or a tablet
without them gets a screen that says so, with the address to open on a computer, and the game is not started.
The first lesson, in the menu, teaches all this step by step with one fox, in about ten minutes. It has a small course of its own (500 m across, three foxes,
Classic's turns of a minute), always on 80 m and in Assisted.

1. **Listen.** Count the short beeps at the end of each call: one for fox 1, five for fox 5.
   In Foxoring, run to a circle first; the calls of foxes 6, 7 and 8 end in the Morse digit (−····, −−···, −−−··).
   Each fox also has a pitch of its own, a little off the others.
2. **Turn until the tone fades.** The receiver turns with you. The tone is loud with the fox to your
   side and nearly gone when it is straight ahead or straight behind. That quiet spot is what you look for (radio amateurs call it the null).
3. **Ahead or behind?** Stay turned to the quiet spot and hold the left mouse button, then the right one. Louder with the
   left: the fox is ahead. Louder with the right: it is behind.
4. **Draw bearings.** Face the fox while it sends and press Space for a line on the map. Do it again
   from another place: the fox is where the lines cross. In Realistic you click where you think you are.
5. **Find the foxes, then the finish.** Run up to a fox and it is found, in any order. In Classic it has an
   orange and white flag, in Sprint a stand with red and white stripes, in Foxoring only a small box with a short
   antenna and a stake with a red registering device; there you have to run right up to it. Then press B to hear the finish beacon, run up to its flag, go in
   between the tapes there and follow them to the finish line: that ends your run, so find your foxes first. More foxes
   beat a faster time, but a run over the time limit, or without a fox, does not count.

You start between two tapes and run to the two posts at their end before you can go where you like. No tape can be crossed.

The result screen then shows your time to each fox and a map with the way you ran, the quickest way round, and the bearings
you drew, with how many degrees they were off (the median).

**Analysis of the run**, a button there, goes through it second by second. On its map your way has the colour of the fox that
was sending as you ran each piece of it, and a ring is a stop, divided among the foxes that sent meanwhile. The timeline below has
a row for each fox with its turns, your finds and bearings, and your speed; point at it, or at the way, to see where you were at
that moment, which fox was on air and how far off it was, or play the whole run in under a minute. A table compares the legs from fox
to fox: time, metres, how much longer than the straight line, speed, time standing, and how many turns the fox you ran to had.
In Foxoring, where all send all the time, the colour is the fox that could be heard best there with the receiver turned fully up.

| Key | What it does |
|---|---|
| W S or ↑ ↓ | run forward, the way you look, and back |
| A D | step sideways, without turning |
| Shift | hold to sprint; a steady run on the flat, or a stop, gives your stamina back |
| Mouse, ← → | look and turn; the arrows turn slowly, to find the exact direction |
| Left mouse or F, right mouse or G | hold: louder if the fox is ahead, louder if it is behind |
| Mouse wheel, Q E | gain, how sensitive the receiver is: up when the tone is faint, down as you get close |
| B | listen to the foxes or to the finish beacon |
| Space or middle mouse, Z | draw a bearing, undo the last one |
| Delete or Backspace | rub out any bearing: click it on the big map |
| 1 to 5 (Foxoring: 8) | Realistic: number the line being placed, or the last one, for its fox (again takes it off) |
| B, right mouse | Realistic, while a line is being placed: B marks it for the beacon, a right-click on a line rubs it out |
| Tab | big map; also before the start (or click the map there), where it can be studied before the clock runs (not in Foxoring), and with the result |
| Esc | close the map, or pause and resume |
| H | show or hide the list of keys |
| Space, ← →, Shift with ← → | in the analysis of a run: play or pause, 5 seconds back or on, to the change of fox before or after |
| Enter, Esc | yes and no, when the game asks before something that would end or change a run |

### On 2 m

Only in Classic. The receiver has a small beam antenna instead of the rod, and is used the other way round: **swing for the loudest
direction**, and face the middle of it. Its back is nearly deaf, so there are no sense buttons (the right mouse button, G and V
do nothing). The wheel, Q and E set an attenuator, 120 dB in steps of 5: put more in as you get close, or every direction is as loud.
The settings can add a second tone, whose pitch rises with the signal; it is off at first.

On this band the wave goes by line of sight. Hills hide a fox, and things reflect it. The edge of a wood, a building or a fence close by
makes the loudest direction jump within a few steps: take several bearings as you run, and go by the middle. A steep slope far off is
harder to tell, as its direction only shifts slowly. In a valley do not trust it: climb, and look again. The first lesson is on 80 m.

What this band is modelled on, source by source, and what is still a guess: [docs/two-metres.md](docs/two-metres.md).

The game itself has the full list of keys, the map symbols and the settings, on its start and pause
screens. A run in progress survives a refresh of the page: it comes back paused.

## Run it

You need Node 20.19 or later in version 20, or 22.12 or later, and a browser with WebGL 2.

```
npm install
npm run dev
```

Then open http://127.0.0.1:5173. The open page does not reload when you edit a file: reload it by hand.

| Command | What it does |
|---|---|
| `npm run build` | runs the linter and, if it finds nothing, writes the game to `dist/`: static files that run from any folder of a static host |
| `npm run preview` | serves that build at http://127.0.0.1:4173, with the page about the sport at `/ardf/` |
| `npm run lint` | looks for mistakes in the code without running it: names nobody defined or imported, imports that are not there or not used, and the like |
| `npm run types` | checks the files that begin with `// @ts-check` against the types of the game's data: fields misspelt, arguments left out |
| `npm test` | checks that a seed still gives the same course, that the course is sound, that Auto picks the right graphics for made-up computers, and that every text has its translation (no browser needed) |
| `npm run test:update` | takes the courses as they are now for the right ones, after a change that was meant |
| `npm run race` | plays whole races in Chrome or Edge without a window, from the menu to the result and back (some 35 seconds; one of the two has to be installed) |
| `npm run check:shaders` | checks that the wind and the clouds are the same in the code and in the shaders |
| `npm run bearings` | says how far bearings on 2 m lie over 20 Classic courses, and sends a runner round by ear: Classic on both bands, Sprint on 80 m (about a minute) |
| `npm run stamina` | sends a runner round 100 courses a format and prints what the hills cost in stamina and time (a minute or two) |
| `npm run streams` | counts where the streams of 300 courses a format end, how much joining streams overlap, and names any whose water rises on its way down |
| `npm run kinds` | counts the trees of each kind over 30 courses a format, against the shares they have in Slovenia's forests (some 15 seconds); `npm run kinds -- <seed> <format>` prints where the woods of one course lie |

## As a program for Windows

The same game can be packed as a program, with [Electron](https://www.electronjs.org): the built site in a window of its own, 64-bit Windows only. It needs no connection and counts no visits.
There is no release to download yet, so for now you build it yourself, on Windows:

| Command | What it does |
|---|---|
| `npm run desktop` | builds the game and starts it in its window, from source |
| `npm run desktop:build` | makes two files in `desktop/out/`: `Fox-Hunt-Setup-<version>.exe` installs it for you alone, without asking for an administrator; `Fox-Hunt-Portable-<version>.exe` runs as it is, without installing, but takes some five seconds longer to start, as it unpacks itself each time |

Both fetch Electron the first time (some 150 MB). Publishing a release on GitHub, with the tag `v<version>` (the version in `package.json`), has GitHub build the two files and add them to it, some minutes later (`.github/workflows/desktop.yml`). A push to `main` builds neither.

- The files are not signed, so Windows warns the first time ("Windows protected your PC"): More info, then Run anyway.
- F11 is full screen, Alt+F4 closes the program, and so does Quit in the menu. A run in progress is kept, and is there at the next start.
- Best times, settings and the saved run are the program's own, in `%APPDATA%\Fox Hunt`: those of the site stay in the browser. Installed and portable share them, and removing the program leaves them there.

## Address parameters

`?seed=…&course=…` fixes the course, so a link is enough to share one. Without a seed you get a new course.

| Parameter | Values | What it does |
|---|---|---|
| `seed` | a whole number, 0 to 4294967295 | which course |
| `course` | `classic` (default), `sprint`, `foxoring` | the format |
| `mode` | `arcade` (default), `sim` | the mode: Assisted or Realistic |
| `band` | `80m` (default), `2m` | the band; only Classic has 2 m, Sprint and Foxoring are on 80 m whatever this says |
| `lang` | `en`, `sl` | the language, English or Slovenian; without it the one chosen in the settings, else the browser's |
| `quality` | `auto` (default), `ultra`, `high`, `medium`, `low` | how detailed the picture is; Auto steps down if the game runs slowly, and never goes up to Ultra |
| `resolution` | `increased`, `full` (default), `reduced`, `half` | up to twice as many pixels as the screen has, scaled down for smoother edges (never more than a 4K screen has); every pixel of the screen; or two thirds or half as many each way, enlarged and sharpened; without it, and as long as none is chosen in the settings, Auto lowers it step by step if Low is still slow |
| `smooth` | `1`, `0` | whether edges are smoothed (antialiasing), for tests, and not remembered; without it they are, but for a computer that was too slow for Auto even at half the resolution: from the next page on it goes without, until a level or a resolution is chosen in the settings |
| `rx` | `rod` (default), `loop` | which receiver you carry on 80 m; they differ in looks only |
| `play` | `play=1` | the course itself, up to the start; without it the address opens the menu with that course chosen |
| `mute` | `mute=1` | no sound, for automated checks |
| `test` | `test=1` | test mode, for developing: endless stamina, a very fast sprint, the frame rate under the clock, every fox on the map, and the quickest way from where you are through those still to find, and on 2 m the ways by which the fox on air reaches you; the run does not count |

Graphics, resolution, receiver and test mode are also in the settings, which are remembered. The address wins over them.
The view bob (the view goes up and down a little with your steps) is only in the settings; it is off at first where the system asks for reduced motion.

## How it is made

[Three.js](https://threejs.org) draws the picture, WebAudio makes the sound, and Vite is the dev server
and bundler. The game uses no image, model or sound files: every texture is painted, every shape built and
every sound synthesised by the code. The terrain, the paths, the trees and the places of the foxes all
come from the seed, so the same seed and format always give the same course.

The game online, and the page about the sport, count visits with [Umami](https://umami.is); the game also counts a few events: a run started or finished (mode,
format, band, foxes found, minutes, whether it was over the time limit), the first lesson started, done or left (at
which step), and the screen for phones shown, or passed with "Open it anyway". It uses no cookies, and sends no name, course number or position; Umami itself also notes the browser,
screen size, language and country. To have it in a build of your own, set `VITE_ANALYTICS_URL` (the address of Umami's
script) and `VITE_ANALYTICS_ID` (the website's id) in the environment of `npm run build`. Leave them out to have none.

## File map

| File | What it holds |
|---|---|
| `index.html` | the page: what it tells search engines, all styles, the HUD and the menus |
| `public/ardf/index.html` | the page "What is ARDF?", plain HTML that a phone can read too; its pictures are smaller copies of three from `docs/` |
| `public/sl/ardf/index.html` | the same page in Slovenian |
| `public/` | also what the site serves beside the game: `robots.txt`, `sitemap.xml`, the icons, `site.webmanifest`, and `share.jpg`, the picture for shared links |
| `src/config.js`, `src/random.js` | tunables, race formats, seeded random sources |
| `src/world.js` | terrain, course setting, everything on the map (data only) |
| `src/scene.js` | places the camera, with the view bob, and draws a frame |
| `src/gfx/stage.js` | renderer, sky, clouds and their shade on the land, sun and shadows, haze and valley mist |
| `src/gfx/quality.js` | the graphics levels (ultra, high, medium, low), the resolution, whether edges are smoothed, and the automatic mode that picks them by how fast the game runs |
| `src/gfx/textures.js` | every texture, painted at load time (no image files) |
| `src/gfx/soil.js`, `src/gfx/soilWorker.js` | the two paintings that take longest, the forest's soil and the trails' surface, painted beside the page |
| `src/gfx/landMaterials.js` | the materials of the ground, the trails and the water, asked for before the course is set |
| `src/gfx/terrain.js` | ground, the land beyond the map, trails, streams, marsh pools |
| `src/gfx/shading.js` | canopy shade, crown lighting, smooth leaf edges, wind sway and the near/far tree change, added to materials with `dress()` |
| `src/gfx/canopy.js` | the map of where the crowns keep the sun off |
| `src/gfx/horizon.js` | hills and mountains on the horizon, drawn around the camera |
| `src/gfx/farLand.js`, `src/gfx/farLandWorker.js` | the land on the horizon as numbers: worn down by water, lit by the sun, worked out beside the page |
| `src/gfx/banks.js` | what grows at the water's edge: rushes, sedge, marsh marigolds, butterbur |
| `src/gfx/ahead.js` | what is made before the ground, so that its shaders are built by the time they are needed |
| `src/gfx/paint.js` | paints the textures in Firefox, after most shaders have been asked for |
| `src/gfx/rocks.js` | what the stones and drains are made of |
| `src/gfx/crossings.js` | stones along the streams and round their springs; where a stream meets a trail, the pipe or stone drain it runs through, or a ford's stepping stones |
| `src/gfx/finish.js` | the last touches on the finished picture: sun shafts and glare, glow round bright light, colour grading; enlarges a picture of reduced resolution |
| `src/gfx/contact.js` | less of the sky's light where things meet: a map of what stands round you |
| `src/gfx/nooks.js` | how dark the deepest nook is, and the one knob for it, for the shaders |
| `src/gfx/plants.js` | trees (detailed up close; far away, pictures of those same shapes, from the side you see), ferns, sedge, grass |
| `src/gfx/brush.js` | how tall the brush of a thicket is, low round a fox, and whether brush hides a flag from afar |
| `src/gfx/floor.js` | what lies on the forest floor near you: dead branches, leaves and needles, moss, cones, mushrooms |
| `src/gfx/life.js` | small things that move: falling leaves, midges over the marsh pools, butterflies, a circling bird of prey, passing flocks, splashes and rings on the water, motes in the sunbeams |
| `src/gfx/props.js` | buildings (cabins, lodges, barns, hayracks, a church, a lookout tower, bee houses, ruins) and outbuildings, hunting stands, log stacks, boulders, fences, tapes, gates, the transmitters with their flags or stands and antennas |
| `src/gfx/receiverModel.js` | the receivers at the side of the view: ferrite rod and loop for 80 m (they differ in looks only), a beam for 2 m |
| `src/gfx/instancing.js` | patches of repeated shapes, hidden when out of range |
| `src/receiver.js` | antenna patterns and signal strength |
| `src/twoMetres.js` | 2 m: how a fox reaches you past hills, off slopes and off what stands close by, and the beam that hears it |
| `src/woods.js` | which kind of tree grows where, which of its shapes it takes and how it stands, and what lies on the ground under it |
| `src/vhfPath.js` | what hills, forest and distance take from a 2 m transmitter, and whether one is heard at the start |
| `src/audio.js` | Morse keying, receiver audio, footsteps, ambience |
| `src/breath.js` | the runner's breath: noise through a throat and a mouth, faster and rougher with effort |
| `src/body.js` | movement, collisions, stamina |
| `src/corridors.js` | the start and the finish corridor: what the tapes hold, and when a line is crossed |
| `src/map.js` | the orienteering map, and after the finish the way you ran |
| `src/analysis.js` | what there is to say about a run: which fox was on air where, stops, legs; numbers only |
| `src/review.js` | the analysis of a run on the screen: its map, timeline and table |
| `src/quickest.js` | the quickest way round a course, for the result's map, test mode and `npm run stamina` |
| `src/boot.js` | where the page starts: brings the game in part by part and shows how far it is |
| `src/breathe.js` | a short break in long work, for the browser |
| `src/fail.js` | the screen that says why the game cannot run |
| `src/menu.js` | the menu, the screens before the start, in a pause and at the end, how to play, settings |
| `src/ask.js` | the questions before something that ends a run or changes what it counts as: a dialog over a menu, a prompt in a race |
| `src/hud.js` | the HUD: clock, compass, receiver readouts, meters, list of keys |
| `src/state.js` | everything that changes while you play |
| `src/types.d.ts` | what the data looks like that the modules hand to one another, for `npm run types` only |
| `src/run.js` | saves the run in progress, with its route, and takes it up again after a refresh |
| `src/i18n.js`, `src/fill.js`, `src/lang/` | the languages: `sl.js` has every text in Slovenian, by its English one; a further language is one more file there |
| `src/lesson.js` | the first lesson: one fox, found step by step |
| `src/analytics.js` | counts visits and a few events with Umami, if built with its two settings |
| `src/main.js` | input, race flow, frame loop |
| `test/` | `npm test`: checks that a seed still gives the same course (`snapshots.json` holds what it should be), that made-up runs are analysed right, and that Auto ends at the right graphics level for made-up computers (`quality.js`); `npm run check:shaders`: the wind and the clouds in JS and in GLSL agree; `npm run stamina`: what the hills cost a runner; `npm run streams`: where the streams end; `npm run kinds`: how many trees there are of each kind; `npm run bearings`: how far bearings on 2 m lie |
| `jsconfig.json` | the settings of `npm run types` |
| `.oxlintrc.json` | the rules of `npm run lint` (Oxlint), with the reason beside each that needs one |
| `desktop/main.js` | the program for Windows: its window, the scheme that serves `dist/` in it, and what a page there may do |
| `desktop/electron-builder.config.js`, `desktop/package.json` | how the program is packed, and what for: Electron is installed here, not with the site |
| `.github/workflows/ci.yml` | runs the linter, both checks and the build on GitHub |
| `.github/workflows/desktop.yml` | builds the program when a release is published on GitHub, and adds it to that release |

For automated checks, `?mute=1` silences the page and `window.ardf` exposes the game state and a
deterministic `update(dt)` step.

## Licence

Made by [Jakob Kordež](https://github.com/jakobkordez), S52KJ. [MIT](LICENSE).
