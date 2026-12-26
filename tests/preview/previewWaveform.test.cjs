const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(scope, file) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
}

test('waveform shares decoded PCM, caches generation and releases replaced audio', () => {
  let generated = 0;
  const scope = vm.createContext({ createOffsetWaveformData: buffer => {
    generated++;
    if (buffer.fail) throw new Error('invalid PCM');
    return { buffer };
  } });
  load(scope, 'electron/inject/previewWaveform.js');
  const waveform = scope.createElectronPreviewWaveform();
  const audio = { decodedBuffer: null, loadState: 'loading' };
  assert.equal(waveform.sync(audio).status, 'loading');
  audio.decodedBuffer = {};
  const first = waveform.sync(audio);
  assert.equal(first.data.buffer, audio.decodedBuffer);
  assert.equal(waveform.sync(audio), first);
  assert.equal(generated, 1);
  waveform.reset();
  audio.decodedBuffer = null;
  audio.loadState = 'error';
  assert.equal(waveform.sync(audio).data, null);
  assert.equal(waveform.sync(audio).status, 'error');
  audio.decodedBuffer = { fail: true };
  assert.equal(waveform.sync(audio).status, 'error');
  waveform.sync(audio);
  assert.equal(generated, 2, 'failed generation is not retried every frame');
  audio.decodedBuffer = {};
  assert.equal(waveform.sync(audio).status, 'ready');
  assert.equal(generated, 3);
});

function drawingFixture() {
  const paths = [], fills = [], labels = [];
  let points = [];
  const ctx = new Proxy({
    beginPath() { points = []; },
    moveTo(x, y) { points.push([x, y]); },
    lineTo(x, y) { points.push([x, y]); },
    stroke() { paths.push({ points: points.slice(), color: ctx.strokeStyle }); },
    fill() { fills.push({ points: points.slice(), color: ctx.fillStyle }); },
    fillText(text) { labels.push(text); },
    measureText: text => ({ width: text.length * 7 })
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const scope = vm.createContext({});
  scope.window = scope;
  for (const file of ['app/formatters/common.js', 'app/electron/taikoTiming.js', 'app/electron/taikoSpreadView.js',
    'app/charts/offsetWaveformData.js', 'app/charts/offsetWaveformDrawing.js']) load(scope, file);
  const canvas = { clientWidth: 800, clientHeight: 300, getContext: () => ctx };
  const samples = new Float32Array(1000).fill(0.75);
  const data = scope.createOffsetWaveformData({ sampleRate: 1000, length: samples.length,
    numberOfChannels: 1, getChannelData: () => samples });
  const red = [{ time: 0, beatLength: 500, meter: 4 }, { time: 1000, beatLength: 400, meter: 3 }];
  const opts = { waveform: { data, status: 'ready' }, waveformLabel: 'lazer波形',
    gridRed: red, pxPerMs: 0.5, snap: 4 };
  const diff = { name: 'Oni', notes: [], red };
  return { scope, canvas, opts, diff, paths, fills, labels };
}

test('waveform adds one equal-height row without entering Diff or hit geometry, and stays out of Test', () => {
  const f = drawingFixture();
  f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, f.opts);
  const geom = f.canvas.__spreadGeom;
  assert.equal(geom.n, 1);
  assert.equal(geom.rowCount, 2);
  assert.equal(geom.hits.length, 0);
  const wave = f.fills.find(fill => fill.color === 'rgba(120, 215, 255, 0.9)');
  assert.ok(wave.points.every(p => p[1] >= geom.topPad + geom.laneH + 3
    && p[1] <= geom.topPad + 2 * geom.laneH - 3));
  assert.ok(f.labels.includes('lazer波形'));
  f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, svMode: true });
  assert.equal(f.canvas.__spreadGeom.rowCount, 1);
  f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, waveform: null });
  assert.equal(f.canvas.__spreadGeom.rowCount, 1);
});

