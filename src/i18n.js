// The languages of the page. English is the source: its words stand in index.html and in the code, and are the keys
// of the dictionaries, one file a language in src/lang/ (writing one is all a further language needs).
//
// Which language it is, is decided by the script in the head of index.html, before anything is drawn: `?lang=` in the
// address, else what was chosen before (`foxhunt:lang`), else the browser's own. It writes it into <html lang>, and that
// holds for as long as the page is there: another language is another load. That script also has the few words shown until this
// file has come (data-t="early"; vite.config.js puts them in). `npm test` holds words and dictionaries against each other.
//
// Nothing here draws from `rng`, and nothing but fill.js and the dictionaries is imported: fail.js needs this before the game is there.

import { ENGLISH, fill, number } from './fill.js';

const files = import.meta.glob('./lang/*.js', { eager: true, import: 'default' });
const LANGUAGES = { en: { ...ENGLISH, name: 'English' }, ...Object.fromEntries(Object.entries(files).map(([path, words]) => [path.match(/(\w+)\.js$/)[1], words])) };
export const lang = document.documentElement.lang;
const language = LANGUAGES[lang];

// The text in the page's language. `text` has to be written out in the call: the test reads it there.
export const tr = (text, values) => fill(text, values, language);
export const num = value => number(value, language);              // 2.5 is 2,5 in Slovenian

// The key an event is for. Where a language's keyboard has a key that the texts name elsewhere (Z on a Slovenian one is where
// an English one has Y), it goes by what is printed on it.
export const codeOf = e => language.keys?.[e.key?.toLowerCase()] ?? e.code;

// Where the page loads itself again: menu.js knows of a course that has been chosen and not loaded yet.
export const reload = { address: () => location.href };
function choose(to) {
  if (to === lang) return;
  try { localStorage.setItem('foxhunt:lang', to); } catch { /* storage off: then only the address can say it */ }
  const url = new URL(reload.address(), location.href);
  if (url.searchParams.has('lang')) url.searchParams.set('lang', to);
  if (url.href !== location.href) history.replaceState(null, '', url);
  location.reload();                                               // a run in progress is saved as the page goes, and comes back paused
}

// Called once, before anything else looks at the page: what it finds in it later is in the page's language already.
export function translatePage() {
  if (lang !== 'en') {
    for (const e of document.querySelectorAll('[data-t=""]')) e.innerHTML = fill(e.innerHTML, {}, language);
    for (const e of document.body.querySelectorAll('[title], [aria-label]')) for (const name of ['title', 'aria-label'])
      if (e.hasAttribute(name)) e.setAttribute(name, fill(e.getAttribute(name), {}, language));
    for (const a of document.querySelectorAll('a[href="ardf/"]')) a.setAttribute('href', tr('ardf/'));
  }
  for (const box of document.querySelectorAll('[data-languages]')) for (const [code, { name }] of Object.entries(LANGUAGES)) {
    const button = document.createElement('button');
    button.type = 'button'; button.lang = code;
    if (box.dataset.languages === 'short') { button.textContent = code.toUpperCase(); button.title = name; button.setAttribute('aria-label', name); }
    else button.textContent = name;
    button.setAttribute('aria-pressed', code === lang);
    button.addEventListener('click', () => choose(code));
    box.append(button);
  }
}
