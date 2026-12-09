# GDer tag rule data

The generator is `checks/metadata/data/generate-gder-tag-rules.cjs`, located
alongside the workbook and generated JavaScript data.

Edit `checks/metadata/data/GDer_tag.xlsx`, then run from the repository root:

```sh
npm run generate:gder-tags
npm run check:gder-tags
```

Install development dependencies with `npm ci` first. The generator uses
`read-excel-file` in Node.js; Excel and Python are not required. It reads the
workbook without modifying it. Commit the workbook and the generated
`checks/metadata/data/gderTagRules.js` together. `--check` does not write files
and reports missing or outdated output. `npm test` also checks output freshness.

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

Other sheets and columns, including `maybe` and `Tags (should delete)`, are
ignored. Empty tag/prefix cells are allowed. Fully empty rows are skipped.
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

Each tag field contains:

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
