// The analysis of a run: a view over the result with the map, a timeline and the legs. The way you ran has the colour of the fox that was sending as you ran each
// piece of it. What there is to say is worked out by analysis.js; here it is drawn. The markup and its style are in index.html (#review).
//
// It shows what the foxes sent, not what you listened to: the receiver may have been on the beacon. In Foxoring all send all the time, so there the colour is the
// fox that could be heard at the place, by the receiver's own rule and with all the gain it has (`strongestAt`).
//
// The map is two canvases, one on the other: what stays as it is (the land, the route), drawn once for each choice, and over it the moment, drawn at every step.

import { CFG, FOX_COLORS } from './config.js';
import { foxes, corridors, course } from './world.js';
import { S, bearings } from './state.js';
import { strongestAt } from './receiver.js';
import { GAP } from './run.js';
import { analyse, turnAt } from './analysis.js';
import { layout, baseFor, inPixels, marksAgain, drawYou, drawBearingAfter, drawFoxesAfter } from './map.js';
import { $, fmt } from './hud.js';
import { tr, num } from './i18n.js';

const overlay = $('overlay'), view = $('review'), still = $('reviewStill'), now = $('reviewNow'), scrub = $('scrub'), chart = $('timelineChart'), playButton = $('play');
const TURNS = !CFG.weak;                    // whether the foxes take turns
let run = null;                             // what analysis.js made of it
let foxPicked = -1, legPicked = -1;         // what is shown alone, or -1
let moment = 0, over = null;                // the moment that is set, and the one under the mouse, or null
let says = [], closed = null;               // the foxes' lines on the map, and what the result does when it comes back
export const reviewUp = () => overlay.dataset.screen === 'review';

const chip = i => `<span class="chip" style="--fox:${FOX_COLORS[i]}">${i + 1}</span>`;
const kmh = v => num((v * 3.6).toFixed(1));
const isShown = (fox, leg) => (foxPicked < 0 || fox === foxPicked) && (legPicked < 0 || leg === legPicked);
const legAt = t => run.legs.findLastIndex(l => l.from <= t);

