const { unwrapTextTables } = require("../helpers/textTables.cjs");
const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { loadScripts } = require('../helpers/loadScripts.cjs');

function runtime(lang = 'ja') {
  const scope = vm.createContext({ window: {} });
  loadScripts(scope, [
    'app/i18n.js', 'app/formatters/common.js', 'app/parsers/osuParser.js',
    'checks/spread/difficulty.js', 'checks/spread/scrollTiming.js',
    'checks/sv/barlineTiming.js', 'checks/sv/barlineCheck.js',
    'app/formatters/sv/barline.js', 'app/formatters/sv/unappliedSv.js', 'app/issues/tabs.js'
  ]);
  scope.t = key => vm.runInContext(`i18n.${lang}`, scope)[key] ?? key;
  return scope;
}

function beatmap(time, fraction) {
  return `[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n` +
    `0,500,4,1,0,80,1,0\n` +
    `${time - 1000},${(1000 + fraction) / 4},4,1,0,80,1,0\n` +
    `${time + 1},500,4,1,0,80,1,0\n` +
    `[HitObjects]\n256,192,${time + 10},1,0`;
}

test('negative barline timestamps preserve signs and fractional details while zero remains zero', () => {
  const scope = runtime();
  assert.equal(scope.formatBarlineTimestampLink(-10, scope.t), '<a class="timestamp-link" href="osu://edit/00:00:000">-00:00:010</a>');
  assert.equal(scope.formatBarlineTimestampLink(-60001.25, scope.t), '<a class="timestamp-link" href="osu://edit/00:00:000">-01:00:001.25</a>');
  assert.equal(scope.formatBarlineTimestampLink(-0.5, scope.t), '<a class="timestamp-link" href="osu://edit/00:00:000">-00:00:000.5</a>');
  assert.match(scope.formatBarlineTimestampLink(0, scope.t), />00:00:000<\/a>$/);
  assert.equal(scope.formatBarlineTimestampLink(1000.25, scope.t),
    '<a class="timestamp-link" href="osu://edit/00:01:000">00:01:000.25</a>');
  assert.equal(scope.formatBarlineTimestampLink(-60001.23456789, scope.t), '<a class="timestamp-link" href="osu://edit/00:00:000">-01:00:001.23456789</a>');
  assert.equal(scope.formatBarlineTimestampLink(-60001.23456789, scope.t, { calculated: true }),
    '<a class="timestamp-link" href="osu://edit/00:00:000">-01:00:001.234…</a>');
});

