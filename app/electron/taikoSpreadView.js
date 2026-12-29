// 太鼓プレビューのCanvas描画。解析・タイミング・音声は隣接モジュールが担当する。
// Portions based on osu! (lazer): swell display/layer behavior, drumroll tick
// sizing, and the waveform visual-offset reference.
// Copyright (c) ppy Pty Ltd <contact@ppy.sh>. Licensed under the MIT Licence.
// Full upstream notice: ../../third-party-licenses/references/osu-lazer-MIT.txt
// Source map: ../../third-party-licenses/references/osu-source-references.md
const TAIKO_COLORS = {
  don: "#f24b4b",
  kat: "#5b9bd5",
  roll: "rgba(245,180,0,0.92)",   // 連打(drumroll): 黄
  rollOpaque: "rgb(245,180,0)",   // 内部透過時の枠線・始点は不透明
  rollTick: "rgba(140,95,0,0.55)", // 連打のティック（黄と同系のやや暗い琥珀。茶色すぎると浮く）
  denden: "rgba(205,205,212,0.9)", // 風船/スピナー(denden): 薄いグレー（TaikoEditor風）
  dendenText: "#2b2b34",          // 風船に出す必要打数（薄い本体の上なので暗い色）
  swellFill: "#d9dce2",           // ゲーム画面表示のスピナー本体（白寄りのライトグレー）
  swellCore: "#747983",           // 中央の残り打数を載せるグレー
  swellRing: "rgba(244,246,250,0.9)", // 進捗・接近リング
  ncBar: "rgba(120,220,255,0.95)", // NCシンバル位置
  barline: "rgba(255,255,255,0.75)", // 通常の小節線
  selFrame: "#ffcc22", // 選択ノーツ全体を囲む枠
  selFill: "rgba(255,255,255,0.12)", // 薄い休憩時間表示と同程度の明るさ
  /* 休憩時間(break)の帯。TaikoEditor の ObjectView.java の2段階（breakColor /
     faintBreakColor）に倣う。ただし向こうより背景が暗いので、同じ不透明度では
     ほぼ見えないため、2段階の関係は保ったまま濃さを上げてある。 */
  breakMain:  "rgba(165,165,175,0.42)", // break 区間そのもの
  breakFaint: "rgba(140,140,150,0.22)", // その前後の余白
};
const TAIKO_SWELL_FADE_OUT_MS = 300;

function taikoNoteInfoText(note, mode) {
  if (mode === 'snap') return note.infoSnapText || '？';
  if (mode === 'combo') return Number.isFinite(note.combo) ? String(note.combo) : '—';
  if (mode === 'volume') return Number.isFinite(note.infoVolume) ? String(note.infoVolume) : '—';
  if (mode === 'sv') return Number.isFinite(note.infoSv) ? note.infoSv.toFixed(2) : '—';
  return '';
}

// Snap候補を横に並べ、分子と分母が同じ文字サイズの分数として円内へ収める。
function drawTaikoSnapFractions(ctx, text, x, y, radius) {
  const denominators = text.split('\n').map(line => line.slice(2));
  const baseSize = Math.min(24, radius * 1.05) * 0.85;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = getAppCanvasUiFont(baseSize + 'px sans-serif');
  const widths = denominators.map(value => ctx.measureText(value).width + baseSize * 0.2);
  const gap = baseSize * 0.3;
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
  const totalHeight = baseSize * 2.24;
  const scale = Math.min(1, radius * 1.5 / totalWidth, radius * 1.55 / totalHeight);
  const denominatorSize = baseSize * scale;
  const numeratorSize = denominatorSize;
  const height = totalHeight * scale;
  let left = x - totalWidth * scale / 2;
  for (let i = 0; i < denominators.length; i++) {
    const width = widths[i] * scale;
    const center = left + width / 2;
    ctx.font = getAppCanvasUiFont(numeratorSize + 'px sans-serif');
    ctx.fillText('1', center, y - height / 2 + numeratorSize / 2);
    ctx.fillRect(left, y - height / 2 + numeratorSize + denominatorSize * 0.1,
      width, Math.max(0.5, denominatorSize * 0.04));
    ctx.font = getAppCanvasUiFont(denominatorSize + 'px sans-serif');
    ctx.fillText(denominators[i], center, y + height / 2 - denominatorSize / 2);
    left += width + gap * scale;
  }
  ctx.restore();
}

function taikoTruncate(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > maxW) s = s.slice(0, -1);
  return s + "…";
}

// ゲーム画面表示用の風船。
// stableは予告リングと本体を個別にフェードイン。lazerは通常スクロール中から表示。
// 終了後のフェードアウトはプレビュー独自の自然な遷移。
function drawTaikoGameSwell(ctx, x, y, radius, laneH, note, currentTime, displayMode) {
  const requiredHits = Number.isFinite(note.requiredHits)
    ? Math.max(2, Math.trunc(note.requiredHits))
    : 2;
  const remaining = taikoSwellRemainingHits(note, currentTime);
  const completion = Math.max(0, Math.min(1, 1 - remaining / requiredHits));
  const start = note.time;
  const end = note.endTime != null ? note.endTime : start;
  const duration = Math.max(1, end - start);
  const timeProgress = Math.max(0, Math.min(1, (currentTime - start) / duration));
  const active = currentTime >= start;
  const preempt = Number.isFinite(note.stableSwellPreemptMs)
    ? Math.max(0, note.stableSwellPreemptMs) : 0;
  const warningFadeStart = start - preempt;
  const warningFadeComplete = start - Math.trunc(0.6 * preempt);
  const warningFadeDuration = warningFadeComplete - warningFadeStart;
  const warningAlpha = displayMode === 'lazer' ? 1 : warningFadeDuration > 0
    ? Math.max(0, Math.min(1, (currentTime - warningFadeStart) / warningFadeDuration))
    : (currentTime >= start ? 1 : 0);
  const bodyAlpha = displayMode === 'lazer' ? 1
    : Math.max(0, Math.min(1, (currentTime - (start - 1)) / 201));
  const fadeProgress = Math.max(0, Math.min(1, (currentTime - end) / TAIKO_SWELL_FADE_OUT_MS));
  /* smoothstep の逆。終点では不透明のまま、300msかけて両端が滑らかに減衰する。 */
  const fadeAlpha = 1 - fadeProgress * fadeProgress * (3 - 2 * fadeProgress);
  const outerR = Math.min(
    laneH * 0.47,
    radius * (active ? 1.48 - timeProgress * 0.26 : 1.48)
  );

  ctx.save();

  /* 打数が進むほど少し外へ広がる進捗リング。 */
  if (active && completion > 0) {
    ctx.globalAlpha = bodyAlpha * fadeAlpha;
    const progressRingR = Math.min(
      laneH * 0.48,
      outerR + radius * completion * 0.28
    );
    ctx.beginPath();
    ctx.arc(x, y, progressRingR, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(232,235,242," + (0.2 + completion * 0.3) + ")";
    ctx.lineWidth = Math.max(1, radius * 0.12);
    ctx.stroke();
  }

  /* stable の予告スプライトに相当する接近リング。 */
  ctx.globalAlpha = warningAlpha * fadeAlpha;
  ctx.beginPath();
  ctx.arc(x, y, outerR, 0, Math.PI * 2);
  ctx.strokeStyle = TAIKO_COLORS.swellRing;
  ctx.lineWidth = Math.max(1.5, radius * 0.13);
  ctx.stroke();

  /* stable のスピナー本体。開始直前から開始後200msまでフェードインする。 */
  ctx.globalAlpha = bodyAlpha * fadeAlpha;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = TAIKO_COLORS.swellFill;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.96)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, radius * 0.68, 0, Math.PI * 2);
  ctx.fillStyle = TAIKO_COLORS.swellCore;
  ctx.fill();

  const digits = String(remaining).length;
  const fontScale = digits >= 3 ? 0.7 : digits === 2 ? 0.9 : 1.15;
  ctx.font = getAppCanvasUiFont("bold " + Math.max(8, Math.round(radius * fontScale)) + "px sans-serif");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(String(remaining), x, y + 0.5);
  ctx.restore();
}

