# Speed, bugs and graphics: what would help

An exploration from 29 December 2026, on commit c53ad76. The question was whether another language would make the game faster, sounder or better looking. Of what is proposed here, the three lines in the search and the first part of the type checking have been made, and WebGPU has been tried on one scene outside the game.

## In short

| Idea | What it would give | What it costs | Verdict |
|---|---|---|---|
| Leave off early when cutting corners | The whole search for the quickest way 10 to 16 % faster, with the same result | Three lines | Done |
| Type checking with JSDoc, no conversion | Misspelt fields and wrong arguments found before the code runs | A type for each piece of `src/world.js`, then file by file | Begun: eight files are checked |
| The search in a worker | A race never shares its thread with the search | The world made twice: 0.7 to 1 s and some 100 MB more in Classic | Later, if at all |
| WebGPU | In a trial scene: nothing. 39 to 40 % slower on the card, and later with the first picture | All shaders written anew, and WebGL 2 kept working | No, not now |
| Another language | Little for these three aims | A rewrite | No |

## 1. Type checking

Tried with TypeScript 6.0.3, reading the `.js` files as they are (`allowJs`, `checkJs`, `noEmit`). It takes 1 to 3 seconds. Three.js brings no types of its own and none were installed, so whatever comes from it went unchecked.

| Setting | `config.js`, `state.js`, `world.js` and what they import | The whole game |
|---|---|---|
| Loose | 44 complaints | 331 |
| Loose, with `strictNullChecks` | not counted | 1142 |
| Loose, with `noImplicitAny` | not counted | 5025 |
| `strict` | 947 | 5746 |

I read most of the 44 and some 120 of the rest, and saw no certain fault. They come from the checker guessing a type too narrowly: a list that holds two kinds of thing, or an object that gets more fields later.

### What it would catch

Thirteen mistakes were put into a copy, one a line: misspelt fields of `S`, `CFG`, `FORMATS`, a fox, a tree, a pool, a stream's point and `surfaceAt()`; a missing argument; `S.audio` used before there is one; a field read from what `poolAt()` gives; a mode that does not exist.

| Setting | Found |
|---|---|
| Oxlint, as now | 0 |
| Loose | 1 |
| Loose, with `strictNullChecks` | 2 |
| Loose, with `noImplicitAny` | 6 |
| `strict` | 7 |

- **The loose setting is hardly worth having.** In a `.js` file it lets any field of an object literal pass, `S.stamnia` too. `noImplicitAny` is what stops that.
- **Even `strict` missed six**, among them the misspelt field of a fox, a tree, a pool and a stream's point. Those lists begin empty, so their contents have no type until somebody writes one down. The missing argument and the mode `'arcad'` need written types as well.
- So the work is in describing the data: `Fox`, `Tree`, `Trail`, `Stream`, `StreamPoint`, `Pool`, `Crossing`, `Cabin`, `Hill`, and the state `S`.

### What it would not catch

- Anything in GLSL.
- A course that breaks a rule, or a tree that changes colour in the distance. `npm test` and measuring do that.
- The missing import of `COURSE_MARK` that once broke every finish: Oxlint finds that kind already.

### What has been done

- `npm run types` (TypeScript 7.1.2, half a second) checks, as strictly as it can, every file that begins with `// @ts-check`. `npm run build` and the checks on GitHub run it too.
- The types of the data are in `src/types.d.ts`. The fields of the world's data were read off the real thing, on 14 courses of every format. `world.js` names those types on what it exports, but is not checked itself.
- Checked so far: `random.js`, `config.js`, `state.js`, `corridors.js`, `vhfPath.js`, `body.js`, `receiver.js` and `run.js`, then `quickest.js`, `twoMetres.js` and `analysis.js`. No fault was found in them.
- Of the thirteen planted mistakes it now finds all thirteen, in a file that is checked. In one that is not, still none. Of 21 more, planted in the last three files and at a call from another, it finds all 21.
- Only comments were added to the source: the built game is the same to the last byte.

Next, best when one of them is changed anyway: `hud.js`, `menu.js` and `map.js`. Files that use Three.js need its types first (`@types/three`). Leave `textures.js` and `plants.js` (970 and 740 complaints) for last, or out.

## 2. The search for the quickest way

### Where the time goes

Measured in Node 24 on this machine, one course at a time, all in one go.

| Format | Courses | Making the world | The net | Ways and corners | Running the four best | Search in all |
|---|---|---|---|---|---|---|
| Sprint | 6 | 0.24 to 0.38 s | 0.03 to 0.05 s | 0.6 to 1.0 s | 0.25 to 0.39 s | 0.9 to 1.5 s |
| Foxoring | 4 | 0.56 to 0.64 s | 0.09 to 0.11 s | 1.5 to 2.4 s | 0.6 to 0.8 s | 2.3 to 3.3 s |
| Classic | 6 | 0.7 to 1.0 s | 0.16 to 0.23 s | 2.5 to 4.8 s | 0.85 to 1.2 s | 3.6 to 6.2 s |