for (const lang of ['ja', 'en']) {
  test(`${lang} unapplied SV offsets truncate at three decimals and mark only omitted digits`, () => {
    const scope = runtime(lang);
    for (const targetType of ['note', 'barline']) {
      for (const [offset, expected] of [
        [1, '1'], [1.25, '1.25'], [1.359, '1.359'],
        [1.3599, '1.359…'], [1.3589999999967404, '1.358…'],
        [1.00001, '1.000…'], [4.9999, '4.999…']
      ]) {
        const html = scope.formatUnappliedSvIssueLine({
          targetType, targetTime: 1000, greenTime: 1000 + offset, offset,
          targetGreenLine: { beatLength: -100 }, greenLine: { beatLength: -50 }
        }, scope.t);
        assert.ok(html.includes(`(+${expected} ms)`), html);
      }
    }
  });

  test(`${lang} double-barline gaps truncate at three decimals and mark only omitted digits`, () => {
    const scope = runtime(lang);
    for (const [gap, expected] of [
      [0.359, '0.359'], [0.3599, '0.359…'],
      [0.35899999999674037, '0.358…'], [0.00001, '0.000…'],
      [1, '1'], [1.25, '1.25'], [5, '5']
    ]) {
      const row = doubleBarlineLines(scope, { doubleBarlines: [{
        barlineTime: 0, redLineTime: gap, clients: ['lazer'], level: 'error'
      }] }, scope.t)[0];
      assert.ok(row.endsWith(scope.t('barlineCloseMultiple').replace('{gap}', expected) + '</span>'), row);
    }
    assert.equal(scope.formatBarlineGap(1e-7, scope.t), '0.000…');
    assert.equal(scope.formatBarlineGap(NaN, scope.t), scope.t('resultCalculationError'));
  });

  test(`${lang} double barlines distinguish calculated positions from fractional red-line timestamps`, () => {
    const scope = runtime(lang);
    const result = scope.runBarlineCheck(
      '[TimingPoints]\n0.123456789,250,4,1,0,80,1,0\n' +
      '1000.654321987,500,4,1,0,80,1,0\n[HitObjects]\n256,192,3000,1,0', 'test.osu');
    const issue = result.doubleBarlines.find(item => item.clients.includes('lazer'));
    assert.equal(issue.barlineTimeCalculated, true);
    assert.equal(issue.redLineTimeCalculated, false);
    const row = doubleBarlineLines(scope, { doubleBarlines: [issue] }, scope.t)[0];
    assert.ok(row.includes('href="osu://edit/00:01:000">00:01:000.123…</a>'));
    assert.ok(row.includes('href="osu://edit/00:01:000">00:01:000.654321987</a>'));
    assert.equal(scope.formatBarlineTimestampLink(1000.654321987, scope.t),
      '<a class="timestamp-link" href="osu://edit/00:01:000">00:01:000.654321987</a>');
  });

  test(`${lang} remaining barline sections and unapplied SV share fractional timestamp display`, () => {
    const scope = runtime(lang);
    for (const [time, expected] of [
      [1234.567, '<a class="timestamp-link" href="osu://edit/00:01:234">00:01:234.567</a>'],
      [-0.5, '<a class="timestamp-link" href="osu://edit/00:00:000">-00:00:000.5</a>'],
      [1000, '<a class="timestamp-link" href="osu://edit/00:01:000">00:01:000</a>']
    ]) {
      const warning = scope.formatBarlineNegativeStartWarningLines({
        negativeStartBarlineWarnings: [{ nextRedLineTime: time,
          stableLazerMessageKey: 'barlineNegativeStartStableDoubleLazerSingle' }]
      }, scope.t)[0];
      const detached = { barlineTime: time, noteTime: 1235,
        barlineSpeed: 100, noteSpeed: 110, delta: 10 };
      const unapplied = scope.formatUnappliedSvIssueLine({
        targetType: 'barline', targetTime: time, greenTime: 1235, offset: 1
      }, scope.t);
      for (const html of [warning, unapplied,
        ...scope.formatBarlineNoteBarlineSeparationLines({ detachedBarlines: [detached] }, scope.t),
        ...scope.formatBarlineNoteBarlineSeparationLines({ intentionalDetachedBarlines: [detached] }, scope.t)
      ]) {
        assert.ok(html.includes(expected), html);
        assert.ok(!html.includes('href="osu://edit/-'));
        assert.ok(!html.includes('(+0.567 ms)'));
      }
    }
  });

  test(`${lang} double-barline timestamps combine fractional display and preserve integer destinations`, () => {
    const scope = runtime(lang);
    for (const [barlineTime, redLineTime, expectedStart, expectedEnd] of [
      [1234.567, 1235.25,
        '<a class="timestamp-link" href="osu://edit/00:01:234">00:01:234.567</a>',
        '<a class="timestamp-link" href="osu://edit/00:01:235">00:01:235.25</a>'],
      [59999.9999, 60001,
        '<a class="timestamp-link" href="osu://edit/00:59:999">00:59:999.999…</a>',
        '<a class="timestamp-link" href="osu://edit/01:00:001">01:00:001</a>'],
      [-60001.25, -60000,
        '<a class="timestamp-link" href="osu://edit/00:00:000">-01:00:001.25</a>',
        '<a class="timestamp-link" href="osu://edit/00:00:000">-01:00:000</a>'],
      [-0.5, 0,
        '<a class="timestamp-link" href="osu://edit/00:00:000">-00:00:000.5</a>',
        '<a class="timestamp-link" href="osu://edit/00:00:000">00:00:000</a>']
    ]) {
      const row = doubleBarlineLines(scope, {
        doubleBarlines: [{ barlineTime, redLineTime, clients: ['lazer'], level: 'error' }]
      }, scope.t)[0];
      assert.ok(row.includes(`${expectedStart} -> ${expectedEnd}`), row);
      assert.ok(!row.includes('(+'));
      assert.ok(!row.includes('href="osu://edit/-'));
    }
    const sameTimeRow = doubleBarlineLines(scope, {
      doubleBarlines: [{ barlineTime: 1234.567, redLineTime: 1234.567 }]
    }, scope.t)[0];
    assert.ok(sameTimeRow.includes('href="osu://edit/00:01:234">00:01:234.567</a>'));
    assert.ok(!sameTimeRow.includes(' -> '));
  });

  test(`${lang} hidden common pairs promote individual reasons without duplicate display rows`, () => {
    const scope = runtime(lang);
    const text = '[TimingPoints]\n-1999.8,1500,4,1,0,80,1,0\n' +
      '1000,750,4,1,0,80,1,0\n4000.00000001,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,10000,1,0';
    const timeline = scope.buildBarlineTimelines(text);
    const candidates = scope.detectClientDoubleBarlines(timeline.stable.events, 'stable', timeline.redLines);
    assert.equal(candidates.length, 3);
    assert.equal(new Set(candidates.map(issue => issue.sourceKey)).size, 3);
    assert.ok(candidates.some(issue => issue.sourceKey === '1:1|2:0'));
    const result = scope.runBarlineCheck(text, 'hidden-common-pair.osu');
    assert.equal(result.doubleBarlines.length, 2);
    const [stable, lazer] = result.doubleBarlines;
    assert.equal(stable.clients.join(), 'stable');
    assert.equal(lazer.clients.join(), 'lazer');
    assert.equal(stable.reason, 'stable-initial-overshoot');
    assert.equal(lazer.reason, 'lazer-boundary');
    assert.equal(stable.count, 3);
    assert.equal(lazer.count, 2);
    assert.ok(stable.sourceKeys.includes('1:1|2:0'));
    assert.ok(lazer.sourceKeys.includes('1:1|2:0'));
    assert.ok(result.doubleBarlines.every(issue => issue.level === 'error' && issue.occursInBothClients));
    const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
    assert.equal(rows.length, 2);
    assert.ok(rows.every(row => row.startsWith('<span class="result-error">')));
    const bugNote = scope.t('barlineNegativeStartDoubleMessage').replace('{message}', '');
    assert.ok(rows[0].includes(bugNote));
    assert.ok(!rows[1].includes(bugNote));
    for (const [index, row] of rows.entries()) {
      const message = scope.t('barlineExactOverlapMessage').replace('{message}',
        scope.t('barlineSameTimeMultiple').replace('{count}', index === 0 ? '3' : '2').replace(/[。.]$/, ''));
      assert.ok(row.includes(message.replace(/[。.]$/, '')));
    }
    assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    assert.ok(!scope.formatMultipleBarlineResults([result], scope.t).includes(scope.t('barlineSingleClientNotice')));
  });

  test(`${lang} shared scope does not spread to a different interval or count`, () => {
    const scope = runtime(lang);
    const result = scope.runBarlineCheck(
      '[TimingPoints]\n-2000.2,1500,4,1,0,80,1,0\n' +
      '1000,749.9999999999999,4,1,0,80,1,0\n4000,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,10000,1,0', 'distinct-interval.osu');
    assert.equal(result.doubleBarlines.length, 3);
    const [onlyStable, sharedStable, sharedLazer] = result.doubleBarlines;
    assert.equal(onlyStable.barlineTime, 3999);
    assert.equal(onlyStable.redLineTime, 3999);
    assert.equal(onlyStable.count, 2);
    assert.equal(onlyStable.level, 'warn');
    assert.equal(onlyStable.occursInBothClients, false);
    assert.equal(sharedStable.count, 3);
    assert.equal(sharedStable.redLineTime, 4000);
    assert.equal(sharedStable.reason, 'stable-initial-overshoot');
    assert.equal(sharedLazer.reason, 'lazer-boundary');
    assert.ok([sharedStable, sharedLazer].every(issue => issue.level === 'error' && issue.occursInBothClients));
    assert.ok(scope.formatMultipleBarlineResults([result], scope.t).includes(scope.t('barlineSingleClientNotice')));
  });

  test(`${lang} different simultaneous barline counts keep two red client rows without duplicate lazer output`, () => {
    const scope = runtime(lang);
    for (const stableCount of [2, 3]) {
      // Test merging independently of the clients' timing-point decoding rules.
      const redLines = Array.from({ length: stableCount + 1 }, (_, index) =>
        ({ time: index === 0 ? 0 : 1000, beatLength: 250, meter: 4 }));
      const events = Array.from({ length: stableCount + 1 }, (_, sectionIndex) =>
        ({ time: 1000, rawTime: 1000, sectionIndex }));
      const issues = [
        ...scope.detectClientDoubleBarlines(events.slice(0, stableCount), 'stable', redLines),
        ...scope.detectClientDoubleBarlines(events, 'lazer', redLines),
        scope.createDoubleBarlineIssue(events[1], events[2], events, 'lazer', redLines)
      ].map(issue => ({ ...issue, reason: 'manual', level: 'error' }));
      const result = { fileName: 'different-counts.osu',
        doubleBarlines: scope.mergeDoubleBarlineClientIssues(issues) };
      assert.equal(result.doubleBarlines.length, 2);
      for (const [index, issue] of result.doubleBarlines.entries()) {
        const client = index === 0 ? 'stable' : 'lazer';
        const count = stableCount + index;
        assert.equal(issue.clients.join(), client);
        assert.equal(issue.count, count);
        assert.equal(issue.clientCounts[client], count);
        assert.equal(Object.keys(issue.clientCounts).length, 1);
        assert.equal(issue.barlineTime, 1000);
        assert.equal(issue.redLineTime, 1000);
        assert.equal(issue.reason, 'shared-generation');
        assert.equal(issue.occursInBothClients, true);
        assert.equal(issue.level, 'error');
      }
      const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
      assert.equal(rows.length, 2);
      assert.equal(rows.filter(row => row.includes('[osu!lazer]')).length, 1);
      for (const [index, row] of rows.entries()) {
        const expected = scope.t('barlineExactOverlapMessage').replace('{message}',
          scope.t('barlineSameTimeMultiple').replace('{count}', String(stableCount + index)).replace(/[。.]$/, ''));
        assert.ok(row.endsWith(`${expected}</span>`));
        assert.match(row, /^<span class="result-error">/);
      }
      assert.equal(scope.getBarlineIssueLevel([result]), 'error');
      assert.ok(!scope.formatMultipleBarlineResults([result], scope.t).includes(scope.t('barlineSingleClientNotice')));
    }
  });

  test(`${lang} coincident red timing points leave stable intact and generate only two lazer barlines`, () => {
    const scope = runtime(lang);
    for (const stableCount of [2, 3]) {
      const repeatedRedLines = Array.from({ length: stableCount }, (_, index) =>
        `1000,${index % 2 === 0 ? 250 : 500},4,1,0,80,1,0`).join('\n');
      const text = `[TimingPoints]\n0,250,4,1,0,80,1,0\n${repeatedRedLines}\n` +
        '[HitObjects]\n256,192,5000,1,0';
      const timeline = scope.buildBarlineTimelines(text);
      assert.equal(timeline.stable.events.filter(event => event.time === 1000).length, stableCount);
      assert.equal(timeline.lazer.events.filter(event => event.time === 1000).length, 2);
      assert.ok(timeline.lazer.events.every(event => event.sectionIndex <= 1));
      const result = scope.runBarlineCheck(text, 'coincident-reds.osu');
      assert.equal(result.doubleBarlines.length, 2);
      const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
      assert.equal(rows.filter(row => row.includes('[osu!lazer]')).length, 1);
      for (const [index, row] of rows.entries()) {
        const count = index === 0 ? stableCount : 2;
        assert.equal(result.doubleBarlines[index].clients.join(), index === 0 ? 'stable' : 'lazer');
        assert.equal(result.doubleBarlines[index].count, count);
        const message = scope.t('barlineExactOverlapMessage').replace('{message}',
          scope.t('barlineSameTimeMultiple').replace('{count}', String(count)).replace(/[。.]$/, ''));
        assert.ok(row.endsWith(`${message}</span>`));
      }
    }
  });

  test(`${lang} exact overlap is annotated on both clients regardless of shared scope`, () => {
    const scope = runtime(lang);
    const note = scope.t('barlineExactOverlapMessage').replace('{message}', '').replace(/[。.]$/, '');
    const expectedMessage = scope.t('barlineExactOverlapMessage').replace('{message}',
      scope.t('barlineSameTimeMultiple').replace('{count}', '2').replace(/[。.]$/, ''));
    for (const [timing, expectedRows, annotatedRows] of [
      ['0,499.999999995,4,1,0,80,1,0\n199999.999999,500,4,1,0,80,1,0', 1, 1],
      ['0,249.875,4,1,0,80,1,0\n999.75,500,4,1,0,80,1,0', 2, 1],
      ['-1000,500,4,1,0,80,1,0\n1000,500,4,1,0,80,1,0', 2, 2],
      ['0,500,4,1,0,80,1,0\n2000,500,4,1,0,80,1,0', 1, 1],
      ['0,249.875,4,1,0,80,1,0\n1000.75,500,4,1,0,80,1,0', 2, 0]
    ]) {
      const result = scope.runBarlineCheck(
        `[TimingPoints]\n${timing}\n[HitObjects]\n256,192,210000,1,0`, 'overlap.osu');
      const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
      assert.equal(rows.length, expectedRows);
      assert.equal(rows.filter(row => row.includes(note)).length, annotatedRows);
      for (const [index, row] of rows.entries()) {
        const issue = result.doubleBarlines[index];
        if (row.includes(note)) {
          assert.equal(issue.gap, 0);
          assert.ok(row.includes(expectedMessage.replace(/[。.]$/, '')));
          assert.ok(row.startsWith(`<span class="result-${issue.level}">`));
        }
      }
    }
  });

  test(`${lang} different reasons at the same time keep separate red rows and stable annotations`, () => {
    const scope = runtime(lang);
    const result = scope.runBarlineCheck(
      '[TimingPoints]\n-1000,500,4,1,0,80,1,0\n1000,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,5000,1,0', 'different-reasons.osu');
    assert.equal(result.doubleBarlines.length, 2);
    const [stable, lazer] = result.doubleBarlines;
    assert.equal(stable.clients.join(), 'stable');
    assert.equal(lazer.clients.join(), 'lazer');
    assert.equal(stable.reason, 'stable-initial-overshoot');
    assert.equal(lazer.reason, 'lazer-boundary');
    for (const issue of [stable, lazer]) {
      assert.equal(issue.barlineTime, 1000);
      assert.equal(issue.redLineTime, 1000);
      assert.equal(issue.occursInBothClients, true);
      assert.equal(issue.level, 'error');
    }
    const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
    const bugAnnotation = scope.t('barlineNegativeStartDoubleMessage').replace('{message}', '');
    const overlapAnnotation = scope.t('barlineExactOverlapMessage').replace('{message}', '').replace(/[。.]$/, '');
    assert.ok(rows[0].includes(bugAnnotation));
    assert.ok(rows[0].includes(overlapAnnotation));
    assert.ok(!rows[1].includes(bugAnnotation));
    assert.ok(rows[1].includes(overlapAnnotation));
    assert.ok(rows.every(row => row.startsWith('<span class="result-error">')));
    assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    assert.ok(!scope.formatMultipleBarlineResults([result], scope.t).includes(scope.t('barlineSingleClientNotice')));
  });

  test(`${lang} Hyouryuu Hyourei pairs share a reason and retain each client's times`, () => {
    const scope = runtime(lang);
    const result = scope.runBarlineCheck(
      '[TimingPoints]\n-16,243.90243902439,4,1,0,5,1,0\n' +
      '132667,254.237288135593,4,1,0,80,1,0\n133684,265.486725663717,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,140000,1,0', '[test].osu');
    assert.equal(result.doubleBarlines.length, 4);
    for (const [index, issue] of result.doubleBarlines.entries()) {
      assert.equal(issue.clients.join(), index % 2 === 0 ? 'stable' : 'lazer');
      assert.equal(issue.reason, 'shared-generation');
      assert.equal(issue.level, 'error');
      assert.equal(issue.occursInBothClients, true);
    }
    assert.equal(result.doubleBarlines[0].gap, 1);
    assert.ok(Math.abs(result.doubleBarlines[1].gap - 0.07317073171725497) < 1e-7);
    assert.equal(result.doubleBarlines[2].gap, 1);
    assert.ok(Math.abs(result.doubleBarlines[3].gap - 0.05084745763451792) < 1e-7);
    const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
    assert.equal(rows.length, 4);
    assert.ok(rows.every(row => row.startsWith('<span class="result-error">')));
    assert.ok(rows[1].includes('href="osu://edit/02:12:666">02:12:666.926…</a>'));
    assert.ok(rows[3].includes('href="osu://edit/02:13:683">02:13:683.949…</a>'));
  });

  test(`${lang} other stable-only and lazer-only cases use red rows and error tab indicators`, () => {
    const scope = runtime(lang);
    for (const [client, timing, start, end] of [
      ['stable', '-4000,500,4,1,0,80,1,0\n-1000,500,4,1,0,80,1,8\n1001,500,4,1,0,80,1,0', 1000, 1001],
      ['stable', '0,500,4,1,0,80,1,0\n1000,0.0001,1,1,0,80,1,0\n1001,500,4,1,0,80,1,0', 1000, 1001],
      ['lazer', '0,250,4,1,0,80,1,0\n1000,250,4,1,0,80,1,8\n1001,250,4,1,0,80,1,0\n1002,250,4,1,0,80,1,0', 1000, 1002]
    ]) {
      const result = scope.runBarlineCheck(
        `[TimingPoints]\n${timing}\n[HitObjects]\n256,192,5000,1,0`, 'other.osu');
      const issue = result.doubleBarlines.find(item => item.clients.join() === client &&
        item.barlineTime === start && item.redLineTime === end);
      assert.ok(issue);
      assert.equal(issue.reason, 'manual');
      assert.equal(issue.level, 'error');
      assert.equal(issue.occursInBothClients, false);
      const singleResult = { doubleBarlines: [issue] };
      assert.equal(scope.getBarlineIssueLevel([singleResult]), 'error');
      const row = doubleBarlineLines(scope, singleResult, scope.t)[0];
      assert.match(row, /^<span class="result-error">/);
      assert.ok(row.endsWith(scope.t('barlineCloseMultiple').replace('{gap}', String(end - start)) + '</span>'));
      assert.ok(!row.includes('px/s'));
    }
  });
}

