// Everything outside the race: the start, pause and result screens, and the panes beside them (how
// to play, keys, map symbols, settings). The markup and its style are in index.html;
// #overlay[data-screen] says which screen is up. What the buttons do to the race is main.js's.

import { CFG, FORMATS, FOX_CODES, FOX_COLORS, COURSE_COLOR, LAST_KEY, MUTED, LESSON, RACES, isHome, seed, formatName, BANDS, bandName, bandFor, query, stored, keep, keepReceiver, keepPitch, keepBob, keepTest } from './config.js';
import * as world from './world.js';
import { S, player, bearings } from './state.js';
import { clock } from './receiver.js';
import { saved, GAP, COURSE_MARK } from './run.js';
import { moveBody, surfaceAt } from './body.js';
import { holdBody } from './corridors.js';
import { quickestWay, restOf, inSlices } from './quickest.js';
import { $, fmt, showToast, keysAtStart, setKeysAtStart, dropRaceToast } from './hud.js';
import { quality, follow } from './gfx/quality.js';
import { paintSymbols, contourStep, drawRoute, setQuickest, drawHandout } from './map.js';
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

// ── the first lesson: the same screens, with other things on them (.inLesson, .notLesson). Until How to play
// has been closed or a race started, once, the start screen suggests it before Start ──
document.body.classList.toggle('lesson', LESSON);
const suggested = !LESSON && stored('guide') !== 'seen', startButton = overlay.querySelector('.onMenu[data-start]'), lessonButton = overlay.querySelector('.onMenu[data-lesson]');
if (suggested) startButton.before(lessonButton);
if (LESSON) startButton.before($('mapButton'));        // there is no course field there for it to stand beside
// A run may be waiting on the course the lesson goes back to. Only one is kept, so a run started on a new course
// would take its place: the way back then says so, and comes first at the end of the lesson.
if (LESSON && isHome(saved())) {
  for (const b of all('[data-home]')) b.textContent = tr('Back to your run');
  const fresh = overlay.querySelector('[data-first-run]'), back = fresh.parentElement.querySelector('[data-home]');
  fresh.before(back);
  fresh.classList.remove('go'); back.classList.add('go');
}

// Only one run is kept, so a run started here would take the place of one that waits on another course. The start
// screen says so, and has the way back to it. (One on this course is taken up at load: then the pause screen is up.)
function sayWaiting() {
  const run = LESSON ? null : saved(), elsewhere = !!run && (run.seed !== seed || run.format !== formatName);
  $('waiting').hidden = !elsewhere;
  if (!elsewhere) return;
  const n = run.punches.length;
  $('waitingSays').textContent = tr('A run is waiting on course {seed} ({format}, {band}): {time} run, {found} {n:fox|foxes} found. Starting here ends that run.',
    { seed: run.seed, format: FORMAT_NAMES[run.format], band: BANDS[run.band ?? '80m'], time: fmt(run.time), n, found: n || tr('no') });
}
$('waiting').querySelector('button').addEventListener('click', () => {
  const run = saved();                   // it may have ended in another tab since
  if (run) other(query(run.seed, run.mode, run.format, run.band ?? '80m')); else sayWaiting();
});
addEventListener('pageshow', sayWaiting);        // after "back" the browser may show the page as it was left

// ───────────────────────── The screens ─────────────────────────
let chosen = S.mode;                     // the mode Start and Resume will use. In a pause, trying the other one here costs nothing until then
const showModes = choice('modes', () => chosen, mode => { chosen = mode; sayRun(); });
export const chosenMode = () => chosen;
export function chooseMode(mode) {
  chosen = mode; showModes(); sayRun();
}
// The pause screen's one line on what the run counts as. While test mode is on, its own note says so.
function sayRun() {
  $('modeNote').textContent = S.tested && !S.test ? tr('Test mode was on during this run, so it will not count.')
    : !S.assisted ? tr('If you resume with help, this run will count as one with help.')
    : chosen === 'sim' ? tr('Part of this run was with help, so it counts as one with help.') : '';
}

