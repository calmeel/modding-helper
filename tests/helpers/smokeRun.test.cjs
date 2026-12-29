const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'modding-helper-run-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const output = path.join(root, 'artifacts');
  const script = path.join(root, 'fixture.cjs');
  fs.writeFileSync(script, `
    const fs = require('node:fs'), path = require('node:path');
    const { startSmokeRun } = require(${JSON.stringify(require.resolve('./smokeRun.cjs'))});
    const { createSmokeReport } = require(${JSON.stringify(require.resolve('./smokeReport.cjs'))});
    const output = startSmokeRun({ output: ${JSON.stringify(output)} });
    if (!output) return;
    fs.mkdirSync(path.join(output, 'profile'));
    fs.writeFileSync(path.join(output, 'profile', 'Preferences'), 'isolated settings');
    fs.writeFileSync(path.join(output, 'image.png'), 'fixture image');
    console.log('fixture diagnostic output');
    if (process.argv[2] === 'crash') throw new Error('unexpected fixture crash');
    const report = createSmokeReport({ output, name: 'fixture', failAt: '' });
    report.checkpoint('assertions');
    if (process.argv[2] === 'fail') {
      report.saveFailure(new Error('fixture assertion'), { targets: [{
        id: 'page', snapshot: async () => ({ html: '<html>failure</html>' }),
        screenshot: async () => Buffer.from('failure image'),
      }] }).then(() => { process.exitCode = 1; });
    } else report.finish();
  `);
  const run = mode => spawnSync(process.execPath, [script, mode], {
    encoding: 'utf8', windowsHide: true, timeout: 15000,
    env: { ...process.env, MODDING_HELPER_SMOKE_RUN: '' },
  });
  return { output, run };
}

test('successful runs remove their profile, screenshots and generated data after exit', t => {
  const f = fixture(t);
  const result = f.run('pass');
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.match(result.stdout, /fixture diagnostic output/);
  assert.deepEqual(fs.readdirSync(f.output), []);
});

test('failed runs retain diagnostics and a later success leaves them intact', t => {
  const f = fixture(t);
  const result = f.run('fail');
  assert.equal(result.status, 1, result.stderr || result.error?.message);
  const [run] = fs.readdirSync(f.output);
  const directory = path.join(f.output, run);
  assert.equal(fs.readFileSync(path.join(directory, 'profile', 'Preferences'), 'utf8'), 'isolated settings');
  const report = fs.readdirSync(directory).find(name => name.startsWith('report-'));
  const failure = JSON.parse(fs.readFileSync(path.join(directory, report, 'failure.json'), 'utf8'));
  assert.equal(failure.error.message, 'fixture assertion');
  assert.equal(fs.readFileSync(path.join(directory, report, failure.captures[0].html), 'utf8'), '<html>failure</html>');
  assert.equal(fs.readFileSync(path.join(directory, report, failure.captures[0].screenshot), 'utf8'), 'failure image');
  const log = JSON.parse(fs.readFileSync(path.join(directory, 'process.json'), 'utf8'));
  assert.equal(log.code, 1);
  assert.match(log.console, /fixture diagnostic output/);
  assert.equal(f.run('pass').status, 0);
  assert.deepEqual(fs.readdirSync(f.output), [run]);
});

test('unexpected crashes retain the exit status and console error even without a report', t => {
  const f = fixture(t);
  const result = f.run('crash');
  assert.equal(result.status, 1, result.error?.message);
  const [run] = fs.readdirSync(f.output);
  const log = JSON.parse(fs.readFileSync(path.join(f.output, run, 'process.json'), 'utf8'));
  assert.equal(log.code, 1);
  assert.match(log.console, /unexpected fixture crash/);
});
