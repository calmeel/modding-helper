const { unwrapTextTables } = require("../helpers/textTables.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function runtime(lang) {
  const ctx = vm.createContext({ window: {},
    getSpreadEffectiveCategory: () => "oni", getSpreadRapidScrollLevel: () => "warn" });
  for (const file of [
    "app/i18n.js", "app/formatters/common.js", "app/formatters/snapTiming.js",
    "checks/sv/barlineCheck.js", "checks/notes/sampleSetCheck.js",
    "app/formatters/sv/unappliedSv.js", "app/formatters/sv/barline.js",
    "app/formatters/kiai/flash.js", "app/formatters/notes/sampleSet.js",
    "app/formatters/notes/coordinates.js", "app/formatters/sv/redGreenMatch.js",
    "app/formatters/sv/sliderSettings.js", "app/formatters/misc/bgOffset.js",
    "app/formatters/misc/previewPoint.js", "app/formatters/spread/order.js",
    "app/formatters/spread/scroll.js", "app/formatters/tools/bnCompare.js"
  ]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), ctx, { filename: file });
  }
  ctx.t = key => vm.runInContext(`i18n.${lang}`, ctx)[key] ?? key;
  return ctx;
}

function text(html) {
  return html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, "&");
}

function aligned(ctx, html, count = 2) {
  const rows = text(html).split("\n").filter(line => line.includes(" | "));
  assert.equal(rows.length, count, html);
  const positions = rows.map(row => [...row.matchAll(/\|/g)]
    .map(match => ctx.visibleWidth(row.slice(0, match.index))));
  for (const positionsInRow of positions) assert.deepEqual(positionsInRow, positions[0], html);
  return rows;
}

test("column padding counts rendered text, preserves HTML, and treats literal pipes as cell content", () => {
  const ctx = runtime("en");
  const rows = [
    ['<span class="result-warn"><a href="osu://edit/00:01:000">00:01:000</a>', "日本 &lt;&amp;&gt;", "x1</span>"],
    ['<span class="ok">00:01:001', "a | b", "x1.2</span>"]
  ];
  const result = Array.from(ctx.formatAlignedDetailRows(rows), unwrapTextTables);
  assert.ok(result[0].includes(rows[0][0]));
  assert.ok(result[1].endsWith(" | x1.2</span>"));
  assert.equal(ctx.getDetailCellWidth("&amp;lt;"), 4, "entities must be decoded only once");
  assert.equal(ctx.getDetailCellWidth("&#x65e5;&#26412;"), 4);
  assert.equal(ctx.getDetailCellWidth(result[0].slice(0, result[0].lastIndexOf(" | "))),
    ctx.getDetailCellWidth(result[1].slice(0, result[1].lastIndexOf(" | "))));
  assert.deepEqual(Array.from(ctx.formatAlignedDetailRows([])), []);
});

