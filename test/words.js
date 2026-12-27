// Part of npm test: are the dictionaries (src/lang/) whole? Every text that index.html marks and the code asks for has an entry in
// each language, no entry is left over, the places for numbers and names are the same, and the plurals are right.

import { readFileSync, readdirSync } from 'node:fs';
import { ENGLISH, fill } from '../src/fill.js';

const root = new URL('../', import.meta.url), read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');

// What index.html has to say: the insides of everything marked data-t, and all titles and labels.
function wordsOfPage(problems) {
  const html = read('index.html'), body = html.slice(html.indexOf('<body')), texts = new Set();
  for (const m of html.matchAll(/<(\w+)\b[^>]* data-t(?:="early")?(?= |>)[^>]*>/g)) {
    const tags = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'g'), from = m.index + m[0].length;
    tags.lastIndex = from;
    for (let depth = 1, t; (t = tags.exec(html));) if (!(depth += t[1] ? -1 : 1)) { texts.add(html.slice(from, t.index)); break; }
  }
  for (const m of body.matchAll(/ (?:title|aria-label)="([^"]*)"/g)) texts.add(m[1]);
  for (const m of html.matchAll(/\bearly\('([^']*)'\)/g)) texts.add(m[1]);
  if (html.includes('href="ardf/"')) texts.add('ardf/');
  // Words that nobody marked. What a script fills in before it is seen is let through, and so are names of keys, bands and numbers.
  const FILLED = /id="(?:time|freq|tuned|airName|heading|senseTag|testTag|gain|airChip|slotLabel)"/, SAME = /^(?:W A S D|Shift|Q E|Tab|Esc|Del|Backspace|\W*\w?\W*|80 m|2 m|1–5)$/;
  let bare = body.replace(/<(script|noscript|svg)\b[\s\S]*?<\/\1>/g, '');
  for (const text of [...texts].sort((a, b) => b.length - a.length)) bare = bare.replaceAll(`>${text}<`, '><');
  for (const [, tag, text] of bare.matchAll(/<([^>]*)>([^<]+)/g)) if (!FILLED.test(tag) && !SAME.test(text.trim())) problems.push(`index.html has words without data-t: "${text.trim()}"`);
  return texts;
}

// What the code asks for: every tr('…') under src/. It has to be written out there, or nobody can say what it asks for.
function wordsOfCode(problems) {
  const texts = new Set();
  for (const file of readdirSync(new URL('src', root), { recursive: true }).map(f => f.replaceAll('\\', '/'))) {
    if (!file.endsWith('.js') || file.startsWith('lang/') || ['i18n.js', 'fill.js'].includes(file)) continue;
    for (const m of read('src/' + file).matchAll(/(?<![\w.])tr\(\s*('(?:[^'\\\n]|\\.)*')?/g)) {
      if (m[1]) texts.add(JSON.parse(`"${m[1].slice(1, -1).replaceAll('"', '\\"').replaceAll("\\'", "'")}"`));
      else problems.push(`src/${file}: tr() without its text written out: ${read('src/' + file).slice(m.index, m.index + 50)}`);
    }
  }
  return texts;
}

const names = text => new Set([...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]));
const plurals = text => [...text.matchAll(/\{(\w+):([^}]*)\}/g)].map(m => [m[1], m[2].split('|').length]);
const tags = text => (text.match(/<[^>]*>/g) ?? []).filter(t => !t.startsWith('<kbd') && t !== '</kbd>').sort().join('');

// The form that goes with 0, 1, 2, 3, 4, 5, 11, 21, 101, 102, 103, 105.
const COUNTS = [0, 1, 2, 3, 4, 5, 11, 21, 101, 102, 103, 105];
const EXPECTED = { sl: ['{n:lisica|lisici|lisice|lisic}', 'lisic lisica lisici lisice lisice lisic lisic lisic lisica lisici lisice lisic'] };

export async function checkWords() {
  const problems = [], texts = new Set([...wordsOfPage(problems), ...wordsOfCode(problems)]), files = readdirSync(new URL('src/lang', root));
  for (const file of files) {
    const { default: language } = await import(new URL('src/lang/' + file, root)), { words } = language, says = text => problems.push(`${file}: ${text}`);
    for (const text of texts) if (!Object.hasOwn(words, text)) says(`no entry for "${text}"`);
    for (const [text, own] of Object.entries(words)) {
      if (!texts.has(text)) { says(`nobody asks for "${text}"`); continue; }
      if (!own.trim() || own !== own.trim() && text === text.trim()) says(`empty, or with a space too many: "${text}"`);
      const wanted = names(text), known = new Set([...wanted, ...plurals(text).map(p => p[0])]), used = names(own);
      for (const name of wanted) if (!used.has(name)) says(`{${name}} is missing in "${own}"`);
      for (const name of [...used, ...plurals(own).map(p => p[0])]) if (!known.has(name)) says(`{${name}} is not given to "${own}"`);
      for (const [t, l] of [[text, ENGLISH], [own, language]]) for (const [name, forms] of plurals(t)) if (forms !== l.forms) says(`{${name}: …} has ${forms} forms, not ${l.forms}, in "${t}"`);
      if (tags(text) !== tags(own)) says(`other tags than the English in "${own}"`);
    }
    const [text, forms] = EXPECTED[file.replace('.js', '')] ?? [];
    if (!text) says('test/words.js has no plurals to hold it against');
    else COUNTS.forEach((n, i) => { const got = fill(text, { n }, language); if (got !== forms.split(' ')[i]) says(`${n} ${got}, not ${forms.split(' ')[i]}`); });
  }
  console.log(`${problems.length ? 'FAIL' : 'ok  '}  words: ${texts.size} texts, ${files.length + 1} languages${problems.map(p => '\n        ' + p).join('')}`);
  return problems.length;
}
export { wordsOfPage, wordsOfCode };