// 難易度名を単語優先で折り返し、maxLines 行に収める。
//   ・1 行しか使えない時は従来どおり末尾「…」で省略。
//   ・1 単語が幅を超える場合は文字単位で分割する。
//   ・全部を収めきれない時は最終行末尾を「…」にして続きがあることを示す。
function taikoWrapLines(ctx, text, maxW, maxLines) {
  text = String(text == null ? "" : text);
  if (maxLines <= 1) return [taikoTruncate(ctx, text, maxW)];
  const words = text.split(/\s+/).filter(Boolean);
  const all = [];
  let cur = "";
  const flush = function () { if (cur) { all.push(cur); cur = ""; } };
  for (let wi = 0; wi < words.length; wi++) {
    const w = words[wi];
    if (cur && ctx.measureText(cur + " " + w).width <= maxW) { cur += " " + w; continue; }
    flush();
    if (ctx.measureText(w).width <= maxW) { cur = w; continue; }
    // 幅を超える長い単語は文字単位で折る
    let seg = "";
    for (let ci = 0; ci < w.length; ci++) {
      if (ctx.measureText(seg + w[ci]).width <= maxW || !seg) { seg += w[ci]; }
      else { all.push(seg); seg = w[ci]; }
    }
    cur = seg;
  }
  flush();
  if (!all.length) return [""];
  if (all.length <= maxLines) return all;
  // 溢れた分は最終行を「…」で省略
  const kept = all.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
  kept[maxLines - 1] = last + "…";
  return kept;
}

// カプセル（連打バー）。roundRect は Electron 13(Chromium91)に無いので arc で描く
function taikoCapsule(ctx, x1, x2, yMid, r) {
  const left = Math.min(x1, x2), right = Math.max(x1, x2);
  ctx.beginPath();
  ctx.arc(left, yMid, r, Math.PI / 2, Math.PI * 1.5);
  ctx.lineTo(right, yMid - r);
  ctx.arc(right, yMid, r, Math.PI * 1.5, Math.PI / 2);
  ctx.closePath();
}

function taikoGcd(a, b) { while (b) { const t = a % b; a = b; b = t; } return a; }

// ビート内の細分割位置に応じた色（osu!エディタ風のスナップ色）
function taikoTickColor(beatPos, snap) {
  if (beatPos === 0) return null;
  const g = taikoGcd(beatPos, snap) || 1;
  const den = snap / g;
  if (snap === 9 && den === 3) return "rgba(150,95,215,0.42)"; // 3/9・6/9 紫
  if (den === 2) return "rgba(237,80,80,0.45)";   // 1/2 赤
  if (den === 4) return "rgba(90,140,230,0.45)";   // 1/4 青
  if (den === 3) return "rgba(200,95,215,0.42)";   // 1/3 マゼンタ
  if (den === 6) return "rgba(150,95,215,0.42)";   // 1/6 紫
  if (den === 5 || den === 7 || den === 8 || den === 9) return "rgba(220,200,70,0.40)"; // 黄
  return "rgba(150,150,160,0.36)";                  // その他 灰
}

// 全レーン貫通のスナップグリッド
function drawTaikoGrid(ctx, red, currentTime, judgmentX, pxPerMs, x0, x1, y0, y1, snap) {
  if (!red || !red.length) return;
  const leftTime  = currentTime - (judgmentX - x0) / pxPerMs;
  const rightTime = currentTime + (x1 - judgmentX) / pxPerMs;
  for (let i = 0; i < red.length; i++) {
    const seg = red[i];
    const beat = seg.beatLength;
    if (!Number.isFinite(beat) || beat <= 0) continue;
    const meter = Number.isFinite(seg.meter) && seg.meter > 0 ? seg.meter : 4;
    const segStart = seg.time;
    const segEnd = i + 1 < red.length ? red[i + 1].time : rightTime + beat;
    if (segEnd < leftTime || (i > 0 && segStart > rightTime)) continue;

    const step = beat / snap;
    if (!(step > 0)) continue;
    // 元のスナップ位置に揃えたまま、2px以上の間隔になるまで分割数を減らす。
    let displaySnap = snap;
    while (displaySnap > 1 && beat / displaySnap * pxPerMs < 2) {
      let factor = 2;
      while (displaySnap % factor !== 0) factor++;
      displaySnap /= factor;
    }
    const drawMinor = displaySnap > 1;
    const drawBeat  = beat * pxPerMs >= 4;   // ビートも潰れる時は小節線のみ
    const lastT = Math.min(segEnd, rightTime);

    // 最初の赤線を起点に、手前の表示範囲へも同じグリッドを延長する。
    const firstT = i === 0 ? leftTime : Math.max(segStart, leftTime);
    let j = Math.ceil((firstT - segStart) / step - 1e-6);
    // 間引いた線は走査せず、赤線を起点とした表示位置へ揃える。
    const stride = snap / displaySnap;
    j = Math.ceil(j / stride) * stride;
    let guard = 0;
    for (; ; j += stride) {
      if (++guard > 6000) break;
      const t = segStart + j * step;
      if (t > lastT) break;
      const beatPos = ((j % snap) + snap) % snap;
      const isBeat = beatPos === 0;
      const beatsFromStart = Math.floor(j / snap);
      const isMeasure = isBeat && (((beatsFromStart % meter) + meter) % meter === 0);

      let color, w;
      if (isMeasure) {
        color = TAIKO_COLORS.barline;
        w = 2;
      } else if (isBeat) {
        if (!drawBeat) continue;
        color = "rgba(255,255,255,0.42)";
        w = 1;
      } else {
        if (!drawMinor) continue;
        color = taikoTickColor(beatPos, snap);
        w = 1;
      }

      const x = judgmentX + (t - currentTime) * pxPerMs;
      ctx.strokeStyle = color; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
    }
  }
}

// NC位置を水色で描き、小節線がない位置は破線で区別する。
function drawTaikoNcCymbals(ctx, cymbals, currentTime, judgmentX, pxPerMs,
  x0, x1, y0, y1, svMode, svHScale) {
  if (!cymbals || !cymbals.length) return;
  ctx.save();
  ctx.strokeStyle = TAIKO_COLORS.ncBar;
  ctx.lineWidth = 2;
  for (const cymbal of cymbals) {
    if (svMode && cymbal.hasBarline) continue;
    const velocity = svMode ? cymbal.vel * svHScale : pxPerMs;
    const x = judgmentX + (cymbal.time - currentTime) * velocity;
    if (x < x0 - 4 || x > x1 + 4) continue;
    ctx.setLineDash(cymbal.hasBarline ? [] : [4, 3]);
    const px = Math.round(x);
    ctx.beginPath(); ctx.moveTo(px, y0); ctx.lineTo(px, y1); ctx.stroke();
  }
  ctx.restore();
}

// 昇順のノーツから time 以下の最後の要素の「次」を返す。
// 等速表示で曲末から全ノーツを毎フレーム走査しないために使う。
function upperBoundTaikoNoteTime(notes, time) {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].time <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const TAIKO_KIAI_GLOW_FADE_OUT_MS = 300;

function taikoKiaiGlowAlphaAt(marks, time) {
  if (!marks?.kiai?.length || !Number.isFinite(time)) return 0;
  let alpha = 0;
  for (const interval of marks.kiai) {
    if (time >= interval.start && (interval.end == null || time < interval.end)) return 1;
    if (interval.end == null || time < interval.end) continue;
    const progress = (time - interval.end) / TAIKO_KIAI_GLOW_FADE_OUT_MS;
    if (progress >= 1) continue;
    /* smoothstep の逆。Kiai終了時から300msかけて自然に透明化する。 */
    const clamped = Math.max(0, progress);
    const fade = 1 - clamped * clamped * (3 - 2 * clamped);
    alpha = Math.max(alpha, fade);
  }
  return alpha;
}

