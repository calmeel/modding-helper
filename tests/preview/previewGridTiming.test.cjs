const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function runtime() {
  const scope = vm.createContext({});
  for (const file of ['checks/common/snapTiming.js', 'electron/inject/previewGridTiming.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
  }
  const calculate = scope.createElectronPreviewGridTiming();
  return (mode, time, red, divisor = 4, direction = 1, amount = 1) => calculate({
    displayMode: mode, currentTime: time, timingPoints: red,
    beatDivisor: divisor, direction, amount
  });
}

test('preview grid seeking distinguishes stable and lazer at timing boundaries', () => {
  const seek = runtime();
  const red = [{ time: 0, beatLength: 500 }, { time: 1100, beatLength: 800 }];
  for (const [time, direction, stable, lazer] of [[1000, 1, 1125, 1100],
    [1150, -1, 900, 1100], [1100, -1, 900, 1000]]) {
    assert.equal(seek('stable', time, red, 4, direction), stable);
    assert.equal(seek('lazer', time, red, 4, direction), lazer);
  }
});

test('stable keeps its integer grid differences while lazer retains double times', () => {
  const seek = runtime();
  const red = [{ time: 1038, beatLength: 297.029702970297 }];
  assert.equal(seek('stable', 53500, red), 53537);
  assert.equal(Math.trunc(seek('lazer', 53500, red)), 53538);
  assert.equal(seek('stable', 34751, red, 8), 34787);
  assert.equal(Math.trunc(seek('lazer', 34751, red, 8)), 34788);
  assert.equal(seek('stable', 53500, red), 53537, 'cached origin preserves subtraction errors');
});

test('directional lazer seeking and same-position avoidance work outside and on the grid', () => {
  const seek = runtime();
  const red = [{ time: 0, beatLength: 500 }];
  assert.equal(seek('lazer', 1080, red), 1125);
  assert.equal(seek('lazer', 1080, red, 4, -1), 1000);
  assert.equal(seek('lazer', 999.8, red), 1125);
  assert.equal(seek('lazer', 1000.2, red, 4, -1), 875);
  assert.equal(seek('lazer', 1000, red, 4, 1, 2), 1250);
  assert.equal(seek('stable', 1000, red, 4, 1, 2), 1250);
});

test('first timing point extends backwards and invalid timing uses the existing fallback', () => {
  const seek = runtime();
  const red = [{ time: 1038, beatLength: 500 }];
  assert.equal(seek('stable', 0, red), 163);
  assert.equal(seek('lazer', 0, red), 38);
  for (const mode of ['stable', 'lazer']) {
    for (const invalid of [null, [], [{ time: 0, beatLength: 0 }], [{ time: 0, beatLength: Infinity }]]) {
      assert.equal(seek(mode, 1000, invalid, 4, -1, 2), 800);
    }
  }
});

test('hour-long maps use local timing and cache only the first origin', () => {
  const seek = runtime();
  const red = Array.from({ length: 3600 }, (_, i) => ({ time: i * 1000, beatLength: 500 }));
  assert.equal(seek('stable', 3599000, red), 3599125);
  assert.equal(seek('lazer', 3599000, red), 3599125);
  const first = [{ time: 1038, beatLength: 500 }];
  assert.equal(seek('stable', 0, first), 163);
  first[0].time = 1000;
  assert.equal(seek('stable', 0, first), 125, 'changed timing invalidates the cached origin');
  assert.equal(seek('invalid', 1000, red), 1125);
});
