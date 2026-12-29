# Userscript development

## Source changes

Follow the repository's [work rules](../../AGENTS.md). For an ordinary fix, edit
`userscripts/src/` or the relevant shared checker and its tests. Leave the
distributed userscript and `userscripts/src/header.txt` version unchanged unless
generation or a version change was explicitly requested for the current task.

Run source tests from the repository root:

```sh
npm run test:userscript
```

This covers the userscript fragments, import bridge, GDer evaluator, library
renderer, and generator behavior. The import unit tests use `assembleUserscript()`
to evaluate current sources in memory, independently of the distributed file.
Build/generator tests write only to temporary
fixtures, leaving tracked outputs unchanged. Use an individual test file for a
smaller change; see the [feature and test map](README.md#feature-and-test-map).
Report source-only changes as not yet reflected in the distributed userscript.

## Explicitly requested generation

When generation is requested, run:

```sh
npm run build:userscript
npm run check:userscript
```

Update `userscripts/src/header.txt` only when a version change is requested.
The app and userscript have separate versions. For workbook updates, follow
the [GDer generation workflow](gder-tags.md#requested-generation).

The build uses Node.js without additional dependencies. `userscripts/build.cjs` lists the
source files in execution order and combines them into one shared scope inside
an immediately invoked function. Add new fragments to that list as needed;
`userscripts/src/main.js` starts the script after its dependencies are initialized.

The default build and `check:userscript` use the distribution configuration, which
omits the experimental mapper tag highlighting implementation and includes a no-op
`mountMapperTagHighlights()` for the shared UI lifecycle. Tag checking, dialogs,
and genre/language setting indicators remain enabled. For in-memory tests, use
`assembleUserscript({ includeMapperTagHighlights: true })` to include highlights.
The source browser smoke test uses this option; distribution browser tests verify
that mapper tags retain their original appearance.

- `userscripts/src/header.txt`: userscript metadata, including the userscript version.
- `userscripts/src/common.js`: settings and language helpers.
- `userscripts/src/transfer.js`: expired transfer cleanup and the Web app DOM bridge.
- `userscripts/src/requests.js`: request queue and rate limiting.
- `userscripts/src/gderTags.js`: extracts host and guest identities from the page JSON.
- `checks/metadata/gderTagCheck.js`: shared library matching and required/optional Tag checks.
- `checks/metadata/data/genreLanguageTagRules.js`: website setting IDs, optional genre/language tags, and additional detectable language tags.
- `checks/metadata/genreLanguageTagCheck.js`: genre/language tag evaluation, independent of the DOM.
- `userscripts/src/ui/genreLanguageTags.js`: genre/language table rendered above GDer tags in the same dialog.
- `userscripts/src/faTags.js`: FA tag evaluation using the page JSON's `track_id`. Both `featured` and `artist` tokens identify the required tag; `fa` is optional when the badge is present. Without the badge, either FA tag must be removed.
- `userscripts/src/ui/faTags.js`: conditional FA table below GDer tags, with a manual verification note.
- `userscripts/src/ui/mapperTagHighlights.js`: mapper tag category definitions, phrase matching, colours and hover titles. Add categories to `MAPPER_TAG_CATEGORIES` with `id`, `tags`, Japanese/English `title`, `color`, and optional `hoverColor`. Phrases match adjacent complete tag words, ignoring case; longer phrases take priority, followed by definition order. The shared renderer preserves search links and restores original titles when highlighting is cleared.

  Category definitions are prepared once on first use and reused for the lifetime of that category list. Keep definitions fixed after initialization. Highlighting skips repeated classification when the heading, tag elements, text, search links and GDer report are unchanged. Replacement elements are decorated even if their text is identical. Genre/language setting colours also skip unchanged elements and links.

  Each entry in `tags` is a string: a single word or an adjacent phrase such as `"hip hop"`. Genre and language vocabularies are listed explicitly in this file for readability. They are maintained separately from the checker rules in `genreLanguageTagRules.js`; `video` is also highlighted as a genre tag independently.

  The `music-genre` category uses mint colours for music styles, instruments and vocal synthesis tags, with the localized title “音楽ジャンル” / “Music genre”. Multiword entries match consecutive words in order, including two-, three- and four-word phrases. Website genre tags retain their green colour and genre tooltip even inside a longer music phrase: `"electronic dance music"` has green `"electronic"` and mint `"dance music"`. This priority uses whole words, not substrings such as `"pop"` inside `"electropop"`; GDer colour priority still applies.

  GDer highlighting uses the current mapset check's required and optional field tokens, including unregistered and renamed user candidates. `GDER_TAG_HIGHLIGHT` defines the pink colours and localized host/guest username labels. Host and guest labels are deduplicated and shown in that order on separate lines. GDer colour takes priority over static categories; their labels are retained in the tooltip. Loading, fetch failure, tag changes and navigation clear outdated GDer highlights.
- `userscripts/src/ui/gderTags.js`: the combined circular status icon, table popup, and page lifecycle. All checks share one page fetch; mapper tag, genre/language and FA badge display changes trigger a refresh.

  Page observations compare tag text/links, genre/language settings, visible creator links, the FA badge and relevant page JSON fields before refreshing checks. Owner/user identities in page JSON are included; unrelated fields such as play counts are ignored. Unchanged JSON text reuses its previous signature. The page-wide observer remains available for navigation and replacement elements without rerunning tag classification for unrelated mutations.
- `checks/metadata/data/gderTagRules.js`: generated mapper rules embedded in the userscript.
- `docs/gderTagLibrary.html` and `docs/gderTagLibrary.en.html`: Japanese and English public tag libraries linked from the checker dialog; generated alongside the rules by `npm run generate:gder-tags`.
- `userscripts/src/ui/button.js`: beatmapset button and import action.
- `userscripts/src/main.js`: startup and page navigation handling.

`userscripts/modding-helper.user.js` is the generated installation file, tracked
in Git for the installation URL. Publish source changes to that file only through
the explicitly requested generation workflow above.

`check:userscript` checks for missing or outdated output without writing files.
`npm run test:artifacts` includes this check and the GDer output checks; `npm test`
and `npm run test:userscript` run source tests independently of output freshness.
A stale artifact is a failed freshness check, not a reason to regenerate without
authorization. Line endings may be LF or CRLF.

## Browser verification

For source UI changes, run the real-browser integration test without generating
the distributed userscript:

```sh
npm run test:userscript:browser
```

This launches headless Chrome against local fixture pages with mocked osu!
responses. It checks the dialog, tag colors, refresh and navigation behavior,
Japanese/English labels, and desktop/mobile layouts. It does not contact the live
osu! site or install a script into the user's browser profile.

`userscripts/build.cjs` exports `assembleUserscript()`, which reads current
fragments, combines them in the same order and scope as the distribution with the
selected highlighting option, validates JavaScript syntax, and returns the script
string. Importing the module or calling
this function does not write files. The browser test injects that string directly
through the browser debugger; no assembled `.user.js` is saved. Source mode works
with a missing or stale distributed file and is the default for direct invocation
of `tests/smoke/userscript-gder-smoke.cjs`.

Screenshots and a separate browser profile are written under
`electron/dist-verify/userscript-gder-source/run-*/`. Successful runs remove their
temporary profile and all generated files after the browser and test exit.
Failed runs retain these files and console diagnostics. The test uses the existing GDer
rule JS and library HTML; it does not regenerate Excel-derived outputs.
Section timings are printed to the console. On failure, a unique `report-*` directory
saves available screenshots, DOM and state with bounded capture waits;
see [screen-test reports](screen-test-reports.md).

To use Edge or a different Chrome installation:

```sh
npm run test:userscript:browser -- "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
```

To verify an existing distributed userscript explicitly:

```sh
node tests/smoke/userscript-gder-smoke.cjs --distributed
```

Distributed mode uses the same assertions, reads `modding-helper.user.js`, and
writes screenshots/profiles under `electron/dist-verify/userscript-gder-distributed/`.
It accepts an optional browser executable path after `--distributed`.
Neither mode generates the distribution or changes versions. These fixture checks
do not replace verification of Tampermonkey behavior on the live site.

For Web app/import integration, run `node tests/smoke/browser-smoke.cjs`.
