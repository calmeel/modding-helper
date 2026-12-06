const { spawn } = require('node:child_process');
const path = require('node:path');

const MAX_INPUT_BYTES = 128 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 512 * 1024 * 1024;

function bundledFFmpegPath({ isPackaged, resourcesPath = process.resourcesPath } = {}) {
  return isPackaged
    ? path.join(resourcesPath, 'ffmpeg', 'ffmpeg.exe')
    : path.join(__dirname, '../../third-party/ffmpeg/win-x64/ffmpeg.exe');
}

// FFmpeg writes a streaming IEEE-float WAV header, followed by interleaved PCM.
// The data chunk's size is unknown on a pipe (0xffffffff); use the actual bytes.
function parseFloatWav(bytes) {
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' ||
      bytes.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Invalid decoded WAV');
  let format;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const name = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (name === 'data') {
      if (!format) throw new Error('Missing WAV format');
      const { sampleRate, numberOfChannels } = format;
      const available = bytes.length - start;
      if (size !== 0xffffffff && size > available) throw new Error('Incomplete float PCM');
      const length = Math.min(size, available);
      if (!length || length % (numberOfChannels * 4)) throw new Error('Incomplete float PCM');
      const frames = length / (numberOfChannels * 4);
      const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(frames));
      for (let frame = 0, offset = start; frame < frames; frame++) {
        for (const channel of channels) {
          const value = bytes.readFloatLE(offset);
          if (!Number.isFinite(value)) throw new Error('Non-finite float PCM');
          channel[frame] = value; // Preserve decoded overshoots; never clamp to [-1, 1].
          offset += 4;
        }
      }
      return { sampleRate, length: frames, numberOfChannels, channels };
    }
    if (size > bytes.length - start) throw new Error('Truncated WAV header');
    if (name === 'fmt ') {
      if (size < 16) throw new Error('Invalid WAV format');
      const tag = bytes.readUInt16LE(start);
      const numberOfChannels = bytes.readUInt16LE(start + 2);
      const sampleRate = bytes.readUInt32LE(start + 4);
      const floatFormat = tag === 3 || (tag === 0xfffe && size >= 40 &&
        bytes.subarray(start + 24, start + 40).equals(Buffer.from('0300000000001000800000aa00389b71', 'hex')));
      if (!floatFormat || bytes.readUInt16LE(start + 14) !== 32 ||
          numberOfChannels < 1 || numberOfChannels > 32 || sampleRate < 8000 || sampleRate > 384000 ||
          bytes.readUInt16LE(start + 12) !== numberOfChannels * 4) throw new Error('Unsupported decoded WAV');
      format = { sampleRate, numberOfChannels };
    }
    offset = start + size + (size & 1);
  }
  throw new Error('Missing float PCM');
}

function decodeSpectrogramAudio(input, { executable = bundledFFmpegPath(), timeoutMs = 180000 } = {}) {
  if (!(input instanceof ArrayBuffer) || !input.byteLength || input.byteLength > MAX_INPUT_BYTES) {
    throw new RangeError('Invalid encoded audio size');
  }
  let cancel;
  const promise = new Promise((resolve, reject) => {
    const child = spawn(executable, [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-max_alloc', '134217728',
      '-protocol_whitelist', 'pipe', '-i', 'pipe:0', '-map', '0:a:0', '-vn', '-sn', '-dn',
      '-map_metadata', '-1', '-c:a', 'pcm_f32le', '-f', 'wav', 'pipe:1',
    ], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    let finished = false, size = 0, stderr = '';
    const chunks = [];
    const finish = (error, value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) { child.kill(); reject(error); } else resolve(value);
    };
    cancel = () => finish(Object.assign(new Error('Audio decoding cancelled'), { name: 'AbortError' }));
    const timer = setTimeout(() => finish(new Error('Audio decoding timed out')), timeoutMs);
    child.on('error', error => finish(error));
    child.stdin.on('error', error => { if (error.code !== 'EPIPE') finish(error); });
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) finish(new RangeError('Decoded audio is too large'));
      else if (!finished) chunks.push(chunk);
    });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-8192); });
    child.on('close', code => {
      if (finished) return;
      if (code !== 0) return finish(new Error(`FFmpeg decode failed (${code}): ${stderr}`));
      try { finish(null, parseFloatWav(Buffer.concat(chunks, size))); } catch (error) { finish(error); }
    });
    child.stdin.end(Buffer.from(input));
  });
  return { promise, cancel: () => cancel() };
}

module.exports = { bundledFFmpegPath, decodeSpectrogramAudio, parseFloatWav, MAX_INPUT_BYTES };
