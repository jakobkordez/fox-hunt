// Puts numbers and names into a text. `{name}` is the value; `{name:fox|foxes}` is the form of a word that goes with
// that number, picked by the language's own rule (English has two forms, Slovenian four). See src/i18n.js.
export const ENGLISH = { words: {}, forms: 2, plural: n => n === 1 ? 0 : 1, decimal: '.' };

export const number = (value, { decimal }) => String(value).replace(/^([−-]?\d+)\.(?=\d)/, `$1${decimal}`);
export function fill(text, values, language) {
  return (language.words[text] ?? text).replace(/\{(\w+)(?::([^}]*))?\}/g, (_, name, forms) =>
    forms === undefined ? number(values[name], language) : forms.split('|')[language.plural(values[name])]);
}
