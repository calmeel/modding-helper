const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function runtime(lang) {
  const ctx = vm.createContext({ window: {} });
  const files = ["app/i18n.js", "app/formatters/common.js",
    "checks/spread/difficulty.js", "checks/spread/scrollSpeedCheck.js", "checks/notes/sampleSetCheck.js"];
  for (const dir of ["kiai", "misc", "notes", "spread", "sv", "volume"]) {
    files.push(...fs.readdirSync(path.join(__dirname, "../../app/formatters", dir))
      .filter(file => file.endsWith(".js")).map(file => `app/formatters/${dir}/${file}`));
  }
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), ctx);
  ctx.t = key => ctx.window.i18n[lang][key] ?? key;
  return ctx;
}

// Check the rendered columns against the divider, including its final column.
function tableFits(ctx, html) {
  const lines = html.replace(/<[^>]*>/g, "").split("\n");
  const dividerIndex = lines.findIndex(line => /^-+(?:\+-+)+$/.test(line));
  assert.ok(dividerIndex > 0, html);
  const widths = lines[dividerIndex].split("-+-").map(cell => cell.length);
  const rows = [lines[dividerIndex - 1], ...lines.slice(dividerIndex + 1)
    .filter(line => line.includes(" | "))].map(line => line.split(" | "));
  if (rows[0].at(-1).trim() === ctx.t("status")) {
    for (const row of rows) assert.equal(row.at(-1), row.at(-1).trimStart(), "Status must be left aligned");
    for (const line of html.split("\n").filter(line => line.includes(" | "))) {
      const cell = line.split(" | ").at(-1);
      if (cell.replace(/<[^>]*>/g, "").trim() === "OK") {
        assert.match(cell, /<span class="ok">OK\s*<\/span>/);
      }
    }
  }
  widths.forEach((width, index) => {
    assert.equal(width, Math.max(...rows.map(row => ctx.getDetailCellWidth(row[index].trim()))), html);
    for (const row of rows) {
      assert.equal(row.length, widths.length, html);
      if (index < widths.length - 1) assert.equal(ctx.getDetailCellWidth(row[index]), width, html);
    }
  });
}

