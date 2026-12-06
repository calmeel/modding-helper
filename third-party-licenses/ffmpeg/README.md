# FFmpeg 8.1.4

Modding Helper ships a separate Windows x64 `ffmpeg.exe` for spectrogram audio
decoding. FFmpeg is Copyright (c) the FFmpeg developers and distributed here
under **LGPL-2.1-or-later**; see [COPYING.LGPLv2.1](COPYING.LGPLv2.1).
The application itself remains GPL-3.0-only. FFmpeg retains its own license.

## Corresponding source and build

The complete, unmodified upstream source is included in this distribution at
[source/ffmpeg-8.1.4.tar.xz](source/ffmpeg-8.1.4.tar.xz), alongside the
[build script](source/build.sh). No network access is needed to obtain this
source from the installed application. The same files are in the repository.

- Upstream: <https://ffmpeg.org/>
- Source archive: <https://ffmpeg.org/releases/ffmpeg-8.1.4.tar.xz>
- Source SHA-256: `8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac`
- Compiler: LLVM-MinGW `20261202`, UCRT x86_64 distribution.
- Toolchain: <https://github.com/mstorsjo/llvm-mingw/releases/tag/20261202>
- Build shell: Git for Windows Bash; build tool: GNU Make 4.4.1.
- Exact configure options: [buildconf.txt](buildconf.txt).
- Additional codec libraries: none. GPL and nonfree features are not enabled.
- Enabled inputs: MP3, Ogg (Vorbis/Opus), WAV and FLAC. Output: float PCM WAV.
- Only pipe I/O is enabled; networking is disabled.

To rebuild, extract the source archive, add the toolchain's `bin` directory and
GNU make to PATH, and run `bash /path/to/build.sh` from the extracted source
directory. The script defaults to `mingw32-make`; use `MAKE=make` if appropriate.
The resulting `ffmpeg.exe` is the standalone helper; it requires no FFmpeg DLLs.
Windows system/UCRT DLLs are provided by Windows.

The [upstream license explanation](LICENSE.md) describes licenses of optional
upstream components too; those components are not necessarily in this build.
The full source archive contains its original per-file notices and license texts.

## Compiler runtime notices

The executable includes compiler/runtime code from LLVM-MinGW. Its notices are
retained in [LLVM-LICENSE.txt](LLVM-LICENSE.txt),
[COPYING.MinGW-w64-runtime.txt](COPYING.MinGW-w64-runtime.txt),
[COPYING.MinGW-w64.txt](COPYING.MinGW-w64.txt) and [COPYING](COPYING).
LLVM's license includes exceptions for runtime code embedded by compilation.
The compiler, shell and GNU make executables are build tools and are not shipped.

## Distribution and updates

The installer includes the executable, this directory, corresponding source and
build script under `resources`. Keep these together when redistributing.
Retain source archives for previously released binaries as well as the current
release. If publishing source archives as separate GitHub Release assets, use
the exact same archive included here, rather than a floating upstream link.
