// Entry point: input, the race flow (start, pause, finish) and the frame loop.

import { CFG, FORMAT, FOX_COLORS, COURSE_COLOR, PENCIL, MUTED, seed, formatName, query } from './config.js';
import * as world from './world.js';
import * as plants from './gfx/plants.js';
import { FINISH } from './gfx/finish.js';
import { quality } from './gfx/quality.js';
import { S, player, keys, bearings } from './state.js';
import { activeFox, receiverLevel, clock } from './receiver.js';
import { initAudio, beep, updateSound } from './audio.js';
import { canvas, resize, render, renderStats, reportShaders, stage, life } from './scene.js';
import { mapEl, mapToWorld, mapIsLarge, setMapLarge, drawMap } from './map.js';
import { $, fmt, showToast, setReceiver, drawCompass, updateHud, toggleKeys } from './hud.js';
import { moveBody, surfaceAt } from './body.js';

const { foxes, finish, course } = world;

// ───────────────────────── Receiver controls, map plotting ─────────────────────────
const setGain = d => { S.gainDb = Math.max(CFG.gainMin, Math.min(CFG.gainMax, S.gainDb + d)); };
function setVolume(v) {
  CFG.volume = Math.max(0.01, Math.min(1, v));
  if (S.audio) S.audio.master.gain.value = MUTED ? 0 : CFG.volume;
  showToast(`Volume ${Math.round(CFG.volume * 100)}%`);
}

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
    document.exitPointerLock?.();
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
addEventListener('keydown', e => {
  // While running, Tab and Space belong to the game. This has to cover the repeats of a held key
  // too, or the browser moves keyboard focus off the page on the first repeat.
  if (S.state === 'running' && (e.code === 'Tab' || e.code === 'Space')) e.preventDefault();
  if (e.repeat) { if (e.code === 'KeyQ') setGain(-CFG.gainStep); if (e.code === 'KeyE') setGain(CFG.gainStep); return; }
  keys.add(e.code);
  switch (e.code) {
    case 'KeyQ': setGain(-CFG.gainStep); break;
    case 'KeyE': setGain(CFG.gainStep); break;
    case 'KeyB': S.channel = S.channel === 'foxes' ? 'beacon' : 'foxes'; break;
    case 'Minus': case 'NumpadSubtract': setVolume(CFG.volume / 1.4); break;
    case 'Equal': case 'NumpadAdd': setVolume(CFG.volume * 1.4); break;
    case 'Space': e.preventDefault(); plotBearing(); break;
    case 'KeyZ': bearings.pop(); break;
    case 'Tab':                                    // open and close the big map
      if (S.state !== 'running') break;
      e.preventDefault();
      if (S.placing) endPlacing(true); else setMapLarge(!mapIsLarge());
      break;
    case 'Escape':                                 // with the map open, Esc only closes it
      if (S.placing) endPlacing(true); else if (mapIsLarge()) setMapLarge(false);
      break;
    case 'KeyT': setMode(S.mode === 'arcade' ? 'sim' : 'arcade'); break;
    case 'KeyR': newCourse(); break;
    case 'KeyH': if (S.state === 'running') toggleKeys(); break;
    case 'KeyX': S.test = !S.test; if (S.test && racing()) S.tested = true; showTest(); break;
    case 'KeyV': setReceiver(S.rx === 'rod' ? 'loop' : 'rod'); showToast(S.rx === 'rod' ? 'Ferrite-rod receiver' : 'Loop receiver'); break;
  }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseSenseL = mouseSenseR = false; });
addEventListener('wheel', e => { if (S.state === 'running') setGain(-Math.sign(e.deltaY) * CFG.gainStep); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== canvas || S.state !== 'running') return;
  player.yaw -= e.movementX * CFG.mouseSens;
  player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - e.movementY * CFG.mouseSens));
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

function lockPointer() {
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
}
// Esc releases the mouse, and the browser does not let a page stop that. With the big map open it
// only closes the map and the race goes on (the next click takes the mouse back); otherwise it pauses.
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas || S.state !== 'running' || S.placing) return;
  if (mapIsLarge()) { setMapLarge(false); showToast('Map closed · click to look around'); } else pause();
});

// ───────────────────────── Race flow ─────────────────────────
const overlay = $('overlay');
const racing = () => S.state === 'running' || S.state === 'paused';
function setMode(m) {
  if (S.placing) endPlacing(true);
  S.mode = m;
  if (m === 'arcade' && racing()) S.assisted = true;
  document.body.classList.toggle('arcade', m === 'arcade');
  try { history.replaceState(null, '', query(seed, m)); } catch { /* file:// */ }
}
setMode(S.mode);

