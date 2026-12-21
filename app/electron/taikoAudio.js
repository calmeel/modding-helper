// 音域の違う短いクリックを合成する。録音音源は使わない。
function createTaikoDefaultBuffer(ctx, kind) {
  const don = kind === 'don';
  // 連打でも余韻が重なりにくい長さ。末尾はフェードしてクリックを避ける。
  const duration = don ? 0.060 : 0.045;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  // ドンは丸い木片風、カツは明るいクリック。低い胴鳴りや音程変化は付けない。
  const modes = don
    ? [[650, 0.64, 0.012], [1370, 0.25, 0.008], [2310, 0.10, 0.005]]
    : [[1850, 0.40, 0.009], [3170, 0.22, 0.006], [4630, 0.08, 0.004]];
  let seed = don ? 0x13579bdf : 0x2468ace;
  let low = 0, body = 0, peak = 0;
  const lowAlpha = 1 - Math.exp(-2 * Math.PI * (don ? 2800 : 6500) / ctx.sampleRate);
  const bodyAlpha = 1 - Math.exp(-2 * Math.PI * (don ? 450 : 1600) / ctx.sampleRate);
  for (let i = 0; i < samples.length; i++) {
    const t = i / ctx.sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += lowAlpha * (noise - low);
    body += bodyAlpha * (low - body);
    let value = (low - body) * (don ? 0.22 : 0.65) * Math.exp(-t / (don ? 0.006 : 0.005));
    for (const [frequency, amplitude, decay] of modes) {
      value += amplitude * Math.sin(2 * Math.PI * frequency * t) * Math.exp(-t / decay);
    }
    const attack = 1 - Math.exp(-t / 0.0005);
    const release = Math.min(1, (duration - t) / 0.006);
    samples[i] = value * attack * release;
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  // 音量はキットの共通ゲインで制御し、波形は余裕を残して正規化する。
  if (peak) for (let i = 0; i < samples.length; i++) samples[i] *= 0.98 / peak;
  return buffer;
}

// 発音前の予約は即座に取り消し、鳴っている音だけ短くフェードして切る。
function stopTaikoHitSource(ctx, source, hit) {
  const now = ctx.currentTime;
  try {
    if (hit.when > now) { source.stop(now); return; }
    hit.gain.gain.cancelScheduledValues(now);
    hit.gain.gain.setValueAtTime(hit.gain.gain.value, now);
    hit.gain.gain.linearRampToValueAtTime(0, now + 0.008);
    source.stop(now + 0.008);
  } catch (_) {}
}

// ドン/カツを区別するクリック音を Web Audio で合成する。音源ファイル不要。
function createTaikoHitSynth(extCtx) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx && !extCtx) return null;
  const ctx = extCtx || new Ctx();   // 外部 ctx があれば共用（音楽と時計を揃えるため）
  const master = ctx.createGain();       // 音量マスター
  master.gain.value = 1;
  master.connect(ctx.destination);
  const activeSources = new Map();
  const trackSource = (source, gain, when) => {
    activeSources.set(source, { gain, when });
    source.onended = () => { activeSources.delete(source); source.disconnect(); gain.disconnect(); };
    return source;
  };
  const stopAll = () => {
    for (const [source, hit] of activeSources) {
      stopTaikoHitSource(ctx, source, hit);
    }
    activeSources.clear();
  };
  const buffers = {};
  let disposed = false;
  const at = (when) => (when && when > ctx.currentTime ? when : ctx.currentTime);
  const play = (kind, big, when, volume) => {
    if (disposed || volume === 0) return;
    const t = at(when);
    if (!buffers[kind]) buffers[kind] = createTaikoDefaultBuffer(ctx, kind);
    const src = ctx.createBufferSource();
    src.buffer = buffers[kind];
    const g = ctx.createGain();
    trackSource(src, g, t);
    g.gain.value = (big ? 1 : 0.92) * volume;
    src.connect(g);
    g.connect(master);
    src.start(t);
  };
  const don = (big, when, volume = 1) => play('don', big, when, volume);
  const kat = (big, when, volume = 1) => play('kat', big, when, volume);
  const resume = () => { if (ctx.state === "suspended") ctx.resume(); };
  const setVolume = (v) => { master.gain.value = Math.max(0, Math.min(1, v)); };
  const dispose = () => { disposed = true; stopAll(); master.disconnect(); };
  return { don, kat, resume, setVolume, stopAll, dispose, ctx };
}

