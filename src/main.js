// Entry point: input, the race flow (start, pause, finish) and the frame loop.

import { CFG, FOX_COLORS, COURSE_COLOR, PENCIL, LESSON, HOME, seed, formatName, bandName, VHF, query } from './config.js';
import * as world from './world.js';
import * as plants from './gfx/plants.js';
import { FINISH } from './gfx/finish.js';
import { quality } from './gfx/quality.js';
import { S, player, keys, bearings } from './state.js';
import { activeFox, receiverLevel, clock, pathsHere } from './receiver.js';
import { initAudio, beep, updateSound } from './audio.js';
import { canvas, resize, render, renderStats, reportShaders, arrange, firstShaders, countReady, cardDone, drawReady, stage, life } from './scene.js';
import { moveReceiver } from './gfx/receiverModel.js';
import { mapEl, mapToWorld, lineAt, mapIsLarge, setMapLarge, drawMap } from './map.js';
import { $, showToast, dropToast, standToast, drawCompass, updateHud, toggleKeys } from './hud.js';
import * as menu from './menu.js';
import { showScreen, showResult, routeKey, hideMenus, chosenMode, chooseMode, closePane, takeCourse, readBest, keepBest, setReceiver, setPitch, setTest, setVolume } from './menu.js';
import { pictureLost } from './fail.js';
import { moveBody, surfaceAt } from './body.js';
import * as run from './run.js';
import { teach, stepNumber } from './lesson.js';
import { prepare } from './twoMetres.js';
import { inSlices } from './quickest.js';
import { countVisit, track } from './analytics.js';
import { tr, codeOf } from './i18n.js';

const { foxes, finish, course } = world;

// ───────────────────────── Receiver controls, map plotting ─────────────────────────
const setGain = d => { S.gainDb = Math.max(CFG.gainMin, Math.min(CFG.gainMax, S.gainDb + d)); };
function turnVolume(by) { setVolume(CFG.volume * by); showToast(tr('Volume {n}%', { n: Math.round(CFG.volume * 100) })); }

function plotBearing() {
  if (S.state !== 'running' || S.placing) return;
  if (S.mode === 'arcade') {
    bearings.push({ x: player.x, z: player.z, yaw: player.yaw,
      color: S.channel === 'beacon' ? COURSE_COLOR : FOX_COLORS[activeFox().index] });
  } else {
    // Simulation: the compass gives the direction, the runner has to say where they are.
    openForCursor({ yaw: player.yaw, color: PENCIL });
  }
}
// Both modes: the big map with a cursor that only rubs lines out. The same key closes it. A line being placed is left alone: there a right-click rubs out.
function rubOut() {
  if (S.state !== 'running') return;
  if (S.placing) { if (S.placing.rubs) endPlacing(true); return; }
  if (bearings.length) openForCursor({ rubs: true }); else showToast(tr('No lines to rub out'), true);
}
function openForCursor(placing) {
  S.placing = placing; S.ghost = null;
  document.body.classList.add('placing');
  setMapLarge(true);
  if (document.pointerLockElement === canvas) giveMouseBack();
}
function endPlacing(relock) {
  S.placing = null; S.ghost = null;
  document.body.classList.remove('placing');
  setMapLarge(false);
  if (relock) lockPointer();
}
// Simulation: the player says whom a line is for, the one being placed or else the last one. The same key again takes it back.
function nameLine(color) {
  if (S.placing?.rubs) return;
  const other = line => line.color === color ? PENCIL : color;
  if (S.placing) { S.placing = { ...S.placing, color: other(S.placing) }; return; }        // the map shows it
  const last = bearings.at(-1);
  if (!last) return;
  last.color = other(last);
  showToast(last.color === PENCIL ? tr('Last line: no number') : tr('Last line: fox {n}', { n: FOX_COLORS.indexOf(color) + 1 }), true);
}
mapEl.addEventListener('mousemove', e => { if (S.placing) S.ghost = mapToWorld(e); });
mapEl.addEventListener('mousedown', e => {
  if (!S.placing) return;
  e.preventDefault();
  const { rubs } = S.placing;
  if (rubs && e.button !== 0 && e.button !== 2) return;
  const p = mapToWorld(e), line = (rubs || e.button === 2) && lineAt(p);
  if (line) { bearings.splice(bearings.indexOf(line), 1); return; }           // rubbed out, and the map stays for the next
  if (e.button === 0 && !rubs) bearings.push({ x: p.x, z: p.z, ...S.placing });
  endPlacing(true);
});