In "Ways and corners" on Classic 336359053, 72 % is `cutCorners()` and only 20 % the search over the net (`from()`). Asking what the ground is like, `surfaceAt()`, takes 41 %, most of it in finding how far the nearest trail or stream is.

### Three lines that make it faster

`cutCorners()` asks what each straight piece takes and then keeps only the quickest. `straight()` used to measure the piece to its end, even when it was already slower than the best one known. Now it stops there:

```diff
-  function straight([ax, az], [bx, bz]) {
+  function straight([ax, az], [bx, bz], before, most) {
     …
       t += d / (CFG.runSpeed * …);
+      if (before + t >= most) return Infinity;
       was = now;
     …
-        const e = t[i] + straight(line[i], line[j]);
+        const e = t[i] + straight(line[i], line[j], t[i], t[j]);
```

| Course | `findWay()` before | With it | Saved |
|---|---|---|---|
| Sprint 1 | 1.25 s | 1.04 s | 17 % |
| Foxoring 3 | 3.10 s | 2.52 s | 19 % |
| Classic 336359053 | 4.05 s | 3.55 s | 12 % |
| Classic 1 | 4.96 s | 3.54 s | 29 % |
| Classic 4 | 5.27 s | 4.71 s | 11 % |
| Classic 3 | 6.15 s | 3.54 s | 42 % |

The times are the best of four, with six courses running side by side, so they are higher than in the table above and rough: two copies of the *same* code differed by up to 4 % on five of these courses, and by 22 % on Classic 3, so do not trust the 42 %. The running of the four best ways, about a quarter of the search, gets no faster by it.

The whole search, best of three, four courses side by side:

| Course | Before | With it | Saved |
|---|---|---|---|
| Sprint 336359053 | 0.93 s | 0.79 s | 16 % |
| Foxoring 3 | 2.72 s | 2.46 s | 10 % |
| Classic 336359053 | 3.98 s | 3.55 s | 11 % |
| Classic 1 | 4.55 s | 4.04 s | 11 % |

The ways are the same to the last digit: on 24 courses (8 Classic, 10 Sprint, 6 Foxoring), four searches each, from the start and from places on the way. `npm run stamina` does not cut corners, and its tables on 6 courses a format did not move.

Not tried: remembering what `surfaceAt()` said for places asked about again, and cutting the corners of several legs at once in several workers.

### In a worker

It works in Node: a worker thread made its own world, searched, and gave the same way to the last digit on two Classic courses. The main thread's longest gap meanwhile was 17 ms.

- **It is simpler than I first said.** I had said that the search borrows the live `S`, `player` and `keys` and would need its own copies. A worker loads its own modules, so it has its own of all three.
- **It is not quicker.** The search takes as long there as here, and the first one also waits for the world to be made. The gain is that no frame waits for it, and that a race need not hold it to 1.5 ms at a time.
- **It costs memory.** The world and the net take some 130 MB in Classic, and there would be two worlds.
- **The build grows** by some 91 kB (38 kB compressed), as the worker carries `world.js` too.

To be settled first:

- `config.js` reads the seed and the format from the page's address when it loads. A worker built into the page's own file has another address and no `localStorage`, so the seed and the format have to reach it some other way before `config.js` runs. An address without a seed gets a random one, so the page's own `seed` must be handed over, not the address.
- Whether to keep the worker, with its memory, for the whole race or only while test mode is on or the result is up.

The search only runs after a finish or in test mode, so an ordinary race never meets it. That is why this comes after the three lines above.

## 3. WebGPU

### What stands in the way

Three.js r188's `WebGPURenderer` does not take the game's shaders. `ShaderMaterial` is reported as "not compatible" and replaced by an empty material. `onBeforeCompile` is worse: the renderer never calls it, so a patched material would be drawn without its patches and without a word. Everything would have to be written again in TSL, Three.js's own shader language.

| To be ported | How much |
|---|---|
| GLSL | some 900 lines, 58 000 characters, in 11 files; the most in `terrain.js`, `shading.js` and `stage.js` |
| Places that patch a material (`onBeforeCompile = `) | 15, in 9 files |
| `ShaderMaterial`s written in full | 7 in the source, one of them the maker of all the finishing passes |
| Three.js's own chunks replaced for every material | the fog (haze and mist) and the lights (clouds' shade) |
| Calls straight to WebGL | shader readiness and fences in `stage.js`, copying the far trees' pictures in `plants.js` |

The JS and GLSL wind and clouds, which `npm run check:shaders` holds together, would need a third partner. The far trees' colours (`like`) were measured against the present light, so they would have to be checked and perhaps measured again.

### What it was hoped to give

