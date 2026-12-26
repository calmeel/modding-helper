// Shared preparation only. Each preview suite retains its own assertions and
// uses a fresh application profile when selected on its own.
function createPreviewFixture({ main, evaluate, until, report }) {
  let installed = false;
  async function prepare(name) {
    report.checkpoint(`fixtures/${name}`);
    await evaluate(main, 'window.__spreadRebuildDiffList(); true');
    if (!installed) {
      await evaluate(main, `(() => {
        const original = window.drawTaikoSpread;
        window.drawTaikoSpread = (canvas, diffs, time, opts) => {
          window.__smokeWaveform = opts.waveform;
          window.__smokeOnset = opts.onset;
          window.__smokePreviewSpectrumEnabled = !!opts.spectrogram;
          if (opts.spectrogram && !opts.spectrogram.__smokeWrapped) {
            const view = opts.spectrogram.view;
            opts.spectrogram.view = (...args) => {
              const state = view(...args);
              window.__smokePreviewSpectrum = { status: state.status, tiles: state.tiles.length,
                overviewReady: !!state.overview,
                channel: state.channel, colorMap: state.colorMap, nyquist: state.nyquist,
                scale: state.scale, minDb: state.minDb, maxDb: state.maxDb };
              return state;
            };
            opts.spectrogram.__smokeWrapped = true;
          }
          return original(canvas, diffs, time, opts);
        };
        window.__smokeRestoreWaveDraw = () => { window.drawTaikoSpread = original; };
      })()`);
      installed = true;
    }
    // Reset transient playback through real controls. Keep startup preferences
    // untouched so the suites' default-value assertions still detect regressions.
    await evaluate(main, `document.getElementById('etb-tab-preview').click();
      document.getElementById('etb-sb-stop').click(); true`);
    await until(async () => await evaluate(main,
      `document.getElementById('etb-spread-canvas').__spreadGeom?.n === 1 &&
       window.__smokeWaveform?.status === 'ready'`), `${name} audio and drawing fixture`);
  }
  async function restore() {
    report.checkpoint('fixtures/preview-cleanup');
    await evaluate(main, `document.getElementById('etb-tab-main').click();
      window.__smokeRestoreWaveDraw(); window.__smokeRestoreSpec(); true`);
  }
  return { prepare, restore };
}

module.exports = { createPreviewFixture };
