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
    'app/formatters/sv/barline.js', 'app/issues/tabs.js'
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

for (const lang of ['ja', 'en']) {
  test(`${lang} corresponding fractional double barlines keep both details and mark both rows as errors`, () => {
    const scope = runtime(lang);
    for (const [time, fraction] of [
      [61207, 0.641], [63600, 0.641], [64968, 0.521],
      [67361, 0.521], [69925, 0.462], [146335, 0.581]
    ]) {
      const result = scope.runBarlineCheck(beatmap(time, fraction), '[Transcendence].osu');
      const issues = result.doubleBarlines;
      assert.equal(issues.length, 2);
      assert.equal(issues[0].clients.join(), 'stable');
      assert.equal(issues[1].clients.join(), 'lazer');
      assert.equal(issues[0].barlineTime, time);
      assert.ok(Math.abs(issues[1].barlineTime - time - fraction) < 1e-7);
      assert.equal(issues[0].gap, 1);
      assert.ok(Math.abs(issues[1].gap - (1 - fraction)) < 1e-7);
      const rows = Array.from(scope.formatBarlineDoubleBarlineLines(result, scope.t));
      assert.equal(rows.length, 2);
      for (const row of rows) assert.match(row, /class="result-error"/);
      assert.match(rows[0], /osu!stable/);
      assert.match(rows[1], /osu!lazer/);
      assert.ok(rows[1].includes(`(+${fraction} ms)`));
      assert.ok(rows[1].includes(`${Math.round((1 - fraction) * 1000) / 1000} ms`));
      assert.equal(scope.getBarlineIssueLevel([result]), 'error');
    }
  });
}

test('exactly matching double barlines retain the combined row', () => {
  const scope = runtime();
  const result = scope.runBarlineCheck(beatmap(61207, 0), 'test.osu');
  assert.equal(result.doubleBarlines.length, 1);
  assert.equal(result.doubleBarlines[0].clients.join(), 'stable,lazer');
  assert.match(scope.formatBarlineDoubleBarlineLines(result, scope.t)[0], /class="result-error"/);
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
    for (const row of scope.formatBarlineDoubleBarlineLines(result, scope.t)) {
      assert.doesNotMatch(row, /result-error|result-warn/);
    }
    assert.equal(scope.getBarlineIssueLevel([result]), 'none');
  }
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
    const rows = Array.from(scope.formatBarlineDoubleBarlineLines(result, scope.t));
    for (let i = 0; i < 3; i++) {
      assert.equal(result.doubleBarlines[i].clients.join(), 'lazer');
      assert.doesNotMatch(rows[i], /result-error|result-warn/);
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
    }]), 'none');
  });
}

test('integer correction does not extend to times outside floating-point tolerance', () => {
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
  assert.ok(issues.every(issue => issue.level === 'none'));
});

function omitBoundaryMap(secondBeatLength = '266.666666666667', greens = '', endTime = 98140) {
  return '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n' +
    '0,500,4,1,0,80,1,0\n94925,266.666666666667,4,1,0,80,1,0\n' +
    '98125,266.666666666667,4,1,0,80,1,8\n' +
    `98126,${secondBeatLength},4,1,0,80,1,0\n${greens}\n` +
    `[HitObjects]\n256,192,${endTime},1,0`;
}

for (const lang of ['ja', 'en']) {
  test(`${lang} lazer boundary duplicate uses normal text with only the generation message`, () => {
    const scope = runtime(lang);
    const result = scope.runBarlineCheck(
      '[TimingPoints]\n0,500,4,1,0,80,1,0\n2000,500,4,1,0,80,1,0\n' +
      '[HitObjects]\n256,192,3000,1,0', 'boundary.osu');
    const issue = result.doubleBarlines[0];
    assert.equal(issue.reason, 'lazer-boundary');
    const row = scope.formatBarlineDoubleBarlineLines(result, scope.t)[0];
    assert.ok(row.endsWith(`${scope.t('barlineSameTimeMultiple').replace('{count}', '2')}</span>`));
    assert.doesNotMatch(row, /result-error|result-warn/);
    assert.equal(scope.getBarlineIssueLevel([result]), 'none');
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
      assert.equal(issue.level, first === second ? 'none' : 'error');
      assert.equal(scope.getBarlineIssueLevel([{ doubleBarlines: result.doubleBarlines }]), issue.level);
      const row = scope.formatBarlineDoubleBarlineLines(result, scope.t)[0];
      assert.equal(row.split(' | ').length, 5);
      assert.ok(row.includes(`${scope.t('barlineFirstBarline')}: ${first} px/s`));
      assert.ok(row.includes(`${scope.t('barlineSecondBarline')}: ${second} px/s`));
      assert.ok(row.includes(`${scope.t('barlineDoubleDelta')}: ${second > first ? '+' : ''}${second - first} px/s`));
      if (first !== second) assert.match(row, /^<span class="result-error">.*<\/span>$/);
      else assert.doesNotMatch(row, /result-error|result-warn/);
    }
  });

  test(`${lang} unclassified lazer pairs keep warning colours without additional instructions`, () => {
    const scope = runtime(lang);
    const maps = [
      // Stable truncates the previous barline to 306138, leaving a 2ms gap.
      '[TimingPoints]\n0,500,4,1,0,80,1,0\n302139,333.333333333333,4,1,0,80,1,0\n' +
        '306140,500,4,1,0,80,1,0\n[HitObjects]\n256,192,306150,1,0',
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
      assert.equal(issues[0].level, 'warn');
      const row = scope.formatBarlineDoubleBarlineLines({ doubleBarlines: issues }, scope.t)[0];
      assert.match(row, /^<span class="result-warn">/);
      const message = issues[0].gap === 0
        ? scope.t('barlineSameTimeMultiple').replace('{count}', '2')
        : scope.t('barlineCloseMultiple').replace('{gap}', '1');
      assert.ok(row.endsWith(`${message}</span>`));
      assert.equal(scope.getBarlineIssueLevel([{ doubleBarlines: issues }]), 'warn');
    }
  });
}

test('omit-boundary speed comparison uses unrounded values and the existing tolerance', () => {
  const scope = runtime();
  for (const [sv, level] of [['-99.99999999', 'none'], ['-99.99999', 'error']]) {
    const result = scope.runBarlineCheck(
      omitBoundaryMap('266.666666666667', `98126,${sv},4,1,0,80,0,0`), 'precision.osu');
    assert.equal(result.doubleBarlines[0].level, level);
  }
});

test('unavailable speed data requests manual review', () => {
  const scope = runtime();
  const text = omitBoundaryMap();
  const timelines = scope.buildBarlineTimelines(text);
  const result = scope.runBarlineCheck(text, 'missing.osu');
  const issue = { ...result.doubleBarlines[0], level: 'none' };
  scope.calculateBarlineVisualScrollSpeed = () => null;
  const classified = scope.classifyLazerOnlyDoubleBarline(issue, timelines, [], 1.4);
  assert.equal(classified.level, 'warn');
  assert.equal(classified.reason, 'manual');
});
