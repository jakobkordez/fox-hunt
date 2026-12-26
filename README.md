# Fox Hunt

A 3D game about amateur radio direction finding (ARDF) on the 80 m band, played in the browser.
Five hidden transmitters ("foxes") take turns on one frequency. You find them with a direction
finding receiver, a map and a compass, then home in on the finish beacon.

Status: prototype.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` writes a static site to `dist/` that can be
hosted anywhere; `npm run preview` serves that build locally.

## Playing

How to play, the keys and the map symbols open from the start, pause and result screens, and H lists
the keys during a run. In short: the receiver's ferrite rod gives a sharp null when it points at the
fox (or directly away), and the two sense buttons tell you which of the two it is.

- **Arcade** shows a signal meter, the antenna pattern, who is on air, your stamina, and your position
  and the foxes you have found on the map.
- **Simulation** gives you a clock, a compass, a plain map and your ears.
- **Sprint** is five foxes with 12 second turns on a map 800 m across; **Classic** is five foxes with
  60 second turns on a map 1600 m across.

A course is fully described by its URL: `?seed=…&course=sprint|classic&mode=arcade|sim`.

Settings (graphics, volume, mouse sensitivity, receiver, key list, test mode) open from the same
screens and are remembered. Graphics are on Auto: full detail, and a step down if the game runs slowly.
Hold it at High, Medium or Low there, or in the URL: `?quality=auto|high|medium|low`.

## Code

Three.js for rendering, WebAudio for all sound (everything is synthesised), no other runtime
dependencies. Vite is the dev server and bundler.

| File | What it holds |
|---|---|
| `src/config.js` | tunables, race formats, seeded random sources |
| `src/world.js` | terrain, course setting, everything on the map (data only) |
| `src/scene.js` | places the camera and draws a frame |
| `src/gfx/stage.js` | renderer, sky, clouds and their shade on the land, sun and shadows, haze and valley mist |
| `src/gfx/quality.js` | the graphics levels (high, medium, low), and the automatic mode that picks one by how fast the game runs |
| `src/gfx/textures.js` | every texture, painted at load time (no image files) |
| `src/gfx/terrain.js` | ground, the land beyond the map, trails, streams, marsh pools |
| `src/gfx/shading.js` | canopy shade, crown lighting, smooth leaf edges, wind sway and the near/far tree change, added to materials with `dress()` |
| `src/gfx/horizon.js` | hills and mountains on the horizon, drawn around the camera |
| `src/gfx/banks.js` | what grows at the water's edge: rushes, sedge, marsh marigolds, butterbur |
| `src/gfx/crossings.js` | stones along the streams and round their springs; where a stream meets a trail, the pipe or stone drain it runs through, or a ford's stepping stones |
| `src/gfx/finish.js` | the last touches on the finished picture: sun shafts and glare, glow round bright light, colour grading |
| `src/gfx/contact.js` | soft dark patches on the ground under trees and buildings |
| `src/gfx/plants.js` | trees (detailed up close; far away, pictures of those same shapes on crossed cards), ferns, sedge, grass |
| `src/gfx/floor.js` | what lies on the forest floor near you: dead branches, leaves and needles, moss, cones, mushrooms |
| `src/gfx/life.js` | small things that move: falling leaves, midges over the marsh pools, butterflies, a circling bird of prey, passing flocks, splashes and rings on the water, motes in the sunbeams |
| `src/gfx/props.js` | buildings and outbuildings, hunting stands, log stacks, boulders, fences, tapes, gates, control flags |
| `src/gfx/receiverModel.js` | the two receivers at the side of the view: ferrite rod and loop (they differ in looks only) |
| `src/gfx/instancing.js` | patches of repeated shapes, hidden when out of range |
| `src/receiver.js` | antenna patterns and signal strength |
| `src/audio.js` | Morse keying, receiver audio, footsteps, ambience |
| `src/body.js` | movement, collisions, stamina |
| `src/map.js` | the orienteering map |
| `src/boot.js` | where the page starts: brings the game in part by part and shows how far it is |
| `src/fail.js` | the screen that says why the game cannot run |
| `src/menu.js` | start, pause and result screens, how to play, settings |
| `src/hud.js` | the HUD: clock, compass, receiver readouts, meters, list of keys |
| `src/state.js` | everything that changes while you play |
| `src/run.js` | saves the run in progress, and takes it up again after a refresh |
| `src/main.js` | input, race flow, frame loop |
| `test/` | `npm test`: checks that a seed still gives the same course (`snapshots.json` holds what it should be); `npm run check:shaders`: the wind and the clouds in JS and in GLSL agree |

For automated checks, `?mute=1` silences the page and `window.ardf` exposes the game state and a
deterministic `update(dt)` step.
