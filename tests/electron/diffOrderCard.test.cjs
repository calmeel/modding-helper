const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

test('Electron Diff order preserves translated categories and uses the browser formatter in compact mode', () => {
  const context = vm.createContext({
    document: {
      getElementById: () => null,
      createElement: () => ({ querySelector: () => ({}) })
    },
    sortSpreadResults: results => results,
    getSpreadEffectiveCategory: () => 'oni'
  });
  context.window = context;
  for (const file of [
    'app/i18n.js', 'app/formatters/common.js',
    'checks/spread/difficulty.js', 'app/formatters/spread/order.js', 'electron/inject/diffOrderCard.js'
  ]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'),
      context, { filename: file });
  }
  const browserFormatter = context.formatSpreadDiffOrderTable;
  const card = vm.runInContext('createElectronDiffOrderCard(key => i18n.ja[key])', context);
  for (const lang of ['ja', 'en']) {
    const translate = key => context.window.i18n[lang][key];
    assert.equal(context.formatSpreadDiffOrderTable([], translate), translate('noOsuFiles'));
    const html = context.formatSpreadDiffOrderTable([
      { fileName: 'song [Oni].osu', sortInfo: { base: 3, modifier: 0 } }
    ], translate);
    assert.ok(html.includes('<table class="etb-order-table">'));
    assert.ok(html.includes('[Oni]'));
    assert.ok(html.includes('<option value="oni" selected>Oni</option>'));
    assert.ok(html.includes(`<option value="unknown">${translate('summaryUnknown')}</option>`));
    const results = [{ fileName: 'song [日本語 Oni].osu', sortInfo: { base: 3, modifier: 0 } }];
    card.setCompact(true);
    assert.equal(context.formatSpreadDiffOrderTable(results, translate), browserFormatter(results, translate));
    assert.equal(context.formatSpreadDiffOrderTable([], translate), translate('noOsuFiles'));
    card.setCompact(false);
    assert.ok(context.formatSpreadDiffOrderTable(results, translate).startsWith('<table class="etb-order-table">'));
  }
});