test('waveform alone retains snap grid including BPM changes and leaves audio boundaries blank', () => {
  const f = drawingFixture();
  f.scope.drawTaikoSpread(f.canvas, [], 500, f.opts);
  assert.equal(f.canvas.__spreadGeom.n, 0);
  assert.equal(f.canvas.__spreadGeom.rowCount, 1);
  const wave = f.fills.find(fill => fill.color === 'rgba(120, 215, 255, 0.9)');
  // judgmentX=460; audio now occupies -20..980ms, at x=200..700.
  assert.equal(Math.min(...wave.points.map(p => p[0])), 200);
  assert.equal(Math.max(...wave.points.map(p => p[0])), 700);
  const verticalAt = x => f.paths.some(p => p.points.length === 2
    && p.points[0][0] === x && p.points[1][0] === x);
  assert.ok(verticalAt(522.5), '1/4 tick at 625ms');
  assert.ok(verticalAt(760), 'new BPM tick at 1100ms');
  assert.equal(verticalAt(491.25), false);
  f.paths.length = 0;
  f.scope.drawTaikoSpread(f.canvas, [], 500, { ...f.opts, snap: 8 });
  assert.ok(verticalAt(491.25), '1/8 tick at 562.5ms');
  f.fills.length = 0;
  f.scope.drawTaikoSpread(f.canvas, [], 5000, f.opts);
  assert.equal(f.fills.some(fill => fill.color === 'rgba(120, 215, 255, 0.9)'), false);
});

test('NC highlighting tolerates all Diffs hidden while audio lanes keep their grid', () => {
  const f = drawingFixture();
  for (const displayMode of ['stable', 'lazer']) {
    assert.doesNotThrow(() => f.scope.drawTaikoSpread(f.canvas, [], 500,
      { ...f.opts, showNcCymbal: true, displayMode }));
    assert.ok(f.canvas.__spreadGeom.rowCount >= 1);
  }
});

test('snap grid extends the first red backwards with matching divisions, colors and meter', () => {
  const f = drawingFixture();
  const ctx = f.canvas.getContext();
  const red = [{ time: 1100, beatLength: 600, meter: 3 }, { time: 2300, beatLength: 400, meter: 4 }];
  const lineAt = x => f.paths.find(p => Math.abs(p.points[0][0] - x) < 1e-7);
  f.scope.drawTaikoGrid(ctx, red, 0, 0, 1, -1000, 1000, 0, 100, 4, false);
  assert.equal(f.paths.length, 14, 'draws even when the first red is outside the viewport');
  assert.equal(lineAt(950).color, 'rgba(90,140,230,0.45)');
  assert.equal(lineAt(800).color, 'rgba(237,80,80,0.45)');
  assert.equal(lineAt(500).color, 'rgba(255,255,255,0.42)');
  assert.equal(lineAt(-700).color, 'rgba(255,255,255,0.75)');
  for (const snap of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16]) {
    f.paths.length = 0;
    f.scope.drawTaikoGrid(ctx, red, 0, 0, 1, 0, 1800, 0, 100, snap, false);
    const before = lineAt(1100 - 600 / snap);
    const after = lineAt(1700 - 600 / snap);
    assert.ok(before && after, 'division 1/' + snap);
    if (snap === 1) assert.equal(before.color, 'rgba(255,255,255,0.42)');
    else assert.equal(before.color, after.color, 'same beat position has the same color at 1/' + snap);
  }
});

test('waveform shows loading, unavailable and error states without hiding the row', () => {
  const f = drawingFixture();
  for (const [status, text] of [['loading', 'Loading'], ['empty', 'No audio'], ['error', 'Failed']]) {
    f.scope.drawTaikoSpread(f.canvas, [], 0, { ...f.opts, waveform: { data: null, status },
      waveformLoadingText: 'Loading', waveformMissingText: 'No audio', waveformErrorText: 'Failed' });
    assert.ok(f.labels.includes(text));
    assert.equal(f.canvas.__spreadGeom.rowCount, 1);
  }
});

