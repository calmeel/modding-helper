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
  const seek = (mode, time, red, divisor = 4, direction = 1, amount = 1, isPlaying = false) => calculate({
    displayMode: mode, currentTime: time, timingPoints: red,
    beatDivisor: divisor, direction, amount, isPlaying
  });
  seek.parse = scope.parseElectronPreviewGridTiming;
  return seek;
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

test('stable rounds the wheel reference time to even before computing either direction', () => {
  const seek = runtime();
  const points = [{ time: 0, beatLength: 500 }];
  for (const playing of [false, true]) {
    assert.equal(seek('stable', 1062.5, points, 4, 1, 1, playing), playing ? 1500 : 1125);
    assert.equal(seek('stable', 1062.5, points, 4, -1, 1, playing), playing ? 500 : 875);
  }
  assert.equal(seek('stable', 1187.49, points), 1250);
  assert.equal(seek('stable', 1187.5, points), 1375, 'odd midpoint rounds up to the even integer');
  assert.equal(seek('stable', -187.5, points), -125, 'negative midpoint also rounds to even');
  assert.equal(seek('stable', 1000.5, []), 1100, 'fallback starts from the integer reference too');
});

test('stable uses the rounded reference for fractional boundaries and BPM lookahead', () => {
  const seek = runtime();
  const points = [{ time: 0, beatLength: 500 }, { time: 1100.75, beatLength: 800 }];
  assert.equal(seek('stable', 1100.6, points), 1300, 'origin lookup uses 1101 rather than 1100.6');
  const lookahead = [{ time: 0, beatLength: 500 }, { time: 1100, beatLength: 1000 }];
  assert.equal(seek('stable', 1095.49, lookahead), 1250);
  assert.equal(seek('stable', 1095.5, lookahead), 1375, 'lookahead uses the same rounded clock');
});

