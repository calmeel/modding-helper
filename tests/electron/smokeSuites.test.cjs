const assert = require('node:assert/strict');
const { test } = require('node:test');
const { suites, parseSmokeArgs } = require('../smoke/electron-suites.cjs');

test('default and explicit all run every Electron smoke suite', () => {
  const all = suites.map(([id]) => id);
  assert.equal(all.length, new Set(all).size);
  assert.deepEqual(parseSmokeArgs([]), { list: false, selected: all });
  assert.deepEqual(parseSmokeArgs(['--suite', 'all']).selected, all);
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
