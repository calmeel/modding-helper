const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { loadScripts } = require('../helpers/loadScripts.cjs');

function runtime(lang = 'ja') {
  const scope = vm.createContext({ window: {} });
  loadScripts(scope, [
    'app/i18n.js', 'app/formatters/common.js', 'app/parsers/osuParser.js',
    'checks/spread/difficulty.js', 'checks/spread/scrollTiming.js',
    'checks/spread/restMomentCheck.js', 'checks/kiai/kiaiCompareCheck.js',
    'checks/kiai/kiaiFlashCheck.js', 'checks/tools/bnCompareCheck.js',
    'app/formatters/kiai/flash.js', 'app/formatters/spread/order.js',
    'app/formatters/spread/rest.js', 'app/formatters/tools/bnCompare.js',
    'app/tools/bnCompare/ui.js'
  ]);
  scope.t = key => scope.window.i18n[lang][key] ?? key;
  return scope;
}

test('source timestamps retain Number digits, pad milliseconds and truncate destinations only', () => {
  const scope = runtime();
  for (const [time, display, destination] of [
    [1234.567, '00:01:234.567', '00:01:234'],
    [1000.25, '00:01:000.25', '00:01:000'],
    [0.5, '00:00:000.5', '00:00:000'],
    [1999.9999, '00:01:999.9999', '00:01:999'],
    [59999.9999, '00:59:999.9999', '00:59:999'],
    [1234.567891234, '00:01:234.567891234', '00:01:234'],
    [1e-7, '00:00:000.0000001', '00:00:000'],
    [1.23e-7, '00:00:000.000000123', '00:00:000'],
    [0, '00:00:000', '00:00:000'],
    [1234, '00:01:234', '00:01:234'],
    [-0.5, '-00:00:000.5', '00:00:000'],
    [-1234.567, '-00:01:234.567', '00:00:000'],
    [-60001.25, '-01:00:001.25', '00:00:000'],
    [-1e-7, '-00:00:000.0000001', '00:00:000'],
    [-0, '00:00:000', '00:00:000']
  ]) {
    assert.equal(scope.msToTimestamp(time), display);
    assert.equal(scope.formatTimestampLink(time),
      `<a class="timestamp-link" href="osu://edit/${destination}">${display}</a>`);
  }
});

test('calculated timestamps truncate decimal text and mark only omitted digits', () => {
  const scope = runtime();
  for (const [time, display, destination] of [
    [1234.567891234, '00:01:234.567…', '00:01:234'],
    [1234.5669999999998, '00:01:234.566…', '00:01:234'],
    [1000.25, '00:01:000.25', '00:01:000'],
    [1234.567, '00:01:234.567', '00:01:234'],
    [1234.0001, '00:01:234.000…', '00:01:234'],
    [59999.9999, '00:59:999.999…', '00:59:999'],
    [1e-7, '00:00:000.000…', '00:00:000'],
    [1.005, '00:00:001.005', '00:00:001'],
    [1000, '00:01:000', '00:01:000'],
    [-1234.567891234, '-00:01:234.567…', '00:00:000'],
    [-0.0001, '-00:00:000.000…', '00:00:000']
  ]) assert.equal(scope.formatTimestampLink(time, { calculated: true }),
    `<a class="timestamp-link" href="osu://edit/${destination}">${display}</a>`);
});

test('osu destinations clamp negative times without changing signed display or source values', () => {
  const scope = runtime();
  for (const time of [-60001.25, -1234, -0.5, -0, 0, 1234.567]) {
    const source = { time };
    const before = JSON.stringify(source);
    assert.equal(scope.msToOsuTimestamp(source.time), time < 0 ? '00:00:000' : scope.msToTimestamp(Math.trunc(time)));
    scope.formatTimestampLink(source.time);
    assert.equal(JSON.stringify(source), before);
  }
});