function showTest() { $('testTag').style.display = S.test ? 'block' : 'none'; }
showTest();
function begin(m) {
  if (S.state === 'finished') { newCourse(); return; }
  setMode(m);
  lockPointer();
  if (!S.audio) S.audio = initAudio();
  S.audio.ctx.resume();
  if (S.state === 'menu') { S.raceStart = S.audio.t0; S.assisted = m === 'arcade'; $('formats').style.display = 'none'; }
  S.state = 'running';
  overlay.classList.add('hide');
}
function pause() {
  S.state = 'paused';
  S.audio?.ctx.suspend();
  $('title').textContent = 'Paused';
  $('btnA').textContent = 'Continue · Arcade'; $('btnS').textContent = 'Continue · Simulation';
  overlay.classList.remove('hide');
}
function finishRace() {
  S.finalTime = clock() - S.raceStart;
  S.state = 'finished';
  if (S.placing) endPlacing(false);
  beep(1320, 0.5);
  setTimeout(() => S.audio?.ctx.suspend(), 900);
  document.exitPointerLock?.();
  const found = S.punches.length, over = S.finalTime > course.limitMin * 60;
  // A run is a Simulation run only if the assists were off all the way from the start.
  const mode = S.assisted ? 'arcade' : 'sim';
  $('title').textContent = over ? 'Over the time limit' : found === CFG.foxCount ? 'Clean run' : 'Finished';
  $('result').textContent = `${found} of ${CFG.foxCount} foxes · ${fmt(S.finalTime)}${over ? ` (limit ${course.limitMin}:00, not classified)` : ''}`
    + ` · ${FORMAT.label} · ${mode === 'sim' ? 'Simulation' : 'Arcade'}${S.tested ? ' · test run' : ''}`;
  $('counted').textContent = mode === S.mode ? '' : 'Counted as Arcade: the assists were on for part of the run.';
  $('splits').textContent = [...S.punches.map(p => `${p.code} ${fmt(p.t)}`), `finish ${fmt(S.finalTime)}`].join(' · ');
  // Classification as in a real race: more foxes first, then the faster time; over the limit does
  // not count. With nobody else on the course yet, the result to beat is your own best on it.
  const key = `foxhunt:${formatName}:${seed}:${mode}`, read = () => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const best = read(), better = !over && !S.tested && (!best || found > best.found || (found === best.found && S.finalTime < best.time));
  if (better) try { localStorage.setItem(key, JSON.stringify({ found, time: S.finalTime })); } catch { /* storage off */ }
  $('best').textContent = over ? '' : S.tested ? 'Test mode was on, so this run is not kept as a best.' : !best ? 'First classified run on this course.'
    : better ? `New best on this course (was ${best.found} foxes · ${fmt(best.time)}).`
    : `Your best on this course: ${best.found} foxes · ${fmt(best.time)}.`;
  $('btnA').textContent = 'New course'; $('btnS').style.display = 'none';
  overlay.classList.remove('hide');
}
function newCourse() {
  location.href = location.pathname + query((Math.random() * 1e9) >>> 0, S.mode);
}
for (const b of document.querySelectorAll('#overlay button[data-mode]')) b.addEventListener('click', () => begin(b.dataset.mode));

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

  // punch
  foxes.forEach((f, i) => {
    if (f.found || Math.hypot(f.x - player.x, f.z - player.z) > CFG.punchRadius) return;
    f.found = true;
    S.punches.push({ code: f.code, t: clock() - S.raceStart });
    $('dot' + i).classList.add('found');
    beep(1760, 0.12);
    showToast(S.mode === 'arcade' ? `Fox ${i + 1} (${f.code}) found` : 'Punched');
  });
  if (Math.hypot(finish.x - player.x, finish.z - player.z) < CFG.finishRadius) { finishRace(); return; }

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
  if (drawn) { lap('first frame: before drawing'); laps.at(-1)[1] = Math.round(drawn); stage.renderer.getContext().finish(); lap('first frame: drawing'); setTimeout(reportShaders, 3000); }
  if (S.placing || ++frameCount % 3 === 0) drawMap();   // at most 20 Hz, and only when something on it has changed
  drawCompass();
}
requestAnimationFrame(frame);

// Debug handle for the console and automated checks.
window.ardf = { CFG, S, laps, world, player, keys, bearings, begin, update, render, renderStats, stage, life, plants, finish: FINISH, quality, receiverLevel, activeFox, surfaceAt, drawCompass, drawMap };

import { lap, laps } from './config.js';
lap('start');