// ユーザーが選択したローカル音源から効果音キットを作る。
//   soundMap: { don?, kat?, donBig?, katBig? }（各 data:URL または候補配列）
// createTaikoHitSynth と同じ { don(big), kat(big), resume } を返す。
function createTaikoSampleKit(soundMap, extCtx) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if ((!Ctx && !extCtx) || !soundMap) return null;
  const ctx = extCtx || new Ctx();   // 外部 ctx があれば共用（音楽と時計を揃えるため）
  const master = ctx.createGain();       // 音量マスター
  master.gain.value = 1;
  master.connect(ctx.destination);
  const fallback = createTaikoHitSynth(ctx);
  let disposed = false;
  const activeSources = new Map();
  const stopAll = () => {
    if (fallback) fallback.stopAll();
    for (const [source, hit] of activeSources) {
      stopTaikoHitSource(ctx, source, hit);
    }
    activeSources.clear();
  };
  const buffers = { don: null, kat: null, donBig: null, katBig: null };
  const ready = Promise.all(Object.keys(buffers).map(async key => {
    const candidates = Array.isArray(soundMap[key]) ? soundMap[key] : [soundMap[key]];
    for (const url of candidates) {
      if (!url || disposed) break;
      try {
        const response = await fetch(url);
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        if (!disposed) buffers[key] = buffer;
        break;
      } catch (_) { /* Try the next format, then the default for this hit type. */ }
    }
  })).then(() => ({
    available: Object.values(buffers).filter(Boolean).length,
    defaultCount: [!buffers.don, !buffers.kat, !(buffers.donBig || buffers.don),
      !(buffers.katBig || buffers.kat)].filter(Boolean).length,
  }));
  const play = (buf, vol, when) => {
    if (!buf || disposed) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    const t = when && when > ctx.currentTime ? when : ctx.currentTime;
    activeSources.set(src, { gain: g, when: t });
    src.onended = () => { activeSources.delete(src); src.disconnect(); g.disconnect(); };
    g.gain.value = vol;
    src.connect(g); g.connect(master);
    src.start(t);
  };
  return {
    don: (big, when, volume = 1) => {
      if (disposed || volume === 0) return;
      const buffer = big && buffers.donBig ? buffers.donBig : buffers.don;
      if (buffer) play(buffer, (big ? 1.0 : 0.85) * volume, when);
      else if (fallback) fallback.don(big, when, volume);
    },
    kat: (big, when, volume = 1) => {
      if (disposed || volume === 0) return;
      const buffer = big && buffers.katBig ? buffers.katBig : buffers.kat;
      if (buffer) play(buffer, (big ? 1.0 : 0.85) * volume, when);
      else if (fallback) fallback.kat(big, when, volume);
    },
    resume: () => { if (ctx.state === "suspended") ctx.resume(); },
    setVolume: (v) => {
      master.gain.value = Math.max(0, Math.min(1, v));
      if (fallback) fallback.setVolume(v);
    },
    stopAll,
    dispose: () => { disposed = true; stopAll(); master.disconnect(); if (fallback) fallback.dispose(); },
    ready,
    ctx
  };
}

if (typeof window !== "undefined") {
  window.parseTaikoNotes = parseTaikoNotes;
  window.assignTaikoComboNumbers = assignTaikoComboNumbers;
  window.taikoDrumRollTickTimes = taikoDrumRollTickTimes;
  window.taikoSwellRequiredHits = taikoSwellRequiredHits;
  window.taikoSwellHitTimes = taikoSwellHitTimes;
  window.taikoSwellRemainingHits = taikoSwellRemainingHits;
  window.resolveTaikoBreakRegions = resolveTaikoBreakRegions;
  window.parseTaikoRedTiming = parseTaikoRedTiming;
  window.getTaikoMeasureBeat = getTaikoMeasureBeat;
  window.parseTaikoTimelineMarks = parseTaikoTimelineMarks;
  window.parseTaikoTimingInfoPoints = parseTaikoTimingInfoPoints;
  window.getTaikoTimingInfoAt = getTaikoTimingInfoAt;
  window.getTaikoDominantBpm = getTaikoDominantBpm;
  window.getTaikoEqualSpeedPxPerMs = getTaikoEqualSpeedPxPerMs;
  window.applyTaikoNoteVelocities = applyTaikoNoteVelocities;
  window.applyTaikoStableSwellTimings = applyTaikoStableSwellTimings;
  window.buildTaikoBarlines = buildTaikoBarlines;
  window.buildTaikoBarlinesByMode = buildTaikoBarlinesByMode;
  window.drawTaikoProgressBar = drawTaikoProgressBar;
  window.drawTaikoSpread = drawTaikoSpread;
  window.createTaikoHitSynth = createTaikoHitSynth;
  window.createTaikoSampleKit = createTaikoSampleKit;
}
