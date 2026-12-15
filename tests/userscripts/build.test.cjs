const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const userscripts = path.resolve(__dirname, '../../userscripts');
const run = (directory, ...args) => spawnSync(process.execPath,
  [path.join(directory, 'build.cjs'), ...args], { encoding: 'utf8' });

test('distributed userscript matches its sources', () => {
  const result = run(userscripts, '--check');
  assert.equal(result.status, 0, result.stderr);
});

test('check detects missing or stale output without writing, and build regenerates it', t => {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'modding-helper-userscript-'));
  t.after(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }));
  const directory = path.join(fixtureRoot, 'userscripts');
  fs.mkdirSync(directory);
  fs.copyFileSync(path.join(userscripts, 'build.cjs'), path.join(directory, 'build.cjs'));
  fs.cpSync(path.join(userscripts, 'src'), path.join(directory, 'src'), { recursive: true });
  // The distributable embeds generated rules from the repository data directory.
  const dataDirectory = path.join(fixtureRoot, 'checks/metadata/data');
  fs.mkdirSync(dataDirectory, { recursive: true });
  fs.copyFileSync(path.join(userscripts, '../checks/metadata/data/gderTagRules.js'), path.join(dataDirectory, 'gderTagRules.js'));
  fs.copyFileSync(path.join(userscripts, '../checks/metadata/gderTagCheck.js'), path.join(dataDirectory, '../gderTagCheck.js'));
  fs.copyFileSync(path.join(userscripts, '../checks/metadata/data/genreLanguageTagRules.js'), path.join(dataDirectory, 'genreLanguageTagRules.js'));
  fs.copyFileSync(path.join(userscripts, '../checks/metadata/genreLanguageTagCheck.js'), path.join(dataDirectory, '../genreLanguageTagCheck.js'));
  const output = path.join(directory, 'modding-helper.user.js');

  assert.equal(run(directory, '--check').status, 1);
  assert.equal(fs.existsSync(output), false);
  assert.equal(run(directory).status, 0);
  const original = fs.readFileSync(output, 'utf8');
  assert.equal(run(directory, '--check').status, 0);

  fs.appendFileSync(path.join(directory, 'src/main.js'), '\n// Updated source.\n');
  const stale = run(directory, '--check');
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /npm run build:userscript/);
  assert.equal(fs.readFileSync(output, 'utf8'), original);
  assert.equal(run(directory).status, 0);
  const updated = fs.readFileSync(output, 'utf8');
  assert.notEqual(updated, original);
  assert.equal(run(directory, '--check').status, 0);
  assert.equal(run(directory).status, 0);
  assert.equal(fs.readFileSync(output, 'utf8'), updated, 'build output is deterministic');
  fs.appendFileSync(path.join(dataDirectory, 'gderTagRules.js'), '\n// Updated rules.\n');
  assert.equal(run(directory, '--check').status, 1, 'rule changes require a rebuild');
  assert.equal(run(directory).status, 0);
  assert.notEqual(fs.readFileSync(output, 'utf8'), updated);
  assert.equal(run(directory, '--check').status, 0);
});
