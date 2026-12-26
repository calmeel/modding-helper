const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const core = vm.createContext({ Date, setTimeout });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/formatters/common.js'), 'utf8'), core);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/spectrogram.js'), 'utf8'), core);
const buffer = (channels, sampleRate = 44100) => ({ sampleRate, length: channels[0].length,
  numberOfChannels: channels.length, getChannelData: i => channels[i] });
const tone = (length, period, amplitude = 1) => Float32Array.from({ length },
  (_, i) => amplitude * Math.sin(2 * Math.PI * i / period));
const db = (data, column, bin) => data.mag[column * data.bins + bin] * 120 - 120;

test('Spek calibration: Hann-windowed full-scale tone is -12.05 dB, amplitude halving is -6.02 dB', () => {
  const full = core.computeTaikoSpectrogram(buffer([tone(2048, 32)]), { targetCols: 1 });
  const half = core.computeTaikoSpectrogram(buffer([tone(2048, 32, 0.5)]), { targetCols: 1 });
  assert.equal(full.bins, 1025);
  assert.ok(Math.abs(db(full, 0, 64) - (-12.045442)) < 0.001);
  assert.ok(Math.abs(db(half, 0, 64) - db(full, 0, 64) + 6.0206) < 0.001);
});

test('channels are independent, including opposite-phase stereo', () => {
  const left = tone(2048, 32), right = Float32Array.from(left, x => -x);
  const stereo = buffer([left, right]);
  const first = core.computeTaikoSpectrogram(stereo, { targetCols: 1 });
  const second = core.computeTaikoSpectrogram(stereo, { targetCols: 1, channel: 1 });
  assert.equal(first.channel, 0);
  assert.equal(second.channel, 1);
  assert.ok(db(first, 0, 64) > -13);
  assert.deepEqual(Array.from(first.mag), Array.from(second.mag));
  const silent = core.computeTaikoSpectrogram(buffer([left, new Float32Array(2048)]), { targetCols: 1, channel: 1 });
  assert.ok(silent.mag.every(x => x === 0));
});

test('each time interval averages its FFTs in dB before clipping, without skipping a transient', () => {
  const n = 256;
  const samples = new Float32Array(n * 8);
  for (let frame = 0; frame < 8; frame++) samples.set(tone(n, 16, frame === 2 ? 1 : 0.001), frame * n);
  const fine = core.computeTaikoSpectrogram(buffer([samples]), { fftSize: n, targetCols: 8 });
  const coarse = core.computeTaikoSpectrogram(buffer([samples]), { fftSize: n, targetCols: 2 });
  const expected = [0, 1, 2, 3].reduce((sum, column) => sum + db(fine, column, 16), 0) / 4;
  assert.ok(Math.abs(db(coarse, 0, 16) - expected) < 0.001);
  assert.ok(db(coarse, 0, 16) > db(coarse, 1, 16) + 14);
  // One truly silent FFT makes the dB mean -Infinity, rather than an average
  // of already clipped display values or linear power.
  samples.fill(0, n, n * 2);
  const silence = core.computeTaikoSpectrogram(buffer([samples]), { fftSize: n, targetCols: 2 });
  assert.equal(silence.mag[16], 0);
});

test('short intervals use trailing windows; fractional boundaries cover the final interval', () => {
  const samples = tone(1001, 16);
  const data = core.computeTaikoSpectrogram(buffer([samples]), { fftSize: 64, targetCols: 23 });
  assert.equal(data.cols, 23);
  assert.ok(data.mag.every(Number.isFinite));
  assert.equal(data.duration, 1001 / 44100);
  // Final interval is shorter than an FFT: compare to its complete trailing window.
  const tail = core.computeTaikoSpectrogram(buffer([samples.slice(-64)]), { fftSize: 64, targetCols: 1 });
  assert.deepEqual(Array.from(data.mag.slice(-33)), Array.from(tail.mag));
  for (const length of [0, 1, 17, 2047]) {
    const short = core.computeTaikoSpectrogram(buffer([new Float32Array(length)]));
    assert.equal(short.cols, Math.min(length, 1600));
    assert.ok(short.mag.every(x => x === 0));
  }
});

test('a narrow-band source leaves the high-frequency region dark and retains real high tones', () => {
  const low = core.computeTaikoSpectrogram(buffer([tone(8192, 32)]), { targetCols: 2 });
  for (let col = 0; col < low.cols; col++) {
    assert.ok(db(low, col, 64) > -13);
    assert.ok(low.mag.slice(col * low.bins + 750, (col + 1) * low.bins).every(x => x < 0.01));
  }
  const highTone = Float32Array.from({ length: 2048 }, (_, i) => Math.sin(2 * Math.PI * 900 * i / 2048));
  const high = core.computeTaikoSpectrogram(buffer([highTone]), { targetCols: 1 });
  assert.ok(db(high, 0, 900) > -13);
  const nyquist = Float32Array.from({ length: 2048 }, (_, i) => i % 2 ? -1 : 1);
  assert.ok(db(core.computeTaikoSpectrogram(buffer([nyquist]), { targetCols: 1 }), 0, 1024) > -7);
});

