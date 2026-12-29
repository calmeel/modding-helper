const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../../app/formatters/common.js"), "utf8"), ctx);

test("Latin, Greek, Cyrillic and narrow punctuation occupy one column", () => {
  for (const text of ["Δ", "–", "—", "Ω", "ё", "Ł", "Ā", "↑", "↓", "≥", "∞", "“", "”", "…"]) {
    assert.equal(ctx.visibleWidth(text), 1, text);
  }
  assert.equal(ctx.visibleWidth("Δ px/s"), 6);
  assert.equal(ctx.visibleWidth("recommended: x1.00–1.50"), 23);
});

test("combining sequences have the same width as their composed equivalents", () => {
  for (const [decomposed, composed, width] of [
    ["e\u0301", "é", 1], ["a\u0308", "ä", 1], ["カ\u3099", "ガ", 2],
    ["가", "가", 2], ["A\u0301\u0323", "Ạ\u0301", 1]
  ]) {
    assert.equal(ctx.visibleWidth(decomposed), width);
    assert.equal(ctx.visibleWidth(composed), width);
    const padded = ctx.padEndVisual(decomposed, 5);
    assert.ok(padded.startsWith(decomposed), "original text is preserved");
    assert.equal(padded.slice(decomposed.length), " ".repeat(5 - width));
  }
  assert.equal(ctx.visibleWidth("\u0301"), 0);
  assert.equal(ctx.visibleWidth("\u200b\u200d\ufe0f"), 0);
});

test("full-width characters, half-width kana and emoji sequences use their cell widths", () => {
  for (const text of ["日", "ガ", "가", "Ａ", "１", "　", "𠮷"]) assert.equal(ctx.visibleWidth(text), 2, text);
  assert.equal(ctx.visibleWidth("ｶﾝﾀﾝ"), 4);
  assert.equal(ctx.visibleWidth("ｶﾞ"), 2);
  for (const text of ["😀", "👩‍💻", "👍🏽", "🇯🇵", "1️⃣", "❤️"]) assert.equal(ctx.visibleWidth(text), 2, text);
});

test("escaped filenames and mixed difficulty names align without changing their contents", () => {
  const names = ["Oni", "Δ–— Ω ё Ł", "e\u0301<&>.jpg", "日本語", "ｶﾝﾀﾝ", "👩‍💻 Oni"];
  const cells = names.map(name => `<span class="diff-name">${ctx.escapeHtml(name)}</span>`);
  const widths = ctx.getDetailColumnWidths(cells.map(cell => [cell, "1"]));
  const rows = ctx.formatAlignedDetailRows(cells.map(cell => [cell, "1"]), widths);
  rows.forEach((row, index) => {
    assert.ok(row.startsWith(`<span class="text-table">${cells[index]}`));
    assert.equal(ctx.getDetailCellWidth(row.slice(0, row.indexOf(" | "))), widths[0]);
  });
});
