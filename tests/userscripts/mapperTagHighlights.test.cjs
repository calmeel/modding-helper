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
  return { links, heading, styles, scope,
    mount: (target = heading, report = null) => scope.mountMapperTagHighlights(target, report) };
}
const highlighted = f => f.links.map(link => link.classes.has('mh-fa-tag'));
const gderResult = (role, required, optional = [], reason = null) => ({ role, reason,
  fields: { required: [{ tags: required }], optional: [{ tags: optional }] } });

test('tag definitions are prepared once and reused for different visible words', () => {
  const f = fixture([]);
  let reads = 0;
  const categories = [{ id: 'custom', get tags() { reads++; return ['LONG phrase', 'short']; } }];
  assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(['long', 'phrase'], categories), c => c?.id), ['custom', 'custom']);
  assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(['other', 'short'], categories), c => c?.id ?? null), [null, 'custom']);
  assert.equal(reads, 1, 'definition parsing and sorting should happen once per category list');
});

test('unchanged tags and report skip classification; edits, replacement elements and report changes update it', () => {
  const f = fixture(['fa']);
  let classifications = 0;
  const original = f.scope.matchMapperTagCategories;
  f.scope.matchMapperTagCategories = (...args) => { classifications++; return original(...args); };
  f.mount(); f.mount(); f.mount();
  assert.equal(classifications, 1);
  f.links[0].textContent = 'rock';
  f.mount();
  assert.equal(classifications, 2);
  assert.equal(f.links[0].getAttribute('title'), 'Genre');
  const previousLink = f.links[0];
  f.links[0] = { ...previousLink };
  f.mount();
  assert.equal(classifications, 3, 'same text on a replacement element must be decorated');
  const report = { results: [gderResult('host', ['rock'])] };
  f.mount(f.heading, report); f.mount(f.heading, report);
  assert.equal(classifications, 4);
  assert.equal(f.links[0].getAttribute('title'), 'Host username\nGenre');
  f.mount();
  assert.equal(classifications, 5);
  assert.equal(f.links[0].getAttribute('title'), 'Genre');
  f.mount(null); f.mount(null);
  assert.equal(classifications, 6);
});

test('page signature tracks setting IDs, creator names and IDs, and page ownership data but ignores unrelated JSON', () => {
  const f = fixture(['custom']);
  vm.runInContext(fs.readFileSync(path.join(root, 'userscripts/src/ui/gderTags.js'), 'utf8'), f.scope);
  const setting = { textContent: 'Setting', href: '/beatmapsets?g=1', getAttribute() { return this.href; } };
  const creator = { textContent: 'Host', href: '/users/1', getAttribute() { return this.href; } };
  const set = { id: 20, user_id: 1, user: { id: 1, username: 'Host' },
    related_users: [{ id: 2, username: 'Guest' }], beatmaps: [{ id: 100, owners: [{ id: 2, username: 'Guest' }] }] };
  const script = { textContent: JSON.stringify(set) };
  f.scope.document.querySelector = selector => selector === '#json-beatmapset' ? script : null;
  f.scope.document.querySelectorAll = selector => selector.includes('row--half') ? [setting] : [creator];
  const signature = () => f.scope.getGderPageSignature(f.heading);
  let previous = signature();
  const changed = () => { const next = signature(); assert.notEqual(next, previous); previous = next; };
  setting.href = '/beatmapsets?g=10'; changed();
  creator.href = '/users/3'; changed();
  creator.textContent = 'New Host'; changed();
  set.beatmaps[0].owners[0].id = 4; script.textContent = JSON.stringify(set); changed();
  set.related_users[0].username = 'Renamed Guest'; script.textContent = JSON.stringify(set); changed();
  set.play_count = 100; script.textContent = JSON.stringify(set);
  assert.equal(signature(), previous, 'unrelated counters must not trigger another check');
});

