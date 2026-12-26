const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function fixture() {
  const scope = vm.createContext({ getDifficultyNameText: name => name });
  for (const file of ['app/formatters/common.js', 'checks/kiai/kiaiCompareCheck.js', 'app/charts/kiaiCompareChart.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
  }
  vm.runInContext('kiaiCompareChartState.t = key => key', scope);
  const results = [
    { fileName: 'a.osu', endTime: 1000, intervals: [
      { start: 0, end: 250 }, { start: 600, end: 800 }
    ] },
    { fileName: 'b.osu', endTime: 1000, intervals: [{ start: 250, end: 500 }] }
  ];
  const { mismatchSections } = scope.compareKiaiResults(results);
  return { scope, results, mismatchSections };
}

test('adjacent mismatches with different difficulty states draw as one translucent band', () => {
  const { scope, results, mismatchSections } = fixture();
  assert.equal(mismatchSections.length, 3);
  assert.notDeepEqual(mismatchSections[0].states, mismatchSections[1].states);
  const original = JSON.stringify(mismatchSections);

  for (const [viewStart, viewEnd] of [[100, 700], [300, 650]]) {
    const bands = [];
    const ctx = {
      fillRect(...rect) {
        if (this.fillStyle === 'rgba(255, 107, 107, 0.72)') bands.push(rect);
      },
      measureText: () => ({ width: 10 }),
      fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}
    };
    const xForTime = time => 110.25 + (time - viewStart) * 0.7337;
    scope.drawKiaiCompareRows(ctx, results, mismatchSections,
      { left: 110.25, right: 600, top: 14, width: 489.75, rowHeight: 34 },
      viewStart, viewEnd, xForTime, true);
    assert.deepEqual(bands, [
      [xForTime(viewStart), 19, xForTime(500) - xForTime(viewStart), 24],
      [xForTime(600), 19, xForTime(viewEnd) - xForTime(600), 24]
    ]);
  }
  assert.equal(JSON.stringify(mismatchSections), original, 'comparison states stay intact');
});

test('drawing intervals preserve genuine gaps, including a one millisecond gap', () => {
  const { scope } = fixture();
  const sections = [
    { start: 0, end: 100 }, { start: 100, end: 200 }, { start: 201, end: 300 }
  ];
  assert.deepEqual(JSON.parse(JSON.stringify(scope.getKiaiCompareDrawingIntervals(sections))), [
    { start: 0, end: 200 }, { start: 201, end: 300 }
  ]);
  assert.equal(scope.getKiaiCompareDrawingIntervals([]).length, 0);
});

test('unfinished Kiai and its mismatch fill to the right edge at every zoom level', () => {
  const { scope } = fixture();
  const results = [
    { fileName: 'open.osu', endTime: 10000, displayEndTime: 12000, intervals: [{ start: 1000, end: null }] },
    { fileName: 'closed.osu', endTime: 10000, displayEndTime: 12000, intervals: [{ start: 1000, end: 10000 }] }
  ];
  const compared = scope.compareKiaiResults(results);
  for (const [viewStart, viewEnd] of [[0, 12000], [10500, 11500]]) {
    const bands = [], kiais = [];
    const ctx = {
      fillRect(...rect) {
        if (this.fillStyle === 'rgba(255, 107, 107, 0.72)') bands.push(rect);
        if (this.fillStyle === 'rgba(255, 216, 107, 0.78)') kiais.push(rect);
      },
      measureText: () => ({ width: 10 }),
      fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}
    };
    const xForTime = time => (time - viewStart) / (viewEnd - viewStart) * 600;
    scope.drawKiaiCompareRows(ctx, results, compared.mismatchSections,
      { left: 0, right: 600, top: 0, width: 600, rowHeight: 34 },
      viewStart, viewEnd, xForTime, true);
    assert.deepEqual(bands, [[xForTime(Math.max(viewStart, 10000)), 5,
      600 - xForTime(Math.max(viewStart, 10000)), 24]]);
    assert.equal(kiais[0][0] + kiais[0][2], 600);
    assert.equal(kiais.length, viewStart >= 10000 ? 1 : 2);
    for (const rect of [...bands, ...kiais]) assert.ok(rect.every(Number.isFinite));
  }
});

test('adjacent mismatch bands retain an open end when difficulty states change', () => {
  const { scope } = fixture();
  const sections = [{ start: 1000, end: 2000 }, { start: 2000, end: null }];
  const merged = scope.getKiaiCompareDrawingIntervals(sections);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].start, 1000);
  assert.equal(merged[0].end, null);
  assert.equal(sections[0].end, 2000);
});

test('tooltip reports ongoing ON and mismatch states after the last note', () => {
  const { scope } = fixture();
  const results = [
    { fileName: 'open.osu', endTime: 10000, intervals: [{ start: 1000, end: null }] },
    { fileName: 'closed.osu', endTime: 10000, intervals: [{ start: 1000, end: 10000 }] }
  ];
  const tooltip = { hidden: true, style: {}, getBoundingClientRect: () => ({ width: 100, height: 50 }) };
  scope.msToTimestamp = time => String(time);
  scope.testDom = {
    kiaiCompareChartTooltip: tooltip,
    kiaiCompareChartWrap: { getBoundingClientRect: () => ({ width: 600, height: 400 }) },
    kiaiCompareChart: { _kiaiCompareResults: results,
      _kiaiCompareMismatchSections: scope.compareKiaiResults(results).mismatchSections }
  };
  vm.runInContext('kiaiCompareChartState.dom = testDom', scope);
  scope.showKiaiCompareTooltip({ x: 20, y: 20 }, 11000);
  assert.equal(tooltip.hidden, false);
  assert.match(tooltip.textContent, /kiaiCompareGraphMismatch: kiaiCompareGraphMismatchYes/);
  assert.match(tooltip.textContent, /open.osu: kiaiCompareGraphKiaiOn/);
  assert.match(tooltip.textContent, /closed.osu: kiaiCompareGraphKiaiOff/);
});