// The format and the band are only marked here. The course they ask for is made when its page is loaded, which the big button does (takeCourse(), below).
// The band stays as it was pressed while a format without it is chosen, and holds again when Classic is.
let pick = { format: formatName, band: bandName };
const showFormats = choice('formats', () => pick.format, format => { pick.format = format; sayChoice(); });
const showBands = choice('bands', () => bandFor(pick.format, pick.band), band => { pick.band = band; sayChoice(); });
// After the mouse the keyboard is at the big button, so that Enter goes on. Whoever goes through the buttons by the keyboard stays where they are.
for (const id of ['formats', 'bands']) $(id).addEventListener('click', e => { if (e.detail && e.target.closest('button')) startButton.focus({ preventScroll: true }); });
if (LAST_KEY > 5) $('keysHint').querySelector('.lastKey').textContent = LAST_KEY;

const HEADING = {
  menu: () => LESSON ? [tr('First lesson'), tr('Find one fox, step by step')] : [tr('Fox Hunt'), FORMATS[pick.format].weak ? tr('Find {n} weak transmitters by map and ear', { n: FORMATS[pick.format].foxes }) : tr('Find five hidden transmitters by ear and map')],
  paused: () => [tr('Paused'), LESSON ? $('lessonStep').textContent || tr('First lesson')
    : `${tr('{found} of {all} foxes found · {time} of {limit}:00', { found: S.punches.length, all: CFG.foxCount, time: fmt(Math.max(0, clock() - S.raceStart)), limit: course.limitMin })}\n${FORMAT_NAMES[formatName]} · ${BANDS[bandName]} · ${tr('course {seed}', { seed })}`],
  finished: LESSON ? () => [tr('Lesson done'), tr('You found a fox and the finish')] : null,      // of a race, showResult() writes it
};
export function showScreen(name) {
  overlay.dataset.screen = name;
  if (HEADING[name]) [$('title').textContent, $('sub').textContent] = HEADING[name]();
  if (name === 'menu') { sayWaiting(); tabIsFree = true; }
  chooseMode(S.mode);
  document.body.classList.add('menus');
  dropRaceToast();
  overlay.classList.remove('hide');
  if (name === 'finished') { tellBearings(); showRoute(); tellQuickest(); }
  else leadFromHere();
  // Enter goes on. Not after a race: a key still held down at the finish would press the button.
  (name === 'finished' ? $('title') : name === 'menu' ? (suggested ? lessonButton : startButton) : overlay.querySelector('[data-start].onPaused')).focus({ preventScroll: true });
}
export function hideMenus() {
  openPane(null);
  resetCourse();                         // a script may start the race with another course chosen
  if (LESSON) keep('guide', 'seen');
  document.body.classList.remove('menus');
  overlay.classList.add('hide');
  document.activeElement?.blur();        // or the button just pressed goes on hearing the keyboard
}

// Start was pressed before the first picture: the loading screen again, until it is there (main.js).
export function showLoading() {
  openPane(null);
  overlay.dataset.screen = 'loading';
  document.activeElement?.blur();
}

