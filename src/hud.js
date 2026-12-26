// The on-screen instruments: clock, compass, receiver readouts, the list of keys, and the Arcade-only
// meters. The page is only touched when a value has changed, and the compass is only redrawn when
// it would look different.

import { CFG, FOX_CODES, FOX_COLORS, COURSE_COLOR, seed, formatName, query, keepReceiver } from './config.js';
import { foxes, course } from './world.js';
import { S, player } from './state.js';
import { activeFox, antennaPattern, clock } from './receiver.js';
import { surfaceAt } from './body.js';
import { quality, follow } from './gfx/quality.js';

export const $ = id => document.getElementById(id);
export const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

$('seedLabel').textContent = '#' + seed;
$('limitLabel').textContent = course.limitMin;
$('slotLabel').textContent = CFG.slotSeconds;
$('lengthLabel').textContent = (course.length / 1000).toFixed(1);
for (const b of document.querySelectorAll('#formats button')) {   // switching format builds a new course
  b.classList.toggle('on', b.dataset.course === formatName);
  b.addEventListener('click', () => { if (b.dataset.course !== formatName) location.href = location.pathname + query(seed, S.mode, b.dataset.course); });
}
$('foxDots').innerHTML = foxes.map((f, i) => `<span class="chip dot" id="dot${i}" style="--fox:${f.color}">${i + 1}</span>`).join('');

// Which receiver you carry changes nothing but what you see, so it can be swapped at any time.
export function setReceiver(rx) {
  S.rx = rx; keepReceiver(rx);
  for (const b of document.querySelectorAll('#receivers button')) b.classList.toggle('on', b.dataset.rx === rx);
}
for (const b of document.querySelectorAll('#receivers button')) b.addEventListener('click', () => setReceiver(b.dataset.rx));
setReceiver(S.rx);

// How much the picture may cost: held at a level, or left to find its own.
for (const b of document.querySelectorAll('#qualities button')) b.addEventListener('click', () => quality.set(b.dataset.quality));
follow(() => {
  for (const b of document.querySelectorAll('#qualities button')) b.classList.toggle('on', b.dataset.quality === quality.mode);
  $('qualityNow').textContent = quality.mode === 'auto' ? `now ${quality.level} · goes down if the game runs slowly` : '';
});

let toastTimer = 0;
export function showToast(text) {
  const toast = $('toast');
  toast.textContent = text; toast.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
}

const shown = {};                                    // what is on the screen now, by name
const changed = (name, value) => shown[name] !== value && (shown[name] = value, true);
const text = (id, value) => { if (changed(id, value)) $(id).textContent = value; };
const style = (id, prop, value) => { if (changed(id + prop, value)) $(id).style.setProperty(prop, value); };

// The list of keys: up for the start of a race, then only when H asks for it. Putting it away with
// H during that time is remembered, so whoever knows the keys is not shown them on every course.
const KEYS_SECONDS = 25, KEYS_KEY = 'foxhunt:keys';
let keysWanted = null;                               // true or false once H has been pressed
try { if (localStorage.getItem(KEYS_KEY) === 'off') keysWanted = false; } catch { /* storage off */ }
const showKeys = on => { if (changed('keys', on)) $('keysHint').classList.toggle('show', on); };
export function toggleKeys() {
  if (keysWanted === null && shown.keys) try { localStorage.setItem(KEYS_KEY, 'off'); } catch { /* storage off */ }
  showKeys(keysWanted = !shown.keys);
}

