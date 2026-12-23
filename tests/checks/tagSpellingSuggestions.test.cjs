const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function suggestions(tags) {
  const context = vm.createContext({ tags });
  for (const file of ["checks/metadata/data/tagRules.js", "checks/metadata/tagCheck.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), context);
  }
  return JSON.parse(vm.runInContext("JSON.stringify(findTagSpellingSuggestions(tags))", context));
}

for (const word of [
  "neurofunk", "synthwave", "vaporwave",
  "novelty", "classical", "hardrenaissance", "renaissance", "moombahton", "moombahcore",
  "raggamuffin", "dancehall", "english", "japanese", "chinese", "korean",
  "french", "german", "swedish", "spanish", "italian", "russian",
  "polish", "conlang", "hindi", "arabic", "portuguese", "turkish",
  "vietnamese", "persian", "indonesian", "ukrainian", "romanian", "dutch",
  "thai", "greek", "somali", "malay", "hungarian", "czech",
  "norwegian", "finnish", "danish", "latvian", "lithuanian", "estonian",
  "punjabi", "bengali"
]) {
  test(`${word} suggests corrections for one-character typos within the minimum tag length`, () => {
    const typos = [`${word}e`, `${word.slice(0, -1)}a`];
    if (word.length > 4) typos.push(word.slice(0, -1));
    for (const typo of typos) {
      assert.deepEqual(suggestions(typo), [{ tag: typo, suggestion: word }]);
    }
  });

  test(`${word} accepts correct spelling and suppresses an already present suggestion`, () => {
    assert.deepEqual(suggestions(`${word} ${word.toUpperCase()}`), []);
    assert.deepEqual(suggestions(`${word.slice(0, -1)} ${word.toUpperCase()}`), []);
  });
}
