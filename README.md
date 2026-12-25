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

The start screen lists the controls. In short: the receiver's ferrite rod gives a sharp null when
it points at the fox (or directly away), and the two sense buttons tell you which of the two it is.

- **Arcade** shows a signal meter, the antenna pattern, who is on air and your position on the map.
- **Simulation** gives you a clock, a compass and your ears.
- **Sprint** is five foxes with 12 second turns on an 800 m map; **Classic** is 60 second turns on
  a 1600 m map.

A course is fully described by its URL: `?seed=…&course=sprint|classic&mode=arcade|sim`.

## Code

Three.js for rendering, WebAudio for all sound (everything is synthesised), no other runtime
dependencies. Vite is the dev server and bundler.

| File | What it holds |
|---|---|
| `src/config.js` | tunables, race formats, seeded random sources |
| `src/world.js` | terrain, course setting, everything on the map (data only) |
| `src/scene.js` | the 3D scene and the receiver model |
| `src/receiver.js` | antenna patterns and signal strength |
| `src/audio.js` | Morse keying, receiver audio, footsteps, ambience |
| `src/body.js` | movement, collisions, stamina |
| `src/map.js` | the orienteering map |
| `src/hud.js` | clock, compass, meters |
| `src/state.js` | everything that changes while you play |
| `src/main.js` | input, race flow, frame loop |

For automated checks, `?mute=1` silences the page and `window.ardf` exposes the game state and a
deterministic `update(dt)` step.
