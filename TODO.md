# To do

Open tasks only, a line or two each. What was done, measured or tried belongs in the commit, or in `CLAUDE.md` if the next one needs it.

- **Loading in Firefox.** Make the materials of `src/gfx/terrain.js` before the world, so that their shaders are asked for sooner (guess: up to 1 s on Classic).
  The streams' and the pools' water could share one shader (0.15 s).
- **Loading everywhere.** Making the world in a worker while the textures are painted would save some 0.3 s, but the rest reads `src/world.js` as live data.
- **Loading, not measured.** A slow computer; Classic's larger map with cold shaders; whether a Sprint race hitches when a new kind of thing first comes into view.
- **Pools with angular shores.** Where a stream lets its pool down far, the ground's net cuts the water off along straight edges: Foxoring 120 at -494, 359 (worst), Sprint 47 at 11, -161.
- **Trees that dim or brighten as they turn into their far pictures.** Little on most; the worst single trees are 35 to 50 levels of 255 off, facing the sun.

## Not checked since the fixes by the rules (December 2026)

- **By ear:** the start on 2 m (hiss against tone), Sprint's hiss at the start (6 dB louder), the beacon's beep.
- **By hand:** a finish with the mouse held, and the lesson past its second step.
- **By eye:** the number plates while moving and at `medium` and `low`; Sprint's ground wires on other courses.
- **The graphics card's time** on Classic's larger map (8 % more triangles in open views at `high`, 13 % at `low`).
- **The small map** still draws only every other contour.
- **Sprint's winning time** should be 15 minutes (S4.3); a run that knows every place takes 5.4 to 9.7.
