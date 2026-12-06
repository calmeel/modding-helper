function previewSpectrogramFrequencyRatio(frequency, nyquist) {
  return Math.log1p(frequency / 700) / Math.log1p(nyquist / 700);
}

function previewSpectrogramFrequencyAt(ratio, nyquist) {
  return 700 * Math.expm1(ratio * Math.log1p(nyquist / 700));
}

// Each output pixel retains the maximum magnitude of all FFT cells it covers.
// Map bin cells, not just their centers, so narrow tones survive downsampling
// and low frequencies stay continuous when a Mel row is narrower than one bin.
function createPreviewSpectrogramBitmap(data, colorMap, height) {
  var canvas = document.createElement('canvas');
  canvas.width = data.cols; canvas.height = height;
  var ctx = canvas.getContext('2d'), image = ctx.createImageData(data.cols, height);
  var binHz = data.nyquist / (data.bins - 1);
  for (var y = 0; y < height; y++) {
    var lowHz = previewSpectrogramFrequencyAt(1 - (y + 1) / height, data.nyquist);
    var highHz = previewSpectrogramFrequencyAt(1 - y / height, data.nyquist);
    var first = Math.max(0, Math.ceil(lowHz / binHz - 0.5));
    var last = Math.min(data.bins - 1, Math.floor(highHz / binHz + 0.5));
    for (var x = 0; x < data.cols; x++) {
      var peak = 0, base = x * data.bins;
      for (var bin = first; bin <= last; bin++) peak = Math.max(peak, data.mag[base + bin]);
      // Analysis magnitudes already map -120..0 dB to 0..1.
      var rgb = window.taikoSpectrogramColor(peak, colorMap);
      var offset = (y * data.cols + x) * 4;
      image.data[offset] = rgb[0]; image.data[offset + 1] = rgb[1]; image.data[offset + 2] = rgb[2];
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// A whole-song base remains available at every timestamp. Fixed sample-aligned
// detail tiles refine the viewport; their LRU retention is bounded to 24 tiles.
function createElectronPreviewSpectrogram(source) {
  var cache = new Map(), wanted = [], wantedKeys = new Set();
  var buffer = null, channel = -1, generation = 0, running = false, paused = true;
  var overview = null, overviewFailed = false;
  var tileColumns = 256, maxTiles = 24;
  var clear = function() {
    generation++; cache.clear(); wanted = []; wantedKeys.clear();
    overview = null; overviewFailed = false;
  };
  var pump = async function() {
    if (running || paused) return;
    running = true;
    try {
      while (!paused && buffer) {
        if (!overview && !overviewFailed) {
          // At most 8192 columns (about 32 MiB of magnitudes), independent of
          // viewport and zoom. Centered windows share the detail time origin.
          var baseToken = generation, baseBuffer = buffer, baseChannel = channel;
          var baseHop = Math.max(1024, Math.pow(2, Math.ceil(Math.log2(baseBuffer.length / 8192))));
          var baseCancelled = function() { return paused || baseToken !== generation; };
          try {
            var baseData = await window.computeTaikoSpectrogramAsync(baseBuffer, {
              fftSize: 2048, targetCols: Math.max(1, Math.ceil(baseBuffer.length / baseHop)),
              channel: baseChannel, hopSamples: baseHop, firstColumn: 0,
              shouldCancel: baseCancelled
            });
            if (!baseCancelled()) overview = { data: baseData, hop: baseHop, canvas: null };
          } catch (error) {
            if (!baseCancelled()) overviewFailed = true;
          }
          if (baseCancelled()) continue;
        }
        var job = wanted.find(function(item) { return !cache.has(item.key); });
        if (!job) break;
        var token = generation, selectedBuffer = buffer, selectedChannel = channel;
        var cancelled = function() { return paused || token !== generation || !wantedKeys.has(job.key); };
        try {
          var data = await window.computeTaikoSpectrogramAsync(selectedBuffer, {
            fftSize: 2048, targetCols: tileColumns, channel: selectedChannel,
            hopSamples: job.hop, firstColumn: job.index * tileColumns, shouldCancel: cancelled
          });
          if (!cancelled()) cache.set(job.key, { data: data, canvas: null });
        } catch (error) {
          if (!cancelled()) cache.set(job.key, { error: true });
        }
        while (cache.size > maxTiles) {
          var oldest = Array.from(cache.keys()).find(function(key) { return !wantedKeys.has(key); });
          if (!oldest) break;
          cache.delete(oldest);
        }
        // Yield between tiles even if a small FFT batch did not use its budget.
        await new Promise(function(resolve) { setTimeout(resolve, 0); });
      }
    } finally { running = false; }
  };
  var bitmap = function(entry, colorMap, height) {
    var imageKey = [colorMap, height].join('|');
    if (entry.canvas && entry.imageKey === imageKey) return entry.canvas;
    entry.canvas = createPreviewSpectrogramBitmap(entry.data, colorMap, height);
    entry.imageKey = imageKey;
    return entry.canvas;
  };
  return {
    reset: function() { buffer = null; channel = -1; clear(); },
    suspend: function() { paused = true; wanted = []; wantedKeys.clear(); },
    view: function(startMs, endMs, pxPerMs, height) {
      paused = false;
      var state = source.snapshot();
      if (buffer !== state.buffer || channel !== state.channel) {
        buffer = state.buffer; channel = state.channel; clear();
      }
      if (!buffer) {
        if (state.status === 'idle') source.load(state.url).catch(function() {});
        return { status: state.status === 'idle' ? 'loading' : state.status, decoding: true, tiles: [] };
      }
      var sr = buffer.sampleRate, durationMs = buffer.length * 1000 / sr;
      var minHop = Math.max(1, (endMs - startMs) * sr / 1000 / (20 * tileColumns));
      var hop = Math.max(Math.pow(2, Math.ceil(Math.log2(minHop))),
        Math.pow(2, Math.floor(Math.log2(sr / (1000 * pxPerMs)))));
      var tileMs = tileColumns * hop * 1000 / sr;
      var start = Math.max(0, startMs), end = Math.min(durationMs, endMs);
      wanted = []; wantedKeys = new Set();
      var tiles = [], missing = false, failed = false;
      if (end > start) {
        var first = Math.floor(start / tileMs), last = Math.ceil(end / tileMs) - 1;
        var maxIndex = Math.ceil(buffer.length / (tileColumns * hop)) - 1;
        for (var i = Math.max(0, first - 1); i <= Math.min(maxIndex, last + 1); i++) {
          var key = hop + '|' + i;
          wanted.push({ key: key, index: i, hop: hop, priority: i >= first && i <= last ? 0 : 1 });
          wantedKeys.add(key);
          var entry = cache.get(key);
          if (entry) { cache.delete(key); cache.set(key, entry); }
          if (i < first || i > last) continue;
          if (!entry) { missing = true; continue; }
          if (entry.error) { failed = true; continue; }
          tiles.push({ canvas: bitmap(entry, state.colorMap, Math.max(1, Math.min(1024, height))),
            startMs: i * tileMs, endMs: (i * tileColumns + entry.data.cols) * hop * 1000 / sr });
        }
        wanted.sort(function(a, b) { return a.priority - b.priority; });
      }
      void pump();
      var background = overview ? {
        canvas: bitmap(overview, state.colorMap, 128), startMs: 0,
        endMs: overview.data.cols * overview.hop * 1000 / sr
      } : null;
      var nyquist = sr / 2;
      var frequencies = [0, 100, 300, 500, 1000, 2000, 5000, 10000];
      var ticks = frequencies.filter(function(hz) { return hz < nyquist; }).concat([nyquist]).map(function(hz) {
        return { hz: hz, ratio: previewSpectrogramFrequencyRatio(hz, nyquist) };
      });
      return { status: failed || overviewFailed ? 'error' : !overview || missing ? 'loading' : 'ready',
        decoding: false, overview: background, tiles: tiles,
        durationMs: durationMs, nyquist: nyquist, channel: channel, colorMap: state.colorMap,
        scale: 'mel', minDb: -120, maxDb: 0, ticks: ticks };
    }
  };
}
