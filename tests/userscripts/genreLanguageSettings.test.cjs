const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function fixture() {
  const links = [];
  const styles = [];
  const location = new URL('https://osu.ppy.sh/beatmapsets/20');
  const document = {
    querySelectorAll: () => links,
    getElementById: id => styles.find(style => style.id === id),
    createElement: () => ({}),
    head: { append: style => styles.push(style) },
  };
  const scope = vm.createContext({ URL, location, document });
  for (const file of ['checks/metadata/data/genreLanguageTagRules.js', 'userscripts/src/ui/genreLanguageTags.js']) {
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8'), scope);
  }
  const add = (href, textContent = '未分類', inEntry = true) => {
    const classes = new Set(['beatmapset-info__link']);
    const link = { href, textContent, classes,
      closest: () => inEntry ? {} : null,
      classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) },
    };
    links.push(link);
    return link;
  };
  return { add, styles, location, mount: () => scope.mountGenreLanguageSettings() };
}
const red = link => link.classes.has('mh-unspecified-setting');

test('metadata IDs highlight either setting independently of localized text', () => {
  const f = fixture();
  const genre = f.add('/beatmapsets?g=1', 'Unspecified');
  const language = f.add('/beatmapsets?l=3', '日本語');
  f.mount();
  assert.equal(red(genre), true);
  assert.equal(red(language), false);
  genre.href = '/beatmapsets?g=10';
  language.href = '/beatmapsets?l=1';
  f.mount();
  assert.equal(red(genre), false);
  assert.equal(red(language), true);
  genre.href = '/beatmapsets?g=1';
  f.mount();
  assert.equal(red(genre), true);
  assert.equal(red(language), true);
  language.href = '/beatmapsets?l=5';
  genre.href = '/beatmapsets?g=6';
  f.mount();
  assert.equal(red(genre), false);
  assert.equal(red(language), false);
  assert.equal(f.styles.length, 1);
  assert.match(f.styles[0].textContent, /color:#ff7d91/);
});

test('unrelated, external, malformed and missing settings are not highlighted', () => {
  const f = fixture();
  const links = [
    f.add('/beatmapsets?q=Unspecified'),
    f.add('https://example.com/beatmapsets?g=1'),
    f.add('/other?g=1'),
    f.add('https://['),
    f.add('/beatmapsets?g='),
    f.add('/beatmapsets?g=999'),
    f.add('/beatmapsets?g=1', '未分類', false),
  ];
  f.mount();
  assert.ok(links.every(link => !red(link)));
});

test('navigation clears highlighting and reapplies it on a beatmapset page', () => {
  const f = fixture();
  const genre = f.add('/beatmapsets?g=1');
  f.mount();
  assert.equal(red(genre), true);
  f.location.pathname = '/beatmapsets';
  f.mount();
  assert.equal(red(genre), false);
  f.location.pathname = '/beatmapsets/21/';
  f.mount();
  assert.equal(red(genre), true);
});
