// Portions based on osu! (lazer): legacy timing-point selection and editor seek;
// osu-framework: Precision.AlmostEquals comparison used by editor seek.
// Copyright (c) ppy Pty Ltd <contact@ppy.sh>. Licensed under the MIT Licence.
// Full upstream notices: ../../third-party-licenses/references/osu-lazer-MIT.txt
// and ../../third-party-licenses/references/osu-framework-MIT.txt
// Source map: ../../third-party-licenses/references/osu-source-references.md
// グリッド時刻用には、小数時刻・緑線・ファイル内の順番を保持する。
function parseElectronPreviewGridTiming(text) {
  var points = [], inSection = false;
  (text || '').split(/\r?\n/).forEach(function(line) {
    var value = line.trim();
    if (value === '[TimingPoints]') { inSection = true; return; }
    if (value.startsWith('[')) { inSection = false; return; }
    if (!inSection || !value || value.startsWith('//')) return;
    var parts = value.split(',');
    if (parts.length < 2) return;
    var time = Number(parts[0]), beatLength = Number(parts[1]);
    var uninherited = parts.length >= 7 ? parseInt(parts[6], 10) : 1;
    if (Number.isFinite(time) && Number.isFinite(beatLength) && (uninherited === 0 || uninherited === 1)) {
      points.push({ time: time, beatLength: beatLength, uninherited: uninherited });
    }
  });
  return points;
}

// ホイール入力や音源操作から独立した、表示モード別のグリッド時刻計算。
function createElectronPreviewGridTiming() {
  var prepared = new WeakMap();

  function isRed(point) { return point.uninherited !== 0; }

  function playbackMultiplier(beatLength) {
    var integerBeat = Math.trunc(beatLength);
    return integerBeat > 0 ? 1 + Math.trunc(250 / integerBeat) : 1;
  }

  // 読み込んだ配列は譜面の差し替えまで不変。検索用の配列は一度だけ作る。
  function prepare(points) {
    var cached = prepared.get(points);
    var first = points[0];
    if (cached && cached.length === points.length && cached.time === first.time &&
        cached.beatLength === first.beatLength) return cached;
    var stable = points.slice().sort(function(a, b) {
      return a.time - b.time || Number(isRed(b)) - Number(isRed(a));
    });
    var red = stable.filter(isRed);
    // LegacyBeatmapDecoder は連続した同時刻のグループで最初の赤線を採用する。
    // 同じ時刻が別グループで再登場した場合は、後のグループで置き換える。
    var lazerByTime = new Map(), groupTime, groupHasRed = false;
    points.forEach(function(point) {
      if (point.time !== groupTime) { groupTime = point.time; groupHasRed = false; }
      if (isRed(point) && !groupHasRed) {
        lazerByTime.set(point.time, point);
        groupHasRed = true;
      }
    });
    cached = { length: points.length, time: first.time, beatLength: first.beatLength,
      stableFirst: stable[0], stableRed: red,
      lazer: Array.from(lazerByTime.values()).sort(function(a, b) { return a.time - b.time; }) };
    var origin = stable[0];
    cached.firstOffset = Number.isFinite(origin.time) && Number.isFinite(origin.beatLength)
      ? getStableWheelTimingOffset(origin, 0) : origin.time;
    prepared.set(points, cached);
    return cached;
  }

  // 赤線は読み込み時に時刻順に並ぶ。曲の長さではなく赤線数に対して検索する。
  function pointIndex(red, time, truncateTime, strict) {
    var lo = 0, hi = red.length;
    while (lo < hi) {
      var mid = (lo + hi) >>> 1;
      var pointTime = truncateTime ? Math.trunc(red[mid].time) : red[mid].time;
      if (strict ? pointTime < time : pointTime <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  return function calculateGridSeekTime({ displayMode, currentTime, timingPoints, beatDivisor,
    direction, amount = 1, isPlaying = false }) {
    // stable のホイール基準は整数ms。赤線検索・候補比較にも同じ偶数丸め後の時刻を使う。
    if (displayMode !== 'lazer') currentTime = roundOffsetToEven(currentTime);
    var fallback = currentTime + direction * amount * 100;
    if (!timingPoints || !timingPoints.length || !(beatDivisor > 0) || !Number.isFinite(beatDivisor)) return fallback;
    var data = prepare(timingPoints);
    if (displayMode !== 'lazer') {
      var reds = data.stableRed;
      var origin = reds[pointIndex(reds, currentTime)] || data.stableFirst;
      var beatPoint = reds[pointIndex(reds, currentTime, true)] || data.stableFirst;
      // 停止中の再検索は < current+5、再生中の前進更新は <= current+5。
      var distancePoint = reds[pointIndex(reds, currentTime + 5, false, !isPlaying)] || data.stableFirst;
      // 再生中は1拍基準で移動するが、候補のスナップ分割数は選択値のまま。
      var distanceTick = distancePoint.beatLength / (isPlaying ? 1 : beatDivisor);
      var candidateTick = beatPoint.beatLength / beatDivisor;
      // 最初の赤線より前で先頭の緑線へフォールバックすると、stableはBPMなしの移動を使う。
      if (distancePoint.uninherited === 0 && Number.isFinite(distanceTick) && distanceTick <= 0) {
        var fixedTick = Math.trunc(1000 / beatDivisor);
        if (!(fixedTick > 0)) return fallback;
        var fixedTarget = currentTime + direction * fixedTick * amount;
        var fixedTime = fixedTick * Math.trunc(fixedTarget / fixedTick);
        return direction < 0 ? Math.max(0, fixedTime) : fixedTime;
      }
      if (!(distanceTick > 0) || !Number.isFinite(distanceTick) ||
          candidateTick === 0 || !Number.isFinite(candidateTick)) return fallback;
      var distanceAmount = isPlaying ? amount * playbackMultiplier(distancePoint.beatLength) : amount;
      var target = currentTime + direction * Math.trunc(distanceTick) * distanceAmount;
      var offset = origin === data.stableFirst ? data.firstOffset : origin.time;
      return getStableWheelSeekIntegerAtOffset(target, currentTime, offset, candidateTick);
    }

    var red = data.lazer;
    if (!red.length) return fallback;
    var index = Math.max(0, pointIndex(red, currentTime));
    // Editor.seek() の呼び出し元補正を適用してから、EditorClock.seek() の倍率を掛ける。
    // どちらも現在の赤線で決め、境界上の後退先はその後で選び直す。
    if (isPlaying) {
      var currentBeat = red[index].beatLength;
      if (!(currentBeat > 0) || !Number.isFinite(currentBeat)) return fallback;
      amount *= beatDivisor * ((60000 / currentBeat) / 120);
      amount *= playbackMultiplier(currentBeat);
    }
    if (direction < 0 && red[index].time === currentTime) {
      index = Math.max(0, pointIndex(red, currentTime - 1));
    }
    var point = red[index];
    var tick = point.beatLength / beatDivisor;
    if (!Number.isFinite(point.time) || !Number.isFinite(tick) || !(tick > 0)) return fallback;

    // EditorClock.seek() と同じ演算順序で移動量を算出する。
    var seekAmount = tick * amount;
    // 再生中のホイール操作は snapped=false。候補選択・赤線境界の制限へ進まない。
    if (isPlaying) return currentTime + seekAmount * direction;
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