test('Spek palettes have calibrated colors and a black floor', () => {
  const color = (value, palette) => Array.from(core.taikoSpectrogramColor(value, palette));
  assert.deepEqual(color(0), [0, 0, 0]);
  assert.deepEqual(color(1), [255, 255, 255]);
  assert.deepEqual(color(0.5), [210, 0, 64]);
  assert.deepEqual(color(0.25), [79, 0, 123]);
  assert.deepEqual(color(0, 'alt'), [0, 0, 0]);
  assert.deepEqual(color(1, 'alt'), [255, 0, 0]);
});

test('async analysis matches synchronous results and can cancel stale work', async () => {
  const audio = buffer([tone(8192, 32)]), opts = { targetCols: 8 };
  const asyncData = await core.computeTaikoSpectrogramAsync(audio, opts);
  assert.deepEqual(Array.from(asyncData.mag), Array.from(core.computeTaikoSpectrogram(audio, opts).mag));
  let checks = 0;
  await assert.rejects(core.computeTaikoSpectrogramAsync(audio, {
    ...opts, shouldCancel: () => ++checks > 2
  }), { name: 'AbortError' });
});

test('renderer includes Nyquist, uses nearest-neighbor scaling, and keeps seek geometry', () => {
  let bitmap, scaling;
  const events = [], presentations = [];
  const labels = [];
  const ctx = new Proxy({
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: img => { bitmap = img; events.push('pixels-ready'); },
    drawImage: (...args) => { scaling = args; },
    fillText: text => { labels.push({ text, font: ctx.font }); }
  }, { get: (obj, key) => key in obj ? obj[key] : () => {} });
  core.window = { devicePixelRatio: 2 };
  core.document = { documentElement: { lang: 'ja' }, createElement: () => ({ getContext: () => ctx }) };
  const visible = new Proxy({ drawImage: (...args) => { presentations.push(args); events.push('present'); },
    clearRect: () => assert.fail('the visible canvas must not be cleared while preparing a frame') },
    { get: (obj, key) => key in obj ? obj[key] : () => {} });
  const canvas = { clientWidth: 600, clientHeight: 300, getContext: () => visible,
    set width(value) { this._width = value; events.push('resize'); }, get width() { return this._width; } };
  const data = { cols: 2, bins: 3, nyquist: 22050, duration: 2,
    floorDb: -120, ceilDb: 0, mag: [0, 0, 1, 0, 0, 0] };
  core.drawTaikoSpectrogram(canvas, data);
  assert.equal(bitmap.height, 3);
  assert.deepEqual(Array.from(bitmap.data.slice(0, 4)), [255, 255, 255, 255]);
  assert.equal(ctx.imageSmoothingEnabled, false);
  assert.equal(scaling[3], 2);
  assert.equal(scaling[4], 3);
  assert.equal(canvas.width, 1200);
  assert.equal(presentations.length, 1, 'one completed offscreen frame is presented');
  assert.ok(events.indexOf('pixels-ready') < events.indexOf('resize'));
  assert.equal(events.at(-1), 'present');
  assert.equal(canvas.__playheadGeom.viewEnd, 2000);
  assert.equal(core.taikoSpectrogramColumns(canvas), 448);
  assert.ok(Math.abs(canvas.__playheadGeom.plot.width / canvas.__playheadGeom.plot.height - 5 / 3) < 1e-12);
  assert.ok(labels.some(label => label.text === '22.05 kHz'));
  assert.ok(labels.some(label => label.text === '00:00'));
  assert.ok(labels.some(label => label.text === '0 dB'));
  assert.ok(labels.every(label => label.font.includes('Arial') && !label.font.includes('Consolas')));
  core.document.documentElement.lang = 'en';
  labels.length = 0;
  core.drawTaikoSpectrogram(canvas, data);
  assert.equal(labels.find(label => label.text === '22.05 kHz').font, '12px sans-serif');
  assert.equal(labels.find(label => label.text === '00:00').font, '12px sans-serif');
  assert.equal(labels.find(label => label.text === '0 dB').font, '10px sans-serif');
});

test('spectrogram height follows width at a fixed 5:3 plot ratio, independently of bitmap or viewport height', () => {
  const parent = { style: {}, clientWidth: 800, clientHeight: 300 };
  const canvas = { parentElement: parent, clientWidth: 800, clientHeight: 300 };
  for (const width of [500, 800, 1200, 1800]) {
    canvas.clientWidth = width;
    canvas.clientHeight = 9999; // Old bitmap or tall popout must not stretch the plot.
    core.taikoSpectrogramColumns(canvas);
    const layout = core.taikoSpectrogramLayout(canvas);
    assert.ok(Math.abs(layout.plot.width / layout.plot.height - 5 / 3) < 1e-12);
    assert.equal(parseFloat(parent.style.height), (width - 152) * 3 / 5 + 32);
  }
});
