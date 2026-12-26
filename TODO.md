# To do

- **Fix the hills that look like upturned bowls.** From below, a hill is a perfect arc against the sky; on the
  map it is a neat bullseye that stands apart from the winding land around it. See course 336359053 Classic at
  20, 360 and its big map (about five plain bullseyes), and course 11 Classic at 316, -171, yaw 5.9.
  The cause, as read from the code: the hill term in `heightAt()` (`src/world.js`), where the spurs and knolls are
  also damped by 75 %. More irregular outlines and less damping would help. It changes every course: the snapshot
  has to be rewritten, the lesson's course (`LESSON_SEED`) checked again, and the places listed in `CLAUDE.md` too.
- **The Sprint map gets dense on steep land.** At 2.5 m the contours pack closely on a steep Sprint course (course 5
  Sprint, big map, north-west and centre). Paths, streams and symbols still read and nothing becomes a brown mass, but
  5 m contours on steep Sprint courses would read more easily. Short ticks also show on open slopes, which the
  "Map symbols" pane explains only for hills and hollows: word it as "ticks point downhill". The interval is set in
  `src/map.js`; a changed symbol needs its sample in `SAMPLES` and its canvas in `index.html` too.
- **A branch passes straight through a boulder.** Seen once: course 5 Sprint, the boulder at -297, -1, seen from
  -292, -1, yaw 1.5. Probably the stands in `src/world.js` leave room for trunks but not for low branches: about
  1.5 m more round large boulders would do. It moves `trees` in the snapshot.
- **The undergrowth still dissolves by the old dotted pattern.** Stumps, logs and bushes of the undergrowth fade out
  through a fixed screen of dots, at about 26 m at `low`. The brush at a thicket's edge does the same at every level:
  loose dark square dots round it, seen on course 599516731 Sprint from the start, looking up the trail (the thicket
  right of the trail, below the group of firs). The trees were mended (the far picture comes in behind the
  shape, in quarters of a pixel: `dress()` in `src/gfx/shading.js`); the undergrowth was left because it has no far
  picture to come in behind it.