// ───────────────────────── Keyboard and mouse ─────────────────────────
const NOT_IN_LESSON = { KeyR: tr('No new course in the lesson · Esc to leave it'), KeyT: tr('The lesson stays in Arcade'), KeyX: tr('No test mode in the lesson') };
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement && e.target.type === 'text' && e.code !== 'Escape') return;    // typing a course number
  const running = S.state === 'running';
  // While running, Tab, Space and Backspace belong to the game. This has to cover the repeats of a held key
  // too, or the browser moves keyboard focus off the page on the first repeat.
  if (running && ['Tab', 'Space', 'Backspace'].includes(e.code)) e.preventDefault();
  if (!running && (e.ctrlKey || e.metaKey || e.altKey)) return;      // in a menu, Ctrl+V and the like are the browser's
  if (e.repeat) { if (running && e.code === 'KeyQ') setGain(-CFG.gainStep); if (running && e.code === 'KeyE') setGain(CFG.gainStep); return; }
  keys.add(e.code);
  if (e.code !== asked && !/^(Key[WASDFG]|Shift|Arrow)/.test(e.code)) forgetAsked();        // moving and listening go on while you make up your mind
  if (LESSON && S.state !== 'lost' && NOT_IN_LESSON[e.code]) { if (running && !e.ctrlKey && !e.metaKey) showToast(NOT_IN_LESSON[e.code], true); return; }
  const number = /^(?:Digit|Numpad)([1-5])$/.exec(e.code)?.[1];
  if (number && running && S.mode === 'sim' && !e.ctrlKey && !e.metaKey && !e.altKey) nameLine(FOX_COLORS[number - 1]);
  switch (codeOf(e)) {
    // the receiver and the map, which are only on the screen during a race
    case 'KeyQ': if (running) setGain(-CFG.gainStep); break;
    case 'KeyE': if (running) setGain(CFG.gainStep); break;
    case 'KeyF': if (running && VHF) setPitch(!S.pitch); break;      // on 80 m it is held: a sense button (update)
    case 'KeyB':                                   // while a line is being placed it is that line's B
      if (S.placing && !S.placing.rubs) nameLine(COURSE_COLOR); else if (running) S.channel = S.channel === 'foxes' ? 'beacon' : 'foxes';
      break;
    case 'Space': plotBearing(); break;
    case 'KeyZ': if (running) bearings.pop(); break;
    case 'Delete': case 'Backspace': rubOut(); break;      // a small keyboard may have only one of them
    case 'Tab':                                    // open and close the big map
      if (!running) { if (routeKey()) e.preventDefault(); break; }
      if (S.placing) endPlacing(true); else setMapLarge(!mapIsLarge());
      break;
    case 'KeyH': if (running) toggleKeys(); break;
    // the game, race or no race
    case 'Escape': escape(); break;
    case 'Minus': case 'NumpadSubtract': turnVolume(1 / 1.4); break;
    case 'Equal': case 'NumpadAdd': turnVolume(1.4); break;
    case 'KeyT':                                   // where there is a choice of mode on the screen, T presses the other button
      if (running) { if (S.mode === 'arcade') setMode('sim'); else if (S.assisted || sure('KeyT')) setMode('arcade'); }
      else if (['menu', 'paused'].includes(screen())) $('modes').querySelector('[aria-pressed=false]').click();
      break;
    case 'KeyR': if (!e.ctrlKey && !e.metaKey) askNewCourse(); break;
    case 'KeyX':                                   // where the page shows what it did: the mark in a race, the note under Start and Resume, the switch in the settings
      if (running && !S.test && !S.tested && !sure('KeyX')) break;
      if (running || ['menu', 'paused'].includes(screen()) || !$('settings').hidden) setTest(!S.test);
      break;
    case 'KeyV':                                   // on 2 m there is one receiver to carry
      if (VHF) break;
      setReceiver(S.rx === 'rod' ? 'loop' : 'rod'); showToast(S.rx === 'rod' ? tr('Receiver: ferrite rod') : tr('Receiver: loop')); break;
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
  if (e.button === 0) { mouseSenseL = true; if (VHF) setPitch(!S.pitch); }
  if (e.button === 1) { e.preventDefault(); plotBearing(); }
  if (e.button === 2) mouseSenseR = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouseSenseL = false; if (e.button === 2) mouseSenseR = false; });

