// Entry point: input, the race flow (start, pause, finish) and the frame loop.

import { CFG, FOX_COLORS, COURSE_COLOR, PENCIL, LESSON, HOME, seed, formatName, query } from './config.js';
import * as world from './world.js';
import * as plants from './gfx/plants.js';
import { FINISH } from './gfx/finish.js';
import { quality } from './gfx/quality.js';
import { S, player, keys, bearings } from './state.js';
import { activeFox, receiverLevel, clock } from './receiver.js';
import { initAudio, beep, updateSound } from './audio.js';
import { canvas, resize, render, renderStats, reportShaders, stage, life } from './scene.js';
import { moveReceiver } from './gfx/receiverModel.js';
import { mapEl, mapToWorld, mapIsLarge, setMapLarge, drawMap } from './map.js';
import { $, showToast, dropToast, drawCompass, updateHud, toggleKeys } from './hud.js';
import { showScreen, showResult, hideMenus, chosenMode, chooseMode, closePane, takeCourse, readBest, keepBest, setReceiver, setTest, setVolume } from './menu.js';
import { pictureLost } from './fail.js';
import { moveBody, surfaceAt } from './body.js';
import * as run from './run.js';
import { teach, stepNumber } from './lesson.js';
import { countVisit, track } from './analytics.js';

const { foxes, finish, course } = world;

// ───────────────────────── Receiver controls, map plotting ─────────────────────────
const setGain = d => { S.gainDb = Math.max(CFG.gainMin, Math.min(CFG.gainMax, S.gainDb + d)); };
function turnVolume(by) { setVolume(CFG.volume * by); showToast(`Volume ${Math.round(CFG.volume * 100)}%`); }

function plotBearing() {
  if (S.state !== 'running' || S.placing) return;
  if (S.mode === 'arcade') {
    bearings.push({ x: player.x, z: player.z, yaw: player.yaw,
      color: S.channel === 'beacon' ? COURSE_COLOR : FOX_COLORS[activeFox().index] });
  } else {
    // Simulation: the compass gives the direction, the runner has to say where they are.
    S.placing = { yaw: player.yaw }; S.ghost = null;
    document.body.classList.add('placing');
    setMapLarge(true);
    if (document.pointerLockElement === canvas) giveMouseBack();
  }
}
function endPlacing(relock) {
  S.placing = null; S.ghost = null;
  document.body.classList.remove('placing');
  setMapLarge(false);
  if (relock) lockPointer();
}
mapEl.addEventListener('mousemove', e => { if (S.placing) S.ghost = mapToWorld(e); });
mapEl.addEventListener('mousedown', e => {
  if (!S.placing) return;
  e.preventDefault();
  if (e.button === 0) { const p = mapToWorld(e); bearings.push({ x: p.x, z: p.z, yaw: S.placing.yaw, color: PENCIL }); }
  endPlacing(true);
});

