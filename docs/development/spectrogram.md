# Electron spectrogram

The reference is Spek **0.8.5**, matching the supplied comparison screenshot.
This feature uses the app's JavaScript FFT and rendering code, with Spek source
consulted for numerical/display conditions. Audio is decoded by the bundled
FFmpeg 8.1.4 executable (MP3, Ogg Vorbis/Opus, WAV and FLAC). See
[third-party notices](../../THIRD_PARTY_NOTICES.md) for provenance and applicable
licenses; this document does not establish copyright independence.

## Numerical and display conventions

- Select one decoded channel, defaulting to channel 1. Never mix stereo channels
  before analysis (opposite phases would cancel).
- Decode to floating-point PCM at the file's native sample rate. Preserve values
  outside [-1, 1]: MP3 reconstruction can exceed full scale. Clipping these peaks
  creates spurious high-frequency energy. Playback continues to use Web Audio.
- Use a 2048-point symmetric Hann window and include DC and Nyquist (1025 bins).
- Calculate each bin as `10 * log10((real² + imaginary²) / fftSize²)`.
  Do not compensate for the window gain or double the one-sided amplitude.
  A bin-centred full-scale sine therefore measures about -12.045 dB.
- Split decoded duration into one interval per logical plot pixel. Within each
  interval, average non-overlapping FFT results **in dB**, before clipping to
  [-120, 0]. Like Spek, an interval shorter than one window uses a trailing
  window, including samples preceding the interval. Only samples before the
  start of the file are zero-padded. A partial remainder after complete FFTs
  in a longer interval is not another FFT.
- Apply the SoX palette by default; the alternative is Spectrum. These replace
  the previous approximate Magma/Rainbow palettes without changing stored keys.
  The UI retains the familiar Magma/Rainbow labels (マグマ/レインボー in Japanese).
- Colour the frequency bins before nearest-neighbour scaling, matching Spek's
  default image scaling. Do not average RGB values or add pixel-wise magnitude
  averaging from MapsetVerifier #239.
- Width changes require new time intervals. Cache the decoded buffer, yield
  periodically during analysis, and cancel superseded analyses. Reanalyse
  after 250 ms without a width change. While resizing, keep the existing
  bitmap visible without the analysis overlay. Prepare the complete image,
  axes and legend offscreen before replacing the visible bitmap in one draw.

The full-song tab retains its own surrounding UI, axes, grid, and optional seek bar.
The plot itself keeps a 5:3 width-to-height ratio, approximating the supplied
Spek default-window screenshot. Axis margins are added separately; canvas and
wrapper height follow the available width in both normal and detached views.
FFmpeg versions and duration handling may differ from Spek's decoder. This
implementation divides the actual decoded PCM duration into display columns.
Numerical/display conventions match; byte-identical images
from arbitrary compressed files are not guaranteed. Very short files use at
most one interval per PCM sample to avoid zero-length intervals.

## References

