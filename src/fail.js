// The screen that says the game cannot run, in place of a blank page. It needs nothing but the page itself.

const $ = id => document.getElementById(id);
export function showFailure(title, text, detail = '') {
  $('title').textContent = title;
  $('sub').textContent = '';
  $('failText').textContent = text;
  $('failDetail').textContent = detail;
  for (const pane of document.querySelectorAll('.pane')) pane.hidden = true;
  document.body.classList.remove('menus');         // this screen is solid, and over everything
  $('overlay').dataset.screen = 'failed';
  $('overlay').classList.remove('hide');
  document.querySelector('.onFailed button').focus({ preventScroll: true });       // Enter reloads
}

// The browser can take the picture away: a graphics driver restart, or too many pages with 3D.
// Everything on the graphics card went with it, so the page has to be loaded again.
// `kept`: the run is saved, and comes back with the page (run.js).
export function pictureLost(racing, kept = false) {
  showFailure('The picture was lost', 'The browser stopped the game’s 3D graphics. The graphics driver may have restarted, or too many pages were using 3D graphics. '
    + (kept ? 'Your run is saved: reload, and it comes back paused.' : racing ? 'This run is over, but reloading gives you the same course.' : 'Reload to get the picture back, on the same course.'));
}

// Why the game did not start. A page that cannot have a WebGL 2 context is by far the likeliest
// reason; it is only asked about once something has gone wrong, as asking takes time.
export function explain(error) {
  console.error(error);
  if ($('overlay').dataset.screen === 'failed') return;       // the picture was lost first, and the page says so
  let webgl = null;
  try { webgl = document.createElement('canvas').getContext('webgl2'); } catch { /* none, then */ }
  if (!webgl) showFailure('No 3D graphics', 'Fox Hunt draws its forest with WebGL 2, and this browser could not start it. '
    + 'Use a current Chrome, Edge, Firefox or Safari, turn on hardware acceleration in its settings, close other pages with 3D graphics, then reload.');
  else {
    webgl.getExtension('WEBGL_lose_context')?.loseContext();
    showFailure('The game did not start', 'Something went wrong while the forest was being built. Reload to try again.', String(error?.message ?? error));
  }
}
