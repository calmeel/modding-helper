const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function runtime() {
  const ctx = vm.createContext({ window: {} });
  for (const file of ["app/i18n.js", "app/parsers/osuParser.js", "app/formatters/common.js",
    "checks/kiai/kiaiCompareCheck.js", "app/formatters/kiai/compare.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), ctx);
  }
  return ctx;
}

const timing = (time, on) => `${time},500,4,2,0,100,1,${on ? 1 : 0}`;
function analyze(ctx, points, { last = 19592, audio = 25000, name = "Oni", object } = {}) {
  const text = "[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n" + points.join("\n") +
    "\n[HitObjects]\n" + (object ?? `256,192,${last},1,0,0:0:0:0:`);
  return ctx.runKiaiAnalyze(text, `song [${name}].osu`, { audioDurationMs: audio });
}
const plain = value => JSON.parse(JSON.stringify(value));
const ranges = comparison => Array.from(comparison.mismatchSections, ({ start, end }) => [start, end]);

test("unfinished Kiai retains its open end while total time stays a finite lower bound", () => {
  const ctx = runtime();
  const result = analyze(ctx, [timing(0, false), timing(1000, true)]);
  assert.deepEqual(plain(result.intervals), [{ start: 1000, end: null }]);
  assert.equal(result.totalDuration, 18592);
  assert.equal(result.endTime, 19592);
  assert.equal(result.displayEndTime, 25000);
  assert.equal(result.hasImplicitKiaiEnd, true);
  assert.equal(ctx.isKiaiOnAt(result.intervals, 1e9), true);
  // The open end must survive the same JSON serialization used by file analysis.
  assert.equal(ctx.isKiaiOnAt(plain(result.intervals), 1e9), true);
  assert.equal(ctx.visibleWidth("≥ 00:18:592"), 11);
  assert.equal(ctx.visibleWidth("∞"), 1);
  for (const lang of ["ja", "en"]) {
    const t = key => ctx.window.i18n[lang][key];
    assert.ok(ctx.formatKiaiDurationTable([result], t)
      .includes('<span class="result-warn">≥ 00:18:592</span>'));
  }
});

test("an explicit OFF at the last note differs from a missing OFF, even without audio duration", () => {
  const ctx = runtime();
  for (const audio of [0, 25000]) {
    const open = analyze(ctx, [timing(0, false), timing(1000, true)], { audio });
    const closed = analyze(ctx, [timing(0, false), timing(1000, true), timing(19592, false)],
      { audio, name: "Kantan" });
    assert.equal(open.totalDuration, closed.totalDuration);
    const compared = ctx.compareKiaiResults([open, closed]);
    assert.deepEqual(ranges(compared), [[19592, null]]);
    assert.deepEqual(Array.from(compared.mismatchSections[0].states, state => state.kiai), [true, false]);
    for (const lang of ["ja", "en"]) {
      const html = ctx.formatKiaiCompareResult([open, closed], key => ctx.window.i18n[lang][key]);
      assert.ok(html.includes(" - ∞"));
      assert.ok(!html.includes("NaN"));
      assert.ok(!html.includes("osu://edit/∞"));
      assert.ok(!html.includes(ctx.window.i18n[lang].noKiaiMismatch));
    }
  }
});

test("matching unfinished states do not mismatch just because the last notes differ", () => {
  const ctx = runtime();
  const points = [timing(0, false), timing(1000, true)];
  const a = analyze(ctx, points, { last: 5000 });
  const b = analyze(ctx, points, { last: 10000 });
  assert.equal(a.totalDuration, 4000);
  assert.equal(b.totalDuration, 9000);
  assert.deepEqual(ranges(ctx.compareKiaiResults([a, b])), []);
  const later = analyze(ctx, [timing(0, false), timing(2000, true)]);
  assert.deepEqual(ranges(ctx.compareKiaiResults([a, later])), [[1000, 2000]]);
});

test("comparison preserves finite mismatches before a continuous open mismatch", () => {
  const ctx = runtime();
  const open = analyze(ctx, [timing(0, false), timing(1000, true)]);
  const closed = analyze(ctx, [timing(0, false), timing(2000, true), timing(4000, false)]);
  assert.deepEqual(ranges(ctx.compareKiaiResults([open, closed])), [[1000, 2000], [4000, null]]);
  const allOff = analyze(ctx, [timing(0, false)]);
  assert.deepEqual(ranges(ctx.compareKiaiResults([open, allOff])), [[1000, null]]);
});

test("lower bounds sum all Kiai sections through a spinner end and exclude later time", () => {
  const ctx = runtime();
  const result = analyze(ctx, [timing(0, true), timing(500, false), timing(1000, true)],
    { object: "256,192,2000,8,0,5000,0:0:0:0:" });
  assert.equal(result.endTime, 5000);
  assert.equal(result.totalDuration, 4500);
  assert.deepEqual(plain(result.intervals), [{ start: 0, end: 500 }, { start: 1000, end: null }]);
  const later = analyze(ctx, [timing(0, true), timing(6000, false), timing(7000, true)], { last: 5000 });
  assert.equal(later.totalDuration, 5000);
  const afterNotes = analyze(ctx, [timing(0, false), timing(30000, true)], { last: 5000 });
  assert.equal(afterNotes.totalDuration, 0);
  assert.equal(afterNotes.displayEndTime, 30000);
  assert.equal(ctx.isKiaiOnAt(afterNotes.intervals, 40000), true);
});

test("closed Kiai totals and bounded intervals used by other checks remain finite", () => {
  const ctx = runtime();
  const points = [timing(0, false), timing(1000, true), timing(21000, false)];
  const closed = analyze(ctx, points);
  assert.equal(closed.hasImplicitKiaiEnd, false);
  assert.equal(closed.totalDuration, 20000);
  assert.deepEqual(plain(closed.intervals), [{ start: 1000, end: 21000 }]);
  const t = key => ctx.window.i18n.en[key];
  assert.ok(!ctx.formatKiaiDurationTable([closed], t).includes("≥"));
  assert.deepEqual(plain(ctx.buildKiaiIntervals([{ time: 1000, kiai: true }], 5000)),
    [{ start: 1000, end: 5000 }]);
});

test("empty maps and same-time timing points do not invent a finite Kiai end", () => {
  const ctx = runtime();
  const empty = analyze(ctx, [], { object: "" });
  assert.deepEqual(plain(empty.intervals), []);
  assert.equal(empty.hasImplicitKiaiEnd, false);
  const open = analyze(ctx, [timing(0, false), timing(0, true)], { object: "" });
  assert.deepEqual(plain(open.intervals), [{ start: 0, end: null }]);
  assert.equal(open.totalDuration, 0);
  assert.equal(open.hasImplicitKiaiEnd, true);
  const closed = analyze(ctx, [timing(0, true), timing(0, false)], { object: "" });
  assert.deepEqual(plain(closed.intervals), []);
  assert.equal(closed.hasImplicitKiaiEnd, false);
});