// ───────────────────────── The map ─────────────────────────
// On the many colours of the map a fox's colour stands out by the white on either side of it, and the white, on open forest, by a thin dark line round that. White, and
// thinner, is what is not shown: another fox's than the one picked, another leg's, or, in Foxoring, a place where none could be heard.
const EDGE = '#26282b', WHITE = '#fdfcf6';
function drawStill() {
  const v = layout(still, 'resultReview'), c = still.getContext('2d'), base = baseFor(v), { W, m, u, k, dpr } = v;
  if (still.width !== W) for (const e of [still, now]) e.width = e.height = W;
  inPixels(c);
  c.drawImage(base, 0, 0);
  c.save();
  c.beginPath(); c.rect(m, m, W - 2 * m, W - 2 * m); c.clip();
  if (foxPicked >= 0) for (const b of bearings) if (b.color === FOX_COLORS[foxPicked]) drawBearingAfter(c, v, b);

  const wide = Math.max(4.6 * u, 3 * dpr), white = wide + Math.max(4 * u, 2.8 * dpr), edge = white + Math.max(1.6 * u, 1.4 * dpr), CHUNK = 40 * u;
  const lines = run.pieces.flatMap(({ fox, leg, lines }) => lines.map(line => {
    const pts = line.map(p => [v.cx + p.x * k, v.cy + p.z * k]), along = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { fox, shown: fox >= 0 && isShown(fox, leg), pts, along, long: along.at(-1) };
  }));
  const at = ({ pts, along }, s) => {
    let i = 1; while (i < pts.length - 1 && along[i] < s) i++;
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], f = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
    return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, turn: Math.atan2(y1 - y0, x1 - x0) };
  };
  // Laid down bit by bit, edges and all, as the way on the result map is: where it crosses itself the later goes over the earlier. What is not shown lies under what is.
  const lay = (pts, color) => {
    c.beginPath(); for (const p of pts) c.lineTo(...p);
    for (const [style, w] of color ? [[EDGE, edge], [WHITE, white], [color, wide]] : [[EDGE, wide + edge - white], [WHITE, wide]]) { c.lineCap = style === color ? 'round' : 'butt'; c.strokeStyle = style; c.lineWidth = w; c.stroke(); }
  };
  inPixels(c); c.lineJoin = 'round';
  for (const shown of [false, true]) for (const line of lines) {
    if (line.shown !== shown) continue;
    for (let from = 0, i = 1; i < line.pts.length; i++) if (i === line.pts.length - 1 || line.along[i] - line.along[from] > CHUNK) { lay(line.pts.slice(from, i + 1), shown && FOX_COLORS[line.fox]); from = i; }
  }

  // What stands on the line keeps off the rest: the stops, the numbers, the arrows, in this order.
  const marks = [], free = (x, y, r) => marks.every(p => Math.hypot(p.x - x, p.y - y) > p.r + r);
  for (const stop of run.stops) if (foxPicked < 0 && legPicked < 0 || stop.parts.some(p => isShown(p.fox, legAt(stop.from)))) marks.push(drawStop(c, v, stop));
  const size = Math.max(8.5 * u, 7 * dpr), inOrder = lines.filter(l => l.shown && l.long > 2.2 * size).sort((a, b) => b.long - a.long);
  for (const line of inOrder) for (const share of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const { x, y } = at(line, line.long * share);
    if (!free(x, y, 2 * size)) continue;
    c.beginPath(); c.arc(x, y, size, 0, 7); c.fillStyle = FOX_COLORS[line.fox]; c.fill();
    c.lineWidth = 1.5 * dpr; c.strokeStyle = WHITE; c.stroke();
    c.font = `bold ${size * 1.5}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = c.measureText(line.fox + 1);
    c.fillText(line.fox + 1, x, y + (up - down) / 2);
    marks.push({ x, y, r: size });
    break;
  }
  const signs = marks.slice(), big = wide * 0.2, EVERY = 90 * u;
  let left = EVERY / 2;
  for (const line of lines) {
    for (let s = left; ; s += 6 * u) {
      if (s > line.long) { left = Math.max(0, s - line.long); break; }
      const { x, y, turn } = at(line, s);
      if (!line.shown || !free(x, y, 11 * big)) continue;
      c.setTransform(1, 0, 0, 1, x, y); c.rotate(turn); c.scale(big, big);
      c.beginPath(); c.moveTo(10, 0); c.lineTo(-5, 7.5); c.lineTo(-5, -7.5); c.closePath();
      c.strokeStyle = EDGE; c.lineWidth = 6.5; c.stroke(); c.strokeStyle = WHITE; c.lineWidth = 4; c.stroke(); c.fillStyle = FOX_COLORS[line.fox]; c.fill();
      marks.push({ x, y, r: 7 * big });
      s += EVERY - 6 * u;
    }
    inPixels(c);
  }
  marksAgain(c, v);
  inPixels(c);
  drawFoxesAfter(c, v, says, signs);
  c.restore();
}
// Where you stood: a ring cut up among the foxes that sent meanwhile, by time and in their order from the top; the longer the stop, the larger, up to some four minutes.
function drawStop(c, { cx, cy, k, u, dpr }, { x, z, time, from, parts }) {
  const px = cx + x * k, py = cy + z * k, unit = Math.max(u, 0.72 * dpr), r = (3.2 + 1.05 * Math.sqrt(Math.min(time, 240))) * unit, thick = 4.4 * unit, leg = legAt(from);
  c.beginPath(); c.arc(px, py, r + thick / 2 + 1.8 * dpr, 0, 7); c.fillStyle = EDGE; c.fill();
  c.beginPath(); c.arc(px, py, r + thick / 2 + dpr, 0, 7); c.fillStyle = WHITE; c.fill();
  let turn = -Math.PI / 2;
  c.lineCap = 'butt'; c.lineWidth = thick;
  for (const part of parts) {
    const to = turn + part.time / time * 2 * Math.PI, gap = parts.length > 1 ? 0.5 * dpr / r : 0;
    if (part.fox >= 0 && isShown(part.fox, leg)) { c.beginPath(); c.arc(px, py, r, turn + gap, to - gap); c.strokeStyle = FOX_COLORS[part.fox]; c.stroke(); }
    turn = to;
  }
  c.beginPath(); c.arc(px, py, r - thick / 2, 0, 7); c.strokeStyle = EDGE; c.lineWidth = 0.8 * dpr; c.stroke();
  return { x: px, y: py, r: r + thick / 2 + 2 * dpr };
}
function drawNow(t) {
  const v = layout(now, 'resultReview'), c = now.getContext('2d'), { W, m, u, k, dpr } = v, { fox } = sending(t), you = run.at(t);
  inPixels(c);
  c.clearRect(0, 0, W, W);
  c.save();
  c.beginPath(); c.rect(m, m, W - 2 * m, W - 2 * m); c.clip();
  if (fox >= 0) {
    c.beginPath(); c.moveTo(v.cx + you.x * k, v.cy + you.z * k); c.lineTo(v.cx + foxes[fox].x * k, v.cy + foxes[fox].z * k);
    c.strokeStyle = WHITE; c.lineWidth = Math.max(5 * u, 3.6 * dpr); c.stroke();
    c.strokeStyle = FOX_COLORS[fox]; c.lineWidth = Math.max(2.4 * u, 1.7 * dpr); c.stroke();
  }
  drawYou(c, v, you);
  c.restore();
}

// ───────────────────────── The timeline ─────────────────────────
const mix = (a, b, share) => { const n = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), [p, q] = [n(a), n(b)]; return `rgb(${p.map((v, i) => Math.round(v * share + q[i] * (1 - share)))})`; };
const [GROUND, INK, QUIET, WARN] = ['ground', 'ink', 'quiet', 'warn-ink'].map(name => getComputedStyle(overlay).getPropertyValue('--' + name).trim());       // the menus' own (index.html)
const FULL = 5;                             // m/s that fill the strip of the speed: a run, and nearly a sprint
const LIMIT = course.limitMin * 60;
let scale = null;                           // of the timeline, in CSS pixels: { from, long }
function drawChart() {
  const css = chart.clientWidth, high = chart.clientHeight, dpr = devicePixelRatio || 1, c = chart.getContext('2d'), em = parseFloat(getComputedStyle(chart).fontSize);
  const lane = $('lanes').querySelector('button').parentElement.getBoundingClientRect().height, strip = $('speedLabel').getBoundingClientRect().height, foot = foxes.length * lane + strip;
  chart.width = Math.round(css * dpr); chart.height = Math.round(high * dpr);
  c.setTransform(chart.width / css, 0, 0, chart.height / high, 0, 0);
  scale = { from: 0.5 * em, long: css - 1.1 * em };
  const X = t => scale.from + t / run.end * scale.long, found = foxes.map(f => S.punches.find(p => p.code === f.code)?.t ?? Infinity), span = run.legs[legPicked];
  c.fillStyle = mix(INK, GROUND, 0.055);
  foxes.forEach((f, i) => c.fillRect(X(0), i * lane + 1, scale.long, lane - 2));
  if (run.end > LIMIT) { c.fillStyle = mix(WARN, GROUND, 0.16); c.fillRect(X(LIMIT), 0, X(run.end) - X(LIMIT), foot); }

  for (const { fox, from, to } of run.turns) {
    if (fox < 0) continue;
    // Cut where it begins to be faint, or ends to be: once the fox has been found, and beside the leg that is picked.
    const cuts = [from, found[fox], span?.from, span?.to, to].filter(t => t >= from && t <= to).sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1], b = cuts[i], full = a < found[fox] && (foxPicked < 0 || fox === foxPicked) && (!span || a >= span.from && a < span.to);
      if (b <= a) continue;
      const x = X(a), w = Math.max(1, X(b) - x - (b === to && to < run.end ? 1 : 0));
      c.fillStyle = mix(FOX_COLORS[fox], full ? INK : GROUND, full ? 0.72 : 0.42); c.fillRect(x, fox * lane + 1, w, lane - 2);        // a line of light round the dark ones, which would sink into the ground
      if (full && w > 3) { c.fillStyle = FOX_COLORS[fox]; c.fillRect(x + 1, fox * lane + 2, w - 2, lane - 4); }
    }
  }
  for (const { color, t } of bearings) {
    const i = FOX_COLORS.indexOf(color);
    if (i < 0 || t === undefined) continue;
    c.fillStyle = GROUND; c.fillRect(X(t) - 2, (i + 0.42) * lane, 4, 0.58 * lane - 1);
    c.fillStyle = INK; c.fillRect(X(t) - 1, (i + 0.5) * lane, 2, 0.5 * lane - 1);
  }

  // The speed. Where you stood it falls to nothing.
  const top = foxes.length * lane + 0.25 * em, tall = strip - 0.3 * em, step = run.end / scale.long;
  for (let x = 0; x < scale.long; x++) {
    const t = (x + 0.5) * step, h = Math.min(1, run.speed(t, Math.max(1.5, step)) / FULL) * tall;
    c.fillStyle = mix(INK, GROUND, !span || t >= span.from && t < span.to ? 0.52 : 0.2); c.fillRect(scale.from + x, top + tall - h, 1.05, h);
  }
  c.fillStyle = mix(INK, GROUND, 0.35); c.fillRect(X(0), foot - 1, scale.long, 1);

  foxes.forEach((f, i) => {
    if (found[i] === Infinity) return;
    const x = X(found[i]), y = (i + 0.5) * lane, r = lane * 0.3;
    c.fillStyle = mix(INK, GROUND, 0.55); c.fillRect(x - 0.5, 0, 1, foot);
    c.beginPath(); c.arc(x, y, r + 2, 0, 7); c.fillStyle = GROUND; c.fill();
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = INK; c.fill();
    c.beginPath(); c.arc(x, y, r * 0.45, 0, 7); c.fillStyle = FOX_COLORS[i]; c.fill();
  });
  c.fillStyle = INK; c.fillRect(X(run.end) - 1, 0, 2, foot + 0.25 * em);

  // The times under it: the finish first, then the limit if the run went on after it, then as many round ones as there is room for.
  const small = Math.max(11, 0.85 * em), y = foot + 0.35 * em + small / 2, taken = [];
  c.font = `${small}px system-ui, sans-serif`; c.textBaseline = 'middle'; c.textAlign = 'left';
  const write = (text, x, color) => {
    const w = c.measureText(text).width, a = Math.max(0, Math.min(css - w, x)), b = a + w;
    if (taken.some(([p, q]) => a < q + small && b > p - small)) return false;
    taken.push([a, b]); c.fillStyle = color; c.fillText(text, a, y);
    return true;
  };
  const wide = text => c.measureText(text).width, end = tr('Finish {time}', { time: fmt(S.finalTime) });
  write(end, css, INK);
  if (run.end > LIMIT) {
    const limit = tr('Limit {time}', { time: fmt(LIMIT) });
    c.fillStyle = WARN; c.fillRect(X(LIMIT) - 1, 0, 2, foot + 0.25 * em);
    write(limit, Math.min(X(LIMIT) - wide(limit) / 2, css - wide(end) - wide(limit) - 1.1 * small), WARN);
  }
  const every = [10, 30, 60, 120, 300, 600, 1200, 1800, 3600].find(s => s / run.end * scale.long > wide('00:00') * 1.6) ?? 7200;
  for (let t = 0; t < run.end; t += every) { c.fillStyle = mix(INK, GROUND, 0.5); c.fillRect(X(t), foot, 1, 0.25 * em); write(fmt(t), X(t) - wide(fmt(t)) / 2, QUIET); }
}

// ───────────────────────── The moment ─────────────────────────
// Who was sending then, by the run's time; in Foxoring who could be heard where you were.
function sending(t) {
  if (!TURNS) return { fox: run.turnAt(t).fox };
  const { index, remaining } = turnAt(t, CFG.slotSeconds, CFG.foxCount);
  return { fox: index, remaining };
}
function showMoment() {
  const t = over ?? moment, { fox, remaining } = sending(t), { x, z } = run.at(t), speed = run.speed(t), f = foxes[fox];
  drawNow(t);
  $('scrubLine').style.transform = `translateX(${scale.from + t / run.end * scale.long}px)`;
  const found = S.punches.some(p => p.code === f?.code && p.t <= t), words = [
    !f ? tr('No fox could be heard here') : !TURNS ? tr('Fox {n} could be heard here', { n: fox + 1 }) : tr('Fox {n} on air, {s} s left', { n: fox + 1, s: Math.ceil(remaining) }),
    f && found && tr('already found'), f && tr('{n} m away', { n: Math.round(Math.hypot(f.x - x, f.z - z)) }), speed < 0.05 ? tr('standing still') : tr('{n} km/h', { n: kmh(speed) }),
  ].filter(Boolean).join(' · ');
  $('momentTime').textContent = fmt(t);
  $('momentFox').innerHTML = f ? chip(fox) : '';
  $('momentSays').textContent = words;
  scrub.setAttribute('aria-valuenow', Math.round(t)); scrub.setAttribute('aria-valuetext', `${fmt(t)}, ${words}`);
}
function setMoment(t) { moment = Math.max(0, Math.min(run.end, t)); over = null; showMoment(); }

// The whole run in some 50 seconds, from the moment that is set, or from the start if that is the end.
const REPLAY = 50;
let playing = 0;                            // the frame asked for, or 0
function play(on) {
  if (on === !!playing) return;
  cancelAnimationFrame(playing); playing = 0;
  playButton.setAttribute('aria-pressed', on);
  $('playSays').textContent = on ? tr('Pause') : tr('Play');
  if (!on) return;
  if (moment >= run.end) moment = 0;
  let last = performance.now();
  const step = time => {
    if (!reviewUp()) { play(false); return; }                    // the picture was lost, and another screen is up
    const dt = Math.max(0, Math.min(0.25, (time - last) / 1000)); last = time;
    playing = requestAnimationFrame(step);
    setMoment(moment + dt * run.end / REPLAY);
    if (moment >= run.end) play(false);
  };
  playing = requestAnimationFrame(step);
}

// ───────────────────────── What is picked ─────────────────────────
function showPicked() {
  for (const b of $('lanes').querySelectorAll('button')) b.setAttribute('aria-pressed', +b.dataset.fox === foxPicked);
  $('legs').querySelectorAll('tbody tr').forEach((row, i) => { row.classList.toggle('picked', i === legPicked); row.querySelector('button').setAttribute('aria-pressed', i === legPicked); });
  drawStill(); drawChart(); showMoment();
}
function pickFox(i) { foxPicked = foxPicked === i ? -1 : i; showPicked(); }
function pickLeg(i) {
  legPicked = legPicked === i ? -1 : i;
  if (legPicked >= 0) { moment = run.legs[i].from; over = null; }
  showPicked();
}

// ───────────────────────── The legs ─────────────────────────
function writeLegs() {
  const metres = m => tr('{n} m', { n: Math.round(m) }), extra = ({ length, straight }) => { const more = Math.max(0, Math.round((length / straight - 1) * 100)); return straight > 0 ? tr('{n}%', { n: more ? `+${more}` : 0 }) : '–'; };
  const cells = l => `<td>${fmt(l.time)}</td><td>${metres(l.length)}</td><td>${extra(l)}</td><td>${l.time > 0 ? kmh(l.length / l.time) : '–'}</td><td>${l.standing ? fmt(l.standing) : '–'}</td>`;
  $('legs').tBodies[0].innerHTML = run.legs.map(l => `<tr><th scope="row"><button aria-pressed="false">${l.goal < 0 ? tr('Finish') : `${chip(l.goal)}<span class="unseen">${tr('Fox {n}', { n: l.goal + 1 })}</span>`}</button></th>${cells(l)}`
    + `<td>${l.goal < 0 ? '–' : TURNS ? l.turns : fmt(l.heard)}</td></tr>`).join('');
  $('legs').tFoot.innerHTML = `<tr><th scope="row">${tr('Total')}</th>${cells(run.total)}<td></td></tr>`;
}
// After a click by the mouse the keyboard is at the timeline again, so that Space plays and the arrows step. Whoever goes by the keyboard stays where they are.
const backToTime = e => { if (e.detail) scrub.focus({ preventScroll: true }); };
$('legs').addEventListener('click', e => { const row = e.target.closest('tbody tr'); if (row) { pickLeg(row.sectionRowIndex); backToTime(e); } });
$('lanes').insertAdjacentHTML('afterbegin', foxes.map((f, i) => `<div><button data-fox="${i}" aria-pressed="false" style="--fox:${FOX_COLORS[i]}" title="${tr('Show fox {n} alone', { n: i + 1 })}" aria-label="${tr('Show fox {n} alone', { n: i + 1 })}">${i + 1}</button></div>`).join(''));
$('lanes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pickFox(+b.dataset.fox); backToTime(e); } });
playButton.addEventListener('click', e => { play(!playing); backToTime(e); });
view.style.setProperty('--lanes', foxes.length);

// ───────────────────────── Mouse and keys ─────────────────────────
// Going over the timeline or the route shows a moment, and leaving goes back to the one that is set; a press sets it, and a drag goes on setting it. While the run plays only a press counts.
const timeUnder = e => { const { left } = scrub.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - left - scale.from) / scale.long)) * run.end; };
const REACH = 16;                           // pixels of the page: how near the route the mouse has to be
const placeUnder = e => { const { left, top, width } = now.getBoundingClientRect(), v = layout(now, 'resultReview'), f = v.W / width; return run.near(((e.clientX - left) * f - v.cx) / v.k, ((e.clientY - top) * f - v.cy) / v.k, REACH * v.dpr / v.k, over ?? moment); };
for (const [el, under] of [[scrub, timeUnder], [now, placeUnder]]) {
  let held = false;
  const point = e => {
    const t = under(e);
    if (el === now) el.classList.toggle('on', t !== null);
    if (held) { if (t !== null) setMoment(t); } else if (!playing && over !== t) { over = t; showMoment(); }
  };
  el.addEventListener('pointerdown', e => { if (e.button) return; held = true; el.setPointerCapture(e.pointerId); point(e); scrub.focus({ preventScroll: true }); e.preventDefault(); });
  el.addEventListener('pointermove', point);
  for (const name of ['pointerup', 'pointercancel']) el.addEventListener(name, () => { held = false; });
  el.addEventListener('pointerleave', () => { if (!held && over !== null) { over = null; showMoment(); } });
}
// The keys in this view: says whether it is up and the key is its. What would leave the page or change the mode (R, T) does nothing here.
const STEP = 5;                             // seconds
export function reviewKey(e) {
  if (!reviewUp() || ['Minus', 'Equal', 'NumpadSubtract', 'NumpadAdd'].includes(e.code)) return false;
  const steps = { ArrowLeft: -1, ArrowRight: 1 }[e.code], t = over ?? moment;
  if (steps && e.shiftKey) setMoment(steps > 0 ? run.turns.find(s => s.from > t + 0.01)?.from ?? run.end : run.turns.findLast(s => s.from < t - 0.01)?.from ?? 0);
  else if (steps) setMoment(t + steps * STEP);
  else if (e.code === 'Home') setMoment(0);
  else if (e.code === 'End') setMoment(run.end);
  else if (e.code === 'Space' && !e.target.closest?.('button')) { if (!e.repeat) play(!playing); }       // on a button it presses that, as on any page
  else { if (e.code === 'Escape' && !e.repeat) closeReview(); return true; }
  e.preventDefault();
  return true;
}

// ───────────────────────── Up and away ─────────────────────────
function drawAll() { drawStill(); drawChart(); showMoment(); }
// `foundSays`: the foxes' lines as on the result map. `then` is called when the result is back.
export function openReview(foundSays, then) {
  run = analyse({ route: S.route, gap: GAP, punches: S.punches, time: S.finalTime, foxes, out: corridors[0].pts, home: corridors[1].pts, slot: CFG.slotSeconds,
    heard: (x, z) => { const { index, heard } = strongestAt({ x, z }, CFG.gainMax); return heard ? index : -1; } });
  if (!run) return;
  says = foundSays; closed = then;
  foxPicked = legPicked = -1; moment = 0; over = null;
  overlay.dataset.screen = 'review';
  overlay.classList.remove('rises');        // or the result would come up anew when it is back
  writeLegs();
  scrub.setAttribute('aria-valuemax', Math.round(run.end));
  showPicked();
  $('legs').parentElement.scrollTop = 0;
  scrub.focus({ preventScroll: true });
}
function closeReview() {
  play(false);
  overlay.dataset.screen = 'finished';
  closed();
}
$('reviewBack').addEventListener('click', closeReview);
addEventListener('resize', () => { if (reviewUp()) drawAll(); });
for (const canvas of [still, now, chart]) canvas.addEventListener('contextrestored', () => { if (reviewUp()) drawAll(); });
