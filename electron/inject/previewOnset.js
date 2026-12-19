// Fixed sample grid, independent of zoom and playback rate. Analyze the original
// playback PCM; timestamps are window centers. The drawing layer applies the
// same -20ms visual offset as the lazer waveform and preview spectrogram.
function createPreviewOnsetAnalysis(buffer) {
  var sr = buffer.sampleRate, hop = Math.max(1, Math.round(sr * 0.003));
  var size = Math.pow(2, Math.round(Math.log2(sr * 0.023)));
  size = Math.max(64, Math.min(4096, size));
  var bins = size / 2 + 1, channels = Math.min(2, buffer.numberOfChannels);
  var samples = [], previous = [], win = new Float32Array(size);
  for (var ch = 0; ch < channels; ch++) {
    samples.push(buffer.getChannelData(ch)); previous.push(new Float32Array(bins));
  }
  for (var i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1));
  return { sr: sr, hop: hop, size: size, bins: bins, channels: channels,
    samples: samples, previous: previous, win: win,
    values: new Float32Array(Math.ceil(buffer.length / hop)),
    re: new Float32Array(size), im: new Float32Array(size), frame: 0, peak: 0, data: null };
}

// A checkpoint contains the last spectra as well as the output and next frame.
// Cancellation stops this runner; retaining the checkpoint permits exact resume.
async function computePreviewOnset(buffer, cancelled, checkpoint) {
  var job = checkpoint || createPreviewOnsetAnalysis(buffer);
  if (job.data) return job.data;
  var sr = job.sr, hop = job.hop, size = job.size, bins = job.bins, channels = job.channels;
  var samples = job.samples, previous = job.previous, win = job.win;
  var values = job.values, re = job.re, im = job.im;
  var deadline = Date.now() + 12;
  for (var frame = job.frame; frame < values.length; frame++) {
    if (cancelled()) return null;
    var strength = 0, start = frame * hop - size / 2;
    for (var c = 0; c < channels; c++) {
      for (var j = 0; j < size; j++) {
        var index = start + j;
        re[j] = (index >= 0 && index < buffer.length ? samples[c][index] : 0) * win[j];
        im[j] = 0;
      }
      window.taikoFFT(re, im);
      for (var b = 1; b < bins; b++) {
        var magnitude = Math.sqrt(re[b] * re[b] + im[b] * im[b]) / size;
        // Fixed noise floor and compression; no viewport-dependent gain.
        var energy = Math.log1p(100 * Math.max(0, magnitude - 0.00001));
        strength += Math.max(0, energy - previous[c][b]);
        previous[c][b] = energy;
      }
    }
    values[frame] = strength;
    job.peak = Math.max(job.peak, strength);
    job.frame = frame + 1;
    if (Date.now() >= deadline) {
      await new Promise(function(resolve) { setTimeout(resolve, 0); });
      deadline = Date.now() + 12;
    }
  }
  if (cancelled()) return null;
  if (job.peak > 0) for (var k = 0; k < values.length; k++) values[k] /= job.peak;
  job.data = { values: values, stepMs: hop * 1000 / sr, durationMs: buffer.length * 1000 / sr };
  return job.data;
}

function createElectronPreviewOnset() {
  var buffer = null, generation = 0, running = false, checkpoint = null;
  var state = { data: null, status: 'empty' };
  var reset = function() {
    generation++; buffer = null; running = false; checkpoint = null;
    state = { data: null, status: 'empty' };
  };
  return {
    reset: reset,
    suspend: function() {
      if (running) { generation++; running = false; }
    },
    sync: function(audio) {
      var next = audio.decodedBuffer;
      if (next !== buffer) { reset(); buffer = next; }
      if (!buffer) { state = { data: null, status: audio.loadState }; return state; }
      if (running || state.status === 'ready' || state.status === 'error') return state;
      var token = generation;
      try {
        if (!checkpoint) checkpoint = createPreviewOnsetAnalysis(buffer);
      } catch (error) {
        state = { data: null, status: 'error' }; return state;
      }
      running = true; state = { data: null, status: 'loading' };
      computePreviewOnset(buffer, function() { return token !== generation; }, checkpoint).then(function(data) {
        if (token === generation) {
          running = false; checkpoint = null;
          state = { data: data, status: 'ready' };
        }
      }).catch(function() {
        if (token === generation) {
          running = false; checkpoint = null; state = { data: null, status: 'error' };
        }
      });
      return state;
    }
  };
}
