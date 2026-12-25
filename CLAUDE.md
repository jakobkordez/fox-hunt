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
  `update(dt)`, `render()`, `renderStats()` (triangles and draw calls of the last frame), `stage`
  (scene, camera, renderer, sun), `receiverLevel()`, `activeFox()`, `surfaceAt(x, z)`.
- Grass is planted a couple of squares per frame, so call `render()` about 40 times after moving
  the player before judging a screenshot. Hide `#hud`, `#map`, `#compass` for a clear view.
- Shadows fall to the north-west (the sun is in the south-east); look that way to check them.
- Pointer lock does not engage under automation; mouse-look cannot be tested that way.
- Test mode (`?test=1`, or the X key in game): endless stamina and a 14 m/s sprint; such a run is
  not saved as a best.
- A fixed course for comparisons: `?seed=336359053&course=sprint&mode=arcade&mute=1`.

## Conventions

- World generation is deterministic per seed: draw only from `rng` / `noise` in `src/config.js`.
- `src/world.js` is data only (no rendering); `src/scene.js` and `src/gfx/` draw it.
- No image or model files: textures are painted in `src/gfx/textures.js`, shapes are built in code.
- The installed Three.js is r188. Check `node_modules/three/src` before relying on an API from
  memory (for example `PCFSoftShadowMap` no longer exists).
- Two modes must keep working: Arcade (assists) and Simulation (clock, compass and audio only:
  no signal meter, no on-air display, no position or found foxes on the map).
