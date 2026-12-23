# Userscript development

Edit the files in `userscripts/src/`, then run these commands from the repository root:

```sh
npm run build:userscript
npm run check:userscript
node --test tests/files/websiteImport.test.cjs "tests/userscripts/*.test.cjs"
```

The build uses Node.js without additional dependencies. `userscripts/build.cjs` lists the
source files in execution order and combines them into one shared scope inside
an immediately invoked function. Add new fragments to that list as needed;
`userscripts/src/main.js` starts the script after its dependencies are initialized.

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

`userscripts/modding-helper.user.js` is the generated installation file. Keep it in Git
alongside source changes so the installation URL serves the current build.
Edit its version in `userscripts/src/header.txt`; the app and userscript have separate
versions. `check:userscript` checks for missing or outdated output without
writing files, and `npm test` includes this check. Line endings may be LF or CRLF.

For the existing real-browser integration checks, run:

```sh
node tests/smoke/browser-smoke.cjs
node tests/smoke/userscript-gder-smoke.cjs
```

This uses Chrome by default; an absolute Chrome or Edge executable path can be
passed as its first argument.