// While a race runs without the mouse, a message says how to get it back, and stays. It comes at once when the
// browser refuses or the mouse has been let go, and otherwise after half a second, as the browser takes a moment to answer.
const LOOK_WAIT = 500, MAP_CLOSED = tr('Map closed · click to look around');
let heldAt = 0;                    // when the mouse was last where it belongs; -Infinity: say it now
let byKeys = false;                // turning with the arrow keys: such a player needs no telling, until the mouse is next held or let go
function tellLook() {
  const now = performance.now();
  if (document.pointerLockElement === canvas) byKeys = false;
  else if (keys.has('ArrowLeft') || keys.has('ArrowRight')) byKeys = true;
  if (document.pointerLockElement === canvas || S.placing || !canvas.requestPointerLock) heldAt = now;
  standToast(!byKeys && now - heldAt > LOOK_WAIT ? tr('Click to look around') : '');
}
// The browser may refuse: it does for about a second after Esc, for one. The race goes on, and the next click asks again.
function lockPointer() {
  const refused = () => { heldAt = -Infinity; };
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
    else { standToast(''); dropToast(MAP_CLOSED); }
    return;
  }
  released = performance.now();
  const ours = letGo;
  letGo = false;
  keys.delete('Escape');           // the browser may keep the end of that key press to itself
  if (S.state !== 'running' || S.placing) return;
  if (ours) { heldAt = -Infinity; return; }
  if (mapIsLarge()) { setMapLarge(false); showToast(MAP_CLOSED, true); } else pause();
});
// Esc as a key press. While the mouse is held it is the release above that counts, even in a browser that sends both.
function escape() {
  if (S.state !== 'running') {
    // In a pause it goes on with the run, as Enter does, but not if this press was the one that paused it. It does not count as a
    // click on the page: the browser would not start the sound for it, so a run taken up from an earlier page needs Resume, or Enter.
    if (closePane() || S.state !== 'paused' || !S.audio || performance.now() - released < 300) return;
    begin(chosenMode(), false);      // which also says how to get the mouse back
    return;
  }
  // The mouse is not asked for here: Chrome would give it, and take it away again when the key comes up.
  if (S.placing) { endPlacing(false); heldAt = -Infinity; return; }
  if (document.pointerLockElement === canvas || performance.now() - released < 300) return;
  if (mapIsLarge()) setMapLarge(false); else pause();
}

