# Electron screen tests

Run the complete hidden-window smoke test from the repository root:

```sh
npm run test:electron
```

With no arguments, all eight main suites run in their existing integration order.
`--suite all` explicitly selects the same complete check. For a localized fix,
select one suite or a comma-separated set:

```sh
npm run test:electron -- --suite preview
npm run test:electron -- --suite preview-input
npm run test:electron -- --suite preview-settings
npm run test:electron -- --suite preview-waveform,preview-analysis
npm run test:electron -- --suite songs
npm run test:electron -- --suite preview,spectrogram
npm run test:electron -- --list
```

Repeated selections such as `--suite preview --suite songs` are also supported.
Names are deduplicated and run in the integration order, regardless of argument
order. Unknown names, empty selections, and unsupported arguments fail; they do
not silently pass or fall back to the complete check. `--list` prints the available
suites and exits before creating a profile or loading the application.

| Suite | Checks |
|---|---|
| `startup` | Native file paths, clipboard IPC, desktop tools and fonts across language switches |
| `skins` | Skin folder dialog, partial/missing skin fallback, cancellation, recovery and clearing |
| `preview` | All five preview suites below, in their existing integration order |
| `preview-canvas` | Canvas drawing, NC markers, spinners, note information and Default sounds |
| `preview-waveform` | Waveform display, Test mode, timestamp menu and copying |
| `preview-analysis` | Onset/spectrum rows, channel/palette sharing, harmonic fixture and Test mode |
| `preview-input` | Snap controls, wheel, dragging and seeking in stable/lazer modes |
| `preview-settings` | Preview settings, Diff/lane visibility and scrolling, desktop notepad controls |
| `spectrogram` | Audio calibration, channels, resize debounce, high DPI, cancellation and FFmpeg MP3/Vorbis IPC |
| `windows` | Window controls, external/manual links, osu! timestamp handoff, timing/chart popouts, exclusion synchronization and escaped metadata |
| `sources` | Multiple-audio policy, source changes, saved preview/notepad/skin settings and reload without animation frames |
| `songs` | Taiko-only index, Unicode search, selection, compact/wide layouts, folder action, live updates, detached-chart synchronization and file fallback |
| `notepad` | Browser-style file loading/exclusion and standalone notepad timestamps, colors, order, scrolling and judgement-line positions |

Every invocation also verifies shared startup/sandbox behavior, renderer errors,
and that all windows stay hidden. Selected suites prepare their own required
fixtures without running unrelated feature assertions. For example, `preview`
initializes the shared audio/channel selector; `sources` sets saved preferences
through the real controls; `songs` prepares a test osu! folder and detached chart.
The complete run also retains the cross-feature sequence, including persisting
settings changed by the preview tests through a reload.

Each preview part works on its own. Audio-dependent parts prepare their own
calibrated audio, shared channel selector, drawing observers and stopped playback.
They do not run earlier parts' assertions as setup. Startup preferences remain
untouched so default-value assertions can detect incorrect defaults.
Preparation and cleanup have separate timing entries. `preview-canvas` does not
prepare the audio-analysis fixture.

`preview` covers all five parts; selecting it together with a part does not run
that part twice. Likewise, `all` includes the complete preview once. The report's
`metadata.previewSuites` records the parts actually selected through either path.
When `sources` follows `preview-settings`, reload checks use the settings changed
by those assertions. With other preview parts, source checks prepare the required
saved values through the real controls.

Profiles, generated fixture data, and screenshots are under
`electron/dist-verify/smoke/<selected-suite-names>/run-*/`. Each invocation creates a
fresh profile and removes its run directory after a successful exit. Failed runs
retain their profile and diagnostics. The test replaces clipboard, external-link/folder, file-dialog,
and game-watcher operations; it does not attach to a running osu! process or use
the regular app's settings. The final JSON lists selected and skipped suites.
Section timings are printed during execution. Failure reports are saved
in a unique `report-*` subdirectory and include available window
screenshots, DOM and state. See [screen-test reports](screen-test-reports.md).

## Editing the tests

- `tests/smoke/electron-smoke.cjs`: shared setup, fixtures, guarded feature checks
  and the final hidden-window/error checks. Keep full-run assertions when changing
  a feature's standalone setup.
- `tests/smoke/electron-suites.cjs`: suite names, descriptions and argument parsing.
- `tests/smoke/electron-preview-fixture.cjs`: shared audio-preview drawing observers,
  playback preparation and restoration; feature assertions stay in the main runner.
- `tests/electron/smokeSuites.test.cjs`: selection/parser regression tests, runnable
  with `node --test tests/electron/smokeSuites.test.cjs` and included in `npm test`.

When changing suite boundaries or shared fixtures, verify the affected suites
individually and run `npm run test:electron` to check their integration. Ordinary
feature fixes can start with their related unit tests and selected screen suite;
see the [feature and test map](README.md#feature-and-test-map).

Packaged-app checks can continue to use `MODDING_HELPER_SMOKE_APP` with either
the complete or selected suite command. No installer build or userscript
generation is required to test source changes.

## Preview measurement sample

On 2026-12-26 (UTC), the following commands passed when run sequentially on
Windows with Electron 45.8.2 / Node.js 24.24.0. Each row is one invocation with a
fresh profile. Total time is the report's `durationMs`, including shared setup and
cleanup, and excludes the npm/Electron launcher before report initialization.
Preview section time sums only the `preview/` timing entries.

| Selection (`--suite`) | Total seconds | Preview section seconds |
|---|---:|---:|
| `preview-canvas` | 1.1 | 0.2 |
| `preview-waveform` | 8.9 | 6.0 |
| `preview-analysis` | 24.9 | 22.1 |
| `preview-input` | 20.8 | 18.0 |
| `preview-settings` | 22.0 | 19.2 |
| `preview` | 66.2 | 63.5 |
| No selection: complete `npm run test:electron` | 78.4 | 63.4 |

For example, a settings-only screen check took 22.0 seconds compared with
66.2 seconds for the complete preview check in this sample. Individual totals
are not additive: a combined run shares audio preparation and caches. Timing
also includes drawing waits and screenshots and varies between runs; this is
a measurement sample, not a pass/fail performance threshold. All existing
assertions remain in the complete run.

To repeat the comparison, run each of the five part commands, then `--suite
preview`, then the complete command, without running other screen tests in
parallel. Keep the fresh-profile reports and compare their total and section
times. See [screen-test reports](screen-test-reports.md) for saved report paths.
