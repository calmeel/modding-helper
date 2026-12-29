# osu! source references and MIT notices

Portions of Modding Helper's calculations, preview behavior, and technical
documentation are based on the public osu! (lazer) and osu-framework sources.
Their original copyright holder is **ppy Pty Ltd <contact@ppy.sh>**.
The retained upstream notices apply to these portions:

- [osu! (lazer) MIT notice](osu-lazer-MIT.txt)
- [osu-framework MIT notice](osu-framework-MIT.txt)

The surrounding application is GPL-3.0-only; these MIT grants and notices are
retained. This attribution concerns the public projects named above and does not
grant rights to osu!stable code, game assets, or branding.

## osu! (lazer)

Repository: [ppy/osu](https://github.com/ppy/osu).
The [retained licence](https://github.com/ppy/osu/blob/5da71008b082d1a77e4bb301dc98886f1f24b895/LICENCE)
has the same text at all three osu! revisions listed below, including its
`Copyright (c) 2025 ppy Pty Ltd <contact@ppy.sh>.` line.

| Local source and relevant portions | Upstream source |
|---|---|
| [checks/common/snapTiming.js](../../checks/common/snapTiming.js): `getLazerOffsetSnapTime`, timing-point lookup and first-point fallback | [ControlPointInfo.cs](https://github.com/ppy/osu/blob/5da71008b082d1a77e4bb301dc98886f1f24b895/osu.Game/Beatmaps/ControlPoints/ControlPointInfo.cs) |
| [checks/sv/barlineTiming.js](../../checks/sv/barlineTiming.js): `buildLazerBarlineTimeline`, timing-point group selection and rounding | [BarLineGenerator.cs](https://github.com/ppy/osu/blob/5da71008b082d1a77e4bb301dc98886f1f24b895/osu.Game/Rulesets/Objects/BarLineGenerator.cs), [LegacyBeatmapDecoder.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game/Beatmaps/Formats/LegacyBeatmapDecoder.cs) |
| [electron/inject/previewGridTiming.js](../../electron/inject/previewGridTiming.js): lazer timing-point selection and editor seek calculations | [LegacyBeatmapDecoder.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game/Beatmaps/Formats/LegacyBeatmapDecoder.cs), [EditorClock.cs](https://github.com/ppy/osu/blob/5da71008b082d1a77e4bb301dc98886f1f24b895/osu.Game/Screens/Edit/EditorClock.cs), [Editor.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game/Screens/Edit/Editor.cs) |
| [app/electron/taikoNotes.js](../../app/electron/taikoNotes.js): `taikoDifficultyRange`, `taikoDrumRollTickSpacing`, `taikoDrumRollTickTimes` | [IBeatmapDifficultyInfo.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game/Beatmaps/IBeatmapDifficultyInfo.cs), [DrumRoll.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game.Rulesets.Taiko/Objects/DrumRoll.cs) |
| [app/electron/taikoTiming.js](../../app/electron/taikoTiming.js): lazer branch of `buildTaikoNcCymbals` | [ModNightcore.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game/Rulesets/Mods/ModNightcore.cs), [BeatSyncedContainer.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game/Graphics/Containers/BeatSyncedContainer.cs) |
| [app/electron/taikoSpreadView.js](../../app/electron/taikoSpreadView.js): swell display and layer switching, drumroll tick sizing, waveform visual-offset reference | [DrawableSwell.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game.Rulesets.Taiko/Objects/Drawables/DrawableSwell.cs), [DrawableTaikoHitObject.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game.Rulesets.Taiko/Objects/Drawables/DrawableTaikoHitObject.cs), [TickPiece.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game.Rulesets.Taiko/Skinning/Default/TickPiece.cs), [DrawableDrumRollTick.cs](https://github.com/ppy/osu/blob/fbbb469a0f91864804a1bd2b1f39a03b020a8add/osu.Game.Rulesets.Taiko/Objects/Drawables/DrawableDrumRollTick.cs); waveform behavior: [PR #26136](https://github.com/ppy/osu/pull/26136) |

These entries identify the upstream references and the relevant local portions,
not a claim that each whole local file was copied. JavaScript integration,
validation, event limits, caching, and Canvas rendering differ from upstream.
The stable-specific portions are not attributed to lazer merely because they
share a file with a lazer-compatible implementation.

### Technical documentation

Each page has Japanese and English editions and links to the retained MIT text.
The pages contain source-based explanations, formulas, and pseudocode as well
as original comparisons and examples.

| Local pages | Upstream references |
|---|---|
| [snapTiming.html](../../docs/logics/snapTiming.html), [English](../../docs/logics/snapTiming.en.html) | `ControlPointInfo.cs`, `EditorBeatmap.cs`, `TimelineTickDisplay.cs`, `EditorClock.cs` at `5da71008b082d1a77e4bb301dc98886f1f24b895` |
| [barlineTiming.html](../../docs/logics/barlineTiming.html), [English](../../docs/logics/barlineTiming.en.html) | `BarLineGenerator.cs`, `DrawableTaikoRuleset.cs`, `BarLineGeneratorTest.cs` at `5da71008b082d1a77e4bb301dc98886f1f24b895`; framework `Precision.cs` as described below |
| [spinnerHitCount.html](../../docs/logics/spinnerHitCount.html), [English](../../docs/logics/spinnerHitCount.en.html) | `TaikoBeatmapConverter.cs`, `Swell.cs`, `DrawableSwell.cs`, `TestSceneSwellJudgements.cs`, `TaikoLegacyScoreSimulator.cs`, `TaikoAutoGenerator.cs` at `83b8a64bec19e1463353645c2d6d10c75e275b43` |
| [spinnerTiming.html](../../docs/logics/spinnerTiming.html), [English](../../docs/logics/spinnerTiming.en.html) | `DrawableSwell.cs`, `DrawableTaikoHitObject.cs`, `DrawableTaikoRuleset.cs`, `OverlappingScrollAlgorithm.cs`, `ScrollingHitObjectContainer.cs`, `MultiplierControlPoint.cs`, `TaikoPlayfieldAdjustmentContainer.cs`, `TaikoBeatmapConverter.cs` |

The snap, barline, and hit-count pages already record the fixed revisions above.
Other existing comments/pages use moving `master` links or just class names.
For those references, the local osu! checkout reviewed for this attribution was
`fbbb469a0f91864804a1bd2b1f39a03b020a8add`. This identifies the review snapshot,
not a recovered record of which revision was originally used for every line.
The individual documentation pages retain their detailed source links.

The pages distinguish static stable analysis from public lazer/framework
references and describe the current local implementation separately. Their MIT
footers identify only the lazer/framework-related material. Stable build
identification and client verification remain limited to what each page records;
the osu! revisions above do not identify a stable executable. In particular,
the spinner preview uses the stable hit-count calculation in both display modes;
the lazer hit-count description documents the upstream calculation, not a
separate local preview mode.

## osu-framework

Repository: [ppy/osu-framework](https://github.com/ppy/osu-framework).
Reference revision: `0c3fb255384f24804e4797a31a656b340cb641d6`, already recorded
in the barline documentation.

- [Precision.cs](https://github.com/ppy/osu-framework/blob/0c3fb255384f24804e4797a31a656b340cb641d6/osu.Framework/Utils/Precision.cs):
  `DOUBLE_EPSILON`, `AlmostBigger`, and `AlmostEquals` comparisons used in
  `checks/sv/barlineTiming.js` and explained in the barline pages.
- `Precision.AlmostEquals` with an explicit `0.5` tolerance is also used by
  lazer's editor seek code, reflected in `electron/inject/previewGridTiming.js`
  and explained in the snap pages. The framework revision above documents the
  comparison semantics; it does not establish the original editor dependency version.
- The [retained upstream licence](https://github.com/ppy/osu-framework/blob/0c3fb255384f24804e4797a31a656b340cb641d6/LICENCE)
  preserves its `Copyright (c) 2024 ppy Pty Ltd <contact@ppy.sh>.` line.

## Distribution

Keep this reference map and both complete MIT notices with source and binary
distributions containing the relevant portions. `package.json` includes the
`third-party-licenses` directory in Electron resources, and the packaging check
compares every included notice against its source file. Web distributions must
also retain the notice files targeted by source comments and documentation links.
