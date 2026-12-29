# Licensing and release maintenance

## Scope

Modding Helper is GPL-3.0-only. `LICENSE-GPL.txt` contains the standard GPLv3 text;
the README and package metadata identify version 3 only. Existing third-party
licenses and earlier MIT grants remain applicable to their respective material.
`LICENSE-MIT.txt` retains the project's earlier MIT notice, completed with the
author-supplied name **calmeel** and the standard permission paragraph. The two
root files are not a GPL-or-MIT choice for the current application as a whole.

The current implementations are not represented as clean-room reimplementations.
Preserve the reference notices and record exact upstream versions/files when
known. The existing monitoring history names projects but does not establish
which lines were adapted from which revision. Do not invent such a mapping or
replace original third-party copyright holders with the application author's name.

The [osu! source reference map](../../third-party-licenses/references/osu-source-references.md)
records the lazer/framework portions in source and technical documentation, with
fixed upstream revisions where available. Retain both upstream MIT notices in
`third-party-licenses/references/` and the attribution links in those files.
The original grants remain applicable to these portions within the GPLv3 app.

## File layout and GitHub detection

```text
LICENSE-GPL.txt                     # Project GPLv3 text
LICENSE-MIT.txt                     # Earlier project MIT notice
THIRD_PARTY_NOTICES.md              # Public component/scope information
third-party-licenses/
  README.md                        # Generated package/version/link index
  npm/<package>@<version>.txt       # Full notice per installed runtime package
  electron/LICENSE.txt             # Original runtime MIT text
  references/*.txt                 # Retained reference-project notices
  scripts/
    third-party-notices.cjs         # Notice generation and checks
    check-packaged-notices.cjs      # Packaging hook
    license-templates/lazy-val-MIT.txt  # Downstream supplement input
```

The runtime's `LICENSES.chromium.html` is copied unchanged into
`resources/third-party-licenses/electron/` during packaging. Keep this upstream
HTML format; converting it merely to match `.txt` would alter the supplied file.
Vendored JSZip's original notice filenames are likewise retained.

GitHub uses [Licensee](https://github.com/licensee/licensee) to recognize license
text. Root `LICENSE-*.txt` files are candidate names. Keep these texts standard
and put scope explanations in README/THIRD_PARTY_NOTICES, not inside the license
body. See [GitHub's guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)
and the [multiple-file example](https://qiita.com/aKuad/items/46cd0b271a0797c0ffde).

On 2026-12-06 the public repository API reported `Other / NOASSERTION`; its
default-branch LICENSE matched the older local text. That MIT paragraph omitted
the standard phrase about persons to whom the Software is furnished, and its
copyright line had no holder. These differences were corrected. This is not a
proof that either difference alone caused GitHub's result. Local changes do not
update GitHub's UI until pushed; GitHub's later classification must be checked
separately and is not a substitute for the scope statements.

## Generation and verification

```sh
npm ci
npm run licenses:generate
npm run licenses:check
npm test
```

The generator reads locked, installed production packages; each full notice
includes its installed location, declared license, original texts and applicable
source headers. pako's zlib notices and isarray's README license are retained.
lazy-val's package notice incorporates its published metadata and the explicitly
identified downstream MIT supplement from `third-party-licenses/scripts/license-templates/`. Users
need only the generated lazy-val package notice; the template is a maintenance
input, not a second user-facing notice.

Generation removes obsolete generated `.txt` notices from the managed `npm/`
directory; it rejects unexpected non-notice entries. It does not delete manual
reference notices. Checks reject missing, stale or extra generated notices and
changes between the vendored JSZip bundle and the installed distribution.

Packaging runs these checks and verifies the actual copied license files,
including both root license texts and Chromium notices. It also rejects any
`electron/sounds/` content and unused npm JSZip vendor helpers in `app.asar`.

## Release source and attribution

Before publishing a release:

1. Preserve third-party copyright/license notices for adapted source and record
   relevant upstream versions/files and modification dates where identifiable.
2. Build from a matching source tag/archive containing the monitoring reader,
   application source, lockfile, notice generator and required build scripts.
3. Offer the corresponding source alongside binary downloads, with a clear link
   to that release's source. Include any other source required by the applicable
   licenses; a current main branch alone may not match an older binary.
4. Check the final installer/runtime's supplied notices and package contents.

See [GPLv3 sections 4–6](https://opensource.org/license/gpl-3.0). Notice checks do
not verify remote source availability or settle the historical provenance map.

## Removed assets and historical records

- Former `images/taiko-glow.png`: tasuke's skin v0.2; replaced with procedural
  Canvas drawing on 2026-12-03.
- Former `electron/sounds/Taiko`, `Custom1`, `Custom2`: tasuke's skin v0.2,
  R Skin v1.2 and kitafuma skin v1.4, respectively. Redistribution permission was
  not established. Removed on 2026-12-06; local user skins replace bundling.
- Former `images/image.png`: owner-created Canva design using Canva-supplied
  elements, unused by the application; removed with the owner's authorization
  on 2026-12-06.

The removal does not retroactively clear earlier releases containing those
assets. Do not restore them from history into a distribution without permission.
The detailed [lazy-val investigation](lazy-val-license-review.md) is retained as
a historical record; its optional maintainer inquiry is not a release prerequisite.