test('stable-only fractional boundary duplicates become errors', () => {
  const scope = runtime();
  const result = scope.runBarlineCheck(
    '[TimingPoints]\n0,499.999999995,4,1,0,80,1,0\n199999.999999,500,4,1,0,80,1,0\n' +
    '[HitObjects]\n256,192,210000,1,0', 'fractional.osu');
  assert.equal(result.doubleBarlines.length, 1);
  const issue = result.doubleBarlines[0];
  assert.equal(issue.clients.join(), 'stable');
  assert.equal(issue.barlineTime, 199999);
  assert.equal(issue.gap, 0);
  assert.equal(issue.reason, 'stable-fractional-boundary');
  assert.equal(issue.level, 'error');
  assert.match(doubleBarlineLines(scope, result, scope.t)[0], /class="result-error"/);
});

test('multiple omit boundaries compare speeds and a non-omit boundary interrupts the classification', () => {
  const scope = runtime();
  for (const [middleOmit, finalBeat, expectedReason, expectedLevel] of [
    [8, 250, 'omit-boundary', 'warn'],
    [8, 200, 'omit-boundary', 'error'],
    [0, 250, 'manual', 'error']
  ]) {
    const result = scope.runBarlineCheck(
      '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n0,250,4,1,0,80,1,0\n' +
      `1000,250,4,1,0,80,1,8\n1001,250,4,1,0,80,1,${middleOmit}\n` +
      `1002,${finalBeat},4,1,0,80,1,0\n[HitObjects]\n256,192,3000,1,0`, 'omit-chain.osu');
    const issue = result.doubleBarlines.find(item => item.clients.join() === 'lazer' &&
      item.barlineTime === 1000 && item.redLineTime === 1002);
    assert.ok(issue);
    assert.equal(issue.reason, expectedReason);
    assert.equal(issue.level, expectedLevel);
    if (expectedReason === 'omit-boundary') {
      assert.ok(Math.abs(issue.firstBarlineSpeed - 980) < 1e-6);
      assert.ok(Math.abs(issue.secondBarlineSpeed - (finalBeat === 250 ? 980 : 1225)) < 1e-6);
      assert.equal(doubleBarlineLines(scope, { doubleBarlines: [issue] }, scope.t)[0].split(' | ').length, 5);
    }
  }
});

