# To do

- **Large round ring systems remain on some maps.** The separate hills are bent ridges now, but the broad heights
  between valleys still draw as big round sets of rings: course 2024 Classic in the east, course 5 Classic in the
  north-east. They come from `valleyDepth` in `heightAt()` (`src/world.js`), not from the hills. It changes every course.
- **More Sprint courses have a steep trail since the hills were reshaped.** Courses with a trail steeper than 0.45 over
  10 m went from 5 to 12 of 300 on Sprint (Classic 31, as before); about half the places are on or beside a hill. The
  worst is a road at 0.78 on course 20 Classic, -287, 140. A higher price for steep ground, a wider search and a wider
  way round hills in `easeClimb()` were tried and left 10 to 13 courses.
- **A few Classic streams stop short of the stream they join.** 5 of 300 courses, where it was 1: courses 18, 42 and
  206 Classic end some 6 to 10 m short, cut back beside a trail; on course 7 one runs into the limit of 800 steps.
- **The README's pictures show the land before the hills were reshaped.** `docs/forest-trail.jpg`, `docs/map.jpg`,
  `docs/valleys.jpg` and `public/share.jpg` were taken on course 336359053 a day earlier; the places still exist but
  look different, and the map in the picture is no longer the course's map.
- **A branch passes straight through a boulder.** Seen once: course 5 Sprint, the boulder at -297, -1, seen from
  -292, -1, yaw 1.5. Probably the stands in `src/world.js` leave room for trunks but not for low branches: about
  1.5 m more round large boulders would do. It moves `trees` in the snapshot.
- **The undergrowth still dissolves by the old dotted pattern.** Stumps, logs and bushes of the undergrowth fade out
  through a fixed screen of dots, at about 26 m at `low`. The brush at a thicket's edge does the same at every level:
  loose dark square dots round it, seen on course 599516731 Sprint from the start, looking up the trail (the thicket
  right of the trail, below the group of firs). The trees were mended (the far picture comes in behind the
  shape, in quarters of a pixel: `dress()` in `src/gfx/shading.js`); the undergrowth was left because it has no far
  picture to come in behind it.
- **Switch the visit counting on.** `src/analytics.js` is in place and off: it needs Umami's script address and the
  website id from the owner, set as `VITE_ANALYTICS_URL` and `VITE_ANALYTICS_ID` for Production in Vercel, and a new
  deploy. Then check once on the live site, without `mute=1`, that `run-finish` still arrives after a refresh in mid-run.
- **Shader compiling is the largest wait before the first picture.** It is the bulk of `first frame: drawing` in
  `ardf.laps` (about 0.35 s on Sprint and 0.5 s on Classic on a fast desktop). One untested lead: ask for the far-tree
  pictures' shader before the textures are painted, so that it is ready when `takePictures` needs it (it now waits 110
  to 200 ms there). That changes the order in which programs are made.
- **The stones behind a drain's mouth look like a stone stair.** Seen from the trail above, they make a stepped apron
  up to about 3 m long: plainest on course 336359053 Classic near -48, 513 and at the road near 162, 524. The ground's
  1.25 m cells do not allow a steeper bank; the roof of the drain is built in `src/gfx/crossings.js`.
- **Pine stands still show bare stems at eye level.** The young pine has 48 triangles and a crown that starts high:
  see course 336359053 Sprint at 315, -105, worst at `low` and `medium`. About 20 more triangles a pine would give it
  whorls of dead branches at eye level (`pole` shapes in `src/gfx/plants.js`); the limit so far was no more triangles
  and no more leaf-card area than before.
