// 生の.osuテキストから、プレビューが使用するノーツ・タイミング情報を準備する。
function prepareElectronPreviewDiffs(raw) {
  return (raw || []).map(function (d) {
    var name = (typeof parseMetadataValue === 'function' && d.text
      && parseMetadataValue(d.text, 'Version')) || d.fileName || '';
    var notes = window.parseTaikoNotes(d.text);
    var red   = window.parseTaikoRedTiming ? window.parseTaikoRedTiming(d.text) : [];
    var green = (typeof parseInheritedTimingPoints === 'function')
      ? parseInheritedTimingPoints(d.text) : [];
    var sm = (typeof parseHitObjectEndSliderMultiplier === 'function')
      ? parseHitObjectEndSliderMultiplier(d.text) : 1.4;
    /* ゲーム画面表示(SV適用)用に、各ノーツのスクロール速度を1回だけ計算 */
    if (window.applyTaikoNoteVelocities) {
      window.applyTaikoNoteVelocities(notes, red, green, sm);
    }
    /* Test画面のスピナーは osu!stable の表示タイミングを再現する。
       単一のTiming Point一覧を使うため、先頭が緑線のlegacy挙動も保持される。 */
    if (window.applyTaikoStableSwellTimings) {
      window.applyTaikoStableSwellTimings(notes, d.text, sm);
    }
    var marks = window.parseTaikoTimelineMarks
      ? window.parseTaikoTimelineMarks(d.text) : null;
    var timingInfoPoints = window.parseTaikoTimingInfoPoints
      ? window.parseTaikoTimingInfoPoints(d.text) : [];
    notes.forEach(function(note) {
      var info = window.getTaikoTimingInfoAt
        ? window.getTaikoTimingInfoAt(timingInfoPoints, note.time) : null;
      note.infoVolume = info && Number.isFinite(info.volume) ? Math.round(info.volume) : null;
      note.infoSv = info && Number.isFinite(info.sv) ? info.sv : null;
      note.infoSnapText = typeof getTimingSnapDisplayCandidates === 'function'
        ? getTimingSnapDisplayCandidates(note.time, red).map(function(snap) {
          return '1/' + snap;
        }).join('\n') : '';
    });
    var lastNoteEnd = null;
    if (notes.length) {
      var lastNote = notes[notes.length - 1];
      lastNoteEnd = lastNote.endTime != null ? lastNote.endTime : lastNote.time;
    }
    var dominantBpm = window.getTaikoDominantBpm
      ? window.getTaikoDominantBpm(red, lastNoteEnd)
      : null;
    /* 両モードの小節線を読み込み時に生成し、切替時は再利用する。 */
    var barlinesByMode = { stable: [], lazer: [] };
    if (window.buildTaikoBarlinesByMode && notes.length) {
      barlinesByMode = window.buildTaikoBarlinesByMode(
        d.text,
        red,
        green,
        sm
      );
    }
    return {
      name: name,
      fileName: d.fileName || '',
      notes: notes,
      red: red,
      gridTimingPoints: parseElectronPreviewGridTiming(d.text),
      dominantBpm: dominantBpm,
      barlines: barlinesByMode.stable,
      barlinesByMode: barlinesByMode,
      ncCymbalsByMode: barlinesByMode.ncCymbalsByMode || { stable: [], lazer: [] },
      timingInfoPoints: timingInfoPoints,
      /* 進捗バー用マーカー(kiai/SV/BPM/PreviewTime/Bookmarks)を1回だけ解析 */
      marks: marks
    };
  });
}