test('lazer classifications and speeds ignore discarded coincident timing points', () => {
  const scope = runtime();
  for (const beat of [250, 200]) {
    const result = scope.runBarlineCheck(
      '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n0,250,4,1,0,80,1,0\n' +
      '1000,250,4,1,0,80,1,8\n1000,500,4,1,0,80,1,0\n' +
      `1001,${beat},4,1,0,80,1,0\n[HitObjects]\n256,192,5000,1,0`, 'discarded-omit.osu');
    const lazer = result.doubleBarlines.find(issue => issue.clients.join() === 'lazer');
    assert.ok(lazer);
    assert.equal(lazer.reason, 'omit-boundary');
    assert.equal(lazer.level, beat === 250 ? 'warn' : 'error');
    assert.ok(Math.abs(lazer.firstBarlineSpeed - 980) < 1e-6);
    assert.ok(Math.abs(lazer.secondBarlineSpeed - (beat === 250 ? 980 : 1225)) < 1e-6);
    assert.equal(lazer.sourceKey, '0:1|3:0');
  }
  const boundaryResult = scope.runBarlineCheck(
    '[TimingPoints]\n0,250,4,1,0,80,1,0\n1000,250,4,1,0,80,1,0\n' +
    '1000,500,4,1,0,80,1,0\n2000,250,4,1,0,80,1,0\n' +
    '[HitObjects]\n256,192,5000,1,0', 'discarded-boundary.osu');
  const boundary = boundaryResult.doubleBarlines.find(issue =>
    issue.clients.join() === 'lazer' && issue.barlineTime === 2000);
  assert.equal(boundary.reason, 'lazer-boundary');
  assert.equal(boundary.sectionIndices.join(), '1,3');
});

for (const lang of ['ja', 'en']) {
  test(`${lang} corresponding fractional double barlines keep both details and mark both rows as errors`, () => {
    const scope = runtime(lang);
    for (const [time, fraction, gapText] of [
      [61207, 0.641, '0.358…'], [63600, 0.641, '0.358…'], [64968, 0.521, '0.478…'],
      [67361, 0.521, '0.479…'], [69925, 0.462, '0.538…'], [146335, 0.581, '0.418…']
    ]) {
      const result = scope.runBarlineCheck(beatmap(time, fraction), '[Transcendence].osu');
      const issues = result.doubleBarlines;
      assert.equal(issues.length, 2);
      assert.equal(issues[0].clients.join(), 'stable');
      assert.equal(issues[1].clients.join(), 'lazer');
      assert.ok(issues.every(issue => issue.occursInBothClients));
      assert.equal(issues[0].barlineTime, time);
      assert.ok(Math.abs(issues[1].barlineTime - time - fraction) < 1e-7);
      assert.equal(issues[0].gap, 1);
      assert.ok(Math.abs(issues[1].gap - (1 - fraction)) < 1e-7);
      const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
      assert.equal(rows.length, 2);
      for (const row of rows) assert.match(row, /class="result-error"/);
      assert.match(rows[0], /osu!stable/);
      assert.match(rows[1], /osu!lazer/);
      const timestamp = scope.msToTimestamp(time);
      assert.ok(rows[1].includes(`href="osu://edit/${timestamp}">${timestamp}.${fraction.toFixed(3).split('.')[1]}</a>`));
      assert.ok(rows[1].includes(`${gapText} ms`));
      assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    }
  });
}

test('exactly matching double barlines retain the combined row', () => {
  const scope = runtime();
  const result = scope.runBarlineCheck(beatmap(61207, 0), 'test.osu');
  assert.equal(result.doubleBarlines.length, 1);
  assert.equal(result.doubleBarlines[0].clients.join(), 'stable,lazer');
  assert.equal(result.doubleBarlines[0].reason, 'shared-generation');
  assert.equal(result.doubleBarlines[0].occursInBothClients, true);
  assert.match(doubleBarlineLines(scope, result, scope.t)[0], /class="result-error"/);
  assert.equal(scope.getBarlineIssueLevel([result]), 'error');
});

test('one-client and unrelated nearby pairs do not become errors', () => {
  const scope = runtime();
  const section = (time, beatLength = 1000) => ({ time, beatLength, meter: 1 });
  const redLines = [section(0), section(1001), section(1001.2)];
  const event = (time, sectionIndex) => ({ time, rawTime: time, sectionIndex });
  const stable = scope.detectClientDoubleBarlines(
    [event(1000, 0), event(1001, 1)], 'stable', redLines);
  const lazer = scope.detectClientDoubleBarlines(
    [event(1000.2, 0), event(1001.2, 2)], 'lazer', redLines);
  for (const issues of [stable, lazer, [...stable, ...lazer]]) {
    const result = { doubleBarlines: scope.mergeDoubleBarlineClientIssues(issues) };
    for (const row of doubleBarlineLines(scope, result, scope.t)) {
      assert.doesNotMatch(row, /result-error|result-warn/);
    }
    assert.equal(scope.getBarlineIssueLevel([result]), 'none');
  }
});

test('identical displayed times and reasons do not merge unrelated generation sources', () => {
  const scope = runtime();
  const redLines = Array.from({ length: 4 }, () => ({ time: 1000, beatLength: 500, meter: 4 }));
  const events = [0, 1, 2, 3].map(sectionIndex => ({ time: 1000, rawTime: 1000, sectionIndex }));
  const issues = [
    ...scope.detectClientDoubleBarlines(events.slice(0, 2), 'stable', redLines),
    ...scope.detectClientDoubleBarlines(events.slice(2), 'lazer', redLines)
  ].map(issue => ({ ...issue, reason: 'manual', level: 'error' }));
  const result = scope.mergeDoubleBarlineClientIssues(issues);
  assert.equal(result.length, 2);
  assert.equal(result[0].clients.join(), 'stable');
  assert.equal(result[1].clients.join(), 'lazer');
  assert.ok(result.every(issue => !issue.occursInBothClients));
});