test('page remount skips checks for unchanged input and refreshes on settings or creator changes', () => {
  const f = fixture(['fa']);
  vm.runInContext(fs.readFileSync(path.join(root, 'userscripts/src/ui/gderTags.js'), 'utf8'), f.scope);
  const setting = { textContent: 'Same name', href: '/beatmapsets?l=1', getAttribute() { return this.href; } };
  const creator = { textContent: 'Host', href: '/users/1', getAttribute() { return this.href; } };
  f.heading.contains = () => true;
  f.scope.testHeading = f.heading;
  f.scope.document.querySelector = () => null;
  f.scope.document.querySelectorAll = selector => selector.includes('row--half') ? [setting] : [creator];
  let refreshes = 0;
  f.scope.refreshGderTags = state => { refreshes++; state.loading = true; };
  vm.runInContext(`
    mountGenreLanguageSettings = () => {};
    findGderTagsHeading = () => testHeading;
    gderUi = { setId: 20, button: {}, signature: getGderPageSignature(testHeading), report: null };
  `, f.scope);
  f.scope.mountGderTags(); f.scope.mountGderTags();
  assert.equal(refreshes, 0);
  setting.href = '/beatmapsets?l=3';
  f.scope.mountGderTags(); f.scope.mountGderTags();
  assert.equal(refreshes, 1);
  creator.textContent = 'Renamed Host';
  f.scope.mountGderTags(); f.scope.mountGderTags();
  assert.equal(refreshes, 2);
  creator.href = '/users/2';
  f.scope.mountGderTags();
  assert.equal(refreshes, 3);
});

test('GDer colours only current-mapset required and optional tokens and deduplicates role titles', () => {
  for (const language of ['ja', 'en']) {
    const f = fixture(['host_tag', 'GUEST_TAG', 'shared', 'optional', 'foreign', 'guest_tag_extra'], language);
    const report = { results: [
      gderResult('guest', ['guest_tag', 'shared'], ['optional']),
      gderResult('host', ['host_tag', 'shared']),
      gderResult('guest', ['shared']),
    ] };
    const hrefs = f.links.map(link => link.href);
    f.mount(f.heading, report);
    const host = language === 'ja' ? 'ホストのユーザー名' : 'Host username';
    const guest = language === 'ja' ? 'ゲストのユーザー名' : 'Guest username';
    assert.deepEqual(f.links.map(link => link.getAttribute('title')), [host, guest, `${host}\n${guest}`, guest, null, null]);
    assert.deepEqual(f.links.map(link => link.classes.has('mh-gder-tag')), [true, true, true, true, false, false]);
    assert.deepEqual(f.links.map(link => link.href), hrefs);
    assert.match(f.styles[0].textContent, /\.mh-gder-tag \{ color:hsl\(var\(--hsl-pink-2\)\); \}/);
    assert.match(f.styles[0].textContent, /\.mh-gder-tag:focus \{ color:hsl\(var\(--hsl-pink-1\)\); \}/);
  }
});

