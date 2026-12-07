const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

// A separate tree lets failure cases run without modifying the real lockfile,
// installed packages, licenses or generated notices.
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'modding-helper-notices-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, text) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  write('third-party-licenses/scripts/third-party-notices.cjs', fs.readFileSync(path.join(__dirname, '../../third-party-licenses/scripts/third-party-notices.cjs')));
  write('third-party-licenses/scripts/license-templates/lazy-val-MIT.txt', fs.readFileSync(path.join(__dirname, '../../third-party-licenses/scripts/license-templates/lazy-val-MIT.txt')));
  const packages = {};
  const pkg = (name, version, license, extra = {}) => {
    const location = `node_modules/${name}`;
    packages[location] = { version, ...extra };
    write(`${location}/package.json`, JSON.stringify({ name, version, license }));
  };
  pkg('jszip', '3.10.2', '(MIT OR GPL-3.0-or-later)');
  write('node_modules/jszip/LICENSE.markdown', 'JSZip fixture copyright and MIT notice');
  write('node_modules/jszip/dist/jszip.min.js', 'fixture browser bundle');
  write('third-party/jszip/jszip.min.js', 'fixture browser bundle');
  pkg('pako', '1.0.11', '(MIT AND Zlib)');
  write('node_modules/pako/LICENSE', 'pako fixture copyright and MIT notice');
  write('node_modules/pako/lib/zlib/deflate.js', "'use strict';\n// (C) Fixture Author\n// zlib source notice\n// 3. This notice may not be removed or altered from any source distribution.\n\nconst unrelated = 1;\n");
  pkg('isarray', '1.0.0', 'MIT');
  write('node_modules/isarray/README.md', '# Example\n\n## License\nMIT fixture notice from README\n');
  pkg('lazy-val', '1.0.5', 'MIT');
  write('node_modules/lazy-val/package.json', JSON.stringify({ name: 'lazy-val', version: '1.0.5',
    license: 'MIT', author: 'Vladimir Krivosheev', repository: 'develar/lazy-val' }));
  pkg('electron', '45.2.3', 'MIT', { dev: true });
  write('node_modules/electron/dist/LICENSE', 'Electron fixture copyright and MIT notice');
  const saveLock = () => write('package-lock.json', JSON.stringify({ packages }));
  saveLock();
  const run = (...args) => spawnSync(process.execPath, ['third-party-licenses/scripts/third-party-notices.cjs', ...args], {
    cwd: root, encoding: 'utf8', windowsHide: true,
  });
  return { root, write, run, pkg, saveLock };
}

test('notice generation preserves README/zlib notices and supplies MIT text with lazy-val metadata', t => {
  const f = fixture(t);
  assert.equal(f.run().status, 0);
  assert.equal(f.run('--check').status, 0);
  const files = fs.readdirSync(path.join(f.root, 'third-party-licenses/npm'));
  assert.deepEqual(files.sort(), ['isarray@1.0.0.txt', 'jszip@3.10.2.txt', 'lazy-val@1.0.5.txt', 'pako@1.0.11.txt']);
  const contents = files.map(file => fs.readFileSync(path.join(f.root, 'third-party-licenses/npm', file), 'utf8')).join('\n');
  assert.match(contents, /MIT fixture notice from README/);
  assert.match(contents, /\(MIT AND Zlib\)/);
  assert.match(contents, /downstream-supplied standard MIT text/);
  assert.match(contents, /Author \(published package metadata\): Vladimir Krivosheev/);
  assert.match(contents, /Permission is hereby granted/);
  assert.doesNotMatch(contents, /release review remains open/);
  const lazy = fs.readFileSync(path.join(f.root, 'third-party-licenses/npm/lazy-val@1.0.5.txt'), 'utf8');
  assert.match(lazy, /Vladimir Krivosheev/);
  assert.match(lazy, /Permission is hereby granted/);
  assert.doesNotMatch(lazy, /JSZip fixture/);
  assert.equal(fs.readFileSync(path.join(f.root, 'third-party-licenses/electron/LICENSE.txt'), 'utf8'), 'Electron fixture copyright and MIT notice');
  const pako = fs.readFileSync(path.join(f.root, 'third-party/jszip/PAKO-LICENSE'), 'utf8');
  assert.match(pako, /pako fixture copyright and MIT notice/);
  assert.match(pako, /\(C\) Fixture Author/);
  assert.doesNotMatch(pako, /unrelated/);
});

test('notice check rejects stale generated text and installed/locked version mismatches', t => {
  const f = fixture(t);
  assert.equal(f.run().status, 0);
  fs.appendFileSync(path.join(f.root, 'third-party-licenses/npm/isarray@1.0.0.txt'), 'stale');
  assert.match(f.run('--check').stderr, /Third-party notices are stale/);
  assert.equal(f.run().status, 0);
  f.write('node_modules/pako/package.json', JSON.stringify({ name: 'pako', version: '9.0.0', license: 'MIT' }));
  const mismatch = f.run('--check');
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /differs from package-lock/);
});

test('new packages without license text and changed browser bundles require review', t => {
  const f = fixture(t);
  f.pkg('unreviewed-library', '1.0.0', 'MIT');
  f.saveLock();
  const missing = f.run();
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Missing license text: unreviewed-library/);
  f.write('node_modules/unreviewed-library/LICENSE', 'fixture notice');
  f.write('third-party/jszip/jszip.min.js', 'different browser bundle');
  const changed = f.run();
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /Vendored JSZip differs/);
});

test('checks reject missing and obsolete package notices; generation removes only stale text notices', t => {
  const f = fixture(t);
  assert.equal(f.run().status, 0);
  fs.unlinkSync(path.join(f.root, 'third-party-licenses/npm/jszip@3.10.2.txt'));
  assert.notEqual(f.run('--check').status, 0);
  assert.equal(f.run().status, 0);
  f.write('third-party-licenses/npm/old-version@0.0.1.txt', 'stale package notice');
  assert.notEqual(f.run('--check').status, 0);
  assert.equal(f.run().status, 0);
  assert.equal(fs.existsSync(path.join(f.root, 'third-party-licenses/npm/old-version@0.0.1.txt')), false);
  f.write('third-party-licenses/npm/manual.md', 'Do not delete non-generated material');
  assert.match(f.run().stderr, /Unexpected non-notice entry/);
  assert.equal(fs.readFileSync(path.join(f.root, 'third-party-licenses/npm/manual.md'), 'utf8'), 'Do not delete non-generated material');
});