test('lazer continues to use its fractional clock for seeking and the no-op tolerance', () => {
  const seek = runtime();
  const points = [{ time: 0, beatLength: 500 }];
  assert.equal(seek('lazer', 999.49, points), 1000, 'do not round into the 0.5ms no-op tolerance');
  assert.equal(seek('lazer', 999.5, points), 1125);
  assert.equal(seek('lazer', 1000.5, []), 1100.5);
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

test('stable uses the lookahead BPM for distance but the current section for candidates', () => {
  const seek = runtime();
  const red = [{ time: 0, beatLength: 500 }, { time: 1100, beatLength: 1000 }];
  assert.equal(seek('stable', 1098, red), 1375);
  assert.equal(seek('stable', 1095, red), 1250, 'stopped lookup excludes exactly current+5');
  assert.equal(seek('stable', 1095, red, 4, 1, 1, true), 2125, 'forward playback update includes current+5 and uses a whole beat');
  assert.equal(seek('stable', 1100, red, 4, -1), 850, 'no previous-section substitution at the boundary');
});

test('stable independently selects the raw origin and truncated-time candidate BPM', () => {
  const seek = runtime();
  const points = seek.parse('[TimingPoints]\n0,500,4,1,0,100,1,0\n1100.75,800,4,1,0,100,1,0');
  assert.equal(points[1].time, 1100.75, 'parser must not round timing offsets');
  assert.equal(seek('stable', 1100, points), 1400, 'old origin 0 with new candidate interval 200; upper candidate wins the tie');
  assert.equal(seek('stable', 1101, points), 1300, 'new origin applies after the fractional boundary');
});

test('a leading green line preserves the original-list position of the first red line', () => {
  const seek = runtime();
  const points = seek.parse('[TimingPoints]\n0,-100,4,1,0,100,0,0\n1038,297.029702970297,4,1,0,100,1,0');
  assert.equal(points.length, 2);
  assert.equal(points[0].uninherited, 0);
  assert.equal(seek('stable', 0, points), 250, 'no active BPM uses a fixed one-second grid divided by the snap');
  assert.equal(seek('stable', 100, points, 4, -1), 0);
  assert.equal(seek('stable', 1036, points), 1075, 'lookahead can see the first red while candidate BPM still falls back to the green');
  assert.equal(seek('stable', 53500, points), 53538, 'first red is not original index zero; do not extend its origin');
  assert.equal(seek('stable', 53500, points.slice(1)), 53537, 'same red at original index zero is extended');
  const redThenGreen = seek.parse('[TimingPoints]\n0,500,4,1,0,100,1,0\n1100,-100,4,1,0,100,0,0');
  assert.equal(seek('stable', 1100, redThenGreen), 1250, 'later green lines do not become active red lines');
});

test('lazer resolves duplicate red lines during loading before seeking either side of a boundary', () => {
  const seek = runtime();
  const points = seek.parse('[TimingPoints]\n0,500,4,1,0,100,1,0\n' +
    '1100,800,4,1,0,100,1,0\n1100,-100,4,1,0,100,0,0\n1100,1000,4,1,0,100,1,0\n1500,600,4,1,0,100,1,0');
  assert.equal(seek('lazer', 1100, points), 1300, 'first red wins within the same group');
  assert.equal(seek('lazer', 1100, points, 4, -1), 1000);
  assert.equal(seek('lazer', 1450, points), 1500, 'next boundary uses the resolved timing list');
  const regrouped = seek.parse('[TimingPoints]\n1100,800\n1500,600\n1100,1000');
  assert.equal(seek('lazer', 1100, regrouped), 1350, 'a later, separate group replaces the earlier timing at that time');
});

test('lazer boundary backtracking uses current-1 rather than just the preceding array element', () => {
  const seek = runtime();
  const points = seek.parse('[TimingPoints]\n0,500\n1099.5,800\n1100,1000');
  assert.equal(seek('lazer', 1100, points, 4, -1), 1000);
});

test('playing seeks use each client distance rules and integer division for the BPM multiplier', () => {
  const seek = runtime();
  for (const [beat, stable, lazer] of [[500, 500, 500], [250, 500, 1000],
    [200, 400, 1000], [100, 300, 1500], [251, 251, 500]]) {
    const points = [{ time: 0, beatLength: beat }];
    assert.equal(seek('stable', 0, points, 4, 1, 1, true), stable);
    assert.ok(Math.abs(seek('lazer', 0, points, 4, 1, 1, true) - lazer) < 1e-9);
    assert.equal(seek('stable', 0, points, 4, -1, 1, true), -stable);
    assert.ok(Math.abs(seek('lazer', 0, points, 4, -1, 1, true) + lazer) < 1e-9);
    assert.equal(seek('stable', 0, points), Math.trunc(beat / 4), 'stopping restores the selected divisor');
    assert.equal(seek('lazer', 0, points), beat / 4);
  }
  const fractional = [{ time: 0, beatLength: 250.9 }];
  assert.equal(seek('stable', 0, fractional, 1, 1, 1, true), 501,
    'integerize beat length before division and distance before multiplication');
  assert.ok(Math.abs(seek('lazer', 0, fractional, 1, 1, 1, true) - 1000) < 1e-9);
});

test('playing distance correction scales explicit seek amounts and preserves the snap choice', () => {
  const seek = runtime();
  const points = [{ time: 0, beatLength: 100 }];
  for (const amount of [1, 2, 6]) {
    assert.equal(seek('stable', 0, points, 4, 1, amount, true), 300 * amount);
    assert.equal(seek('lazer', 0, points, 4, 1, amount, true), 1500 * amount);
  }
  const standard = [{ time: 0, beatLength: 500 }];
  assert.equal(seek('stable', 1080, standard, 4, 1, 1, true), 1625,
    'stable still chooses candidates on the selected 1/4 grid after a whole-beat move');
  assert.equal(seek('stable', 1080, standard, 8, 1, 1, true), 1562);
});

test('lazer computes the playback multiplier before selecting the previous section at a boundary', () => {
  const seek = runtime();
  const points = [{ time: 0, beatLength: 500 }, { time: 2100, beatLength: 100 }];
  assert.equal(seek('lazer', 2100, points, 4, -1, 1, true), -5400,
    'new section caller correction and multiplier apply before using the old section beat length');
  assert.equal(seek('lazer', 2100, points, 4, -1), 2000);
  assert.equal(seek('stable', 2100, points, 4, -1, 1, true), 1800);
  assert.equal(seek('lazer', 2000, points, 4, 1, 1, true), 2500, 'playing seeks bypass snap and boundary correction');
  assert.equal(seek('stable', 2000, points, 4, 1, 1, true), 2500, 'stable still crosses the next boundary');
});

test('BPM142 lazer playback seeks move 500ms without snapping on Sacred Bouquet timing', () => {
  const seek = runtime();
  const points = seek.parse('[TimingPoints]\n-428,422.535211267606,4,1,0,100,1,0');
  for (const divisor of [1, 4, 8, 16, 192]) {
    for (const current of [30000, 30010.25, 30100]) {
      for (const direction of [-1, 1]) {
        const target = seek('lazer', current, points, divisor, direction, 1, true);
        assert.ok(Math.abs(target - (current + direction * 500)) < 1e-9,
          `1/${divisor}, current=${current}, direction=${direction}: ${target}`);
      }
    }
  }
  assert.ok(Math.abs(seek('lazer', 30000, points, 8, -1) - 29994.53521126763) < 1e-9,
    'paused seeking still snaps to the preceding 1/8 grid');
  assert.equal(seek('stable', 30000, points, 8, -1, 1, true), 29572,
    'stable retains its existing beat-based seek');
});

test('playing lazer seeks retain fractional positions rather than applying snap or no-op correction', () => {
  const seek = runtime();
  const points = [{ time: 0, beatLength: 500 }];
  assert.equal(seek('lazer', 999.49, points, 8, 1, 1, true), 1499.49);
  assert.equal(seek('lazer', 999.5, points, 8, -1, 1, true), 499.5);
});

test('preview seeks accept every divisor through 192 in both display modes', () => {
  const seek = runtime();
  const points = [{ time: 0, beatLength: 200.25 }];
  for (const mode of ['stable', 'lazer']) {
    for (let divisor = 1; divisor <= 192; divisor++) {
      const forward = seek(mode, 1000, points, divisor, 1);
      const backward = seek(mode, 1000, points, divisor, -1);
      assert.ok(forward > 1000, `${mode} 1/${divisor} forward: ${forward}`);
      assert.ok(backward < 1000, `${mode} 1/${divisor} backward: ${backward}`);
    }
  }
});