function drawTaikoKiaiBands(
  ctx,
  diffs,
  currentTime,
  judgmentX,
  pxPerMs,
  playX0,
  playX1,
  topPad,
  laneH
) {
  ctx.fillStyle = "rgba(245, 154, 48, 0.13)";

  for (let i = 0; i < diffs.length; i++) {
    const intervals = diffs[i].marks?.kiai ?? [];
    const y = topPad + i * laneH;

    for (const interval of intervals) {
      const rawStart = judgmentX + (interval.start - currentTime) * pxPerMs;
      const rawEnd = interval.end == null
        ? playX1
        : judgmentX + (interval.end - currentTime) * pxPerMs;
      const start = Math.max(playX0, rawStart);
      const end = Math.min(playX1, rawEnd);

      if (end > start) {
        ctx.fillRect(start, y, end - start, laneH);
      }
    }
  }
}

function drawTaikoKiaiGlow(
  ctx,
  judgmentX,
  yMid,
  yTop,
  laneH,
  bigRadius,
  playX0,
  playX1,
  fadeAlpha
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(playX0, yTop + 1, playX1 - playX0, Math.max(0, laneH - 2));
  ctx.clip();

  // ドン・カツと同じCanvas描画。スキン画像やそのピクセルデータは使用しない。
  const padding = Math.max(2, Math.min(5, laneH * 0.05));
  const topRoom = Math.max(1, yMid - yTop - padding);
  const bottomRoom = Math.max(1, yTop + laneH - yMid - padding);
  // 円だけでなくハネ・ぼかしまで入る余白を確保する。
  // 上端ぎりぎりまで拡大すると、クリップでハネが水平に切れてしまう。
  const radius = Math.min(bigRadius * 1.22, topRoom * 0.82, bottomRoom * 0.82);
  const tipHeight = Math.min(radius * 1.38, topRoom * 0.96);
  const haloRadius = Math.min(radius * 1.25, topRoom, bottomRoom);
  ctx.translate(judgmentX, yMid);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = Math.max(0, Math.min(1, fadeAlpha));

  const halo = ctx.createRadialGradient(0, 0, radius * 0.65, 0, 0, haloRadius);
  halo.addColorStop(0, "rgba(235, 165, 35, 0.18)");
  halo.addColorStop(0.55, "rgba(235, 135, 20, 0.10)");
  halo.addColorStop(1, "rgba(255, 100, 10, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
  ctx.fill();

  // オレンジの帯は判定円の内外にまたがる。境界を重ねた塗り分けでなく
  // 連続したグラデーションにして、黄色も少し落ち着いた明るさにする。
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  glow.addColorStop(0, 'rgba(235, 195, 45, 0.86)');
  glow.addColorStop(0.50, 'rgba(235, 195, 45, 0.86)');
  glow.addColorStop(0.72, 'rgba(232, 170, 30, 0.86)');
  glow.addColorStop(0.88, 'rgba(235, 135, 18, 0.84)');
  glow.addColorStop(1, 'rgba(230, 125, 15, 0.48)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 1.5);
  // 右上だけハネを付けるが、先端・制御点もレーンの内側に収める。
  const smallTipHeight = radius + (tipHeight - radius) * 0.55;
  ctx.bezierCurveTo(radius * 0.30, -radius, radius * 0.48, -smallTipHeight, radius * 0.63, -smallTipHeight);
  ctx.bezierCurveTo(radius * 0.67, -smallTipHeight, radius * 0.69, -radius * 0.92, radius * 0.77, -Math.min(tipHeight, radius * 1.02));
  ctx.bezierCurveTo(radius * 0.91, -Math.min(tipHeight, radius * 1.12), radius * 1.04, -tipHeight, radius * 1.12, -tipHeight);
  ctx.bezierCurveTo(radius * 1.2, -radius * 0.82, radius, -radius * 0.4, radius, 0);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

// lazer同様、音源内の時刻tをt-20msに表示するための視覚補正。
// https://github.com/ppy/osu/pull/26136
const TAIKO_WAVEFORM_VISUAL_OFFSET_MS = 20;

// 波形の有効区間だけを描き、音源の前後を画面端まで引き伸ばさない。
function drawTaikoWaveformLane(ctx, waveform, currentTime, judgmentX, pxPerMs, x0, x1, y, laneH, opts) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y, x1 - x0, laneH); ctx.clip();
  const data = waveform.data;
  if (data && data.points.length) {
    const viewStart = currentTime - (judgmentX - x0) / pxPerMs;
    const viewEnd = currentTime + (x1 - judgmentX) / pxPerMs;
    // 画面の時刻から、補正前の音源内時刻へ変換してデータを取り出す。
    const start = Math.max(0, viewStart + TAIKO_WAVEFORM_VISUAL_OFFSET_MS);
    const end = Math.min(data.durationMs, viewEnd + TAIKO_WAVEFORM_VISUAL_OFFSET_MS);
    if (end > start) {
      const left = judgmentX + (start - TAIKO_WAVEFORM_VISUAL_OFFSET_MS - currentTime) * pxPerMs;
      const right = judgmentX + (end - TAIKO_WAVEFORM_VISUAL_OFFSET_MS - currentTime) * pxPerMs;
      drawOffsetWaveformData(ctx, data, {
        left, right, top: y + 3, bottom: y + laneH - 3,
        width: right - left, height: laneH - 6
      }, start, end);
    }
  } else {
    ctx.font = getAppCanvasUiFont('12px sans-serif'); ctx.fillStyle = '#999';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const text = waveform.status === 'loading' ? opts.waveformLoadingText
      : waveform.status === 'error' ? opts.waveformErrorText : opts.waveformMissingText;
    ctx.fillText(text || '', (x0 + x1) / 2, y + laneH / 2, Math.max(1, x1 - x0 - 16));
  }
  ctx.restore();
}

function drawTaikoOnsetLane(ctx, onset, currentTime, judgmentX, pxPerMs, x0, x1, y, laneH, opts) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y, x1 - x0, laneH); ctx.clip();
  const data = onset.data;
  if (data && data.values.length) {
    const offset = TAIKO_WAVEFORM_VISUAL_OFFSET_MS;
    const left = Math.max(x0, judgmentX + (-offset - currentTime) * pxPerMs);
    const right = Math.min(x1, judgmentX + (data.durationMs - offset - currentTime) * pxPerMs);
    const bottom = y + laneH - 3;
    if (right > left) {
      ctx.beginPath(); ctx.moveTo(left, bottom);
      for (let x = left; x <= right; x = Math.min(right, x + 1)) {
        const position = (currentTime + offset + (x - judgmentX) / pxPerMs) / data.stepMs;
        const index = Math.max(0, Math.min(data.values.length - 1, Math.floor(position)));
        const fraction = Math.max(0, position - index);
        let value = data.values[index] * (1 - fraction)
          + (data.values[Math.min(index + 1, data.values.length - 1)]) * fraction;
        // Preserve narrow transients when several analysis frames share a pixel.
        const end = Math.min(data.values.length - 1, Math.floor(position + 1 / (pxPerMs * data.stepMs)));
        for (let i = Math.ceil(position); i <= end; i++) if (i >= 0) value = Math.max(value, data.values[i]);
        ctx.lineTo(x, bottom - value * (laneH - 6));
        if (x === right) break;
      }
      ctx.lineTo(right, bottom); ctx.closePath();
      ctx.fillStyle = 'rgba(255, 192, 110, 0.9)'; ctx.fill();
    }
  } else {
    ctx.font = getAppCanvasUiFont('12px sans-serif'); ctx.fillStyle = '#999';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const text = onset.status === 'loading' ? opts.onsetLoadingText
      : onset.status === 'error' ? opts.waveformErrorText : opts.waveformMissingText;
    ctx.fillText(text || '', (x0 + x1) / 2, y + laneH / 2, Math.max(1, x1 - x0 - 16));
  }
  ctx.restore();
}

