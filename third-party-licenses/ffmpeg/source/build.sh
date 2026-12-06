#!/usr/bin/env bash
# Run in Git Bash with LLVM-MinGW and GNU make on PATH, from an extracted,
# unmodified FFmpeg 8.1.4 source directory. Output: ffmpeg.exe.
set -euo pipefail
./configure \
  --target-os=mingw32 --arch=x86_64 \
  --cc=x86_64-w64-mingw32-clang --cxx=x86_64-w64-mingw32-clang++ \
  --ar=llvm-ar --ranlib=llvm-ranlib --strip=llvm-strip \
  --disable-everything --disable-autodetect --disable-network \
  --disable-doc --disable-debug --disable-asm --disable-shared --enable-static \
  --disable-avdevice --disable-swscale --disable-ffplay --disable-ffprobe \
  --enable-ffmpeg --enable-avfilter --enable-swresample \
  --enable-decoder=mp3float,vorbis,opus,flac,pcm_u8,pcm_s8,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_f64le,pcm_f64be \
  --enable-demuxer=mp3,ogg,wav,flac \
  --enable-parser=mpegaudio,vorbis,opus,flac \
  --enable-encoder=pcm_f32le --enable-muxer=wav --enable-protocol=pipe \
  --enable-filter=aresample,anull,aformat,atrim --extra-ldflags=-static
"${MAKE:-mingw32-make}" -j"${JOBS:-4}"
