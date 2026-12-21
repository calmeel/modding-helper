// WSOLA: 重なりの波形が似た入力位置を探す。全チャンネルで同じ位置を使う。
function createElectronPreviewStretch(buffer) {
  var sr = buffer.sampleRate, hop = Math.round(sr * 0.02), radius = Math.round(sr * 0.008);
  var channels = [], previous = null;
  for (var c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
  return {
    hop: hop / sr,
    reset: function () { previous = null; },
    position: function (seconds) {
      var target = Math.round(seconds * sr), best = target;
      if (previous != null) {
        var lo = Math.max(0, target - radius), hi = Math.min(buffer.length - hop * 2, target + radius);
        var reference = previous + hop, bestScore = -Infinity;
        var score = function (pos) {
          var dot = 0, a2 = 0, b2 = 0;
          for (var ch = 0; ch < channels.length; ch++) {
            var data = channels[ch];
            for (var i = 0; i < hop; i += 8) {
              var a = data[reference + i] || 0, b = data[pos + i] || 0;
              dot += a * b; a2 += a * a; b2 += b * b;
            }
          }
          // 無音は公称位置を使い、周期波形の同点は公称位置に近い方を優先する。
          if (a2 < 1e-10 || b2 < 1e-10) return -Infinity;
          return dot / Math.sqrt(a2 * b2) - Math.abs(pos - target) * 1e-9;
        };
        for (var p = lo; p <= hi; p += 4) {
          var value = score(p);
          if (value > bestScore) { bestScore = value; best = p; }
        }
        var coarse = best;
        for (var q = Math.max(lo, coarse - 3); q <= Math.min(hi, coarse + 3); q++) {
          var refined = score(q);
          if (refined > bestScore) { bestScore = refined; best = q; }
        }
      }
      previous = best;
      return best / sr;
    }
  };
}

// PCM再生。シーク境界は短いクロスフェードでつなぐ。
function createElectronPreviewAudio(ensureSpreadAudioCtx) {
  var buffer = null, gain = null, voice = null, stretch = null;
  var loadState = 'empty', loadToken = 0, pendingPlay = false;
  var startCtx = 0, startOffset = 0, playing = false, pausedAt = 0;
  var rate = 1, vol = 1, timer = null;
  var FADE = 0.008, LOOKAHEAD = 0.45;
  var listeners = { playing: [], pause: [], ended: [] };
  var emit = function (n) {
    listeners[n].forEach(function (fn) { try { fn(); } catch (_) {} });
  };
  var finishVoice = function (v) {
    if (voice !== v || !v.exhausted || v.nodes.size) return;
    voice = null; v.gain.disconnect();
    if (timer != null) { clearInterval(timer); timer = null; }
    playing = false; pausedAt = buffer.duration; emit('ended');
  };
  var stopVoice = function () {
    if (timer != null) { clearInterval(timer); timer = null; }
    if (!voice) return;
    var old = voice; voice = null;
    var now = old.ctx.currentTime;
    // 完了済みフェードの終点から長いランプにならないよう、停止時刻にも点を置く。
    var level = Math.max(0, Math.min(1, (now - old.started) / FADE));
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(level, now);
    old.gain.gain.linearRampToValueAtTime(0, now + FADE);
    old.nodes.forEach(function (s) {
      // onended の元のハンドラーがソースと粒ごとのゲインを解放する。
      try { s.stop(now + FADE); } catch (_) {}
    });
    if (!old.nodes.size) old.gain.disconnect();
  };
  var addSource = function (v, time, offset, duration, envelope) {
    var s = v.ctx.createBufferSource(); s.buffer = buffer;
    s.connect(envelope || v.gain); v.nodes.add(s);
    s.onended = function () {
      s.disconnect(); if (envelope) envelope.disconnect();
      v.nodes.delete(s);
      if (voice !== v && !v.nodes.size) v.gain.disconnect();
      finishVoice(v);
    };
    s.start(time, offset, duration);
  };
  var pump = function () {
    var v = voice;
    if (!v || v.exhausted) return;
    var ctx = v.ctx, hop = stretch.hop;
    // 遅れた粒を一斉に鳴らさず、時計に対応する入力位置から再開する。
    if (v.next < ctx.currentTime) { v.next = ctx.currentTime; stretch.reset(); }
    var endTime = startCtx + (buffer.duration - startOffset) / rate;
    while (v.next < ctx.currentTime + LOOKAHEAD && v.next < endTime) {
      var nominal = startOffset + (v.next - startCtx) * rate;
      var pos = stretch.position(nominal);
      var length = Math.min(2 * hop, buffer.duration - pos, endTime - v.next);
      if (length <= 0) { v.exhausted = true; break; }
      var g = ctx.createGain(); g.connect(v.gain);
      // start() と AudioParam の時刻のサンプル丸めが異なっても、先頭が既定値1にならない。
      g.gain.value = 0;
      g.gain.setValueAtTime(0, v.next);
      g.gain.linearRampToValueAtTime(1, v.next + Math.min(hop, length / 2));
      g.gain.linearRampToValueAtTime(0, v.next + length);
      addSource(v, v.next, pos, length, g);
      v.next += hop;
    }
    // 先読み完了では停止せず、予約した音の終了を待つ。
    if (v.next >= endTime) v.exhausted = true;
    finishVoice(v);
  };
  var api = {
    seeking: false,
    get readyState() { return buffer ? 4 : 0; },
    get duration() { return buffer ? buffer.duration : NaN; },
    get decodedBuffer() { return buffer; },
    get loadState() { return loadState; },
    get paused() { return !playing; },
    get currentTime() {
      if (!playing) return pausedAt;
      var ctx = ensureSpreadAudioCtx();
      return ctx ? Math.min(buffer.duration, startOffset + (ctx.currentTime - startCtx) * rate) : pausedAt;
    },
    set currentTime(v) {
      v = Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0;
      if (playing) { api.pause(); pausedAt = v; api.play(); }
      else pausedAt = v;
    },
    get volume() { return vol; },
    set volume(v) {
      vol = Math.max(0, Math.min(1, Number(v) || 0));
      if (gain) gain.gain.setTargetAtTime(vol, ensureSpreadAudioCtx().currentTime, 0.005);
    },
    get playbackRate() { return rate; },
    set playbackRate(v) {
      var next = Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 1;
      if (next === rate) return;
      var pos = api.currentTime, wasPlaying = playing;
      if (wasPlaying) api.pause();
      rate = next; pausedAt = pos;
      if (wasPlaying) api.play();
    },
    addEventListener: function (name, fn) { if (listeners[name]) listeners[name].push(fn); },
    setSrc: function (url) {
      var token = ++loadToken;
      stopVoice(); playing = false; pausedAt = 0; buffer = null; stretch = null; pendingPlay = false;
      loadState = url ? 'loading' : 'empty';
      if (!url) return;
      var ctx = ensureSpreadAudioCtx();
      if (!ctx) { loadState = 'error'; return; }
      fetch(url).then(function (r) { return r.arrayBuffer(); })
        .then(function (ab) { return ctx.decodeAudioData(ab); })
        .then(function (b) {
          if (token !== loadToken) return;
          buffer = b; stretch = createElectronPreviewStretch(b); loadState = 'ready';
          if (pendingPlay) { pendingPlay = false; api.play(); }
        }).catch(function () {
          if (token !== loadToken) return;
          loadState = 'error'; pendingPlay = false;
        });
    },
    play: function () {
      var ctx = ensureSpreadAudioCtx();
      if (!ctx || playing) return Promise.resolve();
      if (!buffer) { pendingPlay = true; return Promise.resolve(); }
      stopVoice();
      if (!gain) { gain = ctx.createGain(); gain.connect(ctx.destination); }
      gain.gain.value = vol;
      startOffset = Math.max(0, Math.min(pausedAt, buffer.duration)); startCtx = ctx.currentTime;
      if (startOffset >= buffer.duration) { pausedAt = buffer.duration; emit('ended'); return Promise.resolve(); }
      var v = { ctx: ctx, gain: ctx.createGain(), nodes: new Set(), started: startCtx, next: startCtx, exhausted: false };
      v.gain.connect(gain);
      v.gain.gain.value = 0;
      v.gain.gain.setValueAtTime(0, startCtx);
      v.gain.gain.linearRampToValueAtTime(1, startCtx + FADE);
      voice = v; playing = true;
      if (rate === 1) {
        v.exhausted = true; addSource(v, startCtx, startOffset, buffer.duration - startOffset);
      } else {
        stretch.reset(); pump(); timer = setInterval(pump, 50);
      }
      emit('playing'); return Promise.resolve();
    },
    pause: function () {
      pendingPlay = false;
      if (!playing) return;
      pausedAt = api.currentTime; playing = false; stopVoice(); emit('pause');
    }
  };
  return api;
}
