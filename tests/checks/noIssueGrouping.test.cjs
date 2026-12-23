const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function runtime(lang) {
  const ctx = vm.createContext({ window: {} });
  for (const file of [
    "app/i18n.js", "app/formatters/common.js", "app/formatters/snapTiming.js",
    "checks/sv/barlineCheck.js", "app/formatters/sv/barline.js",
    "app/formatters/sv/unappliedSv.js", "app/formatters/sv/doubleSv.js",
    "app/formatters/sv/redGreenMatch.js", "app/formatters/volume/earlyVolume.js",
    "app/formatters/notes/sampleSet.js", "app/formatters/notes/offset.js",
    "app/formatters/notes/coordinates.js", "app/formatters/kiai/snap.js",
    "app/formatters/kiai/flash.js"
  ]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), ctx,
      { filename: file });
  }
  ctx.t = key => vm.runInContext(`i18n.${lang}`, ctx)[key] || key;
  return ctx;
}

function clean(name) {
  return {
    fileName: `song [${name}].osu`, groups: [], results: [], timingIssues: [],
    objectIssues: [], issues: [], counts: { center: 10, other: 0 },
    doubleBarlines: [], noteIssues: [], barlineIssues: []
  };
}

const snap = { time: 1001, type: "ON", diff: 1, snap: "1/4", level: "warn" };
const cases = [
  ["DoubleSv", "DoubleSv", "noDoubleSv", {
    groups: [{ items: [{ time: 1000, beatLength: -100, volume: 80 }] }]
  }],
  ["RedGreenMatch", "RedGreenMatch", "noRedGreenMismatch", {
    results: [{ time: 1000, volumeMismatch: true, redVolume: 80, greenVolume: 60 }]
  }],
  ["SvVolume", "SvVolume", "noSvVolumeIssues", {
    results: [{ time: 1000, hitTime: 1001, diff: 1, oldVolume: 80, newVolume: 60 }]
  }],
  ["SampleSet", "SampleSet", "noSampleSetIssues", {
    objectIssues: [{ time: 1000, objectType: "circle", field: "sampleIndex", sampleIndex: 2 }]
  }],
  ["SampleSet", "SampleSet", "noSampleSetIssues", {
    timingIssues: [{ time: 1000, lineType: "green", field: "sampleIndex", sampleIndex: 2 }]
  }],
  ["EpilepsyWarning", "EpilepsyWarning", "noEpilepsyWarningIssues", {
    flashIssues: [{ prevTime: 1000, time: 1100, hz: 10, intervalMs: 100, level: "warn" }]
  }],
  ["EpilepsyWarning", "EpilepsyWarning", "noEpilepsyWarningIssues", {
    bpmIssues: [{ start: 1000, end: 2000, bpm: 300, hz: 10, level: "warn" }]
  }],
  ["KiaiSnap", "KiaiSnap", "noKiaiSnap", { results: [snap] }],
  ["KiaiSnap", "KiaiSnap", "noKiaiSnap", { wheelResults: [snap] }],
  ["Shift", "Shift", "noOffset", { results: [snap] }],
  ["Shift", "Shift", "noOffset", { wheelResults: [snap] }],
  ["Shift", "Shift", "noOffset", {
    resnapAlternatives: [{ time: 1000, times: [1000, 1001] }]
  }],
  ["Coordinate", "Coordinate", "coordinateNoIssues", {
    issues: [{ time: 1000, objectType: "circle", x: 0, y: 0 }],
    counts: { center: 10, other: 1 }
  }]
];

for (const lang of ["ja", "en"]) {
  for (const [multiple, single, key, issue] of cases) {
    test(`${lang} ${multiple} groups clean diffs and retains individual details (${Object.keys(issue)})`, () => {
      const ctx = runtime(lang);
      const normalA = clean("Kantan");
      const normalB = clean("Muzukashii");
      const issueA = { ...clean("Futsuu"), ...issue };
      const issueB = { ...clean("Oni"), ...issue };
      const render = items => ctx[`formatMultiple${multiple}Results`](items, ctx.t);
      const header = [normalA, normalB].map(item => ctx.escapeHtml(ctx.getDifficultyNameText(item))).join(", ");
      const cleanBlock = `${header}\n\n${ctx.escapeHtml(ctx.t(key))}`;
      const html = render([issueB, normalB, issueA, normalA]);
      assert.ok(html.includes(cleanBlock), html);
      for (const item of [issueA, issueB]) {
        const details = ctx[`format${single}Result`](item, ctx.t);
        assert.ok(html.includes(details), "issue details must remain unchanged");
        assert.ok(!header.includes(ctx.getDifficultyName(item)));
      }
      const detailArea = multiple === "Coordinate" ? html.split(ctx.formatSeparator())[1] : html;
      for (const item of [normalA, normalB]) {
        assert.ok(!detailArea.includes(ctx.getDifficultyName(item)), "clean names must use the normal text color");
      }
      assert.ok(detailArea.indexOf(cleanBlock) < detailArea.indexOf(ctx.getDifficultyName(issueA)));
      assert.ok(detailArea.indexOf(ctx.getDifficultyName(issueA)) < detailArea.indexOf(ctx.getDifficultyName(issueB)));
      assert.ok(render([normalB, normalA]).endsWith(cleanBlock));
      assert.ok(render([normalA]).endsWith(`${ctx.escapeHtml(ctx.getDifficultyNameText(normalA))}\n\n${ctx.escapeHtml(ctx.t(key))}`));
      if (multiple !== "Coordinate") {
        assert.equal(render([issueB, issueA]), [issueA, issueB]
          .map(item => ctx[`format${single}Result`](item, ctx.t)).join("\n\n"));
      }
      assert.equal(render([]), ctx.t("noOsuFiles"));
    });
  }
}

