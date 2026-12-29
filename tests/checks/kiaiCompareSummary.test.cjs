const { unwrapTextTables } = require("../helpers/textTables.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

function runtime(lang) {
  const ctx = vm.createContext({ window: {} });
  for (const file of ["app/i18n.js", "app/formatters/common.js",
    "checks/kiai/kiaiCompareCheck.js", "app/formatters/kiai/compare.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../..", file), "utf8"), ctx);
  }
  ctx.t = key => ctx.window.i18n[lang][key];
  return ctx;
}

const result = (name, hasImplicitKiaiEnd = false, totalDuration = 18592) => ({
  fileName: `song [${name}].osu`, hasImplicitKiaiEnd, totalDuration,
  endTime: 20000, intervals: [{ start: 1000, end: 19592 }]
});

for (const lang of ["ja", "en"]) {
  test(`${lang} Kiai summary has one aligned row per Diff with blue names, gray OK and yellow status`, () => {
    const ctx = runtime(lang);
    const items = [result("日本語のKantan", true), result("Oni", false, 6000000)];
    const html = ctx.formatKiaiCompareResult(items.toReversed(), ctx.t);
    const boundary = "\n\n" + ctx.formatSeparator() + "\n\n";
    const table = unwrapTextTables(html.split(boundary)[0]).split("\n");
    assert.ok(html.includes(boundary + ctx.t("kiaiMismatchSections")));
    assert.ok(!html.includes(ctx.t("kiaiTotalDuration")));
    assert.equal(table.length, 4, "header, divider and exactly two Diff rows");
    assert.deepEqual(table[0].split("|").map(cell => cell.trim()), ["Diff", lang === "ja" ? "合計時間" : "Total time", ctx.t("status")]);
    assert.match(table[1], /^-+\+-+\+-+$/);
    assert.ok(table[2].includes(ctx.getDifficultyName(items[0])));
    assert.ok(table[2].includes('<span class="result-warn">≥ 00:18:592</span>'));
    assert.ok(table[2].endsWith(`<span class="result-warn">${ctx.t("warningImplicitKiaiEnd")}</span>`));
    assert.ok(table[3].includes(ctx.getDifficultyName(items[1])));
    assert.ok(table[3].includes("100:00:000"));
    assert.ok(!table[3].includes("≥"));
    assert.ok(table[3].endsWith('<span class="ok">OK</span>'));
    assert.ok(!html.includes("Warning:"));
    const positions = table.filter((_, index) => index !== 1).map(line => {
      const plain = line.replace(/<[^>]*>/g, "");
      return [...plain.matchAll(/\|/g)].map(match => ctx.visibleWidth(plain.slice(0, match.index)));
    });
    assert.deepEqual(positions[0], positions[1]);
    assert.deepEqual(positions[0], positions[2]);
    assert.ok(html.endsWith("\n\n" + ctx.t("noKiaiMismatch")));
  });

  test(`${lang} Kiai summary preserves manual order, escaped names and existing mismatch details`, () => {
    const ctx = runtime(lang);
    const items = [result("Kantan"), result("Oni", true)];
    items[1].intervals = [{ start: 2000, end: 19592 }];
    ctx.window.__loadedDiffOrder = items.map(item => item.fileName).reverse();
    ctx.window.moddingHelperDifficultyNames = new Map([[items[1].fileName, 'Oni <&>']]);
    const html = ctx.formatKiaiCompareResult(items, ctx.t);
    assert.ok(html.indexOf(ctx.getDifficultyName(items[1])) < html.indexOf(ctx.getDifficultyName(items[0])));
    assert.ok(html.includes("Oni &lt;&amp;&gt;"));
    const compared = ctx.compareKiaiResults(items);
    assert.ok(html.endsWith(ctx.formatKiaiMismatchTable(compared.mismatchSections, items, ctx.t).trimEnd()));
    const single = ctx.formatKiaiCompareResult([items[1]], ctx.t);
    assert.ok(single.includes(ctx.t("needTwoDiffs")));
    assert.equal(single.split(ctx.t("warningImplicitKiaiEnd")).length - 1, 1);
    assert.equal(ctx.formatKiaiCompareResult([], ctx.t), ctx.t("noOsuFiles"));
  });
}
