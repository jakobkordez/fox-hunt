# To do

- **Fix the hills that look like upturned bowls.** From below, a hill is a perfect arc against the sky; on the
  map it is a neat bullseye that stands apart from the winding land around it. See course 336359053 Classic at
  20, 360 and its big map (about five plain bullseyes), and course 11 Classic at 316, -171, yaw 5.9.
  The cause, as read from the code: the hill term in `heightAt()` (`src/world.js`), where the spurs and knolls are
  also damped by 75 %. More irregular outlines and less damping would help. It changes every course: the snapshot
  has to be rewritten, the lesson's course (`LESSON_SEED`) checked again, and the places listed in `CLAUDE.md` too.
