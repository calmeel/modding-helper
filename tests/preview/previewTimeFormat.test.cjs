const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = vm.createContext({});
for (const file of ['checks/common/snapTiming.js', 'electron/inject/previewController.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
}
const format = scope.formatElectronPreviewTime;

test('stable display rounds to even before splitting minutes, seconds and milliseconds', () => {
  for (const [time, expected] of [[1062.5, '00:01:062'], [1063.5, '00:01:064'],
    [1062.9, '00:01:063'], [999.5, '00:01:000'], [59999.5, '01:00:000'],
    [3599999.5, '60:00:000'], [3600000.9, '60:00:001']]) {
    assert.equal(format(time, 'stable'), expected);
  }
});

test('lazer display retains truncation and both modes handle invalid times', () => {
  assert.equal(format(1063.5, 'lazer'), '00:01:063');
  assert.equal(format(59999.5, 'lazer'), '00:59:999');
  assert.equal(format(3599999.5, 'lazer'), '59:59:999');
  for (const mode of ['stable', 'lazer']) {
    for (const time of [NaN, Infinity, -Infinity, 0, -0]) assert.equal(format(time, mode), '00:00:000');
    assert.equal(format(53537, mode), '00:53:537');
  }
});

test('negative times have a single leading sign across minute and hour boundaries', () => {
  for (const mode of ['stable', 'lazer']) {
    for (const [time, expected] of [[-125, '-00:00:125'], [-1500, '-00:01:500'],
      [-60001, '-01:00:001'], [-3600001, '-60:00:001']]) {
      assert.equal(format(time, mode), expected);
    }
  }
});

test('negative fractions use mode-specific rounding without rounding away from zero in lazer', () => {
  assert.equal(format(-125.9, 'stable'), '-00:00:126');
  assert.equal(format(-125.9, 'lazer'), '-00:00:125');
  assert.equal(format(-1062.5, 'stable'), '-00:01:062');
  assert.equal(format(-1063.5, 'stable'), '-00:01:064');
  assert.equal(format(-59999.5, 'stable'), '-01:00:000');
  assert.equal(format(-59999.5, 'lazer'), '-00:59:999');
  assert.equal(format(-0.5, 'stable'), '00:00:000');
  assert.equal(format(-0.5, 'lazer'), '-00:00:000');
  assert.equal(format(-0.00001, 'lazer'), '00:00:000', 'less than one TimeSpan tick becomes zero');
});