test('preview waveform peak at 1020ms appears at 1000ms across zoom and seek positions', () => {
  const f = drawingFixture();
  const samples = new Float32Array(2000);
  for (let i = 1010; i <= 1030; i++) samples[i] = 1 - Math.abs(i - 1020) / 10;
  const data = f.scope.createOffsetWaveformData({ sampleRate: 1000, length: samples.length,
    numberOfChannels: 1, getChannelData: () => samples });
  const originalPoints = JSON.stringify(data.points);
  for (const pxPerMs of [0.25, 1, 2]) {
    for (const time of [980, 1000, 1040]) {
      f.fills.length = 0;
      f.scope.drawTaikoWaveformLane(f.canvas.getContext('2d'),
        { data, status: 'ready' }, time, 400, pxPerMs, 0, 800, 0, 80, f.opts);
      const wave = f.fills.find(fill => fill.color === 'rgba(120, 215, 255, 0.9)');
      const peak = wave.points.reduce((best, point) => point[1] < best[1] ? point : best);
      const expectedX = 400 + (1000 - time) * pxPerMs;
      assert.ok(Math.abs(peak[0] - expectedX) < 2,
        `peak at ${peak[0]}, expected ${expectedX} (zoom=${pxPerMs}, time=${time})`);
    }
  }
  assert.equal(JSON.stringify(data.points), originalPoints, 'shared data stays unshifted for the old tab');
});

test('preview waveform samples the shifted source range and clips its start and end', () => {
  const f = drawingFixture();
  const calls = [];
  f.scope.drawOffsetWaveformData = (ctx, data, plot, start, end) => calls.push({ plot, start, end });
  const draw = time => f.scope.drawTaikoWaveformLane(f.canvas.getContext('2d'),
    f.opts.waveform, time, 100, 1, 0, 200, 0, 80, f.opts);
  draw(500);
  assert.equal(calls[0].start, 420);
  assert.equal(calls[0].end, 620);
  assert.equal(calls[0].plot.left, 0);
  assert.equal(calls[0].plot.right, 200);
  draw(-20);
  assert.equal(calls[1].start, 0);
  assert.equal(calls[1].plot.left, 100, 'audio starts at displayed -20ms');
  draw(980);
  assert.equal(calls[2].end, 1000);
  assert.equal(calls[2].plot.right, 100, 'audio ends at displayed 980ms');
  draw(-121);
  draw(1081);
  assert.equal(calls.length, 3, 'no data is drawn before or after the shifted audio');
});

test('spectrogram and waveform are independent rows outside Diff/hit geometry', () => {
  const f = drawingFixture();
  let views = 0;
  const spectrogram = { view: () => { views++; return { status: 'ready', durationMs: 2000, tiles: [] }; } };
  for (const waveform of [null, f.opts.waveform]) {
    f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, waveform, spectrogram });
    assert.equal(f.canvas.__spreadGeom.n, 1);
    assert.equal(f.canvas.__spreadGeom.rowCount, waveform ? 3 : 2);
    assert.equal(f.canvas.__spreadGeom.hits.length, 0);
  }
  f.scope.drawTaikoSpread(f.canvas, [], 500, { ...f.opts, waveform: null, spectrogram });
  assert.equal(f.canvas.__spreadGeom.rowCount, 1, 'audio row can remain when all Diffs are hidden');
  const beforeTest = views;
  f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, spectrogram, svMode: true });
  assert.equal(f.canvas.__spreadGeom.rowCount, 1);
  assert.equal(views, beforeTest);
});

