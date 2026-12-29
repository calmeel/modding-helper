const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { withTimeout } = require('./wait.cjs');

// Evaluate only against isolated smoke-test pages. Keep beatmap/audio contents
// out of the JSON summary; the separate HTML snapshot records the visible DOM.
const snapshotExpression = `(() => ({
  url: location.href, title: document.title, language: document.documentElement.lang,
  readyState: document.readyState, visibility: document.visibilityState,
  focused: document.hasFocus(), activeElement: document.activeElement?.id,
  viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
  loadedFiles: window.__loadedDiffs?.map(diff => diff.fileName) ?? null,
  requests: window.__requests,
  controls: [...document.querySelectorAll('input[id], select[id]')].map(el => ({
    id: el.id, value: el.value, checked: el.checked, disabled: el.disabled
  })),
  dialogs: [...document.querySelectorAll('dialog')].map(el => ({ id: el.id, open: el.open })),
  status: [...document.querySelectorAll('[role="status"], [aria-busy], #osuSourceStatus, #spectrogramStatus')]
    .map(el => ({ id: el.id, text: el.textContent?.slice(0, 1000), busy: el.getAttribute('aria-busy') })),
  html: document.documentElement.outerHTML
}))()`;

function describeError(error, depth = 0) {
  return { name: error?.name || 'Error', message: error?.message || String(error),
    stack: error?.stack, cause: error?.cause && depth < 3 ? describeError(error.cause, depth + 1) : undefined };
}

function createSmokeReport({ output, name, metadata = {}, captureTimeoutMs = 2000,
  now = () => performance.now(), log = console.log,
  failAt = process.env.MODDING_HELPER_SMOKE_FAIL_AT }) {
  fs.mkdirSync(output, { recursive: true });
  const directory = fs.mkdtempSync(path.join(output, 'report-'));
  const started = now();
  const report = { name, startedAt: new Date().toISOString(), metadata, timings: [], captures: [] };
  let active;
  let terminal = false;
  let failure;

  function close(status) {
    if (!active) return;
    const entry = { section: active.name, durationMs: Math.round((now() - active.started) * 1000) / 1000, status };
    report.timings.push(entry);
    log(`[TIME] ${entry.section}: ${(entry.durationMs / 1000).toFixed(3)}s (${status})`);
    active = null;
  }
  function checkpoint(section) {
    if (terminal) throw new Error('Smoke report already finished');
    close('completed');
    active = { name: section, started: now() };
    log(`[START] ${section}`);
    // Opt-in hook for validating the real failure/capture path without editing sources.
    if (failAt === section) throw new Error(`Injected smoke failure at ${section}`);
  }
  function write(file) {
    report.durationMs = Math.round((now() - started) * 1000) / 1000;
    fs.writeFileSync(path.join(directory, file), JSON.stringify(report, null, 2));
  }
  function finish() {
    if (terminal) return;
    terminal = true;
    close('completed');
    report.status = 'passed';
    report.durationMs = Math.round((now() - started) * 1000) / 1000;
    log(`Smoke test passed: ${(report.durationMs / 1000).toFixed(3)}s`);
    return report;
  }
  function saveFailure(error, { targets = [], details = {} } = {}) {
    if (failure) return failure;
    terminal = true;
    report.failedSection = active?.name || 'setup';
    close('failed');
    report.status = 'failed';
    report.error = describeError(error);
    report.details = details;
    // Preserve the original failure before attempting any renderer operations.
    try { write('failure.json'); } catch (writeError) { console.error('Could not write smoke failure:', writeError); }
    failure = (async () => {
      await Promise.all(targets.map(async (target, index) => {
        const id = `${index}-${String(target.id).replace(/[^a-z0-9_-]/gi, '_').slice(0, 60)}`;
        const capture = { id, errors: [] };
        report.captures.push(capture);
        await Promise.all([
          (async () => {
            try {
              const { html, ...state } = await withTimeout(target.snapshot, captureTimeoutMs, `snapshot ${id}`);
              capture.state = state;
              if (typeof html === 'string') {
                capture.html = `${id}.html`;
                fs.writeFileSync(path.join(directory, capture.html), html);
              }
            } catch (captureError) { capture.errors.push(describeError(captureError)); }
          })(),
          (async () => {
            try {
              const png = await withTimeout(target.screenshot, captureTimeoutMs, `screenshot ${id}`);
              capture.screenshot = `${id}.png`;
              fs.writeFileSync(path.join(directory, capture.screenshot), png);
            } catch (captureError) { capture.errors.push(describeError(captureError)); }
          })(),
        ]);
      }));
      try { write('failure.json'); } catch (writeError) { console.error('Could not update smoke failure:', writeError); }
      log(`Smoke failure artifacts: ${path.join(directory, 'failure.json')}`);
      return report;
    })();
    return failure;
  }
  return { checkpoint, finish, saveFailure, directory };
}

module.exports = { createSmokeReport, snapshotExpression };
