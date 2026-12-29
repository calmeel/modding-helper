# Screen-test reports

The three main screen-test commands produce section timings and diagnostic reports:

```sh
npm run test:electron
node tests/smoke/browser-smoke.cjs
npm run test:userscript:browser
```

Electron feature selection and userscript source/distributed selection work as
described in [Electron screen tests](electron-tests.md) and
[userscript browser verification](userscripts.md#browser-verification).

## Section timings

Each section logs its start and its elapsed time when the next section begins
or the run finishes:

```text
[START] windows
[TIME] windows: 0.481s (completed)
```

Preparation sections such as `fixtures/native-file` are recorded separately.
Large preview checks have sub-sections for Canvas/audio, waveform/menu,
onset/spectrum, input, and settings/notepad. Browser checks distinguish HTTP and
local-file pages; userscript checks distinguish dialog, FA, settings/identity,
navigation/recovery, library pages and English UI.
The five preview sections can also be selected independently as described in
[Electron screen tests](electron-tests.md); `preview` and the complete command
still include every section. Audio/drawing preparation and cleanup are timed
separately from feature assertions.

`completed` means the section finished; the final run status determines whether
the whole test passed. A failed section is marked `failed`. Timings include the
assertions and waits in that section, with no timing thresholds used as pass/fail
criteria. They help identify where time is spent without assuming the source of
a slow run. The report's total duration also includes diagnostic capture time
on failure.

## Saved files

Each invocation creates its own `run-*` directory beneath its test output
directory in `electron/dist-verify/`. A supervising Node.js process waits for the test
process to exit before removing a successful run, including its temporary
profile, fixture data and screenshots. Timings and results remain in the console;
successful runs do not retain diagnostic files.

Invoke smoke-test scripts with `node`, including the Electron scripts (or use
`npm run test:electron`). The supervisor launches Electron for the actual test
and remains outside Chromium so it does not lock the files it needs to remove.

Failed runs retain their `run-*` directory. `process.json` records the exit code,
signal or launch error and the final 64 KiB of console output, including failures
that occur before the reporter starts. A later successful run leaves these files
intact. The reporter saves additional diagnostics in a `report-*` subdirectory
of the failed run. The console prints the retained paths.

- `failure.json` on failure: the original error/stack/cause, failed section,
  timings, runtime errors or loading events, and capture results.
- `<target>.png`: the failing page, or each available Electron window.
- `<target>.html`: the page/window DOM at failure.

Capture results in `failure.json` include URL, language, viewport, readiness,
visibility/focus, loaded difficulty filenames, settings, dialogs and status text.
Userscript fixtures also record mocked request URLs. No full beatmap/audio data
is included in the JSON state.

The original failure is saved before attempting renderer capture. State and image
capture run independently, each with a two-second limit. A destroyed, unresponsive
or unavailable page may have no image/DOM; the capture's `errors` explain why.
Capture failures do not replace the original test failure or change it into a
pass. Existing 90/120-second run limits remain in place, followed by bounded
diagnostic capture; browser cleanup is also bounded. Ordinary test failures and
run timeouts use the same recording path.

Reports come from isolated test profiles and fixture pages. Electron windows
remain hidden, and source userscript checks continue to assemble only in memory.
The audio and text-table scripts use the same run cleanup and process log;
they do not use this reporter. The navigation test also captures the failing page.

## Checking failure capture

For a deliberate diagnostic check, set `MODDING_HELPER_SMOKE_FAIL_AT` to an exact
section name shown in a normal run. The selected test must reach that section.
For example, in PowerShell:

```powershell
$savedFailAt = $env:MODDING_HELPER_SMOKE_FAIL_AT
try {
  $env:MODDING_HELPER_SMOKE_FAIL_AT = 'windows'
  npm run test:electron -- --suite windows
} finally {
  $env:MODDING_HELPER_SMOKE_FAIL_AT = $savedFailAt
}
```

This intentionally exits with a failure and saves diagnostics without changing
application sources. Leave the variable unset for ordinary verification.
The shared reporting implementation is `tests/helpers/smokeReport.cjs`; its regression tests
cover timings, original-error preservation, partial captures, capture timeouts,
and repeated failure requests. `tests/helpers/smokeRun.cjs` supervises process
exit and cleanup; its tests verify success cleanup, failure retention and crashes.
