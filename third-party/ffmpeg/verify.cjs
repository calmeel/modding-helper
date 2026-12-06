const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const manifest = require('./manifest.json');
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function verifyFFmpeg(resources) {
  const required = ['third-party/ffmpeg/win-x64/ffmpeg.exe', 'third-party/ffmpeg/build.sh',
    'third-party-licenses/ffmpeg/source/build.sh',
    `third-party-licenses/ffmpeg/source/ffmpeg-${manifest.version}.tar.xz`,
    'third-party-licenses/ffmpeg/COPYING.LGPLv2.1', 'third-party-licenses/ffmpeg/buildconf.txt',
    'third-party-licenses/ffmpeg/LLVM-LICENSE.txt',
    'third-party-licenses/ffmpeg/COPYING.MinGW-w64-runtime.txt'];
  for (const name of required) {
    if (!manifest.files[name]) throw new Error(`Missing FFmpeg manifest entry: ${name}`);
  }
  for (const [name, hash] of Object.entries(manifest.files)) {
    const actual = resources
      ? path.join(resources, name === required[0] ? 'ffmpeg/ffmpeg.exe'
        : name === required[1] ? 'third-party-licenses/ffmpeg/source/build.sh' : name)
      : path.join(root, name);
    if (!fs.existsSync(actual) || digest(actual) !== hash) throw new Error(`FFmpeg file missing or changed: ${actual}`);
  }
  const executable = resources ? path.join(resources, 'ffmpeg/ffmpeg.exe') : path.join(root, required[0]);
  const config = execFileSync(executable, ['-hide_banner', '-buildconf'], { encoding: 'utf8', windowsHide: true });
  if (/--enable-(?:gpl|nonfree)\b/.test(config) || !config.includes('--disable-network') ||
      !config.includes('--disable-autodetect')) throw new Error('Unexpected FFmpeg build configuration');
  const license = execFileSync(executable, ['-hide_banner', '-L'], { encoding: 'utf8', windowsHide: true });
  if (!license.includes('GNU Lesser General Public') || !license.includes('version 2.1')) {
    throw new Error('Unexpected FFmpeg license');
  }
  const notices = fs.readFileSync(path.join(root, 'third-party-licenses/ffmpeg/README.md'), 'utf8');
  if (!notices.includes(manifest.version)) throw new Error('FFmpeg notice version mismatch');
}

module.exports = verifyFFmpeg;
if (require.main === module) {
  try { verifyFFmpeg(); console.log(`PASS FFmpeg ${manifest.version}: binary, source, build and license hashes`); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
