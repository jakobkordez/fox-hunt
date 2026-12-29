// The questions before something that cannot be taken back. Yes is never the key or the click that raised the question:
// over a menu it is a button of its own, or Enter, in a dialog beside the sheet that stays until it is answered; in a race it is
// Enter, by a prompt that takes neither the mouse nor the clock and lapses by itself. Esc is no in both.

import { $ } from './hud.js';
import { tr } from './i18n.js';

const LOST = tr('What you have run so far will be lost.'), END = tr('End this run'), KEEP = tr('Keep this run');
const QUESTIONS = {
  course: { asks: tr('End this run and start a new course?'), says: LOST, yes: END, no: KEEP },
  again: { asks: tr('End this run and start this course again?'), says: LOST, yes: END, no: KEEP },
  lesson: { asks: tr('End this run and open the first lesson?'), says: tr('This browser cannot save the run, so it will be lost.'), yes: END, no: KEEP },
  arcade: { asks: tr('Turn on the help?'), says: tr('It shows the signal and where you are. This run will then count as one with help, even if you turn it off again.'), yes: tr('Turn on the help'), no: tr('Leave it off') },
  test: { asks: tr('Turn on test mode?'), says: tr('This run will then not count, even if you turn it off again.'), yes: tr('Turn on test mode'), no: tr('Leave it off') },
};
const LAPSE = 8000;                                  // ms a question stands in a race
// The keys that do something in a race, and so say no to a question there. Moving, turning, listening and the volume do not.
const ACTS = /^(?:Space|Tab|Delete|Backspace|Key[HRTVXZ]|(?:Digit|Numpad)[1-5])$/, ENTER = /^(?:Numpad)?Enter$/;

const dialog = $('askMenu'), prompt = $('askRace');
let now = null, timer = 0;                           // now: { name, yes, box, byEnter }
export const asking = () => !!now;

function put(box, name, yes) {
  dropQuestion();
  now = { name, yes, box };
  for (const part of ['asks', 'says', 'yes', 'no']) box.querySelector(`[data-ask=${part}]`).textContent = QUESTIONS[name][part];
}
export function askInRace(name, yes) {
  put(prompt, name, yes);
  prompt.hidden = false;
  timer = setTimeout(dropQuestion, LAPSE);
}
// `byKeyboard`: the question was raised by pressing a button from the keyboard. That was Enter, as like as not, and a second Enter must not
// say yes: there it only presses the button that has the focus, as on any page, and that is the one for no.
export function askOnMenu(name, yes, byKeyboard = false) {
  put(dialog, name, yes);
  dialog.showModal();
  enterSaysYes(!byKeyboard);
  dialog.querySelector('[data-no]').focus();
}
function enterSaysYes(on) {
  now.byEnter = on;
  dialog.classList.toggle('byEnter', on);            // shows the two keys on the buttons
  dialog.setAttribute('aria-describedby', on ? 'askSays askYes' : 'askSays');
}
// Takes the question away, which is a no. Says whether there was one.
export function dropQuestion() {
  if (!now) return false;
  const { box } = now;
  now = null;
  clearTimeout(timer);
  if (box === dialog) dialog.close(); else prompt.hidden = true;        // the dialog gives the focus back to where it was
  return true;
}
function sayYes() { const { yes } = now; dropQuestion(); yes(); }

// A key press while a question stands: says whether it was for the question alone. `code` is the key by its print, `held`
// says that the mouse is held: Esc then lets go of it, and that is what counts (main.js).
export function answerKey(e, code, held) {
  const enter = ENTER.test(e.code), esc = e.code === 'Escape';
  if (now.box === prompt) {
    if (e.repeat) return false;
    if (enter) { e.preventDefault(); sayYes(); return true; }
    if (esc && !held) { dropQuestion(); return true; }
    // The key that asked, pressed again, asks anew (main.js): it says neither yes nor no.
    if (ACTS.test(code) && code !== { course: 'KeyR', arcade: 'KeyT', test: 'KeyX' }[now.name]) dropQuestion();
    return false;
  }
  if (esc) { e.preventDefault(); if (!e.repeat) dropQuestion(); }
  else if (enter && (e.repeat || now.byEnter)) { e.preventDefault(); if (!e.repeat) sayYes(); }
  else if (e.code === 'Tab' && now.byEnter) enterSaysYes(false);        // choosing a button by the keyboard: from here on Enter presses that one
  return true;                                       // nothing behind the dialog hears a key
}
dialog.querySelector('[data-yes]').addEventListener('click', sayYes);
dialog.querySelector('[data-no]').addEventListener('click', dropQuestion);
dialog.addEventListener('cancel', e => { e.preventDefault(); dropQuestion(); });          // the browser's own ways of closing it
// A press beside the buttons, the second half of a double click for one, leaves the focus where it is and marks no words.
dialog.addEventListener('mousedown', e => { if (!e.target.closest('button')) e.preventDefault(); });