// ───────────────────────── Keyboard and mouse ─────────────────────────
const NOT_IN_LESSON = { KeyR: 'No new course in the lesson · Esc to leave it', KeyT: 'The lesson stays in Arcade', KeyX: 'No test mode in the lesson' };
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement && e.target.type === 'text' && e.code !== 'Escape') return;    // typing a course number
  const running = S.state === 'running';
  // While running, Tab and Space belong to the game. This has to cover the repeats of a held key
  // too, or the browser moves keyboard focus off the page on the first repeat.
  if (running && (e.code === 'Tab' || e.code === 'Space')) e.preventDefault();
  if (!running && (e.ctrlKey || e.metaKey || e.altKey)) return;      // in a menu, Ctrl+V and the like are the browser's
  if (e.repeat) { if (running && e.code === 'KeyQ') setGain(-CFG.gainStep); if (running && e.code === 'KeyE') setGain(CFG.gainStep); return; }
  keys.add(e.code);
  if (!/^(Key[RWASDFG]|Shift|Arrow)/.test(e.code)) forgetR();        // moving and listening go on while you make up your mind
  if (LESSON && S.state !== 'lost' && NOT_IN_LESSON[e.code]) { if (running && !e.ctrlKey && !e.metaKey) showToast(NOT_IN_LESSON[e.code], true); return; }
  switch (e.code) {
    // the receiver and the map, which are only on the screen during a race
    case 'KeyQ': if (running) setGain(-CFG.gainStep); break;
    case 'KeyE': if (running) setGain(CFG.gainStep); break;
    case 'KeyB': if (running) S.channel = S.channel === 'foxes' ? 'beacon' : 'foxes'; break;
    case 'Space': plotBearing(); break;
    case 'KeyZ': if (running) bearings.pop(); break;
    case 'Tab':                                    // open and close the big map
      if (!running) break;
      if (S.placing) endPlacing(true); else setMapLarge(!mapIsLarge());
      break;
    case 'KeyH': if (running) toggleKeys(); break;
    // the game, race or no race
    case 'Escape': escape(); break;
    case 'Minus': case 'NumpadSubtract': turnVolume(1 / 1.4); break;
    case 'Equal': case 'NumpadAdd': turnVolume(1.4); break;
    case 'KeyT':                                   // where there is a choice of mode on the screen, T presses the other button
      if (running) setMode(S.mode === 'arcade' ? 'sim' : 'arcade');
      else if (['menu', 'paused'].includes(screen())) $('modes').querySelector('[aria-pressed=false]').click();
      break;
    case 'KeyR': if (!e.ctrlKey && !e.metaKey) askNewCourse(); break;
    case 'KeyX':                                   // where the page shows what it did: the mark in a race, the note under Start and Resume, the switch in the settings
      if (running || ['menu', 'paused'].includes(screen()) || !$('settings').hidden) setTest(!S.test);
      break;
    case 'KeyV': setReceiver(S.rx === 'rod' ? 'loop' : 'rod'); showToast(S.rx === 'rod' ? 'Receiver: ferrite rod' : 'Receiver: loop'); break;
  }
});
addEventListener('keyup', e => keys.delete(e.code));
// Leaving the page (another window, another tab) pauses the race. Only the leaving itself counts: a
// page that was never in front, as in automated checks, runs on.
function leave() {
  keys.clear(); mouseSenseL = mouseSenseR = false;
  if (S.state === 'running') { pause(); S.left = true; }
}
addEventListener('blur', leave);
addEventListener('pagehide', run.save);           // a refresh, or the tab closed
document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
addEventListener('wheel', e => { if (S.state === 'running') setGain(-Math.sign(e.deltaY) * CFG.gainStep); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas || S.state !== 'running') return;
  const turn = CFG.mouseSens * CFG.mouseScale;
  player.yaw -= e.movementX * turn;
  player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - e.movementY * turn));
});
// The two mouse buttons are the two sense buttons: left turns the receiver left, right turns it right.
let mouseSenseL = false, mouseSenseR = false;
canvas.addEventListener('mousedown', e => {
  if (S.state !== 'running') return;
  if (S.placing) { endPlacing(true); return; }
  if (document.pointerLockElement !== canvas) { lockPointer(); return; }
  if (e.button === 0) mouseSenseL = true;
  if (e.button === 1) { e.preventDefault(); plotBearing(); }
  if (e.button === 2) mouseSenseR = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouseSenseL = false; if (e.button === 2) mouseSenseR = false; });

// The browser may refuse: it does for about a second after Esc, for one. The race goes on, and the next click asks again.
function lockPointer() {
  const refused = () => { if (S.state === 'running' && !S.placing) showToast('Click to look around', true); };
  try { canvas.requestPointerLock()?.catch?.(refused); } catch { /* ignore */ }
}
// Esc releases the mouse, and the browser does not let a page stop that. With the big map open it
// only closes the map and the race goes on (the next click takes the mouse back); otherwise it pauses.
let released = -Infinity;
let letGo = false;                 // the game itself has let the mouse go, for a bearing or a menu: that release may come late, and is no Esc
function giveMouseBack() { letGo = true; document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    // The browser answers late: by now a menu may be up, or a bearing being placed, and both need the cursor.
    // So does an Esc still held down: letting go of the key would end the lock, and look like another Esc.
    if (S.state !== 'running' || S.placing || keys.has('Escape')) giveMouseBack();
    return;
  }
  released = performance.now();
  const ours = letGo;
  letGo = false;
  keys.delete('Escape');           // the browser may keep the end of that key press to itself
  if (S.state !== 'running' || S.placing) return;
  if (ours) { showToast('Click to look around', true); return; }
  if (mapIsLarge()) { setMapLarge(false); showToast('Map closed · click to look around', true); } else pause();
});
// Esc as a key press. While the mouse is held it is the release above that counts, even in a browser that sends both.
function escape() {
  if (S.state !== 'running') {
    // In a pause it goes on with the run, as Enter does, but not if this press was the one that paused it. It does not count as a
    // click on the page: the browser would not start the sound for it, so a run taken up from an earlier page needs Resume, or Enter.
    if (closePane() || S.state !== 'paused' || !S.audio || performance.now() - released < 300) return;
    begin(chosenMode(), false);
    showToast('Click to look around', true);
    return;
  }
  // The mouse is not asked for here: Chrome would give it, and take it away again when the key comes up.
  if (S.placing) { endPlacing(false); showToast('Click to look around', true); return; }
  if (document.pointerLockElement === canvas || performance.now() - released < 300) return;
  if (mapIsLarge()) setMapLarge(false); else pause();
}

