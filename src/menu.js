// Everything outside the race: the menu (a page of its own, MENU in config.js), the screens of a course's page before its start, in a pause and
// after the finish, and the panes (how to play, keys, map symbols, settings). The markup and its style are in index.html;
// #overlay[data-screen] says which screen is up. What the buttons do to the race is main.js's.

import { CFG, FORMATS, FOX_CODES, FOX_COLORS, LAST_KEY, MUTED, LESSON, MENU, ASKED, RACES, APP, isHome, seed, formatName, BANDS, bandName, bandFor, query, stored, keep, keepReceiver, keepPitch, keepBob, keepTest } from './config.js';
import * as world from './world.js';
import { S, player, bearings } from './state.js';
import { clock } from './receiver.js';
import { saved, GAP, COURSE_MARK } from './run.js';
import { moveBody, surfaceAt } from './body.js';
import { holdBody } from './corridors.js';
import { quickestWay, restOf, inSlices } from './quickest.js';
import { $, fmt, showToast, keysListed, listKeys, dropRaceToast } from './hud.js';
import { quality, follow } from './gfx/quality.js';
import { showMenuFox } from './gfx/props.js';
import { paintSymbols, contourStep, drawRoute, setQuickest, drawHandout } from './map.js';
import { openReview } from './review.js';
import { tr, num, reload } from './i18n.js';

const { course } = world;
const FORMAT_NAMES = { sprint: tr('Sprint'), classic: tr('Classic'), foxoring: tr('Foxoring') };
const overlay = $('overlay'), all = selector => overlay.querySelectorAll(selector);
const other = s => location.href = location.pathname + s;          // another course is another page

// ── the best run on this course and band, for each mode ──
const bestKey = mode => `${formatName}:${seed}:${mode}${bandName === '80m' ? '' : ':' + bandName}`;       // 80 m has the keys it had before there was another band
// A best run on what the seed gave before the land or the format was changed (COURSE_MARK, run.js) says nothing about this course: passed over too, and written over by the next.
// A best from before a run without a fox went unclassified is passed over, and one from before times were whole seconds is rounded as it was shown.
export const readBest = mode => { try { const was = JSON.parse(stored(bestKey(mode))); return was?.found > 0 && was.mark === COURSE_MARK ? { ...was, time: Math.floor(was.time) } : null; } catch { return null; } };
export const keepBest = (mode, run) => keep(bestKey(mode), JSON.stringify({ ...run, mark: COURSE_MARK }));

// ── rows of buttons of which one is chosen ──
function choice(id, now, choose) {
  const buttons = $(id).querySelectorAll('button');
  const show = () => { const value = now(); for (const b of buttons) b.setAttribute('aria-pressed', b.dataset.value === value); };
  for (const b of buttons) b.addEventListener('click', () => { choose(b.dataset.value); show(); });
  show();
  return show;
}

// ── the first lesson: the same screens, with other things on them (.inLesson, .notLesson). Until a race or the lesson
// has been started, once, it is the menu's main button, before Start, with a line that says for whom ──
document.body.classList.toggle('lesson', LESSON);
document.body.classList.toggle('app', APP);
const startButton = overlay.querySelector('.onMenu[data-start]'), lessonButton = overlay.querySelector('.onMenu[data-lesson]');
let suggested = false;
function suggestLesson() {
  suggested = MENU && stored('guide') !== 'seen';
  if (suggested) startButton.before(lessonButton); else startButton.after(lessonButton);
  startButton.classList.toggle('go', !suggested); lessonButton.classList.toggle('go', suggested);
  $('newHere').hidden = !suggested;
}
suggestLesson();
// A run may be waiting on the course the lesson goes back to. Only one is kept, so a run started on a new course
// would take its place: the way back then says so, and comes first at the end of the lesson.
if (LESSON && isHome(saved())) {
  for (const b of all('[data-home]')) b.textContent = tr('Back to your run');
  const fresh = overlay.querySelector('[data-first-run]'), back = fresh.parentElement.querySelector('[data-home]');
  fresh.before(back);
  fresh.classList.remove('go'); back.classList.add('go');
}