test('different measures within the same sections do not match after truncation', () => {
  const scope = runtime();
  const redLines = [
    { time: 1000, beatLength: 0.2, meter: 1 },
    { time: 1001, beatLength: 500, meter: 1 }
  ];
  const event = (time, sectionIndex) => ({ time, rawTime: time, sectionIndex });
  const issues = scope.mergeDoubleBarlineClientIssues([
    ...scope.detectClientDoubleBarlines([
      { ...event(1000, 0), rawTime: 1000.2 }, event(1001, 1)
    ], 'stable', redLines),
    ...scope.detectClientDoubleBarlines([
      event(1000.4, 0), event(1001, 1)
    ], 'lazer', redLines)
  ]);
  assert.ok(issues.every(issue => issue.level === 'none'));
});

for (const lang of ['ja', 'en']) {
  test(`${lang} integer-boundary drift marks only the final two Fracture pairs as errors`, () => {
    const scope = runtime(lang);
    // Timing sections from the supplied map, without audio or hit-object patterns.
    const timing = [
      '0,500,4,1,0,80,1,0',
      '149977,333.333333333333,6,1,0,90,1,0',
      '151977,333.333333333333,5,1,0,90,1,0',
      '160643,333.333333333333,6,1,0,90,1,0',
      '162643,333.333333333333,4,1,0,90,1,0',
      '294973,333.333333333333,6,1,0,80,1,0',
      '296973,333.333333333333,4,1,0,85,1,1',
      '302139,333.333333333333,4,1,0,85,1,1',
      '306139,333.333333333333,5,1,0,85,1,1',
      '307805,333.333333333333,4,1,0,85,1,1',
      '315805,333.333333333333,4,1,0,85,1,1'
    ].join('\n');
    const text = `[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n${timing}\n` +
      '[HitObjects]\n256,192,315815,1,0';
    const result = scope.runBarlineCheck(text, '[Fracture].osu');
    assert.equal(result.doubleBarlines.length, 7);
    const rows = Array.from(doubleBarlineLines(scope, result, scope.t));
    for (let i = 0; i < 3; i++) {
      assert.equal(result.doubleBarlines[i].clients.join(), 'lazer');
      assert.match(rows[i], /class="result-warn"/);
    }
    for (const [offset, time] of [[3, 306139], [5, 315805]]) {
      const stable = result.doubleBarlines[offset];
      const lazer = result.doubleBarlines[offset + 1];
      assert.equal(stable.clients.join(), 'stable');
      assert.equal(lazer.clients.join(), 'lazer');
      assert.equal(stable.barlineTime, time - 1);
      assert.equal(stable.redLineTime, time);
      assert.equal(stable.gap, 1);
      assert.equal(lazer.barlineTime, time);
      assert.equal(lazer.redLineTime, time);
      assert.equal(lazer.gap, 0);
      assert.match(rows[offset], /class="result-error"/);
      assert.match(rows[offset + 1], /class="result-error"/);
    }
    assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    assert.equal(scope.getBarlineIssueLevel([{
      doubleBarlines: result.doubleBarlines.slice(0, 3)
    }]), 'warn');
  });
}

test('matching generation sources retain distinct times outside integer correction tolerance', () => {
  const scope = runtime();
  const redLines = [
    { time: 0, beatLength: 1000, meter: 1 },
    { time: 1000, beatLength: 500, meter: 1 }
  ];
  const event = (time, rawTime, sectionIndex) => ({ time, rawTime, sectionIndex });
  const issues = scope.mergeDoubleBarlineClientIssues([
    ...scope.detectClientDoubleBarlines([
      event(999, 999.999, 0), event(1000, 1000, 1)
    ], 'stable', redLines),
    ...scope.detectClientDoubleBarlines([
      event(1000, 1000, 0), event(1000, 1000, 1)
    ], 'lazer', redLines)
  ]);
  assert.equal(issues.length, 2);
  assert.ok(issues.every(issue => issue.level === 'error' && issue.reason === 'shared-generation'));
  assert.equal(issues[0].barlineTime, 999);
  assert.equal(issues[1].barlineTime, 1000);
});

function omitBoundaryMap(secondBeatLength = '266.666666666667', greens = '', endTime = 98140) {
  return '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n' +
    '0,500,4,1,0,80,1,0\n94925,266.666666666667,4,1,0,80,1,0\n' +
    '98125,266.666666666667,4,1,0,80,1,8\n' +
    `98126,${secondBeatLength},4,1,0,80,1,0\n${greens}\n` +
    `[HitObjects]\n256,192,${endTime},1,0`;
}

for (const lang of ['ja', 'en']) {
  test(`${lang} lazer boundary duplicate keeps its warning and adds the exact-overlap annotation`, () => {
    const scope = runtime(lang);
    const result = scope.runBarlineCheck(
      '[TimingPoints]\n0,500,4,1,0,80,1,0\n2000,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,3000,1,0', 'boundary.osu');
    const issue = result.doubleBarlines[0];
    assert.equal(issue.reason, 'lazer-boundary');
    const row = doubleBarlineLines(scope, result, scope.t)[0];
    const message = scope.t('barlineExactOverlapMessage').replace('{message}',
      scope.t('barlineSameTimeMultiple').replace('{count}', '2').replace(/[。.]$/, ''));
    assert.ok(row.endsWith(`${message}</span>`));
    assert.match(row, /^<span class="result-warn">/);
    assert.equal(scope.getBarlineIssueLevel([result]), 'warn');
  });

  test(`${lang} omit-boundary pairs compare speeds using BPM, SV and red-line resets`, () => {
    const scope = runtime(lang);
    for (const [beat, greens, first, second] of [
      ['266.666666666667', '', 918.75, 918.75],
      ['250', '', 918.75, 980],
      ['266.666666666667', '98126,-50,4,1,0,80,0,0', 918.75, 1837.5],
      ['266.666666666667', '98125,-50,4,1,0,80,0,0', 1837.5, 918.75]
    ]) {
      const result = scope.runBarlineCheck(omitBoundaryMap(beat, greens), 'omit.osu');
      assert.equal(result.doubleBarlines.length, 1);
      const issue = result.doubleBarlines[0];
      assert.equal(issue.clients.join(), 'lazer');
      assert.equal(issue.reason, 'omit-boundary');
      assert.ok(Math.abs(issue.firstBarlineSpeed - first) < 1e-6);
      assert.ok(Math.abs(issue.secondBarlineSpeed - second) < 1e-6);
      assert.ok(Math.abs(issue.delta - (second - first)) < 1e-6);
      const expectedLevel = first === second ? 'warn' : 'error';
      assert.equal(issue.level, expectedLevel);
      assert.equal(scope.getBarlineIssueLevel([{ doubleBarlines: result.doubleBarlines }]), issue.level);
      const row = doubleBarlineLines(scope, result, scope.t)[0];
      assert.equal(row.split(' | ').length, 5);
      assert.ok(row.includes(`${scope.t('barlineFirstBarline')}: ${first} px/s`));
      assert.ok(row.includes(`${scope.t('barlineSecondBarline')}: ${second} px/s`));
      assert.ok(row.includes(`${scope.t('barlineDoubleDelta')}: ${second > first ? '+' : ''}${second - first} px/s`));
      assert.match(row, new RegExp(`^<span class="result-${expectedLevel}">.*</span>$`));
    }
  });

  test(`${lang} negative and post-object lazer pairs use error colours`, () => {
    const scope = runtime(lang);
    const maps = [
      // The duplicate lies after the last hit object.
      '[TimingPoints]\n0,500,4,1,0,80,1,0\n2000,500,4,1,0,80,1,0\n' +
        '[HitObjects]\n256,192,1000,1,0',
      // Negative-time generation differs between clients.
      '[TimingPoints]\n-2002,500,4,1,0,80,1,0\n-1,500,4,1,0,80,1,0\n' +
        '[HitObjects]\n256,192,-100,1,0\n256,192,5000,1,0'
    ];
    for (const text of maps) {
      const result = scope.runBarlineCheck(text, 'manual.osu');
      const issues = result.doubleBarlines.filter(issue => issue.clients.join() === 'lazer');
      assert.equal(issues.length, 1);
      assert.equal(issues[0].level, 'error');
      const row = doubleBarlineLines(scope, { doubleBarlines: issues }, scope.t)[0];
      assert.match(row, /^<span class="result-error">/);
      let message = issues[0].gap === 0
        ? scope.t('barlineSameTimeMultiple').replace('{count}', '2')
        : scope.t('barlineCloseMultiple').replace('{gap}', '1');
      if (issues[0].gap === 0) {
        message = scope.t('barlineExactOverlapMessage').replace('{message}', message.replace(/[。.]$/, ''));
      }
      assert.ok(row.endsWith(`${message}</span>`));
      assert.equal(scope.getBarlineIssueLevel([{ doubleBarlines: issues }]), 'error');
    }
  });
}

