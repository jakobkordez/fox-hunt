# Fox Hunt

Browser game about amateur radio direction finding (ARDF). Three.js + WebAudio, bundled with Vite.
See README.md for the file map.

## Running and checking

- Dev server: `npm run dev` (port 5173, also the `fox-hunt` entry in `.claude/launch.json`).
- **Always test with `?mute=1`** when loading the game in the built-in Browser pane, and close the
  tab when done. The game is all audio; the owner found unmuted test runs far too loud.
- The Browser pane throttles animation frames when hidden, so do not time things with the frame
  loop. Step the simulation yourself: `window.ardf.update(1 / 60)` in a loop.
- `window.ardf` exposes `CFG`, `S` (live state), `world`, `player`, `keys`, `begin(mode)`,
  `update(dt)`, `render()`, `receiverLevel()`, `activeFox()`, `surfaceAt(x, z)`.
- Pointer lock does not engage under automation; mouse-look cannot be tested that way.
- A fixed course for comparisons: `?seed=336359053&course=sprint&mode=arcade&mute=1`.

## Conventions

- World generation is deterministic per seed: draw only from `rng` / `noise` in `src/config.js`.
- `src/world.js` is data only (no rendering); `src/scene.js` draws it.
- Two modes must keep working: Arcade (assists) and Simulation (clock, compass and audio only:
  no signal meter, no on-air display, no position or found foxes on the map).