// Only one run is kept, so a run started now would take the place of one that waits on another course. The menu and the screen before
// the start say so, and have the way back to it. (A course's page takes up one on its own course at load: then the pause screen is up.)
function sayWaiting() {
  const run = LESSON ? null : saved(), want = wanted(), elsewhere = !!run && (run.seed !== want.number || run.format !== want.format);
  $('waiting').hidden = !elsewhere;
  if (!elsewhere) return;
  const n = run.punches.length;
  $('waitingSays').textContent = tr('A run is waiting on course {seed} ({format}, {band}): {time} run, {found} {n:fox|foxes} found. Starting another ends it.',
    { seed: run.seed, format: FORMAT_NAMES[run.format], band: BANDS[run.band ?? '80m'], time: fmt(run.time), n, found: n || tr('no') });
}
$('waiting').querySelector('button').addEventListener('click', () => {
  const run = saved();                   // it may have ended in another tab since
  if (run) other(query(run.seed, run.mode, run.format, run.band ?? '80m', true)); else sayWaiting();
});
addEventListener('pageshow', () => { sayWaiting(); suggestLesson(); });        // after "back" the browser may show the page as it was left

// ───────────────────────── The screens ─────────────────────────
let chosen = S.mode;                     // the mode Start and Resume will use. In a pause, trying the other one here costs nothing until then
const showModes = choice('modes', () => chosen, mode => { chosen = mode; sayRun(); sayBest(); });
export const chosenMode = () => chosen;
export function chooseMode(mode) {
  chosen = mode; showModes(); sayRun(); sayBest();
}
// The pause screen's one line on what the run counts as. While test mode is on, its own note says so.
function sayRun() {
  $('modeNote').textContent = S.tested && !S.test ? tr('Test mode was on during this run, so it will not count.')
    : !S.assisted ? tr('If you resume in Assisted, this run will count as Assisted.')
    : chosen === 'sim' ? tr('Part of this run was in Assisted, so it counts as Assisted.') : '';
}

// The format and the band are only marked here. The course they ask for is made on its own page, which Start opens (takeCourse(), below).
// The band stays as it was pressed while a format without it is chosen, and holds again when Classic is. On a course's page they are that course's.
let pick = MENU ? { format: ASKED.format, band: ASKED.band } : { format: formatName, band: bandName };
const showFormats = choice('formats', () => pick.format, format => { pick.format = format; sayChoice(); });
const showBands = choice('bands', () => bandFor(pick.format, pick.band), band => { pick.band = band; sayChoice(); });
// After the mouse the keyboard is at the big button, so that Enter goes on. Whoever goes through the buttons by the keyboard stays where they are.
for (const id of ['formats', 'bands']) $(id).addEventListener('click', e => { if (e.detail && e.target.closest('button')) startButton.focus({ preventScroll: true }); });
if (LAST_KEY > 5) $('keysHint').querySelector('.lastKey').textContent = LAST_KEY;

