# Third-party notices

Modding Helper is distributed under the [GNU GPL version 3 only](LICENSE-GPL.txt)
(`GPL-3.0-only`). Copyright (c) 2026 calmeel.

Third-party components retain their own licenses and copyright notices. The
root [MIT license](LICENSE-MIT.txt) preserves the project's earlier MIT grant
for code received under that grant; it is not an MIT alternative for the current
application as a whole. Individual third-party MIT notices identify their own
authors and must also be retained.

## Bundled software

The [third-party license index](third-party-licenses/README.md) lists the locked
production npm dependencies, versions, declared licenses and full notices.
Each package has a separate `.txt` file in `third-party-licenses/npm/`, including
transitive dependencies. Dependencies are not relicensed by the application.

### JSZip and pako

- **JSZip 3.10.2** offers MIT/GPL licensing; this application uses its **MIT
  option**. Copyright 2009–2016 Stuart Knightley, David Duponchel, Franz Buchinger
  and António Afonso. See the [original notice](third-party/jszip/LICENSE.markdown)
  and [package notice](third-party-licenses/npm/jszip@3.10.2.txt).
- The browser bundle `third-party/jszip/jszip.min.js` matches the installed JSZip
  distribution. Its original header is retained. Embedded dependency notices
  are included in the package index; the unused npm `vendor/FileSaver.js`
  example helper is excluded from the desktop package.
- **pako 1.0.11** includes both MIT-licensed JavaScript and zlib-derived code.
  Its terms are **MIT AND Zlib**, not MIT alone. The
  [full notice](third-party-licenses/npm/pako@1.0.11.txt) and
  [browser-bundle notice](third-party/jszip/PAKO-LICENSE) retain the supplied MIT
  text and source notices for Jean-loup Gailly, Mark Adler, Vitaly Puzrin and
  Andrey Tupitsin.

### lazy-val