- [Spek FFT](https://github.com/alexkay/spek/blob/v0.8.5/src/spek-fft.cc)
- [Spek interval/window handling](https://github.com/alexkay/spek/blob/v0.8.5/src/spek-pipeline.cc)
- [Spek palettes](https://github.com/alexkay/spek/blob/v0.8.5/src/spek-palette.cc)
- [Spek display and resize behavior](https://github.com/alexkay/spek/blob/v0.8.5/src/spek-spectrogram.cc)
- [MapsetVerifier #239](https://github.com/Naxesss/MapsetVerifier/pull/239)

## Validation

`node --test tests/preview/spectrogram.test.cjs` covers calibration, channel isolation,
dB averaging, transients, short/silent files, frequency cutoffs, Nyquist,
palettes, cancellation, and rendering geometry.

`npm run test:electron` also exercises real stereo WAV decoding, channel
selection, width-dependent reanalysis, and rapid changes in a hidden Electron
window. Failed runs retain their screenshots under
`electron/dist-verify/smoke/<selected-suite-names>/run-*/`, including
`spectrogram.png` if the run reached that capture. Successful runs remove these files.

The preview adds a separate spectrum row below the waveform. It is initially
off, is independently toggled in Preview Settings, and shares the full-song
tab's channel and palette. Its visibility is saved; Test mode hides both audio
rows. Its screenshot is `preview-spectrogram.png` in the failed run's directory.

`node --test tests/electron/spectrogramAudio.test.cjs` exercises the bundled
binary with synthetic MP3/Vorbis overshoot fixtures, verifies native rates and
channel isolation, and checks cancellation, errors and float WAV validation.
The fixtures are original mathematical tones; regeneration instructions are
in `tests/fixtures/spectrogram/generate.cjs`.

## Decoder lifecycle and distribution

The renderer fetches the loaded audio Blob and submits encoded bytes through a
restricted preload method. The main process accepts only local application
main-frame requests, launches the fixed bundled executable with argument arrays
and `windowsHide`, and pipes bytes through stdin/stdout. No temporary audio
files, PATH lookup, user FFmpeg install or network protocols are used.
Streaming float WAV carries the native rate and channel count alongside PCM.
`spectrogramSource.js` owns one decoded-PCM promise and one request sequence per
window, shared by the full-song and preview views. Neither view uses the
playback buffer for spectral analysis. Decoded results are cached across tab,
channel and width changes. Replacing the
audio or closing its window cancels the active subprocess. Input/output limits
are 128 MiB/512 MiB, with a 180-second subprocess timeout.

Development executable: `third-party/ffmpeg/win-x64/ffmpeg.exe`.
Packaged executable: `resources/ffmpeg/ffmpeg.exe`.
The source archive and build script are included in the installer under
`resources/third-party-licenses/ffmpeg/source/`.
See [FFmpeg distribution notes](../../third-party-licenses/ffmpeg/README.md).

For an update, rebuild from an identified stable upstream archive, update the
binary, source, build configuration, notices and SHA-256 manifest together, then
run `npm run ffmpeg:check`, decoder tests and Electron smoke tests. Packaging
hooks verify both local and packaged hashes and reject GPL/nonfree build flags.
Assess decoder security fixes when deciding when to update. Retain matching
source archives for previous releases. Publishing remains a separate action.

## Scrolling preview

`previewSpectrogram.js` requests 256-column tiles on a global PCM sample grid.
The sample hop is a power of two selected for the current zoom. For narrow
time intervals the FFT window is centered at the column's source timestamp;
the full-song tab keeps Spek's trailing-window convention. Both use the same
2048-point Hann, FFT normalization, dB averaging, range and palette functions.
FFT resolution is about 46 ms at 44.1 kHz: zooming adds time samples, not extra
independent frequency/time resolution.

The first enabled view builds one whole-song base per decoded buffer/channel.
Its hop is at least 1024 samples and grows in powers of two to cap the base at
8192 columns (about 32 MiB of magnitudes). A fixed 128-pixel-high Mel bitmap
provides an immediate image at every timestamp after that initial analysis.
Seeks, zoom changes and lane resizing do not invalidate this base. Only its
visible source-time slice is drawn, including the -20 ms visual transform.

Detail tiles cover the viewport and one tile on either side. They are painted
over the base as they finish; missing or evicted tiles never expose an empty
row while the base is available. LRU retention is capped at 24 detail tiles;
extremely wide viewports use a coarser hop to respect that bound. Async analysis
yields between batches and tiles. Turning the row off, entering Test or leaving
Preview cancels unfinished work, retaining completed caches. Source/channel
replacement clears both levels; seeks supersede detail work only. Decode and
initial-analysis messages are distinguished, and detail refinement has no
loading overlay.
Changing palette or lane height regenerates bitmaps from cached magnitudes,
without decoding or FFTs. Each output pixel retains the maximum magnitude of
all frequency-bin cells it covers, preserving narrow harmonics in compact rows.
Bin cells are mapped by their frequency boundaries.

The preview uses a fixed Mel axis and -120 to 0 dB color range. Mel uses
`log1p(f / 700)`, normalized to the native Nyquist frequency; its inverse maps
pixel edges to FFT-bin cells. Its row has the same height as Diff and waveform
lanes. Subtle frequency grid lines are drawn inside the spectrum when there is room.
These conditions are independent of the full-song tool's linear axis and
rendering. The channel and palette remain shared.

The Mel display is informed by the
[RX7 manual](https://s3.amazonaws.com/izotopedownloads/docs/rx700/ja/spectrogram-waveform-display/index.html).
Analysis remains the app's fixed-size STFT.

As with the lazer waveform, source timestamp `t` is drawn at `t - 20 ms`.
This is a visual transform only; shared PCM, spectrum values, source timestamps
and playback timing remain unshifted. Audio boundaries are clipped at those
shifted positions. The extra rows do not enter Diff counts, note selection or
sound-lane selection; the existing time grid, zoom and scrubbing apply to them.

`tests/preview/previewSpectrogram.test.cjs` covers shared decode/settings,
replacement races, centered tile alignment, cache reuse, suspension and base
availability during large seeks and zoom changes.
`tests/preview/previewWaveform.test.cjs` also checks independent row geometry
and the -20 ms spectrum transform at several zoom and seek positions, including
destination-time cropping of the base while detail is pending. Renderer tests
check that the visible bitmap is resized only after a complete offscreen frame
is ready. Electron
smoke tests cover initial OFF, independent toggles, shared channel/palette,
Test mode, fixed display conditions and saved visibility after reload. An original
synthetic harmonic/transient fixture is captured in
`preview-spectrogram-mel.png` in a failed run's directory for visual inspection,
if the run reached that capture.