const HEADING = {
  menu: () => [tr('Fox Hunt'), FORMATS[pick.format].weak ? tr('Find {n} weak transmitters by map and ear', { n: FORMATS[pick.format].foxes }) : tr('Find five hidden transmitters by ear and map')],
  ready: () => LESSON ? [tr('First lesson'), tr('Find one fox, step by step')] : [`${FORMAT_NAMES[formatName]}, ${BANDS[bandName]}`, tr('Course {seed}', { seed })],
  paused: () => [tr('Paused'), LESSON ? $('lessonStep').textContent || tr('First lesson') : ''],         // sayPause() tells the rest
  finished: LESSON ? () => [tr('Lesson done'), tr('You found a fox and the finish')] : null,      // of a race, showResult() writes it
};
const chip = (i, open) => `<span class="chip${open ? ' open' : ''}" style="--fox:${FOX_COLORS[i]}">${i + 1}</span>`;
// How far the run has come: what the clock and the chips beside it show in a race, in either mode.
function sayPause() {
  if (LESSON) { $('pauseLesson').textContent = $('lessonSays').textContent; return; }
  $('pauseTime').textContent = fmt(Math.max(0, clock() - S.raceStart));
  $('pauseLimit').textContent = tr('of {limit}:00', { limit: course.limitMin });
  $('pauseFoxes').innerHTML = world.foxes.map((f, i) => chip(i, !f.found)).join('');
  $('pauseFoxes').setAttribute('aria-label', tr('{found} of {all} foxes found', { found: S.punches.length, all: CFG.foxCount }));
  $('pauseCourse').textContent = `${FORMAT_NAMES[formatName]} · ${BANDS[bandName]} · ${tr('course {seed}', { seed })}`;
}
// Before the start: what a runner is told there. The map beside it is showMap()'s.
function sayReady() {
  $('readyLength').textContent = tr('about {km} km', { km: num((course.length / 1000).toFixed(1)) });
  $('readyLimit').textContent = tr('{min} min', { min: course.limitMin });
  $('readyFoxes').textContent = CFG.foxCount;
  sayBest();
}
function sayBest() {
  if (LESSON || MENU) return;
  $('readyMode').textContent = chosen === 'sim' ? tr('Realistic') : tr('Assisted');
  const best = readBest(chosen);
  $('readyBest').textContent = best ? tr('{found} of {all} in {time}', { found: best.found, all: CFG.foxCount, time: fmt(best.time) }) : tr('none yet');
}
export const HOME_SCREEN = MENU ? 'menu' : 'ready';                // what is up while no race is on
export function showScreen(name) {
  overlay.dataset.screen = name;
  if (HEADING[name]) [$('title').textContent, $('sub').textContent] = HEADING[name]();
  if (name === HOME_SCREEN) { sayWaiting(); tabIsFree = true; }
  if (name === 'ready') sayReady();
  if (name === 'paused') sayPause();
  if (['ready', 'finished'].includes(name)) $('sheet').append($('menuNav')); else $('ways').prepend($('menuNav'));          // there the tabs stand under all else, and Tab goes by what is seen
  chooseMode(S.mode);
  document.body.classList.add('menus');
  dropRaceToast();
  overlay.classList.toggle('rises', overlay.classList.contains('hide'));
  overlay.classList.remove('hide');
  $('reviewButton').hidden = S.route.length < 6;       // two points
  if (name === 'finished') { tellBearings(); showMap(); tellQuickest(); }
  else { showMap(); leadFromHere(); }
  // Enter goes on. Not after a race: a key still held down at the finish would press the button.
  (name === 'finished' ? $('title') : name === 'menu' ? (suggested ? lessonButton : startButton) : overlay.querySelector(name === 'ready' ? '[data-start].onReady' : '[data-start].onPaused')).focus({ preventScroll: true });
}
export function hideMenus() {
  openPane(null);
  if (bigBox()) setMapBig(false);
  keep('guide', 'seen');                 // a race or the lesson has begun: no newcomer any more
  document.body.classList.remove('menus');
  overlay.classList.add('hide');
  document.activeElement?.blur();        // or the button just pressed goes on hearing the keyboard
}

// Start was pressed before the first picture: the loading screen again, until it is there (main.js).
export function showLoading() {
  openPane(null);
  if (bigBox()) setMapBig(false);
  overlay.dataset.screen = 'loading';
  document.activeElement?.blur();
}

