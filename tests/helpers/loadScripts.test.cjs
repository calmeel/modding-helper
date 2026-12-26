const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { loadScripts } = require('./loadScripts.cjs');

test('dependent classic scripts share lexical bindings only in the supplied context', () => {
  const window = { marker: 'caller-owned' };
  const scope = vm.createContext({ window });
  loadScripts(scope, [
    'checks/metadata/data/genreLanguageTagRules.js',
    'checks/metadata/genreLanguageTagCheck.js',
  ]);
  assert.equal(scope.checkGenreLanguageTags({
    genre_id: 10, genre: { name: 'Electronic' },
    language_id: 3, language: { name: 'Japanese' }, tags: 'electronic japanese',
  }).level, 'ok');
  assert.equal(scope.window, window);

  const separate = vm.createContext({});
  loadScripts(separate, 'checks/metadata/data/genreLanguageTagRules.js');
  assert.equal(vm.runInContext('typeof checkGenreLanguageTags', separate), 'undefined');
  assert.equal(vm.runInContext('typeof window', separate), 'undefined');
});

test('source failures identify the file and missing dependencies are not hidden', () => {
  const scope = vm.createContext({});
  const file = 'checks/metadata/genreLanguageTagCheck.js';
  loadScripts(scope, file);
  assert.throws(() => scope.checkGenreLanguageTags(), error =>
    error.name === 'ReferenceError' && error.stack.includes(file));
  assert.throws(() => loadScripts(scope, 'tests/fixtures/missing-loader-input.js'),
    { code: 'ENOENT' });
});
