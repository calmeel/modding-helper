const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

test('mapset watcher debounces beatmap and audio changes, ignores images and closes cleanly', () => {
  let changed, pending, closed = false;
  const sent = [];
  const scope = vm.createContext({
    module: { exports: {} },
    require: () => ({ watch: (folder, options, callback) => {
      changed = callback;
      return { close() { closed = true; } };
    } }),
    setTimeout: callback => { pending = callback; return 1; },
    clearTimeout: () => { pending = null; }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../electron/osu/mapsetWatcher.js'), 'utf8'), scope);
  const watcher = scope.module.exports;
  watcher.watch('folder', { isDestroyed: () => false, send: event => sent.push(event) });
  for (const name of ['map.osu', 'song.MP3', 'song.ogg', 'song.wav', null]) {
    changed('rename', name);
    assert.equal(typeof pending, 'function');
    const previous = pending;
    changed('change', name);
    assert.notEqual(pending, previous);
    pending(); pending = null;
  }
  changed('change', 'bg.png');
  assert.equal(pending, null);
  assert.equal(sent.length, 5);
  assert.ok(sent.every(event => event === 'osu-mapset-changed'));
  changed('change', 'song.mp3');
  watcher.close();
  assert.equal(pending, null);
  assert.equal(closed, true);
});
