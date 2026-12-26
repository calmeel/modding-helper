// Modding Helper — Copyright (c) 2026 calmeel
// SPDX-License-Identifier: GPL-3.0-only
// Spectrogram behavior aligned with Spek 0.8.5; modified implementation,
// 2026-12-06. Upstream authors/notices: THIRD_PARTY_NOTICES.md.
// スペクトログラム（音声の周波数成分の時間変化）を描くコア。
// exe 専用タブから使う。Spek 0.8.5 の数値・表示条件を参照（THIRD_PARTY_NOTICES.md）。
//
// モッディング用途の主眼は「高音がどこでカットされているか」の可視化。
// 低品質な MP3 の再エンコード（例: 128kbps で 16kHz 以上がバッサリ落ちる）を目で見つける。

// Size-dependent permutation and double-precision twiddles are prepared once.
// Keep the original recurrence so cached coefficients retain its rounding.
const taikoFFTPlans = new Map();
function createTaikoFFTPlan(n) {
  if (!Number.isInteger(n) || n < 2 || n > 32768 || (n & (n - 1))) {
    throw new RangeError('FFT size must be a power of two between 2 and 32768');
  }
  const swaps = [], stages = [];
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) swaps.push(i, j);
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    const real = new Float64Array(len / 2), imaginary = new Float64Array(len / 2);
    let cr = 1, ci = 0;
    for (let k = 0; k < len / 2; k++) {
      real[k] = cr; imaginary[k] = ci;
      const ncr = cr * wr - ci * wi;
      ci = cr * wi + ci * wr; cr = ncr;
    }
    stages.push({ half: len / 2, real, imaginary });
  }
  return { swaps: new Uint32Array(swaps), stages };
}

