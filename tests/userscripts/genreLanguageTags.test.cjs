const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const root = path.resolve(__dirname, '../..');
const scope = vm.createContext({});
for (const file of ['checks/metadata/data/genreLanguageTagRules.js', 'checks/metadata/genreLanguageTagCheck.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), scope);
}
const set = (changes = {}) => ({ genre_id: 10, genre: { id: 10, name: 'エレクトロニック' },
  language_id: 3, language: { id: 3, name: '日本語' }, tags: 'electronic japanese', ...changes });
const check = changes => scope.checkGenreLanguageTags(set(changes));
const list = value => JSON.parse(JSON.stringify(value));

test('website names are preserved; case and whitespace do not affect matching; suggestions are not duplicated', () => {
  const result = check({ genre: { id: 10, name: 'Électronique' }, language: { id: 3, name: 'Japonais' },
    tags: ' ELECTRONIC\nJapanese\tENGLISH electronic ' });
  assert.equal(result.level, 'ok');
  assert.equal(result.results[0].settingName, 'Électronique');
  assert.equal(result.results[1].settingName, 'Japonais');
  assert.deepEqual(list(result.results[0].suggested), [{ tag: 'electronic', present: true }]);
  assert.deepEqual(list(result.results[0].added), []);
  assert.deepEqual(list(result.results[1].added), ['english']);
});

test('a different recognized tag satisfies existence while a missing setting suggestion only warns', () => {
  const result = check({ tags: 'rock english' });
  assert.equal(result.level, 'warn');
  for (const row of result.results) {
    assert.equal(row.noTags, false);
    assert.equal(row.missingSuggested, true);
    assert.equal(row.level, 'warn');
  }
  assert.deepEqual(list(result.results[0].added), ['rock']);
  assert.deepEqual(list(result.results[1].added), ['english']);
});

test('game alone is sufficient; video alone is not a genre tag', () => {
  assert.equal(check({ genre_id: 2, genre: { id: 2, name: 'ゲーム' }, tags: 'game japanese' }).results[0].noTags, false);
  assert.equal(check({ genre_id: 2, tags: 'video japanese' }).results[0].noTags, true);
});

test('Video Game always suggests video; its absence warns without changing genre detection', () => {
  const complete = check({ genre_id: 2, tags: 'VIDEO game japanese' }).results[0];
  assert.equal(complete.level, 'ok');
  assert.deepEqual(list(complete.suggested), [{ tag: 'video', present: true }, { tag: 'game', present: true }]);
  assert.deepEqual(list(complete.added), []);
  const gameOnly = check({ genre_id: 2, tags: 'game japanese' }).results[0];
  assert.deepEqual(list(gameOnly.suggested), [{ tag: 'video', present: false }, { tag: 'game', present: true }]);
  assert.equal(gameOnly.missingSuggested, true);
  assert.equal(gameOnly.noTags, false);
  assert.equal(gameOnly.level, 'warn');
  const videoOnly = check({ genre_id: 2, tags: 'video japanese' }).results[0];
  assert.equal(videoOnly.noTags, true);
  assert.equal(videoOnly.suggested[0].present, true);
  assert.equal(check({ tags: 'video electronic japanese' }).results[0].suggested.length, 1);
});

test('hip and hop are both needed, even when separated; hiphop is excluded', () => {
  for (const tags of ['hiphop japanese', 'hip japanese', 'hop japanese']) {
    const row = check({ genre_id: 9, tags }).results[0];
    assert.equal(row.level, 'error');
    assert.equal(row.noTags, true);
    assert.deepEqual(list(row.added), []);
  }
  const complete = check({ genre_id: 9, tags: 'HIP japanese HOP' }).results[0];
  assert.equal(complete.level, 'ok');
  assert.deepEqual(list(complete.added), []);
  const other = check({ tags: 'electronic japanese hip hop hiphop' }).results[0];
  assert.deepEqual(list(other.added), ['hip hop']);
});

test('excluded phrases, country names and substrings never count as tags', () => {
  const result = check({ tags: 'hiphop constructed language latvia jpop englishman electronic_music' });
  assert.equal(result.level, 'error');
  for (const row of result.results) {
    assert.equal(row.noTags, true);
    assert.deepEqual(list(row.added), []);
  }
});

test('all additional languages including conlang and latvian count under Other', () => {
  const languages = 'conlang hindi arabic portuguese turkish vietnamese persian indonesian ukrainian romanian dutch thai greek somali malay hungarian czech norwegian finnish danish latvian lithuanian estonian punjabi bengali'.split(' ');
  for (const tag of languages) {
    const row = check({ language_id: 14, language: { id: 14, name: 'その他' }, tags: `electronic ${tag.toUpperCase()}` }).results[1];
    assert.equal(row.level, 'ok', tag);
    assert.equal(row.needsOtherTag, false, tag);
    assert.deepEqual(list(row.added), [tag]);
  }
});

test('Unspecified stays red even when tags exist; Other stops warning once a tag is detected', () => {
  const unspecified = check({ genre_id: 1, language_id: 1 });
  assert.equal(unspecified.level, 'error');
  for (const row of unspecified.results) {
    assert.equal(row.unspecified, true);
    assert.equal(row.noTags, false);
    assert.equal(row.level, 'error');
  }
  const other = { genre_id: 6, language_id: 14 };
  assert.equal(check(other).level, 'ok');
  for (const row of check({ ...other, tags: '' }).results) {
    assert.equal(row.noTags, true);
    assert.equal(row.needsOtherTag, true);
    assert.equal(row.level, 'error');
  }
});

test('missing data and unknown IDs require manual verification rather than invented settings', () => {
  assert.equal(check({ tags: null }).level, 'warn');
  assert.equal(check({ genre: null }).results[0].level, 'warn');
  for (const genre_id of [0, 8, 999, '__proto__']) {
    const row = check({ genre_id }).results[0];
    assert.equal(row.level, 'warn');
    assert.equal(row.unavailable, true);
    assert.deepEqual(list(row.suggested), []);
  }
  assert.equal(check({ genre_id: undefined }).results[0].level, 'ok');
});

test('standard setting IDs select their corresponding tags', () => {
  const genres = { 2: 'video game', 3: 'anime', 4: 'rock', 5: 'pop', 7: 'novelty', 9: 'hip hop',
    10: 'electronic', 11: 'metal', 12: 'classical', 13: 'folk', 14: 'jazz' };
  const languages = { 2: 'english', 3: 'japanese', 4: 'chinese', 5: 'instrumental', 6: 'korean',
    7: 'french', 8: 'german', 9: 'swedish', 10: 'spanish', 11: 'italian', 12: 'russian', 13: 'polish' };
  for (const [id, tags] of Object.entries(genres)) {
    const row = check({ genre_id: Number(id), tags: `${tags} japanese` }).results[0];
    assert.equal(row.level, 'ok', tags);
    assert.equal(row.suggested.map(item => item.tag).join(' '), tags);
  }
  for (const [id, tag] of Object.entries(languages)) {
    const row = check({ language_id: Number(id), tags: `electronic ${tag}` }).results[1];
    assert.equal(row.level, 'ok', tag);
    assert.equal(row.suggested[0].tag, tag);
  }
});
