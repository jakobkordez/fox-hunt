// The on-screen instruments: clock, compass, receiver readouts, the list of keys, and the Arcade-only
// meters. The page is only touched when a value has changed, and the compass is only redrawn when
// it would look different.

import { CFG, LESSON, VHF, FOX_CODES, FOX_COLORS, COURSE_COLOR, stored, keep } from './config.js';
import { foxes, course } from './world.js';
import { S, player } from './state.js';
import { activeFox, patternAt, clock } from './receiver.js';
import { tr, num } from './i18n.js';

export const $ = id => document.getElementById(id);
export const fmt = seconds => {                       // the race clock starts a moment after the race: before that it is 0
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};
const CARDINALS = tr('N NE E SE S SW W NW').split(' ');            // on the compass, beside its degrees and at the map's north arrow
export const NORTH = CARDINALS[0];

$('foxDots').innerHTML = foxes.map((f, i) => `<span class="chip dot" id="dot${i}" style="--fox:${f.color}">${i + 1}</span>`).join('');

// Messages show over the menus too, as some keys work in both. One that is only about the running race
// (`ofRace`) goes at once when a menu comes up, and does not come back on Resume.
// `standing` is one that stays for as long as it is true: any other takes its place, and then it comes back.
let toastTimer = 0, standing = '';                   // toastTimer: 0 when no other message is up
function putToast(text, ofRace) {
  const toast = $('toast');
  toast.textContent = text; toast.classList.add('show'); toast.classList.toggle('ofRace', ofRace);
}
function endToast() {
  clearTimeout(toastTimer); toastTimer = 0;
  if (standing) putToast(standing, true); else $('toast').classList.remove('show');
}
export function showToast(text, ofRace = false, ms = 1800) {
  putToast(text, ofRace);
  clearTimeout(toastTimer); toastTimer = setTimeout(endToast, ms);
}
export const toastIsUp = () => toastTimer !== 0;     // a standing one does not count: it gives way
export function dropToast(text) { if (toastTimer && $('toast').textContent === text) endToast(); }
export function dropRaceToast() { standing = ''; if ($('toast').classList.contains('ofRace')) endToast(); }
export function standToast(text) {                   // '' for none
  if (text === standing) return;
  standing = text;
  if (!toastTimer) endToast();
}

const shown = {};                                    // what is on the screen now, by name
const changed = (name, value) => shown[name] !== value && (shown[name] = value, true);
export const text = (id, value) => { if (changed(id, value)) $(id).textContent = value; };
const style = (id, prop, value) => { if (changed(id + prop, value)) $(id).style.setProperty(prop, value); };