for (const lang of ["ja", "en"]) {
  test(`${lang} translated table labels and unknown values follow the selected language`, () => {
    const ctx = runtime(lang);
    const ja = lang === "ja";
    const items = [{ fileName: "[Oni].osu", finishers: [{ time: 1000, kind: "D" }] },
      { fileName: "[Inner Oni].osu", finishers: [{ time: 1000, kind: "D" }] }];
    const finishers = ctx.formatSpreadFinishersTable(items, ctx.t);
    assert.ok(finishers.includes(ja ? "時刻" : "Time"));
    assert.equal(ctx.formatSpreadRestMomentCategory("unknown", ctx.t), ja ? "判定不能" : "Unknown");
    assert.equal(ctx.t("status"), ja ? "判定" : "Status");
    assert.equal(ctx.t("offsetSummaryAction"), ja ? "再スナップ" : "Resnap with");
    assert.equal(ctx.t("offsetSummaryUnknown"), ja ? "スナップ不明" : "Unknown snap");
    assert.equal(ctx.t("errorPrefix"), ja ? "エラー:" : "Error:");
    const item = { time: 1000, lineType: "red", field: "sampleSet", sampleSet: 9, sampleSetName: "Unknown(9)" };
    const samples = ctx.formatSampleSetResult({ fileName: "[Oni].osu", timingIssues: [item], objectIssues: [] }, ctx.t);
    const unknown = ja ? "不明(9)" : "Unknown(9)";
    assert.ok(samples.includes(unknown));
    const match = ctx.formatRedGreenMatchResult({ fileName: "[Oni].osu", results: [{ time: 1000,
      sampleSetMismatch: true, redSampleSet: 9, greenSampleSet: 1 }] }, ctx.t);
    assert.ok(match.includes(unknown));
    assert.ok(match.includes("Normal"));
    assert.equal(item.sampleSetName, "Unknown(9)");
    assert.equal(ctx.getDifficultyNameText(null), "[Unknown]");
  });

  test(`${lang} missing scroll events gray only the hyphens, keeping delimiters outside colour spans`, () => {
    const ctx = runtime(lang);
    const items = [{ fileName: "[Kantan].osu" }, { fileName: "[Oni].osu" }];
    const group = { items: [{ fileName: items[1].fileName, event: {
      beforeSpeed: 932, afterSpeed: 1720, delta: 788, ratio: 1.845, gapMs: 684
    } }] };
    for (const format of ["formatSpreadScrollSpeedProgressionEventTable", "formatSpreadScrollChangeConsistencyTable"]) {
      const html = ctx[format](group, items, ctx.t);
      const rows = html.split("\n").slice(2);
      const cells = rows[0].split(" | ").slice(1);
      for (const cell of cells) assert.equal(cell.trim(), '<span class="ok">-</span>');
      assert.ok(!rows[1].includes('class="ok"'));
      for (const span of html.matchAll(/<span[^>]*>(.*?)<\/span>/g)) assert.ok(!span[1].includes("|"));
    }
  });

  test(`${lang} all text tables size dividers and padding to headings and complete data`, () => {
    const ctx = runtime(lang);
    // The short-only case also detects arbitrary minimum widths.
    for (const names of [["Oni"], ["Oni", "日本語<&>の長い難易度名"]]) {
      const items = names.map((name, index) => ({
        fileName: `song [${name}].osu`, actualFileName: `${name}.osu`, matches: index === 0,
        counts: { whistle: index ? 123456789012345 : 1, clap: 2, both: 0,
          center: index ? 123456789012345 : 3, other: 0 }, issues: [],
        firstHitTime: index ? 6000000 : 1, bpm: 120, sv: 1, visibleTime: 20,
        positionPercent: 50, level: index ? "warn" : "ok",
        tripletRatio: 0.1, sliderMultiplier: 1.4, sliderTickRate: 1, expectedTickRate: 1,
        noteCount: index ? 123456789 : 1, od: 5, hp: 5, totalDuration: 1234,
        summary: { status: "resnap", snapped: 1, shifted: 2, unknown: 0,
          usedSnaps: [4, 8, 16, 32, 64, 128], resnapDivisor: 128, compatibility: 1 },
        scrollSpeed: { sliderMultiplier: 1.4, summary: {
          minSpeed: 1, maxSpeed: 2000, percentile90Speed: 1500, deltaSpeed: 1999,
          ratio: 2000, minSv: 1, maxSv: 2 } },
        finishers: [{ time: 1000, kind: "D" }, { time: 6000000, kind: "K" }]
      }));
      const event = { beforeSpeed: 1, afterSpeed: 2000, delta: 1999, ratio: 2000, gapMs: 100 };
      const group = { items: [{ fileName: items[0].fileName, event }],
        measuresByFileName: new Map(items.map(item => [item.fileName, { noteCount: item.noteCount }])) };
      const tables = [
        ctx.formatClapWhistleSummaryTable(items, ctx.t),
        ctx.formatMultipleCoordinateResults(items, ctx.t).split(ctx.formatSeparator())[0],
        ctx.formatOffsetSnapSummary(items, ctx.t),
        ctx.formatKiaiDurationTable(items, ctx.t),
        ctx.formatEarlyNoteSummaryTable(items, ctx.t),
        ctx.formatOsuFileNameSummaryTable(items, ctx.t),
        ctx.formatSliderSettingsSummaryTable(items, ctx.t),
        ctx.formatSpreadDensityGroupTable(group, items, ctx.t),
        ctx.formatSpreadOdHpTable(items, ctx.t),
        ctx.formatSpreadNoteCountTable(items, ctx.t),
        ctx.formatSpreadScrollSpeedSummaryTable(items, ctx.t),
        ctx.formatSpreadScrollChangeConsistencyTable(group, items, ctx.t),
        ctx.formatSpreadScrollSpeedProgressionEventTable(group, items, ctx.t),
        ctx.formatSpreadFinisherTimeTable([1000, 6000000], items, ctx.t),
        ctx.formatKiaiMismatchTable([{ start: 1, end: 6000000,
          states: items.map(item => ({ fileName: item.fileName, kiai: false })) }], items, ctx.t),
        ctx.formatVolumeCompareResult({ results: [{ start: 1, end: 6000000, diff: 100,
          states: items.map(item => ({ fileName: item.fileName, volume: 100 })) }] }, ctx.t),
        ctx.formatSpreadLinearSvGradientTable([{ startTime: 1, endTime: 6000000,
          startSv: 1, endSv: 2, type: "linear", status: "ok", outliers: [] }], ctx.t),
        ctx.formatBgOffsetTable(items.map((item, index) => ({ mapFileName: item.fileName,
          diff: ctx.getDifficultyNameText(item.fileName), normalizedFileName: "a.jpg",
          bgFileName: index ? "背景<&>.jpg" : "a.jpg", imageType: "jpg",
          actualImageType: "jpeg", xOffset: index ? 12345 : 0, yOffset: 0 })), ctx.t)
      ];
      for (const table of tables) tableFits(ctx, table);
    }
  });

  test(`${lang} order controls size their columns from translated selections`, () => {
    const ctx = runtime(lang);
    const items = [{ fileName: "song [Oni].osu" }, { fileName: "song [Kantan].osu" }];
    const html = ctx.formatSpreadDiffOrderTable(items, ctx.t, null, {}, [items[0].fileName]);
    const widths = html.split("\n")[1].split("-+-").map(cell => cell.length);
    const selects = [...html.matchAll(/<select[^>]*style="width:(\d+)ch"[^>]*>(.*?)<\/select>/g)];
    assert.equal(selects.length, 2);
    assert.equal(widths[3], Math.max(ctx.visibleWidth(ctx.t("spreadOrderCategory")), ctx.visibleWidth("Kantan") + 3,
      ctx.visibleWidth(ctx.t("spreadExcludeFromAnalysis")) + 3));
    for (const select of selects) assert.equal(Number(select[1]), widths[3]);
    assert.ok(html.includes(`class="spread-order-move" style="width:${widths[1]}ch"`));
  });
}
