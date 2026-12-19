// プレビューのDOMを組み立てる。操作イベントと再生状態は呼び出し側で管理する。
function createElectronPreviewLayout(outBody, electronText) {
  var spPanel = document.createElement('section');
  spPanel.className = 'tab-panel';
  spPanel.id = 'tab-spreadPlay';

  /* ツールバー: スナップ選択 + ズーム(+/-) */
  var spBar = document.createElement('div');
  spBar.className = 'etb-spread-toolbar';
  spBar.innerHTML =
    /* 左: ズーム(+/-) */
    '<span class="etb-spread-zoom">' +
    '<button type="button" id="etb-spread-zoomin">＋</button>' +
    '<button type="button" id="etb-spread-zoomout">−</button>' +
    '</span>' +
    '<label class="etb-spread-sfx"><input type="checkbox" id="etb-spread-sfx-cb"> ' +
    '<span id="etb-spread-sfx-text" data-i18n="electronHitSounds">' +
      electronText('electronHitSounds') + '</span></label>' +
    '<label class="etb-spread-note-info">' +
    '<span id="etb-spread-note-info-label" data-i18n="electronNoteInfo">' +
      electronText('electronNoteInfo') + '</span> ' +
    '<select id="etb-spread-note-info">' +
    '<option value="none" id="etb-spread-note-info-none" data-i18n="electronNoteInfoNone">' +
      electronText('electronNoteInfoNone') + '</option>' +
    '<option value="combo" id="etb-spread-note-info-combo" data-i18n="electronNoteInfoCombo">' +
      electronText('electronNoteInfoCombo') + '</option>' +
    '<option value="volume" id="etb-spread-note-info-volume" data-i18n="electronNoteInfoVolume">' +
      electronText('electronNoteInfoVolume') + '</option>' +
    '<option value="sv">SV</option>' +
    '<option value="snap" id="etb-spread-note-info-snap" data-i18n="electronNoteInfoSnap">' +
      electronText('electronNoteInfoSnap') + '</option></select></label>' +
    /* 右: 小節/拍 + ビートスナップ(ドラッグ/マウスホイールで変更) */
    '<span class="etb-spread-right">' +
    '<span class="etb-spread-meter-panel">' +
    '<span class="etb-spread-meter-info">' +
    '<span><span id="etb-spread-meter-label" data-i18n="electronTimeSignature">' +
      electronText('electronTimeSignature') + '</span> <span id="etb-spread-meter-signature">--/4</span></span>' +
    '<span><span id="etb-spread-meter-position-label" data-i18n="electronMeasureBeat">' +
      electronText('electronMeasureBeat') + '</span> <span id="etb-spread-meter">--:--</span></span>' +
    '</span><span class="etb-spread-beat-indicators" id="etb-spread-beat-indicators" aria-hidden="true">' +
    Array.from({ length: 8 }, function () { return '<span class="etb-spread-beat-light" hidden></span>'; }).join('') +
    '</span></span>' +
    '<span class="etb-spread-snap2" id="etb-spread-snap2" data-i18n-title="electronSnapControlHint" title="' +
      electronText('electronSnapControlHint') + '">' +
    '<span id="etb-spread-snap-text" data-i18n="electronBeatSnapDivisor">' +
      electronText('electronBeatSnapDivisor') + '</span> ' +
    '<span class="etb-spread-snap-controls"><span class="etb-spread-snap-row">' +
    '<input type="range" aria-labelledby="etb-spread-snap-text" class="etb-spread-snap-slider" id="etb-spread-snap-slider" min="0" step="1">' +
    '<span class="etb-spread-snap-val" id="etb-spread-snap-val">1/4</span>' +
    '<input type="number" id="etb-spread-snap-input" aria-labelledby="etb-spread-snap-text" min="1" max="192" step="1" required hidden>' +
    '</span><select id="etb-spread-snap-group" aria-labelledby="etb-spread-snap-text">' +
    '<option value="common" id="etb-spread-snap-common" data-i18n="electronSnapCommon">' +
      electronText('electronSnapCommon') + '</option>' +
    '<option value="uncommon" id="etb-spread-snap-uncommon" data-i18n="electronSnapUncommon">' +
      electronText('electronSnapUncommon') + '</option>' +
    '<option value="all" id="etb-spread-snap-all" data-i18n="electronSnapAll">' +
      electronText('electronSnapAll') + '</option></select></span>' +
    '</span>' +
    '</span>';
  spPanel.appendChild(spBar);

  var spCanvas = document.createElement('canvas');
  spCanvas.id = 'etb-spread-canvas';
  spPanel.appendChild(spCanvas);

  /* 下部バー（osu!エディタ風）: 左=時間/％, 中央=進捗バー, 右=再生操作+速度 */
  var spBottom = document.createElement('div');
  spBottom.className = 'etb-spread-bottom';
  spBottom.innerHTML =
    '<span class="etb-sb-time" id="etb-sb-time" data-i18n-title="electronCopyTimeHint" title="' +
      electronText('electronCopyTimeHint') + '">00:00:000</span>' +
    '<span class="etb-sb-pct" id="etb-sb-pct">0.0%</span>' +
    '<span class="etb-sb-progress" id="etb-sb-progress" data-i18n-title="electronSeekHint" title="' +
      electronText('electronSeekHint') + '">' +
    '<canvas id="etb-sb-progress-canvas"></canvas>' +
    '</span>' +
    '<span class="etb-sb-controls">' +
    '<button type="button" id="etb-sb-play" data-i18n-title="electronPlay" title="' +
      electronText('electronPlay') + '">▶</button>' +
    '<button type="button" id="etb-sb-pause" data-i18n-title="electronPause" title="' +
      electronText('electronPause') + '">❚❚</button>' +
    '<button type="button" id="etb-sb-stop" data-i18n-title="electronStop" title="' +
      electronText('electronStop') + '">■</button>' +
    '<button type="button" id="etb-sb-test"  title="Test">Test</button>' +
    '</span>' +
    '<span class="etb-spread-speed" id="etb-spread-speed">' +
    '<button type="button" data-rate="0.25">25%</button>' +
    '<button type="button" data-rate="0.5">50%</button>' +
    '<button type="button" data-rate="0.75">75%</button>' +
    '<button type="button" data-rate="1">100%</button>' +
    '<button type="button" data-rate="1.5">150%</button>' +
    '</span>';
  spPanel.appendChild(spBottom);

  outBody.appendChild(spPanel);
  return { panel: spPanel, toolbar: spBar, canvas: spCanvas };
}
