// ホイール入力や音源操作から独立した、表示モード別のグリッド時刻計算。
function createElectronPreviewGridTiming() {
  var firstOffsets = new WeakMap();

  // 赤線は読み込み時に時刻順に並ぶ。曲の長さではなく赤線数に対して検索する。
  function pointIndex(red, time) {
    var lo = 0, hi = red.length;
    while (lo < hi) {
      var mid = (lo + hi) >>> 1;
      if (red[mid].time <= time) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }

  function stableOffset(red, index) {
    if (index !== 0) return red[index].time;
    var point = red[0];
    var cached = firstOffsets.get(red);
    if (!cached || cached.time !== point.time || cached.beatLength !== point.beatLength) {
      cached = { time: point.time, beatLength: point.beatLength,
        offset: getStableWheelTimingOffset(point, 0) };
      firstOffsets.set(red, cached);
    }
    return cached.offset;
  }

  return function calculateGridSeekTime({ displayMode, currentTime, timingPoints, beatDivisor,
    direction, amount = 1 }) {
    var red = timingPoints;
    var fallback = currentTime + direction * amount * 100;
    if (!red || !red.length || !(beatDivisor > 0) || !Number.isFinite(beatDivisor)) return fallback;
    var index = pointIndex(red, currentTime);
    if (displayMode === 'lazer' && direction < 0 && red[index].time === currentTime) {
      index = pointIndex(red, currentTime - 1);
    }
    var point = red[index];
    var tick = point.beatLength / beatDivisor;
    if (!Number.isFinite(point.time) || !Number.isFinite(tick) || !(tick > 0)) return fallback;

    if (displayMode !== 'lazer') {
      var target = currentTime + direction * Math.trunc(tick) * amount;
      return getStableWheelSeekIntegerAtOffset(target, currentTime, stableOffset(red, index), tick);
    }

    // EditorClock.seek() の順序を維持する。加速量も seekAmount に含める。
    var seekAmount = tick * amount;
    var relative = currentTime + direction * seekAmount - point.time;
    var closestBeat = direction > 0
      ? Math.floor(relative / seekAmount) : Math.ceil(relative / seekAmount);
    var seekTime = point.time + closestBeat * seekAmount;
    var next = red[index + 1];
    if (next && seekTime > next.time) seekTime = next.time;
    if (Math.abs(currentTime - seekTime) <= 0.5) {
      closestBeat += direction > 0 ? 1 : -1;
      seekTime = point.time + closestBeat * seekAmount;
    }
    if (index !== 0 && seekTime < point.time) seekTime = point.time;
    return seekTime;
  };
}