function drawTaikoSpectrogramLane(ctx, spectrogram, currentTime, judgmentX, pxPerMs, x0, x1, y, laneH, opts) {
  const viewStart = currentTime - (judgmentX - x0) / pxPerMs;
  const viewEnd = currentTime + (x1 - judgmentX) / pxPerMs;
  const offset = TAIKO_WAVEFORM_VISUAL_OFFSET_MS;
  const state = spectrogram.view(viewStart + offset, viewEnd + offset, pxPerMs,
    Math.round(laneH * (window.devicePixelRatio || 1)));
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y, x1 - x0, laneH); ctx.clip();
  ctx.fillStyle = '#000'; ctx.fillRect(x0, y, x1 - x0, laneH);
  if (state.durationMs != null) {
    const left = judgmentX + (-offset - currentTime) * pxPerMs;
    const right = judgmentX + (state.durationMs - offset - currentTime) * pxPerMs;
    ctx.beginPath(); ctx.rect(left, y, right - left, laneH); ctx.clip();
    ctx.imageSmoothingEnabled = false;
    if (state.overview) {
      const base = state.overview;
      const start = Math.max(0, viewStart + offset), end = Math.min(state.durationMs, viewEnd + offset);
      if (end > start) {
        const sourceScale = base.canvas.width / (base.endMs - base.startMs);
        const x = judgmentX + (start - offset - currentTime) * pxPerMs;
        ctx.drawImage(base.canvas, (start - base.startMs) * sourceScale, 0,
          (end - start) * sourceScale, base.canvas.height,
          x, y, (end - start) * pxPerMs, laneH);
      }
    }
    for (const tile of state.tiles) {
      const x = judgmentX + (tile.startMs - offset - currentTime) * pxPerMs;
      ctx.drawImage(tile.canvas, x, y, (tile.endMs - tile.startMs) * pxPerMs, laneH);
    }
  }
  ctx.restore();
  if (state.ticks && laneH >= 48) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y, x1 - x0, laneH); ctx.clip();
    let previous = y + laneH + 20;
    for (const tick of state.ticks) {
      const tickY = y + laneH * (1 - tick.ratio);
      const endpoint = tick.ratio === 0 || tick.ratio === 1;
      if (!endpoint && (tickY < y + 22 || tickY > y + laneH - 22 || previous - tickY < 15)) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, tickY); ctx.lineTo(x1, tickY); ctx.stroke();
      previous = tickY;
    }
    ctx.restore();
  }
  if (!state.overview && !state.tiles.length && state.status !== 'ready') {
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y, x1 - x0, laneH); ctx.clip();
    ctx.font = getAppCanvasUiFont('12px sans-serif'); ctx.fillStyle = '#999';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const text = state.status === 'loading'
      ? state.decoding ? opts.waveformLoadingText : opts.spectrogramLoadingText
      : state.status === 'error' ? opts.waveformErrorText : opts.waveformMissingText;
    ctx.fillText(text || '', (x0 + x1) / 2, y + laneH / 2, Math.max(1, x1 - x0 - 16));
    ctx.restore();
  }
}

