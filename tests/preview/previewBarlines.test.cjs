const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  const scope = vm.createContext({});
  scope.window = scope;
  for (const file of ['app/formatters/common.js', 'app/parsers/osuParser.js', 'checks/sv/barlineTiming.js',
    'app/electron/taikoTiming.js', 'app/electron/taikoNotes.js',
    'app/electron/taikoSpreadView.js', 'electron/inject/previewGridTiming.js',
    'electron/inject/previewDiffData.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
  }
  return scope;
}

function beatmap(timing, objects = '256,192,150000,1,0') {
  return `[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n${timing}\n[HitObjects]\n${objects}`;
}

function generate(scope, text) {
  return scope.buildTaikoBarlinesByMode(text, scope.parseTaikoRedTiming(text),
    scope.parseInheritedTimingPoints(text), 1.4);
}

test('lazer keeps the first coincident timing point including its BPM, meter and omit flag', () => {
  const scope = fixture();
  for (const effects of [0, 8]) {
    const text = beatmap(
      '0,250,4,1,0,80,1,0\n' +
      `1000,250,4,1,0,80,1,${effects}\n1000,-50,4,1,0,80,0,0\n` +
      `1000,500,3,1,0,80,1,${effects === 0 ? 8 : 0}`, '256,192,5000,1,0');
    const timeline = scope.buildBarlineTimelines(text);
    assert.equal(timeline.redLines.length, 3);
    const lazerEvents = timeline.lazer.events;
    assert.equal(lazerEvents.filter(event => event.time === 1000).length, effects === 0 ? 2 : 1);
    assert.equal(lazerEvents.filter(event => event.time === 2000).length, 1);
    assert.ok(lazerEvents.every(event => event.sectionIndex === 0 || event.sectionIndex === 1));
    assert.deepEqual(Array.from(timeline.stable.events, event => event.time),
      Array.from(scope.buildStableBarlineTimeline(timeline.redLines, 5000).events, event => event.time));
    const bars = generate(scope, text);
    assert.equal(bars.lazer.filter(bar => bar.time === 1000).length, effects === 0 ? 2 : 1);
  }
  const close = scope.buildBarlineTimelines(beatmap(
    '0,250,4,1,0,80,1,0\n1000,250,4,1,0,80,1,0\n1000.00000001,500,4,1,0,80,1,0'));
  assert.ok(close.lazer.events.some(event => event.sectionIndex === 1));
  assert.ok(close.lazer.events.some(event => event.sectionIndex === 2));
  const reordered = scope.buildBarlineTimelines(beatmap(
    '0,250,4,1,0,80,1,0\n1000,250,4,1,0,80,1,0\n' +
    '1001,-50,4,1,0,80,0,0\n1000,500,3,1,0,80,1,0'));
  assert.ok(reordered.lazer.events.some(event => event.sectionIndex === 2));
  assert.ok(reordered.lazer.events.every(event => event.sectionIndex !== 1));
  assert.equal(reordered.lazer.events.filter(event => event.time === 2500).length, 1);
});

test('preview preserves stable truncation and lazer fractional times and integer correction', () => {
  const scope = fixture();
  const bars = generate(scope, beatmap('1038,297.029702970297,4,1,0,80,1,0'));
  assert.ok(bars.stable.some(bar => bar.time === 121037));
  assert.ok(bars.lazer.some(bar => bar.time === 121038));
  assert.ok(bars.lazer.some(bar => !Number.isInteger(bar.time)));
  assert.ok(bars.stable.every(bar => Number.isInteger(bar.time)));
  assert.ok(bars.lazer.every(bar => Number.isFinite(bar.vel) && bar.vel > 0));
});

test('preview keeps both lazer events at a red boundary and the stable negative-start duplicate', () => {
  const scope = fixture();
  const boundary = generate(scope, beatmap(
    '992,400,4,1,0,80,1,8\n144992,400,4,1,0,80,1,0'));
  assert.equal(boundary.stable.filter(bar => bar.time === 144992).length, 1);
  assert.equal(boundary.lazer.filter(bar => bar.time === 144992).length, 2);
  assert.ok(boundary.stable.every(bar => bar.time !== 992));
  assert.ok(boundary.lazer.every(bar => bar.time !== 992));
  const negative = generate(scope, beatmap(
    '-221,419.58041958042,4,1,0,40,1,0\n1457,419.58041958042,4,1,0,80,1,0',
    '256,192,408,1,0\n256,192,4000,1,0'));
  assert.equal(negative.stable.filter(bar => bar.time === 1457).length, 2);
  assert.equal(negative.lazer.filter(bar => bar.time === 1457).length, 1);
});