// ───────────────────────── Race flow ─────────────────────────
const racing = () => S.state === 'running' || S.state === 'paused';
const screen = () => $('overlay').dataset.screen;                 // the menu that is up; during a race, the last one that was
function setMode(m) {
  if (S.placing) endPlacing(true);
  S.mode = m;
  if (m === 'arcade' && S.state === 'running') S.assisted = true;
  document.body.classList.toggle('arcade', m === 'arcade');
  chooseMode(m);
  if (LESSON) return;              // its address holds the course to go back to
  try { history.replaceState(null, '', query(seed, m)); } catch { /* file:// */ }
}
const restored = run.restore();   // before the first picture, which then shows where you were
setMode(S.mode);

function begin(m, takeMouse = true) {
  if (S.state === 'lost') return;
  if (S.state === 'finished') { newCourse(); return; }
  setMode(m);
  if (takeMouse) lockPointer();
  if (!S.audio) {                  // the first click on this page: the clock starts here, and a run from before a refresh began earlier
    const ran = 0 - S.raceStart;
    S.audio = initAudio(ran);
    S.raceStart = S.audio.t0 - ran;
  }
  S.audio.ctx.resume();
  if (S.state === 'menu') track(LESSON ? 'lesson-start' : 'run-start', LESSON ? undefined : { mode: m, format: formatName });
  S.state = 'running'; S.left = false;
  // What a run counts as goes by what was on while it was run. Whatever was only tried in a menu costs nothing.
  if (m === 'arcade') S.assisted = true;
  if (S.test) S.tested = true;
  run.follow();
  forgetR(); forgetLesson();
  hideMenus();
}
function pause() {
  if (S.placing) endPlacing(false);
  S.state = 'paused';
  S.audio?.ctx.suspend();
  run.save();
  forgetR();
  showScreen('paused');
}
function finishRace() {
  S.finalTime = clock() - S.raceStart;
  S.state = 'finished';
  run.clear();
  forgetR();
  if (S.placing) endPlacing(false);
  beep(1320, 0.5);
  setTimeout(() => S.audio?.ctx.suspend(), 900);
  document.exitPointerLock?.();
  if (LESSON) { track('lesson-done'); showScreen('finished'); return; }            // no result, and nothing to keep
  const found = S.punches.length, time = S.finalTime, over = time > course.limitMin * 60;
  // A run is a Simulation run only if the assists were off all the way from the start.
  const mode = S.assisted ? 'arcade' : 'sim';
  // Classification as in a real race: more foxes first, then the faster time; over the limit does
  // not count. With nobody else on the course yet, the result to beat is your own best on it.
  const was = readBest(mode), better = !over && !S.tested && (!was || found > was.found || (found === was.found && time < was.time));
  if (better) keepBest(mode, { found, time });
  if (!S.tested) track('run-finish', { mode, format: formatName, found, minutes: Math.round(time / 60), over });
  showResult({ found, time, over, mode, was, better });
  showScreen('finished');
}
// A run that ends here is not to come back. One saved on another course is left alone.
function endRun() { if (racing()) run.clear(); }
function newCourse() {
  endRun();
  location.href = location.pathname + query((Math.random() * 1e9) >>> 0, chosenMode());
}
// R would end a run at one touch, so while there is one it has to be pressed twice. With the picture lost
// the page asks for a reload, and R is what one would press for it.
const ASK_R = 'Press R again for a new course · this run ends', ASK_MS = 3000;
let askedR = -Infinity;
function askNewCourse() {
  if (S.state === 'lost') { location.reload(); return; }
  if (!racing() || performance.now() - askedR < ASK_MS) { newCourse(); return; }
  askedR = performance.now();
  showToast(ASK_R, false, ASK_MS);
}
function forgetR() {
  if (askedR === -Infinity) return;
  askedR = -Infinity;
  dropToast(ASK_R);
}
// The lesson is another page. A run in progress has been saved by the pause and waits, unless the browser keeps
// nothing (storage off or full): then the first click only says that the run would be lost.
const ASK_LESSON = 'This run cannot be saved here · click again to leave it for the lesson', ASK_LESSON_MS = 5000;
let askedLesson = -Infinity;
function openLesson() {
  if (racing() && !run.save() && performance.now() - askedLesson >= ASK_LESSON_MS) {
    askedLesson = performance.now();
    showToast(ASK_LESSON, false, ASK_LESSON_MS);
    return;
  }
  location.href = `${location.pathname}${query(seed, chosenMode())}&lesson=1`;
}
function forgetLesson() { askedLesson = -Infinity; dropToast(ASK_LESSON); }
const onClick = (selector, fn) => { for (const b of document.querySelectorAll(selector)) b.addEventListener('click', fn); };
onClick('[data-start]', () => { if (S.state !== 'menu' || takeCourse()) begin(chosenMode()); });     // the mouse and the sound may only be taken inside the click
onClick('[data-new]', newCourse);
onClick('[data-lesson]', openLesson);
onClick('[data-first-run]', () => { location.href = location.pathname + query((Math.random() * 1e9) >>> 0, 'arcade', 'sprint'); });
onClick('[data-home]', () => { if (S.state === 'paused') track('lesson-left', { step: stepNumber() }); location.href = location.pathname + HOME; });
onClick('[data-again]', () => { endRun(); location.href = location.pathname + query(seed, chosenMode()); });
onClick('#modes button', () => { if (S.state === 'menu') setMode(chosenMode()); });

