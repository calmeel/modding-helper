const assert = require("node:assert/strict");
const vm = require("node:vm");
const { test } = require("node:test");
const { loadScripts } = require("../helpers/loadScripts.cjs");

const context = vm.createContext({ window: {}, localStorage: { getItem: () => "ja" } });
loadScripts(context, [
  "app/i18n.js", "app/parsers/osuParser.js", "checks/metadata/metadataSymbolCheck.js",
  "checks/metadata/artistCheck.js", "checks/metadata/titleCheck.js",
  "checks/metadata/data/sourceRules.js", "checks/metadata/sourceCheck.js",
  "checks/metadata/data/tagRules.js", "checks/metadata/tagCheck.js",
  "checks/metadata/data/contentPermissionRules.js", "checks/metadata/contentPermissionCheck.js",
  "app/formatters/common.js", "app/formatters/metadata/artistTitle.js",
  "app/formatters/metadata/source.js", "app/formatters/metadata/tags.js",
  "app/formatters/metadata/contentPermission.js"
]);
context.sortResultsForDisplay = results => results;
const name = diff => `test [${diff}].osu`;
const symbol = { type: "metadataSymbolReplacement", symbol: "★", original: "A★B",
  romanised: "A★B", expectedList: ["*"], fieldName: "Title" };
const fixtures = {
  Artist: { artist: "A  B", artistUnicode: "A★B", symbolIssues: [symbol],
    spacingIssues: [{ type: "multipleHalfWidthSpaces", fieldName: "Artist", context: "A  B" }],
    formattingIssues: [{ marker: "A,B", expected: "A, B", context: "A,B" }] },
  Title: { title: "A  B", titleUnicode: "A★B", symbolIssues: [symbol],
    spacingIssues: [{ type: "multipleHalfWidthSpaces", fieldName: "Title", context: "A  B" }],
    markerIssues: [{ marker: "TV size", expected: "TV Size", fieldName: "Title" }] },
  Source: { source: "Touhou Test", expected: "Touhou Test!", type: "typo", level: "warn",
    sourceFormatting: { expected: "Touhou Test!" } },
  Tag: { tags: "jpop  remiz rock rock", normalizedTags: "jpop remiz rock rock",
    results: [{ type: "multipleSpaces", context: "jpop  remiz" }],
    duplicateTags: [{ tag: "rock", count: 2 }],
    metadataDuplicateTags: [{ tag: "rock", fields: ["Title"], metadataVariants: ["rock"] }],
    spellingSuggestions: [{ tag: "remiz", suggestion: "remix" }],
    relatedSuggestions: [{ present: ["jpop"], suggestions: ["j-pop"] }],
    metadataSuggestions: [{ fields: ["Title"], marker: "TV Size", suggestions: ["tv"] }],
    sourceSuggestions: [{ source: "Test", suggestions: ["test"] }] },
  ContentPermission: { results: ["disallowedArtist", "personalBan", "pastDmca"].map(category => ({
    category, level: "warn", title: category, messageJa: `Notice ${category}`,
    matchedFields: [{ field: "artist", keywords: ["Test"] }]
  })) }
};

for (const lang of ["ja", "en"]) {
  const t = key => context.window.i18n[lang][key] || key;
  for (const [tab, fixture] of Object.entries(fixtures)) {
    const format = results => context[`formatMultiple${tab}Results`](results, t);
    const result = diff => ({ ...fixture, fileName: name(diff) });
    test(`${tab} omits Diff names for all shared findings and a single Diff (${lang})`, () => {
      for (const results of [[result("Kantan")], [result("Kantan"), result("Futsuu")]]) {
        const output = format(results);
        assert.ok(!output.includes("[Kantan]"), output);
        assert.ok(!output.includes("[Futsuu]"), output);
      }
    });
    test(`${tab} keeps affected Diff names when another Diff has different content (${lang})`, () => {
      const other = { fileName: name("Oni"), artist: "Other", title: "Other", source: "Other",
        tags: "other", normalizedTags: "other", results: [] };
      const output = format([result("Kantan"), result("Futsuu"), other]);
      assert.ok(output.includes("[Kantan], [Futsuu]"), output);
      // Permission checks must count even Diffs with no findings in the denominator.
      if (tab === "ContentPermission") assert.ok(!output.includes("[Oni]"), output);
    });
  }
}

test("Tag token view keeps names when normalization hides whitespace differences", () => {
  const results = ["a b", "a  b"].map((tags, i) => context.runTagCheck(
    `[Metadata]\nTags:${tags}\n`, name(i ? "Futsuu" : "Kantan")
  ));
  const output = context.formatTagTokenView(results, key => key);
  assert.ok(output.includes("[Kantan], [Futsuu]"));
});

test("repeated filenames cannot hide a subset's Diff header", () => {
  const output = context.formatMetadataDiffHeader(
    { fileNames: [name("Kantan"), name("Kantan")] },
    [{ fileName: name("Kantan") }, { fileName: name("Futsuu") }]
  ).join("\n");
  assert.equal(output, "[Kantan]\n");
});