// ───────────────────────── Race flow ─────────────────────────
const racing = () => S.state === 'running' || S.state === 'paused';
const screen = () => $('overlay').dataset.screen;                 // the menu that is up; during a race, the last one that was
function setMode(m) {
  if (LESSON) m = 'arcade';        // whatever asks for another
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
  heldAt = takeMouse ? performance.now() : -Infinity;   // resumed by Esc: the mouse is not asked for, so say at once how to get it
  if (takeMouse) lockPointer();
  if (!S.audio) {                  // the first click on this page: the clock starts here, and a run from before a refresh began earlier
    const ran = 0 - S.raceStart;
    S.audio = initAudio(ran);
    S.raceStart = S.audio.t0 - ran;
  }
  S.audio.ctx.resume();
  if (S.state === 'menu') track(LESSON ? 'lesson-start' : 'run-start', LESSON ? undefined : { mode: m, format: formatName, band: bandName });
  S.state = 'running'; S.left = false;
  // What a run counts as goes by what was on while it was run. Whatever was only tried in a menu costs nothing.
  if (m === 'arcade') S.assisted = true;
  if (S.test) S.tested = true;
  run.follow();
  forgetAsked(); putBack(); forgetLesson();
  hideMenus();
}
function pause() {
  if (S.placing) endPlacing(false);
  S.state = 'paused';
  S.audio?.ctx.suspend();
  run.save();
  forgetAsked();
  showScreen('paused');
}
function finishRace() {
  S.finalTime = clock() - S.raceStart;
  S.state = 'finished';
  run.record(true);
  run.clear();
  forgetAsked();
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
  if (!S.tested) track('run-finish', { mode, format: formatName, band: bandName, found, minutes: Math.round(time / 60), over });
  showResult({ found, time, over, mode, was, better });
  showScreen('finished');
}
// A run that ends here is not to come back. One saved on another course is left alone.
function endRun() { if (racing()) run.clear(); }
function newCourse() {
  endRun();
  location.href = location.pathname + query((Math.random() * 1e9) >>> 0, chosenMode());
}
// Some keys would spoil a run at one touch, so while there is one they have to be pressed twice. Only one is asked about at a time.
const ASK = {
  KeyR: tr('Press R again for a new course · this run ends'),
  KeyT: tr('Press T again for Arcade · this run then counts as Arcade'),
  KeyX: tr('Press X again for test mode · this run will not count'),
}, ASK_MS = 3000;
let asked = null, askedAt = 0;
function sure(key) {                // says whether this is the second time
  const again = asked === key && performance.now() - askedAt < ASK_MS;
  forgetAsked();
  if (again) return true;
  asked = key; askedAt = performance.now();
  showToast(ASK[key], false, ASK_MS);
  return false;
}
function forgetAsked() {
  if (!asked) return;
  dropToast(ASK[asked]);
  asked = null;
}
// With the picture lost the page asks for a reload, and R is what one would press for it.
function askNewCourse() {
  if (S.state === 'lost') { location.reload(); return; }
  if (!racing() || sure('KeyR')) newCourse();
}
// The pause screen's buttons that end the run ask too, in their own words. Any other click or key puts the words back.
let askedButton = null, itsWords = '', askedButtonTimer = 0;
function sureClick(button) {
  if (!racing() || askedButton === button) return true;
  askedButton = button; itsWords = button.textContent;
  button.textContent = tr('Click again to end run');
  askedButtonTimer = setTimeout(putBack, ASK_MS);
  return false;
}
function putBack() {
  if (!askedButton) return;
  clearTimeout(askedButtonTimer);
  askedButton.textContent = itsWords;
  askedButton = null;
}
addEventListener('click', e => { if (e.target !== askedButton) putBack(); }, true);
addEventListener('keydown', e => {
  if (!askedButton) return;
  if (e.target !== askedButton || !['Enter', 'NumpadEnter', 'Space'].includes(e.code)) putBack();
  else if (e.repeat) e.preventDefault();             // Enter held down would press it again
}, true);
// The lesson is another page. A run in progress has been saved by the pause and waits, unless the browser keeps
// nothing (storage off or full): then the first click only says that the run would be lost.
const ASK_LESSON = tr('This run cannot be saved here · click again to leave it for the lesson'), ASK_LESSON_MS = 5000;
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
onClick('[data-new]', e => { if (sureClick(e.currentTarget)) newCourse(); });
onClick('[data-lesson]', openLesson);
onClick('[data-first-run]', () => { location.href = location.pathname + query((Math.random() * 1e9) >>> 0, 'arcade', 'sprint', '80m'); });
onClick('[data-home]', () => { if (S.state === 'paused') track('lesson-left', { step: stepNumber() }); location.href = location.pathname + HOME; });
onClick('[data-again]', e => { if (!sureClick(e.currentTarget)) return; endRun(); location.href = location.pathname + query(seed, chosenMode()); });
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

// Arcade says so before the finish ends a run with foxes missing: once each time you come near.
let finishTold = false;
function tellFinish() {
  const d = Math.hypot(finish.x - player.x, finish.z - player.z), left = CFG.foxCount - S.punches.length;
  if (d > 60) finishTold = false;
  if (finishTold || d > 25 || !left || S.mode !== 'arcade') return;
  finishTold = true;
  showToast(tr('The finish ends your run · {n} {n:fox|foxes} left', { n: left }), true, 4000);
}