- **Loading.** `compileAsync()` builds through `createRenderPipelineAsync()`, which says when each shader is ready. Firefox cannot say that in WebGL, and much of `stage.js` works round it. This looked like the likeliest gain. In the trial below it did not show in Chrome, and in Firefox it could not be measured.
- **Speed.** Less than hoped. A wood costs the pixels of its leaves, and compute shaders do not make those cheaper. The game already leaves out single trees that are out of view and draws near ones first. Doing that on the card would save the processor's time, not the card's.
- **Looks.** Three.js has ready-made passes for its WebGPU renderer, such as ambient occlusion (`GTAONode`), reflections (`SSRNode`) and antialiasing over time (`TRAANode`). Each costs card time that a wood does not have to spare at `high`. Antialiasing over time could take the grain out of thin leaves, but tends to smear what moves in the wind.

### Who has it

By the WebGPU group's own list, edited on 2 October 2026, it is on by default in:

| Browser | Where | Not yet |
|---|---|---|
| Chrome, Edge | Windows (x86/x64), macOS and ChromeOS from 113; Android 12+ from 121 on most chips; Linux from 144 (newer Intel) and 147 (NVIDIA on Wayland) | Windows on ARM, other Linux |
| Firefox | Windows from 141; Macs with Apple silicon from 145, on every macOS from 147 | Linux, Intel Macs, Android |
| Safari | macOS, iOS and iPadOS 26 | older systems |

`WebGPURenderer` can also draw with WebGL 2 (`forceWebGL`), so one set of TSL shaders could serve both. It is not as fast as the present renderer (below), so players without WebGPU would be worse off.

### The trial, and what came of it

A beech wood with grass, 1920 x 1080, 4 samples, one shadow map of 2048, 1.1 million triangles in 275 draw calls. The shapes are stand-ins, not the game's, with leaf light, wind, haze and soft edges in every version:

- **now**: `WebGLRenderer` with patched GLSL, as in the game
- **WebGPU**: `WebGPURenderer` with the same thing written in TSL
- **fallback**: that one, forced to WebGL 2

On an AMD RX 6700 XT, in Chrome 156 on Windows:

| | Now | WebGPU | Fallback |
|---|---|---|---|
| The card's time a frame, fastest tenth | 2.95 ms | 4.13 ms (+40 %) | 3.34 ms (+13 %) |
| The same, measured again another time | 2.95 ms | 4.11 ms (+39 %) | 3.34 ms (+13 %) |
| 120 frames back to back, a frame | 3.27 ms | 4.53 ms (+38 %) | 3.76 ms (+15 %) |
| 2.5 times the trees, fastest tenth | 4.05 ms | 5.18 ms (+28 %) | 4.34 ms (+7 %) |
| The processor's time in `render()`, median | 0.90 ms | 1.33 ms | 1.65 ms |
| First finished picture, new shaders | 0.62 s | 1.70 s | 1.51 s |
| The same, measured again | 0.67 s | 1.36 s | 1.20 s |

The present renderer, measured twice in each round, differed from itself by less than 0.5 % in the fastest tenth.

By the three limits set before the trial:

1. Fallback no more than 5 % slower: **no**, 7 to 15 %.
2. WebGPU clearly faster, or clearly sooner with the first picture: **no**, it was slower in both.
3. Edges as soft: **yes**, but only past the renderer's own last pass. That one leaves dark specks along the leaves, as it works with an alpha that soft edges leave under 1.

In Firefox, run without a window, the fallback was slower too (+10 % a frame, first picture after 2.96 s instead of 2.01 s). It gave no WebGPU there, so the hoped-for gain in its loading is **not measured**.

So the game stays with `WebGLRenderer`. What the trial does not say:

- how other cards do: it was one card, one driver, one view
- what WebGPU could do with another design, such as choosing on the card what to draw. This was the same scene drawn the same way
- why WebGPU was slower. Most of the extra time goes into the pixels of the main picture; the reason was not found
- part of the later first picture may be the port's: Three.js left about a third of the shaders to the first frame, where the present version asks for them ahead. Without asking ahead, the present version was still sooner (0.94 s)

It is worth another look when Three.js's WebGPU renderer has caught up, or when Firefox has WebGPU everywhere. The pitfall that costs most time then: that renderer draws a shadow map once for each frame of the browser, not at each `render()`, so whoever steps it by hand measures too little.

## What came after

`npm run race` plays whole races in a real browser and stops at any error on the page, which neither `npm test` nor the types can see. Tried with four planted faults, among them the missing import that once broke every finish on the live site: it found each.

## Order

1. The three lines in `src/quickest.js`: done.
2. `npm run types`, the small files and types for the world's data: done.
3. Types for `quickest.js`, `twoMetres.js` and `analysis.js`: done.
4. The WebGPU trial: done, and against it.
5. The worker, if the search is still in the way.

## Sources

- [gpuweb: Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status), for the browsers.
- [Three.js manual: WebGPURenderer](https://threejs.org/manual/en/webgpurenderer.html), for custom materials. Seen only as a search result, as the page could not be opened; checked against the source of r188 in `node_modules/three/src`.
- All other numbers were measured or counted here. The scripts were throwaway ones and are not in the repo. The pages of the WebGPU trial, with its pictures and raw numbers, were on the local branch `worktree-agent-a15c7c366593865af` (`trial/webgpu/`), which was not pushed.