// Compass: the card turns so that N points north; the white mark at the top is where you are looking.
// Arcade also draws the receiver's current antenna pattern over it, relative to your view.
// It is drawn in a square of 248 units, whatever the number of pixels.
const cmp = $('compass'), cctx = cmp.getContext('2d'), R = 124;
const degrees = rad => ((rad * 180 / Math.PI) % 360 + 360) % 360;
function sizeCompass() {
  cmp.width = cmp.height = Math.max(1, Math.round(cmp.clientWidth * devicePixelRatio));
  shown.compass = null;                              // a resized canvas is empty
}
addEventListener('resize', sizeCompass); sizeCompass();
export function drawCompass() {
  const arcade = S.mode === 'arcade';
  const look = Math.round(degrees(player.yaw) * 4) + (arcade ? `/${Math.round(S.rxAngle * 200)}/${S.sense}` : '');
  if (!changed('compass', look)) return;
  const k = cmp.width / (2 * R);
  cctx.setTransform(k, 0, 0, k, cmp.width / 2, cmp.width / 2);
  cctx.clearRect(-R, -R, 2 * R, 2 * R);
  cctx.fillStyle = 'rgba(11,17,12,.62)'; cctx.beginPath(); cctx.arc(0, 0, R - 3, 0, 7); cctx.fill();
  cctx.strokeStyle = 'rgba(238,243,230,.45)'; cctx.lineWidth = 2; cctx.stroke();
  if (arcade) {
    const rel = -S.rxAngle;                              // rod heading relative to the view
    cctx.beginPath();
    for (let a = 0; a <= 360; a += 4) {
      const phi = a * Math.PI / 180, r = antennaPattern(Math.sin(phi - rel)) * (R - 52);
      cctx.lineTo(Math.sin(phi) * r, -Math.cos(phi) * r);
    }
    cctx.closePath(); cctx.fillStyle = 'rgba(255,211,77,.3)'; cctx.fill();
    cctx.strokeStyle = 'rgba(255,211,77,.9)'; cctx.lineWidth = 2.5; cctx.stroke();
  }
  cctx.save(); cctx.rotate(player.yaw);
  for (let i = 0; i < 36; i++) {
    const main = i % 9 === 0;
    cctx.strokeStyle = main ? '#fff' : 'rgba(238,243,230,.6)'; cctx.lineWidth = main ? 4 : 2;
    cctx.beginPath(); cctx.moveTo(0, -(R - 8)); cctx.lineTo(0, -(R - (main ? 22 : i % 3 === 0 ? 18 : 13))); cctx.stroke();
    cctx.rotate(Math.PI / 18);
  }
  cctx.font = '600 27px system-ui, "Segoe UI", sans-serif'; cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
  ['N', 'E', 'S', 'W'].forEach((l, i) => {
    cctx.save(); cctx.rotate(i * Math.PI / 2); cctx.fillStyle = i ? '#fff' : '#ff6a5c'; cctx.fillText(l, 0, -(R - 38)); cctx.restore();
  });
  for (const [color, side] of [['#ff6a5c', -1], ['#eef3e6', 1]]) {       // the needle
    cctx.fillStyle = color; cctx.beginPath(); cctx.moveTo(0, side * (R - 58)); cctx.lineTo(6, 0); cctx.lineTo(-6, 0); cctx.closePath(); cctx.fill();
  }
  cctx.restore();
  cctx.fillStyle = '#fff'; cctx.beginPath(); cctx.moveTo(0, -(R - 20)); cctx.lineTo(9, -(R - 2)); cctx.lineTo(-9, -(R - 2)); cctx.closePath(); cctx.fill();
}

const GROUND = { gravel: 'Road', dirt: 'Path', grass: 'Open ground', forest: 'Forest', fern: 'Ferns', thicket: 'Thicket', marsh: 'Marsh', water: 'Stream' };
export function updateHud(rx) {
  const time = Math.max(0, clock() - S.raceStart), deg = Math.round(degrees(-player.yaw)) % 360;      // the race starts a moment after the button is pressed
  text('time', fmt(time));
  showKeys(keysWanted ?? time < KEYS_SECONDS);
  text('heading', `${String(deg).padStart(3, '0')}° ${CARDINALS[Math.round(deg / 45) % 8]}`);
  text('gain', `${S.gainDb > 0 ? '+' : ''}${S.gainDb} dB`);
  style('gainMark', 'transform', `translateX(${(S.gainDb - CFG.gainMin) / (CFG.gainMax - CFG.gainMin) * 100}%)`);
  const beacon = S.channel === 'beacon';
  text('freq', beacon ? '3.600 MHz' : '3.550 MHz');
  text('tuned', beacon ? 'finish beacon' : 'foxes');
  if (changed('sense', S.sense)) $('senseTag').classList.toggle('on', S.sense);
  if (S.sense) text('senseTag', S.senseDir === 1 ? 'SENSE · loud ahead' : 'SENSE · loud behind');
  if (S.mode !== 'arcade') return;                   // the rest is Arcade's, and hidden in Simulation

  const on = activeFox();
  text('airChip', beacon ? 'B' : String(on.index + 1));
  style('airChip', '--fox', beacon ? COURSE_COLOR : FOX_COLORS[on.index]);
  text('airName', beacon ? 'Beacon · MO' : `Fox ${on.index + 1} · ${FOX_CODES[on.index]}`);
  text('airTime', beacon ? 'continuous' : `${Math.ceil(on.remaining)} s`);
  const db = 20 * Math.log10(Math.max(rx.level, 1e-4));           // -40 … 0 dB on the bar
  style('meter', 'transform', `scaleX(${Math.round(Math.max(0, Math.min(1, (db + 40) / 40)) * 200) / 200})`);
  style('stamina', 'transform', `scaleX(${Math.round(S.stamina * 200) / 200})`);
  style('stamina', 'background', S.exhausted ? '#e0573d' : '#7fd67f');
  // what is underfoot and how fast it runs, against open forest
  const ground = surfaceAt(player.x, player.z), pace = Math.round(ground.speed * 100);
  text('groundName', GROUND[ground.name]);
  text('pace', `${pace}% pace`);
  style('ground', 'color', pace < 75 ? '#ff9a6b' : pace < 100 ? '#ffd34d' : '');
}
