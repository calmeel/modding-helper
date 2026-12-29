const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const context = vm.createContext({ window: {} });
// Verify the value within its Diff block, including when several findings share a heading.
function assertDiffValue(output, names, value) {
  const start = output.indexOf(names + "\n\n");
  assert.ok(start >= 0, output);
  const body = output.slice(start + names.length + 2).split(/\n\[[^\n]+\]\n/)[0];
  assert.ok(body.includes(value), body);
}

for (const file of [
  "app/i18n.js", "app/parsers/osuParser.js", "checks/metadata/metadataSymbolCheck.js",
  "checks/metadata/artistCheck.js", "checks/metadata/titleCheck.js",
  "checks/metadata/data/sourceRules.js", "checks/metadata/sourceCheck.js",
  "checks/metadata/data/tagRules.js", "checks/metadata/tagCheck.js",
  "app/formatters/common.js", "app/formatters/metadata/artistTitle.js",
  "app/formatters/metadata/source.js", "app/formatters/metadata/tags.js"
]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), context);
context.sortResultsForDisplay = results => results;

const fileName = diff => `test [${diff}].osu`;
const checkTags = (tags, diff) => context.runTagCheck(`[Metadata]\nTags:${tags}\n`, fileName(diff));
function section(output, first, next, t) {
  return output.slice(output.indexOf(t(first)), output.indexOf(t(next)));
}

for (const lang of ["ja", "en"]) {
  const t = key => {
    assert.ok(context.window.i18n[lang][key], `${lang}: ${key}`);
    return context.window.i18n[lang][key];
  };
  for (const label of ["Artist", "Title", "Source"]) {
    test(`${label} consistency groups values and handles empty values (${lang})`, () => {
      const key = label.toLowerCase();
      const check = context[`run${label}Check`];
      const format = context[`formatMultiple${label}Results`];
      const make = (value, diff) => check(
        `[Metadata]\n${label}:${value}\n${label}Unicode:Shared\n`, fileName(diff)
      );
      const results = [make("", "Muzukashii"), make("Cosmic Radio 2025", "Oni"), make("Cosmic Radio 2025", "Inner Oni")];
      const next = label === "Source" ? "sourceCheckTitle" : "metadataSymbolRomanisationCheck";
      const output = section(format(results, t), `${key}ConsistencyCheck`, next, t);
      assertDiffValue(output, "[Muzukashii]", t("metadataEmptyValue"));
      assertDiffValue(output, "[Oni], [Inner Oni]", "<code>Cosmic Radio 2025</code>");
      assert.ok(!output.includes("Shared"));
      assert.ok(!output.includes(t("baseDiff")));
      assert.equal((output.match(/result-separator-line/g) ?? []).length, 1);
    });
  }

  for (const label of ["Artist", "Title", "Source", "Tag"]) {
    test(`${label} hides the consistency section and its separator without mismatches (${lang})`, () => {
      const key = label.toLowerCase();
      const field = label === "Tag" ? "Tags" : label;
      const make = (value, diff) => context[`run${label}Check`](
        `[Metadata]\n${field}:${value}\n${label}Unicode:Shared\n`, fileName(diff)
      );
      const format = context[`formatMultiple${label}Results`];
      const first = label === "Tag" ? "tagTokenView" : "metadataFieldView";
      const next = label === "Source" ? "sourceCheckTitle"
        : label === "Tag" ? "tagSpacingCheck" : "metadataSymbolRomanisationCheck";
      const mismatch = format([make("Same", "A"), make("Other", "B")], t);
      assert.ok(mismatch.includes(t(`${key}ConsistencyCheck`)));
      assert.ok(mismatch.includes(t(`${key}MismatchFound`)));
      const separatorCount = output => (output.match(/result-separator-line/g) ?? []).length;

      for (const results of [
        [make("Same", "A"), make("Same", "B")],
        [make("Same", "Only")],
        [make("", "A"), make("", "B")]
      ]) {
        const output = format(results, t);
        assert.ok(!output.includes(t(`${key}ConsistencyCheck`)), output);
        assert.ok(!output.includes(t(`${key}NoMismatch`)), output);
        assert.ok(!output.includes(t("diffConsistencySingle")), output);
        assert.ok(output.includes(t(first)), output);
        assert.ok(output.includes(t(next)), output);
        assert.equal(separatorCount(output), separatorCount(mismatch) - 1);
        assert.equal(separatorCount(output.slice(0, output.indexOf(t(next)))), 1);
      }
    });
  }

  for (const label of ["Artist", "Title"]) {
    test(`${label} and Unicode values group independently and escape HTML (${lang})`, () => {
      const key = label.toLowerCase();
      const check = context[`run${label}Check`];
      const results = [["A", "<字>", "Kantan"], ["A", "別", "Futsuu"], ["B", "<字>", "Oni"]]
        .map(([value, unicode, diff]) => check(`[Metadata]\n${label}:${value}\n${label}Unicode:${unicode}`, fileName(diff)));
      const output = section(context[`formatMultiple${label}Results`](results, t), `${key}ConsistencyCheck`, "metadataSymbolRomanisationCheck", t);
      assertDiffValue(output, "[Kantan], [Futsuu]", "<code>A</code>");
      assertDiffValue(output, "[Kantan], [Oni]", "<code>&lt;字&gt;</code>");
      assert.ok(!output.includes("<字>"));
    });
  }

  const renderTags = results => section(context.formatMultipleTagResults(results, t), "tagConsistencyCheck", "tagSpacingCheck", t);
  test(`Tags list missing tokens by group without choosing a majority (${lang})`, () => {
    const output = renderTags([
      checkTags("Shared cosmic radio 2025 muse dash", "Muzukashii"),
      checkTags("Shared peroperogames cosmicradio2025", "Oni"),
      checkTags("Shared peroperogames cosmicradio2025", "Inner Oni")
    ]);
    assertDiffValue(output, "[Muzukashii]", "<code>peroperogames</code> <code>cosmicradio2025</code>");
    assertDiffValue(output, "[Oni], [Inner Oni]", "<code>cosmic</code> <code>radio</code> <code>2025</code> <code>muse</code> <code>dash</code>");
    assert.ok(!output.includes("Shared"));
    assert.ok(!output.includes(t("baseDiff")));
    assert.equal((output.match(/result-separator-line/g) ?? []).length, 1);
  });

  test(`Tags group each type of difference across three Diffs (${lang})`, () => {
    const output = renderTags([
      checkTags("A b", "Kantan"), checkTags("A b", "Futsuu"), checkTags("b  a a", "Oni")
    ]);
    for (const key of ["tagCaseDifference", "tagOrderDifference", "tagSpacingDifference", "tagCountDifference"]) {
      assert.ok(output.includes(t(key)), key);
    }
    assert.ok(!output.includes(t("tagMissingAcrossDiffs")));
    assertDiffValue(output, "[Kantan], [Futsuu]", "<code>A</code>");
    assertDiffValue(output, "[Kantan], [Futsuu]", "1");
    assertDiffValue(output, "[Oni]", "2");
  });

  test(`Tags do not hide differences when a first Diff is empty (${lang})`, () => {
    const output = renderTags([checkTags("", "Empty"), checkTags("A b", "Oni"), checkTags("b a", "Inner Oni")]);
    assertDiffValue(output, "[Empty]", "<code>A</code> <code>b</code>");
    assert.ok(output.includes(t("tagCaseDifference")));
    assert.ok(output.includes(t("tagOrderDifference")));
    assertDiffValue(output, "[Oni]", "<code>A b</code>");
    assertDiffValue(output, "[Inner Oni]", "<code>b a</code>");
  });
}
