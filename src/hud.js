// The on-screen instruments: clock, compass, receiver readouts, and the Arcade-only meters.

import { CFG, FOX_CODES, FOX_COLORS, seed, formatName, query, keepReceiver } from './config.js';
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
$('foxDots').innerHTML = foxes.map((f, i) => `<span class="dot" id="dot${i}" style="color:${f.color}"></span>`).join('');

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

// Compass: the card turns so that N points north; the white mark at the top is where you are looking.
// Arcade also draws the receiver's current antenna pattern over it, relative to your view.
const cmp = $('compass'), cctx = cmp.getContext('2d');
export function drawCompass() {
  const W = cmp.width, R = W / 2;
  cctx.clearRect(0, 0, W, W);
  cctx.save(); cctx.translate(R, R);
  cctx.fillStyle = 'rgba(14,20,14,.74)'; cctx.beginPath(); cctx.arc(0, 0, R - 4, 0, 7); cctx.fill();
  cctx.strokeStyle = 'rgba(255,255,255,.6)'; cctx.lineWidth = 3; cctx.stroke();
  if (S.mode === 'arcade') {
    const rel = -S.rxAngle;                              // rod heading relative to the view
    cctx.beginPath();
    for (let a = 0; a <= 360; a += 4) {
      const phi = a * Math.PI / 180, r = antennaPattern(Math.sin(phi - rel)) * (R - 52);
      cctx.lineTo(Math.sin(phi) * r, -Math.cos(phi) * r);
    }
    cctx.closePath(); cctx.fillStyle = 'rgba(255,211,77,.3)'; cctx.fill();
    cctx.strokeStyle = 'rgba(255,211,77,.9)'; cctx.lineWidth = 2; cctx.stroke();
  }
  cctx.save(); cctx.rotate(player.yaw);
  cctx.strokeStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 36; i++) {
    cctx.lineWidth = i % 9 === 0 ? 4 : 2;
    cctx.beginPath(); cctx.moveTo(0, -(R - 8)); cctx.lineTo(0, -(R - (i % 9 === 0 ? 24 : i % 3 === 0 ? 18 : 13))); cctx.stroke();
    cctx.rotate(Math.PI / 18);
  }
  cctx.font = 'bold 24px system-ui, sans-serif'; cctx.textAlign = 'center'; cctx.textBaseline = 'middle';
  ['N', 'E', 'S', 'W'].forEach((l, i) => {
    cctx.save(); cctx.rotate(i * Math.PI / 2); cctx.fillStyle = i ? '#fff' : '#ff5a4d'; cctx.fillText(l, 0, -(R - 40)); cctx.restore();
  });
  cctx.fillStyle = '#ff5a4d'; cctx.beginPath(); cctx.moveTo(0, -(R - 58)); cctx.lineTo(7, 0); cctx.lineTo(-7, 0); cctx.closePath(); cctx.fill();
  cctx.fillStyle = '#e8e8e8'; cctx.beginPath(); cctx.moveTo(0, R - 58); cctx.lineTo(7, 0); cctx.lineTo(-7, 0); cctx.closePath(); cctx.fill();
  cctx.restore();
  cctx.fillStyle = '#fff'; cctx.beginPath(); cctx.moveTo(0, -(R - 20)); cctx.lineTo(9, -(R - 2)); cctx.lineTo(-9, -(R - 2)); cctx.closePath(); cctx.fill();
  cctx.restore();
}

const GROUND = { gravel: 'Road', dirt: 'Path', grass: 'Open ground', forest: 'Forest', fern: 'Ferns', thicket: 'Thicket', marsh: 'Marsh', water: 'Stream' };
export function updateHud(rx) {
  const on = activeFox(), deg = Math.round((((-player.yaw * 180 / Math.PI) % 360) + 360) % 360) % 360;
  $('time').textContent = fmt(Math.max(0, clock() - S.raceStart));      // the race starts a moment after the button is pressed
  $('heading').textContent = `${String(deg).padStart(3, '0')}° ${CARDINALS[Math.round(deg / 45) % 8]}`;
  $('gain').textContent = `${S.gainDb > 0 ? '+' : ''}${S.gainDb} dB`;
  $('freq').textContent = S.channel === 'foxes' ? '3.550 MHz · foxes' : '3.600 MHz · finish beacon';
  $('senseTag').classList.toggle('on', S.sense);
  $('senseTag').textContent = S.senseDir === 1 ? 'SENSE · loud ahead' : 'SENSE · loud behind';
  $('onair').innerHTML = S.channel === 'beacon'
    ? `<b style="color:#ff7ad1">Finish beacon</b> · MO · continuous`
    : `<b style="color:${FOX_COLORS[on.index]}">Fox ${on.index + 1}</b> · ${FOX_CODES[on.index]} · ${Math.ceil(on.remaining)} s`;
  const db = 20 * Math.log10(Math.max(rx.level, 1e-4));           // -40 … 0 dB on the bar
  $('meter').style.width = Math.max(0, Math.min(100, (db + 40) / 40 * 100)) + '%';
  $('stamina').style.width = S.stamina * 100 + '%';
  $('stamina').style.background = S.exhausted ? '#e0573d' : '#7fd67f';
  // what is underfoot and how fast it runs, against open forest
  const ground = surfaceAt(player.x, player.z), pace = Math.round(ground.speed * 100);
  $('ground').textContent = `${GROUND[ground.name]} · ${pace}% pace`;
  $('ground').style.color = pace < 75 ? '#ff9a6b' : pace < 100 ? '#ffd34d' : '';
}
