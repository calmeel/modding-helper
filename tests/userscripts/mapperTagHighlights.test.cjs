const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.resolve(__dirname, '../..');
function fixture(words, language = 'en') {
  const styles = [];
  const links = words.map(word => {
    const attributes = new Map();
    const classes = new Set(['beatmapset-info__link']);
    return {
      textContent: word, href: '/beatmapsets?q=' + encodeURIComponent(word), classes,
      getAttribute: name => attributes.get(name) ?? null,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: name => attributes.delete(name),
      classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
    };
  });
  const heading = { parentElement: { querySelectorAll(selector) {
    assert.equal(selector, 'a.beatmapset-info__link');
    return links;
  } } };
  const document = {
    getElementById: id => styles.find(style => style.id === id),
    createElement: () => ({}), head: { append: style => styles.push(style) },
  };
  const scope = vm.createContext({ document, location: { pathname: '/beatmapsets/20' },
    label: (ja, en) => language === 'ja' ? ja : en });
  vm.runInContext(fs.readFileSync(path.join(root, 'userscripts/src/ui/mapperTagHighlights.js'), 'utf8'), scope);
  return { links, heading, styles, scope, mount: (target = heading) => scope.mountMapperTagHighlights(target) };
}
const highlighted = f => f.links.map(link => link.classes.has('mh-fa-tag'));

