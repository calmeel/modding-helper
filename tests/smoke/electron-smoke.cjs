// Run with: node tests/smoke/electron-smoke.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, clipboard, shell, dialog } = require('electron');
const { withTimeout, waitFor } = require('../helpers/wait.cjs');
const { createSmokeReport, snapshotExpression } = require('../helpers/smokeReport.cjs');
const { startSmokeRun } = require('../helpers/smokeRun.cjs');
const { suites, previewSuites, parseSmokeArgs } = require('./electron-suites.cjs');
const { createPreviewFixture } = require('./electron-preview-fixture.cjs');
let selection;
try {
  selection = parseSmokeArgs(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  if (app) app.exit(1);
  else process.exitCode = 1;
  return;
}
const { list, selected } = selection;
if (list) {
  console.log(suites.map(([name, description]) => `${name}: ${description}`).join('\n'));
  if (app) app.exit(0);
  return;
}
const hasSuite = name => selected.includes(name);
const hasPreviewPart = name => hasSuite('preview') || hasSuite(name);
const executedPreviewSuites = previewSuites.map(([name]) => name).filter(hasPreviewPart);
const needsPreviewAudio = executedPreviewSuites.some(name => name !== 'preview-canvas');
const sourceRoot = path.resolve(__dirname, '../..');
const root = process.env.MODDING_HELPER_SMOKE_APP || sourceRoot;
const output = startSmokeRun({ output: path.join(sourceRoot, 'electron', 'dist-verify', 'smoke', selected.join('+')),
  executable: require('electron') });
if (!output) return;
console.log(`Electron smoke suites: ${selected.join(', ')}`);
app.setPath('userData', fs.mkdtempSync(path.join(output, 'profile-')));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const report = createSmokeReport({ output, name: 'electron', metadata: { suites: selected, previewSuites: executedPreviewSuites, root, profile: app.getPath('userData') } });
let failing = false;
if (root !== sourceRoot) {
  app.setAppPath(root);
  Object.defineProperty(app, 'isPackaged', { value: true });
  Object.defineProperty(process, 'resourcesPath', { value: path.dirname(root) });
  require(path.join(root, 'electron', 'services', 'updater')).setupAutoUpdate = () => {};
}

// Never start the real game memory watcher or alter the user's clipboard/settings.
let currentOsuPath = null;
const watcherMock = {
  setDeliver() {}, start() {}, stop() {}, resendMapInfo() {}, getCurrentOsuPath() { return currentOsuPath; },
};
let copiedText;
clipboard.writeText = async text => { copiedText = text; };
const openedLinks = [];
shell.openExternal = async url => { openedLinks.push(url); };
const openedFolders = [];
shell.openPath = async folder => { openedFolders.push(folder); return ''; };
let skinDialogResult = { canceled: true, filePaths: [] };
dialog.showOpenDialog = async () => skinDialogResult;
const runtimeErrors = [];
const windowEvents = [];
app.on('browser-window-created', (_, win) => {
  win.show = () => { win.__smokeRevealed = true; }; // Run without interrupting the user's desktop.
  win.showInactive = () => {};
  // Native maximize() can reveal a hidden window on Windows. Exercise the app's
  // maximize-event/IPC path without performing the OS window operation.
  let maximized = false;
  win.isMaximized = () => maximized;
  win.maximize = () => { maximized = true; win.emit('maximize'); };
  win.unmaximize = () => { maximized = false; win.emit('unmaximize'); };
  win.on('show', () => runtimeErrors.push(`Unexpected visible test window: ${win.id}`));
  win.webContents.setBackgroundThrottling(false);
  for (const name of ['did-start-loading', 'did-stop-loading', 'did-finish-load', 'did-fail-load', 'will-navigate']) {
    win.webContents.on(name, () => {
      windowEvents.push({ time: Date.now(), window: win.id, event: name, url: win.webContents.getURL() });
      if (windowEvents.length > 40) windowEvents.shift();
    });
  }
  win.webContents.on('preload-error', (_, file, error) => runtimeErrors.push(`${file}: ${error}`));
  win.webContents.on('render-process-gone', (_, details) => runtimeErrors.push(JSON.stringify(details)));
  win.webContents.debugger.attach('1.3');
  win.webContents.debugger.on('message', (_, method, data) => {
    if (method === 'Runtime.exceptionThrown') runtimeErrors.push(JSON.stringify(data.exceptionDetails));
  });
  win.webContents.debugger.sendCommand('Runtime.enable');
});

const beatmap = `osu file format v14
[General]
AudioFilename: audio.wav
PreviewTime:1000
Mode:1
[Metadata]
Title:Security update smoke test
Artist:Test
Creator:Test
Version:Oni
BeatmapID:123
BeatmapSetID:456
[Difficulty]
HPDrainRate:5
CircleSize:5
OverallDifficulty:5
ApproachRate:5
SliderMultiplier:1.4
SliderTickRate:1
[TimingPoints]
0,500,4,1,0,100,1,0
[HitObjects]
256,192,1000,1,0,0:0:0:0:
256,192,1500,1,0,0:0:0:0:
256,192,2000,1,0,0:0:0:0:
`;
function describeWindow(win) {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return `window=${win.id}, destroyed=true`;
  return `window=${win.id}, url=${win.webContents.getURL()}, loading=${win.webContents.isLoading()}`;
}
async function fail(error) {
  if (failing) return;
  failing = true;
  clearTimeout(deadline);
  console.error(error);
  console.error(runtimeErrors);
  console.error(JSON.stringify(windowEvents));
  try {
    await report.saveFailure(error, {
      details: { runtimeErrors, windowEvents, versions: process.versions },
      targets: BrowserWindow.getAllWindows().filter(win => !win.isDestroyed()).map(win => ({
        id: 'window-' + win.id,
        snapshot: () => win.webContents.executeJavaScript(snapshotExpression),
        screenshot: async () => (await win.webContents.capturePage()).toPNG(),
      })),
    });
  } catch (captureError) { console.error('Failure diagnostics unavailable:', captureError); }
  app.exit(1);
}
const deadline = setTimeout(() => { void fail(new Error('Electron smoke test timed out')); }, 90000);
const until = waitFor;
function evaluate(win, code) {
  return withTimeout(() => win.webContents.executeJavaScript(code), 5000,
    () => `renderer evaluation: ${describeWindow(win)}, code=${code.slice(0, 180)}`)
    .catch(error => { throw new Error(`Renderer evaluation failed: ${code.slice(0, 180)}`, { cause: error }); });
}
async function selectFile(win, filePath, expectedName = path.basename(filePath)) {
  const { root: document } = await win.webContents.debugger.sendCommand('DOM.getDocument');
  const { nodeId } = await win.webContents.debugger.sendCommand('DOM.querySelector', {
    nodeId: document.nodeId, selector: '#fileInput',
  });
  await win.webContents.debugger.sendCommand('DOM.setFileInputFiles', { nodeId, files: [filePath] });
  await evaluate(win, `document.getElementById('fileInput').dispatchEvent(new Event('change'))`);
  await until(async () => (await evaluate(win, 'window.__loadedDiffs?.[0]?.fileName')) === expectedName, 'beatmap loading');
}

async function chooseAnalysisCategory(win, value) {
  await evaluate(win, `(() => {
    const select = document.querySelector('#spreadOrderOutput .spread-category-select');
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await until(async () => await evaluate(win, `!document.getElementById('spreadOrderOutput').inert &&
    window.__loadedDiffs.length === ${value === 'excluded' ? 0 : 1}`), 'analysis exclusion refresh');
}

// Load the real module first: a missing or broken watcher must fail this test.
// Replace its runtime methods only, so smoke tests never attach to a real game.
const mainPath = path.join(root, 'electron', 'main.js');
try {
const watcher = require(path.join(root, 'electron', 'osu', 'osuWatcher.js'));
const memoryScript = path.join(root, 'electron', 'osu', 'osuMemory.ps1')
  .replace('app.asar', 'app.asar.unpacked');
fs.accessSync(memoryScript, fs.constants.R_OK);
for (const name of Object.keys(watcherMock)) {
  assert.equal(typeof watcher[name], 'function', `watcher exports ${name}`);
}
Object.assign(watcher, watcherMock);
require(mainPath);
} catch (error) { void fail(error); }
app.whenReady().then(async () => {
  if (failing) return;
  report.checkpoint('startup');
  await until(() => BrowserWindow.getAllWindows().length, 'main window');
  const main = BrowserWindow.getAllWindows()[0];
  const previewFixture = createPreviewFixture({ main, evaluate, until, report });
  const injection = require(path.join(root, 'electron/inject/bundle'));
  const popouts = require(path.join(root, 'electron', 'windows', 'popouts'));
  let chart;
  const sourceMode = mode => evaluate(main, `(() => {
    const select = document.getElementById('osuSourceSelect');
    select.value = '${mode}'; select.dispatchEvent(new Event('change'));
  })()`);
  await until(async () => !main.webContents.isLoading() && await evaluate(main,
    `!!document.getElementById('electron-layout') && getComputedStyle(document.documentElement).visibility === 'visible'`), 'startup UI');
  await until(() => main.__smokeRevealed, 'startup injection completion');
  assert.equal(await evaluate(main, 'typeof window.electronAPI.getPathForFile'), 'function');
  assert.equal(await evaluate(main, 'typeof JSZip'), 'function');
  assert.equal(await evaluate(main, 'typeof require'), 'undefined');
  assert.equal(main.webContents.getLastWebPreferences().sandbox, true);
  console.log('PASS startup and sandbox');
  assert.equal(await evaluate(main, `document.querySelectorAll(
    '.tab-visibility-toggle[data-target-tab="offsetWaveform"], .tab-button[data-tab="offsetWaveform"], #tab-offsetWaveform, #offsetWaveformCanvas'
  ).length`), 0);
  const needsSkins = ['skins', 'sources', 'songs'].some(hasSuite);
  let skinOsu;
  if (needsSkins) {
  report.checkpoint(hasSuite('skins') ? 'skins' : 'fixtures/skin-folder');
  await until(async () => await evaluate(main, `document.getElementById('etb-sound-skin')?.options.length === 1`), 'Default skin option');
  assert.equal(await evaluate(main, `document.getElementById('etb-sound-skin').options[0].textContent === i18n[document.documentElement.lang].electronSoundDefault`), true);
  skinOsu = fs.mkdtempSync(path.join(output, 'local-osu-'));
  for (const skin of ['Full 日本語', 'Partial', 'Empty']) fs.mkdirSync(path.join(skinOsu, 'Skins', skin), { recursive: true });
  // Original silent PCM fixture; never read or copy any user's actual skin.
  const skinWav = Buffer.alloc(44 + 1600);
  skinWav.write('RIFF', 0); skinWav.writeUInt32LE(skinWav.length - 8, 4); skinWav.write('WAVEfmt ', 8);
  skinWav.writeUInt32LE(16, 16); skinWav.writeUInt16LE(1, 20); skinWav.writeUInt16LE(1, 22);
  skinWav.writeUInt32LE(8000, 24); skinWav.writeUInt32LE(16000, 28); skinWav.writeUInt16LE(2, 32);
  skinWav.writeUInt16LE(16, 34); skinWav.write('data', 36); skinWav.writeUInt32LE(1600, 40);
  for (const name of ['hitnormal', 'hitclap', 'hitfinish', 'hitwhistle']) {
    fs.writeFileSync(path.join(skinOsu, 'Skins', 'Full 日本語', `taiko-normal-${name}.wav`), skinWav);
  }
  fs.writeFileSync(path.join(skinOsu, 'Skins', 'Partial', 'taiko-normal-hitnormal.wav'), skinWav);
  async function chooseSkinFolder(folder) {
    skinDialogResult = folder ? { canceled: false, filePaths: [folder] } : { canceled: true, filePaths: [] };
    await evaluate(main, `document.getElementById('etb-osu-folder-choose').click(); true`);
    await until(async () => await evaluate(main, `!document.getElementById('etb-osu-folder-choose').disabled`), 'skin folder dialog result');
  }
  async function selectSoundSkin(name, expectedKey) {
    await evaluate(main, `(() => { const s = document.getElementById('etb-sound-skin'); s.value = ${JSON.stringify(name)}; s.dispatchEvent(new Event('change')); })()`);
    await until(async () => await evaluate(main, `document.getElementById('etb-sound-skin-status').textContent === i18n[document.documentElement.lang][${JSON.stringify(expectedKey)}]`), 'skin audio status ' + expectedKey);
  }
  if (hasSuite('skins')) {
  await chooseSkinFolder(skinOsu);
  assert.equal(await evaluate(main, `document.getElementById('etb-sound-skin').value`), '');
  assert.equal(await evaluate(main, `document.getElementById('etb-sound-skin').options.length`), 4);
  await selectSoundSkin('Partial', 'electronSkinPartial');
  await selectSoundSkin('Empty', 'electronSkinUsingDefault');
  await selectSoundSkin('Full 日本語', 'electronSkinUsing');
  await chooseSkinFolder(null); // cancellation preserves the selected skin
  assert.equal(await evaluate(main, `document.getElementById('etb-sound-skin').value`), 'Full 日本語');
  await chooseSkinFolder(output); // invalid folder preserves the last valid setting
  assert.equal(await evaluate(main, `document.getElementById('etb-osu-folder-path').value`), skinOsu);
  assert.equal(await evaluate(main, `document.getElementById('etb-sound-skin-status').textContent === i18n[document.documentElement.lang].electronSkinInvalidFolder`), true);
  assert.ok((await evaluate(main, `window.electronAPI.selectSoundSkin('../outside')`)).error);
  fs.renameSync(path.join(skinOsu, 'Skins', 'Full 日本語'), path.join(skinOsu, 'Skins', 'Moved'));
  await evaluate(main, `document.getElementById('etb-sound-skin-refresh').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-sound-skin-status').textContent === i18n[document.documentElement.lang].electronSkinMissing`), 'missing selected skin fallback');
  assert.equal(await evaluate(main, `document.getElementById('etb-sound-skin').value`), 'Full 日本語');
  fs.renameSync(path.join(skinOsu, 'Skins', 'Moved'), path.join(skinOsu, 'Skins', 'Full 日本語'));
  await evaluate(main, `document.getElementById('etb-sound-skin-refresh').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-sound-skin-status').textContent === i18n[document.documentElement.lang].electronSkinUsing`), 'restored selected skin');
  console.log('PASS local skin folder dialog, formats, fallback, cancellation and recovery');
  } else {
    // Source/Songs cases need a configured fixture folder, not the skin test sequence.
    await chooseSkinFolder(skinOsu);
    await selectSoundSkin('Full 日本語', 'electronSkinUsing');
  }
  }
  if (hasSuite('startup')) {
  report.checkpoint('startup/update-progress');
  const updateState = () => evaluate(main, `(() => {
    const toast = document.getElementById('etb-update-toast');
    const track = toast.querySelector('[role="progressbar"]');
    return { visible: getComputedStyle(toast).display !== 'none' && toast.getBoundingClientRect().height > 0,
      label: document.getElementById('etb-update-label').textContent,
      percentage: document.getElementById('etb-update-pct').textContent,
      now: track.getAttribute('aria-valuenow'),
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      animation: getComputedStyle(document.getElementById('etb-update-fill')).animationName,
      width: document.getElementById('etb-update-fill').style.width };
  })()`);
  assert.equal((await updateState()).visible, false);
  for (const [pct, phase, key, percentage] of [
    [0, 'preparing', 'electronUpdatePreparingDownload', ''],
    [0, 'downloading', 'electronUpdateDownloading', ' 0%'],
    [42, 'downloading', 'electronUpdateDownloading', ' 42%'],
    [99, 'downloading', 'electronUpdateDownloading', ' 99%'],
    [100, 'finalizing', 'electronUpdateFinalizing', '']
  ]) {
    main.webContents.send('update-progress', pct, phase);
    await until(async () => {
      const state = await updateState();
      return state.visible && state.percentage === percentage && state.width === pct + '%';
    }, 'update progress ' + phase + ' ' + pct);
    for (const language of ['en', 'ja']) {
      const expected = await evaluate(main, `(() => {
        document.getElementById(${JSON.stringify(language === 'ja' ? 'langJa' : 'langEn')}).click();
        return i18n[${JSON.stringify(language)}][${JSON.stringify(key)}];
      })()`);
      const state = await updateState();
      assert.equal(state.label, expected);
      assert.equal(state.now, phase === 'downloading' ? String(pct) : null);
      assert.equal(state.animation, phase === 'downloading' || state.reducedMotion ? 'none' : 'etb-update-progress');
    }
  }
  // Completion and failure use the same hide event; the next attempt must show again.
  for (let attempt = 0; attempt < 2; attempt++) {
    main.webContents.send('update-progress', -1);
    await until(async () => !(await updateState()).visible, 'hide update progress');
    main.webContents.send('update-progress', 0, 'preparing');
    await until(async () => (await updateState()).visible, 'retry update progress');
  }
  main.webContents.send('update-progress', -1);
  await until(async () => !(await updateState()).visible, 'clear update progress');
  console.log('PASS update progress visibility, preparation, percentages, completion, retry and localization');
  report.checkpoint('startup/fonts');
  for (const language of ['ja', 'en', 'ja']) {
    const fonts = await evaluate(main, `(() => {
      document.getElementById(${JSON.stringify(language === 'ja' ? 'langJa' : 'langEn')}).click();
      return ['body', '#etb-title', '#etb-title-suffix', '#langJa', '#etb-tab-main', '#etb-sound-skin', '#shiftOutput'].map(selector =>
        getComputedStyle(document.querySelector(selector)).fontFamily.split(',')[0].replaceAll('"', '').trim());
    })()`);
    assert.deepEqual(fonts, [...Array(6).fill('Arial'), 'Consolas'], `UI and output fonts in ${language}`);
  }
  console.log('PASS Japanese UI font and unchanged English fonts across language switches');
  }
  if (hasSuite('skins')) {
  report.checkpoint('skins/settings-layout');
  await evaluate(main, `document.getElementById('langJa').click(); document.getElementById('toggleTabSettings').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('electron-layout').classList.contains('etb-settings') && document.getElementById('etb-osu-folder-choose').textContent === 'フォルダを選択'`), 'localized sound settings');
  // A first capture also requests painting for the hidden test window.
  await main.webContents.capturePage();
  fs.writeFileSync(path.join(output, 'skin-hit-sound-settings.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `document.getElementById('etb-tab-main').click(); true`);
  }
  await evaluate(main, `document.getElementById('langJa').click(); true`);
  if (hasPreviewPart('preview-canvas')) {
  report.checkpoint('preview/canvas-audio');
  const defaultAudio = await evaluate(main, `(async () => {
    const rate = 44100;
    const ctx = new OfflineAudioContext(1, Math.ceil(rate * 3.8), rate);
    const synth = createTaikoHitSynth(ctx);
    synth.don(false, 0.01); synth.kat(false, 0.85);
    synth.don(true, 1.30); synth.kat(true, 2.15);
    // 240 BPMの16分間隔（62.5ms）で連打しても、次の打撃に余韻を持ち越さない。
    for (let i = 0; i < 16; i++) synth[i % 2 ? 'kat' : 'don'](false, 2.6 + i * 0.0625);
    const rendered = await ctx.startRendering();
    const samples = rendered.getChannelData(0);
    const rms = (start, end) => {
      const values = samples.subarray(Math.floor(start * rate), Math.floor(end * rate));
      return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
    };
    let peak = 0;
    for (const value of samples) {
      if (!Number.isFinite(value)) throw new Error('Non-finite Default waveform');
      peak = Math.max(peak, Math.abs(value));
    }
    const wav = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(wav.buffer);
    const tag = (offset, value) => { for (let i = 0; i < value.length; i++) wav[offset + i] = value.charCodeAt(i); };
    tag(0, 'RIFF'); view.setUint32(4, wav.length - 8, true); tag(8, 'WAVEfmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); tag(36, 'data'); view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(samples[i] * 32767), true);
    let binary = '';
    for (let i = 0; i < wav.length; i += 8192) binary += String.fromCharCode(...wav.subarray(i, i + 8192));
    synth.dispose();
    return { wav: btoa(binary), peak, donRms: rms(0.01, 0.04), katRms: rms(0.85, 0.875),
      tailRms: Math.max(rms(0.07, 0.12), rms(0.895, 0.945)) };
  })()`);
  assert.ok(defaultAudio.peak > 0.9 && defaultAudio.peak < 1, 'Default has a useful peak level without clipping');
  assert.ok(defaultAudio.donRms > 0.20, 'Default don has enough body volume');
  assert.ok(defaultAudio.katRms > 0.12, 'Default kat is audible');
  assert.ok(defaultAudio.tailRms < 0.00001, 'Default hits end before the next 240 BPM sixteenth note');
  fs.writeFileSync(path.join(output, 'default-hit-sounds.wav'), Buffer.from(defaultAudio.wav, 'base64'));
  console.log('PASS rendered Default sounds', JSON.stringify({ ...defaultAudio, wav: undefined }));
  const glowSample = await evaluate(main, `(() => {
    const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 280;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1a1a1f'; ctx.fillRect(0, 0, 960, 280);
    [1, 0.5, 0].forEach((alpha, index) => {
      const x = 160 + index * 320;
      drawTaikoKiaiGlow(ctx, x, 130, 45, 170, 42, index * 320, (index + 1) * 320, alpha);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, 130, 42, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ddd'; ctx.font = '16px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(['Kiai', 'Fade 50%', 'Off'][index], x, 245);
    });
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  fs.writeFileSync(path.join(output, 'kiai-glow.png'), Buffer.from(glowSample, 'base64'));
  const ncPositions = await evaluate(main, `(() => {
    const text = '[TimingPoints]\\n0,500,4,1,0,80,1,8\\n[HitObjects]\\n256,192,20000,1,0';
    const red = parseTaikoRedTiming(text);
    const data = buildTaikoBarlinesByMode(text, red, [], 1.4);
    const diff = { name: 'NC', red, notes: [{ time: 20000, kind: 'don', vel: 0.49 }],
      barlinesByMode: data, ncCymbalsByMode: data.ncCymbalsByMode };
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 1200 }, clientHeight: { value: 300 } });
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = TAIKO_COLORS.ncBar;
    const color = ctx.strokeStyle;
    const originalStroke = ctx.stroke.bind(ctx);
    const originalMoveTo = ctx.moveTo.bind(ctx);
    let x, strokes = [];
    ctx.moveTo = (nextX, y) => { x = nextX; originalMoveTo(nextX, y); };
    ctx.stroke = () => {
      if (ctx.strokeStyle === color) strokes.push({ x, dash: ctx.getLineDash() });
      originalStroke();
    };
    const results = [];
    for (const svMode of [false, true]) {
      for (const displayMode of ['stable', 'lazer']) {
        for (const showNcCymbal of [true, false]) {
          strokes = [];
          drawTaikoSpread(canvas, [diff], 8000,
            { svMode, displayMode, showNcCymbal, snap: 1, pxPerMs: 0.3 });
          results.push({ svMode, displayMode, showNcCymbal, strokes });
        }
      }
    }
    return results;
  })()`);
  for (const result of ncPositions) {
    assert.equal(result.strokes.length, result.showNcCymbal ? 1 : 0);
    if (result.showNcCymbal) {
      assert.deepEqual(result.strokes[0].dash, result.displayMode === 'lazer' ? [4, 3] : []);
    }
  }
  for (const svMode of [false, true]) {
    const visible = ncPositions.filter(result => result.svMode === svMode && result.showNcCymbal);
    assert.ok(visible[1].strokes[0].x > visible[0].strokes[0].x);
  }
  console.log('PASS stable/lazer NC positions, dashed off-grid markers and toggle in both preview views');
  const spinnerPreview = await evaluate(main, `(() => {
    const text = '[Difficulty]\\nSliderMultiplier:1.4\\n[TimingPoints]\\n' +
      '0,500,4,1,0,80,1,0\\n1000,-1000,4,1,0,80,0,0\\n[HitObjects]\\n256,192,20000,8,0,22000';
    const notes = parseTaikoNotes(text);
    const red = parseTaikoRedTiming(text);
    applyTaikoNoteVelocities(notes, red, parseInheritedTimingPoints(text), 1.4);
    applyTaikoStableSwellTimings(notes, text, 1.4);
    const diff = { name: 'Low SV spinner', notes, red };
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 1000 }, clientHeight: { value: 300 } });
    const ctx = canvas.getContext('2d');
    const fill = ctx.fill.bind(ctx);
    let bodyAlpha = [];
    ctx.fill = (...args) => {
      if (ctx.fillStyle === '#d9dce2') bodyAlpha.push(ctx.globalAlpha);
      fill(...args);
    };
    const sample = document.createElement('canvas'); sample.width = 2000; sample.height = 600;
    const sampleCtx = sample.getContext('2d');
    const results = [];
    for (const time of [10000, 19900, 19999, 20200]) {
      for (const mode of ['stable', 'lazer']) {
        bodyAlpha = [];
        drawTaikoSpread(canvas, [diff], time, { svMode: true, displayMode: mode });
        results.push({ time, mode, count: canvas.__spreadGeom.hits.length, bodyAlpha });
        if (time === 10000 || time === 19900) {
          const x = mode === 'stable' ? 0 : 1000, y = time === 10000 ? 0 : 300;
          sampleCtx.drawImage(canvas, x, y, 1000, 300);
          sampleCtx.fillStyle = '#fff'; sampleCtx.font = '16px sans-serif';
          sampleCtx.fillText(mode + ' / ' + (20000 - time) + ' ms before start', x + 170, y + 24);
        }
      }
    }
    return { results, preempt: notes[0].stableSwellPreemptMs,
      lifetime: notes[0].stableSwellLifetimeMs, png: sample.toDataURL('image/png').split(',')[1] };
  })()`);
  assert.equal(spinnerPreview.preempt, 2551);
  assert.equal(spinnerPreview.lifetime, 25510);
  for (const result of spinnerPreview.results) {
    if (result.time === 10000 && result.mode === 'stable') {
      assert.equal(result.count, 0);
      assert.deepEqual(result.bodyAlpha, []);
    } else {
      assert.equal(result.count, 1);
      assert.deepEqual(result.bodyAlpha, [result.mode === 'stable' && result.time < 20000 ? 0 : 1]);
    }
  }
  fs.writeFileSync(path.join(output, 'spinner-modes.png'), Buffer.from(spinnerPreview.png, 'base64'));
  console.log('PASS low-SV spinner appearance and stable/lazer fades on actual Canvas');
  const glowLanes = await evaluate(main, `(() => {
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 960 }, clientHeight: { value: 440 } });
    const diffs = Array.from({ length: 4 }, (_, lane) => ({
      name: 'Lane ' + (lane + 1), red: [],
      notes: [{ time: 1000, kind: 'don', big: true, vel: 0.3 },
        { time: 1500, kind: 'kat', big: false, vel: 0.3 }],
      barlines: [{ time: 1000, vel: 0.3, major: true }, { time: 1500, vel: 0.3, major: true }],
      marks: { kiai: lane % 2 === 0 ? [{ start: 0, end: 2000 }] : [] }
    }));
    drawTaikoSpread(canvas, diffs, 500, { svMode: true, highlightKiai: true });
    const geometry = canvas.__spreadGeom;
    for (const hit of geometry.hits.filter(hit => hit.note.big)) {
      if (geometry.laneH - hit.r * 2 < 8) throw new Error('Large note leaves too little barline margin');
    }
    // Test actual Canvas clipping on a tight lane, independently of neighboring glows.
    const isolated = document.createElement('canvas'); isolated.width = 160; isolated.height = 100;
    const ctx = isolated.getContext('2d');
    drawTaikoKiaiGlow(ctx, 80, 50, 20, 60, 28, 0, 160, 1);
    const pixels = ctx.getImageData(0, 0, 160, 100).data;
    for (let y = 0; y < 100; y++) {
      if (y >= 21 && y < 79) continue;
      for (let x = 0; x < 160; x++) {
        if (pixels[(y * 160 + x) * 4 + 3] !== 0) throw new Error('Kiai glow crossed its lane boundary');
      }
    }
    return canvas.toDataURL('image/png').split(',')[1];
  })()`);
  fs.writeFileSync(path.join(output, 'kiai-glow-lanes.png'), Buffer.from(glowLanes, 'base64'));

  const noteInfoSample = await evaluate(main, `(() => {
    const select = document.getElementById('etb-spread-note-info');
    if (select.value !== 'none') throw new Error('Note information must default to none');
    if (!Array.from(select.options).some(option => option.value === 'snap')) throw new Error('Snap option missing');
    for (const mode of ['combo', 'volume', 'sv', 'snap', 'none']) {
      select.value = mode;
      select.dispatchEvent(new Event('change'));
      if (localStorage.getItem('moddingHelperPreviewNoteInfo') !== mode) throw new Error('Note information not saved');
    }
    const canvas = document.createElement('canvas');
    Object.defineProperties(canvas, { clientWidth: { value: 1400 }, clientHeight: { value: 220 } });
    const result = document.createElement('canvas'); result.width = 1400; result.height = 1100;
    const notes = [
      {time:1000, kind:'don'}, {time:1080, kind:'kat'}, {time:1160, kind:'don', big:true},
      {time:1400, kind:'drumroll', endTime:1800},
      {time:2000, kind:'denden', endTime:2600, requiredHits:12}
    ].map((n,i) => ({...n, combo:i+1, infoVolume:80, infoSv:1.01,
      infoSnapText: i === 3 ? '1/10\\n1/48' : i === 4 ? '1/11\\n1/13\\n1/17' : '1/8', vel:0.3}));
    const candidates = getTimingSnapDisplayCandidates(51, [{time:0, beatLength:500}]);
    if (candidates.join(',') !== '10,48') throw new Error('Snap candidates not prepared');
    ['none', 'combo', 'volume', 'sv', 'snap'].forEach((mode, row) => {
      drawTaikoSpread(canvas, [{name:mode, notes, red:[]}], 1000,
        {noteInfo:mode, pxPerMs:0.4, judgeFrac:0.15, highlightKiai:false});
      result.getContext('2d').drawImage(canvas, 0, row*220, 1400, 220);
    });
    return result.toDataURL('image/png').split(',')[1];
  })()`);
  fs.writeFileSync(path.join(output, 'note-information.png'), Buffer.from(noteInfoSample, 'base64'));
  console.log('PASS note information default, switching, persistence and Canvas rendering');
  }

  report.checkpoint('fixtures/native-file');
  const osuFile = path.join(output, 'Test - Security update (Test) [Oni].osu');
  fs.writeFileSync(osuFile, beatmap);
  if (selected.some(name => name !== 'notepad')) {
  await selectFile(main, osuFile);
  if (hasSuite('startup')) {
  assert.equal(await evaluate(main, `getNativeFilePath(document.getElementById('fileInput').files[0])`), osuFile);
  await until(async () => (await evaluate(main, 'window.electronAPI.getCurrentMapActions()')).canOpenFolder, 'native file actions');
  await until(async () => (await evaluate(main, 'window.electronAPI.getCurrentMapActions()')).canOpenBeatmapPage, 'beatmap metadata actions');
  assert.equal(await evaluate(main, `window.electronAPI.copyText('smoke test 日本語')`), true);
  assert.equal(copiedText, 'smoke test 日本語');
  assert.equal(await evaluate(main, 'typeof window.electronAPI.calculateSr'), 'undefined');
  assert.equal(await evaluate(main, 'typeof window.electronAPI.cancelSrCalculation'), 'undefined');
  assert.equal(await evaluate(main, 'document.getElementById("tab-srCalculator")'), null);
  assert.equal(await evaluate(main, `document.querySelector('.tab-button[data-tab="spectrogram"]').hasAttribute("data-electron-only")`), false);
  console.log('PASS file loading, clipboard IPC and desktop tools');
  assert.equal(await evaluate(main, `document.querySelector('#spreadOrderOutput > table')?.classList.contains('etb-order-table')`), true);
  assert.deepEqual(await evaluate(main, `Array.from(document.querySelectorAll('#spreadOrderOutput th, #spreadOrderOutput .diff-name, #spreadOrderOutput button, #spreadOrderOutput select')).map(el =>
    getComputedStyle(el).fontFamily.split(',')[0].replaceAll('"', '').trim())`).then(fonts => [...new Set(fonts)]), ['Arial']);
  }
  }
  if (needsPreviewAudio || hasSuite('spectrogram')) {
  report.checkpoint('fixtures/calibrated-audio');
  await evaluate(main, `(() => {
    const sr = 44100, length = sr * 3;
    const wav = new ArrayBuffer(44 + length * 4), view = new DataView(wav);
    const text = (offset, value) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
    text(0, 'RIFF'); view.setUint32(4, wav.byteLength - 8, true); text(8, 'WAVE');
    text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 2, true); view.setUint32(24, sr, true); view.setUint32(28, sr * 4, true);
    view.setUint16(32, 4, true); view.setUint16(34, 16, true); text(36, 'data');
    view.setUint32(40, length * 4, true);
    for (let i = 0; i < length; i++) {
      view.setInt16(44 + i * 4, Math.round(16000 * Math.sin(2 * Math.PI * i / 32)), true);
      view.setInt16(46 + i * 4, Math.round(8000 * Math.sin(2 * Math.PI * i / 16)), true);
    }
    const originalDraw = window.drawTaikoSpectrogram;
    const originalCompute = window.computeTaikoSpectrogramAsync;
    window.__smokeSpecCalls = 0;
    window.computeTaikoSpectrogramAsync = async (...args) => {
      window.__smokeSpecCalls++;
      const decoded = args[0];
      window.__smokeDecodedPeak = decoded.getChannelData(0).reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);
      // Keep analysis pending longer than the resize debounce, as real songs do.
      await new Promise(resolve => setTimeout(resolve, 180));
      return originalCompute(...args);
    };
    window.drawTaikoSpectrogram = (canvas, data, opts) => {
      window.__smokeSpec = { cols: data.cols, channel: data.channel, sampleRate: data.sampleRate,
        bins: data.bins, duration: data.duration,
        low: data.mag[(Math.floor(data.cols / 2) * data.bins) + 64],
        high: data.mag[(Math.floor(data.cols / 2) * data.bins) + 128] };
      originalDraw(canvas, data, opts);
    };
    const previousAudio = window.__loadedAudio;
    const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
    window.__loadedAudio = { url };
    window.__smokeRestoreSpec = () => {
      window.__loadedAudio = previousAudio; URL.revokeObjectURL(url);
      window.drawTaikoSpectrogram = originalDraw;
      window.computeTaikoSpectrogramAsync = originalCompute;
    };
    document.querySelector('.tab-button[data-tab="spectrogram"]').click();
  })()`);
  // Preview shares the decoded audio's channel selector with the spectrogram.
  // Initialize that fixture without running the spectrogram assertions.
  if (!hasSuite('spectrogram')) {
    await until(async () => await evaluate(main, 'window.__smokeSpec?.channel === 0'), 'preview audio/channel fixture');
  }
  }
  if (hasSuite('spectrogram')) {
  report.checkpoint('spectrogram');
  await until(async () => await evaluate(main, `window.__smokeSpec?.channel === 0 && !document.getElementById('spectrogramChartWrap').hidden`), 'spectrogram float decode and render');
  const settledSpecCalls = await evaluate(main, 'window.__smokeSpecCalls');
  await evaluate(main, 'new Promise(resolve => setTimeout(resolve, 1200))');
  assert.equal(await evaluate(main, 'window.__smokeSpecCalls'), settledSpecCalls, 'completed spectrogram does not repeatedly analyze after layout changes');
  const specAspect = () => evaluate(main, `(() => {
    const canvas = document.getElementById('spectrogramCanvas'), plot = canvas.__playheadGeom.plot;
    return { ratio: plot.width / plot.height, height: canvas.clientHeight,
      expectedHeight: plot.height + 32 };
  })()`);
  const originalAspect = await specAspect();
  assert.ok(Math.abs(originalAspect.ratio - 5 / 3) < 0.001);
  assert.ok(Math.abs(originalAspect.height - originalAspect.expectedHeight) < 1);
  const spec = await evaluate(main, 'window.__smokeSpec');
  assert.equal(spec.sampleRate, 44100);
  assert.equal(spec.bins, 1025);
  assert.equal(spec.duration, 3);
  assert.ok(spec.low > spec.high + 0.3);
  assert.equal(await evaluate(main, `document.getElementById('spectrogramChannelSelect').options.length`), 2);
  await evaluate(main, `(() => { const el = document.getElementById('spectrogramChannelSelect'); el.value = '1'; el.dispatchEvent(new Event('change')); })()`);
  assert.equal(await evaluate(main, `document.getElementById('spectrogramChartWrap').hidden`), false, 'analysis preserves plot layout');
  assert.equal(await evaluate(main, `document.getElementById('spectrogramStatus').hidden`), false, 'analysis status overlays the plot');
  await until(async () => await evaluate(main, `window.__smokeSpec?.channel === 1 && !document.getElementById('spectrogramChartWrap').hidden`), 'spectrogram channel selection');
  assert.ok(await evaluate(main, 'window.__smokeSpec.high > window.__smokeSpec.low + 0.3'));
  assert.equal(await evaluate(main, `document.getElementById('spectrogramStatus').hidden`), true);
  const originalBounds = main.getBounds();
  const oldBitmapWidth = await evaluate(main, `document.getElementById('spectrogramCanvas').width`);
  const beforeResizeCalls = await evaluate(main, 'window.__smokeSpecCalls');
  for (const delta of [60, 100, 160]) {
    main.setSize(originalBounds.width - delta, originalBounds.height);
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  assert.equal(await evaluate(main, 'window.__smokeSpecCalls'), beforeResizeCalls,
    'continuous resizing defers FFT work until it settles');
  await until(async () => await evaluate(main, `document.getElementById('spectrogramChartWrap').getAttribute('aria-busy') === 'true'`), 'resize reanalysis starts after settling');
  assert.equal(await evaluate(main, `document.getElementById('spectrogramStatus').hidden`), true, 'resizing never obscures a usable image');
  assert.equal(await evaluate(main, `document.getElementById('spectrogramCanvas').width`), oldBitmapWidth, 'retain the old bitmap until the new frame is complete');
  await until(async () => await evaluate(main, `window.__smokeSpec?.cols !== ${spec.cols} && window.__smokeSpec?.cols === window.taikoSpectrogramColumns(document.getElementById('spectrogramCanvas'))`), 'spectrogram reanalysis on resize');
  const resizedAspect = await specAspect();
  assert.ok(Math.abs(resizedAspect.ratio - 5 / 3) < 0.001);
  assert.notEqual(resizedAspect.height, originalAspect.height, 'height tracks width rather than staying fixed');
  await evaluate(main, `(() => {
    const el = document.getElementById('spectrogramChannelSelect');
    for (const value of ['0', '1', '0']) { el.value = value; el.dispatchEvent(new Event('change')); }
  })()`);
  await until(async () => await evaluate(main, `window.__smokeSpec?.channel === 0 && !document.getElementById('spectrogramChartWrap').hidden`), 'latest spectrogram channel wins');
  assert.ok(await evaluate(main, 'window.__smokeSpec.low > window.__smokeSpec.high + 0.3'));
  assert.equal(await evaluate(main, `document.getElementById('spectrogramChannelSelect').value`), '0');
  // Wait for the compositor to present the completed analysis before capturing it.
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'spectrogram.png'), (await main.webContents.capturePage()).toPNG());
  // High-DPI bitmaps must not grow the CSS canvas or feed back into analysis.
  await main.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    width: 1100, height: 600, deviceScaleFactor: 2, mobile: false,
  });
  await until(async () => await evaluate(main, `window.devicePixelRatio === 2 &&
    window.__smokeSpec?.cols === window.taikoSpectrogramColumns(document.getElementById('spectrogramCanvas')) &&
    document.getElementById('spectrogramChartWrap').getAttribute('aria-busy') !== 'true'`), 'high DPI spectrogram settled');
  const dpiState = await evaluate(main, `({ calls: window.__smokeSpecCalls,
    height: document.getElementById('spectrogramCanvas').clientHeight,
    cssHeight: parseFloat(document.getElementById('spectrogramChartWrap').style.height) })`);
  await evaluate(main, 'new Promise(resolve => setTimeout(resolve, 1200))');
  assert.equal(await evaluate(main, 'window.__smokeSpecCalls'), dpiState.calls, 'high DPI layout does not restart analysis');
  assert.equal(await evaluate(main, `document.getElementById('spectrogramCanvas').clientHeight`), dpiState.height);
  assert.equal(await evaluate(main, `document.getElementById('spectrogramCanvas').height`), Math.round(dpiState.cssHeight * 2));
  assert.ok(Math.abs((await specAspect()).ratio - 5 / 3) < 0.001);
  await main.webContents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride');
  main.setBounds(originalBounds);
  console.log('PASS spectrogram calibration, channels, resizing and cancellation');
  await evaluate(main, 'window.__smokeBeforeFixtures = window.__loadedAudio');
  for (const [file, rate] of [['overshoot.mp3', 44100], ['overshoot.ogg', 48000]]) {
    const encoded = fs.readFileSync(path.join(__dirname, '../fixtures/spectrogram', file)).toString('base64');
    await evaluate(main, `(() => {
      const bytes = Uint8Array.from(atob(${JSON.stringify(encoded)}), x => x.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes]));
      window.__smokeFixtureUrl = url;
      window.__smokeFixturePcm = null;
      const draw = window.drawTaikoSpectrogram;
      window.drawTaikoSpectrogram = (canvas, data, options) => {
        window.__smokeFixturePcm = { sampleRate: data.sampleRate, channels: document.getElementById('spectrogramChannelSelect').options.length };
        draw(canvas, data, options);
      };
      window.__smokeRestoreFixtureDraw = () => { window.drawTaikoSpectrogram = draw; };
      const compute = window.computeTaikoSpectrogramAsync;
      window.computeTaikoSpectrogramAsync = (pcm, options) => {
        window.__smokeFixturePeak = pcm.getChannelData(0).reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);
        return compute(pcm, options);
      };
      window.__smokeRestoreFixtureCompute = () => { window.computeTaikoSpectrogramAsync = compute; };
      window.__loadedAudio = { url };
    })()`);
    await until(async () => await evaluate(main, '!!window.__smokeFixturePcm'), 'FFmpeg IPC fixture ' + file);
    const pcm = await evaluate(main, '({ ...window.__smokeFixturePcm, peak: window.__smokeFixturePeak })');
    assert.equal(pcm.sampleRate, rate);
    assert.equal(pcm.channels, 2);
    assert.ok(pcm.peak > 1.1, 'preload/IPC must preserve decoded overshoots: ' + file);
    await evaluate(main, `window.__smokeRestoreFixtureDraw(); window.__smokeRestoreFixtureCompute(); URL.revokeObjectURL(window.__smokeFixtureUrl);`);
  }
  await evaluate(main, 'window.__loadedAudio = window.__smokeBeforeFixtures');
  console.log('PASS FFmpeg MP3/Vorbis native rates, stereo and overshoots through IPC');
  }
  if (hasPreviewPart('preview-waveform')) {
  await previewFixture.prepare('preview-waveform');
  report.checkpoint('preview/waveform-menu');
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount`), 2);
  assert.equal(await evaluate(main, `window.__smokeWaveform.data.durationMs`), 3000);
  assert.ok(await evaluate(main, `window.__smokeWaveform.data.points.some(p => p.amplitudeLeft > 0.45 && p.amplitudeRight > 0.2)`));
  assert.equal(await evaluate(main, 'offsetWaveformChartState.initialized'), false);
  assert.equal(await evaluate(main, 'offsetWaveformChartState.audioContext'), null);
  await evaluate(main, `document.getElementById('etb-sb-test').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 1 && !window.__smokeWaveform`), 'Test mode hides lazer waveform');
  await evaluate(main, `document.getElementById('etb-sb-test').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 2 && window.__smokeWaveform?.status === 'ready'`), 'lazer waveform restored after Test');
  await evaluate(main, `document.getElementById('etb-sb-stop').click(); true`);
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-waveform.png'), (await main.webContents.capturePage()).toPNG());
  const menuPreview = await evaluate(main, `(() => {
    const canvas = document.getElementById('etb-spread-canvas');
    const r = canvas.getBoundingClientRect(), hit = canvas.__spreadGeom.hits[0];
    const point = { clientX: r.left + hit.x, clientY: r.top + hit.y, bubbles: true, cancelable: true };
    canvas.dispatchEvent(new MouseEvent('mousedown', point));
    window.dispatchEvent(new MouseEvent('mouseup', point));
    canvas.dispatchEvent(new MouseEvent('contextmenu', point));
    const menu = document.querySelector('.etb-preview-timestamp-menu');
    window.__smokeTimestampPreview = menu.querySelector('.etb-preview-timestamp-preview').textContent;
    return { text: window.__smokeTimestampPreview, icons: menu.querySelectorAll('svg').length,
      radius: getComputedStyle(menu).borderRadius, background: getComputedStyle(menu).backgroundColor };
  })()`);
  assert.match(menuPreview.text, /^\d+:\d+:\d+ \([\d,]+\) - $/);
  assert.equal(menuPreview.icons, 2);
  assert.equal(menuPreview.radius, '4px');
  assert.equal(menuPreview.background, 'rgb(42, 42, 51)');
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-timestamp-menu.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `document.querySelectorAll('.etb-preview-timestamp-menu button')[1].click(); true`);
  await until(() => copiedText === menuPreview.text, 'menu copies exact timestamp preview');
  assert.equal(await evaluate(main, `!!document.querySelector('.etb-preview-timestamp-menu')`), false);
  await evaluate(main, `(() => {
    const el = document.getElementById('etb-sb-time'), r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', { clientX: r.left, clientY: r.top, bubbles: true, cancelable: true }));
  })()`);
  assert.equal(await evaluate(main, `!!document.querySelector('.etb-preview-timestamp-preview')`), false);
  assert.ok(await evaluate(main, `(() => {
    const r = document.querySelector('.etb-preview-timestamp-menu').getBoundingClientRect();
    const time = document.getElementById('etb-sb-time').getBoundingClientRect();
    return r.left === time.left && r.bottom <= time.top - 8 &&
      r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  })()`));
  await evaluate(main, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
  assert.equal(await evaluate(main, `!!document.querySelector('.etb-preview-timestamp-menu')`), false);
  await evaluate(main, `(() => {
    const el = document.getElementById('etb-sb-time');
    el.click(); el.click();
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  })()`);
  await until(() => copiedText === '00:00:000 - ', 'time double click still copies');
  console.log('PASS themed timestamp menu, SVG icons, exact preview copying, edge placement and time double click');
  }
  if (hasPreviewPart('preview-analysis')) {
  await previewFixture.prepare('preview-analysis');
  report.checkpoint('preview/onset-spectrum');
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-onset-cb').checked`), false);
  await evaluate(main, `document.getElementById('etb-preview-onset-cb').click(); true`);
  await until(async () => await evaluate(main, `window.__smokeOnset?.status === 'ready'`), 'onset PCM analysis');
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount`), 3);
  assert.equal(await evaluate(main, `localStorage.getItem('moddingHelperPreviewOnset')`), '1');
  assert.ok(await evaluate(main, `window.__smokeOnset.data.values.some(v => v > 0)`));
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-onset.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `document.getElementById('etb-sb-test').click(); true`);
  await until(async () => await evaluate(main, `!window.__smokeOnset && document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 1`), 'Test hides onset');
  await evaluate(main, `document.getElementById('etb-sb-test').click(); true`);
  await until(async () => await evaluate(main, `window.__smokeOnset?.status === 'ready'`), 'onset restored');
  await evaluate(main, `document.getElementById('etb-preview-onset-cb').click(); true`);
  await until(async () => await evaluate(main, `!window.__smokeOnset && document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 2`), 'onset toggled off');
  await evaluate(main, 'window.__spreadRebuildDiffList()');
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-spectrogram-cb').checked`), false);
  await evaluate(main, `document.getElementById('etb-preview-spectrogram-cb').click(); true`);
  await until(async () => await evaluate(main, `window.__smokePreviewSpectrum?.status === 'ready' && window.__smokePreviewSpectrum.tiles > 0`), 'preview spectral tiles ready');
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount`), 3);
  assert.equal(await evaluate(main, `window.__smokePreviewSpectrum.nyquist`), 22050);
  assert.equal(await evaluate(main, `window.__smokePreviewSpectrum.overviewReady`), true);
  assert.equal(await evaluate(main, `window.__smokePreviewSpectrum.scale`), 'mel');
  assert.equal(await evaluate(main, `window.__smokePreviewSpectrum.minDb`), -120);
  assert.equal(await evaluate(main, `window.__smokePreviewSpectrum.maxDb`), 0);
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.spectrogramHeight === document.getElementById('etb-spread-canvas').__spreadGeom.laneH`), true);
  assert.equal(await evaluate(main, `document.querySelectorAll('[id^="etb-preview-spectrum-"]').length`), 0);
  await evaluate(main, `(() => {
    const channel = document.getElementById('spectrogramChannelSelect');
    channel.value = '1'; channel.dispatchEvent(new Event('change'));
    const color = document.getElementById('spectrogramColorSelect');
    color.value = 'alt'; color.dispatchEvent(new Event('change'));
  })()`);
  await until(async () => await evaluate(main, `window.__smokePreviewSpectrum?.status === 'ready' && window.__smokePreviewSpectrum.channel === 1 && window.__smokePreviewSpectrum.colorMap === 'alt'`), 'shared channel and palette');
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-spectrogram.png'), (await main.webContents.capturePage()).toPNG());
  // Original synthetic harmonics/transients provide a visual fixture with more
  // structure than the isolated sine waves used for channel calibration.
  await evaluate(main, `(() => {
    window.__smokeBeforeHarmonics = window.__loadedAudio;
    const sr = 44100, length = sr * 3, wav = new ArrayBuffer(44 + length * 4), data = new DataView(wav);
    const tag = (offset, value) => [...value].forEach((c, i) => data.setUint8(offset + i, c.charCodeAt(0)));
    tag(0, 'RIFF'); data.setUint32(4, wav.byteLength - 8, true); tag(8, 'WAVEfmt ');
    data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 2, true);
    data.setUint32(24, sr, true); data.setUint32(28, sr * 4, true); data.setUint16(32, 4, true); data.setUint16(34, 16, true);
    tag(36, 'data'); data.setUint32(40, length * 4, true);
    for (let i = 0; i < length; i++) {
      const t = i / sr, phase = 2 * Math.PI * (140 * t + 8 * t * t);
      const envelope = 0.25 + 0.75 * Math.exp(-8 * (t % 0.5));
      let value = 0;
      for (let k = 1; k <= 35; k++) value += Math.sin(phase * k) * 0.35 / k;
      value = Math.round(value * envelope * 32767);
      data.setInt16(44 + i * 4, value, true); data.setInt16(46 + i * 4, value, true);
    }
    window.__smokeHarmonicUrl = URL.createObjectURL(new Blob([wav]));
    window.__loadedAudio = { url: window.__smokeHarmonicUrl };
    window.__smokePreviewSpectrum = null;
  })()`);
  await until(async () => await evaluate(main, `window.__smokePreviewSpectrum?.status === 'ready' && window.__smokePreviewSpectrum.tiles > 0`), 'harmonic spectral fixture');
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-spectrogram-mel.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `window.__loadedAudio = window.__smokeBeforeHarmonics; window.__smokeWaveform = null; URL.revokeObjectURL(window.__smokeHarmonicUrl);`);
  await until(async () => await evaluate(main, `window.__smokeWaveform?.status === 'ready' && window.__smokeWaveform.data.points.some(p => p.amplitudeLeft > 0.45 && p.amplitudeRight > 0.2)`), 'restore calibrated audio after harmonic fixture');
  await evaluate(main, `document.getElementById('etb-preview-waveform-cb').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 2 && !window.__smokeWaveform`), 'spectrum independently shown without waveform');
  await evaluate(main, `document.getElementById('etb-sb-test').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 1 && !window.__smokePreviewSpectrumEnabled`), 'Test hides spectrum');
  await evaluate(main, `document.getElementById('etb-sb-test').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 2 && window.__smokePreviewSpectrumEnabled`), 'spectrum restored outside Test');
  await evaluate(main, `document.getElementById('etb-preview-waveform-cb').click(); document.getElementById('etb-preview-spectrogram-cb').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 2 && !window.__smokePreviewSpectrumEnabled`), 'waveform independently shown without spectrum');
  console.log('PASS preview spectrum independent rows, shared settings and Test mode');
  }
  if (hasPreviewPart('preview-input')) {
  await previewFixture.prepare('preview-input');
  report.checkpoint('preview/input');
  const snapWheel = await evaluate(main, `(() => {
    const canvas = document.getElementById('etb-spread-canvas');
    const slider = document.getElementById('etb-spread-snap-slider');
    const label = document.getElementById('etb-spread-snap-val');
    const originalIndex = slider.value;
    const zoomBefore = canvas.__spreadGeom.hits.map(hit => hit.x);
    const setIndex = index => { slider.value = String(index); slider.dispatchEvent(new Event('input')); };
    const rect = canvas.getBoundingClientRect();
    const wheel = deltaY => canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, ctrlKey: true,
      clientX: rect.left + canvas.__spreadGeom.playX0 + 10, clientY: rect.top + 20, cancelable: true }));
    setIndex(3);
    const prevented = !wheel(-100);
    const finer = [label.textContent, slider.value, localStorage.getItem('moddingHelperPreviewSnap')];
    wheel(100);
    const coarser = label.textContent;
    setIndex(0); wheel(100);
    const minimum = label.textContent;
    setIndex(slider.max); wheel(-100);
    const maximum = label.textContent;
    const divisions = [];
    for (let index = 0; index <= Number(slider.max); index++) {
      setIndex(index);
      divisions.push([label.textContent, localStorage.getItem('moddingHelperPreviewSnap')]);
    }
    const toolbar = document.getElementById('etb-spread-snap2');
    const toolbarWheel = deltaY => toolbar.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
    setIndex(0);
    const wheelDivisions = [label.textContent];
    for (let i = 0; i < 4; i++) { toolbarWheel(-100); wheelDivisions.push(label.textContent); }
    for (let i = 0; i < 4; i++) { toolbarWheel(100); wheelDivisions.push(label.textContent); }
    const specialTransitions = [];
    for (const index of [2, 4, 5, 6, 8, 9]) {
      setIndex(index); toolbarWheel(-100); const finer = label.textContent;
      setIndex(index); wheel(100);
      specialTransitions.push([finer, label.textContent]);
    }
    setIndex(originalIndex);
    return { prevented, finer, coarser, minimum, maximum, divisions, wheelDivisions, specialTransitions,
      unchangedZoom: JSON.stringify(zoomBefore) === JSON.stringify(canvas.__spreadGeom.hits.map(hit => hit.x)) };
  })()`);
  assert.deepEqual(snapWheel, { prevented: true, finer: ['1/8', '7', '8'], coarser: '1/4',
    minimum: '1/1', maximum: '1/16', unchangedZoom: true,
    divisions: [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16].map(div => ['1/' + div, String(div)]),
    wheelDivisions: ['1/1', '1/2', '1/4', '1/8', '1/16', '1/8', '1/4', '1/2', '1/1'],
    specialTransitions: [['1/4', '1/2'], ['1/8', '1/4'], ['1/8', '1/4'],
      ['1/8', '1/4'], ['1/16', '1/8'], ['1/16', '1/8']] });
  console.log('PASS Ctrl-wheel snap direction, bounds, saved value and toolbar synchronization');
  const seekRangeMap = beatmap.slice(0, beatmap.indexOf('[HitObjects]')) +
    '[HitObjects]\n256,192,47280,1,0,0:0:0:0:\n256,192,190655,8,0,192030,0:0:0:0:\n';
  await evaluate(main, `(() => {
    window.__smokeBeforeSeekRange = window.__loadedDiffs;
    const draw = window.drawTaikoSpread;
    window.drawTaikoSpread = (canvas, diffs, time, options) => {
      window.__smokeSeekRange = { time, pxPerMs: options.pxPerMs, name: diffs[0]?.fileName };
      return draw(canvas, diffs, time, options);
    };
    window.__smokeRestoreSeekRange = () => {
      window.drawTaikoSpread = draw;
      window.__loadedDiffs = window.__smokeBeforeSeekRange;
    };
    window.__loadedDiffs = [{ fileName: 'seek-range.osu', text: ${JSON.stringify(seekRangeMap)} }];
    window.__smokeScrubTo = target => {
      const canvas = document.getElementById('etb-spread-canvas');
      const r = canvas.getBoundingClientRect();
      const x = r.left + canvas.__spreadGeom.playX0 + 20, y = r.top + 10;
      const base = window.__smokeSeekRange.time;
      canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, clientX: x, clientY: y }));
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + 10, clientY: y }));
      window.dispatchEvent(new MouseEvent('mousemove', {
        clientX: x + 10 + (base - target) * window.__smokeSeekRange.pxPerMs, clientY: y
      }));
      window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
    };
  })()`);
  await until(async () => await evaluate(main, `window.__smokeSeekRange?.name === 'seek-range.osu'`), 'seek range fixture');
  for (const mode of ['stable', 'lazer']) {
    await evaluate(main, `(() => {
      const select = document.getElementById('etb-preview-display-mode');
      select.value = '${mode}'; select.dispatchEvent(new Event('change'));
      document.getElementById('etb-sb-stop').click();
    })()`);
    await until(async () => await evaluate(main, `window.__smokeSeekRange.time === 0`), 'stop before first note');
    for (const [position, direction, surface] of [[40010, -1, 'etb-spread-canvas'],
      [200010, 1, 'etb-spread-canvas'], [40010, -1, 'etb-sb-progress-canvas'],
      [200010, 1, 'etb-sb-progress-canvas']]) {
      await evaluate(main, `window.__smokeScrubTo(${position}); true`);
      // MouseEvent coordinates are quantized to CSS pixels by Chromium.
      await until(async () => await evaluate(main, `Math.abs(window.__smokeSeekRange.time - ${position}) <= 1 / window.__smokeSeekRange.pxPerMs + 1`), 'scrub outside note range');
      const beforeWheel = await evaluate(main, 'window.__smokeSeekRange.time');
      await evaluate(main, `(() => {
        const target = document.getElementById('${surface}'), r = target.getBoundingClientRect();
        target.dispatchEvent(new WheelEvent('wheel', { deltaY: ${direction}, cancelable: true, bubbles: true,
          clientX: r.left + (target.__spreadGeom ? target.__spreadGeom.playX0 + 20 : 1), clientY: r.top + 10 }));
      })()`);
      await until(async () => await evaluate(main, `Math.abs(window.__smokeSeekRange.time - ${beforeWheel}) > 1`), 'wheel outside note range');
      const time = await evaluate(main, 'window.__smokeSeekRange.time');
      assert.ok(direction < 0 ? time < beforeWheel : time > beforeWheel, mode + ': ' + time);
    }
  }
  await evaluate(main, `(() => {
    const select = document.getElementById('etb-preview-display-mode');
    select.value = 'stable'; select.dispatchEvent(new Event('change'));
    window.__smokeRestoreSeekRange();
    document.getElementById('etb-sb-stop').click();
    delete window.__smokeScrubTo;
  })()`);
  console.log('PASS paused preview scrubbing and wheel seeking on canvas and bottom timeline in both modes');
  await evaluate(main, `document.getElementById('etb-tab-main').click(); true`);
  console.log('PASS preview controller and note drawing');
  }
  if (hasPreviewPart('preview-settings')) {
  await previewFixture.prepare('preview-settings');
  report.checkpoint('preview/settings-notepad');
  await evaluate(main, `document.getElementById('etb-tab-notepad').click(); true`);
  await until(async () => await evaluate(main, `document.querySelectorAll('#etb-notepad pre > span').length >= 4`), 'notepad virtualized rows');
  assert.equal(await evaluate(main, `document.querySelector('#etb-notepad select').value`), path.basename(osuFile));
  assert.equal(await evaluate(main, `document.querySelector('#etb-notepad select option:checked').textContent`), 'Oni');
  assert.equal(await evaluate(main, `document.querySelector('label[for="etb-notepad-diff"]').textContent`), 'Diff');
  assert.equal(await evaluate(main, `document.getElementById('etb-notepad-split-timingpoints').checked`), true);
  assert.equal(await evaluate(main, `document.getElementById('etb-notepad-color-values').checked`), true);
  assert.equal(await evaluate(main, `document.getElementById('etb-notepad-upper-judgement-line').checked`), false);
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-judgement').value`), 'center');
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-fit-lanes-cb').checked`), false);
  assert.equal(await evaluate(main, `document.querySelector('input[name="etb-judgepos"]')`), null);
  assert.deepEqual(await evaluate(main, `Array.from(document.querySelectorAll('.etb-notepad-column h3')).slice(0, 2)
    .map(heading => getComputedStyle(heading).color)`), ['rgb(221, 221, 221)', 'rgb(221, 221, 221)']);
  assert.equal(await evaluate(main, `Array.from(document.querySelectorAll('.etb-notepad-column')).every(column => {
    const heading = column.querySelector('h3');
    const viewport = column.querySelector('.etb-notepad-viewport');
    return heading.getBoundingClientRect().bottom <= column.parentElement.getBoundingClientRect().top &&
      getComputedStyle(viewport).borderTopWidth === '0px';
  })`), true);
  assert.equal(await evaluate(main, `getComputedStyle(document.querySelector('.etb-notepad-columns')).backgroundColor`), 'rgb(26, 26, 31)');
  await evaluate(main, `window.__smokeNotepadDiffs = window.__loadedDiffs;
    window.__loadedDiffs = [{ fileName: 'Notepad.osu', text: '[TimingPoints]\\n0,500,4,1,0,100,1,0\\n1000,-100,4,1,0,80,0,0\\n[HitObjects]\\n256,192,1200,1,0,0:0:0:0:' }]; true`);
  await until(async () => await evaluate(main, `document.querySelector('#etb-notepad select').value === 'Notepad.osu'`), 'notepad test data');
  assert.deepEqual(await evaluate(main, `Array.from(document.querySelectorAll('.etb-notepad-column')).map(column => ({
    visible: getComputedStyle(column).display !== 'none',
    lines: Array.from(column.querySelectorAll('pre > span'), row => row.textContent)
  }))`), [
    { visible: true, lines: ['0,500,4,1,0,100,1,0'] },
    { visible: true, lines: ['1000,-100,4,1,0,80,0,0'] },
    { visible: true, lines: ['256,192,1200,1,0,0:0:0:0:'] }
  ]);
  assert.equal(await evaluate(main, `getComputedStyle(document.querySelector('#etb-notepad pre')).fontSize`), '14px');
  await evaluate(main, `document.getElementById('toggleTabSettings').click(); true`);
  assert.equal(await evaluate(main, `getComputedStyle(document.getElementById('etb-card-notepadsettings')).display !== 'none'`), true);
  await evaluate(main, `document.getElementById('etb-notepad-color-values').click(); true`);
  assert.deepEqual(await evaluate(main, `Array.from(document.querySelectorAll('.etb-notepad-column h3')).slice(0, 2)
    .map(heading => getComputedStyle(heading).color)`), ['rgb(221, 221, 221)', 'rgb(221, 221, 221)']);
  await evaluate(main, `document.getElementById('etb-notepad-split-timingpoints').click(); document.getElementById('etb-tab-notepad').click(); true`);
  assert.equal(await evaluate(main, `document.querySelectorAll('.etb-notepad-column:not([hidden])').length`), 2);
  assert.equal(await evaluate(main, `document.querySelector('.etb-notepad-column h3').textContent`), '[TimingPoints]');
  assert.equal(await evaluate(main, `document.querySelector('.etb-notepad-column pre').textContent`), '0,500,4,1,0,100,1,01000,-100,4,1,0,80,0,0');
  assert.equal(await evaluate(main, `localStorage.getItem('moddingHelperNotepadSplitTimingPoints')`), '0');
  await evaluate(main, `window.__loadedDiffs = window.__smokeNotepadDiffs; delete window.__smokeNotepadDiffs; true`);
  await evaluate(main, `(() => {
    document.getElementById('toggleTabSettings').click();
    document.getElementById('etb-preview-transparent-sliders-cb').click();
    const previewDisplayMode = document.getElementById('etb-preview-display-mode');
    if (previewDisplayMode.value !== 'stable') throw new Error('preview display mode must default to stable');
    previewDisplayMode.value = 'lazer'; previewDisplayMode.dispatchEvent(new Event('change'));
    if (localStorage.getItem('moddingHelperPreviewDisplayMode') !== 'lazer') throw new Error('preview display mode was not saved');
    document.getElementById('etb-preview-kiai-cb').click();
    document.getElementById('etb-preview-timing-info-cb').click();
    const judgement = document.getElementById('etb-preview-judgement');
    judgement.value = 'left'; judgement.dispatchEvent(new Event('change'));
    document.getElementById('etb-notepad-upper-judgement-line').click();
    const volume = document.getElementById('etb-sfx-vol-input');
    volume.value = '73'; volume.dispatchEvent(new Event('input'));
    const originalDraw = window.drawTaikoSpread;
    window.drawTaikoSpread = function(canvas, diffs, time, options) {
      window.__smokePreviewOptions = options;
      return originalDraw(canvas, diffs, time, options);
    };
    window.__smokeRestorePreviewDraw = () => { window.drawTaikoSpread = originalDraw; };
    document.getElementById('etb-tab-preview').click();
  })()`);
  await until(async () => await evaluate(main, `window.__smokePreviewOptions?.transparentSliders === true && window.__smokePreviewOptions.highlightKiai === false && window.__smokePreviewOptions.showTimingInfo === true`), 'settings update preview drawing');
  await until(async () => await evaluate(main, `window.__smokePreviewOptions.judgeFrac === 0.2`), 'left judgement selection updates preview');
  await evaluate(main, `(() => { const judgement = document.getElementById('etb-preview-judgement'); judgement.value = 'center'; judgement.dispatchEvent(new Event('change')); return true; })()`);
  await until(async () => await evaluate(main, `window.__smokePreviewOptions.judgeFrac === 0.5`), 'center judgement selection centers preview');
  await evaluate(main, `(() => { const judgement = document.getElementById('etb-preview-judgement'); judgement.value = 'left'; judgement.dispatchEvent(new Event('change')); return true; })()`);
  assert.equal(await evaluate(main, `document.getElementById('etb-sfx-vol-input').parentElement.querySelector('input[type=range]').value`), '73');
  await evaluate(main, `document.querySelector('#etb-diffvis-list input').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom?.n === 0`), 'hidden preview diff');
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount`), 1);
  await evaluate(main, `document.getElementById('etb-preview-waveform-cb').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.rowCount === 0`), 'hidden waveform and diffs');
  assert.equal(await evaluate(main, `localStorage.getItem('moddingHelperPreviewWaveform')`), '0');
  assert.equal(await evaluate(main, `window.__smokePreviewOptions.emptyText.includes('全Diffが非表示') || window.__smokePreviewOptions.emptyText.includes('All diffs are hidden')`), true);
  await evaluate(main, `publishDisplayDiffOrder(window.__loadedDiffOrder); true`);
  assert.equal(await evaluate(main, `!!window.__previewHiddenDiffs[window.__loadedDiffs[0].fileName]`), true);
  await evaluate(main, `document.querySelector('#etb-diffvis-list input').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom?.n === 1`), 'restored preview diff');
  const normalLaneHeight = await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.laneH`);
  await evaluate(main, `window.__smokeLaneDiffs = window.__loadedDiffs;
    window.__loadedDiffs = Array.from({ length: 24 }, (_, i) => ({
      ...window.__smokeLaneDiffs[0], fileName: 'Lane-' + i + '.osu',
      text: window.__smokeLaneDiffs[0].text.replace(/Version:.*/, 'Version:Lane ' + i)
    })); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.n === 24`), 'many preview lanes');
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.laneH`), normalLaneHeight);
  assert.ok(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.maxLaneScroll > 0`));
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-lanes-top.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `(() => {
    const canvas = document.getElementById('etb-spread-canvas');
    const rect = canvas.getBoundingClientRect();
    window.__smokeLaneTime = document.getElementById('etb-sb-time').textContent;
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + 20, clientY: rect.bottom - 1 }));
  })()`);
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.laneScroll`), 0);
  await evaluate(main, `(() => {
    const canvas = document.getElementById('etb-spread-canvas');
    const rect = canvas.getBoundingClientRect();
    for (const deltaY of [25, 100000]) canvas.dispatchEvent(new WheelEvent('wheel', {
      clientX: rect.left + 20, clientY: rect.top + 40, deltaY, cancelable: true }));
  })()`);
  await until(async () => await evaluate(main, `(() => { const g = document.getElementById('etb-spread-canvas').__spreadGeom;
    return Math.abs(g.laneScroll - 2 * g.laneH) < 1e-6; })()`), 'name wheel scrolls one Diff per event');
  await evaluate(main, `(() => {
    const canvas = document.getElementById('etb-spread-canvas');
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < 2; i++) canvas.dispatchEvent(new WheelEvent('wheel', { clientX: rect.left + 20, clientY: rect.top + 40,
      deltaY: -100000, cancelable: true }));
  })()`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.laneScroll === 0`), 'name wheel returns to top');
  await evaluate(main, `(() => {
    const canvas = document.getElementById('etb-spread-canvas');
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: rect.left + 20, clientY: rect.top + 100 }));
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: rect.left + 20,
      clientY: rect.top + 100 - canvas.__spreadGeom.maxLaneScroll }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
  })()`);
  await until(async () => await evaluate(main, `(() => { const g = document.getElementById('etb-spread-canvas').__spreadGeom;
    return g.laneScroll > 0 && Math.abs(g.laneScroll - g.maxLaneScroll) < 1e-6; })()`), 'name left drag reaches bottom lanes');
  assert.equal(await evaluate(main, `window.__smokePreviewOptions.marquee`), null);
  assert.equal(await evaluate(main, `document.getElementById('etb-sb-time').textContent === window.__smokeLaneTime`), true);
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-lanes-bottom.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `document.getElementById('etb-preview-fit-lanes-cb').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.maxLaneScroll === 0`), 'fit lanes on');
  assert.ok(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.laneH < ${normalLaneHeight}`));
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.topPad`), 4);
  await evaluate(main, `new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
  fs.writeFileSync(path.join(output, 'preview-lanes-fit.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `document.getElementById('etb-preview-fit-lanes-cb').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.maxLaneScroll > 0`), 'fit lanes off');
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.laneH`), normalLaneHeight);
  assert.equal(await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.laneScroll`), 0);
  await evaluate(main, `document.getElementById('etb-preview-fit-lanes-cb').click();
    window.__loadedDiffs = window.__smokeLaneDiffs; delete window.__smokeLaneDiffs; true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-spread-canvas').__spreadGeom.n === 1`), 'restored lane fixture');
  assert.equal(await evaluate(main, `localStorage.getItem('moddingHelperPreviewFitLanes')`), '1');
  await evaluate(main, `document.getElementById('etb-tab-main').click(); window.__smokeRestorePreviewDraw(); true`);
  console.log('PASS preview settings and notepad controller');
  }
  if (needsPreviewAudio) await previewFixture.restore();
  if (hasSuite('windows')) {
  report.checkpoint('windows');
  await evaluate(main, `window.__maximizeEvents = 0; window.electronAPI.onMaximize(() => window.__maximizeEvents++);`);
  main.unmaximize();
  main.maximize();
  await until(async () => (await evaluate(main, 'window.__maximizeEvents')) > 0, 'maximize IPC callback');
  assert.equal(await evaluate(main, `!!document.querySelector('#etb-max svg path')`), true);

  await evaluate(main, `window.open('https://osu.ppy.sh/beatmapsets/456', '_blank') === null`);
  await until(() => openedLinks.length, 'external link');
  assert.equal(openedLinks[0], 'https://osu.ppy.sh/beatmapsets/456');
  await evaluate(main, `window.open('file:///C:/untrusted.exe', '_blank') === null`);
  assert.equal(openedLinks.length, 1);
  assert.equal(BrowserWindow.getAllWindows().length, 1);

  async function clickTimestamp(win, time) {
    const url = `osu://edit/${time}`;
    const previousCount = openedLinks.length;
    const pageUrl = win.webContents.getURL();
    await evaluate(win, `(() => {
      const link = document.createElement('a');
      link.href = ${JSON.stringify(url)};
      link.className = 'timestamp-link';
      link.textContent = ${JSON.stringify(time)};
      document.body.appendChild(link);
      link.click();
      link.remove();
    })()`);
    await until(() => openedLinks.length > previousCount, 'osu editor timestamp handoff');
    assert.equal(openedLinks.at(-1), url);
    assert.equal(win.webContents.getURL(), pageUrl);
  }
  await clickTimestamp(main, '00:01:000');
  console.log('PASS main timestamp click');
  assert.equal(await evaluate(main, 'window.electronAPI.openCurrentMapFolder()'), true);
  assert.equal(openedFolders.at(-1), path.dirname(osuFile));
  assert.equal(await evaluate(main, 'window.electronAPI.openCurrentBeatmapPage()'), true);
  assert.equal(openedLinks.at(-1), 'https://osu.ppy.sh/beatmapsets/456#taiko/123');

  await evaluate(main, `document.getElementById('etb-tab-realtime').click(); true`);
  popouts.openChartPopout('kiaiCompareChart', 'ja');
  await until(() => BrowserWindow.getAllWindows().length === 3, 'timing and chart popout creation');
  for (const win of BrowserWindow.getAllWindows().filter(win => win !== main)) {
    await until(async () => !win.webContents.isLoading() && await evaluate(win, '!!window.electronAPI'), 'popout preload');
    assert.equal(win.webContents.getLastWebPreferences().sandbox, true);
  }
  const timing = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('panel=timing'));
  assert.equal(await evaluate(timing, `document.documentElement.lang`), 'ja');
  assert.equal(await evaluate(timing, `getComputedStyle(document.getElementById('osu-t-meter')).fontFamily.includes('Consolas') && getComputedStyle(document.getElementById('osu-t-meter')).fontFamily.includes('Meiryo')`), true);
  popouts.broadcastOsuData('osu-timing-info', { time: 1234, meter: 3, bpm: 180, sv: 1, vbpm: 180, volume: 80 });
  await until(async () => await evaluate(timing, `document.getElementById('osu-t-timing').textContent === '00:01:234'`), 'realtime timing update');
  assert.equal(await evaluate(timing, `document.getElementById('osu-t-meter').textContent`), '3/4');
  assert.deepEqual(await evaluate(timing, `Array.from(document.querySelectorAll('.osu-timing-value')).map(el => el.id)`),
    ['osu-t-timing', 'osu-t-meter', 'osu-t-bpm', 'osu-t-sv', 'osu-t-vbpm', 'osu-t-vol']);
  assert.equal(await evaluate(timing, `document.getElementById('osu-t-vol').getBoundingClientRect().bottom <= innerHeight`), true);
  await evaluate(timing, `document.getElementById('osu-t-meter').dispatchEvent(new MouseEvent('dblclick')); true`);
  await until(() => copiedText === '3/4', 'realtime meter copy');
  fs.writeFileSync(path.join(output, 'realtime-meter.png'), (await timing.webContents.capturePage()).toPNG());
  popouts.broadcastOsuData('osu-timing-info', null);
  await until(async () => await evaluate(timing, `document.getElementById('osu-t-meter').textContent === '---'`), 'realtime meter reset');
  assert.equal(await evaluate(main, `document.getElementById('etb-tab-realtime').getAttribute('aria-expanded')`), 'true');
  console.log('PASS realtime popout and timing updates');
  chart = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('popoutChart'));
  await until(async () => (await evaluate(chart, 'window.__loadedDiffs?.length')) === 1, 'chart source synchronization');
  await clickTimestamp(chart, '01:23:456');
  const previousCount = openedLinks.length;
  await evaluate(chart, `location.href = 'osu://edit/02:34:567'; true`);
  await until(() => openedLinks.length > previousCount, 'chart timestamp navigation');
  assert.equal(openedLinks.at(-1), 'osu://edit/02:34:567');
  console.log('PASS chart timestamp click and navigation');

  // Diff exclusion updates checks and the preview while keeping its recovery control.
  await chooseAnalysisCategory(main, 'excluded');
  assert.equal(await evaluate(main, `document.querySelector('#spreadOrderOutput .spread-category-select').value`), 'excluded');
  assert.equal(await evaluate(main, `Array.from(document.querySelectorAll('#spreadOrderOutput button')).every(b => b.disabled)`), true);
  assert.equal(await evaluate(main, 'window.__allAnalysisDiffsExcluded'), true);
  await until(async () => (await evaluate(chart, 'window.__loadedDiffs.length')) === 0, 'chart analysis exclusion');
  await chooseAnalysisCategory(main, 'oni');
  await until(async () => (await evaluate(chart, 'window.__loadedDiffs.length')) === 1, 'chart analysis restoration');
  console.log('PASS analysis exclusion and restoration synchronize the preview and detached chart');


  const unsafeMeta = { artist: '<img src=x onerror="window.__unsafeMetadata=true">', tags: '<svg/onload=window.__unsafeMetadata=true>', title: 'A & B <test>', creator: 'Test' };
  await evaluate(main, `window.__osuPanel.renderFileMeta(${JSON.stringify(unsafeMeta)}); true`);
  assert.equal(await evaluate(main, `document.getElementById('osu-map-meta').textContent.includes('A & B <test>')`), true);
  assert.equal(await evaluate(main, `document.querySelectorAll('#osu-map-meta img, #osu-map-meta svg').length`), 0);
  assert.equal(await evaluate(main, '!!window.__unsafeMetadata'), false);
  assert.equal(await evaluate(main, 'typeof window.electronAPI.sendMapMetaToPopout'), 'undefined');
  console.log('PASS metadata card escaped text');
  }

  report.checkpoint('fixtures/archive');
  const JSZip = require('jszip');
  const zip = new JSZip();
  zip.file('Archive [Oni].osu', beatmap);
  const oszFile = path.join(output, 'Smoke.osz');
  fs.writeFileSync(oszFile, await zip.generateAsync({ type: 'nodebuffer' }));
  if (selected.some(name => name !== 'notepad')) {
  await selectFile(main, oszFile, 'Archive [Oni].osu');
  if (hasSuite('windows')) {
  for (const language of ['Ja', 'Ja', 'En', 'En']) {
    await evaluate(main, `document.getElementById('lang${language}').click(); true`);
    const expectedDocs = 'https://calmeel.github.io/modding-helper/docs/' + (language === 'Ja' ? 'docs.html' : 'docs-en.html');
    assert.equal(await evaluate(main, `document.getElementById('manualLink').href`), expectedDocs);
    const previous = openedLinks.length;
    await evaluate(main, `document.getElementById('manualLink').click(); true`);
    await until(() => openedLinks.length > previous, 'manual link after language selection');
    assert.equal(openedLinks.at(-1), expectedDocs);
  }
  }
  }
  if (hasSuite('sources')) {
  report.checkpoint('sources/policy');
  // Loading policy applies only to osu! mode; file mode keeps its saved preference.
  const multiFolder = fs.mkdtempSync(path.join(output, 'multi-audio-'));
  currentOsuPath = path.join(multiFolder, 'one.osu');
  fs.writeFileSync(currentOsuPath, beatmap);
  fs.writeFileSync(path.join(multiFolder, 'two.osu'), beatmap.replace('audio.wav', 'other.wav'));
  const optionState = () => evaluate(main, `(() => {
    const el = document.getElementById('skipMultipleAudioMapsets');
    return { checked: el.checked, disabled: el.disabled };
  })()`);
  const togglePolicy = () => evaluate(main, `document.getElementById('skipMultipleAudioMapsets').click()`);
  const skipped = () => evaluate(main, `document.getElementById('osuSourceStatus').textContent === i18n[document.documentElement.lang].osuSourceMultipleAudioSkipped`);
  assert.deepEqual(await optionState(), { checked: false, disabled: true });
  // Keep both warning severities on all six subtabs and their compact entries
  // to verify that skipping a mapset clears every previous result indicator.
  const spreadButtons = '.spread-subtab-button[data-spread-subtab]:not([data-spread-subtab="finishers"]), .tab-button[data-spread-subtab-target]:not([data-spread-subtab-target="finishers"])';
  assert.equal(await evaluate(main, `document.querySelectorAll('.spread-subtab-button[data-spread-subtab]:not([data-spread-subtab="finishers"])').length`), 6);
  await evaluate(main, `document.querySelectorAll('${spreadButtons}').forEach(button => button.classList.add('has-warnings', 'has-errors'))`);
  await sourceMode('osu');
  await until(skipped, 'multiple-audio mapset skipped');
  assert.deepEqual(await evaluate(main, `Array.from(document.querySelectorAll('${spreadButtons}'))
    .filter(button => button.classList.contains('has-warnings') || button.classList.contains('has-errors'))
    .map(button => button.dataset.spreadSubtab || button.dataset.spreadSubtabTarget)`), [],
    'skipping a multi-audio mapset clears all spread subtab warning colors');
  assert.deepEqual(await optionState(), { checked: true, disabled: false });
  assert.equal(await evaluate(main, 'window.__loadedDiffs'), null);
  assert.equal(await evaluate(main, 'window.__loadedAudio'), null);
  assert.equal(await evaluate(main, `document.getElementById('output').textContent === i18n[document.documentElement.lang].noFileLoaded`), true);
  await evaluate(main, `document.querySelector('.tab-button[data-tab="spectrogram"]').click()`);
  await until(async () => await evaluate(main, `document.getElementById('spectrogramEmpty').textContent === i18n[document.documentElement.lang].noFileLoaded`), 'skipped spectrogram shows no file loaded');
  // Switch to a different mapset whose beatmap loads but whose audio is absent.
  // Spectrogram availability follows the audio, not the presence of .osu data.
  const noAudioFolder = fs.mkdtempSync(path.join(output, 'no-audio-'));
  currentOsuPath = path.join(noAudioFolder, 'no-audio.osu');
  fs.writeFileSync(currentOsuPath, beatmap);
  main.webContents.send('osu-map-info', null);
  await until(async () => await evaluate(main, `window.__loadedDiffs?.[0]?.fileName === 'no-audio.osu'`), 'next mapset loaded without audio');
  assert.equal(await evaluate(main, 'window.__loadedAudio'), null);
  for (const language of ['Ja', 'En']) {
    await evaluate(main, `new Promise(resolve => {
      document.getElementById('lang${language}').click();
      document.querySelector('.tab-button[data-tab="spectrogram"]').click();
      setTimeout(resolve, 0);
    })`);
    assert.equal(await evaluate(main, `document.getElementById('spectrogramEmpty').textContent === i18n[document.documentElement.lang].noFileLoaded`), true);
    assert.equal(await evaluate(main, `document.getElementById('spectrogramChartWrap').hidden`), true);
  }
  currentOsuPath = path.join(multiFolder, 'one.osu');
  main.webContents.send('osu-map-info', null);
  await until(skipped, 'returning to multi-audio mapset is skipped');
  const unchanged = await evaluate(main, `window.electronAPI.getCurrentMapset(${JSON.stringify(multiFolder)})`);
  assert.equal(unchanged.unchanged, true);
  await togglePolicy();
  await until(async () => await evaluate(main, 'window.__loadedDiffs?.length === 2'), 'policy off loads current mapset');
  await sourceMode('file');
  assert.deepEqual(await optionState(), { checked: false, disabled: true });
  await sourceMode('osu');
  assert.deepEqual(await optionState(), { checked: false, disabled: false });
  await togglePolicy();
  await until(skipped, 'policy on clears current mapset');
  await sourceMode('file');
  await sourceMode('osu');
  await until(skipped, 'saved on preference restored');
  assert.deepEqual(await optionState(), { checked: true, disabled: false });
  // Saving a changed audio reference invalidates the same-folder skip.
  fs.writeFileSync(path.join(multiFolder, 'two.osu'), beatmap);
  await until(async () => await evaluate(main, 'window.__loadedDiffs?.length === 2'), 'saved mapset is re-evaluated');
  fs.writeFileSync(path.join(multiFolder, 'two.osu'), beatmap.replace('audio.wav', 'other.wav'));
  await until(skipped, 'saved multi-audio mapset is skipped again');
  // The blocked mapset still loads when explicitly selected as a file.
  const multiZip = new JSZip();
  multiZip.file('one.osu', beatmap);
  multiZip.file('two.osu', beatmap.replace('audio.wav', 'other.wav'));
  const multiOsz = path.join(output, 'Multi.osz');
  fs.writeFileSync(multiOsz, await multiZip.generateAsync({ type: 'nodebuffer' }));
  await selectFile(main, multiOsz, 'one.osu');
  assert.deepEqual(await optionState(), { checked: false, disabled: true });
  assert.equal(await evaluate(main, 'window.__loadedDiffs.length'), 2);
  report.checkpoint('sources/reload');
  // Production injects the desktop layout once per window. Recreate that layout
  // explicitly after reload so we can verify renderer startup with saved values.
  if (!hasPreviewPart('preview-settings')) {
    // Exercise persistence through the real controls without running preview assertions.
    await evaluate(main, 'window.__spreadRebuildDiffList(); true');
    await evaluate(main, `(() => {
      const checked = {
        'etb-notepad-split-timingpoints': false, 'etb-notepad-color-values': false,
        'etb-notepad-upper-judgement-line': true, 'etb-preview-fit-lanes-cb': true,
        'etb-preview-waveform-cb': false
      };
      for (const [id, value] of Object.entries(checked)) {
        const el = document.getElementById(id); if (el.checked !== value) el.click();
      }
      for (const [id, value] of [['etb-preview-judgement', 'left'], ['etb-preview-display-mode', 'lazer']]) {
        const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change'));
      }
    })()`);
  }
  const loadedAgain = withTimeout(() => new Promise(resolve => main.webContents.once('did-finish-load', resolve)),
    20000, 'main window reload');
  await evaluate(main, `document.getElementById('etb-preview-spectrogram-cb').click(); true`);
  main.webContents.reload();
  await loadedAgain;
  await main.webContents.insertCSS(injection.loadInjectCss());
  await evaluate(main, injection.buildInjectScript(
    require('node:url').pathToFileURL(path.join(root, 'images/icon.png')).href,
    require(path.join(root, 'package.json')).version));
  await evaluate(main, 'window.electronAPI.revealStartupUI()');
  assert.equal(await evaluate(main, `document.getElementById('etb-notepad-split-timingpoints').checked`), false);
  assert.equal(await evaluate(main, `document.getElementById('etb-notepad-color-values').checked`), false);
  assert.equal(await evaluate(main, `document.getElementById('etb-notepad-upper-judgement-line').checked`), true);
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-judgement').value`), 'left');
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-display-mode').value`), 'lazer');
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-fit-lanes-cb').checked`), true);
  await evaluate(main, `window.__spreadRebuildDiffList(); true`);
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-waveform-cb').checked`), false);
  assert.equal(await evaluate(main, `document.getElementById('etb-preview-spectrogram-cb').checked`), true);
  assert.deepEqual(await optionState(), { checked: false, disabled: true });
  await sourceMode('osu');
  await until(skipped, 'preference persists after reload');
  // Hidden windows may stop producing animation frames, even with background
  // throttling disabled. Prove settings work without them, and wait on the actual
  // DOM/style condition rather than an unrelated pair of rendering callbacks.
  await evaluate(main, `window.__smokeSavedRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    document.getElementById('langJa').click(); document.getElementById('toggleTabSettings').click()`);
  try {
    await until(async () => await evaluate(main, `
      document.getElementById('electron-layout').classList.contains('etb-settings') &&
      getComputedStyle(document.getElementById('etb-card-loadsettings')).display !== 'none'
    `), 'reloaded settings visible without animation frames');
  } finally {
    await evaluate(main, 'window.requestAnimationFrame = window.__smokeSavedRaf; delete window.__smokeSavedRaf; true');
  }
  console.log('PASS reload and settings without animation frames');
  await until(async () => await evaluate(main, `document.getElementById('etb-sound-skin').value === 'Full 日本語' && document.getElementById('etb-sound-skin-status').textContent === i18n.ja.electronSkinUsing`), 'saved sound skin after reload');
  assert.equal(await evaluate(main, `document.getElementById('etb-osu-folder-path').value`), skinOsu);
  fs.writeFileSync(path.join(output, 'mapset-loading-settings.png'), (await main.webContents.capturePage()).toPNG());
  }

  if (hasSuite('songs')) {
  report.checkpoint('songs');
  if (!chart) {
    popouts.openChartPopout('kiaiCompareChart', 'ja');
    await until(() => BrowserWindow.getAllWindows().some(win => win.webContents.getURL().includes('popoutChart')), 'Songs chart fixture');
    chart = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('popoutChart'));
    await until(async () => !chart.webContents.isLoading() && await evaluate(chart, '!!window.electronAPI'), 'Songs chart preload');
  }
  // Songs uses the existing osu! root and loads a whole taiko mapset without game linkage.
  const songsSet = path.join(skinOsu, 'Songs', 'Songs search smoke');
  fs.mkdirSync(songsSet, { recursive: true });
  const songsText = beatmap.replace('Title:Security update smoke test', 'Title:Songs library smoke\nTitleUnicode:検索テスト\nArtistUnicode:作曲者')
    .replace('[TimingPoints]', '[Events]\n0,0,"bg.png",0,0\n[TimingPoints]');
  fs.writeFileSync(path.join(songsSet, 'Songs [Oni].osu'), songsText);
  fs.copyFileSync(path.join(root, 'images', 'icon.png'), path.join(songsSet, 'bg.png'));
  const standardSet = path.join(skinOsu, 'Songs', 'Standard only');
  fs.mkdirSync(standardSet); fs.writeFileSync(path.join(standardSet, 'standard.osu'), beatmap.replace('Mode:1', 'Mode:0'));
  await sourceMode('songs');
  await evaluate(main, `document.getElementById('etb-tab-main').click(); true`);
  await until(async () => (await evaluate(main, `window.electronAPI.searchSongs('作曲者')`)).phase === 'ready', 'Songs worker index');
  assert.equal((await evaluate(main, `window.electronAPI.searchSongs('作曲者')`)).results.length, 1);
  assert.equal((await evaluate(main, `window.electronAPI.searchSongs('Security update')`)).results.length, 0);
  assert.equal(await evaluate(main, `window.electronAPI.loadSongsMapset('../escape', 99999)`), null);
  const typeSongQuery = () => evaluate(main, `(() => {
    const input = document.getElementById('etb-songs-query'); input.value = '作曲者'; input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await typeSongQuery();
  await until(async () => await evaluate(main, `!document.getElementById('etb-songs-popup').hidden && document.querySelectorAll('.etb-songs-option').length === 1`), 'Songs search candidates');
  assert.equal(await evaluate(main, `document.querySelector('.etb-songs-option').textContent`), '作曲者 - 検索テスト (Test)');
  assert.equal(await evaluate(main, `document.getElementById('etb-songs-search').closest('#etb-card-songs') !== null`), true);
  await evaluate(main, `document.getElementById('etb-songs-query').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    document.getElementById('etb-songs-query').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); true`);
  await until(async () => await evaluate(main, `window.__loadedDiffs?.[0]?.fileName === 'Songs [Oni].osu' && document.getElementById('etb-compact-bg').naturalWidth > 0`), 'Songs metadata and BG');
  assert.deepEqual(await evaluate(main, `window.electronAPI.getCurrentMapActions()`), { canOpenFolder: true, canOpenBeatmapPage: true });
  await evaluate(main, `document.getElementById('etb-open-map-folder').click(); true`);
  await until(() => openedFolders.at(-1) === songsSet, 'Songs folder action');
  main.webContents.send('osu-map-info', { artist: 'Must not replace Songs', title: 'Other game map' });
  assert.equal(await evaluate(main, `document.getElementById('etb-compact-meta').textContent.includes('Must not replace')`), false);
  await typeSongQuery();
  await until(async () => await evaluate(main, `document.querySelectorAll('.etb-songs-option').length === 1`), 'wide Songs popup');
  await main.webContents.capturePage();
  fs.writeFileSync(path.join(output, 'songs-search-wide.png'), (await main.webContents.capturePage()).toPNG());
  const orderBeforeCompact = await evaluate(main, `({ order: window.__loadedDiffOrder,
    categories: Array.from(document.querySelectorAll('#spreadOrderOutput select'), el => el.value) })`);
  await evaluate(main, `const compact = document.getElementById('etb-viewmode'); compact.value = 'compact'; compact.dispatchEvent(new Event('change')); true`);
  assert.equal(await evaluate(main, `!!document.querySelector('#spreadOrderOutput > pre') && !document.querySelector('#spreadOrderOutput table') && document.getElementById('spreadOrderOutput').textContent.includes('Estimated')`), true);
  assert.deepEqual(await evaluate(main, `({ order: window.__loadedDiffOrder,
    categories: Array.from(document.querySelectorAll('#spreadOrderOutput select'), el => el.value) })`), orderBeforeCompact);
  assert.equal(await evaluate(main, `getComputedStyle(document.querySelector('#spreadOrderOutput pre')).fontFamily.split(',')[0].replaceAll('"', '').trim()`), 'Consolas');
  await typeSongQuery();
  await until(async () => await evaluate(main, `!document.getElementById('etb-songs-popup').hidden && document.querySelectorAll('.etb-songs-option').length === 1`), 'compact Songs popup');
  assert.equal(await evaluate(main, `document.getElementById('etb-songs-search').parentElement.id`), 'etb-compact-bar');
  assert.equal(await evaluate(main, `getComputedStyle(document.getElementById('etb-compact-drop')).display`), 'none');
  assert.equal(await evaluate(main, `document.getElementById('electron-layout').classList.contains('etb-compact')`), true);
  await main.webContents.capturePage();
  fs.writeFileSync(path.join(output, 'songs-search-compact.png'), (await main.webContents.capturePage()).toPNG());
  await evaluate(main, `document.getElementById('etb-songs-query').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
  assert.equal(await evaluate(main, `document.getElementById('etb-songs-popup').hidden`), true);
  fs.writeFileSync(path.join(songsSet, 'Songs [Oni].osu'), songsText.replace('TitleUnicode:検索テスト', 'TitleUnicode:保存後の曲名'));
  await until(async () => (await evaluate(main, `window.electronAPI.searchSongs('保存後の曲名')`)).results.length === 1, 'Songs live metadata index');
  await until(async () => await evaluate(main, `document.getElementById('osu-map-meta').textContent.includes('保存後の曲名')`), 'selected Songs live reload');
  await until(async () => await evaluate(chart, `window.__loadedDiffs?.[0]?.fileName === 'Songs [Oni].osu'`), 'detached chart receives Songs mapset');
  assert.equal(await evaluate(main, `localStorage.getItem('moddingHelperCheckSource')`), 'songs');
  await selectFile(main, oszFile, 'Archive [Oni].osu');
  assert.equal(await evaluate(main, `document.getElementById('osuSourceSelect').value`), 'file');
  await evaluate(main, `const wide = document.getElementById('etb-viewmode'); wide.value = 'wide'; wide.dispatchEvent(new Event('change')); true`);
  assert.equal(await evaluate(main, `!!document.querySelector('#spreadOrderOutput > table.etb-order-table') && !document.querySelector('#spreadOrderOutput pre')`), true);
  assert.equal(await evaluate(main, `getComputedStyle(document.querySelector('#spreadOrderOutput .diff-name')).fontFamily.split(',')[0].replaceAll('"', '').trim()`), 'Arial');
  console.log('PASS Songs search, taiko-only index, Unicode candidates, compact placement, BG, folder action, live updates and file fallback');
  }

  if (needsSkins) {
  await evaluate(main, `window.electronAPI.clearSkinOsuFolder()`);
  await evaluate(main, `document.getElementById('etb-sound-skin-refresh').click(); true`);
  await until(async () => await evaluate(main, `document.getElementById('etb-osu-folder-path').value === '' && document.getElementById('etb-sound-skin').value === ''`), 'cleared sound skin');
  console.log('PASS local skin persistence and clearing');
  }
  if (hasSuite('sources')) console.log('PASS multiple-audio loading policy and saved settings');
  if (hasSuite('notepad')) {
  report.checkpoint('notepad');
  // ブラウザ版と同じ、preload・Electronレイアウトなしの画面でも読み込めること。
  const browser = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  await browser.loadFile(path.join(root, 'index.html'));
  assert.equal(await evaluate(browser, 'typeof window.electronAPI'), 'undefined');
  await evaluate(browser, `window.__loadModdingHelperFile(new File([${JSON.stringify(beatmap)}], 'Browser [Oni].osu'))`);
  assert.deepEqual(await evaluate(browser, 'window.__loadedDiffOrder'), ['Browser [Oni].osu']);
  assert.equal(await evaluate(browser, `document.querySelectorAll('#spreadOrderOutput pre').length`), 1);
  assert.equal(await evaluate(browser, `document.getElementById('electron-layout')`), null);
  await chooseAnalysisCategory(browser, 'excluded');
  assert.equal(await evaluate(browser, `document.querySelector('#spreadOrderOutput .spread-category-select').value`), 'excluded');
  assert.ok((await evaluate(browser, `[i18n.en.noAnalysisDiffs, i18n.ja.noAnalysisDiffs]`))
    .includes(await evaluate(browser, `document.getElementById('spreadOdHpOutput').textContent`)));
  await chooseAnalysisCategory(browser, 'oni');
  assert.equal(await evaluate(browser, 'window.__loadedDiffs.length'), 1);
  // 独立したメモ帳で時刻を固定し、線と行の位置を実際のDOMで確認する。
  await browser.webContents.insertCSS(injection.loadInjectCss());
  await evaluate(browser, fs.readFileSync(path.join(root, 'electron/inject/notepadController.js'), 'utf8') + `
    (() => {
      const host = document.createElement('div');
      const settings = document.createElement('div');
      document.body.replaceChildren(host, settings);
      localStorage.removeItem('moddingHelperNotepadSplitTimingPoints');
      localStorage.removeItem('moddingHelperNotepadColorValues');
      localStorage.removeItem('moddingHelperNotepadUpperJudgementLine');
      window.__loadedDiffs = [{ fileName: 'Position.osu', text: ${JSON.stringify('[TimingPoints]\n100,500,4,1,0,100,1,0\n200,500,4,1,0,100,1,0\n100,-100,4,1,0,100,0,0\n200,-100,4,1,0,100,0,0\n[HitObjects]\n256,192,100,1,0\n256,192,200,1,0')} }];
      window.__notepadPositionTest = createElectronNotepad({
        container: host, settingsBody: settings, text: key => key,
        getPanelMode: () => window.__notepadTestMode || 'file', getCurrentDiffFile: () => null,
        getSpreadTime: () => window.__notepadTestTime, getOsuTime: () => window.__notepadTestOsuTime ?? null
      });
      Object.assign(document.getElementById('etb-notepad').style,
        { display: 'flex', flexDirection: 'column', height: '400px' });
    })()`);
  for (const split of [true, false]) {
    if (!split) await evaluate(browser, `document.getElementById('etb-notepad-split-timingpoints').click(); true`);
    for (const time of [99, 100, 101, 199, 200, 201, null]) {
      const placements = await evaluate(browser, `(() => {
        window.__notepadPositionTest.setActive(false);
        window.__notepadTestTime = ${JSON.stringify(time)};
        window.__notepadPositionTest.setActive(true);
        return Array.from(document.querySelectorAll('.etb-notepad-column:not([hidden])')).map(column => {
          const view = column.querySelector('.etb-notepad-viewport');
          const center = view.querySelector('.etb-notepad-playhead').getBoundingClientRect().top;
          const rows = Array.from(view.querySelectorAll('pre > span'));
          return { overlaps: rows.some(row => {
            const rect = row.getBoundingClientRect();
            return rect.top < center && rect.bottom > center;
          }), highlighted: !!column.querySelector('.etb-notepad-current') };
        });
      })()`);
      const exact = time === 100 || time === 200;
      assert.deepEqual(placements, Array(split ? 3 : 2).fill({ overlaps: exact, highlighted: exact }),
        'notepad row placement: split=' + split + ', time=' + time);
    }
  }
  await evaluate(browser, `window.__notepadPositionTest.setActive(false); true`);
  console.log('PASS notepad exact timestamps and gaps in split and combined views');
  const notepadUpdates = await evaluate(browser, `(() => {
    window.__loadedDiffs = [{ fileName: 'Dense.osu', text: '[HitObjects]\\n' +
      Array.from({ length: 20000 }, (_, i) => '256,192,' + (i * 10) + ',1,0').join('\\n') }];
    const update = time => {
      window.__notepadPositionTest.setActive(false);
      window.__notepadTestTime = time;
      window.__notepadPositionTest.setActive(true);
    };
    update(10000);
    const pre = document.querySelectorAll('#etb-notepad pre')[2];
    const first = pre.firstElementChild;
    const count = pre.children.length;
    let reused = true;
    for (let i = 1; i <= 300; i++) {
      update(10000 + i * 10);
      reused = reused && first === pre.firstElementChild && count === pre.children.length;
    }
    const current = pre.querySelector('.etb-notepad-current').textContent;
    update(92493);
    const status = document.getElementById('etb-notepad-status').textContent;
    update(92494);
    const between = !pre.querySelector('.etb-notepad-current');
    window.__notepadPositionTest.setActive(false);
    return { reused, count, current, status, between };
  })()`);
  assert.equal(notepadUpdates.reused, true, 'dense playback reuses the row elements');
  assert.ok(notepadUpdates.count < 100, 'only nearby rows are mounted');
  assert.equal(notepadUpdates.current, '256,192,13000,1,0');
  assert.equal(notepadUpdates.status, 'electronNotepadCurrentTime 01:32:493 (92493 ms)');
  assert.equal(notepadUpdates.between, true);
  console.log('PASS notepad timestamp format and row reuse during dense playback');
  const notepadColors = await evaluate(browser, `(() => {
    const text = ${JSON.stringify('[TimingPoints]\n100,500,4,1,0,80,1,1\n200,-100,4,1,0,60,0,1\n300,400,4,1,0,90,1,0\n[HitObjects]\n256,192,100,1,0,0:0:0:55:\n256,192,200,5,10,0:0:0:0:\n256,192,300,2,0,B|300:192,1,100,0,0:0,0:0:0:0:\n256,192,400,8,0,500,0:0:0:0:\n256,192,500,6,10,B|300:192,1,100,0,0:0,0:0:0:0:\n256,192,600,12,10,700,0:0:0:0:')};
    window.__loadedDiffs = [{ fileName: 'Colors.osu', text }];
    window.__notepadTestTime = null;
    window.__notepadPositionTest.setActive(true);
    const views = document.querySelectorAll('#etb-notepad pre');
    const color = (element, selector) => getComputedStyle(element.querySelector(selector)).color;
    const values = {
      red: color(views[0], '.etb-notepad-value.etb-notepad-red'),
      green: color(views[0], '.etb-notepad-value.etb-notepad-green'),
      volume: color(views[0], '.etb-notepad-volume'),
      kiai: color(views[0], '.etb-notepad-kiai'),
      kiaiCount: views[0].querySelectorAll('.etb-notepad-kiai').length,
      notes: ['don', 'kat', 'roll', 'denden'].map(kind => color(views[2], '.etb-notepad-' + kind)),
      time: color(views[2], '.etb-notepad-time'),
      timingTime: color(views[0], '.etb-notepad-time'),
      identifiersOnly: Array.from(views[2].children).every(row => {
        const tokens = Array.from(row.children);
        const identifiers = tokens.filter(token => /etb-notepad-(don|kat|roll|denden)\\b/.test(token.className));
        const circle = (Number(tokens[6].textContent) & 1) !== 0;
        return identifiers.length === 1 && identifiers[0] === tokens[circle ? 8 : 6];
      }),
      coordinate: getComputedStyle(views[2].firstElementChild.firstElementChild).color,
      sampleVolume: color(views[2], '.etb-notepad-volume'),
      unchangedText: views[2].firstElementChild.textContent === '256,192,100,1,0,0:0:0:55:'
    };
    const firstToken = views[2].firstElementChild.firstElementChild;
    document.getElementById('etb-notepad-color-values').click();
    values.disabled = Array.from(document.querySelectorAll('#etb-notepad .etb-notepad-value'))
      .every(token => getComputedStyle(token).color === values.coordinate);
    values.saved = localStorage.getItem('moddingHelperNotepadColorValues');
    document.getElementById('etb-notepad-color-values').click();
    values.restored = color(views[2], '.etb-notepad-don') === values.notes[0];
    values.reused = firstToken === views[2].firstElementChild.firstElementChild;
    window.__notepadPositionTest.setActive(false);
    return values;
  })()`);
  assert.deepEqual(notepadColors, {
    red: 'rgb(255, 128, 128)', green: 'rgb(128, 216, 153)', volume: 'rgb(197, 134, 192)',
    kiai: 'rgb(245, 180, 0)', kiaiCount: 2,
    notes: ['rgb(242, 75, 75)', 'rgb(91, 155, 213)', 'rgba(245, 180, 0, 0.92)', 'rgba(205, 205, 212, 0.9)'],
    time: 'rgb(156, 220, 254)', timingTime: 'rgb(156, 220, 254)', identifiersOnly: true,
    coordinate: 'rgb(207, 207, 216)', sampleVolume: 'rgb(197, 134, 192)', unchangedText: true,
    disabled: true, saved: '0', restored: true, reused: true
  });
  console.log('PASS notepad value colors, preview palette, coordinates, toggling and persistence');
  const notepadEffects = await evaluate(browser, `(() => {
    window.__loadedDiffs = [{ fileName: 'Effects.osu', text: '[TimingPoints]\\n' +
      [0, 1, 8, 9].map((effects, i) => (i * 100) + ',500,4,1,0,100,1,' + effects).join('\\n') }];
    window.__notepadPositionTest.setActive(true);
    document.getElementById('etb-notepad-split-timingpoints').click();
    const pre = document.querySelector('#etb-notepad pre');
    const colors = () => Array.from(pre.children, row => getComputedStyle(row.lastElementChild).color);
    const split = colors();
    document.getElementById('etb-notepad-color-values').click();
    const disabled = colors();
    document.getElementById('etb-notepad-color-values').click();
    document.getElementById('etb-notepad-split-timingpoints').click();
    const combined = colors();
    window.__notepadPositionTest.setActive(false);
    return { split, disabled, combined };
  })()`);
  assert.deepEqual(notepadEffects, {
    split: ['rgb(207, 207, 216)', 'rgb(255, 180, 84)', 'rgb(255, 255, 255)', 'rgb(255, 180, 84)'],
    disabled: Array(4).fill('rgb(207, 207, 216)'),
    combined: ['rgb(207, 207, 216)', 'rgb(245, 180, 0)', 'rgb(207, 207, 216)', 'rgb(245, 180, 0)']
  });
  console.log('PASS red-line omit barline colors, kiai priority and coloring toggle');
  const notepadOrder = await evaluate(browser, `(() => {
    const files = ['Alpha.osu', 'Middle.osu', 'Zeta.osu'];
    window.__loadedDiffs = files.map(fileName => ({ fileName, text: '[HitObjects]\\n256,192,100,1,0' }));
    const refresh = order => {
      window.__notepadPositionTest.setActive(false);
      publishDisplayDiffOrder(order);
      window.__notepadPositionTest.setActive(true);
    };
    refresh(['Zeta.osu', 'Middle.osu', 'Alpha.osu']);
    const select = document.getElementById('etb-notepad-diff');
    const initial = Array.from(select.options, option => option.value);
    const first = select.value;
    select.value = 'Middle.osu';
    select.dispatchEvent(new Event('change'));
    refresh(['Alpha.osu', 'Zeta.osu', 'Middle.osu']);
    const changed = Array.from(select.options, option => option.value);
    const selected = select.value;
    refresh([]);
    const automatic = Array.from(select.options, option => option.value);
    const expected = sortResultsForDisplay(window.__loadedDiffs).map(diff => diff.fileName);
    window.__notepadPositionTest.setActive(false);
    return { initial, first, changed, selected, automatic, expected };
  })()`);
  assert.deepEqual(notepadOrder.initial, ['Zeta.osu', 'Middle.osu', 'Alpha.osu']);
  assert.equal(notepadOrder.first, 'Zeta.osu');
  assert.deepEqual(notepadOrder.changed, ['Alpha.osu', 'Zeta.osu', 'Middle.osu']);
  assert.equal(notepadOrder.selected, 'Middle.osu', 'reordering preserves the selected Diff');
  assert.deepEqual(notepadOrder.automatic, notepadOrder.expected);
  console.log('PASS notepad follows shared Diff order and retains the selected file');
  const notepadWheel = await evaluate(browser, `(() => {
    window.__loadedDiffs = [{ fileName: 'Wheel.osu', text:
      '[TimingPoints]\\n100,500,4,1,0,100,1,0\\n300,-100,4,1,0,100,0,0\\n500,400,4,1,0,100,1,0\\n[HitObjects]\\n' +
      [100, 200, 400, 600].map(time => '256,192,' + time + ',1,0').join('\\n') }];
    window.__notepadTestTime = 100;
    window.__notepadPositionTest.setActive(true);
    const views = document.querySelectorAll('.etb-notepad-viewport');
    const status = () => document.getElementById('etb-notepad-status').textContent;
    const wheel = (side, deltaY, extras = {}) => {
      const event = new WheelEvent('wheel', { deltaY, cancelable: true, ...extras });
      views[side].dispatchEvent(event);
      return event.defaultPrevented;
    };
    const refresh = () => {
      window.__notepadPositionTest.setActive(false);
      window.__notepadPositionTest.setActive(true);
    };
    const prevented = wheel(2, 100);
    const forward = status();
    wheel(2, -100);
    const backward = status();
    for (let i = 0; i < 10; i++) wheel(2, -100);
    const first = status();
    for (let i = 0; i < 10; i++) wheel(2, 100);
    const last = status();
    const horizontal = wheel(2, 100, { shiftKey: true });
    const afterHorizontal = status();
    window.__notepadTestMode = 'osu';
    window.__notepadTestOsuTime = 100;
    refresh();
    wheel(2, 100);
    const manual = status();
    refresh();
    const paused = status();
    window.__notepadTestOsuTime = 300;
    refresh();
    const resumed = status();
    document.getElementById('etb-notepad-split-timingpoints').click();
    wheel(0, 100);
    const red = status();
    wheel(1, -100);
    const green = status();
    const redCurrent = views[0].querySelector('.etb-notepad-current');
    const greenCurrent = views[1].querySelector('.etb-notepad-current').textContent;
    window.__notepadTestOsuTime = 500;
    refresh();
    const synchronized = views[0].querySelector('.etb-notepad-current').textContent;
    window.__notepadPositionTest.setActive(false);
    const inactive = wheel(2, 100);
    return { prevented, forward, backward, first, last, horizontal, afterHorizontal,
      manual, paused, resumed, red, green, redCurrent: !!redCurrent, greenCurrent, synchronized, inactive };
  })()`);
  const notepadTimeText = ms => 'electronNotepadCurrentTime 00:00:' + String(ms).padStart(3, '0') + ' (' + ms + ' ms)';
  assert.deepEqual(notepadWheel, {
    prevented: true, forward: notepadTimeText(200), backward: notepadTimeText(100),
    first: notepadTimeText(100), last: notepadTimeText(600), horizontal: false,
    afterHorizontal: notepadTimeText(600), manual: notepadTimeText(200), paused: notepadTimeText(200),
    resumed: notepadTimeText(300), red: notepadTimeText(500), green: notepadTimeText(300),
    redCurrent: false, greenCurrent: '300,-100,4,1,0,100,0,0',
    synchronized: '500,400,4,1,0,100,1,0', inactive: false
  });
  console.log('PASS notepad wheel navigation, bounds, paused inspection and live synchronization');
  const notepadLinePositions = await evaluate(browser, `(() => {
    window.__loadedDiffs = [{ fileName: 'Line.osu', text: '[HitObjects]\\n' +
      Array.from({ length: 20000 }, (_, i) => '256,192,' + (i * 10) + ',1,0').join('\\n') }];
    const results = [];
    const upperCheckbox = document.getElementById('etb-notepad-upper-judgement-line');
    const splitCheckbox = document.getElementById('etb-notepad-split-timingpoints');
    const refresh = time => {
      window.__notepadPositionTest.setActive(false);
      window.__notepadTestOsuTime = time;
      window.__notepadPositionTest.setActive(true);
    };
    for (const split of [true, false]) {
      if (splitCheckbox.checked !== split) splitCheckbox.click();
      for (const upper of [false, true]) {
        if (upperCheckbox.checked !== upper) upperCheckbox.click();
        refresh(10000);
        const views = Array.from(document.querySelectorAll('.etb-notepad-column:not([hidden]) .etb-notepad-viewport'));
        const ratios = views.map(view => (view.querySelector('.etb-notepad-playhead').getBoundingClientRect().top -
          view.getBoundingClientRect().top) / view.clientHeight);
        const hitView = views[views.length - 1];
        const line = hitView.querySelector('.etb-notepad-playhead').getBoundingClientRect().top;
        const current = hitView.querySelector('.etb-notepad-current').getBoundingClientRect();
        const exact = Math.abs((current.top + current.bottom) / 2 - line) < 1;
        const coversBottom = hitView.querySelector('pre').lastElementChild.getBoundingClientRect().bottom >=
          hitView.getBoundingClientRect().bottom;
        refresh(10001);
        const gap = Array.from(hitView.querySelector('pre').children).every(row => {
          const rect = row.getBoundingClientRect();
          return !(rect.top < line && rect.bottom > line);
        });
        results.push({ split, upper, ratios, exact, gap, coversBottom });
      }
    }
    window.__notepadPositionTest.setActive(false);
    return results;
  })()`);
  for (const result of notepadLinePositions) {
    assert.ok(result.ratios.every(ratio => Math.abs(ratio - (result.upper ? 0.2 : 0.5)) < 0.005));
    assert.equal(result.exact, true);
    assert.equal(result.gap, true, JSON.stringify(result));
    assert.equal(result.coversBottom, true, 'upper line renders rows to the bottom of the viewport');
  }
  console.log('PASS upper and centered notepad lines, exact times, gaps and visible rows in both layouts');
  assert.ok(BrowserWindow.getAllWindows().every(win => !win.isVisible()), 'all smoke windows stay hidden');
  browser.destroy();
  console.log('PASS browser layout and file loading');
  }
  if (failing) return;
  assert.deepEqual(runtimeErrors, []);
  assert.ok(BrowserWindow.getAllWindows().every(win => !win.isVisible()), 'all smoke windows stay hidden');
  report.finish();
  console.log(JSON.stringify({ status: 'passed', versions: process.versions, suites: selected,
    previewSuites: executedPreviewSuites,
    skippedSuites: suites.map(([name]) => name).filter(name =>
      !hasSuite(name) && !executedPreviewSuites.includes(name)) }));
  clearTimeout(deadline);
  app.exit(0);
}).catch(fail);
