// スペクトログラムの音源デコード、表示設定、再描画監視を担当する。
function setupElectronSpectrogram({ text: electronText, getSeekEnabled, setSeekEnabled, onSeekChanged }) {
  /* ── スペクトログラムタブ（exe 限定）──
   音源をデコードして周波数成分を可視化する。高音カット（低品質再エンコード）を見つける用途。
   data-electron-only を外して露出し、タブが表示された時に計算＆描画する。 */

  if (!window.computeTaikoSpectrogramAsync || !window.taikoSpectrogramColumns || !window.drawTaikoSpectrogram) return;
  /* web では隠している要素を exe で見せる */
  Array.prototype.slice.call(
    document.querySelectorAll('[data-electron-only] [data-target-tab="spectrogram"], ' +
      '.tab-button[data-tab="spectrogram"], #tab-spectrogram')
  ).forEach(function (el) {
    var host = el.closest ? el.closest('[data-electron-only]') : null;
    (host || el).removeAttribute('data-electron-only');
  });

  var canvas = document.getElementById('spectrogramCanvas');
  var wrap   = document.getElementById('spectrogramChartWrap');
  var empty  = document.getElementById('spectrogramEmpty');
  var status = document.getElementById('spectrogramStatus');
  var colorSelect = document.getElementById('spectrogramColorSelect');
  var channelSelect = document.getElementById('spectrogramChannelSelect');
  var seekToggle  = document.getElementById('spectrogramSeekToggle');
  if (!canvas || !wrap) return;

  var specData = null, specKey = null, requestedKey = null, generation = 0;
  var decodeUrl = null, decodePromise = null, channelUrl = null, channel = 0;
  var decodeRequestId = 0, decodeFetch = null;
  var cancelDecode = function () {
    if (decodeFetch) { decodeFetch.abort(); decodeFetch = null; }
    if (decodeRequestId) window.electronAPI.cancelSpectrogramAudio(decodeRequestId);
  };
  window.addEventListener('beforeunload', cancelDecode);
  /* 保存済みのキーを維持。'spek' = Spek (SoX)、'alt' = Spectrum。 */
  var colorMap = 'spek';
  try { if (localStorage.getItem('moddingHelperSpectrogramColor') === 'alt') colorMap = 'alt'; } catch (e) {}
  if (colorSelect) colorSelect.value = colorMap;
  /* シークバー(再生ヘッド)の表示。既定 OFF。localStorage に保存 */
  try { setSeekEnabled((localStorage.getItem('moddingHelperSpectrogramSeek') === '1')); } catch (e) {}
  if (seekToggle) seekToggle.checked = getSeekEnabled();

  var isEn = function () {
    var le = document.getElementById('langEn');
    return !!(le && le.classList.contains('active'));
  };
  var setEmpty = function (show, text) {
    if (status) status.hidden = true;
    wrap.removeAttribute('aria-busy');
    if (empty) { empty.hidden = !show; if (text != null) empty.textContent = text; }
    wrap.hidden = show;
  };
  var redraw = function () {
    if (!specData) return;
    window.drawTaikoSpectrogram(canvas, specData, { colorMap: colorMap });
  };
  // デコード結果は音源ごとに保持し、幅やチャンネルを変更しても再デコードしない。
  var ensureComputed = function () {
    var a = window.__loadedAudio;
    var url = a && a.url ? a.url : null;
    if (!url) { cancelDecode(); generation++; specData = null; specKey = null; requestedKey = null;
      decodeUrl = null; decodePromise = null; channelUrl = null;
      if (channelSelect) { channelSelect.replaceChildren(new Option('1 / 1', '0')); channelSelect.disabled = true; }
      setEmpty(true,
      // A loaded .osu does not mean audio is available to this tab.
      window.__loadedDiffs && !window.__loadedDiffs.length
        ? electronText('noOsuFiles') : electronText('noFileLoaded')); return; }
    if (channelUrl !== url) {
      channelUrl = url; channel = 0;
      if (channelSelect) { channelSelect.replaceChildren(new Option('1 / 1', '0')); channelSelect.disabled = true; }
    }
    // Measure the real plot, not the padded parent fallback used while hidden.
    // Keep this area in layout throughout decoding and analysis so scrollbars
    // and ResizeObserver cannot alternate between two different plot widths.
    wrap.hidden = false;
    if (empty) empty.hidden = true;
    var cols = window.taikoSpectrogramColumns(canvas);
    var key = url + '|' + cols + '|' + channel;
    if (key === specKey && specData) {
      // A pending analysis for a different width/channel must not overwrite this cache hit.
      if (requestedKey !== key) generation++;
      requestedKey = key; setEmpty(false); redraw(); return;
    }
    if (key === requestedKey) return;
    requestedKey = key;
    var token = ++generation;
    var selectedChannel = channel;
    var cancelled = function () {
      return token !== generation || !window.__loadedAudio || window.__loadedAudio.url !== url;
    };
    wrap.setAttribute('aria-busy', 'true');
    if (status) {
      status.textContent = isEn() ? 'Analyzing audio…' : '音声を解析中…';
      status.hidden = false;
    }
    if (decodeUrl !== url || !decodePromise) {
      cancelDecode();
      decodeUrl = url;
      var requestId = ++decodeRequestId;
      decodeFetch = new AbortController();
      decodePromise = fetch(url, { signal: decodeFetch.signal }).then(function (r) {
        if (!r.ok) throw new Error('Could not read audio');
        return r.arrayBuffer();
      })
      .then(function (ab) {
        if (requestId !== decodeRequestId || decodeUrl !== url) throw new Error('Stale audio');
        // Dedicated float decoding preserves MP3 overshoots and the native rate.
        return window.electronAPI.decodeSpectrogramAudio(ab, requestId);
      }).then(function (pcm) {
        return { sampleRate: pcm.sampleRate, length: pcm.length,
          numberOfChannels: pcm.numberOfChannels,
          getChannelData: function (index) { return pcm.channels[index]; } };
      });
    }
    decodePromise.then(function (buf) {
        if (cancelled()) return null;
        if (channelSelect) {
          channelSelect.replaceChildren();
          for (var c = 0; c < buf.numberOfChannels; c++) {
            channelSelect.add(new Option((c + 1) + ' / ' + buf.numberOfChannels, String(c)));
          }
          channelSelect.value = String(selectedChannel);
          channelSelect.disabled = buf.numberOfChannels < 2;
        }
        return window.computeTaikoSpectrogramAsync(buf, {
          fftSize: 2048, targetCols: cols, channel: selectedChannel, shouldCancel: cancelled
        });
      })
      .then(function (data) {
        if (!data || cancelled()) return;
        specData = data;
        specKey = key;
        setEmpty(false); redraw();
      })
      .catch(function () {
        if (cancelled()) return;
        requestedKey = null; specKey = null; specData = null;
        decodeUrl = null; decodePromise = null;
        setEmpty(true, isEn() ? 'Could not analyze the audio.' : '音声を解析できませんでした。');
      });
  };

  if (channelSelect) channelSelect.addEventListener('change', function () {
    channel = Number(channelSelect.value);
    ensureComputed();
  });
  /* 配色プルダウン */
  if (colorSelect) colorSelect.addEventListener('change', function () {
    colorMap = (colorSelect.value === 'alt') ? 'alt' : 'spek';
    try { localStorage.setItem('moddingHelperSpectrogramColor', colorMap); } catch (e) {}
    redraw();
  });
  /* シークバーの表示 ON/OFF（再生ヘッドの表示を切り替える） */
  if (seekToggle) seekToggle.addEventListener('change', function () {
    setSeekEnabled(seekToggle.checked);
    try { localStorage.setItem('moddingHelperSpectrogramSeek', getSeekEnabled() ? '1' : '0'); } catch (e) {}
    onSeekChanged();
  });

  /* このタブが今アクティブか */
  var isActive = function () {
    var p = document.getElementById('tab-spectrogram');
    return p && p.classList.contains('active');
  };
  /* タブボタンのクリックで計算＆描画（app/ui/setup.js の切替が active を付けた後に走る） */
  var btnEl = document.querySelector('.tab-button[data-tab="spectrogram"]');
  if (btnEl) btnEl.addEventListener('click', function () { setTimeout(ensureComputed, 0); });
  /* 表示中にウィンドウサイズが変わったら描き直し（分離窓の高さ追従にも効く） */
  if (typeof ResizeObserver !== 'undefined') {
    var resizeTimer;
    new ResizeObserver(function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { if (isActive()) ensureComputed(); }, 100);
    }).observe(wrap);
  }
  /* アクティブな間だけ、音源の差し替えを監視して作り直す。
     ensureComputed は音源・幅・チャンネルが変わった時だけ再計算する。
     非アクティブ時は何もしない（バックグラウンド負荷なし）。 */
  var lastSeenUrl = null;
  var lastSeenDiffs = null;
  var lastSeenEnglish = null;
  setInterval(function () {
    if (!isActive()) return;
    var a = window.__loadedAudio;
    var url = a && a.url ? a.url : null;
    var diffs = window.__loadedDiffs;
    var english = isEn();
    if (url !== lastSeenUrl || diffs !== lastSeenDiffs || english !== lastSeenEnglish) {
      lastSeenUrl = url;
      lastSeenDiffs = diffs;
      lastSeenEnglish = english;
      ensureComputed();
    }
  }, 600);
  /* 起動直後に既にアクティブなら描く */
  if (isActive()) setTimeout(ensureComputed, 300);
}
