const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { bundledFFmpegPath, decodeSpectrogramAudio, parseFloatWav } = require('../../electron/services/spectrogramAudio');
const core = vm.createContext({ Date, setTimeout });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/spectrogram.js'), 'utf8'), core);
const arrayBuffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const audioBuffer = pcm => ({ ...pcm, getChannelData: index => pcm.channels[index] });
const peak = samples => samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);

for (const [name, sampleRate] of [['overshoot.mp3', 44100], ['overshoot.ogg', 48000]]) {
  test(`bundled FFmpeg preserves overshoots, rate and isolated stereo channels: ${name}`, async () => {
    const input = fs.readFileSync(path.join(__dirname, '../fixtures/spectrogram', name));
    const pcm = await decodeSpectrogramAudio(arrayBuffer(input)).promise;
    assert.equal(pcm.sampleRate, sampleRate);
    assert.equal(pcm.numberOfChannels, 2);
    assert.ok(pcm.length > sampleRate * 1.9 && pcm.length < sampleRate * 2.1);
    assert.ok(peak(pcm.channels[0]) > 1.1, 'decoded overshoots must survive');
    // Avoid encoder priming and use the same windows for the clipping comparison.
    const samples = pcm.channels.map(channel => channel.slice(sampleRate / 2, sampleRate));
    const original = core.computeTaikoSpectrogram(audioBuffer({ ...pcm, channels: samples, length: samples[0].length }), { targetCols: 8 });
    const clippedSamples = samples.map(channel => Float32Array.from(channel, x => Math.max(-1, Math.min(1, x))));
    const clipped = core.computeTaikoSpectrogram(audioBuffer({ ...pcm, channels: clippedSamples, length: samples[0].length }), { targetCols: 8 });
    const upperDb = data => {
      const bin = Math.round(19000 * 2048 / sampleRate);
      return Array.from({ length: data.cols }, (_, col) => data.mag[col * data.bins + bin] * 120 - 120)
        .reduce((sum, value) => sum + value, 0) / data.cols;
    };
    assert.ok(upperDb(original) < -110, `clean high band: ${upperDb(original)}`);
    assert.ok(upperDb(clipped) > upperDb(original) + 20, 'clipping creates spurious high frequencies');
    const right = core.computeTaikoSpectrogram(audioBuffer(pcm), { targetCols: 8, channel: 1 });
    const bin = Math.round(17000 * 2048 / sampleRate);
    assert.ok(right.mag[4 * right.bins + bin] * 120 - 120 > -30, 'real high tones must remain');
  });
}

test('float WAV parsing preserves out-of-range samples and rejects truncated/non-finite audio', () => {
  const wav = Buffer.alloc(52);
  wav.write('RIFF'); wav.writeUInt32LE(44, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(3, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(96000, 24); wav.writeUInt32LE(384000, 28);
  wav.writeUInt16LE(4, 32); wav.writeUInt16LE(32, 34);
  wav.write('data', 36); wav.writeUInt32LE(0xffffffff, 40);
  wav.writeFloatLE(1.25, 44); wav.writeFloatLE(-1.5, 48);
  const pcm = parseFloatWav(wav);
  assert.deepEqual(Array.from(pcm.channels[0]), [1.25, -1.5]);
  assert.equal(pcm.sampleRate, 96000);
  assert.throws(() => parseFloatWav(wav.subarray(0, 51)), /Incomplete/);
  wav.writeFloatLE(NaN, 44);
  assert.throws(() => parseFloatWav(wav), /Non-finite/);
});

test('invalid input, decoder errors and cancellation reject cleanly', async () => {
  assert.throws(() => decodeSpectrogramAudio(new Uint8Array(10)), /Invalid encoded/);
  await assert.rejects(decodeSpectrogramAudio(new ArrayBuffer(16)).promise, /FFmpeg decode failed/);
  const bytes = fs.readFileSync(path.join(__dirname, '../fixtures/spectrogram/overshoot.mp3'));
  const task = decodeSpectrogramAudio(arrayBuffer(bytes));
  task.cancel();
  await assert.rejects(task.promise, { name: 'AbortError' });
  await assert.rejects(decodeSpectrogramAudio(arrayBuffer(bytes), { timeoutMs: 1 }).promise, /timed out/);
  await assert.rejects(decodeSpectrogramAudio(arrayBuffer(bytes), { executable: 'missing-ffmpeg-for-test.exe' }).promise, /ENOENT/);
  assert.equal(bundledFFmpegPath({ isPackaged: true, resourcesPath: 'C:/app/resources' }),
    path.join('C:/app/resources', 'ffmpeg/ffmpeg.exe'));
});
