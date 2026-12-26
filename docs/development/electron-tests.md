# Electron screen tests

Run the complete hidden-window smoke test from the repository root:

```sh
npm run test:electron
```

With no arguments, all eight suites run in their existing integration order.
`--suite all` explicitly selects the same complete check. For a localized fix,
select one suite or a comma-separated set:

```sh
npm run test:electron -- --suite preview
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
| `preview` | Canvas drawing, Default sounds, waveform/onset/spectrum rows, timestamp menu, seeking, preview settings and the desktop notepad controls |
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

Profiles, generated fixture data, and screenshots are under
`electron/dist-verify/smoke/<selected-suite-names>/`. Each invocation creates a
fresh profile. The test replaces clipboard, external-link/folder, file-dialog,
and game-watcher operations; it does not attach to a running osu! process or use
the regular app's settings. The final JSON lists selected and skipped suites.

## Editing the tests

- `tests/smoke/electron-smoke.cjs`: shared setup, fixtures, guarded feature checks
  and the final hidden-window/error checks. Keep full-run assertions when changing
  a feature's standalone setup.
- `tests/smoke/electron-suites.cjs`: suite names, descriptions and argument parsing.
- `tests/electron/smokeSuites.test.cjs`: selection/parser regression tests, runnable
  with `node --test tests/electron/smokeSuites.test.cjs` and included in `npm test`.

When changing suite boundaries or shared fixtures, verify the affected suites
individually and run `npm run test:electron` to check their integration. Ordinary
feature fixes can start with their related unit tests and selected screen suite;
see the [feature and test map](README.md#feature-and-test-map).

Packaged-app checks can continue to use `MODDING_HELPER_SMOKE_APP` with either
the complete or selected suite command. No installer build or userscript
generation is required to test source changes.