// ───────────────────────── Loop ─────────────────────────
function update(dt) {
  if (keys.has('ArrowLeft')) player.yaw += CFG.keyTurnRate * dt;
  if (keys.has('ArrowRight')) player.yaw -= CFG.keyTurnRate * dt;
  moveBody(dt);
  run.record();

  // Two sense buttons. Each switches the whip in and turns the receiver a quarter turn: the left
  // one turns it left, so the loud side (red arrow) faces where you look; the right one turns it
  // right, so the loud side faces behind you. Releasing swings the rod back to forward.
  // The beam of 2 m has none, and always points where you look.
  S.senseDir = VHF ? 0 : (mouseSenseL || keys.has('KeyF')) ? 1 : (mouseSenseR || keys.has('KeyG')) ? -1 : 0;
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
    showToast(S.mode === 'arcade' ? tr('Fox {n} ({code}) found', { n: i + 1, code: f.code }) : tr('Fox found'), true);
  });
  if (LESSON ? teach(dt) : Math.hypot(finish.x - player.x, finish.z - player.z) < CFG.finishRadius) { finishRace(); return; }

  if (!LESSON) tellFinish();
  menu.leadFromHere();                             // in test mode
  tellLook();
  run.saveNowAndThen();
  const rx = receiverLevel();
  updateSound(rx, dt);
  updateHud(rx);
}

addEventListener('resize', resize); resize();

let last = performance.now(), frameCount = 0, onScreen = false;                // onScreen: the first picture is
function frame(now) {
  requestAnimationFrame(frame);
  const gap = now - last, dt = Math.min(0.05, gap / 1000); last = now;
  if (S.state === 'running') { quality.feed(gap); update(dt); }
  const drawn = frameCount ? 0 : performance.now();
  if (onScreen) drawReady(1);
  render();
  if (drawn) { lap('first frame: before drawing'); laps.at(-1)[1] = Math.round(drawn); stage.renderer.getContext().finish(); lap('first frame: drawing'); setTimeout(reportShaders, 3000); cardDone(true); whenDrawn(); countVisit(); }
  if (S.placing || ++frameCount % 3 === 0 && onScreen) drawMap();   // at most 20 Hz, and only when something on it has changed
  drawCompass();
}

// The first frame waits until the shaders it needs are built, and the loading screen counts them: a frame sooner would hold up the whole
// page. A race that is already on (only a script can start one here) does not wait, nor does anyone wait for ever.
const waitedFrom = performance.now(), count = document.createElement('span');
count.setAttribute('aria-hidden', 'true');           // a screen reader would say every number
arrange();
const needed = firstShaders();
function whenBuilt() {
  const built = countReady(needed), says = tr('{built} of {all}', { built, all: needed.length });
  if (built < needed.length && S.state !== 'running' && performance.now() - waitedFrom < 30000) {
    if (!count.isConnected) $('loadStage').replaceChildren(tr('Letting in the light: '), count);
    if (count.textContent !== says) count.textContent = says;
    drawReady(3);
    setTimeout(whenBuilt, 5);
    return;
  }
  lap('shaders built');
  last = performance.now();
  requestAnimationFrame(frame);
  setTimeout(ready, 1500);
}
// The loading screen goes when the graphics card is through with the first picture, not when it has been handed over.
function whenDrawn() { if (cardDone()) { onScreen = true; lap('first frame: on the screen'); ready(); findSlopes(); } else setTimeout(whenDrawn, 5); }
// On 2 m the hillsides that reflect each fox are looked for once the first picture is up, a little between one and the next. Whoever needs one sooner finds it at once.
function findSlopes() { if (VHF) inSlices(prepare()).then(() => lap('2 m: reflecting slopes found')); }

// The start screen, or the pause screen of a run taken up again, comes up with the first picture. A page nobody is looking at has no frames, so there it does not wait for one.
function ready() { if (['menu', 'paused'].includes(S.state) && screen() === 'loading') showScreen(S.state); }

// Debug handle for the console and automated checks.
window.ardf = { CFG, S, laps, world, player, keys, bearings, begin, update, render, renderStats, stage, life, plants, finish: FINISH, quality, get quickest() { return menu.quickest; }, get ahead() { return menu.ahead; }, run: { save: run.save, saved: run.saved, clear: run.clear }, receiverLevel, activeFox, paths: pathsHere, surfaceAt, drawCompass, drawMap };

import { lap, laps } from './config.js';
lap('start');
whenBuilt();