// The picture lost (fail.js), now or already while loading (boot.js): there is no race without it.
if (screen() === 'failed') S.state = 'lost';
canvas.addEventListener('webglcontextlost', () => {
  const wasRacing = racing(), kept = run.save();
  S.state = 'lost';
  S.audio?.ctx.suspend();
  document.exitPointerLock?.();
  pictureLost(wasRacing && !LESSON, kept);
});

const showFound = i => $('dot' + i).classList.add('found');
if (restored) {
  foxes.forEach((f, i) => { if (f.found) showFound(i); });
  updateHud(receiverLevel());                      // hidden behind the pause screen, but right from the first moment of Resume
}

// ───────────────────────── Loop ─────────────────────────
function update(dt) {
  if (keys.has('ArrowLeft')) player.yaw += CFG.keyTurnRate * dt;
  if (keys.has('ArrowRight')) player.yaw -= CFG.keyTurnRate * dt;
  moveBody(dt);

  // Two sense buttons. Each switches the whip in and turns the receiver a quarter turn: the left
  // one turns it left, so the loud side (red arrow) faces where you look; the right one turns it
  // right, so the loud side faces behind you. Releasing swings the rod back to forward.
  S.senseDir = (mouseSenseL || keys.has('KeyF')) ? 1 : (mouseSenseR || keys.has('KeyG')) ? -1 : 0;
  S.sense = S.senseDir !== 0;
  S.rxAngle += (S.senseDir * Math.PI / 2 - S.rxAngle) * Math.min(1, dt * 11);
  moveReceiver(dt);                                // the model in the picture, not the antenna

  // punch
  foxes.forEach((f, i) => {
    if (f.found || Math.hypot(f.x - player.x, f.z - player.z) > CFG.punchRadius) return;
    f.found = true;
    S.punches.push({ code: f.code, t: clock() - S.raceStart });
    showFound(i);
    run.save();
    beep(1760, 0.12);
    showToast(S.mode === 'arcade' ? `Fox ${i + 1} (${f.code}) found` : 'Fox found', true);
  });
  if (LESSON ? teach(dt) : Math.hypot(finish.x - player.x, finish.z - player.z) < CFG.finishRadius) { finishRace(); return; }

  run.saveNowAndThen();
  const rx = receiverLevel();
  updateSound(rx, dt);
  updateHud(rx);
}

addEventListener('resize', resize); resize();

let last = performance.now(), frameCount = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const gap = now - last, dt = Math.min(0.05, gap / 1000); last = now;
  if (S.state === 'running') { quality.feed(gap); update(dt); }
  const drawn = frameCount ? 0 : performance.now();
  render();
  if (drawn) { lap('first frame: before drawing'); laps.at(-1)[1] = Math.round(drawn); stage.renderer.getContext().finish(); lap('first frame: drawing'); setTimeout(reportShaders, 3000); ready(); countVisit(); }
  if (S.placing || ++frameCount % 3 === 0) drawMap();   // at most 20 Hz, and only when something on it has changed
  drawCompass();
}
requestAnimationFrame(frame);

// The start screen, or the pause screen of a run taken up again, comes up with the first picture. A page nobody is looking at has no frames, so there it does not wait for one.
function ready() { if (['menu', 'paused'].includes(S.state) && screen() === 'loading') showScreen(S.state); }
setTimeout(ready, 500);

// Debug handle for the console and automated checks.
window.ardf = { CFG, S, laps, world, player, keys, bearings, begin, update, render, renderStats, stage, life, plants, finish: FINISH, quality, run: { save: run.save, saved: run.saved, clear: run.clear }, receiverLevel, activeFox, surfaceAt, drawCompass, drawMap };

import { lap, laps } from './config.js';
lap('start');