test('preview respects client start positions, negative hit times, meters and final generation range', () => {
  const scope = fixture();
  const positive = generate(scope, beatmap('5000,500,3,1,0,80,1,0', '256,192,7000,1,0'));
  assert.equal(positive.stable[0].time, 500);
  assert.equal(positive.lazer[0].time, 5000);
  assert.equal(positive.stable.at(-1).time, 6500);
  assert.equal(positive.lazer.at(-1).time, 8000);
  const negative = generate(scope, beatmap('-4000,500,4,1,0,80,1,0',
    '256,192,-2000,1,0\n256,192,1000,1,0'));
  assert.equal(negative.stable[0].time, 0);
  assert.equal(negative.lazer[0].time, -2000);
});

test('diff preparation caches both client timelines from a single calculation', () => {
  const scope = fixture();
  const original = scope.buildBarlineTimelines;
  let calls = 0;
  scope.buildBarlineTimelines = text => { calls++; return original(text); };
  const [diff] = scope.prepareElectronPreviewDiffs([{ text: beatmap('0,500,4,1,0,80,1,0') }]);
  assert.equal(calls, 1);
  assert.equal(diff.barlines, diff.barlinesByMode.stable);
  assert.ok(diff.barlinesByMode.lazer.length > diff.barlinesByMode.stable.length);
});

