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
  periodically during analysis, and cancel superseded analyses.

The app retains its own surrounding UI, axes, grid, and optional seek bar.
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
window. Its spectrogram screenshot is saved under
`electron/dist-verify/smoke/spectrogram.png`.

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
Decoded results are cached across channel and width changes. Replacing the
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