const chip = i => `<span class="chip" style="--fox:${FOX_COLORS[i]}">${i + 1}</span>`;
// `run`: { found, time, over, mode (what it counts as), was (the best before it, or null), better }
export function showResult({ found, time, over, mode, was, better }) {
  const named = mode === 'sim' ? tr('Without help') : tr('With help'), all = CFG.foxCount;
  const best = { mode: mode === 'sim' ? tr('without help') : tr('with help'), band: bandName === '80m' ? '' : tr(' on {band}', { band: BANDS[bandName] }), all, found: was?.found, time: was && fmt(was.time) };
  $('title').textContent = over ? tr('Over the time limit') : !found ? tr('Not classified') : found === all ? tr('All foxes found') : tr('Finished');
  $('sub').textContent = `${FORMAT_NAMES[formatName]} · ${BANDS[bandName]} · ${named}${S.tested ? tr(' · test run') : ''} · ${tr('course {seed}', { seed })}`;
  $('result').innerHTML = `<div><b>${found}<small> / ${all}</small></b><span class="quiet">${tr('foxes found')}</span></div>`
    + ` <div><b>${fmt(time)}</b><span class="quiet">${tr('of {limit}:00', { limit: course.limitMin })}</span></div>`;
  $('overrun').textContent = over ? tr('A run over the time limit does not count.') : !found ? tr('No fox found: a run without one is not classified.') : '';
  $('counted').textContent = mode === S.mode ? '' : tr('Part of this run was with help, so it counts as one with help.');
  $('best').textContent = over || !found ? '' : S.tested ? tr('Test mode was on during this run, so it does not count.') : !was ? tr('This is your first result on this course{band}, {mode}.', best)
    : better ? tr('New best on this course{band}, {mode}. It was {found} of {all} in {time}.', best)
    : tr('Your best on this course{band}, {mode}: {found} of {all} in {time}.', best);
  let before = 0;
  const leg = t => { const now = Math.floor(Math.max(0, t)), l = now - before; before = now; return `+${fmt(l)}`; };
  const rows = S.punches.map(({ code, t }) => `<tr><td>${chip(FOX_CODES.indexOf(code))}</td><td>${code}</td><td class="quiet">${leg(t)}</td><td>${fmt(t)}</td></tr>`);
  world.foxes.forEach(({ code }, i) => { if (!S.punches.some(p => p.code === code)) rows.push(`<tr class="missed"><td>${chip(i)}</td><td>${code}</td><td></td><td>${tr('not found')}</td></tr>`); });
  if (S.beacon !== null) rows.push(`<tr><td><span class="chip" style="--fox:${COURSE_COLOR}">B</span></td><td>MO</td><td class="quiet">${leg(S.beacon)}</td><td>${fmt(S.beacon)}</td></tr>`);
  $('splits').innerHTML = rows.join('') + `<tr><td colspan="2">${tr('Finish')}</td><td class="quiet">${leg(time)}</td><td>${fmt(time)}</td></tr>`;
}