test("grouped headers preserve manual order, registered names, escaping, and input arrays", () => {
  const ctx = runtime("ja");
  const items = [clean("Kantan"), clean("Futsuu"), clean("Oni")];
  ctx.window.__loadedDiffOrder = items.map(item => item.fileName).reverse();
  ctx.window.moddingHelperDifficultyNames = new Map([[items[2].fileName, '<Oni & "extra">']]);
  const html = ctx.formatMultipleDoubleSvResults(items, ctx.t);
  assert.equal(html, items.toReversed().map(item => ctx.escapeHtml(ctx.getDifficultyNameText(item))).join(", ") +
    `\n\n${ctx.t("noDoubleSv")}`);
  assert.ok(html.includes('&lt;Oni &amp; &quot;extra&quot;&gt;'));
  assert.deepEqual(items.map(item => item.fileName), ["Kantan", "Futsuu", "Oni"].map(name => clean(name).fileName));
});

const detached = { barlineTime: 1000, noteTime: 1001, barlineSpeed: 200, noteSpeed: 300, delta: 100 };
const unapplied = { targetTime: 1000, greenTime: 1001, offset: 1 };
const sections = [
  ["Barline", "doubleBarlines", "barlineNoDoubleBarline", "formatBarlineDoubleBarlineLines",
    { barlineTime: 1000, redLineTime: 1000, clients: ["stable", "lazer"] }],
  ["Barline", "negativeStartBarlineWarnings", "barlineNoNegativeStartBug", "formatBarlineNegativeStartWarningLines",
    { nextRedLineTime: 1000, stableLazerMessageKey: "barlineNoNegativeStartBug" }],
  ["Barline", "detachedBarlines", "barlineNoNoteBarlineSeparation", "formatBarlineNoteBarlineSeparationLines", detached],
  ["Barline", "intentionalDetachedBarlines", "barlineNoNoteBarlineSeparation", "formatBarlineNoteBarlineSeparationLines", detached],
  ["UnappliedSv", "noteIssues", "unappliedSvNoNoteIssues", null, { ...unapplied, targetType: "note" }],
  ["UnappliedSv", "barlineIssues", "unappliedSvNoBarlineIssues", null, { ...unapplied, targetType: "barline" }]
];

for (const lang of ["ja", "en"]) {
  for (const [multiple, field, key, lineFormatter, issue] of sections) {
    test(`${lang} ${field} groups each section independently without losing details`, () => {
      const ctx = runtime(lang);
      const items = [clean("Kantan"), clean("Futsuu"), clean("Muzukashii"), clean("Oni")];
      items[1][field] = [issue];
      items[3][field] = [issue];
      const render = values => ctx[`formatMultiple${multiple}Results`](values, ctx.t);
      const html = render(items);
      const cleanHeader = [items[0], items[2]].map(item => ctx.escapeHtml(ctx.getDifficultyNameText(item))).join(", ");
      assert.ok(html.includes(`${cleanHeader}\n\n${ctx.t(key)}`));
      for (const item of [items[0], items[2]]) {
        assert.ok(!html.includes(ctx.getDifficultyName(item)), "clean names must use the normal text color");
      }
      for (const item of [items[1], items[3]]) {
        const lines = lineFormatter ? ctx[lineFormatter](item, ctx.t)
          : [ctx.formatUnappliedSvIssueLine(issue, ctx.t)];
        assert.ok(html.includes([ctx.getDifficultyName(item), ...lines].join("\n")));
      }
      // Unaffected sections must still group every difficulty together.
      assert.ok(html.includes(items.map(item => ctx.escapeHtml(ctx.getDifficultyNameText(item))).join(", ")));
      assert.ok(render([clean("Kantan"), clean("Oni")]).includes(
        `[Kantan], [Oni]\n\n${ctx.t(key)}`));
      assert.equal(render([]), ctx.t("noOsuFiles"));
    });
  }
}
