const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { waitFor } = require('../helpers/wait.cjs');
const load = (scope, file) => vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

test('analysis views share one float decode, common settings, and reject a replaced source', async () => {
  let calls = 0;
  const pending = [], cancelled = [], saved = new Map();
  const scope = vm.createContext({ AbortController, Promise, Set,
    localStorage: { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }),
    window: { addEventListener() {}, electronAPI: {
      cancelSpectrogramAudio: id => cancelled.push(id),
      decodeSpectrogramAudio: () => { calls++; const item = deferred(); pending.push(item); return item.promise; }
    } }
  });
  load(scope, 'electron/inject/spectrogramSource.js');
  const source = scope.getElectronSpectrogramSource();
  assert.equal(scope.getElectronSpectrogramSource(), source);
  const first = source.load('blob:one');
  const second = source.load('blob:one');
  assert.equal(first, second);
  await waitFor(() => pending.length === 1, 'first decoder request');
  const pcm = { sampleRate: 44100, length: 2, numberOfChannels: 2,
    channels: [new Float32Array([1.25, -1.4]), new Float32Array([0.2, 0.4])] };
  pending[0].resolve(pcm);
  const buffer = await first;
  assert.equal(buffer.getChannelData(0)[0], 1.25);
  let changed = 0; source.subscribe(() => changed++);
  source.setChannel(1); source.setColorMap('alt');
  assert.equal(source.snapshot().channel, 1);
  assert.equal(source.snapshot().colorMap, 'alt');
  assert.equal(saved.get('moddingHelperSpectrogramColor'), 'alt');
  assert.equal(changed, 2);
  assert.equal(await source.load('blob:one'), buffer);
  assert.equal(calls, 1, 'channel, palette and view changes must not decode again');
  const stale = source.load('blob:two');
  await waitFor(() => pending.length === 2, 'second decoder request');
  source.sync('blob:three');
  pending[1].resolve(pcm);
  await assert.rejects(stale, { name: 'AbortError' });
  assert.equal(source.snapshot().buffer, null);
  assert.equal(source.snapshot().channel, 0);
  assert.ok(cancelled.length > 0);
  const current = source.load('blob:three');
  await waitFor(() => pending.length === 3, 'replacement decoder request');
  pending[2].resolve(pcm);
  assert.equal((await current).sampleRate, 44100);
  source.sync(null);
  assert.equal(source.snapshot().status, 'empty');
  assert.equal(source.snapshot().buffer, null);
});

test('preview FFT tiles have stable boundaries and centered timestamps without a trailing-window delay', async () => {
  const scope = vm.createContext({ Date, setTimeout });
  load(scope, 'app/electron/spectrogram.js');
  const sampleRate = 8192, samples = new Float32Array(16384);
  const impulse = Math.round(sampleRate * 1.020);
  samples[impulse] = 1.25;
  const buffer = { sampleRate, length: samples.length, numberOfChannels: 1, getChannelData: () => samples };
  const opts = { fftSize: 256, hopSamples: 16, channel: 0, targetCols: 96, firstColumn: 480 };
  const all = await scope.computeTaikoSpectrogramAsync(buffer, opts);
  const a = await scope.computeTaikoSpectrogramAsync(buffer, { ...opts, targetCols: 48 });
  const b = await scope.computeTaikoSpectrogramAsync(buffer, { ...opts, firstColumn: 528, targetCols: 48 });
  assert.deepEqual(Array.from(all.mag), [...a.mag, ...b.mag]);
  let best = 0;
  for (let col = 1; col < all.cols; col++) if (all.mag[col * all.bins + 32] > all.mag[best * all.bins + 32]) best = col;
  const centerMs = (opts.firstColumn + best + 0.5) * opts.hopSamples * 1000 / sampleRate;
  assert.ok(Math.abs(centerMs - impulse * 1000 / sampleRate) <= 2);
  const tail = await scope.computeTaikoSpectrogramAsync(buffer, { ...opts, firstColumn: 1023 });
  assert.equal(tail.cols, 1);
  assert.ok(tail.mag.every(Number.isFinite));
});

test('preview tiles reuse PCM/FFTs across scrolling, recolor without FFTs, and stop while suspended', async () => {
  const scope = vm.createContext({ Date, setTimeout, Map, Set });
  scope.window = scope;
  scope.document = { createElement: () => ({ getContext: () => ({
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }), putImageData() {}
  }) }) };
  load(scope, 'app/electron/spectrogram.js');
  load(scope, 'electron/inject/previewSpectrogram.js');
  const samples = Float32Array.from({ length: 44100 * 20 }, (_, i) => Math.sin(i / 7) * 1.2);
  const buffer = { sampleRate: 44100, length: samples.length, numberOfChannels: 2, getChannelData: () => samples };
  let snapshot = { url: 'blob:tone', buffer, status: 'ready', channel: 0, colorMap: 'spek' }, calls = 0;
  const compute = scope.computeTaikoSpectrogramAsync;
  scope.computeTaikoSpectrogramAsync = (...args) => { calls++; return compute(...args); };
  const preview = scope.createElectronPreviewSpectrogram({ snapshot: () => snapshot });
  let state;
  const view = () => (state = preview.view(1000, 1800, 0.5, 40));
  await waitFor(() => view().status === 'ready', 'visible tiles');
  // Let the single prefetch complete, then returning to the viewport needs no work.
  await new Promise(resolve => setTimeout(resolve, 150));
  const settled = calls, firstImage = view().tiles[0].canvas;
  for (let i = 0; i < 20; i++) view();
  assert.equal(calls, settled);
  snapshot = { ...snapshot, colorMap: 'alt' };
  assert.notEqual(view().tiles[0].canvas, firstImage);
  assert.equal(calls, settled, 'palette changes use existing magnitudes');
  const recolored = state.tiles[0].canvas;
  state = preview.view(1000, 1800, 0.5, 120);
  assert.notEqual(state.tiles[0].canvas, recolored);
  assert.equal(state.scale, 'mel');
  assert.equal(state.minDb, -120);
  assert.equal(state.maxDb, 0);
  assert.equal(calls, settled, 'lane resizing does not rerun FFTs');
  preview.view(12000, 12800, 0.5, 40);
  preview.suspend();
  const stopped = calls;
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(calls, stopped, 'disabled/Test/hidden previews must not schedule more FFT work');
  snapshot = { ...snapshot, buffer: null, status: 'empty' };
  assert.equal(view().status, 'empty');
  assert.equal(state.tiles.length, 0, 'replacing/unloading audio releases old tiles');
});