// `run`: { found, time, over, mode (what it counts as), was (the best before it, or null), better }
export function showResult({ found, time, over, mode, was, better }) {
  const named = mode === 'sim' ? tr('Realistic') : tr('Assisted'), all = CFG.foxCount;
  const best = { mode: named, band: bandName === '80m' ? '' : tr(' on {band}', { band: BANDS[bandName] }), all, found: was?.found, time: was && fmt(was.time) };
  $('title').textContent = over ? tr('Over the time limit') : !found ? tr('Not classified') : found === all ? tr('All foxes found') : tr('Finished');
  $('sub').textContent = `${FORMAT_NAMES[formatName]} · ${BANDS[bandName]} · ${named}${S.tested ? tr(' · test run') : ''} · ${tr('course {seed}', { seed })}`;
  $('result').innerHTML = `<div><b>${found}<small> / ${all}</small></b><span class="quiet">${tr('foxes found')}</span></div>`
    + ` <div><b>${fmt(time)}</b><span class="quiet">${tr('of {limit}:00', { limit: course.limitMin })}</span></div>`;
  $('overrun').textContent = over ? tr('A run over the time limit does not count.') : !found ? tr('No fox found: a run without one is not classified.') : '';
  $('counted').textContent = mode === S.mode ? '' : tr('Part of this run was in Assisted, so it counts as Assisted.');
  $('best').textContent = over || !found ? '' : S.tested ? tr('Test mode was on during this run, so it does not count.') : !was ? tr('This is your first {mode} result on this course{band}.', best)
    : better ? tr('New {mode} best on this course{band}. It was {found} of {all} in {time}.', best)
    : tr('Your {mode} best on this course{band}: {found} of {all} in {time}.', best);
  let before = 0;
  const leg = t => { const now = Math.floor(Math.max(0, t)), l = now - before; before = now; return `+${fmt(l)}`; };
  const rows = S.punches.map(({ code, t }) => `<tr><td>${chip(FOX_CODES.indexOf(code))}</td><td>${code}</td><td class="quiet">${leg(t)}</td><td>${fmt(t)}</td></tr>`);
  world.foxes.forEach(({ code }, i) => { if (!S.punches.some(p => p.code === code)) rows.push(`<tr class="missed"><td>${chip(i, true)}</td><td>${code}</td><td></td><td>${tr('not found')}</td></tr>`); });
  $('splits').innerHTML = rows.join('') + `<tr><td colspan="2">${tr('Finish')}</td><td class="quiet">${leg(time)}</td><td>${fmt(time)}</td></tr>`;
}

