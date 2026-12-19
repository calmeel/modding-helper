const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function fixture() {
  const source = fs.readFileSync(path.join(__dirname, '../../app/files/fileLoader.js'), 'utf8');
  const calls = [];
  const scope = vm.createContext({ window: {},
    parseMode: text => text.includes('Mode:1') ? 1 : 0,
    parseMetadataValue: text => text.split('Version:')[1]?.trim(),
    parseOffsetAudioFilename: () => '', getSpreadSortInfo: () => ({ score: 30 }),
    countCircleNotes: () => 1
  });
  for (const name of new Set(source.match(/run[A-Z]\w+/g))) {
    scope[name] = (text, fileName) => { calls.push(fileName); return { fileName }; };
  }
  vm.runInContext(source, scope);
  scope.attachBgImageTypesFromOsz = async () => {};
  const files = Object.fromEntries(['Kantan', 'Oni', 'Standard'].map(name => [name + '.osu', {
    name: name + '.osu', async: async () => 'Mode:' + (name === 'Standard' ? 0 : 1) + '\nVersion:' + name
  }]));
  scope.loadOszZip = async () => ({ files });
  return { scope, calls };
}

test('OSZ exclusion skips every check and source while retaining the full Diff catalog', async () => {
  const { scope, calls } = fixture();
  let prepared;
  const result = await scope.processFile({ name: 'set.osz' }, { prepareSources: sources => {
    prepared = sources; return ['Kantan.osu'];
  } });
  assert.deepEqual(Array.from(prepared, s => s.fileName), ['Kantan.osu', 'Oni.osu']);
  assert.deepEqual(Array.from(result.diffCatalog, s => s.fileName), ['Kantan.osu', 'Oni.osu']);
  assert.ok(calls.length > 10);
  assert.ok(calls.every(name => name === 'Oni.osu'));
  for (const [key, values] of Object.entries(result)) {
    if (['allSources', 'diffCatalog'].includes(key)) continue;
    assert.ok(values.every(value => value.fileName === 'Oni.osu'), key);
  }
});

test('all-excluded OSZ has no checks or preview sources and can be restored', async () => {
  const { scope, calls } = fixture();
  const file = { name: 'set.osz' };
  const result = await scope.processFile(file, { prepareSources: s => s.map(item => item.fileName) });
  assert.equal(calls.length, 0);
  assert.equal(result.offsetSources.length, 0);
  assert.equal(result.spread.length, 0);
  assert.equal(result.diffCatalog.length, 2);
  const restored = await scope.processFile(file);
  assert.equal(restored.offsetSources.length, 2);
  assert.ok(calls.includes('Kantan.osu'));
});

test('single OSU can be excluded before any check executes', async () => {
  const { scope, calls } = fixture();
  const file = { name: 'Oni.osu', text: async () => 'Mode:1\nVersion:Oni' };
  const excluded = await scope.processFile(file, { prepareSources: () => ['Oni.osu'] });
  assert.equal(calls.length, 0);
  assert.equal(excluded.spread.length, 0);
  assert.equal(excluded.diffCatalog.length, 1);
  assert.equal((await scope.processFile(file)).spread.length, 1);
});

function audioFixture(durations = [1234]) {
  const { scope } = fixture();
  let durationReads = 0, byteReads = 0, vbrChecks = 0;
  scope.parseOffsetAudioFilename = () => 'song.mp3';
  const files = Object.fromEntries(['Kantan', 'Oni'].map(name => [name + '.osu', {
    name: name + '.osu', async: async () => 'Mode:1\nVersion:' + name
  }]));
  files['song.mp3'] = { name: 'song.mp3', async: async type => {
    if (type === 'uint8array') { byteReads++; return new Uint8Array([1]); }
    return {};
  } };
  scope.loadOszZip = async () => ({ files });
  scope.getAudioDurationMsFromBlob = async () => durations[Math.min(durationReads++, durations.length - 1)];
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../checks/misc/previewPointCheck.js'), 'utf8'), scope);
  scope.detectPreviewPointMp3Vbr = () => { vbrChecks++; return false; };
  return { scope, reads: () => [durationReads, byteReads, vbrChecks] };
}

test('native duration and VBR metadata survive saves and invalidate with audio identity', async () => {
  const f = audioFixture();
  const options = { audioSignatures: { 'song.mp3': 'path,mtime,size' } };
  for (let i = 0; i < 2; i++) {
    const result = await f.scope.processFile({ name: 'set.osz' }, options);
    assert.equal(result.offsetWaveformSources[0].audioDurationMs, 1234);
    assert.equal(result.offsetWaveformSources[0].audioSignature, 'path,mtime,size');
    assert.equal(result.previewPoint[0].audioBitrate.checked, true);
    assert.equal(result.previewPoint[0].audioBitrate.isVbr, false);
  }
  assert.deepEqual(f.reads(), [1, 1, 1]);
  await f.scope.processFile({ name: 'set.osz' }, { audioSignatures: { 'song.mp3': 'path,new-mtime,size' } });
  assert.deepEqual(f.reads(), [2, 2, 2]);
  await f.scope.processFile({ name: 'set.osz' });
  await f.scope.processFile({ name: 'set.osz' });
  assert.deepEqual(f.reads(), [4, 4, 4], 'untracked archives must not reuse metadata across loads');
});

test('failed duration is retried on the next load while successful VBR is retained', async () => {
  const f = audioFixture([0, 2345]);
  const options = { audioSignatures: { 'song.mp3': 'audio' } };
  const load = () => f.scope.processFile({ name: 'set.osz' }, options);
  assert.equal((await load()).offsetWaveformSources[0].audioDurationMs, 0);
  assert.equal((await load()).offsetWaveformSources[0].audioDurationMs, 2345);
  assert.equal((await load()).offsetWaveformSources[0].audioDurationMs, 2345);
  assert.deepEqual(f.reads(), [2, 1, 1]);
});