test('omit-boundary speed differences below 1px/s remain warnings', () => {
  const scope = runtime();
  for (const sv of ['-99.99999999', '-99.99999']) {
    const result = scope.runBarlineCheck(
      omitBoundaryMap('266.666666666667', `98126,${sv},4,1,0,80,0,0`), 'precision.osu');
    const issue = result.doubleBarlines[0];
    assert.equal(issue.level, 'warn');
    assert.ok(Math.abs(issue.delta) < 1);
  }
});

for (const lang of ['ja', 'en']) {
  test(`${lang} omit-boundary speed classification includes exactly 1px/s in errors`, () => {
    const scope = runtime(lang);
    const text = omitBoundaryMap();
    const timelines = scope.buildBarlineTimelines(text);
    const original = scope.runBarlineCheck(text, 'threshold.osu').doubleBarlines[0];
    const cases = [
      [857.4999999999998, 857.500034300001, 'warn'],
      ...[0, 0.999, 1, 1.001].flatMap(delta =>
        [1, -1].map(sign => [800, 800 + sign * delta, delta < 1 ? 'warn' : 'error']))
    ];
    for (const [firstSpeed, secondSpeed, level] of cases) {
      scope.calculateBarlineVisualScrollSpeed = (_red, _green, _multiplier, time) =>
        time === original.barlineTime ? firstSpeed : secondSpeed;
      const issue = scope.classifyLazerOnlyDoubleBarline(
        original, timelines, [], 1.4);
      assert.equal(issue.reason, 'omit-boundary');
      assert.equal(issue.delta, secondSpeed - firstSpeed);
      assert.equal(issue.level, level);
      assert.equal(scope.getBarlineIssueLevel([{ doubleBarlines: [issue] }]), level);
      assert.match(doubleBarlineLines(scope, { doubleBarlines: [issue] }, scope.t)[0],
        new RegExp(`^<span class="result-${level}">`));
    }
  });
}

test('note-barline separation warns only at absolute speed differences of at least 1px/s', () => {
  const scope = runtime();
  for (const withRedBoundary of [false, true]) {
    const text = '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n' +
      '0,500,4,1,0,80,1,0\n' +
      (withRedBoundary ? '2000,500,4,1,0,80,1,0\n' : '') +
      '2001,-50,4,1,0,80,0,0\n[HitObjects]\n256,192,2001,1,0';
    for (const delta of [0, 0.000034300001175324724, 0.999, 1, 1.001]) {
      for (const sign of [1, -1]) {
        scope.calculateBarlineVisualScrollSpeed = (_red, _green, _multiplier, time) =>
          time === 2000 ? 800 : 800 + sign * delta;
        const result = scope.runBarlineCheck(text, 'threshold.osu');
        const expected = delta >= 1 ? 1 : 0;
        assert.equal(result.detachedBarlines.length, withRedBoundary ? expected : 0);
        assert.equal(result.intentionalDetachedBarlines.length, withRedBoundary ? 0 : expected);
        const issues = [...result.detachedBarlines, ...result.intentionalDetachedBarlines];
        if (expected) {
          assert.equal(issues[0].clients.join(), 'stable,lazer');
          assert.equal(issues[0].delta, 800 + sign * delta - 800);
          assert.equal(scope.getBarlineIssueLevel([result]), 'warn');
        }
      }
    }
  }
});

test('minor SV precision changes at a stable barline no longer produce separation warnings', () => {
  const scope = runtime();
  const text = '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n' +
    '215,342.857142857143,4,1,0,50,1,0\n' +
    '76957,-83.3333333333333,4,1,0,90,0,0\n' +
    '77015,-83.33333,4,1,0,90,0,1\n' +
    '[HitObjects]\n196,177,77015,1,12,0:0:0:0:';
  const timelines = scope.buildBarlineTimelines(text);
  assert.ok(timelines.stable.events.some(event => event.time === 77014));
  const result = scope.runBarlineCheck(text, 'precision.osu');
  assert.equal(result.detachedBarlines.length, 0);
  assert.equal(result.intentionalDetachedBarlines.length, 0);
});

test('client separation results still merge at micro precision and preserve original speeds', () => {
  const scope = runtime();
  const timelines = {
    redLines: [{ time: 0, beatLength: 500, meter: 4 }],
    stable: { events: [] }, lazer: { events: [] }
  };
  for (const issueKey of ['detachedBarlines', 'intentionalDetachedBarlines']) {
    for (const [stableSpeed, lazerSpeed, count] of [
      [800.0000001, 800.0000002, 1],
      [800.00000049, 800.00000051, 2],
      [857.4999999999998, 857.500034300001, 2]
    ]) {
      scope.detectClientBarlineIssues = client => {
        const speed = client === 'stable' ? stableSpeed : lazerSpeed;
        return {
          doubleBarlines: [], detachedBarlines: [], intentionalDetachedBarlines: [],
          [issueKey]: [{ barlineTime: 2000, noteTime: 2001, objectType: 'circle',
            barlineSpeed: speed, noteSpeed: 900, delta: 900 - speed, clients: [client] }]
        };
      };
      const issues = scope.detectBarlineIssues(timelines, [], [], 1.4)[issueKey];
      assert.equal(issues.length, count);
      assert.equal(issues[0].clients.join(), count === 1 ? 'stable,lazer' : 'stable');
      assert.equal(issues[0].barlineSpeed, stableSpeed);
      assert.equal(issues[0].delta, 900 - stableSpeed);
      if (count === 2) {
        assert.equal(issues[1].clients.join(), 'lazer');
        assert.equal(issues[1].barlineSpeed, lazerSpeed);
      }
    }
  }
});

test('unavailable speed data uses the other-case error classification', () => {
  const scope = runtime();
  const text = omitBoundaryMap();
  const timelines = scope.buildBarlineTimelines(text);
  const result = scope.runBarlineCheck(text, 'missing.osu');
  const issue = { ...result.doubleBarlines[0], level: 'none' };
  scope.calculateBarlineVisualScrollSpeed = () => null;
  const classified = scope.classifyLazerOnlyDoubleBarline(issue, timelines, [], 1.4);
  assert.equal(classified.level, 'error');
  assert.equal(classified.reason, 'manual');
});

