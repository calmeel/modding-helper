// Optional fixture regeneration with a developer-installed FFmpeg that includes
// libmp3lame/libvorbis. The bundled analysis-only FFmpeg does not encode these.
// Original synthetic tones; no third-party recordings are used.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
for (const [name, sr, codec, extra] of [
  ['overshoot.mp3', 44100, 'libmp3lame', ['-b:a', '192k']],
  ['overshoot.ogg', 48000, 'libvorbis', ['-q:a', '6']],
]) {
  const pcm = Buffer.alloc(sr * 2 * 2 * 4);
  for (let i = 0; i < sr * 2; i++) {
    pcm.writeFloatLE(1.25 * Math.sin(2 * Math.PI * 1000 * i / sr), i * 8);
    pcm.writeFloatLE(0.4 * Math.sin(2 * Math.PI * 17000 * i / sr), i * 8 + 4);
  }
  const run = spawnSync('ffmpeg', ['-v', 'error', '-f', 'f32le', '-ar', String(sr), '-ac', '2',
    '-i', 'pipe:0', '-c:a', codec, ...extra, '-y', path.join(__dirname, name)], {
    input: pcm, windowsHide: true,
  });
  if (run.status !== 0) throw new Error(run.stderr.toString());
  console.log(name, fs.statSync(path.join(__dirname, name)).size);
}
