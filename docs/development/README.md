# Development guide

Read the repository [work rules](../../AGENTS.md) before changing files. Commands
below run from the repository root with the Node.js version in `.node-version`.
Install dependencies with `npm ci` when needed.

## Choose the verification scope

| Task | Verification |
|---|---|
| Localized source fix | Start with the related test files in the map below: `node --test path/to/file.test.cjs` |
| Userscript or related GDer source changes | `npm run test:userscript` |
| Shared code or changes spanning several features | `npm test` |
| Explicitly requested userscript/GDer generation or output-consistency audit | `npm run test:artifacts`, or the individual `check:userscript` / `check:gder-tags` commands |
| Web layout, startup, or browser integration | `node tests/smoke/browser-smoke.cjs` |
| Electron feature UI/integration | `npm run test:electron -- --suite name`; see [suite selection](electron-tests.md) |
| Complete Electron screen integration | `npm run test:electron` |
| Latest userscript source UI integration | `npm run test:userscript:browser` (assembles in memory) |
| Existing distributed userscript UI integration | `node tests/smoke/userscript-gder-smoke.cjs --distributed` |

`npm test` selects `tests/**/*.test.cjs`. Generator behavior tests use temporary
fixtures; they do not rewrite tracked outputs. `npm run test:artifacts` explicitly
selects `tests/artifacts/*.check.cjs` to check tracked userscript and GDer output
freshness without writing. These checks remain strict: missing or stale output
fails the artifact command even when source tests pass.

For ordinary source changes, leave the distributed userscript and versions
unchanged and report that the distribution has not been updated. Generate only
within the scope explicitly requested for the current task. See
[userscript development](userscripts.md) and [GDer tag data](gder-tags.md) for the
separate source and generation workflows.