test('real checker supplies role-specific library tags and fallback candidates across modes', () => {
  const words = ['host_shared', 'host_guest_only', 'guest_required', 'guest_optional', 'new', 'name', 'new_name',
    'unregistered_guest', 'foreign', 'old_library_tag', 'deleted_tag'];
  const f = fixture(words);
  for (const file of ['checks/metadata/gderTagCheck.js', 'userscripts/src/gderTags.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), f.scope);
  }
  const field = text => ({ text });
  const rule = (userId, username, guestTag, sharedTag, optionalTag = '') => ({ userId, username,
    guestOnly: { required: field(guestTag), optional: field(optionalTag) },
    hostOrGuest: { required: field(sharedTag), optional: field('') } });
  const rules = [rule(1, 'Host', 'host_guest_only', 'host_shared'),
    rule(2, 'Guest', 'guest_required', '', 'guest_optional'), rule(3, 'Old Name', 'old_library_tag', ''),
    rule(5, 'DeletedUser_5', 'deleted_tag', ''), rule(99, 'Foreign', 'foreign', 'foreign')];
  const set = { id: 20, user_id: 1, user: { id: 1, username: 'Host' }, tags: words.join(' '),
    beatmaps: [
      { id: 1, version: 'Oni', mode: 'taiko', owners: [{ id: 2, username: 'Guest' }] },
      { id: 2, version: 'Insane', mode: 'osu', owners: [{ id: 3, username: 'New Name' },
        { id: 4, username: 'Unregistered Guest' }, { id: 5, username: 'DeletedUser_5', is_deleted: true }] },
    ] };
  const report = f.scope.checkGderTags(set, rules);
  assert.equal(report.results.find(person => person.userId === 3).reason, 'name-mismatch');
  assert.equal(report.results.find(person => person.userId === 4).reason, 'unregistered');
  f.mount(f.heading, report);
  assert.deepEqual(f.links.map(link => link.classes.has('mh-gder-tag')),
    [true, false, true, true, true, true, true, true, false, false, false]);
});

test('GDer has colour priority, keeps category information and restores decorations on refresh', () => {
  const f = fixture(['rock', 'english', 'mg', 'fa', 'custom']);
  f.links[4].setAttribute('title', 'Original title');
  const report = { results: [gderResult('host', ['rock', 'english', 'mg', 'fa', 'custom'])] };
  f.mount(f.heading, report);
  assert.deepEqual(f.links.map(link => link.getAttribute('title')), [
    'Host username\nGenre', 'Host username\nLanguage', "Host username\nMappers' Guild", 'Host username\nFeatured Artist', 'Host username',
  ]);
  assert.ok(f.links.every(link => link.classes.has('mh-gder-tag')));
  assert.equal(f.links[0].classes.has('mh-genre-tag'), false);
  f.mount(f.heading, { results: [gderResult('guest', ['custom'])] });
  assert.equal(f.links[4].getAttribute('title'), 'Guest username');
  assert.equal(f.links[0].getAttribute('title'), 'Genre');
  f.mount();
  assert.ok(f.links.every(link => !link.classes.has('mh-gder-tag')));
  assert.equal(f.links[4].getAttribute('title'), 'Original title');
  f.mount(f.heading, report);
  f.mount(null);
  assert.ok(f.links.every(link => !link.classes.has('mh-gder-tag')));
  assert.equal(f.links[4].getAttribute('title'), 'Original title');
});

test('async refresh applies the latest report and clears GDer highlights on loading or failure', async () => {
  const f = fixture(['custom']);
  vm.runInContext(fs.readFileSync(path.join(root, 'userscripts/src/ui/gderTags.js'), 'utf8'), f.scope);
  const pending = [];
  f.scope.fetchBeatmapset = () => new Promise((resolve, reject) => pending.push({ resolve, reject }));
  f.scope.testState = { heading: f.heading, button: { isConnected: true, setAttribute() {} }, setId: 20, request: 0 };
  vm.runInContext(`
    gderUi = testState;
    renderGderDialog = () => {};
    setGderButtonState = () => {};
    getGderButtonStatus = () => ({ level: 'ok', message: '' });
    checkGderTags = set => set.report;
    checkFaTags = checkGenreLanguageTags = () => ({});
  `, f.scope);
  const host = { results: [gderResult('host', ['custom'])] };
  const guest = { results: [gderResult('guest', ['custom'])] };
  f.mount(f.heading, host);
  const oldRequest = f.scope.refreshGderTags(f.scope.testState);
  assert.equal(f.links[0].getAttribute('title'), null);
  const newRequest = f.scope.refreshGderTags(f.scope.testState);
  pending[1].resolve({ report: guest });
  await newRequest;
  assert.equal(f.links[0].getAttribute('title'), 'Guest username');
  pending[0].resolve({ report: host });
  await oldRequest;
  assert.equal(f.links[0].getAttribute('title'), 'Guest username');
  const failed = f.scope.refreshGderTags(f.scope.testState);
  pending[2].reject(new Error('Fetch failed'));
  await failed;
  assert.equal(f.links[0].getAttribute('title'), null);
  assert.equal(f.links[0].classes.has('mh-gder-tag'), false);
  const navigated = f.scope.refreshGderTags(f.scope.testState);
  f.scope.location.pathname = '/beatmapsets/21';
  f.mount(null);
  pending[3].resolve({ report: host });
  await navigated;
  assert.equal(f.links[0].getAttribute('title'), null);
});

test('page remount keeps current GDer highlights but discards them when visible tags change', () => {
  const f = fixture(['custom']);
  vm.runInContext(fs.readFileSync(path.join(root, 'userscripts/src/ui/gderTags.js'), 'utf8'), f.scope);
  f.scope.testHeading = f.heading;
  f.scope.testReport = { results: [gderResult('host', ['custom'])] };
  vm.runInContext(`
    mountGenreLanguageSettings = () => {};
    findGderTagsHeading = () => testHeading;
    testHeading.contains = () => true;
    document.querySelectorAll = () => [];
    document.querySelector = () => null;
    refreshGderTags = () => {};
    gderUi = { setId: 20, button: {}, signature: getGderPageSignature(testHeading), report: testReport };
    mountGderTags();
    mountGderTags();
  `, f.scope);
  assert.equal(f.links[0].getAttribute('title'), 'Host username');
  f.links[0].textContent = 'unrelated';
  f.scope.mountGderTags();
  assert.equal(f.links[0].getAttribute('title'), null);
  assert.equal(f.links[0].classes.has('mh-gder-tag'), false);
});

test('music genre aliases and requested individual tags match complete words only', () => {
  const f = fixture([]);
  const words = ['JCORE', 'j-core', 'psytrance', 'makina', 'mákina', 'edm', 'trap', 'phonk', 'funk', 'rap',
    'guitar', 'piano', 'vocaloid', 'ボカロ', 'ボーカロイド', 'dnb', 'd&b', "d'n'b", "drum'n'bass"];
  assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(words), category => category?.id),
    words.map(() => 'music-genre'));
  const excluded = ['future', 'music', 'psychedelic', 'drum', 'and', '&', 'bass', 'uk', 'inspired',
    'jcore_extra', 'psytrance-inspired', 'chunithm', 'female', 'vocalist', 'utattemita'];
  for (const word of excluded) assert.equal(f.scope.matchMapperTagCategories([word])[0], null, word);
});

