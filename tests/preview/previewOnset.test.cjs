const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { waitFor } = require('../helpers/wait.cjs');
function fixture() {
  const scope = vm.createContext({ Date, setTimeout });
  scope.window = scope;
  for (const file of ['app/electron/spectrogram.js', 'electron/inject/previewOnset.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
  }
  return scope;
}
function buffer(sr, channels) {
  return { sampleRate: sr, length: channels[0].length, numberOfChannels: channels.length,
    getChannelData: i => channels[i] };
}

test('silent, short and empty PCM remain finite and silent at native sample rates', async () => {
  const s = fixture();
  for (const sr of [22050, 44100, 48000]) for (const length of [0, 1, sr / 2]) {
    const data = await s.computePreviewOnset(buffer(sr, [new Float32Array(length)]), () => false);
    assert.ok(Array.from(data.values).every(v => v === 0));
    assert.equal(data.durationMs, length * 1000 / sr);
    assert.ok(Math.abs(data.stepMs - 3) < 0.03);
  }
});

test('transients retain original timestamps and opposite-phase stereo does not cancel', async () => {
  const s = fixture();
  for (const sr of [22050, 44100, 48000]) {
    const samples = new Float32Array(sr);
    samples[Math.round(sr * 0.25)] = 1;
    samples[Math.round(sr * 0.75)] = 0.5;
    const mono = await s.computePreviewOnset(buffer(sr, [samples]), () => false);
    const stereo = await s.computePreviewOnset(buffer(sr, [samples, samples.map(v => -v)]), () => false);
    assert.deepEqual(Array.from(stereo.values), Array.from(mono.values));
    for (const time of [250, 750]) {
      const first = Math.floor((time - 20) / mono.stepMs), last = Math.ceil((time + 20) / mono.stepMs);
      let peak = first;
      for (let i = first; i <= last; i++) if (mono.values[i] > mono.values[peak]) peak = i;
      assert.ok(mono.values[peak] > 0.1);
      assert.ok(Math.abs(peak * mono.stepMs - time) < 12, 'analysis keeps source timestamps; drawing applies the visual offset');
    }
    assert.ok(Array.from(mono.values).every(v => Number.isFinite(v) && v >= 0 && v <= 1));
  }
});

test('steady tone is suppressed relative to its attack', async () => {
  const s = fixture(), sr = 44100;
  const samples = Float32Array.from({ length: sr }, (_, i) => i < sr / 4 ? 0 : 0.5 * Math.sin(i * 2 * Math.PI * 1000 / sr));
  const data = await s.computePreviewOnset(buffer(sr, [samples]), () => false);
  const sustain = Array.from(data.values.slice(Math.ceil(400 / data.stepMs), Math.floor(900 / data.stepMs)));
  assert.ok(Math.max(...sustain) < 0.05);
});

test('analysis caches PCM and ignores replaced, cancelled and failed jobs', async () => {
  const s = fixture(), jobs = [];
  s.createPreviewOnsetAnalysis = () => ({});
  s.computePreviewOnset = (pcm, cancelled) => new Promise((resolve, reject) => jobs.push({ pcm, cancelled, resolve, reject }));
  const lane = s.createElectronPreviewOnset();
  assert.equal(lane.sync({ decodedBuffer: null, loadState: 'error' }).status, 'error');
  const audio = { decodedBuffer: {} };
  assert.equal(lane.sync(audio).status, 'loading');
  lane.sync(audio); assert.equal(jobs.length, 1);
  audio.decodedBuffer = {};
  lane.sync(audio); assert.equal(jobs[0].cancelled(), true);
  jobs[0].resolve({ stale: true }); jobs[1].resolve({ current: true });
  await waitFor(() => lane.sync(audio).status === 'ready', 'analysis completion');
  const ready = lane.sync(audio);
  assert.equal(ready.data.current, true);
  lane.suspend(); assert.equal(lane.sync(audio), ready);
  lane.reset(); lane.sync(audio); lane.suspend();
  assert.equal(jobs[2].cancelled(), true);
  lane.sync(audio); jobs[3].reject(new Error('bad PCM'));
  await waitFor(() => lane.sync(audio).status === 'error', 'analysis failure');
  lane.sync(audio); assert.equal(jobs.length, 4);
});

test('onset output matches the previous FFT implementation exactly', async () => {
  const s = fixture(), legacy = fixture();
  legacy.taikoFFT = require('../helpers/referenceFFT.cjs');
  const sr = 44100;
  const samples = Float32Array.from({ length: sr }, (_, i) =>
    Math.sin(i / 13) * (i % 5000 < 1000 ? 0.7 : 0.02));
  const pcm = buffer(sr, [samples, samples.map((v, i) => v * Math.cos(i / 300))]);
  const expected = await legacy.computePreviewOnset(pcm, () => false);
  const actual = await s.computePreviewOnset(pcm, () => false);
  assert.deepEqual(Array.from(actual.values), Array.from(expected.values));
  assert.equal(actual.stepMs, expected.stepMs);
});

test('suspend retains progress, resumes once and discards checkpoints on source replacement', async () => {
  const s = fixture(), timers = [], created = [], create = s.createPreviewOnsetAnalysis;
  let clock = 0;
  s.Date = { now: () => (clock += 20) }; // Yield after every complete frame.
  s.setTimeout = resolve => timers.push(resolve);
  s.createPreviewOnsetAnalysis = pcm => { const job = create(pcm); created.push(job); return job; };
  const samples = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 7));
  const pcm = buffer(44100, [samples]);
  const expected = await fixture().computePreviewOnset(pcm, () => false);
  const lane = s.createElectronPreviewOnset(), audio = { decodedBuffer: pcm };
  lane.sync(audio);
  const job = created[0];
  assert.equal(job.frame, 1);
  lane.suspend();
  const spectrum = job.previous[0].slice();
  timers.shift()(); await Promise.resolve(); await Promise.resolve();
  assert.equal(job.frame, 1, 'suspended runner stops without advancing');
  assert.deepEqual(job.previous[0], spectrum);
  lane.sync(audio); lane.sync(audio);
  assert.equal(created.length, 1, 'resume reuses the existing checkpoint');
  assert.equal(job.frame, 2);
  // Also resume before the cancelled runner gets its next turn.
  lane.suspend(); lane.sync(audio);
  assert.equal(job.frame, 3);
  for (let i = 0; i < 30 && lane.sync(audio).status !== 'ready'; i++) {
    while (timers.length) { timers.shift()(); await Promise.resolve(); }
    await Promise.resolve();
  }
  const ready = lane.sync(audio);
  assert.equal(ready.status, 'ready');
  assert.deepEqual(Array.from(ready.data.values), Array.from(expected.values));
  lane.suspend(); assert.equal(lane.sync(audio), ready);
  audio.decodedBuffer = buffer(44100, [new Float32Array(1000)]);
  lane.sync(audio); const replaced = created[1]; lane.suspend();
  audio.decodedBuffer = pcm; lane.sync(audio);
  assert.equal(created.length, 3, 'new audio discards a suspended checkpoint');
  assert.notEqual(created[2], job);
  lane.reset();
  while (timers.length) { timers.shift()(); await Promise.resolve(); }
  assert.equal(replaced.frame, 1, 'obsolete source never advances after replacement');
});

test('real analysis yields and supports cancellation', async () => {
  const s = fixture(); let cancelled = false;
  const promise = s.computePreviewOnset(buffer(44100, [new Float32Array(44100 * 5)]), () => cancelled);
  cancelled = true;
  assert.equal(await promise, null);
});