test('fixed Mel axis expands the low band and supports exact inverse mapping', () => {
  const scope = vm.createContext({});
  load(scope, 'electron/inject/previewSpectrogram.js');
  const ratio = scope.previewSpectrogramFrequencyRatio;
  const frequency = scope.previewSpectrogramFrequencyAt;
  assert.ok(ratio(1000, 22050) > 1000 / 22050 * 4);
  for (const hz of [0, 100, 500, 1000, 5000, 22050]) {
    assert.ok(Math.abs(frequency(ratio(hz, 22050), 22050) - hz) < 0.00001);
  }
});

test('large seeks and zoom changes keep the same whole-song base while detail tiles are pending', async () => {
  const jobs = [];
  const scope = vm.createContext({ Date, setTimeout, Map, Set });
  scope.window = scope;
  scope.taikoSpectrogramColor = () => [100, 100, 100];
  scope.document = { createElement: () => ({ getContext: () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {}
  }) }) };
  scope.computeTaikoSpectrogramAsync = (buffer, opts) => {
    const job = { ...deferred(), opts }; jobs.push(job); return job.promise;
  };
  load(scope, 'electron/inject/previewSpectrogram.js');
  const buffer = { sampleRate: 1000, length: 100000, numberOfChannels: 2 };
  let snapshot = { buffer, channel: 0, colorMap: 'spek', status: 'ready' };
  const preview = scope.createElectronPreviewSpectrogram({ snapshot: () => snapshot });
  assert.equal(preview.view(0, 1000, 0.5, 40).overview, null);
  assert.equal(jobs.length, 1);
  preview.view(60000, 61000, 0.5, 40);
  assert.equal(jobs[0].opts.shouldCancel(), false, 'seeking must not restart the whole-song analysis');
  const cols = jobs[0].opts.targetCols;
  jobs[0].resolve({ cols, bins: 3, nyquist: 500, mag: new Float32Array(cols * 3).fill(0.5) });
  await waitFor(() => jobs.length === 2, 'detail analysis starts after the base');
  const first = preview.view(60000, 61000, 0.5, 40);
  assert.equal(first.status, 'loading');
  assert.equal(first.decoding, false);
  assert.equal(first.tiles.length, 0);
  assert.ok(first.overview && first.overview.endMs >= 100000);
  const jumped = preview.view(90000, 91000, 2, 80);
  assert.equal(jumped.overview.canvas, first.overview.canvas, 'every destination has an immediate base image');
  assert.equal(jobs.length, 2, 'the base is not recalculated for a seek, zoom or lane resize');
  preview.suspend();
  preview.view(10000, 11000, 0.25, 40);
  assert.equal(preview.view(10000, 11000, 0.25, 40).overview.canvas, first.overview.canvas);
  snapshot = { ...snapshot, channel: 1 };
  assert.equal(preview.view(10000, 11000, 0.25, 40).overview, null, 'a different channel must not reuse the old image');
  preview.suspend();
  jobs[1].resolve({ cols: 256, bins: 3, nyquist: 500, mag: new Float32Array(256 * 3) });
});

test('compressed Mel rows retain narrow tones and use the fixed -120 to 0 dB color range', () => {
  const scope = vm.createContext({});
  scope.window = scope;
  scope.taikoSpectrogramColor = level => {
    const value = Math.round(Math.max(0, Math.min(1, level)) * 255);
    return [value, value, value];
  };
  scope.document = { createElement: () => {
    const canvas = {};
    canvas.getContext = () => ({
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: image => { canvas.image = image; }
    });
    return canvas;
  } };
  load(scope, 'electron/inject/previewSpectrogram.js');
  const data = { cols: 1, bins: 1025, nyquist: 22050, floorDb: -120, ceilDb: 0, mag: new Float32Array(1025) };
  for (const height of [16, 48, 80]) {
    for (const bin of [0, 5, 32, 100, 500, 900, 1024]) {
      data.mag.fill(0); data.mag[bin] = 0.8;
      const canvas = scope.createPreviewSpectrogramBitmap(data, 'spek', height);
      const visible = Array.from({ length: height }, (_, y) => canvas.image.data[y * 4]);
      assert.ok(visible.some(level => level > 200), `bin ${bin} must survive downsampling to ${height} pixels`);
    }
  }
  data.mag.fill(0); data.mag[32] = 50 / 120; // -70 dB
  const original = data.mag.slice();
  const bitmap = scope.createPreviewSpectrogramBitmap(data, 'spek', 32);
  const levels = bitmap.image.data.filter((_, i) => i % 4 === 0);
  assert.equal(Math.max(...levels), Math.round(50 / 120 * 255));
  assert.equal(Math.min(...levels), 0, 'the -120 dB floor stays black');
  assert.deepEqual(data.mag, original, 'rendering does not alter spectral values');
});