test('music genre phrases match two to four consecutive words, preferring the full phrase', () => {
  const f = fixture([]);
  for (const phrase of ['uk hardcore', 'hyperflip inspired', 'glitch hop', 'future bass',
    'psychedelic trance', 'drum and bass', 'drum & bass',
    'drum & and bass', 'drum and & bass']) {
    const words = phrase.toUpperCase().split(' ');
    assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(words), category => category?.id),
      words.map(() => 'music-genre'), phrase);
  }
  for (const words of [['future', 'other', 'bass'], ['bass', 'future'], ['drum', 'bass'],
    ['drum', 'and', 'other', 'bass'], ['music', 'dance']]) {
    assert.ok(Array.from(f.scope.matchMapperTagCategories(words)).every(category => category === null), words.join(' '));
  }
  assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(['hyper', 'other', 'pop']), category => category?.id ?? null),
    [null, null, 'genre']);
  assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(['glitch', 'other', 'hop']), category => category?.id ?? null),
    ['music-genre', null, null]);
});

test('website genre words stay green inside music phrases without matching word substrings', () => {
  const f = fixture([]);
  for (const [words, expected] of [
    [['electronic', 'dance', 'music'], ['genre', 'music-genre', 'music-genre']],
    [['hyper', 'pop'], ['music-genre', 'genre']],
    [['folk', 'metal'], ['genre', 'genre']],
    [['jazz', 'fusion'], ['genre', 'music-genre']],
    [['DEATH', ' METAL '], ['music-genre', 'genre']],
    [['electropop', 'jpop', 'hiphop', 'jrock'], Array(4).fill('music-genre')],
    [['hip', 'hop'], ['genre', 'genre']],
    [['hip', 'other', 'hop'], [null, null, null]],
  ]) {
    assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(words), category => category?.id ?? null), expected, words.join(' '));
  }
});

test('genre priority also handles multiword genre entries without breaking the remaining music phrase', () => {
  const f = fixture([]);
  const categories = [{ id: 'genre', tags: ['hip hop'] }, { id: 'music-genre', tags: ['alternative hip hop'] }];
  for (const [words, expected] of [
    [['alternative', 'hip', 'hop'], ['music-genre', 'genre', 'genre']],
    [['alternative', 'hip', 'other', 'hop'], [null, null, null, null]],
  ]) {
    assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(words, categories), category => category?.id ?? null), expected);
  }
});

test('GDer still overrides a website genre token inside a music phrase and restores green afterwards', () => {
  const f = fixture(['electronic', 'dance', 'music']);
  f.mount(f.heading, { results: [gderResult('host', ['electronic'])] });
  assert.equal(f.links[0].classes.has('mh-gder-tag'), true);
  assert.equal(f.links[0].getAttribute('title'), 'Host username\nGenre');
  f.mount();
  assert.equal(f.links[0].classes.has('mh-genre-tag'), true);
  assert.equal(f.links[0].classes.has('mh-gder-tag'), false);
  assert.equal(f.links[0].getAttribute('title'), 'Genre');
  assert.ok(f.links.slice(1).every(link => link.classes.has('mh-music-genre-tag')));
});

