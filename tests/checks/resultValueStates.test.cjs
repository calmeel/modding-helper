const { unwrapTextTables } = require("../helpers/textTables.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function runtime(lang) {
  const ctx = vm.createContext({ window: {} });
  const files = ["app/i18n.js", "app/formatters/common.js", "app/parsers/osuParser.js",
    "checks/spread/difficulty.js", "checks/spread/scrollTiming.js", "checks/spread/scrollSpeedCheck.js",
    "checks/misc/earlyNoteCheck.js", "checks/sv/sliderSettingsCheck.js"];
  for (const dir of ["spread", "misc", "sv", "volume", "kiai"]) {
    files.push(...fs.readdirSync(path.join(__dirname, "../../app/formatters", dir))
      .filter(file => file.endsWith(".js")).map(file => `app/formatters/${dir}/${file}`));
  }
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), ctx);
  ctx.t = key => ctx.window.i18n[lang][key] ?? key;
  return ctx;
}
const plain = html => html.replace(/<[^>]*>/g, "");
const rows = html => unwrapTextTables(html).split("\n").filter(line => line.includes(" | ")).slice(1)
  .map(line => line.split(" | "));
const dash = '<span class="ok">-</span>';
const error = text => `<span class="result-error">${text}</span>`;
const beatmap = (objects, timing = "0,500,4,2,0,100,1,0", settings = "") =>
  `[Difficulty]\n${settings}\n[TimingPoints]\n${timing}\n[HitObjects]\n${objects}`;

