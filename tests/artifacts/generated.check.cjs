// Run explicitly with npm run test:artifacts. These checks never write outputs.
// The .check.cjs suffix keeps tracked-output freshness out of source unit tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { readSheet } = require('read-excel-file/node');
const { generate } = require('../../checks/metadata/data/generate-gder-tag-rules.cjs');

const root = path.resolve(__dirname, '../..');

test('distributed userscript matches its sources', () => {
  const result = spawnSync(process.execPath,
    [path.join(root, 'userscripts/build.cjs'), '--check'],
    { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
});

test('generated GDer rules and both library pages match the workbook and rules load as a classic browser script', async () => {
  const result = await generate({ check: true });
  const rows = await readSheet(path.join(root, 'checks/metadata/data/GDer_tag.xlsx'),
    { sheet: 'GDer', trim: false, worker: false });
  const linkColumn = rows[0].indexOf('link');
  const ids = new Set(rows.slice(1).filter(row => row[linkColumn])
    .map(row => Number(new URL(row[linkColumn]).pathname.split('/')[2])));
  assert.deepEqual(new Set(result.rules.map(rule => rule.userId)), ids);
  const scope = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, 'checks/metadata/data/gderTagRules.js'), 'utf8'), scope);
  const loaded = vm.runInContext('JSON.stringify(GDER_TAG_RULES)', scope);
  assert.deepEqual(JSON.parse(loaded), result.rules);
});

test('GDer CLI checks current output from another working directory', () => {
  const result = spawnSync(process.execPath,
    [path.join(root, 'checks/metadata/data/generate-gder-tag-rules.cjs'), '--check'],
    { cwd: os.tmpdir(), encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Checked GDer tag rules/);
});
