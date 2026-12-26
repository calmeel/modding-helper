const assert = require('node:assert/strict');
const { test } = require('node:test');
const { suites, previewSuites, defaultSuites, parseSmokeArgs } = require('../smoke/electron-suites.cjs');

test('default and explicit all run every Electron smoke suite', () => {
  const all = suites.map(([id]) => id);
  assert.equal(all.length, new Set(all).size);
  assert.deepEqual(parseSmokeArgs([]), { list: false, selected: defaultSuites });
  assert.deepEqual(defaultSuites, ['startup', 'skins', 'preview', 'spectrogram', 'windows', 'sources', 'songs', 'notepad']);
  assert.deepEqual(parseSmokeArgs(['--suite', 'all']).selected, defaultSuites);
});

test('preview parts run independently and aliases do not duplicate their checks', () => {
  assert.equal(previewSuites.length, 5);
  for (const [name] of previewSuites) {
    assert.deepEqual(parseSmokeArgs(['--suite', name]).selected, [name]);
    assert.deepEqual(parseSmokeArgs(['--suite', `preview,${name}`]).selected, ['preview']);
    assert.deepEqual(parseSmokeArgs(['--suite', `all,${name}`]).selected, defaultSuites);
  }
  assert.deepEqual(parseSmokeArgs(['--suite', 'songs,preview-settings,preview-input,preview-input']).selected,
    ['preview-input', 'preview-settings', 'songs']);
});

test('single and multiple suite selections preserve execution order without duplicates', () => {
  assert.deepEqual(parseSmokeArgs(['--suite', 'songs']).selected, ['songs']);
  assert.deepEqual(parseSmokeArgs(['--suite=songs,preview', '--suite', 'songs']).selected,
    ['preview', 'songs']);
  assert.equal(parseSmokeArgs(['--list']).list, true);
});

test('invalid selections fail instead of silently passing or running everything', () => {
  for (const args of [['--suite'], ['--suite='], ['--suite', 'preview,'],
    ['--suite', 'unknown'], ['--suite', '--list'], ['preview'], ['--all'],
    ['--list', '--suite', 'preview']]) {
    assert.throws(() => parseSmokeArgs(args));
  }
});
