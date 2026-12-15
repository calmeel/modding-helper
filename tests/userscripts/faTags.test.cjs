const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const scope = vm.createContext({});
vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../userscripts/src/faTags.js'), 'utf8'), scope);
const check = (track_id, tags) => scope.checkFaTags({ track_id, tags });

test('badge requires featured artist and optionally suggests fa', () => {
  for (const tags of ['', 'fa', 'featured', 'artist']) {
    const report = check(123, tags);
    assert.equal(report.visible, true);
    assert.equal(report.level, 'error');
  }
  assert.equal(check(123, 'featured artist').level, 'warn');
  assert.equal(check(123, ' FA\tARTIST other\nFEATURED ').level, 'ok');
});

test('no badge removes only both full words and/or the exact fa token', () => {
  for (const [tags, removed] of [
    ['featured artist fa', ['featured artist', 'fa']],
    ['ARTIST other FEATURED', ['featured artist']],
    ['fa', ['fa']],
    ['featured fa', ['fa']],
  ]) {
    const report = check(null, tags);
    assert.equal(report.visible, true);
    assert.equal(report.level, 'error');
    assert.deepEqual(Array.from(report.removed), removed);
  }
  for (const tags of ['', 'artist', 'featured', 'featured_artist featuredartist fa-tag fantastic']) {
    const report = check(null, tags);
    assert.equal(report.visible, false);
    assert.equal(report.level, 'ok');
  }
});

test('missing or invalid JSON fields request manual verification without declaring tags removable', () => {
  for (const id of [undefined, 0, -1, '123', false]) {
    const report = check(id, 'featured artist fa');
    assert.equal(report.unavailable, true);
    assert.equal(report.level, 'warn');
    assert.equal(report.visible, true);
  }
  assert.equal(check(null, undefined).unavailable, true);
  assert.equal(check(123, undefined).unavailable, true);
});
