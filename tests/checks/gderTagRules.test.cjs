const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { readSheet } = require('read-excel-file/node');
const { buildRules, generate } = require('../../checks/metadata/data/generate-gder-tag-rules.cjs');

const root = path.resolve(__dirname, '../..');
const header = ['username', 'link', 'Diff name prefix', 'Tags (must add when gd)',
  'Tags (can add when gd)', 'Tags (must add when host / gd)',
  'Tags (can add when host / gd)', 'maybe', 'Tags (should delete)'];
const row = (changes = {}) => Object.assign(['Example', 'https://osu.ppy.sh/users/123',
  "Example's", 'ExAmPlE', null, null, null, null, null], changes);

test('generated GDer rules match the workbook and load as a classic browser script', async () => {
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

test('display text is preserved while comparison tags ignore case and repeated occurrences', () => {
  const { rules: [rule] } = buildRules([header, row({
    0: 'chairIess', 3: ' chairIess Other OTHER ', 4: '][ -gh- ][',
    5: 'g_g_g_g_g', 6: 'AbC def ABC',
  })]);
  assert.equal(rule.username, 'chairIess');
  assert.deepEqual(rule.guestOnly.required, { text: 'chairIess Other OTHER', tags: ['chairiess', 'other'] });
  assert.deepEqual(rule.guestOnly.optional, { text: '][ -gh- ][', tags: ['][', '-gh-'] });
  assert.deepEqual(rule.hostOrGuest.required.tags, ['g_g_g_g_g']);
  assert.deepEqual(rule.hostOrGuest.optional.tags, ['abc', 'def']);
});

test('prefixes preserve multiword names and separate multiple aliases with apostrophe endings', () => {
  const { rules: [rule] } = buildRules([header, row({
    2: "Asagi's cdh's Asagi Mutsuki's Chromoxx' TK'S asagi's",
  })]);
  assert.deepEqual(rule.diffNamePrefixes, ["Asagi's", "cdh's", "Asagi Mutsuki's", "Chromoxx'", "TK'S"]);
  const empty = buildRules([header, row({ 2: null })]).rules[0];
  assert.deepEqual(empty.diffNamePrefixes, []);
  assert.throws(() => buildRules([header, row({ 2: "Example's unfinished" })]), /GDer!C2/);
});

test('unused columns and empty rows are ignored and columns may be reordered', () => {
  const data = [header, row({ 7: 'ignore me', 8: 'also ignored' }), [],
    [null, null, null, null, null, null, null, 'ignored-only row']];
  const expected = buildRules([header, row()]);
  assert.deepEqual(buildRules(data), expected);
  assert.deepEqual(buildRules(data.map(cells => [...Array(header.length).keys()]
    .reverse().map(index => cells[index]))), expected);
  // Reference may appear anywhere; even a Reference-only row is not a rule.
  const withReference = data.map((cells, index) => index === 0
    ? ['Reference', ...cells] : ['https://example.com/reference-not-for-the-userscript', ...cells]);
  assert.deepEqual(buildRules(withReference), expected);
  assert.throws(() => buildRules([header.slice(1), row().slice(1)]), /column named "username"/);
  assert.throws(() => buildRules([[...header, 'username'], [...row(), 'Example']]), /exactly one column/);
});

test('identical users are collapsed with a warning, but conflicting rules stop generation', () => {
  const result = buildRules([header, row(), row()]);
  assert.equal(result.rules.length, 1);
  assert.match(result.warnings[0], /duplicate user ID 123/);
  assert.throws(() => buildRules([header, row(), row({ 0: 'Other name' })]), /conflicting rules.*123/);
  assert.throws(() => buildRules([header, row(), row({ 3: 'different' })]), /conflicting rules/);
});

test('profile IDs, names and cell types are validated without confusing numeric names or mode suffixes', () => {
  const rule = buildRules([header, row({ 0: 1208, 1: 'https://osu.ppy.sh/users/456/taiko', 3: 1208 })]).rules[0];
  assert.equal(rule.userId, 456);
  assert.equal(rule.username, '1208');
  assert.deepEqual(rule.guestOnly.required.tags, ['1208']);
  assert.equal(Object.hasOwn(rule, 'link'), false);
  for (const link of ['https://example.com/users/123', 'https://osu.ppy.sh/users/0',
    'https://osu.ppy.sh/users/9007199254740992', 'not a URL']) {
    assert.throws(() => buildRules([header, row({ 1: link })]), /GDer!B2/);
  }
  assert.throws(() => buildRules([header, row({ 0: null })]), /GDer!A2/);
  assert.throws(() => buildRules([header, row({ 3: true })]), /GDer!D2/);
  assert.throws(() => buildRules([header]), /no user rules/);
});

test('check never writes missing or stale output; build is deterministic and preserves output on input errors', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'modding-helper-gder-tags-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const output = path.join(directory, 'rules.js');
  const htmlOutput = path.join(directory, 'library.html');
  const englishHtmlOutput = path.join(directory, 'library.en.html');
  const run = options => generate({ output, htmlOutput, englishHtmlOutput, ...options });
  await assert.rejects(run({ check: true }), /out of date/);
  assert.equal(fs.existsSync(output), false);
  assert.equal(fs.existsSync(htmlOutput), false);
  await run();
  const original = fs.readFileSync(output, 'utf8');
  const originalHtml = fs.readFileSync(htmlOutput, 'utf8');
  const originalEnglishHtml = fs.readFileSync(englishHtmlOutput, 'utf8');
  await run({ check: true });
  fs.writeFileSync(output, '// stale\n');
  await assert.rejects(run({ check: true }), /generate:gder-tags/);
  assert.equal(fs.readFileSync(output, 'utf8'), '// stale\n');
  assert.equal(fs.readFileSync(htmlOutput, 'utf8'), originalHtml);
  await run();
  assert.equal(fs.readFileSync(output, 'utf8'), original);
  assert.equal(fs.readFileSync(htmlOutput, 'utf8'), originalHtml);
  fs.writeFileSync(htmlOutput, '<!-- stale -->');
  await assert.rejects(run({ check: true }), /library.html/);
  assert.equal(fs.readFileSync(htmlOutput, 'utf8'), '<!-- stale -->');
  await run();
  fs.unlinkSync(htmlOutput);
  await assert.rejects(run({ check: true }), /library.html/);
  assert.equal(fs.existsSync(htmlOutput), false);
  await run();
  fs.writeFileSync(output, original.replace(/\n/g, '\r\n'));
  fs.writeFileSync(htmlOutput, originalHtml.replace(/\n/g, '\r\n'));
  fs.writeFileSync(englishHtmlOutput, originalEnglishHtml.replace(/\n/g, '\r\n'));
  await run({ check: true });
  fs.writeFileSync(englishHtmlOutput, '<!-- stale English page -->');
  await assert.rejects(run({ check: true }), /library.en.html/);
  assert.equal(fs.readFileSync(englishHtmlOutput, 'utf8'), '<!-- stale English page -->');
  fs.unlinkSync(englishHtmlOutput);
  await assert.rejects(run({ check: true }), /library.en.html/);
  await run();
  assert.equal(fs.readFileSync(englishHtmlOutput, 'utf8'), originalEnglishHtml);
  const invalidInput = path.join(directory, 'invalid.xlsx');
  fs.writeFileSync(invalidInput, 'invalid workbook');
  const before = fs.readFileSync(output);
  const beforeHtml = fs.readFileSync(htmlOutput);
  await assert.rejects(run({ input: invalidInput }));
  assert.deepEqual(fs.readFileSync(output), before);
  assert.deepEqual(fs.readFileSync(htmlOutput), beforeHtml);
  assert.equal(fs.readFileSync(englishHtmlOutput, 'utf8'), originalEnglishHtml);
});

test('CLI checks current output and rejects unsupported arguments', () => {
  const run = (...args) => spawnSync(process.execPath,
    [path.join(root, 'checks/metadata/data/generate-gder-tag-rules.cjs'), ...args],
    { cwd: os.tmpdir(), encoding: 'utf8', windowsHide: true });
  const checked = run('--check');
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /Checked GDer tag rules/);
  const invalid = run('--unknown');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Usage:/);
});