for (const lang of ["ja", "en"]) {
  test(`${lang} preview OK is gray while supplemental snap notes are yellow inside the table`, () => {
    const ctx = runtime(lang);
    const ok = ctx.formatPreviewPointResult([{ fileName: "[Oni].osu", previewTime: 1000, snap: "1/1", diff: 0, level: "ok" }], ctx.t);
    assert.ok(ok.includes('<span class="ok">OK</span>'));
    const item = { fileName: "[Oni].osu", previewTime: 1000, snap: "1/3", diff: -4, level: "warn",
      supplementalSnaps: [{ snap: 32, diff: -1 }, { snap: 7, diff: 0 }] };
    const warn = ctx.formatPreviewPointResult([item], ctx.t);
    const [summary, details] = warn.split(ctx.formatSeparator());
    assert.ok(summary.includes(`<span class="result-warn">1/3 snap -4 ms ${ctx.formatSnapSupplemental(item, ctx.t)}</span>`));
    assert.ok(summary.includes(ctx.t("previewPointSnapSummaryWarning")));
    assert.doesNotMatch(details, /osu:\/\/edit|1\/32|1\/7|\[Oni\]/);
    assert.ok(!warn.includes('class="ok"'));
  });

  test(`${lang} unapplied SV aligns varying SV values, offsets, client names and fractional times`, () => {
    const ctx = runtime(lang);
    for (const targetType of ["note", "barline"]) {
      const issues = [
        { targetType, targetTime: 1000, greenTime: 1001, offset: 1,
          targetGreenLine: { beatLength: -100 }, greenLine: { beatLength: -80 }, clients: ["stable"] },
        { targetType, targetTime: 2000.24001, greenTime: 2012, offset: 11.75999,
          targetGreenLine: { beatLength: -50 }, greenLine: { beatLength: -100 }, clients: ["stable", "lazer"] }
      ];
      const rows = aligned(ctx, ctx.formatMultipleUnappliedSvResults([
        { fileName: "[Oni].osu", noteIssues: targetType === "note" ? issues : [],
          barlineIssues: targetType === "barline" ? issues : [] }
      ], ctx.t));
      assert.ok(rows[0].includes("x1 "));
      assert.ok(rows[0].includes("x1.25"));
      assert.ok(rows[1].includes("+11.759… ms"));
      assert.ok(!rows.join("\n").includes("x1.000"));
    }
  });

  test(`${lang} barline details align each issue category`, () => {
    const ctx = runtime(lang);
    const variants = [
      { barlineTime: 1000, redLineTime: 1000, nextRedLineTime: 1000, noteTime: 1001,
        barlineSpeed: 20, noteSpeed: 25, delta: 5, clients: ["stable"], stableLazerMessageKey: "barlineNoNegativeStartBug" },
      { barlineTime: 2000.25, redLineTime: 2001, nextRedLineTime: 2000.25, noteTime: 2001,
        barlineSpeed: 200.25, noteSpeed: 300.5, delta: 100.25, objectType: "slider",
        clients: ["stable", "lazer"], stableLazerMessageKey: "barlineNoNegativeStartBug" }
    ];
    for (const [format, field] of [
      ["formatBarlineDoubleBarlineLines", "doubleBarlines"],
      ["formatBarlineNegativeStartWarningLines", "negativeStartBarlineWarnings"],
      ["formatBarlineNoteBarlineSeparationLines", "detachedBarlines"]
    ]) aligned(ctx, Array.from(ctx[format]({ [field]: variants }, ctx.t)).join("\n"));
  });

  test(`${lang} double-barline speed columns align variable times, gaps and speeds`, () => {
    const ctx = runtime(lang);
    const doubleBarlines = [
      { barlineTime: 1000, redLineTime: 1001, clients: ["lazer"], reason: "omit-boundary",
        level: "error", firstBarlineSpeed: 20, secondBarlineSpeed: 25, delta: 5 },
      { barlineTime: 2000.25, redLineTime: 2001, clients: ["lazer"], reason: "omit-boundary",
        level: "error", firstBarlineSpeed: 1934.18, secondBarlineSpeed: 935.08, delta: -999.1 }
    ];
    const rows = aligned(ctx, Array.from(ctx.formatBarlineDoubleBarlineLines({ doubleBarlines }, ctx.t)).join("\n"));
    assert.equal(rows[0].split(" | ").length, 5);
    assert.ok(rows[0].includes(`${ctx.t("barlineDoubleDelta")}: +5 px/s`));
    assert.ok(rows[1].includes(`${ctx.t("barlineDoubleDelta")}: -999.1 px/s`));
  });

  test(`${lang} Kiai flash and high BPM align variable integer digit counts`, () => {
    const ctx = runtime(lang);
    aligned(ctx, ctx.formatEpilepsyFlashItems([
      { prevTime: 1000, time: 1100, hz: 3, intervalMs: 100, level: "warn" },
      { prevTime: 2000, time: 2001, hz: 1000, intervalMs: 1, level: "ok" }
    ]));
    const html = ctx.formatEpilepsyHighBpmItems([
      { start: 1000, end: 1100, bpm: 300, hz: 5, level: "warn" },
      { start: 2000, end: 2001, bpm: 1200, hz: 20, level: "ok" }
    ]);
    aligned(ctx, html);
    assert.ok(html.includes("300.000 BPM"));
    assert.ok(html.includes("1200.000 BPM"));
  });

  test(`${lang} sample sets, coordinates, red/green and slider settings align varying labels`, () => {
    const ctx = runtime(lang);
    aligned(ctx, ctx.formatSampleSetResult({ fileName: "[Oni].osu", timingIssues: [], objectIssues: [
      { time: 1000, objectType: "circle", field: "sampleIndex", sampleIndex: 2 },
      { time: 1001, objectType: "spinner", field: "sampleIndex", sampleIndex: 20 }
    ] }, ctx.t));
    aligned(ctx, ctx.formatSampleSetResult({ fileName: "[Oni].osu", objectIssues: [], timingIssues: [
      { time: 1000, lineType: "red", field: "sampleIndex", sampleIndex: 2 },
      { time: 6000000, lineType: "green", field: "sampleIndex", sampleIndex: 20 }
    ] }, ctx.t));
    aligned(ctx, ctx.formatCoordinateResult({ fileName: "[Oni].osu", issues: [
      { time: 1000, objectType: "circle", x: 0, y: 0 },
      { time: 1001, objectType: "slider", x: 100, y: 200 }
    ] }, ctx.t));
    aligned(ctx, ctx.formatRedGreenMatchResult({ fileName: "[Oni].osu", results: [
      { time: 1000, volumeMismatch: true, redVolume: 100, greenVolume: 80 },
      { time: 1001, kiaiMismatch: true, redKiai: true, greenKiai: false }
    ] }, ctx.t));
    aligned(ctx, ctx.formatSliderSettingsIssueDetail({ fileName: "[Oni].osu", issues: [
      { type: "sliderMultiplier", value: 1.2, expected: 1.4 },
      { type: "sliderTickRate", value: 2, expected: 1 }
    ] }, ctx.t));
  });

  test(`${lang} BG details align filenames and offsets across grouped diffs`, () => {
    const ctx = runtime(lang);
    const html = ctx.formatBgOffsetDetailGroups([
      { mapFileName: "[Oni].osu", normalizedFileName: "a.jpg", bgFileName: "a.jpg", xOffset: 1, yOffset: 2 },
      { mapFileName: "[Inner Oni].osu", normalizedFileName: "long.jpg", bgFileName: "背景<&>.jpg", xOffset: -123.5, yOffset: 0 }
    ], true, true, true, ctx.t);
    aligned(ctx, html);
    assert.ok(html.includes("背景&lt;&amp;&gt;.jpg"));
    assert.ok(html.includes("-123.5"));
    const extensions = ctx.formatBgOffsetResult([
      { fileName: "[Oni].osu", backgrounds: [{ fileName: "a.png", normalizedFileName: "a.png", imageType: "png", xOffset: 0, yOffset: 0 }] },
      { fileName: "[Inner Oni].osu", backgrounds: [{ fileName: "長い背景.jpg", normalizedFileName: "長い背景.jpg",
        imageType: "jpg", actualImageType: "png", imageTypeMismatch: true, xOffset: 0, yOffset: 0 }] }
    ], ctx.t).split(ctx.formatSectionTitle(ctx.t("bgExtensionCheckTitle")))[1];
    aligned(ctx, extensions);
  });

  test(`${lang} preview snap rows align across grouped diffs including missing timing and wheel data`, () => {
    const ctx = runtime(lang);
    const items = [
      { fileName: "[Kantan].osu", previewTime: 1000, snap: "1/4", diff: 1, level: "warn" },
      { fileName: "[Oni].osu", previewTime: 2000, snap: "1/16", diff: -10, level: "warn" },
      { fileName: "[Inner Oni].osu", previewTime: 3000, snap: null, diff: null, timingUnavailable: true, level: "warn" }
    ];
    const html = ctx.formatPreviewPointResult(items, ctx.t);
    const [summary, details] = html.split(ctx.formatSeparator());
    aligned(ctx, summary, 4);
    assert.doesNotMatch(details, /osu:\/\/edit|\[Kantan\]|\[Oni\]/);
    const wheels = items.slice(0, 2).map(item => ({ ...item, wheelResults: [
      { snap: item.snap, diff: item.diff, compatibility: "stableWheelOnly" }
    ] }));
    const wheelSection = ctx.formatPreviewPointResult(wheels, ctx.t)
      .split(ctx.formatSectionTitle(ctx.t("offsetWheelHeading")))[1];
    aligned(ctx, wheelSection);
  });

  test(`${lang} spread rapid changes and SV outliers keep numeric formats and align columns`, () => {
    const ctx = runtime(lang);
    const changes = [
      { fromTime: 1000, toTime: 1001, beforeSpeed: 100, afterSpeed: 120, delta: 20, ratio: 1.2, gapMs: 1 },
      { fromTime: 2000, toTime: 2100, beforeSpeed: 1200.5, afterSpeed: 2000, delta: 799.5, ratio: 2, gapMs: 100 }
    ];
    aligned(ctx, ctx.formatSpreadRapidScrollChanges([
      { fileName: "[Oni].osu", scrollSpeed: { rapidChanges: changes } }
    ], ctx.t));
    const outliers = [
      { time: 1000, actualSv: 1, expectedSv: 1.2, error: -0.2 },
      { time: 1001, actualSv: 12.345, expectedSv: 10, error: 2.345 }
    ];
    const table = ctx.formatSpreadLinearSvGradientTable([
      { startTime: 1000, endTime: 2000, startSv: 1, endSv: 2, type: "linear", status: "warn", outliers }
    ], ctx.t);
    const html = unwrapTextTables(table).split("\n").filter(line => line.startsWith('  <span class="result-warn">')).join("\n");
    aligned(ctx, html);
    assert.ok(html.includes("x12.345"));
    assert.ok(html.includes("x1.000"), "gradient details retain their existing three decimal places");
  });

  test(`${lang} BN timing detail rows align varying times and line types without changing filters`, () => {
    const ctx = runtime(lang);
    const point = (time, uninherited, beatLength) => ({ time, uninherited, beatLength });
    const items = [
      { type: "added", point: point(1000, 1, 500) },
      { type: "deleted", point: point(6000000, 0, -80) },
      { type: "changed", beforePoint: point(1001, 0, -100), afterPoint: point(1001, 0, -50) }
    ];
    aligned(ctx, ctx.formatBnTimingLineChanges(items, ctx.t), 3);
    const filtered = ctx.formatBnTimingLineChanges(items, ctx.t, { svChangeThreshold: "2" });
    aligned(ctx, filtered);
    assert.ok(!filtered.includes("SV 1 -> 2"));
    for (const format of ["formatBnTimingVolumeSections", "formatBnTimingKiaiSections"]) {
      aligned(ctx, ctx[format]([
        { start: 1000, end: 1001, beforeValue: 1, afterValue: 2 },
        { start: 6000000, end: 6000001, beforeValue: null, afterValue: 100 }
      ], ctx.t));
    }
  });
}
