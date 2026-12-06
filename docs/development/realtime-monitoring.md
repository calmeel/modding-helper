# Real-time monitoring

The Windows Electron app includes its osu! stable monitoring source:

- `electron/osu/osuWatcher.js` starts/stops the reader, parses its output, loads
  beatmap metadata and calculates timing values for the renderer.
- `electron/osu/osuMemory.ps1` reads the beatmap path, playback time and game
  state using Windows process-memory APIs. Its embedded C# is compiled by
  Windows PowerShell's `Add-Type`.

The JavaScript module is required at startup. Its `start()` method checks that
the PowerShell file is readable before starting the reader. Missing files are
reported as errors. Packaged builds use `app.asar.unpacked` for the script,
as configured by `build.asarUnpack` in `package.json`.

Preview following is enabled in the editor and in test play entered from the
editor. The separate real-time information window can also update during normal
gameplay. Publishing the source does not change these behaviors.

## Related projects and references

These references describe different roles; they are not runtime dependencies
installed by this Electron app.

- [osu!taiko Mapping Helper](https://github.com/miyagish1m4/osutaiko-mapping-helper)
  is the reference application identified for the monitoring work. Its
  [MainForm.cs](https://github.com/miyagish1m4/osutaiko-mapping-helper/blob/HEAD/osu!taiko%20Mapping%20Helper/Views/MainForm.cs)
  uses `StructuredOsuMemoryReader` from OsuMemoryDataProvider. Its program code
  and image assets have separate terms, documented in
  [LICENSES.md](https://github.com/miyagish1m4/osutaiko-mapping-helper/blob/HEAD/LICENSES.md).
- [ProcessMemoryDataFinder / OsuMemoryDataProvider](https://github.com/Piotrekol/ProcessMemoryDataFinder)
  by Piotrekol is the memory-reading reference recorded in the existing
  PowerShell source comments. OsuMemoryDataProvider is part of that repository,
  whose [LICENSE](https://github.com/Piotrekol/ProcessMemoryDataFinder/blob/HEAD/LICENSE)
  contains GPLv3. Those historical references are retained here rather than
  replacing them with a claim that all of this implementation came from the
  reference application.
- [gosumemory](https://github.com/l3lackShark/gosumemory) and
  [tosu](https://github.com/tosuapp/tosu) were also named in the existing comments
  about playback-time and status memory patterns.

This list records references, not a determination of which portions are copied
or adapted. It does not replace any third-party copyright/license notices or
change the repository's GPL-3.0-only declaration.
See [third-party notices](../../THIRD_PARTY_NOTICES.md) for retained license
documents and the limits of the recorded provenance.

## Development and tests

Run `npm start` on Windows to run the desktop app with the reader. No external
OsuMemoryDataProvider/ProcessMemoryDataFinder installation is needed: this app
uses the checked-in JavaScript and PowerShell files.

- `npm test` includes `tests/electron/osuWatcher.test.cjs`, which loads the actual watcher
  source and simulates process stdout. It checks map/timing updates, editor and
  test-play detection, resend/clear behavior, stop/restart behavior, and missing
  reader files.
- `npm run test:electron` requires both monitoring files, loads the actual
  JavaScript module, and checks its exports before substituting its runtime
  methods. The test never starts the real memory reader. It also checks the
  unpacked PowerShell path when testing a packaged app.

Tests no longer intercept module resolution to let missing monitoring source
pass. Tests do not require a running osu! instance or access the user's game
process.