for (const lang of ['ja', 'en']) {
  test(`${lang} both clients detect gaps through 5ms and keep their own times`, () => {
    const scope = runtime(lang);
    const cases = [
      ['0,500,4,1,0,80,1,0\n302139,333.333333333333,4,1,0,80,1,0\n306140,500,4,1,0,80,1,0',
        [[306138, 306140], [306139, 306140]], [2, 1]],
      ['0.2,250,4,1,0,80,1,0\n1001.8,500,4,1,0,80,1,0',
        [[1000, 1001], [1000.2, 1001.8]], [1, 1.6]],
      ['0,500.05,4,1,0,80,1,0\n2005,500,4,1,0,80,1,0',
        [[2000, 2005], [2000.2, 2005]], [5, 4.8]]
    ];
    for (const [timing, times, gaps] of cases) {
      const result = scope.runBarlineCheck(
        `[TimingPoints]\n${timing}\n[HitObjects]\n256,192,400000,1,0`, 'nearby.osu');
      assert.equal(result.doubleBarlines.length, 2);
      result.doubleBarlines.forEach((issue, i) => {
        assert.equal(issue.clients.join(), i === 0 ? 'stable' : 'lazer');
        assert.equal(issue.barlineTime, times[i][0]);
        assert.equal(issue.redLineTime, times[i][1]);
        assert.ok(Math.abs(issue.gap - gaps[i]) < 1e-7);
        assert.equal(issue.level, 'error');
      });
      for (const row of doubleBarlineLines(scope, result, scope.t)) {
        assert.match(row, /^<span class="result-error">/);
      }
      assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    }
    for (const [gap, count] of [[5, 1], [6, 0]]) {
      const result = scope.runBarlineCheck(
        `[TimingPoints]\n0,500,4,1,0,80,1,0\n${2000 + gap},500,4,1,0,80,1,0\n` +
        '[HitObjects]\n256,192,3000,1,0', 'threshold.osu');
      assert.equal(result.doubleBarlines.length, count);
      if (count) assert.equal(result.doubleBarlines[0].clients.join(), 'stable,lazer');
    }
  });

  test(`${lang} negative-start omit leaves a stable-only error before the next red line`, () => {
    const scope = runtime(lang);
    for (const [start, next, level] of [
      [-1000, 1001, 'error'], [-1000, 1005, 'error'], [-2000, 1, 'error'],
      // Initial-candidate overshoot is the separate negative-start bug.
      [-1000, 999, 'warn'], [-1000, 1000, 'warn']
    ]) {
      const result = scope.runBarlineCheck(
        `[TimingPoints]\n${start},500,4,1,0,80,1,8\n${next},500,4,1,0,80,1,0\n` +
        '[HitObjects]\n256,192,5000,1,0', 'initial-omit.osu');
      assert.equal(result.doubleBarlines.length, 1);
      const issue = result.doubleBarlines[0];
      assert.equal(issue.clients.join(), 'stable');
      assert.equal(issue.level, level);
      if (level === 'error') assert.equal(issue.reason, 'stable-initial-omit');
      const row = doubleBarlineLines(scope, result, scope.t)[0];
      if (level === 'error') assert.match(row, /^<span class="result-error">/);
      else assert.match(row, /^<span class="result-warn">/);
      assert.equal(scope.getBarlineIssueLevel([{ doubleBarlines: result.doubleBarlines }]), level);
    }
    const withoutOmit = scope.runBarlineCheck(
      '[TimingPoints]\n-1000,500,4,1,0,80,1,0\n999,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,5000,1,0', 'negative-start.osu');
    assert.equal(withoutOmit.doubleBarlines[0].level, 'warn');
  });
}

test('double-barline cutoff preserves the fractional 5ms boundary', () => {
  const scope = runtime();
  for (const client of ['stable', 'lazer']) {
    for (const [gap, count] of [[5, 1], [5.0001, 0]]) {
      const redLines = [{ time: 0, beatLength: 500, meter: 4 },
        { time: 2000 + gap, beatLength: 500, meter: 4 }];
      const events = [
        { time: 2000, rawTime: 2000, sectionIndex: 0 },
        { time: 2000 + gap, rawTime: 2000 + gap, sectionIndex: 1 }
      ];
      assert.equal(scope.detectClientDoubleBarlines(events, client, redLines).length, count);
    }
  }
});

test('note-barline separation keeps its direct 1ms and bridged 2ms limits', () => {
  const scope = runtime();
  for (const [gap, count] of [[1, 1], [2, 1], [3, 0], [5, 0]]) {
    const result = scope.runBarlineCheck(
      '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n' +
      '0,500,4,1,0,80,1,0\n2000,500,4,1,0,80,1,0\n2001,-50,4,1,0,80,0,0\n' +
      `[HitObjects]\n256,192,${2000 + gap},1,0`, 'separation.osu');
    assert.equal(result.detachedBarlines.length, count);
    assert.equal(result.intentionalDetachedBarlines.length, 0);
    if (count) assert.equal(result.detachedBarlines[0].noteTime - result.detachedBarlines[0].barlineTime, gap);
  }
});

test('lazer-only omit-boundary speed checks also apply at a 5ms gap', () => {
  const scope = runtime();
  for (const beat of ['266.666666666667', '250']) {
    const result = scope.runBarlineCheck(
      omitBoundaryMap(beat).replace('98126,', '98130,'), 'omit-5ms.osu');
    assert.equal(result.doubleBarlines.length, 1);
    const issue = result.doubleBarlines[0];
    assert.equal(issue.clients.join(), 'lazer');
    assert.equal(issue.reason, 'omit-boundary');
    assert.equal(issue.gap, 5);
    assert.equal(issue.level, beat === '250' ? 'error' : 'warn');
    assert.ok(Number.isFinite(issue.firstBarlineSpeed));
    assert.ok(Number.isFinite(issue.secondBarlineSpeed));
  }
});

for (const lang of ['ja', 'en']) {
  test(`${lang} negative intermediate stable-only pairs use errors and signed times`, () => {
    const scope = runtime(lang);
    // Stable generates these negative-time section starts, but lazer begins at t=0.
    const result = scope.runBarlineCheck(
      '[TimingPoints]\n-1000,500,4,1,0,80,1,0\n-10,500,4,1,0,80,1,0\n-9,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,3000,1,0', 'stable-only.osu');
    assert.equal(result.doubleBarlines.length, 1);
    const issue = result.doubleBarlines[0];
    assert.equal(issue.clients.join(), 'stable');
    assert.equal(issue.barlineTime, -10);
    assert.equal(issue.redLineTime, -9);
    assert.equal(issue.level, 'error');
    assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    const row = doubleBarlineLines(scope, result, scope.t)[0];
    assert.match(row, /^<span class="result-error">/);
    assert.ok(row.includes('<a class="timestamp-link" href="osu://edit/00:00:000">-00:00:010</a> -> ' +
      '<a class="timestamp-link" href="osu://edit/00:00:000">-00:00:009</a>'));
    assert.ok(row.endsWith(`${scope.t('barlineCloseMultiple').replace('{gap}', '1')}</span>`));

    // A negative-start bug elsewhere must not exempt an unrelated pair.
    const classified = scope.classifyStableOnlyDoubleBarline(issue, {
      redLines: [{ time: -1000 }, { time: 999 }], stable: { initialCandidate: 1000 }
    });
    assert.equal(classified.level, 'error');
  });
}

for (const lang of ['ja', 'en']) {
  test(`${lang} single-client notice appears once directly below the heading across difficulties`, () => {
    const scope = runtime(lang);
    const fromTiming = (timing, fileName) => scope.runBarlineCheck(
      `[TimingPoints]\n${timing}\n[HitObjects]\n256,192,3000,1,0`, fileName);
    const stable = fromTiming('-1000,500,4,1,0,80,1,0\n999,500,4,1,0,80,1,0', '[Stable].osu');
    const lazer = fromTiming('0,500,4,1,0,80,1,0\n2000,500,4,1,0,80,1,0', '[Lazer].osu');
    const stableError = fromTiming('-1000,500,4,1,0,80,1,8\n1001,500,4,1,0,80,1,0', '[Error].osu');
    const equalSpeed = scope.runBarlineCheck(omitBoundaryMap(), '[Equal].osu');
    const both = scope.runBarlineCheck(beatmap(61207, 0.641), '[Both].osu');
    const clean = fromTiming('0,500,4,1,0,80,1,0', '[Clean].osu');
    const notice = scope.t('barlineSingleClientNotice');
    const noticeHtml = `<span class="result-note">${scope.escapeHtml(notice)}</span>`;
    const title = scope.formatSectionTitle(scope.t('barlineDoubleBarline'));
    for (const results of [[stable], [lazer], [stableError], [equalSpeed],
      [both, stable, lazer, stableError, equalSpeed, clean]]) {
      const html = scope.formatMultipleBarlineResults(results, scope.t);
      assert.equal(html.split(notice).length - 1, 1);
      assert.ok(html.startsWith(`${title}\n${noticeHtml}\n\n<span class="diff-name">`));
    }
    for (const results of [[], [clean], [both], [both, clean],
      [scope.runBarlineCheck(beatmap(61207, 0), '[Combined].osu')]]) {
      const html = scope.formatMultipleBarlineResults(results, scope.t);
      assert.ok(!html.includes(notice));
    }
  });
}

