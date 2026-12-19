// プレビュー設定カードのDOMと入力イベントを構築する。再生への副作用はコールバックに委譲する。
function setupElectronPreviewSettings({ previewSettingsBody, viewSettingsBody, text: electronText,
  options, display, events, sounds, constants }) {
  /* 設定画面「プレビュータブ設定」カードに Diff順 / 効果音の種類・音量 を追加 */
  if (typeof previewSettingsBody !== 'undefined' && previewSettingsBody) {
    var displayModeSection = document.createElement('div');
    displayModeSection.className = 'etb-sfx-settings etb-settings-row';
    var displayModeTitle = document.createElement('div');
    displayModeTitle.id = 'etb-preview-display-mode-title';
    displayModeTitle.className = 'etb-sfx-settings-title';
    displayModeTitle.textContent = electronText('electronPreviewDisplayMode');
    displayModeSection.appendChild(displayModeTitle);
    var displayModeSelect = document.createElement('select');
    displayModeSelect.id = 'etb-preview-display-mode';
    displayModeSelect.className = 'etb-settings-select';
    displayModeSelect.setAttribute('aria-labelledby', displayModeTitle.id);
    ['stable', 'lazer'].forEach(function(mode) {
      var item = document.createElement('option');
      item.value = mode;
      item.textContent = 'osu!' + mode;
      item.selected = mode === options.displayMode;
      displayModeSelect.appendChild(item);
    });
    displayModeSelect.addEventListener('change', function() {
      options.displayMode = displayModeSelect.value === 'lazer' ? 'lazer' : 'stable';
      try { localStorage.setItem('moddingHelperPreviewDisplayMode', options.displayMode); } catch (e) {}
    });
    displayModeSection.appendChild(displayModeSelect);
    previewSettingsBody.appendChild(displayModeSection);

    /* Diff順（難→易 / 易→難）の切替 */
    var diffOrderSection = document.createElement('div');
    diffOrderSection.className = 'etb-sfx-settings etb-settings-row';
    var doTitle = document.createElement('div');
    doTitle.className = 'etb-sfx-settings-title';
    doTitle.id = 'etb-difforder-title';
    doTitle.textContent = electronText('electronDiffOrder');
    diffOrderSection.appendChild(doTitle);
    var diffOrderSelect = document.createElement('select');
    diffOrderSelect.id = 'etb-difforder';
    diffOrderSelect.className = 'etb-settings-select';
    diffOrderSelect.setAttribute('aria-labelledby', doTitle.id);
    [
      { desc: true,  id: 'etb-difforder-desc', key: 'electronHardToEasy' },
      { desc: false, id: 'etb-difforder-asc',  key: 'electronEasyToHard' }
    ].forEach(function (opt) {
      var txt = document.createElement('option');
      txt.value = opt.desc ? '1' : '0';
      txt.selected = opt.desc === options.diffDescending;
      txt.id = opt.id; txt.textContent = electronText(opt.key);
      diffOrderSelect.appendChild(txt);
    });
    diffOrderSelect.addEventListener('change', function () {
      options.diffDescending = diffOrderSelect.value === '1';
      try { localStorage.setItem('moddingHelperPreviewDiffDesc', options.diffDescending ? '1' : '0'); } catch (e) {}
      events.diffOrderChanged();
    });
    diffOrderSection.appendChild(diffOrderSelect);

    /* 表示モード（ワイド / コンパクト）の切替。カードは別だがここでまとめて組む */
    if (typeof viewSettingsBody !== 'undefined' && viewSettingsBody) {
      var viewModeSection = document.createElement('div');
      viewModeSection.className = 'etb-sfx-settings etb-settings-row';
      var viewModeTitle = document.createElement('div');
      viewModeTitle.className = 'etb-sfx-settings-title';
      viewModeTitle.id = 'etb-viewmode-title';
      viewModeTitle.textContent = electronText('electronDisplayMode');
      viewModeSection.appendChild(viewModeTitle);
      var viewModeSelect = document.createElement('select');
      viewModeSelect.id = 'etb-viewmode';
      viewModeSelect.className = 'etb-settings-select';
      viewModeSelect.setAttribute('aria-labelledby', viewModeTitle.id);
      [
        { mode: 'wide',    id: 'etb-viewmode-wide',    key: 'electronWide' },
        { mode: 'compact', id: 'etb-viewmode-compact', key: 'electronCompact' }
      ].forEach(function (opt) {
        var txt = document.createElement('option');
        txt.value = opt.mode;
        txt.selected = opt.mode === display.getViewMode();
        txt.id = opt.id; txt.textContent = electronText(opt.key);
        viewModeSelect.appendChild(txt);
      });
      viewModeSelect.addEventListener('change', function () {
        display.setViewMode(viewModeSelect.value);
        try { localStorage.setItem('moddingHelperViewMode', display.getViewMode()); } catch (e) {}
        display.applyViewModeUi();
        /* ウィンドウサイズもモードに合わせる。
           コンパクト → 標準のデスクトップサイズ / ワイド → 画面いっぱい。
           どちらも固定ではないので、以後は自由にリサイズできる。 */
        var api = window.electronAPI;
        if (display.getViewMode() === 'compact') { if (api && api.standardSize) api.standardSize(); }
        else if (api && api.maximizeFull) api.maximizeFull();
      });
      viewModeSection.appendChild(viewModeSelect);
      viewSettingsBody.appendChild(viewModeSection);

      var tagDisplaySection = document.createElement('div');
      tagDisplaySection.className = 'etb-sfx-settings etb-settings-row';
      var tagDisplayTitle = document.createElement('div');
      tagDisplayTitle.className = 'etb-sfx-settings-title';
      tagDisplayTitle.id = 'etb-tagdisplay-title';
      tagDisplayTitle.textContent = electronText('electronTagDisplay');
      tagDisplaySection.appendChild(tagDisplayTitle);
      var tagDisplaySelect = document.createElement('select');
      tagDisplaySelect.id = 'etb-tagdisplay';
      tagDisplaySelect.className = 'etb-settings-select';
      tagDisplaySelect.setAttribute('aria-labelledby', tagDisplayTitle.id);
      [
        { mode: 'text', id: 'etb-tagdisplay-text', key: 'electronTagDisplayText' },
        { mode: 'buttons', id: 'etb-tagdisplay-buttons', key: 'electronTagDisplayButtons' }
      ].forEach(function(opt) {
        var text = document.createElement('option');
        text.value = opt.mode;
        text.selected = display.getTagDisplayMode() === opt.mode;
        text.id = opt.id;
        text.textContent = electronText(opt.key);
        tagDisplaySelect.appendChild(text);
      });
      tagDisplaySelect.addEventListener('change', function() {
        display.setTagDisplayMode(tagDisplaySelect.value);
        try { localStorage.setItem('moddingHelperTagDisplayMode', display.getTagDisplayMode()); } catch (e) {}
        display.redrawMetadata();
      });
      tagDisplaySection.appendChild(tagDisplaySelect);
      viewSettingsBody.appendChild(tagDisplaySection);
    }

    previewSettingsBody.appendChild(diffOrderSection);

    var judgementSection = document.createElement('div');
    judgementSection.className = 'etb-sfx-settings etb-settings-row';
    var judgementTitle = document.createElement('div');
    judgementTitle.className = 'etb-sfx-settings-title';
    judgementTitle.id = 'etb-preview-judgement-title';
    judgementTitle.textContent = electronText('electronJudgementLine');
    judgementSection.appendChild(judgementTitle);
    var judgementSelect = document.createElement('select');
    judgementSelect.id = 'etb-preview-judgement';
    judgementSelect.className = 'etb-settings-select';
    judgementSelect.setAttribute('aria-labelledby', judgementTitle.id);
    [
      { value: 'center', fraction: constants.judgeCenter, key: 'electronCenter' },
      { value: 'middle', fraction: constants.judgeMiddle, key: 'electronJudgementMiddle' },
      { value: 'left', fraction: constants.judgeLeft, key: 'electronLeft' }
    ].forEach(function(opt) {
      var item = document.createElement('option');
      item.value = opt.value;
      item.selected = options.judgementFraction === opt.fraction;
      item.setAttribute('data-i18n', opt.key);
      item.textContent = electronText(opt.key);
      judgementSelect.appendChild(item);
    });
    judgementSelect.addEventListener('change', function() {
      options.judgementFraction = judgementSelect.value === 'left' ? constants.judgeLeft
        : judgementSelect.value === 'middle' ? constants.judgeMiddle : constants.judgeCenter;
      try { localStorage.setItem('moddingHelperPreviewJudgeFrac', String(options.judgementFraction)); } catch (e) {}
    });
    judgementSection.appendChild(judgementSelect);
    previewSettingsBody.appendChild(judgementSection);

    var beatIndicatorSection = document.createElement('div');
    beatIndicatorSection.className = 'etb-sfx-settings etb-settings-row';
    var beatIndicatorTitle = document.createElement('div');
    beatIndicatorTitle.id = 'etb-preview-beat-indicator-title';
    beatIndicatorTitle.className = 'etb-sfx-settings-title';
    beatIndicatorTitle.textContent = electronText('electronBeatIndicator');
    beatIndicatorSection.appendChild(beatIndicatorTitle);
    var beatIndicatorSelect = document.createElement('select');
    beatIndicatorSelect.id = 'etb-preview-beat-indicator';
    beatIndicatorSelect.className = 'etb-settings-select';
    beatIndicatorSelect.setAttribute('aria-labelledby', beatIndicatorTitle.id);
    [
      { value: 'flash', key: 'electronBeatIndicatorFlash' },
      { value: 'dot', key: 'electronBeatIndicatorDot' }
    ].forEach(function(opt) {
      var item = document.createElement('option');
      item.value = opt.value;
      item.selected = options.beatIndicator === opt.value;
      item.setAttribute('data-i18n', opt.key);
      item.textContent = electronText(opt.key);
      beatIndicatorSelect.appendChild(item);
    });
    beatIndicatorSelect.addEventListener('change', function() {
      options.beatIndicator = beatIndicatorSelect.value === 'dot' ? 'dot' : 'flash';
      try { localStorage.setItem('moddingHelperPreviewBeatIndicator', options.beatIndicator); } catch (e) {}
    });
    beatIndicatorSection.appendChild(beatIndicatorSelect);
    previewSettingsBody.appendChild(beatIndicatorSection);

    /* Diff の表示/非表示（読み込み中の譜面に応じて動的生成） */
    var diffVisSection = document.createElement('div');
    diffVisSection.className = 'etb-sfx-settings';
    var dvTitle = document.createElement('div');
    dvTitle.className = 'etb-sfx-settings-title';
    dvTitle.id = 'etb-diffvis-title';
    dvTitle.textContent = electronText('electronShownDiffs');
    diffVisSection.appendChild(dvTitle);
    var diffVisList = document.createElement('div');
    diffVisList.id = 'etb-diffvis-list';
    diffVisSection.appendChild(diffVisList);
    previewSettingsBody.appendChild(diffVisSection);

    /* 現在の譜面から表示チェックリストを作り直す（設定画面を開いた時に呼ぶ） */
    var rebuildDiffVisibilityList = function () {
      diffVisList.innerHTML = '';
      var diffs = events.getDiffs();
      if (!diffs.length) {
        var none = document.createElement('div');
        none.className = 'etb-sfx-none'; none.id = 'etb-diffvis-none';
        var emptyKey = window.__allAnalysisDiffsExcluded ? 'noAnalysisDiffs' : 'electronNoBeatmapLoaded';
        none.setAttribute('data-i18n', emptyKey);
        none.textContent = electronText(emptyKey);
        diffVisList.appendChild(none);
      }
      diffs.forEach(function (d) {
        var lb = document.createElement('label');
        lb.className = 'etb-sfx-opt';
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !options.hiddenDiffs[d.fileName];
        cb.addEventListener('change', function () {
          if (cb.checked) delete options.hiddenDiffs[d.fileName];
          else options.hiddenDiffs[d.fileName] = true;
          events.visibilityChanged();
        });
        lb.appendChild(cb);
        lb.appendChild(document.createTextNode(' ' + (d.name || d.fileName)));
        diffVisList.appendChild(lb);
      });
      var waveformLabel = document.createElement('label');
      waveformLabel.className = 'etb-sfx-opt';
      var waveformCb = document.createElement('input');
      waveformCb.type = 'checkbox';
      waveformCb.id = 'etb-preview-waveform-cb';
      waveformCb.checked = options.showWaveform;
      waveformCb.addEventListener('change', function() {
        options.showWaveform = waveformCb.checked;
        try { localStorage.setItem('moddingHelperPreviewWaveform', options.showWaveform ? '1' : '0'); } catch (e) {}
      });
      var waveformText = document.createElement('span');
      waveformText.setAttribute('data-i18n', 'electronPreviewWaveform');
      waveformText.textContent = electronText('electronPreviewWaveform');
      waveformLabel.appendChild(waveformCb);
      waveformLabel.appendChild(document.createTextNode(' '));
      waveformLabel.appendChild(waveformText);
      diffVisList.appendChild(waveformLabel);
      var onsetLabel = document.createElement('label');
      onsetLabel.className = 'etb-sfx-opt';
      var onsetCb = document.createElement('input');
      onsetCb.type = 'checkbox';
      onsetCb.id = 'etb-preview-onset-cb';
      onsetCb.checked = options.showOnset;
      onsetCb.addEventListener('change', function() {
        options.showOnset = onsetCb.checked;
        try { localStorage.setItem('moddingHelperPreviewOnset', options.showOnset ? '1' : '0'); } catch (e) {}
      });
      var onsetText = document.createElement('span');
      onsetText.setAttribute('data-i18n', 'electronPreviewOnset');
      onsetText.textContent = electronText('electronPreviewOnset');
      onsetLabel.appendChild(onsetCb);
      onsetLabel.appendChild(document.createTextNode(' '));
      onsetLabel.appendChild(onsetText);
      diffVisList.appendChild(onsetLabel);
      var spectrogramLabel = document.createElement('label');
      spectrogramLabel.className = 'etb-sfx-opt';
      var spectrogramCb = document.createElement('input');
      spectrogramCb.type = 'checkbox';
      spectrogramCb.id = 'etb-preview-spectrogram-cb';
      spectrogramCb.checked = options.showSpectrogram;
      spectrogramCb.addEventListener('change', function() {
        options.showSpectrogram = spectrogramCb.checked;
        try { localStorage.setItem('moddingHelperPreviewSpectrogram', options.showSpectrogram ? '1' : '0'); } catch (e) {}
      });
      var spectrogramText = document.createElement('span');
      spectrogramText.setAttribute('data-i18n', 'spectrogramGraphTitle');
      spectrogramText.textContent = electronText('spectrogramGraphTitle');
      spectrogramLabel.appendChild(spectrogramCb);
      spectrogramLabel.appendChild(document.createTextNode(' '));
      spectrogramLabel.appendChild(spectrogramText);
      diffVisList.appendChild(spectrogramLabel);
    };
    window.__spreadRebuildDiffList = rebuildDiffVisibilityList;

    /* その他のプレビュー設定 */
    var otherSection = document.createElement('div');
    otherSection.className = 'etb-sfx-settings';
    var otherTitle = document.createElement('div');
    otherTitle.className = 'etb-sfx-settings-title';
    otherTitle.id = 'etb-preview-other-title';
    otherTitle.textContent = electronText('electronOtherSettings');
    otherSection.appendChild(otherTitle);
    [
      {
        id: 'etb-preview-fit-lanes-cb',
        textId: 'etb-preview-fit-lanes-text',
        key: 'electronPreviewFitLanes',
        checked: options.fitLanes,
        change: function(checked) {
          options.fitLanes = checked;
          events.fitLanesChanged();
          try { localStorage.setItem('moddingHelperPreviewFitLanes', checked ? '1' : '0'); } catch (e) {}
        }
      },
      {
        id: 'etb-preview-transparent-sliders-cb',
        textId: 'etb-preview-transparent-sliders-text',
        key: 'electronTransparentSliders',
        checked: options.transparentSliders,
        change: function(checked) {
          options.transparentSliders = checked;
          try {
            localStorage.setItem(
              'moddingHelperPreviewTransparentSliders',
              checked ? '1' : '0'
            );
          } catch (e) {}
        }
      },
      {
        id: 'etb-preview-kiai-cb',
        textId: 'etb-preview-kiai-text',
        key: 'electronHighlightKiai',
        checked: options.highlightKiai,
        change: function(checked) {
          options.highlightKiai = checked;
          try {
            localStorage.setItem(
              'moddingHelperPreviewKiaiHighlight',
              checked ? '1' : '0'
            );
          } catch (e) {}
        }
      },
      {
        id: 'etb-preview-nc-cb',
        textId: 'etb-preview-nc-text',
        key: 'electronHighlightNcBarlines',
        checked: options.showNc,
        change: function(checked) {
          options.showNc = checked;
          try {
            localStorage.setItem(
              'moddingHelperPreviewNcCymbal',
              checked ? '1' : '0'
            );
          } catch (e) {}
        }
      },
      {
        id: 'etb-preview-timing-info-cb',
        textId: 'etb-preview-timing-info-text',
        key: 'electronShowPreviewTimingInfo',
        checked: options.showTimingInfo,
        change: function(checked) {
          options.showTimingInfo = checked;
          /* 情報カラム分だけプレイフィールド幅が変わるため基準ズームも再計算する。 */
          events.timingInfoChanged();
          try {
            localStorage.setItem(
              'moddingHelperPreviewTimingInfo',
              checked ? '1' : '0'
            );
          } catch (e) {}
        }
      }
    ].forEach(function(opt) {
      var lb = document.createElement('label');
      lb.className = 'etb-sfx-opt';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = opt.id;
      cb.checked = opt.checked;
      cb.addEventListener('change', function() {
        opt.change(cb.checked);
      });
      var txt = document.createElement('span');
      txt.id = opt.textId;
      txt.textContent = electronText(opt.key);
      lb.appendChild(cb);
      lb.appendChild(document.createTextNode(' '));
      lb.appendChild(txt);
      otherSection.appendChild(lb);
    });
    previewSettingsBody.appendChild(otherSection);

    var sfxSection = document.createElement('div');
    sfxSection.className = 'etb-sfx-settings';
    var sfxTitle = document.createElement('div');
    sfxTitle.className = 'etb-sfx-settings-title';
    sfxTitle.id = 'etb-sfx-settings-title';
    sfxTitle.textContent = electronText('electronHitSoundSet');
    sfxSection.appendChild(sfxTitle);
    sounds.setupSkinSelection(sfxSection);
    var audioControls = document.createElement('div');
    audioControls.className = 'etb-sfx-audio-controls';

    /* 音量（0〜100）: スライダー + 数値入力（同期） */
    var volRow = document.createElement('div');
    volRow.className = 'etb-sfx-vol';
    var volLabel = document.createElement('span');
    volLabel.id = 'etb-sfx-vol-label'; volLabel.className = 'etb-sfx-vol-label';
    volLabel.textContent = electronText('electronHitSoundVolume');
    var volRange = document.createElement('input');
    volRange.type = 'range'; volRange.min = '0'; volRange.max = '100'; volRange.step = '1';
    volRange.className = 'etb-sfx-vol-range';
    var volNum = document.createElement('input');
    volNum.type = 'number'; volNum.min = '0'; volNum.max = '100'; volNum.step = '1';
    volNum.id = 'etb-sfx-vol-input'; volNum.className = 'etb-sfx-vol-num';
    var applyVol = function (v, from) {
      v = Math.max(0, Math.min(100, Math.round(v)));
      options.sfxVolume = v / 100;
      try { localStorage.setItem('moddingHelperSfxVolume', String(v)); } catch (e) {}
      sounds.setVolume(options.sfxVolume);
      if (from !== 'range') volRange.value = String(v);
      if (from !== 'num') volNum.value = String(v);
    };
    var initVol = Math.round(options.sfxVolume * 100);
    volRange.value = String(initVol); volNum.value = String(initVol);
    volRange.addEventListener('input', function () { applyVol(parseInt(volRange.value, 10) || 0, 'range'); });
    volNum.addEventListener('input', function () {
      var v = parseInt(volNum.value, 10); if (Number.isFinite(v)) applyVol(v, 'num');
    });
    volRow.appendChild(volLabel);
    volRow.appendChild(volRange);
    volRow.appendChild(volNum);
    audioControls.appendChild(volRow);

    /* 曲の音量（0〜100）: スライダー + 数値入力（同期） */
    var mVolRow = document.createElement('div');
    mVolRow.className = 'etb-sfx-vol';
    var mVolLabel = document.createElement('span');
    mVolLabel.id = 'etb-music-vol-label'; mVolLabel.className = 'etb-sfx-vol-label';
    mVolLabel.textContent = electronText('electronMusicVolume');
    var mVolRange = document.createElement('input');
    mVolRange.type = 'range'; mVolRange.min = '0'; mVolRange.max = '100'; mVolRange.step = '1';
    mVolRange.className = 'etb-sfx-vol-range';
    var mVolNum = document.createElement('input');
    mVolNum.type = 'number'; mVolNum.min = '0'; mVolNum.max = '100'; mVolNum.step = '1';
    mVolNum.id = 'etb-music-vol-input'; mVolNum.className = 'etb-sfx-vol-num';
    var applyMusicVol = function (v, from) {
      v = Math.max(0, Math.min(100, Math.round(v)));
      options.musicVolume = v / 100;
      try { localStorage.setItem('moddingHelperMusicVolume', String(v)); } catch (e) {}
      sounds.setMusicVolume(options.musicVolume);
      if (from !== 'range') mVolRange.value = String(v);
      if (from !== 'num') mVolNum.value = String(v);
    };
    var initMVol = Math.round(options.musicVolume * 100);
    mVolRange.value = String(initMVol); mVolNum.value = String(initMVol);
    mVolRange.addEventListener('input', function () { applyMusicVol(parseInt(mVolRange.value, 10) || 0, 'range'); });
    mVolNum.addEventListener('input', function () {
      var v = parseInt(mVolNum.value, 10); if (Number.isFinite(v)) applyMusicVol(v, 'num');
    });
    mVolRow.appendChild(mVolLabel);
    mVolRow.appendChild(mVolRange);
    mVolRow.appendChild(mVolNum);
    audioControls.appendChild(mVolRow);

    /* 効果音タイミング補正(ms): 基準値 0、+で遅らせ / -で早める */
    var offRow = document.createElement('div');
    offRow.className = 'etb-sfx-vol';
    var offLabel = document.createElement('span');
    offLabel.id = 'etb-sfx-offset-label'; offLabel.className = 'etb-sfx-vol-label';
    offLabel.textContent = electronText('electronHitSoundOffset');
    var offRange = document.createElement('input');
    offRange.type = 'range'; offRange.min = '-100'; offRange.max = '100'; offRange.step = '1';
    offRange.className = 'etb-sfx-vol-range';
    var offNum = document.createElement('input');
    offNum.type = 'number'; offNum.min = String(-constants.sfxTimingLimitMs);
    offNum.max = String(constants.sfxTimingLimitMs); offNum.step = '1';
    offNum.id = 'etb-sfx-offset-input'; offNum.className = 'etb-sfx-vol-num';
    var applyTimingAdjustment = function (v, from) {
      v = Math.max(-constants.sfxTimingLimitMs, Math.min(constants.sfxTimingLimitMs, Math.round(v)));
      options.sfxTimingAdjustment = v;
      try {
        localStorage.setItem('moddingHelperSfxTimingAdjustment', String(v));
        /* 旧バージョンへ戻した場合も同じタイミングになるよう、旧キーも更新する。 */
        localStorage.setItem('moddingHelperSfxOffset', String(constants.sfxBaseDelayMs + v));
      } catch (e) {}
      if (from !== 'range') offRange.value = String(Math.max(-100, Math.min(100, v)));
      if (from !== 'num') offNum.value = String(v);
    };
    offRange.value = String(Math.max(-100, Math.min(100, options.sfxTimingAdjustment)));
    offNum.value = String(options.sfxTimingAdjustment);
    offRange.addEventListener('input', function () { applyTimingAdjustment(parseInt(offRange.value, 10) || 0, 'range'); });
    offNum.addEventListener('input', function () {
      var v = parseInt(offNum.value, 10); if (Number.isFinite(v)) applyTimingAdjustment(v, 'num');
    });
    offRow.appendChild(offLabel);
    offRow.appendChild(offRange);
    offRow.appendChild(offNum);
    audioControls.appendChild(offRow);
    sfxSection.appendChild(audioControls);

    previewSettingsBody.appendChild(sfxSection);
  }

}