test('onset row toggles independently, preserves grid and stays outside note geometry', () => {
  const f = drawingFixture();
  const onset = { status: 'ready', data: { values: new Float32Array([0, 1, 0]), stepMs: 250, durationMs: 750 } };
  const spectrogram = { view: () => ({ status: 'ready', durationMs: 1000, tiles: [] }) };
  for (const waveform of [null, f.opts.waveform]) for (const spectrum of [null, spectrogram]) {
    f.fills.length = 0;
    f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, waveform, onset, spectrogram: spectrum,
      onsetLabel: '立ち上がり波形' });
    const geom = f.canvas.__spreadGeom;
    assert.equal(geom.rowCount, 2 + !!waveform + !!spectrum);
    assert.equal(geom.n, 1); assert.equal(geom.hits.length, 0);
    const fill = f.fills.find(fill => fill.color === 'rgba(255, 192, 110, 0.9)');
    const top = geom.topPad + (1 + !!waveform) * geom.laneH;
    assert.ok(fill.points.every(p => p[1] >= top + 3 && p[1] <= top + geom.laneH - 3));
    assert.ok(f.labels.includes('立ち上がり波形'));
    if (spectrum) assert.equal(geom.spectrogramTop, top + geom.laneH);
  }
  f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, onset, spectrogram, svMode: true });
  assert.equal(f.canvas.__spreadGeom.rowCount, 1);
  f.paths.length = 0;
  f.scope.drawTaikoSpread(f.canvas, [], 500, { ...f.opts, waveform: null, onset });
  assert.equal(f.canvas.__spreadGeom.rowCount, 1);
  assert.ok(f.paths.some(p => p.points.length === 2 && p.points[0][0] === 522.5 && p.points[1][0] === 522.5));
});

test('onset drawing applies -20ms across zoom/seek and clips shifted audio boundaries', () => {
  const f = drawingFixture();
  const values = new Float32Array(1001); values[500] = 1;
  const onset = { status: 'ready', data: { values, stepMs: 1, durationMs: 1001 } };
  for (const zoom of [0.25, 1, 2]) for (const time of [480, 500, 520]) {
    f.fills.length = 0;
    f.scope.drawTaikoOnsetLane(f.canvas.getContext(), onset, time, 400, zoom, 0, 800, 0, 80, f.opts);
    const fill = f.fills.find(fill => fill.color === 'rgba(255, 192, 110, 0.9)');
    const peak = fill.points.reduce((a, b) => a[1] < b[1] ? a : b);
    assert.ok(Math.abs(peak[0] - (400 + (480 - time) * zoom)) <= 1);
  }
  for (const [time, left, right] of [[-20, 400, 800], [981, 0, 400]]) {
    f.fills.length = 0;
    f.scope.drawTaikoOnsetLane(f.canvas.getContext(), onset, time, 400, 1, 0, 800, 0, 80, f.opts);
    const fill = f.fills.find(fill => fill.color === 'rgba(255, 192, 110, 0.9)');
    assert.equal(Math.min(...fill.points.map(p => p[0])), left);
    assert.equal(Math.max(...fill.points.map(p => p[0])), right);
  }
  f.fills.length = 0;
  f.scope.drawTaikoOnsetLane(f.canvas.getContext(), onset, -421, 400, 1, 0, 800, 0, 80, f.opts);
  f.scope.drawTaikoOnsetLane(f.canvas.getContext(), onset, 1382, 400, 1, 0, 800, 0, 80, f.opts);
  f.scope.drawTaikoOnsetLane(f.canvas.getContext(), onset, 5000, 400, 1, 0, 800, 0, 80, f.opts);
  assert.equal(f.fills.length, 0);
  for (const [status, text] of [['loading', 'Analyzing'], ['empty', 'No audio'], ['error', 'Failed']]) {
    f.scope.drawTaikoOnsetLane(f.canvas.getContext(), { status, data: null }, 0, 400, 1, 0, 800, 0, 80,
      { onsetLoadingText: 'Analyzing', waveformMissingText: 'No audio', waveformErrorText: 'Failed' });
    assert.ok(f.labels.includes(text));
  }
});

