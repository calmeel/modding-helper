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

const sections = [
  ["Artist", "metadataSymbolRomanisationCheck", "symbolIssues", marker => ({ ...symbol, original: marker })],
  ["Artist", "artistSpacingCheck", "spacingIssues", marker => ({
    type: "multipleHalfWidthSpaces", fieldName: "Artist", context: marker
  })],
  ["Artist", "artistFormattingCheck", "formattingIssues", marker => ({ marker, context: marker, expected: "Fixed" })],
  ["Title", "metadataSymbolRomanisationCheck", "symbolIssues", marker => ({ ...symbol, original: marker })],
  ["Title", "titleSpacingCheck", "spacingIssues", marker => ({
    type: "fullWidthSpace", fieldName: "Title", context: marker
  })],
  ["Title", "titleMarkerCheck", "markerIssues", marker => ({ marker, expected: "Fixed", fieldName: "Title" })],
  ["Tag", "tagSpacingCheck", "results", marker => ({ type: "multipleSpaces", context: marker })],
  ["Tag", "tagDuplicateCheck", "duplicateTags", marker => ({ tag: marker, count: 2 })],
  ["Tag", "tagMetadataDuplicateCheck", "metadataDuplicateTags", marker => ({
    tag: marker, fields: ["Title"], metadataVariants: [marker]
  })],
  ["Tag", "tagSpellingCheck", "spellingSuggestions", marker => ({ tag: marker, suggestion: "Fixed" })],
  ["Tag", "tagRelatedCheck", "relatedSuggestions", marker => ({ present: [marker], suggestions: ["addition"] })],
  ["Tag", "tagMetadataRelatedCheck", "metadataSuggestions", marker => ({
    fields: ["Title"], marker, suggestions: ["addition"]
  })],
  ["Tag", "tagSourceRelatedCheck", "sourceSuggestions", marker => ({ source: marker, suggestions: ["addition"] })],
  ...["disallowedArtist", "personalBan", "pastDmca"].map((category, index) => [
    "ContentPermission", ["contentPermissionOfficial", "contentPermissionGuidelines", "contentPermissionPastDmca"][index],
    "results", marker => ({ category, level: "warn", title: marker,
      messageJa: marker, messageEn: marker,
      matchedFields: [{ field: "artist", keywords: [marker] }],
      links: [{ label: marker, url: `https://example.com/${marker}` }]
    })
  ])
];

for (const lang of ["ja", "en"]) {
  for (const [tab, section, key, makeIssue] of sections) {
    test(`${tab}/${section} groups nonadjacent findings by Diff set without losing details (${lang})`, () => {
      context.localStorage = { getItem: () => lang };
      const t = key => context.window.i18n[lang][key] || key;
      const first = makeIssue("FirstRecord");
      const second = makeIssue("SecondRecord");
      const overlap = makeIssue("OverlapRecord");
      const common = makeIssue("CommonRecord");
      const results = [
        ["Kantan", [first, overlap, second, common]],
        ["Futsuu", [first, second, common]],
        ["Oni", [overlap, common]],
        ["Inner", [common]]
      ].map(([diff, issues]) => ({ ...fixtures[tab], fileName: name(diff), [key]: issues }));
      const output = context[`formatMultiple${tab}Results`](results, t);
      const start = output.indexOf(t(section));
      assert.ok(start >= 0);
      const end = output.indexOf('<span class="result-separator-line">', start);
      const text = output.slice(start, end < 0 ? undefined : end);
      assert.equal(text.split("[Kantan], [Futsuu]").length - 1, 1, text);
      assert.equal(text.split("[Kantan], [Oni]").length - 1, 1, text);
      assert.ok(!text.includes("[Inner]"), text);
      const commonAt = text.indexOf("CommonRecord");
      const firstHeader = text.indexOf("[Kantan], [Futsuu]");
      const nextHeader = text.indexOf("[Kantan], [Oni]");
      assert.ok(commonAt >= 0 && commonAt < firstHeader, text);
      const shared = text.slice(firstHeader, nextHeader);
      assert.ok(shared.includes("FirstRecord") && shared.includes("SecondRecord"), shared);
      assert.ok(!shared.includes("OverlapRecord"), shared);
      assert.ok(text.slice(nextHeader).includes("OverlapRecord"), text);
      if (tab === "ContentPermission") {
        for (const marker of ["FirstRecord", "SecondRecord", "OverlapRecord", "CommonRecord"]) {
          assert.ok(text.includes(`href="https://example.com/${marker}"`), text);
          assert.ok(text.includes(`<code>${marker}</code>`), text);
        }
      }
    });
  }
}

test("Diff sets are independent of input order and duplicate filenames", () => {
  const output = context.formatMetadataIssueGroups([
    { fileNames: [name("Futsuu"), name("Kantan"), name("Kantan")], text: "first" },
    { fileNames: [name("Kantan"), name("Futsuu")], text: "second" }
  ], ["Kantan", "Futsuu", "Oni"].map(diff => ({ fileName: name(diff) })), group => group.text);
  assert.equal(output, "[Kantan], [Futsuu]\n\nfirst\n\nsecond");
});

test("metadata consistency shares a Diff heading across fields", () => {
  const results = ["Kantan", "Futsuu", "Oni"].map(diff => ({
    fileName: name(diff), artist: diff === "Oni" ? "Other" : "ArtistA",
    artistUnicode: diff === "Oni" ? "別" : "共通"
  }));
  const output = context.formatMetadataConsistencyGroups(results, [
    { key: "artist", label: "Romanised Artist" }, { key: "artistUnicode", label: "Artist" }
  ], key => key);
  assert.equal(output.split("[Kantan], [Futsuu]").length - 1, 1);
  assert.equal(output.split("[Oni]").length - 1, 1);
  const shared = output.slice(0, output.indexOf("[Oni]"));
  assert.ok(shared.includes("<code>ArtistA</code>") && shared.includes("<code>共通</code>"));
});

test("Tag consistency shares a Diff heading across difference types", () => {
  const results = ["A b", "A b", "b  a a"].map((tags, i) => context.runTagCheck(
    `[Metadata]\nTags:${tags}\n`, name(["Kantan", "Futsuu", "Oni"][i])
  ));
  const output = context.formatTagConsistencyGroups(results, key => context.window.i18n.ja[key]);
  assert.equal(output.split("[Kantan], [Futsuu]").length - 1, 1);
  assert.equal(output.split("[Oni]").length - 1, 1);
  const shared = output.slice(0, output.indexOf("[Oni]"));
  for (const key of ["tagCaseDifference", "tagOrderDifference", "tagSpacingDifference", "tagCountDifference"]) {
    assert.ok(shared.includes(context.window.i18n.ja[key]), shared);
  }
});