test('a new category definition drives phrase matching, localized titles and colours', () => {
  for (const language of ['ja', 'en']) {
    const f = fixture(['sample', 'other', 'SAMPLE', 'PHRASE', 'token'], language);
    vm.runInContext(`MAPPER_TAG_CATEGORIES.push({
      id: 'sample', tags: ['sample phrase', 'token'],
      title: { ja: 'サンプル', en: 'Sample' }, color: '#123456', hoverColor: '#abcdef'
    });`, f.scope);
    f.mount();
    assert.deepEqual(f.links.map(link => link.classes.has('mh-sample-tag')), [false, false, true, true, true]);
    const title = language === 'ja' ? 'サンプル' : 'Sample';
    assert.deepEqual(f.links.map(link => link.getAttribute('title')), [null, null, title, title, title]);
    assert.match(f.styles[0].textContent, /\.mh-sample-tag \{ color:#123456; \}/);
    assert.match(f.styles[0].textContent, /\.mh-sample-tag:focus \{ color:#abcdef; \}/);
    f.mount(null);
    assert.ok(f.links.every(link => !link.classes.has('mh-sample-tag') && link.getAttribute('title') === null));
  }
});

test('overlapping definitions prefer the longest phrase and then definition order', () => {
  const f = fixture([]);
  const matches = f.scope.matchMapperTagCategories(['SAMPLE', 'phrase', 'sample'], [
    { id: 'short', tags: ['sample'] },
    { id: 'long', tags: ['sample phrase'] },
    { id: 'later', tags: ['sample phrase', 'sample'] },
  ]);
  assert.deepEqual(Array.from(matches, category => category?.id), ['long', 'long', 'short']);
});

test('existing proper-name hover labels stay unchanged in Japanese', () => {
  const f = fixture(['fa', 'guild'], 'ja');
  f.mount();
  assert.deepEqual(f.links.map(link => link.getAttribute('title')), ['Featured Artist', "Mappers' Guild"]);
});

test('each Guild token is independent, ignores case and excludes substrings', () => {
  for (const word of ["mappers'", 'mappers', "mapper's", 'guild', 'mg', 'mpg', "MAPPERS'", 'GUILD', 'MG', 'MPG']) {
    const f = fixture([word]);
    const href = f.links[0].href;
    f.mount(); f.mount();
    assert.equal(f.links[0].classes.has('mh-guild-tag'), true, word);
    assert.equal(f.links[0].getAttribute('title'), "Mappers' Guild");
    assert.equal(f.links[0].href, href);
    assert.equal(f.links[0].textContent, word);
    assert.deepEqual(highlighted(f), [false]);
    assert.equal(f.styles.length, 1);
    assert.match(f.styles[0].textContent, /\.mh-guild-tag:focus \{ color:#ff5e37; \}/);
  }
  const f = fixture(['guilded', 'mappersguild', 'mg-tag', 'mpg2', 'mapper']);
  f.mount();
  assert.ok(f.links.every(link => !link.classes.has('mh-guild-tag') && link.getAttribute('title') === null));
});

test('mixed FA and Guild tags keep independent colours and hover labels', () => {
  const f = fixture(['featured', 'artist', "mappers'", 'guild', 'fa', 'mg', 'mpg']);
  f.mount();
  assert.deepEqual(highlighted(f), [true, true, false, false, true, false, false]);
  assert.deepEqual(f.links.map(link => link.classes.has('mh-guild-tag')), [false, false, true, true, false, true, true]);
  assert.deepEqual(f.links.map(link => link.getAttribute('title')), [
    'Featured Artist', 'Featured Artist', "Mappers' Guild", "Mappers' Guild", 'Featured Artist', "Mappers' Guild", "Mappers' Guild",
  ]);
});

test('category changes and navigation restore titles without leaving stale colours', () => {
  const f = fixture(['fa', 'mg']);
  f.links[0].setAttribute('title', 'Original title');
  f.mount();
  f.links[0].textContent = 'guild';
  f.links[1].textContent = 'fa';
  f.mount();
  assert.deepEqual(highlighted(f), [false, true]);
  assert.deepEqual(f.links.map(link => link.classes.has('mh-guild-tag')), [true, false]);
  assert.deepEqual(f.links.map(link => link.getAttribute('title')), ["Mappers' Guild", 'Featured Artist']);
  f.links[0].textContent = 'other';
  f.mount();
  assert.equal(f.links[0].classes.has('mh-guild-tag'), false);
  assert.equal(f.links[0].getAttribute('title'), 'Original title');
  f.links[0].textContent = 'mpg';
  f.mount(); f.mount(null);
  assert.ok(f.links.every(link => !link.classes.has('mh-fa-tag') && !link.classes.has('mh-guild-tag')));
  assert.deepEqual(f.links.map(link => link.getAttribute('title')), ['Original title', null]);
});

test('only adjacent featured artist and independent fa tokens are highlighted', () => {
  for (const [words, expected] of [
    [['featured', 'artist', 'fa'], [true, true, true]],
    [['fa'], [true]],
    [['fa', 'other', ' FEATURED ', 'ARTIST'], [true, false, true, true]],
    [['featured', 'other', 'artist'], [false, false, false]],
    [['artist', 'featured'], [false, false]],
    [['fantastic', 'featured_artist', 'featuredartist', 'fa-tag'], [false, false, false, false]],
    [['featured', 'artist', 'featured', 'artist', 'fa', 'fa'], [true, true, true, true, true, true]],
    [[], []],
  ]) {
    const f = fixture(words);
    const hrefs = f.links.map(link => link.href);
    f.mount();
    assert.deepEqual(highlighted(f), expected);
    assert.deepEqual(f.links.map(link => link.href), hrefs, 'search destinations stay intact');
    assert.deepEqual(f.links.map(link => link.textContent), words);
    f.links.forEach((link, i) => assert.equal(link.getAttribute('title'), expected[i] ? 'Featured Artist' : null));
  }
});

test('style uses the FA badge variables and is installed once across repeated mounts', () => {
  const f = fixture(['featured', 'artist']);
  f.mount(); f.mount();
  assert.equal(f.styles.length, 1);
  assert.match(f.styles[0].textContent, /color:hsl\(var\(--hsl-blue-2\)\)/);
  assert.match(f.styles[0].textContent, /:hover,[\s\S]*:focus \{ color:hsl\(var\(--hsl-blue-1\)\)/);
  assert.deepEqual(highlighted(f), [true, true]);
});

test('edits restore existing titles, clear obsolete matches and detect new ones', () => {
  const f = fixture(['featured', 'artist', 'other']);
  f.links[0].setAttribute('title', 'Original title');
  f.mount(); f.mount();
  f.links[1].textContent = 'other';
  f.links[2].textContent = 'fa';
  f.mount();
  assert.deepEqual(highlighted(f), [false, false, true]);
  assert.equal(f.links[0].getAttribute('title'), 'Original title');
  assert.equal(f.links[1].getAttribute('title'), null);
  assert.equal(f.links[2].getAttribute('title'), 'Featured Artist');
  f.links[2].setAttribute('title', 'Updated by page');
  f.mount(null);
  assert.equal(f.links[2].getAttribute('title'), 'Updated by page');
});

test('navigation and replaced tag rows clear old decorations', () => {
  const f = fixture(['fa']);
  f.mount();
  const previous = f.links[0];
  f.links.splice(0, 1);
  f.mount();
  assert.equal(previous.classes.has('mh-fa-tag'), false);
  assert.equal(previous.getAttribute('title'), null);
  f.links.push(previous);
  f.mount(); f.mount(null);
  assert.deepEqual(highlighted(f), [false]);
  assert.equal(previous.getAttribute('title'), null);
});

test('page mount refreshes highlights before the existing UI early return and clears on navigation', () => {
  const f = fixture(['fa']);
  vm.runInContext(fs.readFileSync(path.join(root, 'userscripts/src/ui/gderTags.js'), 'utf8'), f.scope);
  f.scope.testHeading = f.heading;
  vm.runInContext(`
    mountGenreLanguageSettings = () => {};
    findGderTagsHeading = () => testHeading;
    testHeading.contains = () => true;
    document.querySelectorAll = () => [];
    document.querySelector = () => null;
    gderUi = { setId: 20, button: {}, signature: 'fa\\n' };
    disposeGderUi = () => { gderUi = null; };
    mountGderTags();
  `, f.scope);
  assert.deepEqual(highlighted(f), [true]);
  f.scope.location.pathname = '/beatmapsets';
  f.scope.mountGderTags();
  assert.deepEqual(highlighted(f), [false]);
});