// ── the map with the way you ran, beside the result; a click on it or Tab shows it as large as the window ──
const routeBox = $('route'), routeButton = $('routeButton');
const ORDER = [tr('1st'), tr('2nd'), tr('3rd'), tr('4th'), tr('5th'), tr('6th'), tr('7th'), tr('8th')];
const routeShows = () => overlay.dataset.screen === 'finished' && !LESSON && !open;       // a pane takes its place while it is open
const routeIsBig = () => routeBox.classList.contains('big');
function showRoute() {
  if (!routeShows()) return;
  const says = code => { const i = S.punches.findIndex(p => p.code === code); return i < 0 ? '' : `${ORDER[i]} · ${fmt(S.punches[i].t)}`; };
  drawRoute($('routeMap'), routeIsBig(), world.foxes.map(f => says(f.code)), quickestOn && quickest, bearingsOn ? bearings : []);
}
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
const registered = () => S.beacon !== null;
const isFor = left => way => way.order.length === left.length && way.order.every(i => left.includes(i)) && (registered() || !way.direct);      // `direct` leads past the beacon, to the line
// Called at every step of a race, and when a menu comes up or test mode goes on: nearly always there is nothing to do.
export function leadFromHere() {
  if (LESSON || !S.test || seeking || !['menu', 'running', 'paused'].includes(S.state)) return;
  const left = stillLeft(), { x, z } = player;
  if (ahead && isFor(left)(ahead)) { const { off, along } = restOf(ahead, isFound, registered(), x, z); if (off <= OFF && along <= ALONG) return; }
  const atStart = left.length === CFG.foxCount && Math.hypot(x - world.start.x, z - world.start.z) < 1;      // then it is the whole course's
  seeking = (async () => {
    if (atStart) await seekQuickest();
    const way = (atStart ? quickest : await search({ here: [x, z], left, direct: !left.length && registered() })) ?? { order: left, line: [[x, z]], ends: left.map(() => 0).concat(0, 0), none: true };
    // Out of date by now? Then it is thrown away, and the next one begun. (Gone far along it is no reason: it is nearer to the truth than the one before.)
    if (isFor(stillLeft())(way) && restOf(way, isFound, registered(), player.x, player.z).off <= OFF) setQuickest(ahead = { ...way, words: way.none ? [] : wordsFor(tr('Quickest way from here'), way) });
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
  says.innerHTML = `${quickest.words.at(-1)}, ${km(quickest.length)} <span class="chips" role="img" aria-label="${tr('{n:fox|foxes} {order}', { n: quickest.order.length, order: quickest.order.map(i => i + 1).join(' ') })}">${quickest.order.map(chip).join('')}</span>`;
  button.disabled = false;
  $('quickestSwitch').textContent = tr('Hide');
  button.addEventListener('click', () => {
    quickestOn = !quickestOn;
    button.setAttribute('aria-pressed', quickestOn);
    $('quickestSwitch').textContent = quickestOn ? tr('Hide') : tr('Show');
    showRoute();
  });
  showRoute();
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
  showRoute();
});
function setRouteBig(on) {
  routeBox.classList.toggle('big', on);
  routeButton.setAttribute('aria-expanded', on);
  routeButton.focus({ preventScroll: true });
  showRoute();
}
routeButton.addEventListener('click', () => setRouteBig(!routeIsBig()));
routeBox.addEventListener('click', e => { if (routeIsBig() && !routeButton.contains(e.target)) setRouteBig(false); });       // beside the big map
addEventListener('resize', showRoute);
$('routeMap').addEventListener('contextrestored', showRoute);
// Tab opens the map from where the finish leaves the keyboard, and closes it from anywhere. The next one goes on to the buttons, as on any page.
export function routeKey(shift) {
  if (overlay.dataset.screen === 'menu') return handoutKey(shift);
  if (!routeShows()) return false;
  if (!routeIsBig() && ![document.body, $('title')].includes(document.activeElement)) return false;
  setRouteBig(!routeIsBig());
  return true;
}

// ── the map before the start (drawHandout in map.js), beside the course's number. Not in Foxoring, where it is handed out after the start (IARU F26.5).
// Tab opens it from where the start screen leaves the keyboard, or from nowhere, and closes it from anywhere. After that Tab goes on through
// the buttons, as on any page, until the mouse is next used ──
let tabIsFree = true;
overlay.addEventListener('pointerdown', () => { tabIsFree = true; });
const showHandout = () => { if (open === 'handout') drawHandout($('handoutMap')); };
function handoutKey(shift) {
  const at = document.activeElement, was = open === 'handout';
  if (!was && (shift || CFG.circle || !isLoaded(wanted()) || !(at === document.body || tabIsFree && (at === startButton || at === lessonButton)))) { tabIsFree = false; return false; }
  openPane(was ? null : 'handout');
  if (was) tabIsFree = false;
  if (at === document.body) startButton.focus({ preventScroll: true });
  return true;
}
$('handout').addEventListener('click', () => openPane(null));
addEventListener('resize', showHandout);
$('handoutMap').addEventListener('contextrestored', e => { e.target.painted = null; showHandout(); });

// ── the course: its number, typed or pasted (a whole link works too), with the format and the band chosen. Another course is another page:
// as long as another is asked for the big button says that it loads it, and that, Go or Enter in the field opens that one's start screen, once ──
let open = null;                         // the pane that is up (openPane(), below)
const seedField = $('courseSeed'), says = $('courseSays');
const facts = tr('About {km} km by the shortest route. Time limit {min} min.', { km: (course.length / 1000).toFixed(1), min: course.limitMin });
function resetCourse() { seedField.value = seed; pick = { format: formatName, band: bandName }; sayChoice(); }
resetCourse();
// Drawing the page anew after "back", the browser may put an old number in the field, or show the page with the choice that was made on it.
addEventListener('pageshow', resetCourse);
// What the field says: a number, and what else a link names; null if it makes no sense.
function typedCourse() {
  const typed = seedField.value.trim(), inLink = typed.match(/[?&]seed=(\d+)/), number = inLink?.[1] ?? typed.match(/^#?\s*(\d+)$/)?.[1];
  if (!number || Number(number) > 0xffffffff) return null;
  const part = (name, values) => { const v = typed.match(new RegExp(`[?&]${name}=(\\w+)`))?.[1]; return inLink && values.includes(v) ? v : undefined; };
  return { number: Number(number), format: part('course', RACES), band: part('band', ['80m', '2m']), mode: part('mode', ['arcade', 'sim']), inLink: !!inLink };
}
// The course asked for by now, and its address. A number that makes no sense counts as the loaded one here; `sane` says so.
function wanted() {
  const typed = typedCourse();
  return { number: typed?.number ?? seed, format: pick.format, band: bandFor(pick.format, pick.band), sane: !!typed };
}
function isLoaded(want) { return want.sane && want.number === seed && want.format === formatName && want.band === bandName; }
export function wantedQuery(number) { const want = wanted(); return query(number ?? want.number, chosen, want.format, want.band); }
reload.address = () => isLoaded(wanted()) ? location.href : location.pathname + wantedQuery();       // another language loads the page anyway: then what has been chosen, at once
// All on the start screen and in the panes that goes by what has been chosen. The facts and the map are of the loaded course only.
function sayChoice() {
  const want = wanted(), { format, band, number } = want, loaded = isLoaded(want), typed = !want.sane || number !== seed, { slotSeconds, foxes } = FORMATS[format];
  showFormats(); showBands();
  $('bands').querySelector('[data-value="2m"]').disabled = bandFor(format, '2m') !== '2m';
  document.body.classList.toggle('on2', band === '2m');         // what belongs to the other band is hidden (.only2, .only80)
  for (const name of ['foxoring', 'sprint']) document.body.classList.toggle(name, format === name);     // and what belongs to another format (.onlyFoxoring, .notFoxoring, .onlySprint, .notSprint)
  $('slotLabel').textContent = slotSeconds;
  for (const e of all('.lastKey')) e.textContent = Math.max(5, foxes);
  if (overlay.dataset.screen === 'menu') $('sub').textContent = HEADING.menu()[1];
  startButton.textContent = LESSON ? tr('Start the lesson') : loaded ? tr('Start') : tr('Load {format} course, {band}', { format: FORMAT_NAMES[format], band: BANDS[band] });
  startButton.classList.toggle('go', !suggested || !loaded); lessonButton.classList.toggle('go', suggested && loaded);
  $('courseGo').hidden = !typed; $('mapButton').hidden = typed; $('mapButton').disabled = !loaded;
  says.classList.remove('wrong');
  says.textContent = loaded ? facts : want.sane ? tr('Not loaded yet: course {course} is made when you load it.', { course: number }) : tr('Type a course number, or paste a link to a course.');
  if (!loaded && open === 'handout') openPane(null);
  if (open === 'legend') paintLegend();                         // a symbol of one format only may have come into view
}
// Says whether the course asked for is the one that is loaded. If it is another, that one's page is opened.
export function takeCourse() {
  const want = wanted();
  if (!want.sane) { says.textContent = tr('Type a course number up to 4294967295, or paste a link to a course.'); says.classList.add('wrong'); seedField.focus(); return false; }
  if (isLoaded(want)) { resetCourse(); return true; }
  other(wantedQuery());
  return false;
}
seedField.addEventListener('focus', () => seedField.select());
seedField.addEventListener('input', () => {
  const typed = typedCourse();
  if (typed?.inLink) pick = { format: typed.format ?? formatName, band: typed.band ?? '80m' };          // what a link names is chosen where you can see it, its mode too
  sayChoice();
  if (typed?.mode && typed.mode !== chosen) $('modes').querySelector(`[data-value=${typed.mode}]`).click();
});
$('courseForm').addEventListener('submit', e => { e.preventDefault(); takeCourse(); });

// ───────────────────────── The panes ─────────────────────────
// How to play stands open until it has been closed, or a race started, once.
const navFor = id => overlay.querySelector(`#sheet [data-pane=${id}]`);
export function openPane(id) {
  if (id && overlay.dataset.screen === 'failed') return;           // nothing beside that screen, even if it came up while the game was loading
  if (open === 'guide' && id !== 'guide') keep('guide', 'seen');
  if (open) { $(open).hidden = true; navFor(open).setAttribute('aria-expanded', false); }
  open = id;
  if (id === 'settings') showSettings();
  if (id) { $(id).hidden = false; $(id).scrollTop = 0; navFor(id).setAttribute('aria-expanded', true); }
  if (id === 'legend') paintLegend();
  showHandout();
  showRoute();
}
const paintLegend = () => paintSymbols(all('#legend canvas'));
$('contourStep').textContent = num(contourStep);
addEventListener('resize', () => { if (open === 'legend') paintLegend(); });
export function closePane() {            // Esc; says whether there was one to close
  if (routeIsBig()) { setRouteBig(false); return true; }
  if (!open) return false;
  const back = open === 'handout' && $('sheet').contains(document.activeElement) ? document.activeElement : navFor(open);     // Tab opened the map without moving the focus
  openPane(null);
  back.focus();
  return true;
}
for (const b of all('#sheet [data-pane]')) {
  b.setAttribute('aria-expanded', false); b.setAttribute('aria-controls', b.dataset.pane);
  b.addEventListener('click', () => openPane(open === b.dataset.pane ? null : b.dataset.pane));
}
for (const b of all('[data-close]')) b.addEventListener('click', closePane);
if (suggested) openPane('guide');

// ───────────────────────── Settings ─────────────────────────
// Each takes effect at once and is remembered. The keys that change the same things come here too.
const LEVELS = { high: tr('High'), medium: tr('Medium'), low: tr('Low') };
const showQuality = choice('setQuality', () => quality.mode, mode => quality.set(mode));
const showResolution = choice('setResolution', () => quality.resolution, r => { quality.resolution = r; });
follow(({ reduced }) => {
  showQuality(); showResolution();
  $('qualityNow').textContent = quality.mode === 'auto' ? tr('Now at {level}. Goes down if the game runs slowly, up if it can.', { level: LEVELS[quality.level] }) : tr('Stays at this level, however slowly the game runs.');
  const left = quality.mode === 'auto' && !quality.chosen;       // to the automatic mode
  $('resolutionNow').textContent = reduced ? (left ? tr('Lowered by Auto: the game was slow even at Low. Choose Full to keep it sharp.') : tr('Fewer pixels: faster, but less sharp.'))
    : left ? tr('All the pixels your screen has. If the game is slow even at Low, Auto reduces them.') : tr('All the pixels your screen has.');
});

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

const showKeysSetting = choice('setKeys', () => keysAtStart() ? 'on' : 'off', v => setKeysAtStart(v === 'on'));

export function setTest(on) {
  S.test = on;
  if (on && S.state === 'running') S.tested = true;
  keepTest(on);
  leadFromHere();
  showTest();
}
const showTestSetting = choice('setTest', () => S.test ? 'on' : 'off', v => setTest(v === 'on'));
function showTest() {
  $('sheet').querySelector('.testNote').hidden = !S.test;
  sayRun();
  showTestSetting();
}
$('sheet').querySelector('[data-test-off]').addEventListener('click', () => setTest(false));
showTest();

function showSettings() { showVolume(); showMouse(); showKeysSetting(); }
showSettings();
