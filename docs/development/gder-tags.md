# GDer tag rule data

The generator is `checks/metadata/data/generate-gder-tag-rules.cjs`, located
alongside the workbook and generated JavaScript data.

## Source changes

Follow the repository's [work rules](../../AGENTS.md). Change the workbook or
evaluation rules only when the task requests those changes. For generator,
checker, or library-page fixes, edit the relevant source and tests; the library
HTML files are generated outputs and must not be edited directly.

```sh
node --test tests/checks/gderTagRules.test.cjs tests/checks/gderTagLibrary.test.cjs tests/checks/gderTagCheck.test.cjs
```

These tests exercise generation in temporary output directories and do not check
the freshness of tracked outputs. Do not regenerate outputs solely to make a
source test pass. See the [feature and test map](README.md#feature-and-test-map)
and [userscript source workflow](userscripts.md#source-changes).

## Requested generation

When asked to reflect an updated `checks/metadata/data/GDer_tag.xlsx` in the
userscript, run the complete sequence from the repository root:

```sh
npm run generate:gder-tags
npm run build:userscript
npm run check:gder-tags
npm run check:userscript
```

Install development dependencies with `npm ci` first. The generator uses
`read-excel-file` in Node.js; Excel and Python are not required. It reads the
workbook without modifying it. The generated data outputs are
`checks/metadata/data/gderTagRules.js`, `docs/gderTagLibrary.html`, and
`docs/gderTagLibrary.en.html`.
`generate:gder-tags` produces all three files from the same validated workbook data.
`check:gder-tags` does not write files and reports either missing or outdated output.
`npm run test:artifacts` also checks output freshness without writing files.
`npm test` runs source and generator-behavior tests independently of freshness.
Report the user count, generated files, and verification results in chat.

If the request limits generation to data/library outputs, run only
`npm run generate:gder-tags` and `npm run check:gder-tags`; leave the distributed
userscript and versions unchanged. Generation permission applies to the current
task only. Report when the distributed userscript has not been updated.

## Public library page

`checks/metadata/data/render-gder-tag-library.cjs` renders the validated rules as
`docs/gderTagLibrary.html` and its English counterpart `docs/gderTagLibrary.en.html`.
Edit the renderer and its tests to change the pages; regenerate the pages when
generation is requested.
The static page lists all registered users in workbook order with profile links
and a combined Tags column containing guest-only and shared required/optional tags.
Tags are lowercase chips separated at ASCII spaces, with duplicate tags listed once.
Usernames retain their spelling. Empty fields remain blank. Administrative notes and difficulty prefixes are
not published. Excel-derived text is HTML-escaped, including search attributes.

The page uses the dark styling of `docs/tagChecklist.html`. A client-side search
filters usernames without case sensitivity. All
records are readable without JavaScript, and wide tables scroll on small screens.
The userscript dialog links to the published page at
`https://calmeel.github.io/modding-helper/docs/gderTagLibrary.html` for Japanese
and `https://calmeel.github.io/modding-helper/docs/gderTagLibrary.en.html` for English.

## Workbook format

Only the `GDer` sheet is used. The first row must contain these exact column
names, each once; their order may change:

| Column | Generated field | Meaning |
|---|---|---|
| `username` | `username` | Registered username, preserving case and spelling |
| `link` | `userId` | Numeric ID extracted from the profile URL |
| `Diff name prefix` | `diffNamePrefixes` | Alternative difficulty name prefixes |
| `Tags (must add when gd)` | `guestOnly.required` | All listed tags required for a guest |
| `Tags (can add when gd)` | `guestOnly.optional` | Individually optional guest tag candidates |
| `Tags (must add when host / gd)` | `hostOrGuest.required` | All listed tags required for either role |
| `Tags (can add when host / gd)` | `hostOrGuest.optional` | Individually optional candidates for either role |

Other sheets and columns, including `Reference`, `maybe`, and `Tags (should delete)`,
are ignored. `Reference` stores supporting links for maintainers; its contents
are not included in the generated JavaScript or userscript.
Empty tag/prefix cells are allowed. Fully empty rows are skipped.
Rows with an empty username or an invalid profile URL fail with a cell location.
Profile URLs can include a mode suffix, such as `/taiko`; only the user ID is
stored. Keep names and tags as Text cells to preserve leading zeros. Plain
integer cells are also accepted and converted to strings.

Multiple prefixes can be separated by spaces, with each prefix ending in `'s`
or an apostrophe (for example, `Chromoxx'`). Names containing spaces remain intact:
`Asagi's cdh's Asagi Mutsuki's` becomes three prefixes. Prefix case is preserved; duplicate prefixes differing
only by case are collapsed. An empty cell becomes an empty array.

Exact duplicate user records produce a warning and are included once. Conflicting
records for the same user ID stop generation before the output is written.

## Generated JavaScript

The file declares `GDER_TAG_RULES`, an array usable as a classic browser script
or as source included in the userscript bundle. It has no runtime dependency on
an Excel reader. Records follow workbook row order, with no generated timestamps.

Each generated tag field contains:

- `text`: the original cell spelling and internal spaces, with outer whitespace
  trimmed, for display.
- `tags`: lowercase, unique tokens split on whitespace, for presence comparisons.

For example, `][ -gh- ][` retains its original display text and produces the
comparison tokens `][` and `-gh-`. Checking whether those tokens are present
requires only one occurrence of `][`.
Do not infer tag counts or order from the display text.

Guests use both `guestOnly` and `hostOrGuest`; hosts use `hostOrGuest`.
Each required token must be present. Optional tokens are independent candidates;
missing candidates are intended to contribute to the yellow warning status in
the checker. Compare against lowercased input tags, without changing `i` to `l`
or treating spaces and underscores as equivalent. Explicit workbook rules such
as `G G G G G` → `g_g_g_g_g` are preserved.

This data generation command does not build or activate the checker UI.

## Userscript integration

The userscript embeds `gderTagRules.js` at build time. Updating data outputs alone
does not update the installable script. Use the [requested generation](#requested-generation)
workflow when the current task also authorizes userscript generation.

The GDer Tag check runs on osu! beatmapset pages and reads a fresh HTML snapshot
using the existing request queue. It checks the published mapper Tags against
the host and difficulty owners across all modes. Ownership is taken from the
page JSON, without API calls or difficulty-prefix guesses. Both the user ID and
username must match the registered pair to use library-specific rules.
`userscripts/src/gderTags.js` extracts identities; `checks/metadata/gderTagCheck.js`
evaluates those identities and Tags without DOM, network, or userscript dependencies.
The shared evaluator displays tag candidates in lowercase; username spelling is
preserved, and library identity matching remains case-sensitive.

For unregistered users or mismatched registered names, a single available name
associated with a valid user ID enables fallback checks. Guests require their
observed name. If any space-delimited part of a name is one character long,
including punctuation such as `-`, both hosts and guests instead require the
whole name with every ASCII space replaced by `_`. For example, `- sensei -`
requires `-_sensei_-` and `-[M o c h a]-` requires `-[m_o_c_h_a]-`.
Other names containing spaces offer the underscored form as an optional candidate.
These fallback checks do not apply library-specific rules. Missing or conflicting
names and unavailable IDs require manual verification without automatic candidates.
Former usernames and other optional Tags require manual verification in fallback
results; missing required Tags still take priority over the manual warning.

The status icon is a custom circular SVG beside the Mapper tags heading:
green/check for complete Tags, red/cross for missing required Tags, and
yellow/exclamation for missing optional Tags or manual verification. Red takes
priority. Clicking opens an in-page dialog with Role, Username, Required,
and Optional columns. Each role label spans its mapper rows. It preserves internal spaces and repeated tokens,
with white for present Tags, red for missing required Tags, and yellow for
missing optional Tags. Each user ID is listed once, with a profile link.
The retry button appears only after a failed check; the top-right
cross, Escape, or the backdrop closes the dialog. Tag changes and SPA navigation use fresh page data; stale responses
cannot overwrite results for a different page.

The Web and desktop app do not load the GDer rules or checker.
