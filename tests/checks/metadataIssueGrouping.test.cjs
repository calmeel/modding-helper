const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const context = vm.createContext({ window: {} });
for (const file of [
  "app/i18n.js", "app/parsers/osuParser.js", "checks/metadata/metadataSymbolCheck.js",
  "checks/metadata/artistCheck.js", "checks/metadata/titleCheck.js",
  "app/formatters/common.js", "app/formatters/metadata/tags.js",
  "app/formatters/metadata/artistTitle.js"
]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), context);
}
context.sortResultsForDisplay = results => results;

const cases = [
  ["Artist spacing", "Artist", "artistSpacingCheck", "artistFormattingCheck",
    "artistNoSpacingIssues", "A  B", "C  D"],
  ["Artist formatting", "Artist", "artistFormattingCheck", null,
    "artistNoFormattingIssues", "A,B", "C,D"],
  ["Title spacing", "Title", "titleSpacingCheck", "titleMarkerCheck",
    "titleNoSpacingIssues", "A  B", "C  D"]
];

for (const [name, field, section, next, noIssues, common, different] of cases) {
  for (const lang of ["ja", "en"]) {
    test(`${name} groups identical findings and preserves distinct findings (${lang})`, () => {
      const t = key => context.window.i18n[lang][key];
      const check = field === "Artist" ? context.runArtistCheck : context.runTitleCheck;
      const format = field === "Artist" ? context.formatMultipleArtistResults : context.formatMultipleTitleResults;
      const result = (value, diff) => check(
        `[Metadata]\n${field}:${value}\n${field}Unicode:Clean\n`, `test [${diff}].osu`
      );
      const sectionText = results => {
        const output = format(results, t);
        const start = output.indexOf(t(section));
        return output.slice(start, next ? output.indexOf(t(next), start) : undefined);
      };
      const output = sectionText([
        result(common, "Kantan"), result(common, "Futsuu"),
        result(different, "Oni"), result("Clean", "Clean")
      ]);
      assert.ok(output.includes("[Kantan], [Futsuu]"));
      assert.ok(output.includes("[Oni]"));
      assert.ok(!output.includes("[Clean]"));
      assert.equal(output.split(`<code>${common}</code>`).length - 1, 1);
      assert.equal(output.split(`<code>${different}</code>`).length - 1, 1);
      assert.ok(sectionText([result("Clean", "Only")]).includes(t(noIssues)));
      assert.ok(!sectionText([result(common, "Only")]).includes("[Only]"));
    });
  }
}

test("Title spacing deduplicates identical contexts within a Diff but keeps fields separate", () => {
  const value = "まどかが吹　っ　切　れ　た";
  const results = ["Kantan", "Futsuu"].map(diff => context.runTitleCheck(
    `[Metadata]\nTitle:${value}\nTitleUnicode:${value}\n`, `test [${diff}].osu`
  ));
  const groups = context.groupMetadataIssueMessages(results, "spacingIssues", issue => [
    context.formatMetadataSpacingIssue(issue, key => context.window.i18n.ja[key])
  ]);
  assert.equal(groups.length, 2);
  for (const group of groups) {
    assert.equal(context.formatMetadataDiffHeader(group).join(""), "[Kantan], [Futsuu]");
  }
});

test("shared findings group even when a Diff has an additional finding", () => {
  const issue = { type: "fullWidthSpace", fieldName: "Title", context: "A　B" };
  const groups = context.groupMetadataIssueMessages([
    { fileName: "test [Kantan].osu", spacingIssues: [issue] },
    { fileName: "test [Futsuu].osu", spacingIssues: [issue, { ...issue, context: "C　D" }] }
  ], "spacingIssues", item => [context.formatMetadataSpacingIssue(item, key => key)]);
  assert.equal(groups.length, 2);
  assert.equal(context.formatMetadataDiffHeader(groups[0]).join(""), "[Kantan], [Futsuu]");
  assert.equal(context.formatMetadataDiffHeader(groups[1]).join(""), "[Futsuu]");
});