for (const lang of ["ja", "en"]) {
  test(`${lang} no previous difficulty differs from missing OD/HP data`, () => {
    const ctx = runtime(lang);
    const data = rows(ctx.formatSpreadOdHpTable([
      { fileName: "[Kantan].osu", od: 4, hp: 7 },
      { fileName: "[Futsuu].osu", od: null, hp: 6 },
      { fileName: "[Oni].osu", od: 8, hp: 5 }
    ], ctx.t));
    assert.equal(data[0][2].trim(), dash);
    assert.equal(data[0][4].trim(), dash);
    assert.equal(data[1][1].trim(), error(ctx.t("resultDataUnavailable")));
    assert.equal(data[1][2].trim(), error(ctx.t("resultDataUnavailable")));
    assert.equal(data[2][2].trim(), error(ctx.t("resultDataUnavailable")));
    assert.ok(data[1].at(-1).startsWith(error(ctx.t("resultDataUnavailable"))));
  });

  test(`${lang} no previous notes and a zero denominator use gray dashes, not error text`, () => {
    const ctx = runtime(lang);
    const data = rows(ctx.formatSpreadNoteCountTable([
      { fileName: "[Kantan].osu", noteCount: 0 }, { fileName: "[Futsuu].osu", noteCount: 100 }
    ], ctx.t));
    for (const index of [2, 3, 4]) assert.equal(data[0][index].trim(), dash);
    assert.equal(plain(data[1][2]).trim(), "+100");
    assert.equal(data[1][3].trim(), dash);
    assert.equal(data[1][4].trim(), dash);
    assert.ok(!data.flat().join("").includes("N/A"));
  });

  test(`${lang} empty, slider-only and spinner-only maps have no early-note target`, () => {
    const ctx = runtime(lang);
    for (const objects of ["", "256,192,1000,2,0,B|300:192,1,140", "256,192,1000,8,0,3000,0:0:0:0:"]) {
      const result = ctx.runEarlyNoteCheck(beatmap(objects), "[Oni].osu");
      assert.equal(result.level, "none");
      const data = rows(ctx.formatEarlyNoteSummaryTable([result], ctx.t))[0];
      for (const cell of data.slice(1)) assert.equal(cell.trim(), dash);
    }
    const result = ctx.runEarlyNoteCheck(beatmap(
      "256,192,1000,8,0,3000,0:0:0:0:\n256,192,5000,1,0,0:0:0:0:"
    ), "[Oni].osu");
    assert.equal(result.firstHitTime, 5000);
    assert.equal(plain(rows(ctx.formatEarlyNoteSummaryTable([result], ctx.t))[0][1]).trim(), "00:05:000");
  });

  test(`${lang} an early note with no valid red line shows a calculation error`, () => {
    const ctx = runtime(lang);
    const result = ctx.runEarlyNoteCheck(beatmap("256,192,1000,1,0", ""), "[Oni].osu");
    const data = rows(ctx.formatEarlyNoteSummaryTable([result], ctx.t))[0];
    assert.equal(plain(data[1]).trim(), "00:01:000");
    for (const cell of data.slice(2)) assert.equal(cell.trim(), error(ctx.t("resultCalculationError")));
    const detail = ctx.formatEarlyNoteIssueDetail(result, ctx.t);
    assert.ok(detail.includes(error(ctx.t("resultCalculationError"))));
    assert.ok(!detail.includes("N/A"));
  });

  test(`${lang} missing slider values and invalid calculations use distinct red messages`, () => {
    const ctx = runtime(lang);
    const result = ctx.runSliderSettingsCheck(beatmap("256,192,5000,1,0"), "[Oni].osu");
    const html = ctx.formatSliderSettingsSummaryTable([result], ctx.t);
    assert.ok(html.includes(error(ctx.t("resultDataUnavailable"))));
    assert.ok(!html.includes("N/A"));
    assert.ok(ctx.formatSliderSettingsIssueDetail(result, ctx.t).includes(error(ctx.t("resultDataUnavailable"))));
    const invalid = { ...result, tripletRatio: Infinity, sliderMultiplier: 0, sliderTickRate: NaN };
    const data = rows(ctx.formatSliderSettingsSummaryTable([invalid], ctx.t))[0];
    assert.equal(data[1].trim(), error(ctx.t("resultCalculationError")));
    assert.equal(plain(data[2]).trim(), lang === "ja" ? "0 (推奨: 1.4)" : "0 (Expected: 1.4)");
    assert.ok(data[3].includes(error(ctx.t("resultCalculationError"))));
  });

  test(`${lang} volume cells distinguish missing data from a non-finite value`, () => {
    const ctx = runtime(lang);
    const data = rows(ctx.formatVolumeCompareResult({ results: [{ start: 0, end: 1000, diff: 80, states: [
      { fileName: "[Kantan].osu", volume: null }, { fileName: "[Futsuu].osu", volume: 0 },
      { fileName: "[Oni].osu", volume: Infinity }
    ] }] }, ctx.t))[0];
    assert.equal(data[2].trim(), error(ctx.t("resultDataUnavailable")));
    assert.equal(data[3].trim(), "0%");
    assert.equal(data[4].trim(), error(ctx.t("resultCalculationError")));
  });

  test(`${lang} missing scroll inputs and invalid derived values are explained`, () => {
    const ctx = runtime(lang);
    for (const [text, key] of [
      [beatmap(""), "resultDataUnavailable"],
      [beatmap("256,192,1000,1,0", ""), "resultCalculationError"]
    ]) {
      const scrollSpeed = ctx.analyzeSpreadScrollSpeed(text);
      const html = ctx.formatSpreadScrollSpeedSummaryTable([{ fileName: "[Oni].osu", scrollSpeed }], ctx.t);
      assert.ok(html.includes(error(ctx.t(key))));
      assert.ok(!html.includes("N/A"));
      assert.ok(rows(html)[0].at(-1).startsWith(error(ctx.t(key))));
    }
    const html = ctx.formatSpreadLinearSvGradientTable([{ startTime: 0, endTime: 1000,
      startSv: Infinity, endSv: 2, status: "ok", type: "linear", outliers: [] }], ctx.t);
    assert.ok(rows(html)[0].at(-1).startsWith(error(ctx.t("resultCalculationError"))));
  });

  test(`${lang} numeric and timestamp calculation errors stay red inside yellow details`, () => {
    const ctx = runtime(lang);
    assert.equal(ctx.formatBarlineTimestampLink(NaN, ctx.t), error(ctx.t("resultCalculationError")));
    assert.equal(ctx.formatBarlineSpeed(Infinity, ctx.t), error(ctx.t("resultCalculationError")));
    assert.equal(ctx.formatUnappliedSvNumber(NaN, ctx.t), ctx.t("resultCalculationError"));
    assert.equal(ctx.formatResultNumber(Number.MAX_VALUE, ctx.t, value => String(value * 100)), ctx.t("resultCalculationError"));
    const html = ctx.formatSliderSettingsIssueDetail({ fileName: "[Oni].osu", issues: [
      { type: "sliderMultiplier", value: null, expected: 1.4 }
    ] }, ctx.t);
    assert.ok(html.includes('class="result-warn"'));
    assert.ok(html.includes(error(ctx.t("resultDataUnavailable"))));
    assert.ok(!html.includes("&lt;span"));
  });
}
