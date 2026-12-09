const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const context = vm.createContext({ window: {} });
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
      assert.ok(output.includes(`[Muzukashii]: ${t("metadataEmptyValue")}`));
      assert.ok(output.includes("[Oni], [Inner Oni]: <code>Cosmic Radio 2025</code>"));
      assert.ok(!output.includes("Shared"));
      assert.ok(!output.includes(t("baseDiff")));
      assert.equal((output.match(/result-separator-line/g) ?? []).length, 1);
      const same = section(format([make("Same", "A"), make("Same", "B")], t), `${key}ConsistencyCheck`, next, t);
      assert.ok(same.includes(t(`${key}NoMismatch`)));
      assert.ok(!same.includes("[A]"));
      const single = section(format([make("Same", "Only")], t), `${key}ConsistencyCheck`, next, t);
      assert.ok(single.includes(t("diffConsistencySingle")));
    });
  }

  for (const label of ["Artist", "Title"]) {
    test(`${label} and Unicode values group independently and escape HTML (${lang})`, () => {
      const key = label.toLowerCase();
      const check = context[`run${label}Check`];
      const results = [["A", "<字>", "Kantan"], ["A", "別", "Futsuu"], ["B", "<字>", "Oni"]]
        .map(([value, unicode, diff]) => check(`[Metadata]\n${label}:${value}\n${label}Unicode:${unicode}`, fileName(diff)));
      const output = section(context[`formatMultiple${label}Results`](results, t), `${key}ConsistencyCheck`, "metadataSymbolRomanisationCheck", t);
      assert.ok(output.includes("[Kantan], [Futsuu]: <code>A</code>"));
      assert.ok(output.includes("[Kantan], [Oni]: <code>&lt;字&gt;</code>"));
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
    assert.ok(output.includes("[Muzukashii]: <code>peroperogames</code> <code>cosmicradio2025</code>"));
    assert.ok(output.includes("[Oni], [Inner Oni]: <code>cosmic</code> <code>radio</code> <code>2025</code> <code>muse</code> <code>dash</code>"));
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
    assert.ok(output.includes("[Kantan], [Futsuu]: <code>A</code>"));
    assert.ok(output.includes("[Kantan], [Futsuu]: 1"));
    assert.ok(output.includes("[Oni]: 2"));
  });

  test(`Tags do not hide differences when a first Diff is empty (${lang})`, () => {
    const output = renderTags([checkTags("", "Empty"), checkTags("A b", "Oni"), checkTags("b a", "Inner Oni")]);
    assert.ok(output.includes("[Empty]: <code>A</code> <code>b</code>"));
    assert.ok(output.includes(t("tagCaseDifference")));
    assert.ok(output.includes(t("tagOrderDifference")));
    assert.ok(output.includes("[Oni]: <code>A b</code>"));
    assert.ok(output.includes("[Inner Oni]: <code>b a</code>"));
  });
}