// ── the map: before the start as it is handed out (IARU 26.5, S5.2), beside the result with the way you ran. A click on it or Tab shows it as large as
// the window. Not before the start in Foxoring, where it is handed out after it (F26.5) ──
const BOXES = { ready: $('handout'), finished: $('route') };          // the two places for it: a button with the map in it, and what is written round it
const ORDER = [tr('1st'), tr('2nd'), tr('3rd'), tr('4th'), tr('5th'), tr('6th'), tr('7th'), tr('8th')];
// The one on the screen, or none: a pane takes its place while it is open.
function mapBox() {
  const name = overlay.dataset.screen;
  return open || name === 'finished' && LESSON || name === 'ready' && CFG.circle ? null : BOXES[name] ?? null;
}
const isBig = box => !!box?.classList.contains('big'), bigBox = () => Object.values(BOXES).find(isBig);
function showMap() {
  const box = mapBox();
  if (box === BOXES.ready) drawHandout($('handoutMap'), isBig(box));
  if (box !== BOXES.finished) return;
  drawRoute($('routeMap'), isBig(box), foundSays(), quickestOn && quickest, bearingsOn ? bearings : []);
}
const foundSays = () => world.foxes.map(({ code }) => { const i = S.punches.findIndex(p => p.code === code); return i < 0 ? '' : `${ORDER[i]} · ${fmt(S.punches[i].t)}`; });
// The analysis of the run (review.js) is a view of its own over the result, which comes back as it was.
$('reviewButton').addEventListener('click', () => { openPane(null); openReview(foundSays(), () => { showMap(); $('reviewButton').focus({ preventScroll: true }); }); });
// The quickest way, looked for a little between one picture and the next, one search at a time (`seeking`). `quickest` is the whole course's, whatever has
// been found: worked out once, for the result. `ahead` is for the race's map in test mode: from where you are, through the foxes still to find.
export let quickest = null, ahead = null;
let quickestOn = true, seeking = null, told = false, kept = {};
const km = metres => `${num((metres / 1000).toFixed(1))} km`;
const heldBody = dt => { const was = { x: player.x, z: player.z }; moveBody(dt, body => holdBody(world, was, body)); };
const search = asked => inSlices(quickestWay(world, { moveBody: heldBody, surfaceAt }, { ...asked, kept }));
const wordsFor = (from, { time, length, order }) => {
  const about = tr('{way}: about {time}', { way: from, time: fmt(time) }), by = order.length ? tr('{n:fox|foxes} {order}', { n: order.length, order: order.map(i => i + 1).join(' ') }) : tr('to the finish');
  return [`${about}, ${km(length)}, ${by}`, `${about}, ${by}`, about];
};
async function seekQuickest() {
  const way = quickest ?? await search();
  if (way) quickest ??= { ...way, words: wordsFor(tr('Quickest way'), way) };
}
const OFF = 30, ALONG = 60;               // metres off the line, or gone along it, after which it is worked out again
const isFound = i => world.foxes[i].found, stillLeft = () => world.foxes.map((f, i) => i).filter(i => !isFound(i));
const isFor = left => way => way.order.length === left.length && way.order.every(i => left.includes(i)) && (S.home || !way.direct);      // `direct` leads from inside the corridor to the line
// Called at every step of a race, and when a menu comes up or test mode goes on: nearly always there is nothing to do.
export function leadFromHere() {
  if (LESSON || MENU || !S.test || seeking || !['menu', 'running', 'paused'].includes(S.state)) return;
  const left = stillLeft(), { x, z } = player;
  if (ahead && isFor(left)(ahead)) { const { off, along } = restOf(ahead, isFound, S.home, x, z); if (off <= OFF && along <= ALONG) return; }
  const atStart = left.length === CFG.foxCount && Math.hypot(x - world.start.x, z - world.start.z) < 1;      // then it is the whole course's
  seeking = (async () => {
    if (atStart) await seekQuickest();
    const way = (atStart ? quickest : await search({ here: [x, z], left, direct: !left.length && S.home })) ?? { order: left, line: [[x, z]], ends: left.map(() => 0).concat(0, 0), none: true };
    // Out of date by now? Then it is thrown away, and the next one begun. (Gone far along it is no reason: it is nearer to the truth than the one before.)
    if (isFor(stillLeft())(way) && restOf(way, isFound, S.home, player.x, player.z).off <= OFF) setQuickest(ahead = { ...way, words: way.none ? [] : wordsFor(tr('Quickest way from here'), way) });
  })().then(() => { seeking = null; leadFromHere(); }, error => { console.error(error); seeking = Promise.resolve(); });      // after an error no more of them
}
// On the result screen: the words under the map, which switch its line off and on.
async function tellQuickest() {
  if (LESSON || told) return;
  told = true;
  let gone = 0;
  for (let i = 3, r = S.route; i < r.length; i += 3) { const d = Math.hypot(r[i] - r[i - 3], r[i + 1] - r[i - 2]); if (d <= GAP) gone += d / 10; }
  $('routeLength').textContent = km(gone);
  const button = $('quickestButton'), says = $('quickestSays');
  await seeking;                           // one from test mode may still be at it
  try { await seekQuickest(); } catch (error) { console.error(error); }
  kept = {};                               // no more searches on this page
  if (!quickest) { button.hidden = true; return; }
  says.innerHTML = `${quickest.words.at(-1)}, ${km(quickest.length)} <span class="chips" role="img" aria-label="${tr('{n:fox|foxes} {order}', { n: quickest.order.length, order: quickest.order.map(i => i + 1).join(' ') })}">${quickest.order.map(i => chip(i)).join('')}</span>`;
  button.disabled = false;
  $('quickestSwitch').textContent = tr('Hide');
  button.addEventListener('click', () => {
    quickestOn = !quickestOn;
    button.setAttribute('aria-pressed', quickestOn);
    $('quickestSwitch').textContent = quickestOn ? tr('Hide') : tr('Show');
    showMap();
  });
  showMap();
}
// The words for your bearings, a switch like the one for the quickest way. How far off they were is said only of those whose number names a fox.
let bearingsOn = true;
function tellBearings() {
  const button = $('bearingsButton');
  button.hidden = LESSON || !bearings.length;
  const off = bearings.flatMap(({ x, z, yaw, color }) => {
    const f = world.foxes[FOX_COLORS.indexOf(color)];
    if (!f) return [];
    const a = Math.atan2(x - f.x, z - f.z) - yaw;            // yaw 0 looks along -z
    return [Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) * 180 / Math.PI];
  }).sort((a, b) => a - b);
  const n = off.length, median = n && Math.round((off[(n - 1) >> 1] + off[n >> 1]) / 2);
  $('bearingsSays').textContent = tr('Bearings: {n}', { n: bearings.length })
    + (!n ? '' : `${n < bearings.length ? tr(' · {n} for a fox,', { n }) : ' ·'} ${n > 1 ? tr('median {angle}° off', { angle: median }) : tr('{angle}° off', { angle: median })}`);
}
$('bearingsButton').addEventListener('click', () => {
  bearingsOn = !bearingsOn;
  $('bearingsButton').setAttribute('aria-pressed', bearingsOn);
  $('bearingsSwitch').textContent = bearingsOn ? tr('Hide') : tr('Show');
  showMap();
});
const mapButtonOf = box => box.querySelector('[data-map]');
function setMapBig(on) {
  const box = on ? mapBox() : bigBox(), button = mapButtonOf(box);
  box.classList.toggle('big', on);
  button.setAttribute('aria-expanded', on);
  if (box === BOXES.finished) button.focus({ preventScroll: true });       // before the start the keyboard stays at the big button, so that Enter goes on
  showMap();
}
for (const box of Object.values(BOXES)) {
  mapButtonOf(box).addEventListener('click', () => setMapBig(!isBig(box)));
  box.addEventListener('click', e => { if (isBig(box) && !mapButtonOf(box).contains(e.target)) setMapBig(false); });       // beside the big map
}
addEventListener('resize', showMap);
$('routeMap').addEventListener('contextrestored', showMap);
$('handoutMap').addEventListener('contextrestored', e => { e.target.painted = null; showMap(); });
// Tab opens the map from where the screen itself left the keyboard, or from nowhere, and closes it from anywhere. The next one goes on to the buttons,
// as on any page. Before the start that holds until the mouse is next used: there the keyboard is left at a button.
let tabIsFree = true;
overlay.addEventListener('pointerdown', () => { tabIsFree = true; });
export function mapKey(shift) {
  const box = mapBox(), at = document.activeElement;
  if (!box) return false;
  if (isBig(box)) { setMapBig(false); tabIsFree = false; return true; }
  if (at !== document.body && (box === BOXES.finished ? at !== $('title') : shift || !tabIsFree || !at.matches('[data-start]'))) { tabIsFree = false; return false; }
  setMapBig(true);
  return true;
}