test('music genre uses mint colours and localized hover text, preserving existing categories and GDer priority', () => {
  for (const language of ['ja', 'en']) {
    const f = fixture(['jcore', 'electronic', 'dance', 'music', 'pop', 'instrumental', 'fa'], language);
    const hrefs = f.links.map(link => link.href);
    const musicTitle = language === 'ja' ? '音楽ジャンル' : 'Music genre';
    f.mount();
    assert.deepEqual(f.links.map(link => link.getAttribute('title')), [musicTitle, language === 'ja' ? 'ジャンル' : 'Genre', musicTitle, musicTitle,
      language === 'ja' ? 'ジャンル' : 'Genre', language === 'ja' ? '言語' : 'Language', 'Featured Artist']);
    assert.deepEqual(f.links.map(link => link.classes.has('mh-music-genre-tag')), [true, false, true, true, false, false, false]);
    assert.deepEqual(f.links.map(link => link.href), hrefs);
    assert.match(f.styles[0].textContent, /\.mh-music-genre-tag \{ color:#66ddaa; \}/);
    assert.match(f.styles[0].textContent, /\.mh-music-genre-tag:hover, [^\n]*\.mh-music-genre-tag:focus \{ color:#99eecc; \}/);
    f.mount(f.heading, { results: [gderResult('guest', ['jcore'])] });
    assert.equal(f.links[0].classes.has('mh-gder-tag'), true);
    assert.equal(f.links[0].classes.has('mh-music-genre-tag'), false);
    assert.equal(f.links[0].getAttribute('title'), `${language === 'ja' ? 'ゲストのユーザー名' : 'Guest username'}\n${musicTitle}`);
    f.mount();
    assert.equal(f.links[0].getAttribute('title'), musicTitle);
    f.links[2].textContent = 'other';
    f.mount();
    assert.equal(f.links[1].getAttribute('title'), language === 'ja' ? 'ジャンル' : 'Genre');
    assert.equal(f.links[1].classes.has('mh-music-genre-tag'), false);
    assert.equal(f.links[3].getAttribute('title'), null);
    f.mount(null);
    assert.ok(f.links.every(link => !link.classes.has('mh-music-genre-tag') && link.getAttribute('title') === null));
  }
});

test('music genre definitions do not duplicate existing static category entries', () => {
  const f = fixture([]);
  const duplicates = vm.runInContext(`(() => {
    const music = MAPPER_TAG_CATEGORIES.find(category => category.id === 'music-genre');
    const existing = new Set(MAPPER_TAG_CATEGORIES.filter(category => category !== music).flatMap(category => category.tags));
    return music.tags.filter(tag => existing.has(tag));
  })()`, f.scope);
  assert.deepEqual(Array.from(duplicates), []);
});

test('genre and language definitions cover the checker vocabulary plus video', () => {
  const f = fixture([]);
  vm.runInContext(fs.readFileSync(path.join(root, 'checks/metadata/data/genreLanguageTagRules.js'), 'utf8'), f.scope);
  const groups = vm.runInContext(`['genre', 'language'].flatMap(kind => {
    const rule = GENRE_LANGUAGE_TAG_RULES[kind];
    return [...Object.values(rule.settings), ...rule.additional,
      ...Object.values(rule.extraSuggestions || {})].map(words => ({ kind, words }));
  })`, f.scope);
  for (const { kind, words } of groups) {
    const actual = f.scope.matchMapperTagCategories(Array.from(words, word => word.toUpperCase()));
    assert.deepEqual(Array.from(actual, category => category?.id), Array(words.length).fill(kind), words.join(' '));
  }
});

test('genre is green and language is cream with localized hover titles', () => {
  for (const language of ['ja', 'en']) {
    const f = fixture(['video', 'game', 'electronic', 'japanese', 'conlang'], language);
    const hrefs = f.links.map(link => link.href);
    f.mount(); f.mount();
    assert.deepEqual(f.links.map(link => link.classes.has('mh-genre-tag')), [true, true, true, false, false]);
    assert.deepEqual(f.links.map(link => link.classes.has('mh-language-tag')), [false, false, false, true, true]);
    assert.deepEqual(f.links.map(link => link.getAttribute('title')), language === 'ja'
      ? ['ジャンル', 'ジャンル', 'ジャンル', '言語', '言語'] : ['Genre', 'Genre', 'Genre', 'Language', 'Language']);
    assert.deepEqual(f.links.map(link => link.href), hrefs);
    assert.equal(f.styles.length, 1);
    assert.match(f.styles[0].textContent, /\.mh-genre-tag \{ color:hsl\(var\(--hsl-green-2\)\); \}/);
    assert.match(f.styles[0].textContent, /\.mh-genre-tag:focus \{ color:hsl\(var\(--hsl-green-1\)\); \}/);
    assert.match(f.styles[0].textContent, /\.mh-language-tag \{ color:#fff2cc; \}/);
    assert.match(f.styles[0].textContent, /\.mh-language-tag:hover, [^\n]*\.mh-language-tag:focus \{ color:#fff9e6; \}/);
  }
  const video = fixture(['video']);
  video.mount();
  assert.equal(video.links[0].getAttribute('title'), 'Genre');
});

test('hip hop and featured artist require adjacent words in phrase order', () => {
  const f = fixture([]);
  for (const [words, expected] of [
    [['hip'], [null]], [['hop'], [null]],
    [['hip', 'hop'], ['genre', 'genre']],
    [[' HIP ', 'HOP'], ['genre', 'genre']],
    [['hop', 'hip'], [null, null]],
    [['hip', 'other', 'hop'], [null, null, null]],
    [['HOP', 'other', 'HIP', 'hip'], [null, null, null, null]],
    [['hip', 'hop', 'hip', 'hop', 'hip'], ['genre', 'genre', 'genre', 'genre', null]],
    [['featured', 'other', 'artist'], [null, null, null]],
    [['hiphop', 'hip-hop'], ['music-genre', 'music-genre']],
    [['englishman', 'electronic_music', 'constructed', 'language', 'latvia'], Array(5).fill(null)],
  ]) {
    assert.deepEqual(Array.from(f.scope.matchMapperTagCategories(words), category => category?.id ?? null), expected);
  }
});

test('genre and language updates clear old colours and titles, including broken phrases', () => {
  const f = fixture(['hip', 'hop', 'japanese', 'video']);
  f.links[2].setAttribute('title', 'Original language title');
  f.mount();
  f.links[1].textContent = 'other';
  f.links[2].textContent = 'rock';
  f.links[3].textContent = 'english';
  f.mount();
  assert.deepEqual(f.links.map(link => link.getAttribute('title')), [null, null, 'Genre', 'Language']);
  assert.equal(f.links[2].classes.has('mh-language-tag'), false);
  assert.equal(f.links[3].classes.has('mh-genre-tag'), false);
  f.mount(null);
  assert.ok(f.links.every(link => !link.classes.has('mh-genre-tag') && !link.classes.has('mh-language-tag')));
  assert.equal(f.links[2].getAttribute('title'), 'Original language title');
});

test('FA, Guild, genre and language retain independent decorations in a mixed row', () => {
  const f = fixture(['featured', 'artist', 'mg', 'rock', 'english', 'hip', 'fa', 'hop']);
  f.mount();
  assert.deepEqual(f.links.map(link => link.getAttribute('title')), [
    'Featured Artist', 'Featured Artist', "Mappers' Guild", 'Genre', 'Language', null, 'Featured Artist', null,
  ]);
});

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
    assert.match(f.styles[0].textContent, /\.mh-guild-tag \{ color:#ff5e37; \}/);
    assert.match(f.styles[0].textContent, /\.mh-guild-tag:hover, [^\n]*\.mh-guild-tag:focus \{ color:#ff947a; \}/);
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
    gderUi = { setId: 20, button: {}, signature: getGderPageSignature(testHeading) };
    disposeGderUi = () => { gderUi = null; };
    mountGderTags();
  `, f.scope);
  assert.deepEqual(highlighted(f), [true]);
  f.scope.location.pathname = '/beatmapsets';
  f.scope.mountGderTags();
  assert.deepEqual(highlighted(f), [false]);
});