test('spectrum always uses the same height as Diff and waveform lanes', () => {
  const f = drawingFixture();
  const heights = [];
  const spectrogram = { view: (start, end, zoom, height) => {
    heights.push(height); return { status: 'ready', durationMs: 2000, tiles: [] };
  } };
  for (const canvasHeight of [120, 300, 700]) {
    f.canvas.clientHeight = canvasHeight;
    f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, spectrogram, fitLanes: true });
    const geom = f.canvas.__spreadGeom;
    assert.equal(geom.spectrogramHeight, geom.laneH);
    assert.equal(geom.spectrogramTop, 4 + 2 * geom.laneH);
    assert.equal(heights.at(-1), Math.round(geom.laneH));
    assert.ok(geom.spectrogramTop + geom.spectrogramHeight <= canvasHeight - 4);
    assert.equal(geom.n, 1);
    assert.equal(geom.rowCount, 3);
  }
  f.scope.drawTaikoSpread(f.canvas, [f.diff], 500, { ...f.opts, spectrogram, svMode: true });
  assert.equal(f.canvas.__spreadGeom.spectrogramHeight, 0);
  assert.equal(f.canvas.__spreadGeom.rowCount, 1);
});

test('unfitted lanes retain their height and scroll notes, names and audio rows together', () => {
  const f = drawingFixture();
  const diffs = Array.from({ length: 12 }, (_, i) => ({ ...f.diff, name: 'Diff ' + i,
    notes: [{ time: 500, kind: 'don' }] }));
  f.scope.drawTaikoSpread(f.canvas, [diffs[0]], 500, f.opts);
  const normalHeight = f.canvas.__spreadGeom.laneH;
  const normalRadius = f.canvas.__spreadGeom.hits[0].r;
  f.scope.drawTaikoSpread(f.canvas, diffs, 500, f.opts);
  let geom = f.canvas.__spreadGeom;
  assert.equal(geom.laneH, normalHeight);
  assert.equal(geom.hits[0].r, normalRadius);
  assert.ok(geom.maxLaneScroll > 0);
  assert.equal(geom.topPad, 4);
  const firstY = geom.hits[0].y;
  const maxScroll = geom.maxLaneScroll;
  f.scope.drawTaikoSpread(f.canvas, diffs, 500, { ...f.opts, laneScrollRatio: 1 });
  geom = f.canvas.__spreadGeom;
  assert.equal(geom.topPad, 4 - maxScroll);
  assert.equal(geom.hits[0].y, firstY - maxScroll);
  const bottom = geom.topPad + geom.rowCount * geom.laneH;
  assert.ok(bottom <= f.canvas.clientHeight - 4 + 1e-7);
  assert.ok(f.canvas.clientHeight - 4 - bottom < geom.laneH);
  assert.ok(Math.abs(maxScroll / geom.laneH - Math.round(maxScroll / geom.laneH)) < 1e-7);
  for (const svMode of [false, true]) {
    f.scope.drawTaikoSpread(f.canvas, diffs, 500, { ...f.opts, fitLanes: true, laneScrollRatio: 1, svMode });
    assert.ok(f.canvas.__spreadGeom.laneH < normalHeight);
    assert.equal(f.canvas.__spreadGeom.topPad, 4);
    assert.equal(f.canvas.__spreadGeom.maxLaneScroll, 0);
  }
  f.scope.drawTaikoSpread(f.canvas, [], 500, { waveform: null, laneScrollRatio: 1 });
  assert.equal(f.canvas.__spreadGeom.maxLaneScroll, 0);
});

