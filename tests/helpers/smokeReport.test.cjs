const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createSmokeReport } = require('./smokeReport.cjs');

function fixture(t, options = {}) {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'modding-helper-report-'));
  assert.equal(path.dirname(output), path.resolve(os.tmpdir()));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  const messages = [];
  const report = createSmokeReport({ output, name: 'fixture', log: text => messages.push(text), failAt: '', ...options });
  const read = file => JSON.parse(fs.readFileSync(path.join(report.directory, file), 'utf8'));
  return { report, messages, read };
}

test('successful timings are displayed without saving diagnostic files', t => {
  let clock = 100;
  const f = fixture(t, { now: () => clock });
  f.report.checkpoint('startup');
  clock += 25;
  f.report.checkpoint('settings');
  clock += 75;
  const saved = f.report.finish();
  assert.equal(saved.status, 'passed');
  assert.equal(saved.durationMs, 100);
  assert.deepEqual(saved.timings, [
    { section: 'startup', durationMs: 25, status: 'completed' },
    { section: 'settings', durationMs: 75, status: 'completed' },
  ]);
  assert.ok(f.messages.some(message => message.includes('[TIME] settings: 0.075s')));
  assert.deepEqual(fs.readdirSync(f.report.directory), []);
});

test('failure is saved first and survives hung/crashed captures while other captures complete', async t => {
  const f = fixture(t, { captureTimeoutMs: 20 });
  const original = new Error('original assertion', { cause: new Error('fixture cause') });
  f.report.checkpoint('preview/input');
  const png = Buffer.from('fixture image bytes');
  const pending = f.report.saveFailure(original, {
    details: { selected: ['preview'], events: ['loaded'] },
    targets: [
      { id: 'good', snapshot: async () => ({ url: 'file:///fixture', html: '<html>fixture</html>' }), screenshot: async () => png },
      { id: 'hung', snapshot: () => new Promise(() => {}), screenshot: () => new Promise(() => {}) },
      { id: 'gone', snapshot: () => { throw new Error('window destroyed'); }, screenshot: () => { throw new Error('window destroyed'); } },
    ],
  });
  assert.equal(f.read('failure.json').error.message, original.message, 'persist before waiting for the renderer');
  assert.equal(f.report.saveFailure(new Error('secondary')), pending, 'concurrent failures share one capture');
  await pending;
  f.report.finish(); // A late completion must not turn the failure into a pass.
  const saved = f.read('failure.json');
  assert.equal(saved.error.message, 'original assertion');
  assert.equal(saved.error.cause.message, 'fixture cause');
  assert.equal(saved.failedSection, 'preview/input');
  assert.equal(saved.timings[0].status, 'failed');
  assert.deepEqual(saved.details.events, ['loaded']);
  const good = saved.captures.find(capture => capture.id.endsWith('-good'));
  assert.equal(good.state.url, 'file:///fixture');
  assert.equal(fs.readFileSync(path.join(f.report.directory, good.html), 'utf8'), '<html>fixture</html>');
  assert.deepEqual(fs.readFileSync(path.join(f.report.directory, good.screenshot)), png);
  assert.equal(saved.captures.find(capture => capture.id.endsWith('-hung')).errors.length, 2);
  assert.equal(saved.captures.find(capture => capture.id.endsWith('-gone')).errors.length, 2);
  assert.equal(fs.existsSync(path.join(f.report.directory, 'report.json')), false);
});

test('opt-in failure injection identifies the section before its actions run', t => {
  const { report } = fixture(t, { failAt: 'settings' });
  report.checkpoint('startup');
  assert.throws(() => report.checkpoint('settings'), /Injected smoke failure at settings/);
});
