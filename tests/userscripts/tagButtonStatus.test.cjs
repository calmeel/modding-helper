const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const root = path.resolve(__dirname, '../..');
let language = 'ja';
const scope = vm.createContext({ label: (ja, en) => language === 'ja' ? ja : en });
for (const file of ['checks/metadata/gderTagCheck.js',
  'checks/metadata/data/genreLanguageTagRules.js', 'checks/metadata/genreLanguageTagCheck.js',
  'userscripts/src/faTags.js', 'userscripts/src/ui/gderTags.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), scope);
}
const field = text => ({ text });
const rule = { userId: 1, username: 'Host',
  hostOrGuest: { required: field('host'), optional: field('optional') } };
const person = { userId: 1, names: ['Host'], role: 'host' };
const reports = (changes = {}, mapper = person) => {
  const set = { tags: 'host optional electronic japanese', track_id: null,
    genre_id: 10, genre: { name: 'Electronic' }, language_id: 3, language: { name: 'Japanese' }, ...changes };
  return {
    report: scope.evaluateGderTags([mapper], set.tags, [rule]),
    genreLanguageReport: scope.checkGenreLanguageTags(set),
    faReport: scope.checkFaTags(set),
  };
};
const status = state => JSON.parse(JSON.stringify(scope.getGderButtonStatus(state)));
const manual = { level: 'warn', message: '手動確認が必要です' };

test('only missing optional tags use the optional message; complete reports are green', () => {
  assert.deepEqual(status(reports()), { level: 'ok', message: '問題は見つかりませんでした' });
  for (const changes of [
    { tags: 'host electronic japanese' },
    { tags: 'host optional rock japanese' },
    { tags: 'host optional electronic japanese featured artist', track_id: 123 },
  ]) {
    assert.deepEqual(status(reports(changes)), { level: 'warn', message: '追加可能なタグがあります' });
  }
});

test('all mapper identity warnings require manual verification even when candidate tags are present', () => {
  for (const mapper of [
    { ...person, isDeleted: true },
    { ...person, missingName: true, names: [] },
    { ...person, userId: 2, names: ['Unknown'] },
    { ...person, names: ['Renamed'] },
  ]) {
    assert.deepEqual(status(reports({}, mapper)), manual);
    assert.deepEqual(status(reports({ tags: 'host electronic japanese' }, mapper)), manual);
  }
});

test('unavailable genre, language and FA data take precedence over optional suggestions', () => {
  for (const changes of [
    { genre: undefined }, { genre_id: 999 }, { language: undefined },
    { language_id: 999 }, { track_id: undefined },
  ]) {
    assert.deepEqual(status(reports(changes)), manual);
    assert.deepEqual(status(reports({ ...changes, tags: 'host electronic japanese' })), manual);
  }
});

test('required additions, unspecified settings and required removals take precedence over manual verification', () => {
  for (const changes of [
    { genre_id: 1 },
    { tags: 'host optional japanese' },
    { tags: 'host optional electronic japanese fa' },
  ]) {
    assert.deepEqual(status(reports(changes, { ...person, isDeleted: true })),
      { level: 'error', message: '修正が必要です' });
  }
  assert.deepEqual(status(reports({ tags: 'electronic japanese', track_id: undefined })),
    { level: 'error', message: '修正が必要です' });
});

test('failed fetch or missing reports request manual verification', () => {
  assert.deepEqual(status({}), manual);
  for (const key of ['report', 'genreLanguageReport', 'faReport']) {
    assert.deepEqual(status({ ...reports(), [key]: null }), manual);
  }
});

test('English hover messages follow the same priorities', () => {
  language = 'en';
  try {
    assert.equal(status({}).message, 'Manual verification is required');
    assert.equal(status(reports({ tags: 'host electronic japanese' })).message, 'Optional tags are available');
    assert.equal(status(reports({ tags: 'electronic japanese', track_id: undefined })).message, 'Changes are required');
    assert.equal(status(reports()).message, 'No issues found');
  } finally { language = 'ja'; }
});