test('compact lane height follows width, remains stable on vertical resize and keeps fit-all sizing', () => {
  const f = drawingFixture();
  const diffs = Array.from({ length: 12 }, (_, i) => ({ ...f.diff, name: 'Diff ' + i }));
  const heights = [];
  for (const [width, height] of [[1240, 660], [1000, 580], [800, 400]]) {
    f.canvas.clientWidth = width;
    f.canvas.clientHeight = height;
    for (const svMode of [false, true]) {
      const opts = { ...f.opts, svMode };
      f.scope.drawTaikoSpread(f.canvas, diffs, 500, opts);
      const wideHeight = f.canvas.__spreadGeom.laneH;
      f.scope.drawTaikoSpread(f.canvas, diffs, 500, { ...opts, laneHeightScale: 1.3 });
      const geom = f.canvas.__spreadGeom;
      const compactHeight = geom.laneH;
      assert.ok(Math.abs(compactHeight / wideHeight - 1.3) < 1e-7);
      if (!svMode) heights.push(compactHeight);
      if (width === 1240) assert.ok(Math.abs((height - 8) / compactHeight - 7) < 0.5);
      assert.ok(geom.maxLaneScroll > 0);
      f.canvas.clientHeight = height + 100;
      f.scope.drawTaikoSpread(f.canvas, diffs, 500, { ...opts, laneHeightScale: 1.3 });
      assert.equal(geom.laneH, compactHeight, 'vertical resize changes the visible count instead of lane height');
      f.canvas.clientHeight = height;
      f.scope.drawTaikoSpread(f.canvas, diffs, 500, { ...opts, laneHeightScale: 1.3, laneScrollRatio: 1 });
      const bottom = geom.topPad + geom.rowCount * geom.laneH;
      assert.ok(bottom <= height - 4 + 1e-7);
      assert.ok(height - 4 - bottom < geom.laneH);
      f.scope.drawTaikoSpread(f.canvas, diffs, 500, { ...opts, laneHeightScale: 1.3, fitLanes: true });
      assert.equal(geom.maxLaneScroll, 0);
      const fittedHeight = geom.laneH;
      f.scope.drawTaikoSpread(f.canvas, diffs, 500, { ...opts, fitLanes: true });
      assert.equal(geom.laneH, fittedHeight);
      f.scope.drawTaikoSpread(f.canvas, diffs, 500, opts);
      assert.equal(geom.laneH, wideHeight);
    }
  }
  assert.ok(heights[0] > heights[1] && heights[1] > heights[2], 'narrower previews have shorter lanes');
});

test('preview spectrum maps 1020ms to 1000ms at every zoom and samples only the shifted source range', () => {
  const f = drawingFixture();
  const images = [], requests = [];
  const ctx = f.canvas.getContext('2d');
  ctx.drawImage = (...args) => images.push(args);
  const spectrogram = { view: (start, end) => {
    requests.push({ start, end });
    return { status: 'ready', durationMs: 2000, tiles: [{ canvas: {}, startMs: 1020, endMs: 1040 }] };
  } };
  for (const zoom of [0.25, 1, 2]) {
    for (const currentTime of [980, 1000, 1040]) {
      f.scope.drawTaikoSpectrogramLane(ctx, spectrogram, currentTime, 400, zoom, 0, 800, 50, 80, f.opts);
      const image = images.at(-1), request = requests.at(-1);
      assert.equal(image[1], 400 + (1000 - currentTime) * zoom);
      assert.equal(image[3], 20 * zoom);
      assert.equal(request.start, currentTime - 400 / zoom + 20);
      assert.equal(request.end, currentTime + 400 / zoom + 20);
    }
  }
  assert.equal(ctx.imageSmoothingEnabled, false);
});

test('a seek draws the destination from the whole-song base without a loading message', () => {
  const f = drawingFixture(), images = [];
  const ctx = f.canvas.getContext('2d');
  ctx.drawImage = (...args) => images.push(args);
  const base = { canvas: { width: 1000, height: 128 }, startMs: 0, endMs: 10000 };
  const spectrogram = { view: () => ({ status: 'loading', decoding: false,
    durationMs: 10000, overview: base, tiles: [] }) };
  f.scope.drawTaikoSpectrogramLane(ctx, spectrogram, 6000, 100, 1, 0, 200, 0, 80,
    { ...f.opts, spectrogramLoadingText: 'Analyzing' });
  assert.equal(images.length, 1);
  assert.equal(images[0][1], 592, 'crop the base at source time 5920 ms, including the visual offset');
  assert.equal(images[0][3], 20);
  assert.equal(images[0][5], 0);
  assert.equal(images[0][7], 200);
  assert.equal(f.labels.includes('Analyzing'), false);
});
