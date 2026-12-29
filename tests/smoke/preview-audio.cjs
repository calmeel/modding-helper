// Run with: node tests/smoke/preview-audio.cjs
// Render through Chromium's real Web Audio graph without playing system audio.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startSmokeRun } = require('../helpers/smokeRun.cjs');
const output = startSmokeRun({ output: path.resolve(__dirname, '../../electron/dist-verify/audio'),
  executable: require('electron') });
if (!output) return;
app.setPath('userData', fs.mkdtempSync(path.join(output, 'profile-')));
const code = fs.readFileSync(path.resolve(__dirname, '../../electron/inject/previewAudio.js'), 'utf8');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadURL('about:blank');
  const result = await win.webContents.executeJavaScript(`(async () => {
    const createAudio = new Function('fetch', 'setInterval', 'clearInterval', ${JSON.stringify(code + '\nreturn createElectronPreviewAudio;')});
    const results = [];
    for (const rate of [1, 1.5, 0.25]) {
      const sr = 48000;
      const ctx = new OfflineAudioContext(2, sr * 0.8, sr);
      const input = ctx.createBuffer(2, sr * 4, sr);
      for (let c = 0; c < 2; c++) {
        const data = input.getChannelData(c);
        // A seek crosses from positive DC to negative DC: a hard cut would step by 1.6.
        for (let i = 0; i < data.length; i++) data[i] = (i < sr * 2 ? 0.8 : -0.8) * (c ? -1 : 1);
      }
      const timers = new Set();
      const factory = createAudio(async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }),
        fn => { timers.add(fn); return fn; }, fn => timers.delete(fn));
      // Keep the real AudioBuffer and real nodes; replace only decoding of the test input.
      ctx.decodeAudioData = async () => input;
      const audio = factory(() => ctx);
      audio.setSrc('fixture');
      for (let i = 0; i < 10 && audio.loadState !== 'ready'; i++) await Promise.resolve();
      if (audio.loadState !== 'ready') throw new Error('fixture did not load');
      audio.playbackRate = rate;
      await audio.play();
      const tasks = [];
      for (const time of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
        tasks.push(ctx.suspend(time).then(async () => {
          if (time === 0.1) audio.currentTime = 2.2;
          if (time === 0.2) audio.currentTime = 0.2;
          for (const pump of [...timers]) pump();
          await ctx.resume();
        }));
      }
      const rendered = await ctx.startRendering();
      await Promise.all(tasks);
      const left = rendered.getChannelData(0), right = rendered.getChannelData(1);
      let step = 0, peak = 0, stereoError = 0, stepAt = 0, peakAt = 0;
      for (let i = 1; i < left.length; i++) {
        if (Math.abs(left[i] - left[i - 1]) > step) { step = Math.abs(left[i] - left[i - 1]); stepAt = i / sr; }
        if (Math.abs(left[i]) > peak) { peak = Math.abs(left[i]); peakAt = i / sr; }
        stereoError = Math.max(stereoError, Math.abs(left[i] + right[i]));
      }
      results.push({ rate, step, peak, stepAt, peakAt, stereoError, afterSeek: left[Math.round(sr * 0.15)], afterReturn: left[Math.round(sr * 0.25)] });
      audio.pause();
    }
    return results;
  })()`);
  for (const r of result) {
    assert.ok(r.step < 0.01, `click-sized step: ${JSON.stringify(r)}`);
    assert.ok(r.peak <= 0.801, `overlapping voices amplified the signal: ${JSON.stringify(r)}`);
    assert.ok(r.stereoError < 1e-6);
    assert.ok(r.afterSeek < -0.79 && r.afterReturn > 0.79, `seek did not reach destination: ${JSON.stringify(r)}`);
  }
  console.log(JSON.stringify(result));
  win.destroy(); app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
setTimeout(() => { console.error('Audio render timed out'); app.exit(1); }, 30000).unref();
