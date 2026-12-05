# lazy-val license review

Checked on 2026-12-03. This records a documentation/provenance investigation,
not a determination that the package is unlicensed or cannot be distributed.

## Dependency and release identity

The installed dependency chain is:

```text
modding-helper -> electron-updater@6.8.11 -> lazy-val@1.0.5
```

The [npm release metadata](https://registry.npmjs.org/lazy-val/1.0.5), retrieved
with `npm view`, identifies:

- License declaration: `MIT`
- Author: `Vladimir Krivosheev`
- Release source (`gitHead`): `b69ad4119f1b19bdab13c61ee2fcc88d46b89071`
- Archive: <https://registry.npmjs.org/lazy-val/-/lazy-val-1.0.5.tgz>
- Archive integrity:
  `sha512-0/BnGCCfyUMkBpeDgWihanIAF9JmZhHBgUhEqzvf+adhNGLoP6TaiI5oF8oyb3I45P+PcnrqihSf01M0l0G5+Q==`

The downloaded archive's SHA-512 matched that integrity value. Its
`package/out/main.js` matched the installed `node_modules/lazy-val/out/main.js`
byte-for-byte. No package code or package scripts were executed in the archive
inspection; downloads used `npm pack --ignore-scripts`.

## Published archives

All six published versions were downloaded and inspected:

| Version | License in package.json | Full notice found |
|---|---|---|
| 1.0.0 | MIT | No |
| 1.0.1 | MIT | No |
| 1.0.2 | MIT | No |
| 1.0.3 | MIT | No |
| 1.0.4 | MIT | No |
| 1.0.5 | MIT | No |

Each archive contained five files: package metadata, README, compiled JavaScript,
its source map and TypeScript declarations. None contained a dedicated LICENSE,
COPYING or NOTICE file. The file contents, including source-map text, did not
contain a copyright notice, an MIT permission paragraph or an SPDX header.
The metadata's MIT declaration is still present and is retained in our notices.

## Public source history

The eight commits reachable in the default branch's history were inspected.
Their recursive trees had no dedicated license/notice file. Their `src/main.ts`
and `readme.md` did not supply a full license/copyright notice either.

```text
b69ad4119f1b19bdab13c61ee2fcc88d46b89071
4a1e391c9065d457185a84b3b0cad4e86a6c8961
af178ebc7d0b56e90b868c479eadd05d403fbc8f
085defaca9a9b1cab6405d84c9eae703deb51ff3
8cb35bdbf1e28df2d588f416394a7fb481382dcc
20d05f5483c56faddc0e03e99dfb2c8fe7bbf49a
8b73873ed03e88be80271beb82747ff32de9863e
6a34c8a7d7dfb761db07a156564bdc63af4c6632
```

Permanent release-source links:

- [package.json](https://github.com/develar/lazy-val/blob/b69ad4119f1b19bdab13c61ee2fcc88d46b89071/package.json)
- [README](https://github.com/develar/lazy-val/blob/b69ad4119f1b19bdab13c61ee2fcc88d46b89071/readme.md)
- [TypeScript source](https://github.com/develar/lazy-val/blob/b69ad4119f1b19bdab13c61ee2fcc88d46b89071/src/main.ts)

This is not a claim about every fork, unreachable commit or unpublished notice.

## Existing upstream requests

- [Issue #4](https://github.com/develar/lazy-val/issues/4), opened in 2019,
  requests the missing copyright notice. It was still open.
- [PR #5](https://github.com/develar/lazy-val/pull/5) proposes an MIT LICENSE
  file. It was submitted by another contributor, remained open and unmerged,
  and had no review approving it. No maintainer confirmation was found in
  its comments. Its proposed copyright years must not be presented as a
  publisher-confirmed notice for 1.0.5.
- [Issue #7](https://github.com/develar/lazy-val/issues/7) and
  [Issue #8](https://github.com/develar/lazy-val/issues/8) request a complete
  notice applicable to 1.0.5. Both remained open; the comments inspected did
  not contain a maintainer-provided notice or confirmation.

We have not filed an issue, posted a comment or contacted the maintainer.

## Current treatment (updated 2026-12-04)

The project treats the package's explicit MIT declaration as the licensing
basis, retaining the version and author metadata. The
[npm package metadata documentation](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#license)
specifies SPDX identifiers such as MIT as a way to identify a package's license.
A separate missing LICENSE file is not treated as invalidating that declaration.

[generator template](../../third-party-licenses/scripts/license-templates/lazy-val-MIT.txt) supplies the standard
MIT permission/disclaimer text from the
[Open Source Initiative](https://opensource.org/license/mit). It identifies the
text as a downstream supplement based on the declaration, not a file obtained
from or approved by the publisher. It retains the published author information
without inventing a copyright year or treating the author field as a verified
copyright-holder notice. The generator also includes this text in
the generated [lazy-val package notice](../../third-party-licenses/npm/lazy-val@1.0.5.txt),
and packaging copies it into `resources/third-party-licenses/npm/`.

The unmerged PR and other distributors' notices have not been used as upstream
authorization. No publisher response or dependency replacement is required by
this project's current treatment of this notice item. This corrects the earlier,
overly restrictive release-review instruction; it does not resolve unrelated
asset or implementation-provenance questions.

## Optional upstream inquiry

The search did not resolve an upstream copyright notice. An optional step is to ask the
maintainer in an existing issue, rather than create a duplicate request. A link
to existing authoritative material is sufficient; a new license is not being
requested. Preserve an authoritative notice if one becomes available. Waiting
for a reply is not a prerequisite for proceeding under the documented MIT
supplement approach, and the absence of an answer is not a finding of infringement.

Suggested comment for [Issue #7](https://github.com/develar/lazy-val/issues/7):

> Hello, we use lazy-val@1.0.5 through electron-updater in Modding Helper.
> The npm metadata declares MIT and identifies Vladimir Krivosheev as author,
> with gitHead b69ad4119f1b19bdab13c61ee2fcc88d46b89071. We could not locate a
> complete MIT license and copyright notice in the published package or its
> release source. PR #5 appears to remain unmerged.
>
> Could you point us to the complete license notice and appropriate copyright
> attribution applicable to this exact release, or confirm which existing
> notice we should preserve? A link to existing material is sufficient.
> Thank you!