// diffs: [{name, notes, red}], currentTime: ms(or null)
// opts: {pxPerMs, snap, emptyText, idleText, laneHeightScale}
function drawTaikoSpread(canvas, diffs, currentTime, opts) {
  opts = opts || {};
  const wrap = canvas.parentElement || canvas;
  const cssW = Math.max(360, canvas.clientWidth || wrap.clientWidth || 800);
  const cssH = Math.max(120, canvas.clientHeight || wrap.clientHeight || 360);
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width  !== Math.round(cssW * dpr)) canvas.width  = Math.round(cssW * dpr);
  if (canvas.height !== Math.round(cssH * dpr)) canvas.height = Math.round(cssH * dpr);

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = "#1a1a1f";
  ctx.fillRect(0, 0, cssW, cssH);

  /* 左の難易度名カラム幅。情報表示ON時は、その右へTiming Point情報カラムを足す。 */
  const diffLabelW = Math.round(Math.min(190, Math.max(120, cssW * 0.15)));
  const timingInfoW = opts.showTimingInfo ? TAIKO_TIMING_INFO_WIDTH : 0;
  const labelW = diffLabelW + timingInfoW;
  const playX0 = labelW;
  const playX1 = cssW;
  /* 判定ラインの位置（プレイフィールド幅に対する割合）。既定 0.5＝中央。
     左に寄せると過去側が狭く未来側が広くなり、先の譜面を長く見渡せる。 */
  const judgeFrac = Number.isFinite(opts.judgeFrac)
    ? Math.max(0.05, Math.min(0.95, opts.judgeFrac)) : 0.5;
  const judgmentX = playX0 + (playX1 - playX0) * judgeFrac;
  const pxPerMs = opts.pxPerMs || 0.32;
  const snap = Number.isFinite(opts.snap) && opts.snap > 0 ? opts.snap : 4;
  const soundLane = Number.isFinite(opts.soundLane) ? opts.soundLane : -1; // 効果音を鳴らすレーン
  const isSelected = typeof opts.isSelected === "function" ? opts.isSelected : null; // 選択中判定
  const showNcCymbal = !!opts.showNcCymbal;   // NCシンバル位置の強調
  const displayMode = opts.displayMode === 'lazer' ? 'lazer' : 'stable';
  const highlightKiai = opts.highlightKiai !== false; // Kiai背景・判定枠の炎
  const transparentSliders = !!opts.transparentSliders;
  const noteInfoMode = ['combo', 'volume', 'sv', 'snap'].includes(opts.noteInfo) ? opts.noteInfo : 'none';
  const showNoteInfo = noteInfoMode !== 'none';
  /* クリック判定配列と要素は毎フレーム再利用する。密度の高い譜面で大量の短命
     オブジェクトを作り、周期的なGC停止を起こすことを避ける。 */
  const spreadGeom = canvas.__spreadGeom || {};
  const hits = Array.isArray(spreadGeom.hits) ? spreadGeom.hits : [];
  let hitCount = 0;
  let selectionBounds = null;
  const svMode  = !!opts.svMode;              // true = ゲーム画面表示（SV/BPM適用）
  /* osu!px → 画面px の換算。判定点→右端の到達時間が実機と一致するように、
     「このビューの接近距離 ÷ osu!のプレイフィールド長」で縮尺を決める（ズーム非依存）。
     基準は「判定ライン中央」時の接近距離で固定する。判定ラインを左に寄せても
     ノーツの大きさとスクロール速度（px/ms）が変わらないようにするため
     （左寄せでは接近距離が伸びるぶん、ノーツが見え始めてからの時間が長くなる）。 */
  const svScale = ((playX1 - playX0) / 2) / OSU_TAIKO_PLAYFIELD_PX;

  const n = diffs.length;
  const waveform = !svMode && opts.waveform;
  const onset = !svMode && opts.onset;
  const spectrogram = !svMode && opts.spectrogram;
  const rowCount = n + (waveform ? 1 : 0) + (onset ? 1 : 0) + (spectrogram ? 1 : 0);
  if (rowCount === 0) {
    hits.length = 0;
    spreadGeom.topPad = 0;
    spreadGeom.laneH = 0;
    spreadGeom.n = 0;
    spreadGeom.rowCount = 0;
    spreadGeom.spectrogramHeight = 0;
    spreadGeom.maxLaneScroll = 0;
    spreadGeom.laneScroll = 0;
    spreadGeom.diffLabelW = diffLabelW;
    spreadGeom.viewportHeight = cssH;
    spreadGeom.hits = hits;
    spreadGeom.playX0 = playX0;
    canvas.__spreadGeom = spreadGeom;
    ctx.fillStyle = "#666"; ctx.font = getAppCanvasUiFont("15px sans-serif");
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(opts.emptyText || "譜面が読み込まれていません", cssW / 2, cssH / 2);
    return;
  }

  const baseTopPad = 4, botPad = 4;
  /* 横幅から求めた大音符の直径に余白と表示モードの倍率を掛ける。
     全レーンを収める設定ONの場合は従来の縮小を優先する。 */
  const rWant  = (OSU_TAIKO_NOTE_PX / 2) * svScale;
  const regularRows = n + (waveform ? 1 : 0) + (onset ? 1 : 0);
  const availH = (cssH - baseTopPad - botPad) / rowCount;
  const laneHeightScale = Number.isFinite(opts.laneHeightScale) && opts.laneHeightScale > 0
    ? opts.laneHeightScale : 1;
  const defaultLaneH = rWant * 3.9 * laneHeightScale;
  const laneH = Math.max(24, opts.fitLanes ? Math.min(rWant * 3.9, availH) : defaultLaneH);
  // 最下部でもレーン境界に揃えられるよう、必要な移動量をレーン単位に切り上げる。
  const maxLaneScroll = opts.fitLanes ? 0
    : Math.ceil(Math.max(0, baseTopPad + rowCount * laneH + botPad - cssH) / laneH) * laneH;
  const scrollRatio = Number.isFinite(opts.laneScrollRatio) ? Math.max(0, Math.min(1, opts.laneScrollRatio)) : 0;
  const laneScroll = maxLaneScroll * scrollRatio;
  const topPad = baseTopPad - laneScroll;
  const spectrumH = spectrogram ? laneH : 0;
  const spectrumY = topPad + regularRows * laneH;
  /* サークル半径は常に実機縮尺（等速表示でも同じ大きさ）。
     譜面数が多くレーンが縮んだ時だけ、大音符が収まるように小さくする。 */
  const radius = Math.max(4, Math.min(rWant, (laneH - 6) / 3.8));
  const bigR   = radius * 1.5;
  /* ゲーム画面表示(svMode)の横スクロール縮尺。
     ノーツが実機縮尺(rWant)より小さくクランプされた分だけ、横方向も同じ比率で縮める。
     こうしないと「ノーツの大きさ : 接近距離」の比が崩れ、譜面数が多い（レーンが
     縮む）ほどノーツ間隔だけ実際より広く見えてゲームプレイ再現から外れる。
     縮んでいない時は radius===rWant なので係数1＝従来と同じ。 */
  const svHScale = svScale * (radius / rWant);
  const gridY1 = spectrumY + spectrumH;
  const playable = currentTime != null && Number.isFinite(currentTime);

  // レーン背景（交互）
  for (let i = 0; i < regularRows; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#202028" : "#1b1b22";
    ctx.fillRect(playX0, topPad + i * laneH, playX1 - playX0, laneH);
  }

  /* 等速表示では、各DiffのKiai区間を時間位置に沿った薄い背景色で示す。 */
  if (playable && !svMode && highlightKiai) {
    drawTaikoKiaiBands(
      ctx,
      diffs,
      currentTime,
      judgmentX,
      pxPerMs,
      playX0,
      playX1,
      topPad,
      laneH
    );
  }

  // グリッド + ノーツ（プレイフィールドにクリップ）
  ctx.save();
  ctx.beginPath();
  ctx.rect(playX0, 0, playX1 - playX0, cssH);
  ctx.clip();

  if (waveform) {
    drawTaikoWaveformLane(ctx, waveform, playable ? currentTime : 0,
      judgmentX, pxPerMs, playX0, playX1, topPad + n * laneH, laneH, opts);
    if (!playable) {
      drawTaikoGrid(ctx, opts.gridRed, 0, judgmentX, pxPerMs,
        playX0, playX1, topPad + n * laneH, gridY1, snap);
    }
  }
  if (onset) {
    const onsetY = topPad + (n + (waveform ? 1 : 0)) * laneH;
    drawTaikoOnsetLane(ctx, onset, playable ? currentTime : 0,
      judgmentX, pxPerMs, playX0, playX1, onsetY, laneH, opts);
    if (!playable) drawTaikoGrid(ctx, opts.gridRed, 0, judgmentX, pxPerMs,
      playX0, playX1, onsetY, onsetY + laneH, snap);
  }
  if (spectrogram) {
    drawTaikoSpectrogramLane(ctx, spectrogram, playable ? currentTime : 0,
      judgmentX, pxPerMs, playX0, playX1, spectrumY, spectrumH, opts);
    if (!playable) {
      drawTaikoGrid(ctx, opts.gridRed, 0, judgmentX, pxPerMs,
        playX0, playX1, spectrumY, gridY1, snap);
    }
  }

  if (playable) {
    /* 休憩時間(break)の帯。グリッドやノーツより先に描いて背面にする。
       等速表示のみ（SV適用時は位置がノーツと合わなくなるため。グリッドと同じ扱い） */
    if (!svMode) {
      for (let i = 0; i < n; i++) {
        const diff = diffs[i];
        if (diff._breakRegions == null) {
          diff._breakRegions = resolveTaikoBreakRegions(diff.notes, diff.marks && diff.marks.breaks);
        }
        const regions = diff._breakRegions;
        if (!regions.length) continue;
        const yTop = topPad + i * laneH;
        for (let b = 0; b < regions.length; b++) {
          const rg = regions[b];
          const bs = judgmentX + (rg.breakStart - currentTime) * pxPerMs;
          const be = judgmentX + (rg.breakEnd   - currentTime) * pxPerMs;
          // 前後にノーツが無い側は画面端まで伸ばす
          const s = rg.start == null ? playX0 : judgmentX + (rg.start - currentTime) * pxPerMs;
          const e = rg.end   == null ? playX1 : judgmentX + (rg.end   - currentTime) * pxPerMs;
          if (e < playX0 || s > playX1) continue;
          ctx.fillStyle = TAIKO_COLORS.breakFaint;
          if (bs > s) ctx.fillRect(s,  yTop, bs - s, laneH);
          if (e > be) ctx.fillRect(be, yTop, e - be, laneH);
          ctx.fillStyle = TAIKO_COLORS.breakMain;
          ctx.fillRect(bs, yTop, be - bs, laneH);
        }
      }
    }
    /* グリッドは等速表示のみ（SV適用時はノーツと合わなくなるため出さない＝ゲーム画面に近い） */
    if (!svMode) {
      let refRed = opts.gridRed || null;
      for (let i = 0; i < n; i++) {
        if (refRed) break;
        if (diffs[i].red && diffs[i].red.length) {
          refRed = diffs[i].red;
          break;
        }
      }
      drawTaikoGrid(
        ctx,
        refRed,
        currentTime,
        judgmentX,
        pxPerMs,
        playX0,
        playX1,
        topPad,
        gridY1,
        snap
      );
      if (showNcCymbal && gridY1 > topPad + n * laneH) {
        const refDiff = diffs.find(diff => diff.red === refRed) || diffs[0];
        drawTaikoNcCymbals(ctx, refDiff && refDiff.ncCymbalsByMode && refDiff.ncCymbalsByMode[displayMode],
          currentTime, judgmentX, pxPerMs, playX0, playX1, topPad + n * laneH, gridY1, false, 1);
      }
    }

    const futureMs = (playX1 - judgmentX) / pxPerMs;
    const pastMs   = (judgmentX - playX0) / pxPerMs;
    const marginMs = 40 / pxPerMs;

    const futCut  = futureMs + marginMs;
    const pastCut = -pastMs - marginMs;
    const upperSwells = [];
    for (let i = 0; i < n; i++) {
      const diff = diffs[i];
      const notes = diff.notes;
      const yTop = topPad + i * laneH;
      const yMid = yTop + laneH / 2;
      // 連打(尾)の最長長さをキャッシュ。過去側 break の安全マージンに使う
      // （head が画面外でも尾が見えている連打を消さないため）。
      if (diff._maxRollMs == null) {
        let m = 0;
        for (let q = 0; q < notes.length; q++) {
          const e = notes[q].endTime;
          if (e != null) { const d = e - notes[q].time; if (d > m) m = d; }
        }
        diff._maxRollMs = m;
      }
      /* ゲーム画面表示: 小節線（ノーツと同じSV速度で流れる） */
      const barlines = diff.barlinesByMode
        ? diff.barlinesByMode[displayMode]
        : diff.barlines;
      if (svMode && barlines && barlines.length) {
        for (let b = 0; b < barlines.length; b++) {
          const bar = barlines[b];
          const bv = (bar.vel != null && Number.isFinite(bar.vel) && bar.vel > 0) ? bar.vel : 0.3;
          const bx = judgmentX + (bar.time - currentTime) * bv * svHScale;
          if (bx < playX0 - 4 || bx > playX1 + 4) continue;
          /* NCシンバルが鳴る小節線は色を変えて強調 */
          const major = showNcCymbal && bar.major;
          ctx.strokeStyle = major ? TAIKO_COLORS.ncBar : TAIKO_COLORS.barline;
          ctx.lineWidth = 2;
          const px = Math.round(bx);
          ctx.beginPath(); ctx.moveTo(px, yTop); ctx.lineTo(px, yTop + laneH); ctx.stroke();
        }
      }
      if (showNcCymbal) {
        drawTaikoNcCymbals(ctx, diff.ncCymbalsByMode && diff.ncCymbalsByMode[displayMode],
          currentTime, judgmentX, pxPerMs, playX0, playX1, yTop, yTop + laneH, svMode, svHScale);
      }
      /* ゲーム画面表示: 判定枠（受け口）。ノーツより先に描いて背面にする */
      if (svMode) {
        const kiaiGlowAlpha = highlightKiai
          ? taikoKiaiGlowAlphaAt(diff.marks, currentTime)
          : 0;
        if (kiaiGlowAlpha > 0) {
          drawTaikoKiaiGlow(
            ctx,
            judgmentX,
            yMid,
            yTop,
            laneH,
            bigR,
            playX0,
            playX1,
            kiaiGlowAlpha
          );
        }
        ctx.beginPath();
        ctx.arc(judgmentX, yMid, bigR, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath();
        ctx.arc(judgmentX, yMid, radius, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1; ctx.stroke();
      }
      /* 時刻の降順で描く＝時間的に先（判定ラインに近い側）のノーツが後から塗られて前面に来る。
         osu! と同じく「早いオブジェクトが遅いオブジェクトを隠す」。
         連打と円で描画パスを分けると、時刻に関係なく円が前面になってしまうので分けない。 */
      /* 等速表示では右端より未来のノーツを二分探索で丸ごと飛ばす。
         従来は常に曲末から逆走査していたため、曲前半ほど全譜面の大半を
         毎フレーム読み飛ばしていた。SV表示は時刻順と画面順が一致しないため従来どおり。 */
      const firstDrawIndex = svMode
        ? notes.length - 1
        : upperBoundTaikoNoteTime(notes, currentTime + futCut) - 1;
      for (let k = firstDrawIndex; k >= 0; k--) {
        const note = notes[k];
        const dt = note.time - currentTime;            // head
        const isDen = note.kind === "denden";
        const isRoll = note.kind === "drumroll" || note.kind === "denden";
        const endT = note.endTime != null ? note.endTime : note.time;
        // 情報表示中は風船も頭と胴体を分け、必要打数と情報をそれぞれの中央へ置く。
        const isGameSwell = svMode && isDen && !showNoteInfo;
        let x, x2;
        if (svMode) {
          /* ゲーム画面表示: ノーツごとの速度(SV/BPM/SliderMultiplier)で位置を決める。
             SV により画面上の順序が入れ替わり得るので、時間による打ち切りはせず
             各ノーツの x 範囲で可視判定する。 */
          const vel = (note.vel != null && Number.isFinite(note.vel) && note.vel > 0) ? note.vel : 0.3;
          if (isGameSwell) {
            /* stable の表示寿命 L(S) と共通プリエンプト P から予告開始を決める。
               接近中の位置は通常ノーツと同じ note.vel（SliderMultiplier / SV / BPM）で
               求め、S で判定枠へ到達した後は終了までそこに留める。
               P<L(S) の場合は、画面内へ入っていても S-P まで透明のまま。 */
            if (currentTime >= endT + TAIKO_SWELL_FADE_OUT_MS) continue;
            if (displayMode !== 'lazer') {
              const stableLifetime = Number.isFinite(note.stableSwellLifetimeMs)
                ? Math.max(0, note.stableSwellLifetimeMs)
                : Math.max(0, (playX1 - judgmentX) / (vel * svHScale));
              const stablePreempt = Number.isFinite(note.stableSwellPreemptMs)
                ? Math.max(0, note.stableSwellPreemptMs)
                : stableLifetime;
              const warningStart = note.time - Math.min(stablePreempt, stableLifetime);
              if (currentTime < warningStart) continue;
            }
            x = judgmentX + Math.max(0, dt) * vel * svHScale;
            x2 = x;
          } else {
            x  = judgmentX + dt * vel * svHScale;
            x2 = judgmentX + (endT - currentTime) * vel * svHScale;
          }
          const lo = Math.min(x, x2), hi = Math.max(x, x2);
          if (hi < playX0 - 60 || lo > playX1 + 60) continue;
        } else {
          if (dt > futCut) continue;                   // head が右外 → まだ未来
          // これ以上前は、最長連打でも視界に届かない → 打ち切り
          if (dt < pastCut - diff._maxRollMs) break;
          // 可視判定: 連打は尾(endTime)で判定。head が左外でも尾が見えていれば描く
          const endDt = isRoll ? (endT - currentTime) : dt;
          if (endDt < pastCut) continue;               // 全体が左外
          x  = judgmentX + dt * pxPerMs;
          x2 = judgmentX + (endT - currentTime) * pxPerMs;
        }
        const r = (isRoll && isDen) ? radius : (note.big ? bigR : radius);
        const selected = isSelected ? !!isSelected(note) : false;

        // 選択ノーツの頭・末尾・半径を含め、全体を囲む枠の範囲を求める。
        if (selected) {
          const tail = isRoll && !isGameSwell ? x2 : x;
          const left = Math.min(x, tail) - r - 4, right = Math.max(x, tail) + r + 4;
          const top = yMid - r - 4, bottom = yMid + r + 4;
          if (!selectionBounds) selectionBounds = { left, right, top, bottom };
          else {
            selectionBounds.left = Math.min(selectionBounds.left, left);
            selectionBounds.right = Math.max(selectionBounds.right, right);
            selectionBounds.top = Math.min(selectionBounds.top, top);
            selectionBounds.bottom = Math.max(selectionBounds.bottom, bottom);
          }
        }

        if (isGameSwell) {
          // DrawableSwell.ProxyContent(): S-100から上位レイヤー。巻き戻しも時刻で判定する。
          if (displayMode === 'lazer' && currentTime >= note.time - 100) {
            upperSwells.push({ note, diff, lane: i, x, y: yMid, r });
            continue;
          }
          drawTaikoGameSwell(ctx, x, yMid, r, laneH, note, currentTime, displayMode);
        } else if (isRoll) {
          const transparentRoll = transparentSliders && !isDen;
          ctx.fillStyle = isDen ? TAIKO_COLORS.denden : TAIKO_COLORS.roll; // スピナーは薄いグレー
          ctx.save();
          if (showNoteInfo) {
            // 胴体の塗りが頭の半透明な円の下に残らないよう、頭だけ切り抜く。
            ctx.beginPath();
            ctx.rect(playX0 - r * 2, yTop, playX1 - playX0 + r * 4, laneH);
            ctx.moveTo(x + r, yMid);
            ctx.arc(x, yMid, r, 0, Math.PI * 2);
            ctx.clip('evenodd');
          }
          taikoCapsule(ctx, x, x2, yMid, r);
          if (transparentRoll) {
            ctx.strokeStyle = selected ? TAIKO_COLORS.selFrame : TAIKO_COLORS.rollOpaque;
            ctx.lineWidth = Math.max(1.5, r * 0.1);
            ctx.stroke();
          } else {
            ctx.fill();
          }
          if (isDen) {
            ctx.strokeStyle = selected ? TAIKO_COLORS.selFrame : "rgba(255,255,255,0.7)"; ctx.lineWidth = 1.5;
            taikoCapsule(ctx, x, x2, yMid, r); ctx.stroke();
          }
          ctx.restore();
          /* 連打のティック（風船には無い）。時刻→位置は head/tail の線形補間で求めるので
             等速表示でも SV 適用表示でも同じコードで正しい位置になる。 */
          if (!isDen && note.tickSpacing > 0) {
            const dur = endT - note.time;
            if (dur > 0) {
              const times = taikoDrumRollTickTimes(note);
              /* ティックの点の大きさは lazer 準拠。
                 TickPiece の tick_size=0.35（ノーツ径に対する比）＝ ノーツ半径 r × 0.35。
                 r は Finisher連打で bigR(=radius×1.5) になるので、IsStrong(強連打)の
                 大小はここに自動で反映される（lazer の STRONG_SCALE≒1.538 に相当）。
                 出典: osu.Game.Rulesets.Taiko/Skinning/Default/TickPiece.cs
                       osu.Game.Rulesets.Taiko/Objects/Drawables/DrawableDrumRollTick.cs */
              const tickR = Math.max(1.2, r * (transparentRoll ? 0.06 : 0.35));
              ctx.fillStyle = TAIKO_COLORS.rollTick;
              if (transparentRoll) {
                ctx.strokeStyle = "rgba(255,255,255,0.7)";
                ctx.lineWidth = 1;
              }
              for (let ti = 0; ti < times.length; ti++) {
                const tx = x + ((times[ti] - note.time) / dur) * (x2 - x);
                if (tx < playX0 - tickR || tx > playX1 + tickR) continue;
                ctx.beginPath();
                ctx.arc(tx, yMid, tickR, 0, Math.PI * 2);
                if (transparentRoll) ctx.stroke();
                else ctx.fill();
              }
            }
          }
          /* 始点・終点の円（TaikoEditor 風）。本体とティックの上に重ねて、
             どこが頭でどこが尾かひと目で分かるようにする。 */
          ctx.fillStyle = isDen ? TAIKO_COLORS.denden
            : transparentRoll ? TAIKO_COLORS.rollOpaque : TAIKO_COLORS.roll;
          ctx.strokeStyle = selected ? TAIKO_COLORS.selFrame :
            transparentRoll ? "rgb(255,255,255)" : "rgba(255,255,255,0.9)";
          ctx.lineWidth = 2;
          // 透過時は始点だけを塗り、終点は本体の枠線をそのまま見せる。
          for (let cap = 0; cap < (transparentRoll ? 1 : 2); cap++) {
            const cx = cap === 0 ? x : x2;
            if (cx < playX0 - r || cx > playX1 + r) continue;
            ctx.beginPath();
            ctx.arc(cx, yMid, r, 0, Math.PI * 2);
            ctx.save();
            if (showNoteInfo && cap === 0) ctx.globalAlpha = 0.7;
            ctx.fill(); ctx.stroke();
            ctx.restore();
          }
          /* 風船は必要打数を本体の中央に出す。
             長い風船で端が画面外でも読めるよう、表示位置は画面内に寄せる。 */
          if (isDen && note.requiredHits > 0) {
            const left = Math.min(x, x2), right = Math.max(x, x2);
            /* 端の円に重ならないよう本体の内側に置きたいが、短い風船では
               内側の余地が無い。その時は素直に中央へ置く
               （内側だけで判定すると短い風船で数字が出なくなる）。 */
            const inL = left + r, inR = right - r;
            let tx = inR > inL ? (inL + inR) / 2 : (left + right) / 2;
            /* 長い風船で端が画面外でも読めるよう、見えている範囲に寄せる */
            const visL = Math.max(left, playX0 + 3);
            const visR = Math.min(right, playX1 - 3);
            if (visR >= visL) {
              tx = Math.max(visL, Math.min(visR, tx));
              ctx.save();
              ctx.font = getAppCanvasUiFont("bold " + Math.max(9, Math.round(r * 1.05)) + "px sans-serif");
              ctx.textAlign = "center"; ctx.textBaseline = "middle";
              ctx.fillStyle = TAIKO_COLORS.dendenText;
              ctx.fillText(String(note.requiredHits), tx, yMid + 0.5);
              ctx.restore();
            }
          }
        } else {
          ctx.save();
          if (showNoteInfo) ctx.globalAlpha = 0.7;
          ctx.beginPath();
          ctx.fillStyle = note.kind === "kat" ? TAIKO_COLORS.kat : TAIKO_COLORS.don;
          ctx.arc(x, yMid, r, 0, Math.PI * 2); ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = selected ? TAIKO_COLORS.selFrame : "rgba(255,255,255,0.9)";
          ctx.stroke();
          ctx.restore();
        }
        /* クリック判定用に、実際に描いた位置と大きさを残す
           （描画順のまま push するので、後ろの要素ほど前面） */
        let hit = hits[hitCount];
        if (!hit) {
          hit = {};
          hits[hitCount] = hit;
        }
        hit.note = note;
        hit.diff = diff;
        hit.lane = i;
        hit.x = x;
        hit.x2 = isRoll ? x2 : x;
        hit.y = yMid;
        hit.r = r;
        hitCount++;
      }
    }
    // 上位レイヤーは通常ノーツより後に描き、クリック判定も同じ順序に揃える。
    for (const swell of upperSwells) {
      drawTaikoGameSwell(ctx, swell.x, swell.y, swell.r, laneH, swell.note, currentTime, 'lazer');
      let hit = hits[hitCount];
      if (!hit) hits[hitCount] = hit = {};
      Object.assign(hit, swell, { x2: swell.x });
      hitCount++;
    }
    // 全ノーツ本体の後に文字を描き、隣の円による文字の塗りつぶしを防ぐ。
    if (showNoteInfo) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let h = 0; h < hitCount; h++) {
        const hit = hits[h];
        const text = taikoNoteInfoText(hit.note, noteInfoMode);
        if (noteInfoMode === 'snap' && text !== '？') {
          drawTaikoSnapFractions(ctx, text, hit.x, hit.y, hit.r);
          continue;
        }
        const lines = text.split('\n');
        let fontSize = Math.max(1, Math.min(24, hit.r * 1.05) * 0.85);
        if (lines.length > 1) fontSize = Math.min(fontSize, hit.r * 1.65 / (lines.length * 1.1));
        ctx.font = getAppCanvasUiFont(fontSize + 'px sans-serif');
        const width = Math.max(...lines.map(line => ctx.measureText(line).width));
        const maxWidth = hit.r * 1.65 * 0.85;
        if (width > maxWidth) {
          fontSize = Math.max(1, fontSize * maxWidth / width);
          ctx.font = getAppCanvasUiFont(fontSize + 'px sans-serif');
        }
        const lineHeight = fontSize * 1.1;
        for (let line = 0; line < lines.length; line++) {
          ctx.fillText(lines[line], hit.x, hit.y + (line - (lines.length - 1) / 2) * lineHeight);
        }
      }
      ctx.restore();
    }
  }
  ctx.restore();

  // 選択枠はノーツより前面に表示し、難易度名の領域には描かない。
  if (selectionBounds) {
    ctx.save();
    ctx.beginPath(); ctx.rect(playX0, 0, playX1 - playX0, cssH); ctx.clip();
    ctx.strokeStyle = TAIKO_COLORS.selFrame;
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(selectionBounds.left), Math.round(selectionBounds.top),
      Math.round(selectionBounds.right - selectionBounds.left),
      Math.round(selectionBounds.bottom - selectionBounds.top));
    ctx.restore();
  }

  // 判定ライン（中央・全高）
  ctx.strokeStyle = "#ff5a5a"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(judgmentX, 0); ctx.lineTo(judgmentX, cssH); ctx.stroke();

  // レーン区切り線（全幅）
  ctx.strokeStyle = "#2a2a33"; ctx.lineWidth = 1;
  for (let i = 0; i <= regularRows; i++) {
    const y = topPad + i * laneH;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cssW, y); ctx.stroke();
  }
  if (spectrogram) {
    ctx.beginPath(); ctx.moveTo(0, gridY1); ctx.lineTo(cssW, gridY1); ctx.stroke();
  }

  // 左の難易度名・Timing Point情報カラム（ノーツの上に被せる）
  ctx.fillStyle = "#16161b";
  ctx.fillRect(0, 0, labelW, cssH);
  ctx.strokeStyle = "#2a2a33"; ctx.lineWidth = 1;
  if (timingInfoW > 0) {
    ctx.beginPath(); ctx.moveTo(diffLabelW, 0); ctx.lineTo(diffLabelW, cssH); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(labelW, 0); ctx.lineTo(labelW, cssH); ctx.stroke();
  ctx.font = getAppCanvasUiFont("13px sans-serif");
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const labelLineH = 16;               // 折り返し1行の高さ
  for (let i = 0; i < n; i++) {
    const yTop = topPad + i * laneH;
    const yMid = yTop + laneH / 2;
    const isSound = i === soundLane;
    if (isSound) {
      // 効果音を鳴らすレーンを強調
      ctx.fillStyle = "rgba(110,231,154,0.14)";
      ctx.fillRect(0, yTop, labelW, laneH);
      ctx.fillStyle = "#6ee79a";
      ctx.fillRect(0, yTop, 3, laneH);
      ctx.beginPath(); ctx.arc(diffLabelW - 8, yMid, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#fff";
    /* テキストは x=10 から。右側は余白（効果音レーンは丸印ぶん多め）を空ける。
       レーンの高さに収まる行数だけ折り返し、縦中央に配置する。 */
    const textMaxW = diffLabelW - 10 - (isSound ? 14 : 6);
    const maxLines = Math.max(1, Math.floor((laneH - 2) / labelLineH));
    const labelText = diffs[i].name || "Diff " + (i + 1);
    const labelKey = ctx.font + "|" + labelText + "|" + textMaxW + "|" + maxLines;
    let labelCache = diffs[i]._spreadLabelCache;
    if (!labelCache || labelCache.key !== labelKey) {
      labelCache = { key: labelKey, lines: taikoWrapLines(ctx, labelText, textMaxW, maxLines) };
      diffs[i]._spreadLabelCache = labelCache;
    }
    const lines = labelCache.lines;
    let ty = yMid - ((lines.length - 1) * labelLineH) / 2;
    for (let li = 0; li < lines.length; li++) {
      ctx.fillText(lines[li], 10, ty);
      ty += labelLineH;
    }

    if (timingInfoW > 0) {
      const info = getTaikoTimingInfoAt(diffs[i].timingInfoPoints, currentTime);
      const compactLineH = Math.max(7, Math.min(16, (laneH - 2) / 3));
      const infoFontPx = Math.max(7, Math.min(14, Math.floor(compactLineH - 1)));
      const infoLineH = Math.max(
        infoFontPx,
        Math.min(18, (laneH - infoFontPx - 2) / 2)
      );
      const tx = diffLabelW + timingInfoW / 2;
      let infoY = yMid - infoLineH;
      ctx.font = getAppCanvasUiFont(infoFontPx + "px sans-serif");
      ctx.textAlign = "center";
      ctx.fillStyle = "#dfb3b3";
      ctx.fillText(info ? formatTaikoTimingBpm(info.bpm) : "—", tx, infoY);
      infoY += infoLineH;
      ctx.fillStyle = "#b6d2ba";
      ctx.fillText(info && info.sv != null ? "x" + info.sv.toFixed(2) : "—", tx, infoY);
      infoY += infoLineH;
      ctx.fillStyle = "#c4b3df";
      ctx.fillText(info && info.volume != null ? Math.round(info.volume) + "%" : "—", tx, infoY);
      ctx.font = getAppCanvasUiFont("13px sans-serif");
      ctx.textAlign = "left";
    }
  }

  if (waveform) {
    ctx.fillStyle = '#fff'; ctx.font = getAppCanvasUiFont('13px sans-serif');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const lines = taikoWrapLines(ctx, opts.waveformLabel || 'lazer waveform', diffLabelW - 16,
      Math.max(1, Math.floor((laneH - 2) / labelLineH)));
    const yMid = topPad + (n + 0.5) * laneH;
    lines.forEach((line, i) => ctx.fillText(line, 10, yMid + (i - (lines.length - 1) / 2) * labelLineH));
  }
  if (onset) {
    ctx.fillStyle = '#fff'; ctx.font = getAppCanvasUiFont('13px sans-serif');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const lines = taikoWrapLines(ctx, opts.onsetLabel || 'Onset waveform', diffLabelW - 16,
      Math.max(1, Math.floor((laneH - 2) / labelLineH)));
    const yMid = topPad + (n + (waveform ? 1 : 0) + 0.5) * laneH;
    lines.forEach((line, i) => ctx.fillText(line, 10, yMid + (i - (lines.length - 1) / 2) * labelLineH));
  }
  if (spectrogram) {
    ctx.fillStyle = '#fff'; ctx.font = getAppCanvasUiFont('13px sans-serif');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const lines = taikoWrapLines(ctx, opts.spectrogramLabel || 'Spectrogram', diffLabelW - 16,
      Math.max(1, Math.floor((spectrumH - 2) / labelLineH)));
    const yMid = spectrumY + spectrumH / 2;
    lines.forEach((line, i) => ctx.fillText(line, 10, yMid + (i - (lines.length - 1) / 2) * labelLineH));
  }

  if (!playable) {
    ctx.fillStyle = "#777"; ctx.font = getAppCanvasUiFont("14px sans-serif");
    ctx.textAlign = "center"; ctx.textBaseline = "bottom";
    ctx.fillText(opts.idleText || "osu! を再生すると流れます", (labelW + cssW) / 2, cssH - 6);
  }

  /* ドラッグ中の選択範囲（ラバーバンド）。ノーツより後＝最前面に描く */
  const mq = opts.marquee;
  if (mq) {
    const mx = Math.min(mq.x0, mq.x1), my = Math.min(mq.y0, mq.y1);
    const mw = Math.abs(mq.x1 - mq.x0), mh = Math.abs(mq.y1 - mq.y0);
    ctx.fillStyle = TAIKO_COLORS.selFill;
    ctx.fillRect(mx, my, mw, mh);
  }

  /* クリック判定用のジオメトリを保存（レーン選択・ノーツ選択の両方で使う）。
     playX0 = プレイフィールドの左端。ここより左は難易度名のラベル列で、
     ノーツの上に被せて描いている＝見えていないので、ノーツ判定から除外させる。 */
  hits.length = hitCount;
  spreadGeom.topPad = topPad;
  spreadGeom.maxLaneScroll = maxLaneScroll;
  spreadGeom.laneScroll = laneScroll;
  spreadGeom.diffLabelW = diffLabelW;
  spreadGeom.viewportHeight = cssH;
  spreadGeom.laneH = laneH;
  spreadGeom.n = n;
  spreadGeom.rowCount = rowCount;
  spreadGeom.spectrogramHeight = spectrumH;
  spreadGeom.spectrogramTop = spectrumY;
  spreadGeom.hits = hits;
  spreadGeom.playX0 = playX0;
  spreadGeom.currentTime = currentTime;
  spreadGeom.judgmentX = judgmentX;
  canvas.__spreadGeom = spreadGeom;
}