// In-place radix-2 FFT. Validated sizes bound the cache to 15 small plans.
function taikoFFT(re, im) {
  const n = re.length;
  let plan = taikoFFTPlans.get(n);
  if (!plan) { plan = createTaikoFFTPlan(n); taikoFFTPlans.set(n, plan); }
  const swaps = plan.swaps;
  for (let p = 0; p < swaps.length; p += 2) {
    const i = swaps[p], j = swaps[p + 1];
    const tr = re[i]; re[i] = re[j]; re[j] = tr;
    const ti = im[i]; im[i] = im[j]; im[j] = ti;
  }
  for (const stage of plan.stages) {
    const half = stage.half, real = stage.real, imaginary = stage.imaginary;
    for (let i = 0; i < n; i += half * 2) {
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, cr = real[k], ci = imaginary[k];
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

// Spek の表示範囲。FFT長による正規化のみで、片側振幅・窓ゲインの補正はしない。
const TAIKO_SPEC_FLOOR_DB = -120;
const TAIKO_SPEC_CEIL_DB = 0;

// AudioBuffer からスペクトログラム行列を作る。
//   opts.fftSize    … FFT長（2のべき乗。既定 2048 → 周波数分解能 約21Hz@44.1k）
//   opts.targetCols … 時間区間数（表示幅のCSSピクセル数）
//   opts.channel    … 0始まりのチャンネル。Spekと同じく既定はチャンネル1。
// Hann窓のビン中心フルスケール正弦波は約 -12.05 dB（2048点）。
// 戻り値: { cols, bins, mag (Float32Array cols*bins, 0..1 正規化済), sampleRate, duration, nyquist }
function* taikoSpectrogramFrames(audioBuffer, opts) {
  opts = opts || {};
  const fftSize = opts.fftSize || 2048;
  const targetCols = opts.targetCols == null ? 1600 : opts.targetCols;
  const channel = opts.channel == null ? 0 : opts.channel;
  // Preview tiles use a global sample grid and centered windows. Full-song
  // rendering retains Spek's interval/trailing-window convention below.
  const hop = opts.hopSamples;
  const firstColumn = opts.firstColumn || 0;
  if (!Number.isInteger(fftSize) || fftSize < 2 || fftSize > 32768 || (fftSize & (fftSize - 1))) {
    throw new RangeError('FFT size must be a power of two between 2 and 32768');
  }
  if (!Number.isInteger(targetCols) || targetCols < 1 ||
      !Number.isInteger(channel) || channel < 0 || channel >= audioBuffer.numberOfChannels) {
    throw new RangeError('Invalid spectrogram columns or channel');
  }
  if (hop != null && (!Number.isSafeInteger(hop) || hop < 1 ||
      !Number.isSafeInteger(firstColumn) || firstColumn < 0)) throw new RangeError('Invalid spectrogram tile');
  const floorDb = TAIKO_SPEC_FLOOR_DB, ceilDb = TAIKO_SPEC_CEIL_DB;

  const sr = audioBuffer.sampleRate;
  const total = audioBuffer.length;
  const samples = audioBuffer.getChannelData(channel);
  const bins = fftSize / 2 + 1; // DCとナイキストを含む。
  const cols = hop != null ? Math.max(0, Math.min(targetCols, Math.ceil(total / hop) - firstColumn))
    : total ? Math.min(targetCols, total) : 0;

  // Hann窓（スペクトル漏れを抑える）
  const win = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (fftSize - 1));

  const re = new Float32Array(fftSize), im = new Float32Array(fftSize);
  const mag = new Float32Array(cols * bins);
  const sums = new Float64Array(bins);
  const range = ceilDb - floorDb;                 // 120

  for (let cidx = 0; cidx < cols; cidx++) {
    const begin = hop != null ? (firstColumn + cidx) * hop : Math.floor(cidx * total / cols);
    const end = hop != null ? Math.min(total, begin + hop) : Math.floor((cidx + 1) * total / cols);
    const count = Math.max(1, Math.floor((end - begin) / fftSize));
    sums.fill(0);
    // Spek: 区間内の非重複FFTをdB領域で平均する。区間が窓より短ければ
    // 区間末尾で1回、直前のサンプルも使う。音源より前だけをゼロで埋める。
    for (let frame = 0; frame < count; frame++) {
      const frameEnd = end - begin < fftSize
        ? hop != null ? Math.floor(begin + hop / 2 + fftSize / 2) : end
        : begin + (frame + 1) * fftSize;
      for (let i = 0; i < fftSize; i++) {
        const index = frameEnd - fftSize + i;
        re[i] = (index < 0 || index >= total ? 0 : samples[index]) * win[i];
        im[i] = 0;
      }
      taikoFFT(re, im);
      for (let b = 0; b < bins; b++) {
        sums[b] += 10 * Math.log10((re[b] * re[b] + im[b] * im[b]) / (fftSize * fftSize));
      }
    }
    const base = cidx * bins;
    for (let b = 0; b < bins; b++) {
      const db = sums[b] / count;
      mag[base + b] = Math.max(0, Math.min(1, (db - floorDb) / range));
    }
    yield;
  }
  return { cols, bins, mag, sampleRate: sr, duration: total / sr, nyquist: sr / 2,
           floorDb, ceilDb, channel, fftSize };
}

function computeTaikoSpectrogram(audioBuffer, opts) {
  const frames = taikoSpectrogramFrames(audioBuffer, opts);
  let step;
  do { step = frames.next(); } while (!step.done);
  return step.value;
}

// 長い音源でもUIを止めず、音源・チャンネル・表示幅の変更で旧解析を中止する。
async function computeTaikoSpectrogramAsync(audioBuffer, opts) {
  const frames = taikoSpectrogramFrames(audioBuffer, opts);
  let nextYield = Date.now() + 12;
  while (true) {
    if (opts && opts.shouldCancel && opts.shouldCancel()) {
      frames.return();
      const error = new Error('Spectrogram analysis cancelled');
      error.name = 'AbortError';
      throw error;
    }
    const step = frames.next();
    if (step.done) return step.value;
    if (Date.now() >= nextYield) {
      await new Promise(resolve => setTimeout(resolve, 0));
      nextYield = Date.now() + 12;
    }
  }
}

// Spek既定のSoX配色の伝達関数。256段に量子化せず解析値から直接RGBへ変換。
// 数値仕様の参照: https://github.com/alexkay/spek/tree/v0.8.5/src
function taikoSpectrogramColor(level, colorMap) {
  const t = Math.max(0, Math.min(1, level));
  let rgb;
  if (colorMap === 'alt') {
    // SpekのSpectrum配色。波長位置を区分線形補間し、暗部の強度を補正する。
    const p = t * 0.6625;
    const knots = [[0, 2 / 3, 0, 1], [0.15, 0, 0, 1], [0.275, 0, 1, 1],
      [0.325, 0, 1, 0], [0.5, 1, 1, 0], [0.6625, 1, 0, 0]];
    let k = 0;
    while (k < knots.length - 2 && p > knots[k + 1][0]) k++;
    const a = knots[k], b = knots[k + 1];
    const fraction = (p - a[0]) / (b[0] - a[0]);
    rgb = [1, 2, 3].map(c => (a[c] + fraction * (b[c] - a[c])) * Math.min(1, p / 0.1));
  } else {
    const rise = (start, end) => Math.sin(Math.max(0, Math.min(1, (t - start) / (end - start))) * Math.PI / 2);
    rgb = [rise(0.13, 0.73), rise(0.60, 0.91),
      t < 0.60 ? Math.sin(t * Math.PI / 0.60) / 2 : Math.max(0, (t - 0.78) / 0.22)];
  }
  return rgb.map(value => Math.round(value * 255));
}

function taikoSpectrogramLayout(canvas) {
  const wrap = canvas.parentElement || canvas;
  const width = Math.max(320, canvas.clientWidth || wrap.clientWidth ||
    (wrap.parentElement && wrap.parentElement.clientWidth) || 800);
  // 添付のSpek既定表示の描画領域に合わせ、グラフ本体を横5:縦3に保つ。
  // 軸・凡例の余白は比率に含めない。高さをcanvasのbitmap寸法から逆算しない。
  const plotWidth = Math.floor(width - 152);
  const plotHeight = plotWidth * 3 / 5;
  return { width, height: plotHeight + 32,
    plot: { left: 70, top: 8, width: plotWidth, height: plotHeight } };
}

function sizeTaikoSpectrogram(canvas) {
  const layout = taikoSpectrogramLayout(canvas);
  if (canvas.parentElement && canvas.parentElement.style) {
    canvas.parentElement.style.height = layout.height + 'px';
  }
  return layout;
}

function taikoSpectrogramColumns(canvas) {
  return sizeTaikoSpectrogram(canvas).plot.width;
}

// スペクトログラムをキャンバスへ描く。X=時間 / Y=周波数（下が0Hz、上がナイキスト）。
//   data … computeTaikoSpectrogram の戻り値
function drawTaikoSpectrogram(canvas, data, opts) {
  opts = opts || {};
  const layout = sizeTaikoSpectrogram(canvas);
  const cssW = layout.width, cssH = layout.height;
  const dpr = window.devicePixelRatio || 1;
  // Build a complete frame away from the visible canvas. Resizing the visible
  // bitmap only happens immediately before presenting that completed frame.
  const frame = drawTaikoSpectrogram._frame || (drawTaikoSpectrogram._frame = document.createElement('canvas'));
  frame.width = Math.round(cssW * dpr); frame.height = Math.round(cssH * dpr);
  const ctx = frame.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const present = function() {
    if (canvas.width !== frame.width) canvas.width = frame.width;
    if (canvas.height !== frame.height) canvas.height = frame.height;
    const visible = canvas.getContext('2d');
    visible.save();
    visible.setTransform(1, 0, 0, 1, 0, 0);
    visible.globalCompositeOperation = 'copy';
    visible.drawImage(frame, 0, 0);
    visible.restore();
  };

  const plot = layout.plot;
  ctx.fillStyle = "#000";
  ctx.fillRect(plot.left, plot.top, plot.width, plot.height);

  if (!data || !data.cols) {
    ctx.fillStyle = "#666"; ctx.font = getAppCanvasUiFont("13px sans-serif");
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(opts.emptyText || "No audio", cssW / 2, cssH / 2);
    present();
    return;
  }

  const maxFreq = data.nyquist;
  const topBin = data.bins;

  // いったん cols × topBin のビットマップを作り、プロット領域へ拡大転写する。
  // Y は上が高周波になるよう反転（画像の行0＝最上段＝maxFreq）。
  const img = ctx.createImageData(data.cols, topBin);
  const px = img.data;
  for (let x = 0; x < data.cols; x++) {
    const base = x * data.bins;
    for (let b = 0; b < topBin; b++) {
      const v = data.mag[base + b];
      const color = taikoSpectrogramColor(v, opts.colorMap);
      const row = topBin - 1 - b;               // 反転
      const o = (row * data.cols + x) * 4;
      px[o]     = color[0];
      px[o + 1] = color[1];
      px[o + 2] = color[2];
      px[o + 3] = 255;
    }
  }
  // createImageBitmap は同期で使えないので、一時キャンバス経由で拡大する
  const tmp = drawTaikoSpectrogram._tmp || (drawTaikoSpectrogram._tmp = document.createElement("canvas"));
  tmp.width = data.cols; tmp.height = topBin;
  tmp.getContext("2d").putImageData(img, 0, 0);
  // SpekのwxImage::Scaleの既定と同じ最近傍補間。RGBの混色でカットオフをぼかさない。
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, data.cols, topBin, plot.left, plot.top, plot.width, plot.height);

  // 周波数の目盛り（横のうすい線＋「20 kHz」形式のラベル）。
  // 最上端はナイキスト周波数（=表示上限。44.1k→22.05kHz / 48k→24kHz）を必ず打つ。
  ctx.font = getAppCanvasUiFont("12px sans-serif");
  ctx.textBaseline = "middle";
  ctx.lineWidth = 1;
  const stepHz = maxFreq > 12000 ? 5000 : (maxFreq > 4000 ? 2000 : 1000);
  const freqTicks = [];
  for (let f = 0; f < maxFreq - stepHz * 0.35; f += stepHz) freqTicks.push(f);
  freqTicks.push(maxFreq);                         // 最上端＝ナイキスト
  const fmtKHz = function (hz) {
    const k = hz / 1000;
    // 端数があるレート（22.05kHz 等）は小数1桁、割り切れるものは整数で
    return (Math.abs(k - Math.round(k)) < 0.05 ? String(Math.round(k)) : k.toFixed(2)) + " kHz";
  };
  for (let i = 0; i < freqTicks.length; i++) {
    const f = freqTicks[i];
    const y = plot.top + plot.height * (1 - f / maxFreq);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(plot.left, Math.round(y) + 0.5);
    ctx.lineTo(plot.left + plot.width, Math.round(y) + 0.5);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "right";
    ctx.fillText(fmtKHz(f), plot.left - 6, y);
  }

  // 時間の目盛り（縦ラベル）
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  const dur = data.duration;
  const tStep = dur > 180 ? 30 : (dur > 60 ? 15 : (dur > 20 ? 5 : 2));
  const pad2 = function (n) { n = Math.floor(n); return (n < 10 ? "0" : "") + n; };
  for (let t = 0; t <= dur; t += tStep) {
    const x = plot.left + plot.width * (t / dur);
    ctx.fillStyle = "#fff";
    ctx.fillText(pad2(t / 60) + ":" + pad2(t % 60), x, plot.top + plot.height + 4);
  }

  // ── 右側の dB グラデーション凡例（Spek 風）──
  //   上=0dB（明るい）→ 下=floorDb（暗い）。本体と同じ伝達関数で塗る。
  const barX = plot.left + plot.width + 14, barW = 12;
  const barTop = plot.top, barH = plot.height;
  for (let i = 0; i < barH; i++) {
    const v = 1 - i / (barH - 1);                 // 上が 1（0dB）
    const color = taikoSpectrogramColor(v, opts.colorMap);
    ctx.fillStyle = "rgb(" + color.join(',') + ")";
    ctx.fillRect(barX, barTop + i, barW, 1);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1;
  ctx.strokeRect(barX + 0.5, barTop + 0.5, barW, barH);
  ctx.fillStyle = "#b8b8c2";
  ctx.font = getAppCanvasUiFont("10px sans-serif");
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const dbStep = 20;
  for (let db = data.ceilDb; db >= data.floorDb - 1; db -= dbStep) {
    const y = barTop + barH * (data.ceilDb - db) / (data.ceilDb - data.floorDb);
    ctx.fillText(db + " dB", barX + barW + 4, y);
  }

  // 再生ヘッド用に、他グラフと同じジオメトリを残す（分離窓・追従バーが使える）
  canvas.__playheadGeom = { plot, viewStart: 0, viewEnd: dur * 1000 };
  present();
}

if (typeof window !== "undefined") {
  window.computeTaikoSpectrogram = computeTaikoSpectrogram;
  window.computeTaikoSpectrogramAsync = computeTaikoSpectrogramAsync;
  window.taikoSpectrogramColumns = taikoSpectrogramColumns;
  window.drawTaikoSpectrogram = drawTaikoSpectrogram;
}