test('game rendering switches cached barlines each frame and retains coincident strokes', () => {
  const scope = fixture();
  const strokes = [];
  const barColor = vm.runInContext('TAIKO_COLORS.barline', scope);
  const ctx = new Proxy({
    measureText: text => ({ width: text.length * 7 }),
    moveTo(x) { this.startX = x; },
    stroke() { if (this.strokeStyle === barColor) strokes.push(this.startX); }
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const canvas = { clientWidth: 1200, clientHeight: 300, getContext: () => ctx };
  const bar = time => ({ time, vel: 0.3, major: false });
  const diff = { name: 'Oni', notes: [{ time: 1000, kind: 'don' }], red: [],
    barlinesByMode: { stable: [bar(1000)], lazer: [bar(1250), bar(1250)] } };
  const draw = mode => {
    strokes.length = 0;
    scope.drawTaikoSpread(canvas, [diff], 1000, { svMode: true, displayMode: mode });
    return [...strokes];
  };
  const stable = draw('stable');
  const lazer = draw('lazer');
  assert.equal(stable.length, 1);
  assert.equal(lazer.length, 2);
  assert.equal(lazer[0], lazer[1]);
  assert.ok(lazer[0] > stable[0]);
  assert.deepEqual(draw('stable'), stable);
  diff.barlines = diff.barlinesByMode.stable;
  delete diff.barlinesByMode;
  assert.deepEqual(draw('lazer'), stable, 'legacy callers keep their barlines');
});

test('NC omit suppresses the first finish in both clients and shifts only lazer by half a beat', () => {
  const scope = fixture();
  for (const meter of [3, 4, 5]) {
    const period = 500 * meter * 4;
    for (const omit of [false, true]) {
      const bars = generate(scope, beatmap(`0,500,${meter},1,0,80,1,${omit ? 8 : 0}`));
      for (const mode of ['stable', 'lazer']) {
        const expected = omit ? [period, period * 2] : [0, period];
        if (omit && mode === 'lazer') expected.forEach((_, i) => { expected[i] += 250; });
        assert.deepEqual(Array.from(bars.ncCymbalsByMode[mode].slice(0, 2), event => event.time), expected);
        if (omit && mode === 'lazer') {
          assert.ok(bars.ncCymbalsByMode.lazer.every(event => !event.hasBarline));
          assert.ok(bars.lazer.every(bar => !bar.major));
        }
      }
    }
  }
});

test('NC red-line reset respects exclusive boundaries, meter changes and repeated beat suppression', () => {
  const scope = fixture();
  const red = (time, beat, meter, omit = false) => ({ time, beatLength: beat, meter, omitFirstBarline: omit });
  const times = (points, mode, end = 17000) => Array.from(
    scope.buildTaikoNcCymbals(points, 0, end, mode), event => event.time);
  for (const mode of ['stable', 'lazer']) {
    assert.deepEqual(times([red(0, 500, 4), red(4000, 400, 3)], mode), [0, 4000, 8800, 13600]);
    assert.deepEqual(times([red(0, 500, 4), red(100, 500, 4)], mode), [0, 8100, 16100],
      'a new red in the same half beat does not retrigger finish');
    assert.deepEqual(times([red(0, 500, 4), red(8000, 500, 4, true)], mode),
      mode === 'stable' ? [0, 16000] : [0, 16250], 'old section does not emit at the new red');
  }
  assert.deepEqual(times([red(0, 500, 4), red(4000, 400, 3, true)], 'stable'), [0, 8800, 13600]);
  assert.deepEqual(times([red(0, 500, 4), red(4000, 400, 3, true)], 'lazer'), [0, 9000, 13800]);
});

test('NC follows the red origin for negative offsets and does not color a stable initial extra bar', () => {
  const scope = fixture();
  const bars = generate(scope, beatmap('-2000,500,4,1,0,80,1,0'));
  for (const mode of ['stable', 'lazer']) {
    assert.equal(bars.ncCymbalsByMode[mode][0].time, 6000);
    assert.equal(bars[mode].find(bar => bar.time === 0).major, false);
  }
  const duplicate = generate(scope, beatmap(
    '-221,419.58041958042,4,1,0,40,1,0\n1457,419.58041958042,4,1,0,80,1,0'));
  const atBoundary = duplicate.stable.filter(bar => bar.time === 1457);
  assert.deepEqual(Array.from(atBoundary, bar => bar.major), [false, true]);
  assert.equal(duplicate.ncCymbalsByMode.stable.find(event => event.time === 1457).hasBarline, true);
});

test('NC matching preserves raw-time precision and SV, while lazer applies its 50ms beat minimum', () => {
  const scope = fixture();
  const bars = generate(scope, beatmap('1038,297.029702970297,4,1,0,80,1,0\n10000,-50,4,1,0,80,0,0'));
  const cymbal = bars.ncCymbalsByMode.stable.find(event => Math.abs(event.time -
    (1038 + 100 * 4 * 297.029702970297)) < 1e-7);
  assert.ok(cymbal.hasBarline);
  assert.ok(bars.stable.some(bar => bar.major && Math.abs(bar.rawTime - cymbal.time) < 1e-7));
  assert.ok(Math.abs(cymbal.vel - 175 * 1.4 * 2 / 297.029702970297) < 1e-12);
  const fast = [{ time: 0, beatLength: 40, meter: 4 }];
  assert.deepEqual(Array.from(scope.buildTaikoNcCymbals(fast, 0, 3000, 'stable'), event => event.time),
    [0, 640, 1280, 1920, 2560]);
  assert.deepEqual(Array.from(scope.buildTaikoNcCymbals(fast, 0, 3000, 'lazer'), event => event.time), [0, 2560]);
});

test('NC markers switch mode in both views, remain visible off the snap grid, and obey the toggle', () => {
  const scope = fixture();
  const [diff] = scope.prepareElectronPreviewDiffs([{ text: beatmap('0,500,4,1,0,80,1,8') }]);
  assert.equal(diff.ncCymbalsByMode.stable[0].time, 8000);
  assert.equal(diff.ncCymbalsByMode.lazer[0].time, 8250);
  const strokes = [];
  const ncColor = vm.runInContext('TAIKO_COLORS.ncBar', scope);
  const ctx = new Proxy({
    measureText: text => ({ width: text.length * 7 }),
    moveTo(x) { this.startX = x; },
    setLineDash(dash) { this.dash = Array.from(dash); },
    stroke() { if (this.strokeStyle === ncColor) strokes.push({ x: this.startX, dash: this.dash || [] }); }
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const canvas = { clientWidth: 1200, clientHeight: 300, getContext: () => ctx };
  for (const svMode of [false, true]) {
    const draw = (displayMode, showNcCymbal = true) => {
      strokes.length = 0;
      ctx.dash = [];
      scope.drawTaikoSpread(canvas, [diff], 8000, { svMode, displayMode, showNcCymbal, snap: 1, pxPerMs: 0.3 });
      return [...strokes];
    };
    const stable = draw('stable');
    const lazer = draw('lazer');
    assert.equal(stable.length, 1);
    assert.equal(lazer.length, 1);
    assert.deepEqual(stable[0].dash, []);
    assert.deepEqual(lazer[0].dash, [4, 3]);
    assert.ok(lazer[0].x > stable[0].x);
    assert.deepEqual(draw('lazer', false), []);
    assert.deepEqual(draw('stable'), stable);
  }
});
