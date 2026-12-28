// 表示・コピー用の整数化だけを行い、再生や描画が使う内部時刻は変更しない。
function formatElectronPreviewTime(ms, displayMode) {
  if (!isFinite(ms)) ms = 0;
  var negative;
  if (displayMode === 'lazer') {
    // TimeSpan と同じ100ns単位へ変換し、符号と絶対値を分けて整形する。
    var ticks = Math.trunc(ms * 10000);
    negative = ticks < 0;
    ms = Math.trunc(Math.abs(ticks) / 10000);
  } else {
    ms = roundOffsetToEven(ms);
    negative = ms < 0;
    ms = Math.abs(ms);
  }
  var pad = function(n, width) { return String(n).padStart(width, '0'); };
  return (negative ? '-' : '') + pad(Math.floor(ms / 60000), 2) + ':' +
    pad(Math.floor((ms % 60000) / 1000), 2) + ':' + pad(ms % 1000, 3);
}

// プレビューの再生・描画・設定を連携し、入力操作はpreviewInputに委譲する。
function createElectronPreview({ outBody, previewSettingsBody, viewSettingsBody, loadSettingsBody,
  text: electronText, playback, getSpreadTime, getPanelMode,
  getViewMode, setViewMode, applyViewModeUi, getTagDisplayMode, setTagDisplayMode, redrawMetadata }) {
  var options = {};
  options.beatIndicator = 'flash';
  try {
    if (localStorage.getItem('moddingHelperPreviewBeatIndicator') === 'dot') options.beatIndicator = 'dot';
  } catch (e) {}
  options.displayMode = 'stable';
  try {
    if (localStorage.getItem('moddingHelperPreviewDisplayMode') === 'lazer') options.displayMode = 'lazer';
  } catch (e) {}
  /* ── スプレッド表示タブ（exe 限定）──
     全難易度のノーツを等速(SV無視)で右→左に流し、osu! 再生に同期する。 */
  if (window.drawTaikoSpread && window.parseTaikoNotes) {
    /* スプレッド表示は「プレビュー」トップタブ専用。サブタブではなく
       プレビュー時のみ CSS で表示し、spPreviewOn で描画ループを回す。 */
    var spPreviewOn = false;

    var previewLayout = createElectronPreviewLayout(outBody, electronText);
    var spBar = previewLayout.toolbar;
    var spCanvas = previewLayout.canvas;
    options.noteInfo = 'none';
    try {
      var storedNoteInfo = localStorage.getItem('moddingHelperPreviewNoteInfo');
      if (['combo', 'volume', 'sv', 'snap'].indexOf(storedNoteInfo) >= 0) options.noteInfo = storedNoteInfo;
    } catch (e) {}
    var noteInfoSelect = spBar.querySelector('#etb-spread-note-info');
    noteInfoSelect.value = options.noteInfo;
    noteInfoSelect.addEventListener('change', function () {
      options.noteInfo = noteInfoSelect.value;
      try { localStorage.setItem('moddingHelperPreviewNoteInfo', options.noteInfo); } catch (e) {}
    });

    /* 表示状態: スナップ分割・ズーム(pxPerMs)・再生速度 */
    var SP_SNAP_GROUPS = {
      common: [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16],
      uncommon: [10, 11, 13, 14, 15, 17, 18, 19, 20, 21, 24, 27, 28, 30, 32, 36, 48]
    };
    SP_SNAP_GROUPS.uncommon = SP_SNAP_GROUPS.common.concat(SP_SNAP_GROUPS.uncommon)
      .sort(function (a, b) { return a - b; });
    var spSnapGroupName = 'common';
    var spSnapValues = { common: 4, uncommon: 10, all: null };
    var SP_SNAP_DIVS = SP_SNAP_GROUPS.common;
    var SP_WHEEL_SNAP_DIVS = [1, 2, 4, 8, 16];
    var spSnap = 4;
    try { var sn = parseInt(localStorage.getItem('moddingHelperPreviewSnap'), 10); if (SP_SNAP_DIVS.indexOf(sn) >= 0) spSnap = sn; } catch (e) {}
    spSnapValues.common = spSnap;
    try {
      var savedSnaps = JSON.parse(localStorage.getItem('moddingHelperPreviewSnapGroups'));
      if (savedSnaps) {
        Object.keys(spSnapValues).forEach(function (name) {
          var value = savedSnaps[name];
          if (Number.isInteger(value) && value >= 1 && value <= 192 &&
              (name === 'all' || SP_SNAP_GROUPS[name].indexOf(value) >= 0)) spSnapValues[name] = value;
        });
        if (Object.prototype.hasOwnProperty.call(spSnapValues, savedSnaps.group)) spSnapGroupName = savedSnaps.group;
      }
    } catch (e) {}
    if (spSnapValues.all === null && spSnapGroupName === 'all') spSnapValues.all = spSnap;
    spSnap = spSnapValues[spSnapGroupName];
    SP_SNAP_DIVS = SP_SNAP_GROUPS[spSnapGroupName] || [];
    var spPlaybackRate = 1;
    try { var pr = parseFloat(localStorage.getItem('moddingHelperPreviewRate')); if (pr === 0.25 || pr === 0.5 || pr === 0.75 || pr === 1 || pr === 1.5) spPlaybackRate = pr; } catch (e) {}
    /* Test: ゲーム画面表示（SV/BPM/SliderMultiplier を反映した実機同等のスクロール） */
    var spSvMode = false;
    /* 判定ラインの位置（プレイフィールド幅に対する割合）。
       左寄せの 0.2 は osu!taiko 実機の受け口位置（165/901.7≒0.18）に近い値。 */
    var SP_JUDGE_CENTER = 0.5, SP_JUDGE_MIDDLE = 0.35, SP_JUDGE_LEFT = 0.2;
    options.judgementFraction = SP_JUDGE_CENTER;
    try {
      var jf = parseFloat(localStorage.getItem('moddingHelperPreviewJudgeFrac'));
      if (jf === SP_JUDGE_LEFT || jf === SP_JUDGE_MIDDLE || jf === SP_JUDGE_CENTER) options.judgementFraction = jf;
    } catch (e) {}

    /* Diff順: true=難→易(上が難しい / 既定), false=易→難(上が易しい) */
    options.diffDescending = true;
    try { if (localStorage.getItem('moddingHelperPreviewDiffDesc') === '0') options.diffDescending = false; } catch (e) {}
    /* 非表示にするDiffは、曲フォルダごとのDiff設定から復元する。 */
    options.hiddenDiffs = window.__previewHiddenDiffs || Object.create(null);
    options.showWaveform = true;
    try { options.showWaveform = localStorage.getItem('moddingHelperPreviewWaveform') !== '0'; } catch (e) {}
    options.showOnset = false;
    try { options.showOnset = localStorage.getItem('moddingHelperPreviewOnset') === '1'; } catch (e) {}
    options.showSpectrogram = false;
    try { options.showSpectrogram = localStorage.getItem('moddingHelperPreviewSpectrogram') === '1'; } catch (e) {}
    var spVisibleDiffsRef = null;
    var spVisibleDiffs = [];
    var spVisibleDiffsDirty = true;
    var saveHiddenDiffs = function () {
      if (window.__setPreviewHiddenDiffs) window.__setPreviewHiddenDiffs(options.hiddenDiffs);
    };
    var SP_FALLBACK_BASE_PX = 0.32;
    var SP_ZOOM_RATIO_MIN = 0.06 / SP_FALLBACK_BASE_PX;
    var SP_ZOOM_RATIO_MAX = 2.2 / SP_FALLBACK_BASE_PX;
    var spBasePxPerMs = SP_FALLBACK_BASE_PX;
    var spZoomRatio = 1;
    var spPxPerMs = spBasePxPerMs;
    var spBaseSpeedKey = '';
    var spBaseSpeedDiffsRef = null;
    var spBaseSpeedCanvasWidth = -1;
    var spBaseSpeedTimingInfo = null;
    var setSpZoomRatio = function (ratio) {
      /* ゲーム画面表示(Test)中は実機と同じ速度で見せるためズーム不可 */
      if (spSvMode) return;
      spZoomRatio = Math.max(SP_ZOOM_RATIO_MIN, Math.min(SP_ZOOM_RATIO_MAX, ratio));
      spPxPerMs = spBasePxPerMs * spZoomRatio;
    };
    var setSpZoom = function (v) {
      setSpZoomRatio(v / spBasePxPerMs);
    };
    /* 全Diffの dominant BPM の中央値を使い、難易度固有の例外に引っ張られないようにする。 */
    var getSpreadRepresentativeBpm = function (diffs) {
      var bpms = (diffs || []).map(function (d) { return d.dominantBpm; })
        .filter(function (bpm) { return Number.isFinite(bpm) && bpm > 0; })
        .sort(function (a, b) { return a - b; });
      if (!bpms.length) return null;
      var mid = Math.floor(bpms.length / 2);
      return bpms.length % 2 ? bpms[mid] : (bpms[mid - 1] + bpms[mid]) / 2;
    };
    var updateSpreadBaseSpeed = function (diffs) {
      var canvasWidth = Math.max(
        360,
        spCanvas.clientWidth || (spCanvas.parentElement && spCanvas.parentElement.clientWidth) || 800
      );
      if (spBaseSpeedDiffsRef === diffs &&
          spBaseSpeedCanvasWidth === canvasWidth &&
          spBaseSpeedTimingInfo === options.showTimingInfo) return;
      spBaseSpeedDiffsRef = diffs;
      spBaseSpeedCanvasWidth = canvasWidth;
      spBaseSpeedTimingInfo = options.showTimingInfo;
      var bpm = getSpreadRepresentativeBpm(diffs);
      var key = (bpm == null ? 'fallback' : bpm.toFixed(6)) + ':' +
        Math.round(canvasWidth) + ':' + (options.showTimingInfo ? 'info' : 'plain');
      if (key === spBaseSpeedKey) return;
      spBaseSpeedKey = key;
      var calculated = window.getTaikoEqualSpeedPxPerMs
        ? window.getTaikoEqualSpeedPxPerMs(bpm, canvasWidth, options.showTimingInfo)
        : null;
      spBasePxPerMs = Number.isFinite(calculated) && calculated > 0
        ? calculated
        : SP_FALLBACK_BASE_PX;
      spPxPerMs = spBasePxPerMs * spZoomRatio;
    };
    /* ズームUIの有効/無効を SV モードに合わせて切り替える */
    var updateZoomEnabled = function () {
      var zi = document.getElementById('etb-spread-zoomin');
      var zo = document.getElementById('etb-spread-zoomout');
      if (zi) zi.disabled = spSvMode;
      if (zo) zo.disabled = spSvMode;
    };
    /* ビートスナップ: ドラッグ / マウスホイールで変更（osu!エディタ風）。表示と同期 */
    var spSnapSlider = spBar.querySelector('#etb-spread-snap-slider');
    var spSnapGroup = spBar.querySelector('#etb-spread-snap-group');
    var spSnapInput = spBar.querySelector('#etb-spread-snap-input');
    var updateSnapUi = function () {
      var el = document.getElementById('etb-spread-snap-val');
      if (el) el.textContent = spSnapGroupName === 'all' ? '1/' : '1/' + spSnap;
      spSnapGroup.value = spSnapGroupName;
      spSnapSlider.hidden = spSnapGroupName === 'all';
      spSnapInput.hidden = spSnapGroupName !== 'all';
      spSnapInput.value = String(spSnap);
      spSnapInput.setCustomValidity('');
      spSnapSlider.max = String(Math.max(0, SP_SNAP_DIVS.length - 1));
      var idx = SP_SNAP_DIVS.indexOf(spSnap);
      if (spSnapSlider && idx >= 0) spSnapSlider.value = String(idx);
    };
    var saveSnap = function () {
      spSnapValues[spSnapGroupName] = spSnap;
      try { localStorage.setItem('moddingHelperPreviewSnap', String(spSnap)); } catch (e) {}
      try { localStorage.setItem('moddingHelperPreviewSnapGroups', JSON.stringify(Object.assign({ group: spSnapGroupName }, spSnapValues))); } catch (e) {}
    };
    var setSnapByIndex = function (i) {
      i = Math.max(0, Math.min(SP_SNAP_DIVS.length - 1, i));
      spSnap = SP_SNAP_DIVS[i];
      saveSnap();
      updateSnapUi();
    };
    var stepSnap = function (direction) {
      if (spSnapGroupName === 'all') {
        spSnap = Math.max(1, Math.min(192, spSnap + direction));
        saveSnap();
        updateSnapUi();
        return;
      }
      // スライダーで選んだ特殊分割からも、回転方向の次の通常分割へ移る。
      var wheelDivs = spSnapGroupName === 'common' ? SP_WHEEL_SNAP_DIVS : SP_SNAP_DIVS;
      var candidates = direction > 0 ? wheelDivs : wheelDivs.slice().reverse();
      for (var i = 0; i < candidates.length; i++) {
        if (direction > 0 ? candidates[i] > spSnap : candidates[i] < spSnap) {
          setSnapByIndex(SP_SNAP_DIVS.indexOf(candidates[i]));
          return;
        }
      }
    };
    var spSnapEl = spBar.querySelector('#etb-spread-snap2');
    spSnapGroup.addEventListener('change', function () {
      if (spSnapGroup.value === 'all' && spSnapValues.all === null) spSnapValues.all = spSnap;
      spSnapGroupName = spSnapGroup.value;
      SP_SNAP_DIVS = SP_SNAP_GROUPS[spSnapGroupName] || [];
      spSnap = spSnapValues[spSnapGroupName];
      saveSnap();
      updateSnapUi();
    });
    spSnapGroup.addEventListener('wheel', function (e) { e.stopPropagation(); });
    spSnapInput.addEventListener('input', function () {
      var value = Number(spSnapInput.value);
      if (Number.isInteger(value) && value >= 1 && value <= 192) {
        spSnapInput.setCustomValidity('');
        spSnap = value;
        saveSnap();
      } else spSnapInput.setCustomValidity(electronText('electronSnapIntegerHint'));
    });
    spSnapInput.addEventListener('change', function () {
      if (!spSnapInput.checkValidity()) spSnapInput.reportValidity();
    });
    spSnapInput.addEventListener('blur', updateSnapUi);
    spSnapInput.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') {
        if (spSnapInput.checkValidity()) spSnapInput.blur();
        else spSnapInput.reportValidity();
      }
    });
    if (spSnapEl) spSnapEl.addEventListener('wheel', function (e) {
      if (e.deltaY !== 0) stepSnap(e.deltaY < 0 ? 1 : -1); // 上スクロール=細かく(分割大)
      e.preventDefault();
    }, { passive: false });
    if (spSnapSlider) spSnapSlider.addEventListener('input', function () {
      setSnapByIndex(parseInt(spSnapSlider.value, 10) || 0);
    });
    updateSnapUi();

    /* 再生速度（25/50/75/100/150%）: osu!エディタ風。自前の音楽再生に適用 */
    var updateSpeedActive = function () {
      var wrap = document.getElementById('etb-spread-speed');
      if (!wrap) return;
      var bs = wrap.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) {
        bs[i].classList.toggle('active', parseFloat(bs[i].getAttribute('data-rate')) === spPlaybackRate);
      }
    };
    var setPlaybackRate = function (r) {
      spPlaybackRate = r;
      try { localStorage.setItem('moddingHelperPreviewRate', String(r)); } catch (e) {}
      if (typeof spAudio !== 'undefined' && spAudio) spAudio.playbackRate = r;
      updateSpeedActive();
    };
    var spSpeedWrap = document.getElementById('etb-spread-speed');
    if (spSpeedWrap) spSpeedWrap.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('button[data-rate]') : null;
      if (!btn) return;
      setPlaybackRate(parseFloat(btn.getAttribute('data-rate')));
    });
    updateSpeedActive();

    var spZoomIn  = spBar.querySelector('#etb-spread-zoomin');
    var spZoomOut = spBar.querySelector('#etb-spread-zoomout');
    if (spZoomIn)  spZoomIn.addEventListener('click',  function () { setSpZoom(spPxPerMs * 1.05); });
    if (spZoomOut) spZoomOut.addEventListener('click', function () { setSpZoom(spPxPerMs / 1.05); });
    /* 効果音（ドン/カツ）: ON のとき、選択レーンのノーツを再生に合わせて鳴らす */
    var spHitSounds = false;   // 効果音 ON/OFF
    /* Kiai/NCは既定ON、BPM/SV/Volume情報は既定OFF。 */
    options.highlightKiai = true;
    options.showNc = true;
    options.showTimingInfo = false;
    options.fitLanes = false;
    var spLaneScrollRatio = 0;
    options.transparentSliders = false;
    try {
      if (localStorage.getItem('moddingHelperPreviewKiaiHighlight') === '0') options.highlightKiai = false;
      if (localStorage.getItem('moddingHelperPreviewNcCymbal') === '0') options.showNc = false;
      if (localStorage.getItem('moddingHelperPreviewTimingInfo') === '1') options.showTimingInfo = true;
      if (localStorage.getItem('moddingHelperPreviewFitLanes') === '1') options.fitLanes = true;
      if (localStorage.getItem('moddingHelperPreviewTransparentSliders') === '1') options.transparentSliders = true;
    } catch (e) {}
    var spSynth = null;        // Web Audio シンセ/サンプルキット
    var spSoundLane = 0;       // 効果音を鳴らすレーン（0=最上=最難）。クリックで変更

    var spSkinSounds = null, pendingSoundKit = null, soundKitRevision = 0, skinSettings = null;
    /* 効果音の音量（0..1）。設定画面で 0〜100 入力。 */
    options.sfxVolume = 0.8;
    try {
      var sv0 = parseInt(localStorage.getItem('moddingHelperSfxVolume'), 10);
      if (Number.isFinite(sv0)) options.sfxVolume = Math.max(0, Math.min(100, sv0)) / 100;
    } catch (e) {}
    /* 効果音の内部基準遅延と、設定画面で指定する相対補正(ms)。
       基準遅延 30ms を設定上の 0ms とし、+で遅らせ / -で早める。 */
    var SP_SFX_BASE_DELAY_MS = 30;
    var hitSounds = createElectronPreviewHitSounds(SP_SFX_BASE_DELAY_MS);
    var SP_SFX_TIMING_ADJUST_LIMIT_MS = 250;
    options.sfxTimingAdjustment = 0;
    try {
      var timingAdjust0 = parseInt(localStorage.getItem('moddingHelperSfxTimingAdjustment'), 10);
      if (Number.isFinite(timingAdjust0)) {
        options.sfxTimingAdjustment = Math.max(
          -SP_SFX_TIMING_ADJUST_LIMIT_MS,
          Math.min(SP_SFX_TIMING_ADJUST_LIMIT_MS, timingAdjust0)
        );
      } else {
        /* 旧設定は絶対値だったため、30ms を引いて同じ再生タイミングを保つ。 */
        var legacyOffset0 = parseInt(localStorage.getItem('moddingHelperSfxOffset'), 10);
        if (Number.isFinite(legacyOffset0)) {
          options.sfxTimingAdjustment = Math.max(
            -SP_SFX_TIMING_ADJUST_LIMIT_MS,
            Math.min(SP_SFX_TIMING_ADJUST_LIMIT_MS, legacyOffset0 - SP_SFX_BASE_DELAY_MS)
          );
          localStorage.setItem('moddingHelperSfxTimingAdjustment', String(options.sfxTimingAdjustment));
        }
      }
    } catch (e) {}
    /* 曲の音量（0..1）。設定画面で 0〜100 入力。spAudio.volume に反映。 */
    options.musicVolume = 1.0;
    try {
      var mv0 = parseInt(localStorage.getItem('moddingHelperMusicVolume'), 10);
      if (Number.isFinite(mv0)) options.musicVolume = Math.max(0, Math.min(100, mv0)) / 100;
    } catch (e) {}
    /* 音楽のPCM再生と効果音でAudioContextを共有し、
       再生位置の時計と出力レイテンシを共通化する。ctxは作り直さず使い回す。 */
    var spSharedCtx = null;
    var ensureSpreadAudioCtx = function () {
      if (!spSharedCtx) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        try { spSharedCtx = new Ctx(); } catch (e) { spSharedCtx = null; return null; }
      }
      /* 曲は spAudio（デコード済み PCM）がこの ctx に直接つなぐので、
         <audio> をルーティングする必要はない。 */
      if (spSharedCtx.state === 'suspended') { try { spSharedCtx.resume(); } catch (e) {} }
      return spSharedCtx;
    };

    /* 選択中のセットで効果音キットを作り直す（合成音フォールバック付き）。
       ctx は共有なので閉じない（閉じると音楽まで止まる） */
    var soundKitReport = function() {};
    var buildSfxKit = function () {
      var revision = ++soundKitRevision;
      if (pendingSoundKit) pendingSoundKit.dispose();
      pendingSoundKit = null;
      if (spSynth && spSynth.dispose) spSynth.dispose();
      var ctx = ensureSpreadAudioCtx();
      spSynth = window.createTaikoHitSynth ? window.createTaikoHitSynth(ctx) : null;
      hitSounds.reset();
      if (spSynth) {
        if (spSynth.setVolume) spSynth.setVolume(options.sfxVolume);
      }
      if (!spSkinSounds || !Object.keys(spSkinSounds).length || !window.createTaikoSampleKit) {
        soundKitReport('default'); return;
      }
      var kit = window.createTaikoSampleKit(spSkinSounds, ctx);
      if (!kit) { soundKitReport('default'); return; }
      pendingSoundKit = kit;
      soundKitReport('loading');
      kit.ready.then(function(result) {
        if (revision !== soundKitRevision) return;
        pendingSoundKit = null;
        if (spSynth && spSynth.dispose) spSynth.dispose();
        spSynth = kit;
        kit.setVolume(options.sfxVolume);
        hitSounds.reset();
        soundKitReport(!result.available ? 'default' : result.defaultCount ? 'partial' : 'skin');
      });
    };

    setupElectronPreviewSettings({
      previewSettingsBody, viewSettingsBody, text: electronText, options,
      display: { getViewMode, setViewMode, applyViewModeUi, getTagDisplayMode, setTagDisplayMode, redrawMetadata },
      events: {
        getDiffs: function() { return getSpreadDiffs(); },
        diffOrderChanged: function() {
          if (spCacheDiffs && spCacheDiffs.length) sortSpreadDiffs(spCacheDiffs);
          spVisibleDiffsDirty = true;
        },
        visibilityChanged: function() { spVisibleDiffsDirty = true; saveHiddenDiffs(); },
        timingInfoChanged: function() { spBaseSpeedKey = ''; },
        fitLanesChanged: function() { spLaneScrollRatio = 0; }
      },
      sounds: {
        setupSkinSelection: function(host) {
          skinSettings = setupElectronSkinSounds({ folderHost: loadSettingsBody, skinHost: host,
            text: electronText, onSoundsChanged: function(map, report) {
              spSkinSounds = map; soundKitReport = report; buildSfxKit();
            } });
        },
        setVolume: function(volume) { if (spSynth && spSynth.setVolume) spSynth.setVolume(volume); },
        setMusicVolume: function(volume) { if (spAudio) spAudio.volume = volume; }
      },
      constants: { judgeCenter: SP_JUDGE_CENTER, judgeMiddle: SP_JUDGE_MIDDLE, judgeLeft: SP_JUDGE_LEFT,
        sfxBaseDelayMs: SP_SFX_BASE_DELAY_MS, sfxTimingLimitMs: SP_SFX_TIMING_ADJUST_LIMIT_MS }
    });

    var spSfxCb = spBar.querySelector('#etb-spread-sfx-cb');
    if (spSfxCb) spSfxCb.addEventListener('change', function () {
      spHitSounds = spSfxCb.checked;
      if (spHitSounds && !spSynth) buildSfxKit();
      if (spHitSounds && spSynth) spSynth.resume(); // ユーザー操作なので AudioContext を起動
      hitSounds.reset(); // 有効化直後に過去分を鳴らさない
    });

    /* Diff順の並べ替え（難易度順 __loadedDiffOrder=易→難 を基準）。
       options.diffDescending=true → 難→易(上が難)、false → 易→難(上が易)。順序不明は末尾。 */
    var sortSpreadDiffs = function (arr) {
      var order = window.__loadedDiffOrder;
      if (!order || !order.length) return;
      var rank = Object.create(null);
      for (var oi = 0; oi < order.length; oi++) rank[order[oi]] = oi;
      var unknown = options.diffDescending ? -1 : (order.length + 1); // 未知は常に末尾へ
      arr.sort(function (a, b) {
        var ra = a.fileName in rank ? rank[a.fileName] : unknown;
        var rb = b.fileName in rank ? rank[b.fileName] : unknown;
        return options.diffDescending ? (rb - ra) : (ra - rb);
      });
    };

    /* 難易度キャッシュ（__loadedDiffs が差し替わった時だけ再解析） */
    var spCacheRef = null, spCacheDiffs = [];
    window.addEventListener('modding-helper-diff-order-changed', function() {
      options.hiddenDiffs = window.__previewHiddenDiffs || Object.create(null);
      sortSpreadDiffs(spCacheDiffs);
      spVisibleDiffsDirty = true;
    });
    var spSfxWheelSilentUntil = 0;
    var timestampMenu = createElectronPreviewTimestampMenu();
    var previewInput = createElectronPreviewInput({
      canvas: spCanvas, playback, isActive: function () { return spPreviewOn; },
      getDiffs: function () { return getVisibleSpreadDiffs(getSpreadDiffs()); },
      getTimingPoints: function () {
        var diffs = getSpreadDiffs(), fallback = null;
        for (var i = 0; i < diffs.length; i++) {
          if (!fallback && diffs[i].gridTimingPoints.length) fallback = diffs[i].gridTimingPoints;
          if (diffs[i].red.length) return diffs[i].gridTimingPoints;
        }
        return fallback;
      },
      getDisplayMode: function () { return options.displayMode; },
      getSnap: function () { return spSnap; }, getPxPerMs: function () { return spPxPerMs; },
      stepSnap: stepSnap,
      setLaneScroll: function(ratio) { spLaneScrollRatio = ratio; },
      getLaneScrollRatio: function() { return spLaneScrollRatio; },
      setZoom: setSpZoom, getTime: getSpreadTime, setManual: function (t) { setSpreadManual(t); },
      getAudio: function () { return spAudio; }, hasAudio: function () { return !!spAudioSrcRef; },
      getDuration: function () { return getSpreadDuration(); },
      silenceSeekSounds: function () {
        spSfxWheelSilentUntil = performance.now() + 120;
        if (spSynth && spSynth.stopAll) spSynth.stopAll();
        hitSounds.reset();
      },
      resetHitSounds: hitSounds.reset,
      selectSoundLane: function (idx) { spSoundLane = idx; },
      copyCurrentTimestamp: function () { copyCurrentTimestamp(); },
      showTimestampMenu: function (kind, time, notes, event) { showTimestampMenu(kind, time, notes, event); },
      togglePlay: function () { toggleSpreadPlay(); }
    });

    var getSpreadDiffs = function () {
      var raw = window.__loadedDiffs;
      if (raw === spCacheRef) return spCacheDiffs;
      spCacheRef = raw;
      spLaneScrollRatio = 0;
      previewInput.clearSelection(); // 譜面が差し替わったらノーツ参照が無効になる
      spCacheDiffs = prepareElectronPreviewDiffs(raw);
      sortSpreadDiffs(spCacheDiffs);
      return spCacheDiffs;
    };
    var getVisibleSpreadDiffs = function (allDiffs) {
      if (!spVisibleDiffsDirty && spVisibleDiffsRef === allDiffs) return spVisibleDiffs;
      spVisibleDiffsRef = allDiffs;
      spVisibleDiffs = allDiffs.filter(function (d) { return !options.hiddenDiffs[d.fileName]; });
      spVisibleDiffsDirty = false;
      return spVisibleDiffs;
    };

    /* ── 手動シーク（osu! には同期しない） ── */
    var setSpreadManual = function (t) {
      if (!Number.isFinite(t)) return;
      playback.manualTime = t;
    };
    /* グリッド用の参照赤線（最初に見つかった非空のもの） */
    var spreadRefRed = function (diffs) {
      for (var i = 0; i < diffs.length; i++) {
        if (diffs[i].red && diffs[i].red.length) return diffs[i].red;
      }
      return null;
    };
    /* 現在位置を、アクティブな赤線から数えた「小節:拍」で右上に表示する。 */
    var updateSpreadMeterUi = function (diffs, curMs) {
      var el = document.getElementById('etb-spread-meter');
      if (!el) return;
      // 下部タイムラインと同じ、表示中の選択レーンを参照する。
      var diff = diffs[Math.min(spSoundLane, diffs.length - 1)];
      var red = diff ? diff.red : null;
      var pos = window.getTaikoMeasureBeat
        ? window.getTaikoMeasureBeat(red, curMs)
        : null;
      var value = pos ? (pos.measure + ':' + pos.beat) : '--:--';
      if (el.textContent !== value) el.textContent = value;
      var signature = document.getElementById('etb-spread-meter-signature');
      var signatureText = pos ? pos.meter + '/4' : '--/4';
      if (signature.textContent !== signatureText) signature.textContent = signatureText;
      var indicators = document.getElementById('etb-spread-beat-indicators');
      var dotMode = options.beatIndicator === 'dot';
      indicators.classList.toggle('is-dot', dotMode);
      var lights = indicators.children;
      var count = pos ? Math.min(8, pos.meter) : 0;
      // 先頭の四角は小節頭専用。上限を超える拍は2〜8番目を繰り返す。
      var active = pos ? (pos.beat === 0 ? 0 : 1 + (pos.beat - 1) % 7) : -1;
      // 再生位置から明るさを決めるため、停止・シーク・速度変更でも拍とずれない。
      var flash = pos ? Math.max(0, 1 - pos.beatElapsed / Math.min(400, pos.beatLength)) : 0;
      for (var i = 0; i < lights.length; i++) {
        lights[i].hidden = i >= count;
        lights[i].classList.toggle('active', i === active);
        lights[i].classList.toggle('downbeat', i === 0);
        lights[i].style.setProperty('--beat-flash', i === active ? flash.toFixed(3) : '0');
      }
    };
    /* ── 音楽付き再生（スペースキー。osu! には同期しない） ──
       `<audio>` ではなく「デコード済み PCM を AudioContext で鳴らす」方式にしている。
       理由: `<audio>` の currentTime は MP3 だとファイル位置からの推定になり、
       VBR やエンコーダ遅延があると後半ほど実際の出音とズレる（曲の終盤でズレる原因）。
       デコード後の PCM をオーディオデバイスのクロックで再生し、位置もそのクロックから
       求めれば原理的にズレない。osu!/TaikoEditor と同じ考え方。
       効果音と同じ ctx を使うので、両者の時計と出力レイテンシも完全に共通。
       既存コードをそのまま使えるよう `<audio>` 風の見た目を持たせている。 */
    var spAudio = createElectronPreviewAudio(ensureSpreadAudioCtx);
    var spWaveform = createElectronPreviewWaveform();
    var spOnset = createElectronPreviewOnset();
    var spSpectrogramSource = getElectronSpectrogramSource();
    var spSpectrogram = createElectronPreviewSpectrogram(spSpectrogramSource);
    spAudio.volume = options.musicVolume;      // 設定した曲の音量を反映
    spAudio.playbackRate = spPlaybackRate; // 設定した再生速度を反映
    var spAudioSrcRef = null;
    var syncSpreadAudioSrc = function () {
      var a = window.__loadedAudio;
      var url = a && a.url ? a.url : null;
      if (url === spAudioSrcRef) return;
      spAudioSrcRef = url;
      spWaveform.reset();
      spOnset.reset();
      spSpectrogram.reset();
      spSpectrogramSource.sync(url);
      playback.audioPlaying = false;
      spAudio.setSrc(url);
    };
    /* 'play' は play() を呼んだ時点で発火し、まだ実際に音が出ていないことがある。
       実際に再生が始まる 'playing' を使う（開始直後に効果音が先走るのを防ぐ）。 */
    spAudio.addEventListener('playing', function () { playback.audioPlaying = true; });
    spAudio.addEventListener('pause',   function () { playback.audioPlaying = false; });
    spAudio.addEventListener('ended',   function () { playback.audioPlaying = false; });

    var toggleSpreadPlay = function () {
      syncSpreadAudioSrc();
      if (!spAudioSrcRef) return; // 音源が無い
      if (spAudio.paused) {
        /* suspended だと無音になるので必ず起こす（ユーザー操作起点なので許可される） */
        ensureSpreadAudioCtx();
        var base = getSpreadTime(); if (base == null) base = 0;
        var durMs = (spAudio.duration && isFinite(spAudio.duration)) ? spAudio.duration * 1000 : Infinity;
        var startMs = Math.max(0, Math.min(base, durMs - 1));
        try { spAudio.currentTime = startMs / 1000; } catch (e) {}
        spAudio.play().catch(function () {});
      } else {
        spAudio.pause();
        playback.manualTime = spAudio.currentTime * 1000; // 停止位置で固定
      }
    };

    /* ── 下部バー: 時間/％表示・進捗バー・再生操作 ── */
    var spProgCanvas = document.getElementById('etb-sb-progress-canvas');
    /* 音源長(ms)。読み込み済みなら audio 要素の値を優先 */
    var getSpreadDuration = function () {
      if (spAudio && spAudio.duration && isFinite(spAudio.duration)) return spAudio.duration * 1000;
      var a = window.__loadedAudio;
      return a && a.durationMs > 0 ? a.durationMs : 0;
    };
    var fmtSpreadTime = function (ms) {
      return formatElectronPreviewTime(ms, options.displayMode);
    };

    /* タイムスタンプをクリップボードへ。
       ノーツ選択中は osu! と同じ「01:32:493 (1,2,3) - 」形式（時刻は選択の先頭ノーツ、
       括弧内は時間順のコンボ番号）。未選択なら現在位置の「01:32:493 - 」。 */
    var timestampText = function (time, notes) {
      if (notes.length) {
        var sorted = notes.slice().sort(function (a, b) { return a.time - b.time; });
        var nums = sorted.map(function (n) { return n.combo || 1; }).join(',');
        return fmtSpreadTime(sorted[0].time) + ' (' + nums + ')';
      }
      return fmtSpreadTime(Number.isFinite(time) ? time : 0);
    };
    var copyTimestampText = function (text) {
      if (!window.electronAPI || !window.electronAPI.copyText) return;
      window.electronAPI.copyText(text);
      var el = document.getElementById('etb-sb-time');
      if (el) {
        el.classList.add('copied');
        setTimeout(function () { el.classList.remove('copied'); }, 700);
      }
    };
    var copyCurrentTimestamp = function () {
      copyTimestampText(timestampText(getSpreadTime(), previewInput.notes) + ' - ');
    };
    var showTimestampMenu = function (kind, time, notes, event) {
      var text = timestampText(time, notes);
      var negativeTime = notes.length ? notes.some(function (note) { return note.time < 0; }) : time < 0;
      var destination = negativeTime ? '00:00:000' : text;
      var key = kind === 'selection' ? 'electronPreviewOpenSelected' :
        kind === 'current' ? 'electronPreviewOpenCurrent' : 'electronPreviewOpenPosition';
      timestampMenu.show({
        x: event.clientX, y: event.clientY,
        anchorRect: kind === 'current' ? document.getElementById('etb-sb-time').getBoundingClientRect() : null,
        preview: kind === 'current' ? '' : text + ' - ',
        openLabel: electronText(key), copyLabel: electronText('electronPreviewCopyTimestamp'),
        onOpen: function () { window.location.href = 'osu://edit/' + destination; },
        onCopy: function () { copyTimestampText(text + ' - '); }
      });
    };
    /* プレイタイムのダブルクリックでコピー */
    var sbTimeEl = document.getElementById('etb-sb-time');
    if (sbTimeEl) sbTimeEl.addEventListener('dblclick', function (e) {
      copyCurrentTimestamp();
      e.preventDefault();
    });
    /* 毎フレーム: 時間・％・進捗バーを更新 */
    var spBottomLastTimeText = '';
    var spBottomLastPctText = '';
    var updateSpreadBottom = function (diffs, curMs) {
      var dur = getSpreadDuration();
      var t = (curMs != null && isFinite(curMs)) ? curMs : 0;
      var te = document.getElementById('etb-sb-time');
      var timeText = fmtSpreadTime(t);
      if (te && timeText !== spBottomLastTimeText) {
        te.textContent = timeText;
        spBottomLastTimeText = timeText;
      }
      var pe = document.getElementById('etb-sb-pct');
      var pctText = (dur > 0 ? (Math.max(0, Math.min(1, t / dur)) * 100).toFixed(1) : '0.0') + '%';
      if (pe && pctText !== spBottomLastPctText) {
        pe.textContent = pctText;
        spBottomLastPctText = pctText;
      }
      if (spProgCanvas && window.drawTaikoProgressBar) {
        /* マーカーは「選択中のレーン」の譜面のものを表示 */
        var d = diffs[Math.min(spSoundLane, diffs.length - 1)];
        window.drawTaikoProgressBar(spProgCanvas, d ? d.marks : null, dur, curMs);
      }
    };
    /* 再生 / 一時停止 / 停止 / Test */
    var sbPlay = document.getElementById('etb-sb-play');
    if (sbPlay) sbPlay.addEventListener('click', function () {
      if (spAudio && spAudio.paused) toggleSpreadPlay();
    });
    var sbPause = document.getElementById('etb-sb-pause');
    if (sbPause) sbPause.addEventListener('click', function () {
      if (spAudio && !spAudio.paused) toggleSpreadPlay();
    });
    var sbStop = document.getElementById('etb-sb-stop');
    if (sbStop) sbStop.addEventListener('click', function () {
      if (spAudio) { try { spAudio.pause(); spAudio.currentTime = 0; } catch (_) {} }
      setSpreadManual(0);
    });
    /* Test: 等速表示 ⇔ ゲーム画面表示（SV適用）を切替 */
    var sbTest = document.getElementById('etb-sb-test');
    if (sbTest) sbTest.addEventListener('click', function () {
      spSvMode = !spSvMode;
      sbTest.classList.toggle('active', spSvMode);
      updateZoomEnabled(); // SVモード中はズーム不可
    });

    var spRaf = null;
    var spLoop = function () {
      if (!spPreviewOn) { spRaf = null; return; }
      /* 音源を最新譜面に合わせて先読みしておく（スペース押下時に即再生できるよう） */
      syncSpreadAudioSrc();
      /* 自前の音楽再生中はその位置で譜面を流す */
      if (playback.audioPlaying && !spAudio.paused) {
        playback.manualTime = spAudio.currentTime * 1000;
      }
      var allDiffs = getSpreadDiffs();
      var curTime = getSpreadTime();
      /* 100%の基準速度は、非表示設定に左右されない全Diffから決める。 */
      updateSpreadBaseSpeed(allDiffs);
      /* 非表示Diffを除外（レーンは上に詰まる）。両処理・描画で同じ配列を使う */
      var diffs = getVisibleSpreadDiffs(allDiffs);
      updateSpreadMeterUi(diffs, curTime);
      /* 効果音（音楽再生中のみ、先読みスケジュール） */
      hitSounds.schedule(diffs, {
        playing: playback.audioPlaying && !spAudio.paused,
        enabled: spHitSounds, synth: spSynth, audio: spAudio,
        rate: spPlaybackRate, lane: spSoundLane,
        silentUntil: spSfxWheelSilentUntil, timingAdjustment: options.sfxTimingAdjustment
      });
      var isEn = false;
      try {
        var le = document.getElementById('langEn');
        isEn = !!(le && le.classList.contains('active'));
      } catch (e) {}
      updateSpreadBottom(diffs, curTime); // 下部バー（時間/％/進捗）
      var showOnset = options.showOnset && !spSvMode && allDiffs.length;
      if (!showOnset) spOnset.suspend();
      var showSpectrogram = options.showSpectrogram && !spSvMode && allDiffs.length;
      if (!showSpectrogram) spSpectrogram.suspend();
      window.drawTaikoSpread(spCanvas, diffs, curTime, {
        pxPerMs: spPxPerMs,
        snap: spSnap,
        displayMode: options.displayMode,
        svMode: spSvMode, /* SVスケールは実機速度に一致するよう描画側で自動計算 */
        soundLane: spHitSounds ? Math.min(spSoundLane, diffs.length - 1) : -1,
        judgeFrac: options.judgementFraction,
        highlightKiai: options.highlightKiai,
        showNcCymbal: options.showNc,
        showTimingInfo: options.showTimingInfo,
        fitLanes: options.fitLanes,
        laneHeightScale: getViewMode() === 'compact' ? 1.3 : 1,
        laneScrollRatio: spLaneScrollRatio,
        transparentSliders: options.transparentSliders,
        noteInfo: options.noteInfo,
        isSelected: previewInput.notes.length ? previewInput.isSelected : null,
        marquee: previewInput.marquee,
        waveform: options.showWaveform && !spSvMode && allDiffs.length
          ? spWaveform.sync(spAudio) : null,
        onset: showOnset ? spOnset.sync(spAudio) : null,
        onsetLabel: electronText('electronPreviewOnset'),
        onsetLoadingText: electronText('electronPreviewSpectrumAnalyzing'),
        waveformLabel: electronText('electronPreviewWaveform'),
        waveformLoadingText: electronText('offsetWaveformDecoding'),
        waveformMissingText: electronText('electronPreviewNoAudio'),
        waveformErrorText: electronText('offsetWaveformDecodeFailed'),
        spectrogram: showSpectrogram ? spSpectrogram : null,
        spectrogramLabel: electronText('spectrogramGraphTitle'),
        spectrogramLoadingText: electronText('electronPreviewSpectrumAnalyzing'),
        gridRed: spreadRefRed(diffs) || spreadRefRed(allDiffs),
        emptyText: allDiffs.length
          ? (isEn ? 'All diffs are hidden. Enable a diff in Preview Settings → Shown diffs.'
            : '全Diffが非表示です。プレビュー設定の「表示するDiff」でチェックをオンにしてください。')
          : (window.__allAnalysisDiffsExcluded ? electronText('noAnalysisDiffs')
            : (isEn ? 'No beatmap loaded' : '譜面が読み込まれていません')),
        idleText: getPanelMode() === 'osu'
          ? (isEn ? 'Play in osu! to scroll' : 'osu! を再生すると流れます')
          : (isEn ? 'Use the preview controls to seek or play' : 'プレビューの操作で再生・シークできます')
      });
      spRaf = requestAnimationFrame(spLoop);
    };

    /* 「プレビュー」トップタブから ON/OFF される。ON で描画開始、OFF で停止＋音楽停止。 */
    var setSpreadActive = function (on) {
      spPreviewOn = !!on;
      if (spPreviewOn) {
        if (!spRaf) spRaf = requestAnimationFrame(spLoop);
      } else {
        previewInput.deactivate();
        timestampMenu.close();
        spSpectrogram.suspend();
        spOnset.suspend();
        if (spAudio && !spAudio.paused) spAudio.pause();
      }
    };
    window.__setSpreadActive = setSpreadActive;
  }

  return {
    refreshSoundLabels: function() { if (skinSettings) skinSettings.translate(); },
    ensureAudioContext: function() { return typeof ensureSpreadAudioCtx === 'function' ? ensureSpreadAudioCtx() : null; },
    pauseMusic: function() { if (spAudio && !spAudio.paused) spAudio.pause(); }
  };
}