The installed **lazy-val 1.0.5** declares MIT and names Vladimir Krivosheev as
author in its [release metadata](https://github.com/develar/lazy-val/blob/b69ad4119f1b19bdab13c61ee2fcc88d46b89071/package.json).
The package does not supply a separate full license/copyright notice. Its
[package notice](third-party-licenses/npm/lazy-val@1.0.5.txt) retains that metadata
and a clearly identified downstream supplement containing the standard MIT
permission/disclaimer text. The supplement is not represented as an upstream
LICENSE or a publisher-approved copyright notice; no copyright year or holder
has been inferred from the author field.

### Electron and Chromium

Electron is installed as a development dependency, but its runtime is shipped
with the desktop application. Its version and
[original MIT license](third-party-licenses/electron/LICENSE.txt) appear in the
license index. Packaged Windows applications include the runtime's
`LICENSES.chromium.html` unchanged at
`resources/third-party-licenses/electron/LICENSES.chromium.html`.
That HTML document contains the Chromium and other runtime-component notices;
the npm dependency index does not replace it.

Build tools such as electron-builder, sharp and png-to-ico are not production
npm dependencies. The index is not an exhaustive inventory of components inside
the Electron runtime or installer binaries; their supplied notices also apply.

### FFmpeg

Spectrogram analysis uses the separately bundled **FFmpeg 8.1.4** executable,
licensed under **LGPL-2.1-or-later**. Copyright (c) the FFmpeg developers.
See the [FFmpeg notices, corresponding source and build information](third-party-licenses/ffmpeg/README.md).
Installed applications include these materials at
`resources/third-party-licenses/ffmpeg/`, including the complete upstream source
archive and build script. Compiler runtime notices are retained there too.
This audio-only build uses no additional codec libraries and enables neither
GPL nor nonfree features. The application's own license remains GPL-3.0-only.

## Implementation references

The following projects informed the implementations listed below. They are not
installed as libraries or bundled as their original executables. This table
records implementation provenance; it does not assert that every implementation
is independent of the consulted source.

| Project | Use in Modding Helper | License and notices |
|---|---|---|
| [osu! (lazer)](https://github.com/ppy/osu) | Resnap and editor seek calculations, legacy timing-point selection, taiko barlines, difficulty and drumroll calculations, Nightcore synchronization, preview display behavior, and the corresponding technical documentation | MIT; Copyright (c) ppy Pty Ltd. [Full upstream notice](third-party-licenses/references/osu-lazer-MIT.txt), [source files and reference revisions](third-party-licenses/references/osu-source-references.md). |
| [osu-framework](https://github.com/ppy/osu-framework) | `Precision` comparisons used in lazer-compatible barline generation and editor seeking, and their documentation | MIT; Copyright (c) ppy Pty Ltd. [Full upstream notice](third-party-licenses/references/osu-framework-MIT.txt), [source details](third-party-licenses/references/osu-source-references.md#osu-framework). |
| [Spek 0.8.5](https://github.com/alexkay/spek/tree/v0.8.5) | Spectrogram FFT normalization, time-interval averaging, palettes and scaling behavior | GPLv3; [upstream authors/license notice](third-party-licenses/references/Spek-LICENCE.txt), [GPL text](LICENSE-GPL.txt). The JavaScript implementation and application UI differ from the original. FFmpeg is separately bundled as described above. |
| [MapsetVerifier #239](https://github.com/Naxesss/MapsetVerifier/pull/239) | Spectrogram comparison and bug-fix discussion | Reference link. Its BASS stream and pixel-averaging implementation were not introduced here. |
| [MapsetVerifier — CheckGenreLanguage.cs](https://github.com/Naxesss/MapsetVerifier/blob/61bd8e47bf9120f374b6ecdec6a800e5759003be/MapsetVerifier.Checks/AllModes/General/Metadata/CheckGenreLanguage.cs) | Reference for genre and language tag lists. The source identifies the check author as Naxess. Reference commit: `61bd8e47bf9120f374b6ecdec6a800e5759003be`. | [Upstream GPLv3](https://github.com/Naxesss/MapsetVerifier/blob/61bd8e47bf9120f374b6ecdec6a800e5759003be/LICENSE); [GPL text](LICENSE-GPL.txt). |
| [osu!taiko Mapping Helper](https://github.com/miyagish1m4/osutaiko-mapping-helper) | Reference application for osu! monitoring | Program/docs MIT; [retained notice](third-party-licenses/references/MappingHelper-MIT.txt). Upstream Resources images have separate AGPL terms; no permission for those images is inferred from MIT. |
| [ProcessMemoryDataFinder / OsuMemoryDataProvider](https://github.com/Piotrekol/ProcessMemoryDataFinder) | Memory-reader reference recorded in the monitoring implementation's history | [Upstream GPLv3](https://github.com/Piotrekol/ProcessMemoryDataFinder/blob/HEAD/LICENSE), [GPL text](LICENSE-GPL.txt). No NuGet library is installed; the application contains its own JavaScript/PowerShell integration. |
| [gosumemory](https://github.com/l3lackShark/gosumemory) | Historical reference for playback/status memory patterns | [Upstream GPLv3](https://github.com/l3lackShark/gosumemory/blob/master/LICENSE). No module/binary is installed. |
| [tosu](https://github.com/tosuapp/tosu) | Historical reference for playback/status memory patterns | [Current upstream LGPLv3](https://github.com/tosuapp/tosu/blob/master/LICENSE). No module/binary is installed. The current-license link does not identify the historical version consulted. |

See the [spectrogram](docs/development/spectrogram.md) and
[monitoring](docs/development/realtime-monitoring.md) implementation notes.
The monitoring history does not establish a file-by-file upstream version map;
reference links must not be read as that map or as substitute copyright notices
for any source actually copied or adapted.

## Images and audio

| Asset | Origin and distribution |
|---|---|
| `images/icon.ico`, `images/icon.png`, `images/ring-book.png` | Generated with Codex for this project. |
| Kiai glow (`drawTaikoKiaiGlow`) | Drawn with Canvas gradients and geometric paths; no skin image is loaded. |
| Default hit sounds (`createTaikoDefaultBuffer`) | Generated from mathematical resonances and filtered noise; no recorded samples are embedded. Reference recordings informed broad loudness/decay characteristics without copying waveform data. |
| Optional skin hit sounds | Read from the user's local osu! folder. These recordings are not included in the source distribution or desktop installer; their original terms remain applicable. |

Former skin recordings, the former `taiko-glow.png`, and the unused Canva image
`images/image.png` are not included in the current application source/package.
This removal grants no redistribution rights to those files or to older builds
containing them. Screenshots/documentation material are not exhaustively covered
by the application-asset table.

## Notices in the desktop distribution

The Windows package includes `LICENSE-GPL.txt`, `LICENSE-MIT.txt`, this document,
and `third-party-licenses/` under `resources/`. The browser JSZip bundle keeps its
original notices under `third-party/jszip/` inside the app archive.

For source distributions, retain the project license declarations, original
third-party notices and package-by-package texts. For binary redistribution,
also provide the corresponding source as required by the applicable GPL terms.
The [developer licensing guide](docs/development/licensing.md) describes notice
generation, package verification and release-source handling.
