const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const userscripts = path.resolve(__dirname, '../../userscripts');
const run = (directory, ...args) => spawnSync(process.execPath,
  [path.join(directory, 'build.cjs'), ...args], { encoding: 'utf8' });

// Test builds only in a temporary tree; tracked-output freshness belongs to test:artifacts.
function fixture(t) {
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
  return { directory, dataDirectory, output };
}

test('check detects missing or stale output without writing, and build regenerates it', t => {
  const { directory, dataDirectory, output } = fixture(t);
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

test('import and in-memory assembly never create or update the distribution and reread changed sources', t => {
  const { directory, output } = fixture(t);
  const { assembleUserscript } = require(path.join(directory, 'build.cjs'));
  assert.equal(fs.existsSync(output), false, 'import must not build the distribution');
  const original = assembleUserscript();
  assert.equal(fs.existsSync(output), false, 'assembly must work without a distribution');

  // Even an invalid distribution must not be read as a fallback for source mode.
  const staleOutput = 'This is not a valid JavaScript distribution';
  fs.writeFileSync(output, staleOutput);
  fs.appendFileSync(path.join(directory, 'src/main.js'), '\n// Latest source marker.\n');
  const updated = assembleUserscript();
  assert.notEqual(updated, original);
  assert.ok(updated.includes('// Latest source marker.'));
  assert.equal(fs.readFileSync(output, 'utf8'), staleOutput);
  assert.equal(run(directory).status, 0);
  assert.equal(fs.readFileSync(output, 'utf8'), updated, 'CLI and browser assembly must be identical');

  fs.appendFileSync(path.join(directory, 'src/main.js'), '\nconst = ;\n');
  assert.throws(() => assembleUserscript(), SyntaxError, 'invalid sources must fail before browser injection');
  assert.equal(fs.readFileSync(output, 'utf8'), updated);
});

test('distribution excludes experimental highlights while in-memory tests can opt in', t => {
  const { directory, output } = fixture(t);
  const { assembleUserscript } = require(path.join(directory, 'build.cjs'));
  const release = assembleUserscript();
  assert.match(release, /function mountMapperTagHighlights\(\) \{\}/);
  assert.doesNotMatch(release, /MAPPER_TAG_CATEGORIES|GDER_TAG_HIGHLIGHT|modding-helper-mapper-tag-style/);
  const experimental = assembleUserscript({ includeMapperTagHighlights: true });
  assert.match(experimental, /const MAPPER_TAG_CATEGORIES/);
  assert.match(experimental, /modding-helper-mapper-tag-style/);
  assert.equal(fs.existsSync(output), false);
  assert.equal(run(directory).status, 0);
  assert.equal(fs.readFileSync(output, 'utf8'), release);

  const highlights = path.join(directory, 'src/ui/mapperTagHighlights.js');
  fs.appendFileSync(highlights, '\n// Experimental change.\n');
  assert.equal(assembleUserscript(), release, 'experimental changes must not enter the distribution');
  assert.notEqual(assembleUserscript({ includeMapperTagHighlights: true }), experimental);
  assert.equal(run(directory, '--check').status, 0);
  fs.unlinkSync(highlights);
  assert.equal(assembleUserscript(), release, 'release must not depend on the experimental implementation');

  // All page lifecycle calls remain safe without touching the DOM or report.
  const stub = release.match(/function mountMapperTagHighlights\(\) \{\}/)[0];
  const scope = vm.createContext({});
  vm.runInContext(stub, scope);
  const unexpectedRead = new Proxy({}, { get() { throw Error('Highlight code accessed page data'); } });
  assert.doesNotThrow(() => {
    scope.mountMapperTagHighlights(null);
    scope.mountMapperTagHighlights(unexpectedRead);
    scope.mountMapperTagHighlights(unexpectedRead, unexpectedRead);
  });
});