// ── the course asked for: its number, typed or pasted (a whole link works too), with the format and the band chosen. Nothing of it is known here: it is made
// on its own page, which Start, or Enter in the field, opens ──
let open = null;                         // the pane that is up (openPane(), below)
const seedField = $('courseSeed'), says = $('courseSays');
seedField.value = ASKED.seed;
// What the field says: a number, and what else a link names; null if it makes no sense.
function typedCourse() {
  const typed = seedField.value.trim(), inLink = typed.match(/[?&]seed=(\d+)/), number = inLink?.[1] ?? typed.match(/^#?\s*(\d+)$/)?.[1];
  if (!number || Number(number) > 0xffffffff) return null;
  const part = (name, values) => { const v = typed.match(new RegExp(`[?&]${name}=(\\w+)`))?.[1]; return inLink && values.includes(v) ? v : undefined; };
  return { number: Number(number), format: part('course', RACES), band: part('band', ['80m', '2m']), mode: part('mode', ['arcade', 'sim']), inLink: !!inLink };
}
// The course asked for by now; on a course's page, that course. A number that makes no sense counts as the one the page came with here; `sane` says so.
function wanted() {
  const typed = MENU ? typedCourse() : { number: seed };
  return { number: typed?.number ?? ASKED.seed, format: pick.format, band: bandFor(pick.format, pick.band), sane: !!typed };
}
// The menu's address with what is chosen by now, or with another number.
export function wantedQuery(number) { const want = wanted(); return query(number ?? want.number, chosen, want.format, want.band); }
if (MENU) reload.address = () => location.pathname + wantedQuery();       // another language loads the page anew
// The menu keeps what is chosen in its address: for a reload, a link, and the way back from the course's page.
export function rememberChoice() { if (MENU) try { history.replaceState(null, '', wantedQuery()); } catch { /* file://, or too often */ } }
// All in the menu and in the panes that goes by what has been chosen, from FORMATS alone.
function sayChoice() {
  const { format, band } = wanted(), { slotSeconds, foxes } = FORMATS[format];
  showFormats(); showBands(); showMenuFox(format, band);
  document.body.classList.toggle('on2', band === '2m');         // what belongs to the other band is hidden (.only2, .only80)
  for (const name of ['foxoring', 'sprint']) document.body.classList.toggle(name, format === name);     // and what belongs to another format (.onlyFoxoring, .notFoxoring, .onlySprint, .notSprint)
  $('slotLabel').textContent = slotSeconds;
  $('contourStep').textContent = !MENU ? num(contourStep) : format === 'sprint' ? tr('2.5 or 5') : 5;          // Sprint's goes by the land (CONTOUR in map.js)
  for (const e of all('.lastKey')) e.textContent = Math.max(5, foxes);
  if (overlay.dataset.screen === 'menu') $('sub').textContent = HEADING.menu()[1];
  says.textContent = '';
  if (MENU) { sayWaiting(); rememberChoice(); }
  if (open === 'legend') paintLegend();                         // a symbol of one format only may have come into view
}
sayChoice();
// Opens the page of the course asked for, if the field makes sense.
export function takeCourse() {
  if (!wanted().sane) { says.textContent = tr('Type a course number up to 4294967295, or paste a link to a course.'); seedField.focus(); return; }
  const want = wanted();
  rememberChoice();                      // the way back leads to it
  other(query(want.number, chosen, want.format, want.band, true));
}
export function setNumber(n) { seedField.value = n; sayChoice(); }
seedField.addEventListener('focus', () => seedField.select());
seedField.addEventListener('input', () => {
  const typed = typedCourse();
  if (typed?.inLink) pick = { format: typed.format ?? 'classic', band: typed.band ?? '80m' };          // what a link names is chosen where you can see it, its mode too
  if (typed?.mode && typed.mode !== chosen) $('modes').querySelector(`[data-value=${typed.mode}]`).click();
  sayChoice();
});
$('courseForm').addEventListener('submit', e => { e.preventDefault(); takeCourse(); });

// ───────────────────────── The panes ─────────────────────────
const navFor = id => overlay.querySelector(`[data-pane=${id}]`);
export function openPane(id) {
  if (id && overlay.dataset.screen === 'failed') return;           // nothing beside that screen, even if it came up while the game was loading
  if (open) { $(open).hidden = true; navFor(open).setAttribute('aria-expanded', false); }
  open = id;
  if (id === 'settings') showSettings();
  if (id) { $(id).hidden = false; $(id).scrollTop = 0; navFor(id).setAttribute('aria-expanded', true); }
  if (id === 'legend') paintLegend();
  showMap();
}
const paintLegend = () => paintSymbols(all('#legend canvas'));
addEventListener('resize', () => { if (open === 'legend') paintLegend(); });
export function closePane() {            // Esc; says whether there was one to close
  if (bigBox()) { setMapBig(false); return true; }
  if (!open) return false;
  const back = navFor(open);
  openPane(null);
  back.focus();
  return true;
}
for (const b of all('[data-pane]')) {
  b.setAttribute('aria-expanded', false); b.setAttribute('aria-controls', b.dataset.pane);
  b.addEventListener('click', () => openPane(open === b.dataset.pane ? null : b.dataset.pane));
}
for (const b of all('[data-close]')) b.addEventListener('click', closePane);

// ───────────────────────── Settings ─────────────────────────
// Each takes effect at once and is remembered. The keys that change the same things come here too.
const LEVELS = { ultra: tr('Ultra'), high: tr('High'), medium: tr('Medium'), low: tr('Low') };
const showQuality = choice('setQuality', () => quality.mode, mode => quality.set(mode));
const showResolution = choice('setResolution', () => quality.resolution, r => { quality.resolution = r; });
function showPicture() {
  const { reduced, resolution } = quality.settings;
  showQuality(); showResolution();
  $('qualityNow').textContent = quality.mode === 'auto' ? tr('Now at {level}. Goes down if the game runs slowly, up if it can.', { level: LEVELS[quality.level] })
    : quality.mode === 'ultra' ? tr('For a strong graphics card. Stays at this level, however slowly the game runs.') : tr('Stays at this level, however slowly the game runs.');
  const left = quality.mode === 'auto' && !quality.chosen;       // to the automatic mode
  const plain = left && !quality.smooth && !quality.smoothNext;       // by the automatic mode's doing, which goes on
  $('resolutionNow').textContent = plain ? tr('Lowered by Auto: the game was slow even at Low, so edges are not smoothed either. Choose a resolution, and they will be from the next course on.')
    : (reduced ? (left ? tr('Lowered by Auto: the game was slow even at Low. Choose Full to keep it sharp.')
      : resolution === 'half' ? tr('A quarter of the pixels or fewer: the fastest, but the least sharp.') : tr('Fewer pixels: faster, but less sharp.'))
    : left ? tr('All the pixels your screen has. If the game is slow even at Low, Auto reduces them.')
    : resolution === 'increased' ? tr('Up to twice as many pixels as your screen has, for smoother edges. For a strong graphics card; on a 4K screen it is the same as Full.') : tr('All the pixels your screen has.'))
      + (quality.smooth ? '' : ' ' + tr('Edges are not smoothed yet: they will be from the next course on.'));
}
follow(showPicture);

// The slider moves in equal steps of loudness, as the keys do: 1% at one end, 100% at the other.
const volume = $('setVolume');
export function setVolume(v) {
  CFG.volume = Math.max(0.01, Math.min(1, v));
  if (S.audio) S.audio.master.gain.value = MUTED ? 0 : CFG.volume;
  keep('volume', CFG.volume);
  showVolume();
}
function showVolume() {
  volume.value = 50 * Math.log10(CFG.volume * 100);
  $('volumeNow').textContent = volume.ariaValueText = tr('{n}%', { n: Math.round(CFG.volume * 100) });
}
volume.addEventListener('input', () => setVolume(10 ** (volume.value / 50) / 100));
$('volumeNote').textContent = MUTED ? tr('This page is silent whatever is set here (?mute in its address).') : tr('The − and + keys change it too.');

// Mouse sensitivity goes in doublings; the middle is 1, which is CFG.mouseSens as it stands.
const mouse = $('setMouse');
function showMouse() {
  mouse.value = Math.log2(CFG.mouseScale);
  $('mouseNow').textContent = mouse.ariaValueText = `${num(CFG.mouseScale.toFixed(2))}×`;
}
mouse.addEventListener('input', () => { CFG.mouseScale = 2 ** mouse.value; keep('mouse', CFG.mouseScale); showMouse(); });

// Which receiver you carry changes nothing but what you see, so it can be swapped at any time.
export function setReceiver(rx) { S.rx = rx; keepReceiver(rx); showReceiver(); }
const showReceiver = choice('setReceiver', () => S.rx, setReceiver);
keepReceiver(S.rx);
export function setPitch(on) { S.pitch = on; keepPitch(on); showPitch(); if (S.state === 'running') showToast(on ? tr('Pitch tone on: the higher, the stronger') : tr('Pitch tone off'), true); }
const showPitch = choice('setPitch', () => S.pitch ? 'on' : 'off', v => setPitch(v === 'on'));
choice('setBob', () => S.bob ? 'on' : 'off', v => { S.bob = v === 'on'; keepBob(S.bob); });

const showKeysSetting = choice('setKeys', () => keysListed() ? 'on' : 'off', v => listKeys(v === 'on'));

function setTest(on) {
  S.test = on;
  keepTest(on);
  leadFromHere();
  showTest();
}
const showTestSetting = choice('setTest', () => S.test ? 'on' : 'off', v => setTest(v === 'on'));
function showTest() {
  overlay.querySelector('.testNote').hidden = !S.test;
  sayRun();
  showTestSetting();
}
overlay.querySelector('[data-test-off]').addEventListener('click', () => setTest(false));
showTest();

function showSettings() { showPicture(); showVolume(); showMouse(); showKeysSetting(); }
showSettings();