// The list of keys: up for the whole race, until H puts it away. That is remembered, so whoever knows
// the keys is not shown them on every course; H again brings it back for good. The settings have a switch
// for the same thing. The first lesson begins without it, and what H does there holds for the lesson only.
export const keysListed = () => stored('keys') !== 'off';
let keysUp = keysListed() && !LESSON;
export function listKeys(on) { keep('keys', on ? 'on' : 'off'); keysUp = on; }
const showKeys = on => { if (changed('keys', on)) $('keysHint').classList.toggle('show', on); };
export function toggleKeys() {
  if (LESSON) keysUp = !keysUp; else listKeys(!keysUp);
  showKeys(keysUp);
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
    cctx.beginPath();
    for (let a = 0; a <= 360; a += 4) {
      const phi = a * Math.PI / 180, r = patternAt(phi) * (R - 52);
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
  CARDINALS.filter((_, i) => i % 2 === 0).forEach((l, i) => {
    cctx.save(); cctx.rotate(i * Math.PI / 2); cctx.fillStyle = i ? '#fff' : '#ff6a5c'; cctx.fillText(l, 0, -(R - 38)); cctx.restore();
  });
  for (const [color, side] of [['#ff6a5c', -1], ['#eef3e6', 1]]) {       // the needle
    cctx.fillStyle = color; cctx.beginPath(); cctx.moveTo(0, side * (R - 58)); cctx.lineTo(6, 0); cctx.lineTo(-6, 0); cctx.closePath(); cctx.fill();
  }
  cctx.restore();
  cctx.fillStyle = '#fff'; cctx.beginPath(); cctx.moveTo(0, -(R - 20)); cctx.lineTo(9, -(R - 2)); cctx.lineTo(-9, -(R - 2)); cctx.closePath(); cctx.fill();
}

// The time limit: a message as each of these is reached, and a colour on the clock. What has been said goes by the
// run's time, so a run taken up again after a refresh is not told twice: the first look at the clock says nothing.
const LIMIT = course.limitMin * 60, LIMIT_SAYS = ['', tr('5 minutes left'), tr('1 minute left'), tr('Over the time limit · this run no longer counts')];
let limitTold = null;
function tellLimit(time) {
  const now = Math.floor(time) > LIMIT ? 3 : time >= LIMIT - 60 ? 2 : time >= LIMIT - 300 ? 1 : 0;
  if (changed('limit', now)) { $('time').classList.toggle('late', now === 1 || now === 2); $('time').classList.toggle('over', now === 3); }
  if (limitTold !== null && now > limitTold) showToast(LIMIT_SAYS[now], true, 4000);
  limitTold = Math.max(limitTold ?? 0, now);
}

// Of the frequencies: 144.500 to 144.900 MHz is what the rules of IARU Region 1 give for 2 m, more than 200 kHz between
// any two that send at once. Which ones a race takes is up to its organiser: these two are made up.
const FREQ = VHF ? { foxes: num('144.550 MHz'), beacon: num('144.850 MHz') } : { foxes: num('3.550 MHz'), beacon: num('3.600 MHz') };
if (VHF) $('gainName').textContent = tr('Att.');
// On 2 m the knob is an attenuator: it only takes away, and reads 0 dB where the receiver hears all it can.
const gainText = () => VHF ? `${S.gainDb < CFG.gainMax ? '−' : ''}${CFG.gainMax - S.gainDb} dB` : `${S.gainDb > 0 ? '+' : ''}${S.gainDb} dB`;

// Test mode's frames a second, over half a second at a time. Give it every frame of the race: how many ms since the one before.
let frames = 0, span = 0, rate = 0;                  // rate: 0 until there is one
export function countFrame(ms) {
  if (!S.test || ms > 1000) { frames = span = rate = 0; return; }       // so long a gap is a page that was not being drawn
  frames++; span += ms;
  if (span >= 500) { rate = Math.round(frames * 1000 / span); frames = span = 0; }
}

export function updateHud(rx) {
  const time = Math.max(0, clock() - S.raceStart), deg = Math.round(degrees(-player.yaw)) % 360;      // the race starts a moment after the button is pressed
  text('time', fmt(time));
  if (!LESSON) tellLimit(time);
  style('testTag', 'display', S.test || S.tested ? 'block' : 'none');
  text('testTag', S.test ? rate ? tr('Test mode · {n} fps', { n: rate }) : tr('Test mode') : tr('Test run · does not count'));
  showKeys(keysUp);
  text('heading', `${String(deg).padStart(3, '0')}° ${CARDINALS[Math.round(deg / 45) % 8]}`);
  text('gain', gainText());
  style('gainMark', 'transform', `translateX(${(S.gainDb - CFG.gainMin) / (CFG.gainMax - CFG.gainMin) * 100}%)`);
  const beacon = S.channel === 'beacon';
  text('freq', beacon ? FREQ.beacon : FREQ.foxes);
  text('tuned', beacon ? tr('finish beacon') : tr('foxes'));
  const tag = S.sense || (VHF && S.pitch);           // the tag over the panel: on 2 m it says that the pitch tone is on
  if (changed('sense', tag)) $('senseTag').classList.toggle('on', tag);
  if (VHF) text('senseTag', tr('Pitch tone'));
  if (S.sense) text('senseTag', S.senseDir === 1 ? tr('Loud if ahead') : tr('Loud if behind'));
  style('stamina', 'transform', `scaleX(${Math.round(S.stamina * 200) / 200})`);
  style('stamina', 'background', S.exhausted ? '#e0573d' : S.stamina < CFG.lowStamina ? '#f0a92e' : '#7fd67f');
  if (S.mode !== 'arcade') return;                   // the rest is Arcade's, and hidden in Simulation

  const on = activeFox();
  const none = !beacon && on.heard === false;        // foxoring: which one is heard, if any. It says nothing of where
  text('airChip', none ? '–' : beacon ? 'B' : String(on.index + 1));
  style('airChip', '--fox', none ? 'rgba(238,243,230,.25)' : beacon ? COURSE_COLOR : FOX_COLORS[on.index]);
  text('airName', none ? tr('No fox in range') : beacon ? tr('Beacon · MO') : tr('Fox {n} · {code}', { n: on.index + 1, code: FOX_CODES[on.index] }));
  text('airTime', none ? '' : beacon || S.onlyFox !== null || CFG.weak ? tr('continuous') : `${Math.ceil(on.remaining)} s`);
  const db = 20 * Math.log10(Math.max(rx.level, 1e-4));           // -40 … 0 dB on the bar
  style('meter', 'transform', `scaleX(${Math.round(Math.max(0, Math.min(1, (db + 40) / 40)) * 200) / 200})`);
}