for (const lang of ['ja', 'en']) {
  test(`${lang} only the legacy negative-start bug gets the annotation and stays yellow`, () => {
    const scope = runtime(lang);
    const annotation = scope.t('barlineNegativeStartDoubleMessage');
    const makeResult = (first, next, effects) => scope.runBarlineCheck(
      `[TimingPoints]\n${first},500,4,1,0,80,1,${effects}\n${next},500,4,1,0,80,1,0\n` +
      '[HitObjects]\n256,192,5000,1,0', 'negative.osu');
    for (const [next, gap] of [[1000, 0], [999, 1], [995, 5]]) {
      for (const effects of [0, 8]) {
        // Initial raw time 1000.2 truncates to 1000, but exceeds every next red line.
        const result = makeResult(-999.8, next, effects);
        assert.equal(result.doubleBarlines.length, 1);
        assert.equal(result.doubleBarlines[0].reason, 'stable-initial-overshoot');
        const row = doubleBarlineLines(scope, result, scope.t)[0];
        let message = gap === 0
          ? scope.t('barlineSameTimeMultiple').replace('{count}', '2')
          : scope.t('barlineCloseMultiple').replace('{gap}', String(gap));
        if (gap === 0) {
          message = scope.t('barlineExactOverlapMessage').replace('{message}', message.replace(/[。.]$/, ''));
        }
        const expected = annotation.replace('{message}', message.replace(/[。.]$/, ''));
        assert.ok(row.endsWith(`${expected}</span>`));
        if (lang === 'ja') {
          assert.ok(row.includes('（マイナス時刻の赤線による小節線バグ）。'));
          assert.doesNotMatch(row, /。（/);
        }
        assert.match(row, /^<span class="result-warn">/);
        assert.equal(scope.getBarlineIssueLevel([result]), 'warn');
      }
    }
    const suffix = annotation.replace('{message}', '');
    for (const result of [
      makeResult(-1000, 1001, 8), // The separate initial-omit error.
      makeResult(0, 2000, 0), // Lazer's boundary duplicate.
      makeResult(0, 2001, 0), // A double barline in both clients.
      scope.runBarlineCheck('[TimingPoints]\n0.2,250,4,1,0,80,1,0\n1005.8,500,4,1,0,80,1,0\n' +
        '[HitObjects]\n256,192,3000,1,0', 'other-stable.osu')
    ]) {
      for (const row of doubleBarlineLines(scope, result, scope.t)) {
        assert.ok(!row.includes(suffix));
      }
    }
  });
}

for (const lang of ['ja', 'en']) {
  test(`${lang} a detected pair completes the other client beyond 5ms in either direction`, () => {
    const scope = runtime(lang);
    for (const [timing, times, gaps] of [
      ['0.2,250,4,1,0,80,1,0\n1005.8,500,4,1,0,80,1,0',
        [[1000, 1005], [1000.2, 1005.8]], [5, 5.6]],
      ['0,500,4,1,0,80,1,0\n302139,333.333333333333,4,1,0,80,1,0\n306144,500,4,1,0,80,1,0',
        [[306138, 306144], [306139, 306144]], [6, 5]]
    ]) {
      const text = `[TimingPoints]\n${timing}\n[HitObjects]\n256,192,400000,1,0`;
      const result = scope.runBarlineCheck(text, '[Completed].osu');
      assert.equal(result.doubleBarlines.length, 2);
      result.doubleBarlines.forEach((issue, index) => {
        assert.equal(issue.clients.join(), index === 0 ? 'stable' : 'lazer');
        assert.equal(issue.barlineTime, times[index][0]);
        assert.equal(issue.redLineTime, times[index][1]);
        assert.ok(Math.abs(issue.gap - gaps[index]) < 1e-7);
        assert.equal(issue.occursInBothClients, true);
        assert.equal(issue.reason, 'shared-generation');
        assert.equal(issue.level, 'error');
      });
      for (const row of doubleBarlineLines(scope, result, scope.t)) {
        assert.match(row, /^<span class="result-error">/);
      }
      const output = scope.formatMultipleBarlineResults([result], scope.t);
      assert.ok(!output.includes(scope.t('barlineSingleClientNotice')));
      assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    }
  });
}

function syntheticTimelines(stable, lazer) {
  const event = ([time, sectionIndex]) => ({ time, rawTime: time, sectionIndex });
  return {
    redLines: [{ time: 0, beatLength: 1000, meter: 1 },
      { time: 1005, beatLength: 500, meter: 1 }],
    lastHitObjectEndTime: 5000,
    stable: { events: stable.map(event) },
    lazer: { events: lazer.map(event) }
  };
}

test('completion has no gap cutoff when the same two generation sources exist', () => {
  const scope = runtime();
  // Precomputed timelines model the same section/measure sources with a large drift.
  const result = scope.detectBarlineIssues(syntheticTimelines(
    [[1000, 0], [1005, 1]], [[900, 0], [1100, 1]]
  ), [], [], 1.4);
  assert.equal(result.doubleBarlines.length, 2);
  assert.deepEqual(Array.from(result.doubleBarlines, issue => issue.gap).sort((a, b) => a - b), [5, 200]);
  assert.ok(result.doubleBarlines.every(issue => issue.occursInBothClients && issue.level === 'error'));
});

test('completion requires both exact section/measure sources and a normal 5ms detection', () => {
  const scope = runtime();
  for (const [stable, lazer] of [
    [[[1000, 0], [1005, 1]], [[1005, 1]]], // One corresponding barline is absent.
    [[[1000, 0], [1005, 1]], [[2000, 0], [1005, 1]]] // Another measure in the same section.
  ]) {
    const result = scope.detectBarlineIssues(syntheticTimelines(stable, lazer), [], [], 1.4);
    assert.equal(result.doubleBarlines.length, 1);
    assert.equal(result.doubleBarlines[0].clients.join(), 'stable');
    assert.equal(result.doubleBarlines[0].level, 'error');
    assert.equal(result.doubleBarlines[0].occursInBothClients, false);
  }
  const neitherDetected = scope.detectBarlineIssues(syntheticTimelines(
    [[1000, 0], [1006, 1]], [[1000.2, 0], [1006.2, 1]]
  ), [], [], 1.4);
  assert.equal(neitherDetected.doubleBarlines.length, 0);
});

test('completion does not duplicate an already detected counterpart when source order differs', () => {
  const scope = runtime();
  const result = scope.detectBarlineIssues(syntheticTimelines(
    [[1000, 0], [1005, 1]], [[1010, 0], [1005, 1]]
  ), [], [], 1.4);
  assert.equal(result.doubleBarlines.length, 2);
  assert.equal(result.doubleBarlines.filter(issue => issue.clients.join() === 'stable').length, 1);
  assert.equal(result.doubleBarlines.filter(issue => issue.clients.join() === 'lazer').length, 1);
  assert.ok(result.doubleBarlines.every(issue => issue.occursInBothClients && issue.level === 'error'));
});

function doubleBarlineLines(scope, ...args) {
  return Array.from(scope.formatBarlineDoubleBarlineLines(...args), unwrapTextTables);
}