Select further tests based on shared dependencies and changed behavior. A check
logic change usually starts with unit tests; DOM, CSS, load-order, or IPC changes
can also require real-browser or Electron smoke tests. Smoke tests create isolated
profiles, fixtures, and screenshots under `electron/dist-verify/`.
The three main screen tests display section timings and save screenshots, DOM,
and state when they fail. See [screen-test reports](screen-test-reports.md) for
report paths, capture limits, and deliberate failure checks.
Electron suites can be selected individually or together; `npm run test:electron
-- --list` lists their names. All suites run when no selection is supplied.
The userscript smoke test defaults to current sources assembled in memory using
the distribution assembly with experimental mapper tag highlights enabled.
The distribution build excludes those highlights. The test injects the script into local
fixture pages without writing a `.user.js` file or changing versions.
`--distributed` explicitly selects the existing distributed file instead. See
[browser verification](userscripts.md#browser-verification) for browser selection,
screenshots, and the scope of these checks.

The Web app uses scripts directly, and Electron loads its injection sources at
startup. Use `npm start` for desktop development. `npm run build` creates a Windows
installer and is appropriate for packaging changes or installer verification.

## Feature and test map

Paths below are relative to the repository root. Test lists are starting points,
not an assertion that every behavior in a feature has a dedicated unit test.
In test columns, filenames after a directory prefix belong to that directory.

| Feature | Main edit locations | Related source tests |
|---|---|---|
| `.osu` / `.osz` loading and session state | `app/parsers/osuParser.js`, `app/files/fileLoader.js`, `app/files/oszZipLoader.js`, `app/files/fileSessionController.js`, `app/files/mapMetadata.js`; local desktop reads: `electron/osu/readMapset.js` | `tests/files/`: `fileSessionController.test.cjs`, `readMapset.test.cjs`, `analysisExclusion.test.cjs`; parser changes also affect `tests/checks/*.test.cjs` |
| Website-to-app import | `userscripts/src/transfer.js`, `requests.js`, `ui/button.js`, `main.js`; `app/files/websiteImport.js` | `tests/files/websiteImport.test.cjs`; browser smoke for the transfer integration |
| Tag checking and result tables in the app | `checks/metadata/tagCheck.js`, `data/tagRules.js`; `app/formatters/metadata/tags.js` | `tests/checks/`: `tagConsistency.test.cjs`, `tagSpellingSuggestions.test.cjs`, `tagMetadataSuggestions.test.cjs`, `tagIssueGrouping.test.cjs` |
| Artist/title/source and metadata grouping | `checks/metadata/artistCheck.js`, `titleCheck.js`, `sourceCheck.js`, `metadataSymbolCheck.js`, `data/sourceRules.js`; `app/formatters/metadata/artistTitle.js`, `source.js` | `tests/checks/`: `sourceCheck.test.cjs`, `metadataConsistencyGroups.test.cjs`, `metadataIssueGrouping.test.cjs` |
| Content permission | `checks/metadata/contentPermissionCheck.js`, `data/contentPermissionRules.js`; `app/formatters/metadata/contentPermission.js`; `docs/contentPermissionNavigation.js`, `.css` | `tests/checks/`: `contentPermission.test.cjs`, `contentPermissionDescriptions.test.cjs`; `node tests/smoke/content-permission-navigation-smoke.cjs` for navigation/layout |
| Timing, SV, notes, and volume checks | `checks/common/snapTiming.js`, `checks/notes/`, `checks/sv/`, `checks/volume/`; matching `app/formatters/` subdirectory | `tests/checks/`: `snapTiming.test.cjs`, `doubleSv.test.cjs`, `volumeCompare.test.cjs`; expand to other check tests for shared timing/parser changes |
| Kiai checks | `checks/kiai/`; `app/formatters/kiai/` | `tests/checks/`: `kiaiOpenEnd.test.cjs`, `kiaiCompareSummary.test.cjs`, `snapTiming.test.cjs` |
| Spread/density/scroll checks | `checks/spread/`; `app/formatters/spread/`; `app/issues/spread.js` | `tests/ui/diffOrder.test.cjs`; `tests/charts/spreadDensityChart.test.cjs` for density chart behavior; browser/Electron smoke for other graph and layout behavior |
| Chart drawing and interaction | `app/charts/`; each chart's state, drawing, and tooltip/input files | `tests/charts/*.test.cjs`; browser/Electron smoke for actual canvas/layout integration |
| Result rendering, settings, and shared styling | `app/ui/resultRenderer.js`, `renderers.js`, `setup.js`; `app/issues/tabs.js`; `index.html`, `app/main.css`, `app/styles/` | `tests/checks/`: `resultValueStates.test.cjs`, `noIssueGrouping.test.cjs`, `detailColumnAlignment.test.cjs`, `tableColumnWidths.test.cjs`, `textWidth.test.cjs`; browser/Electron smoke |
| Language and update history | `app/i18n.js`, `app/ui/languageController.js`, `updateHistory.js`; labels in `index.html` and desktop components | `tests/ui/`: `languageController.test.cjs`, `updateHistory.test.cjs`; affected feature tests for translated results |
| Diff order, exclusion, and desktop display modes | `app/ui/setup.js`, `app/files/fileSessionController.js`; `electron/inject/diffOrderCard.js`, `displayModes.js`; `electron/services/diffOrderPreferences.js` | `tests/ui/`: `diffOrder.test.cjs`, `displayModes.test.cjs`; `tests/files/analysisExclusion.test.cjs`; `tests/electron/`: `diffOrderCard.test.cjs`, `diffOrderPreferences.test.cjs` |
| Desktop preview, timing grid, selection, and playback | `electron/inject/preview*.js`, `playheadController.js`; `app/electron/taikoNotes.js`, `taikoTiming.js`, `taikoProgress.js`, `taikoSpreadView.js` | Matching `tests/preview/preview*.test.cjs`, `playheadController.test.cjs`; select `preview-canvas`, `preview-waveform`, `preview-analysis`, `preview-input`, or `preview-settings`; `preview` runs all five |
| Standalone notepad | `electron/inject/notepadController.js` | `npm run test:electron -- --suite notepad`; `preview-settings` checks the desktop notepad controls |
| Preview sound, waveform, onset, and spectrogram | `electron/inject/previewAudio.js`, `previewHitSounds.js`, `previewWaveform.js`, `previewOnset.js`, `previewSpectrogram.js`, `spectrogram*.js`, `skinSoundSettings.js`; `app/electron/taikoAudio.js`, `spectrogram.js`; `electron/services/spectrogramAudio.js`, `sounds.js` | `tests/preview/`: `taikoAudio.test.cjs`, `fft.test.cjs`, `spectrogram.test.cjs`, `previewCore.test.cjs`, `previewHitSounds.test.cjs`, `previewWaveform.test.cjs`, `previewOnset.test.cjs`, `previewSpectrogram.test.cjs`; `tests/electron/`: `spectrogramAudio.test.cjs`, `skinSounds.test.cjs`; screen suites: `preview`, `spectrogram`, `skins` |
| osu! monitoring and Songs search | `electron/osu/osuWatcher.js`, `osuMemory.ps1`, `mapsetWatcher.js`; `app/electron/osuSourceController.js`; `electron/services/songs*.js`; `electron/inject/songsSearch.js`, `.css` | `tests/electron/`: `osuWatcher.test.cjs`, `mapsetWatcher.test.cjs`, `osuSourceProgress.test.cjs`, `songsIndex.test.cjs`; screen suites: `sources`, `songs`; [monitoring details](realtime-monitoring.md) |
| Electron windows, injection, and IPC | `electron/main.js`, `preload.js`, `inject/bundle.js`, `inject/layout.js`, `inject/ui.js`; `electron/windows/`, `electron/services/windowLinks.js` | `tests/electron/`: `electronSecurity.test.cjs`, `popoutLifecycle.test.cjs`; `npm run test:electron -- --suite windows` |
| Electron auto-update and progress | `electron/services/updater.js`, `electron/inject/titlebar.js`, `base.css`; labels in `app/i18n.js` | `tests/electron/updater.test.cjs`; screen suite: `startup` |
| Userscript GDer identities and evaluation | `userscripts/src/gderTags.js`; `checks/metadata/gderTagCheck.js` | `tests/userscripts/gderTags.test.cjs`, `tests/checks/gderTagCheck.test.cjs` |
| Userscript genre/language, FA, dialog, and highlights | `checks/metadata/genreLanguageTagCheck.js`, `data/genreLanguageTagRules.js`; `userscripts/src/faTags.js`, `src/ui/` | `tests/userscripts/`: `genreLanguageSettings.test.cjs`, `genreLanguageTags.test.cjs`, `faTags.test.cjs`, `tagButtonStatus.test.cjs`, `mapperTagHighlights.test.cjs`; `npm run test:userscript:browser` for source UI integration |
| GDer workbook parsing and generated library layout | `checks/metadata/data/generate-gder-tag-rules.cjs`, `render-gder-tag-library.cjs`; `GDer_tag.xlsx` only for requested data changes | `tests/checks/`: `gderTagRules.test.cjs`, `gderTagLibrary.test.cjs`; use `check:gder-tags` for tracked-output freshness |
| Userscript assembly | `userscripts/build.cjs` exports `assembleUserscript()` for builds and source browser tests; `userscripts/src/`; `header.txt` version only when requested | `tests/userscripts/build.test.cjs` uses temporary fixtures; `tests/smoke/userscript-gder-smoke.cjs` runs source/distributed UI checks; use `check:userscript` for tracked-output freshness |
| Dependency notices and packaging | `package.json`, `third-party-licenses/scripts/`, `third-party/ffmpeg/` | `tests/licenses/thirdPartyNotices.test.cjs`; `npm run licenses:check`, `npm run ffmpeg:check`; [licensing workflow](licensing.md) |

For a check's visible result, follow its evaluator in `checks/`, formatter in
`app/formatters/`, renderer in `app/ui/renderers.js`, and wiring in
`app/ui/resultRenderer.js` / `app/main.js`. Inspect `app/i18n.js` when labels change.
Keep script order in `index.html` and `electron/inject/bundle.js` when adding
dependencies; see [architecture](ARCHITECTURE.md).

Start searches in the relevant source/test directories. Generated files such as
`userscripts/modding-helper.user.js`, `checks/metadata/data/gderTagRules.js`, and
`docs/gderTagLibrary*.html` are useful for output audits, but their implementation
changes belong in the source/generator files listed above.

## Shared unit-test helpers

- `tests/helpers/loadScripts.cjs`: `loadScripts(scope, files)` executes one script
  or an ordered array of repository-relative scripts in a caller-owned VM context.
  Keep the dependency list and globals in the individual test. It does not create
  contexts, inject browser mocks, cache runtimes, or write files. Script filenames
  are included in error stacks.
- `tests/helpers/chartCanvas.cjs`: `createChartCanvas(methods)` creates a fresh
  minimal Canvas/context and 600-by-400 wrapper for the volume, density, and offset
  waveform chart unit tests. Each test supplies its own drawing-recording methods,
  tooltip, result data, and chart state. This helper is not a browser/Canvas emulator.

The loader is used by the two tag consistency/grouping tests, the three chart
tests above, and the waveform/note-info/spectrogram preview tests. Keep specialized
DOM, audio and Electron setups local unless they have the same requirements.
Run `npm test` when changing these helpers to check all source-test consumers.

## Detailed guides

- [Architecture and script loading](ARCHITECTURE.md)
- [Electron screen test suites](electron-tests.md)
- [Screen-test timing and failure reports](screen-test-reports.md)
- [Userscript development](userscripts.md)
- [GDer tag data](gder-tags.md)
- [Real-time osu! monitoring](realtime-monitoring.md)
- [Spectrogram processing](spectrogram.md)
- [Skin hit sounds](skin-hit-sounds.md)
- [Licensing](licensing.md)