for (const lang of ['ja', 'en']) {
  test(`${lang} BN applied-offset status truncates signed calculations without changing the offset`, () => {
    const scope = runtime(lang);
    scope.document = {
      querySelectorAll: () => [],
      querySelector: () => ({ dataset: { beforeId: 'before' }, querySelector: () => ({ value: 'after' }) })
    };
    for (const [time, expected] of [
      [1.23456789, '+1.234…'], [-1.23456789, '-1.234…'],
      [0.00001, '+0.000…'], [-0.00001, '-0.000…'],
      [0.359, '+0.359'], [1, '+1'], [0, '0']
    ]) {
      const status = {};
      const timing = value => `[TimingPoints]\n${value},500,4,1,0,80,1,0`;
      const state = { bnCompare: {
        beforeDiffs: [{ id: 'before', text: timing(0) }],
        afterDiffs: [{ id: 'after', text: timing(time) }], resultsByPair: []
      } };
      let apply;
      scope.setupBnCompareUi({ state, t: scope.t, bnOffsetStatus: status,
        bnApplyRedOffsetButton: { addEventListener: (_, callback) => { apply = callback; } } });
      apply();
      assert.equal(status.textContent, `${scope.t('bnOffsetApplied')} ${expected} ms`);
      assert.equal(state.bnCompare.offsetMs, time);
    }
  });

  test(`${lang} Rest moment ms labels truncate with ellipses without mutating analysis`, () => {
    const scope = runtime(lang);
    for (const [value, expected] of [
      [333.3333333333333, '333.333…'], [666.6666666666666, '666.666…'],
      [1.3589999999967404, '1.358…'], [1.00001, '1.000…'],
      [1e-7, '0.000…'], [500, '500'], [1.25, '1.25'], [1.359, '1.359']
    ]) assert.equal(scope.formatSpreadRestThresholdMs(value), expected);
    const objects = [1000, ...Array.from({ length: 91 }, (_, i) => 2000 + i * 100), 13000]
      .map(time => `256,192,${time},1,0`).join('\n');
    const text = '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n' +
      '0,333.3333333333333,4,1,0,80,1,0\n[HitObjects]\n' + objects;
    const options = { useMsGap: true, useMsThresholds: true };
    const analysis = scope.analyzeSpreadRestMoments(text, options);
    const before = JSON.stringify(analysis);
    assert.equal(analysis.issuesByCategory.oni.length, 1);
    assert.equal(analysis.issuesByCategory.oni[0].level, 'warn');
    assert.equal(analysis.issuesByCategory.oni[0].minorLimit, 6666.666666666666);
    assert.equal(analysis.issuesByCategory.oni[0].warningLimit, 10666.666666666666);
    const result = { fileName: '[Oni].osu', restMoments: analysis };
    const table = scope.formatSpreadRestThresholdTable([result], scope.t, null, options);
    assert.ok(table.includes('333.333… ms x1'));
    assert.ok(table.includes('666.666… ms x1'));
    assert.ok(table.includes('6666.666… ms'));
    assert.ok(table.includes('10666.666… ms'));
    const html = scope.formatSpreadRestMomentsResult([result], scope.t, null, { '[Oni].osu': 'oni' });
    assert.ok(html.includes('333.333… ms'), html);
    assert.ok(!html.includes('333.333… ms x1'), html);
    assert.ok(html.includes('9002 ms'), html);
    assert.equal(JSON.stringify(analysis), before);
  });

  test(`${lang} high BPM Kiai retains fractional red-line times in display only`, () => {
    const scope = runtime(lang);
    const text = '[TimingPoints]\n0,500,4,1,0,80,1,1\n' +
      '1234.567891234,150,4,1,0,80,1,1\n3000,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,5000,1,0';
    const result = scope.runKiaiFlashCheck(text, 'test.osu');
    const html = scope.formatEpilepsyHighBpmItems(result.bpmIssues);
    assert.ok(html.includes('href="osu://edit/00:01:234">00:01:234.567891234</a>'));
    assert.ok(!html.includes('href="osu://edit/00:01:234.'));
  });

  test(`${lang} rest moment slider tails truncate at three decimals with an ellipsis`, () => {
    const scope = runtime(lang);
    const end = scope.calculateSpreadRestSliderEndTime(
      ['256', '192', '1000', '2', '0', 'L|400:192', '1', '100'],
      1000, [{ time: 0, beatLength: 500 }], [], 1.4);
    const html = scope.formatSpreadRestMomentsResult([{
      fileName: 'test.osu', restMoments: { issuesByCategory: { oni: [{
        start: 1000, end, level: 'warn', breakType: '1/1', beats: 21
      }] } }
    }], scope.t, null, { 'test.osu': 'oni' });
    assert.ok(html.includes('href="osu://edit/00:01:357">00:01:357.285…</a>'));
  });

  test(`${lang} BN fractional offsets use integer links in notes and timing sections`, () => {
    const scope = runtime(lang);
    const text = '[TimingPoints]\n0,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,5000,1,0';
    const changes = scope.compareBnNotes(text, text + '\n256,192,6000,1,0', { offsetMs: 0.25 });
    assert.ok(scope.formatBnNotesResult(changes, scope.t)
      .includes('href="osu://edit/00:05:999">00:05:999.75</a>'));
    const point = { time: 1234.567891234, uninherited: 0, beatLength: -50,
      volume: 80, sampleSet: 1, sampleIndex: 0, effects: 0 };
    for (const html of [
      scope.formatBnTimingLineChanges([{ type: 'added', point }], scope.t),
      scope.formatBnTimingVolumeSections([{ start: 1234.567891234, end: 2000, beforeValue: 80, afterValue: 90 }], scope.t),
      scope.formatBnTimingKiaiSections([{ start: 1234.567891234, end: 2000, beforeValue: false, afterValue: true }], scope.t)
    ]) assert.ok(html.includes('href="osu://edit/00:01:234">00:01:234.567891234</a>'), html);
  });

  test(`${lang} BN offset calculations truncate added notes, timing lines and mismatch boundaries`, () => {
    const scope = runtime(lang);
    const before = '[TimingPoints]\n0,500,4,1,0,80,1,0\n[HitObjects]\n256,192,5000,1,0';
    const after = '[TimingPoints]\n0,500,4,1,0,80,1,0\n2000,250,4,1,0,90,1,1\n' +
      '[HitObjects]\n256,192,5000,1,0\n256,192,6000,1,0';
    const options = { offsetMs: 0.123456789 };
    const notes = scope.compareBnNotes(before, after, options);
    assert.ok(scope.formatBnNotesResult(notes, scope.t)
      .includes('href="osu://edit/00:05:999">00:05:999.876…</a>'));
    const timing = scope.compareBnTimingPoints(before, after, options);
    for (const html of [
      scope.formatBnTimingLineChanges(timing.lineChanges, scope.t),
      scope.formatBnTimingVolumeSections(timing.volumeSections, scope.t),
      scope.formatBnTimingKiaiSections(timing.kiaiSections, scope.t)
    ]) assert.ok(html.includes('href="osu://edit/00:01:999">00:01:999.876…</a>'), html);
  });
}
