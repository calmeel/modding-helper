const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const context = vm.createContext({ window: {} });
for (const file of [
  "app/i18n.js", "checks/metadata/data/tagRules.js", "checks/metadata/tagCheck.js",
  "app/formatters/common.js", "app/formatters/metadata/tags.js"
]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), context);
}
context.sortResultsForDisplay = results => results;

function check(tags, diff, source = "") {
  return context.runTagCheck(`[Metadata]\nTags:${tags}\nSource:${source}\n`, `test [${diff}].osu`);
}

function render(results, section, next, lang) {
  const t = key => context.window.i18n[lang][key];
  const output = context.formatMultipleTagResults(results, t);
  return output.slice(output.indexOf(t(section)), output.indexOf(t(next)));
}

for (const lang of ["ja", "en"]) {
  for (const [name, section, next, tags, extra, marker] of [
    ["duplicate", "tagDuplicateCheck", "tagMetadataDuplicateCheck", "rock rock", " piano piano", "<code>rock</code>"],
    ["spelling", "tagSpellingCheck", "tagRelatedCheck", "remiz", " pianoo", "<code>remiz</code>"],
    ["related", "tagRelatedCheck", "tagMetadataRelatedCheck", "jpop", " kpop", "<code>j-pop</code>"]
  ]) {
    test(`${name} findings group across different Tags and retain additional findings (${lang})`, () => {
      const output = render([
        check(`${tags} guitar`, "Kantan"), check(`${tags}${extra}`, "Futsuu"),
        check("instrumental", "Clean")
      ], section, next, lang);
      assert.ok(output.includes("[Kantan], [Futsuu]"));
      assert.equal(output.split(marker).length - 1, 1);
      assert.equal(output.split("[Futsuu]").length - 1, 2);
      assert.ok(!output.includes("[Clean]"));
    });
  }

  test(`duplicate counts and spelling variants remain separate (${lang})`, () => {
    const output = render([
      check("rock rock", "Kantan"), check("rock rock rock", "Futsuu"),
      check("Rock rock", "Oni")
    ], "tagDuplicateCheck", "tagMetadataDuplicateCheck", lang);
    assert.ok(!output.includes("[Kantan], [Futsuu]"));
    assert.ok(output.includes("[Kantan]"));
    assert.ok(output.includes("[Futsuu]"));
    assert.ok(output.includes("[Oni]"));
    assert.ok(output.includes("<code>Rock</code>"));
  });

  test(`related candidates preserve Source differences and do not lose later results (${lang})`, () => {
    const output = render([
      check("jpop", "Kantan", "j-pop pop"),
      check("jpop", "Futsuu", ""),
      check("jpop", "Oni", "pop")
    ], "tagRelatedCheck", "tagMetadataRelatedCheck", lang);
    assert.ok(!output.includes("[Kantan]"));
    assert.ok(output.includes("[Futsuu]"));
    assert.ok(output.includes("[Oni]"));
    assert.ok(!output.includes("[Futsuu], [Oni]"));
    assert.equal(output.split("<code>j-pop</code>").length - 1, 2);
    assert.equal(output.split("<code>pop</code>").length - 1, 1);
    assert.ok(output.includes(context.window.i18n[lang].tagAlreadyIncludedInSource));
  });

  test(`related evidence stays separate even when proposed additions match (${lang})`, () => {
    const output = render([
      check("jpop", "Kantan", "pop"), check("jpop pop", "Futsuu")
    ], "tagRelatedCheck", "tagMetadataRelatedCheck", lang);
    assert.ok(!output.includes("[Kantan], [Futsuu]"));
    assert.equal(output.split("<code>j-pop</code>").length - 1, 2);
  });
}

test("duplicate variants group regardless of their order", () => {
  const output = render([
    check("Rock rock", "Kantan"), check("rock Rock", "Futsuu")
  ], "tagDuplicateCheck", "tagMetadataDuplicateCheck", "ja");
  assert.ok(output.includes("[Kantan], [Futsuu]"));
  assert.equal(output.split("<code>Rock</code>").length - 1, 1);
});
