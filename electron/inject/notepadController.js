// メモ帳のDiff選択、現在時刻への追従、表示行の仮想化を担当する。
function createElectronNotepad({ container, settingsBody, text: electronText, getPanelMode, getCurrentDiffFile, getSpreadTime, getOsuTime }) {
  var active = false;
  var splitTimingPoints = true;
  var colorValues = true;
  var upperJudgementLine = false;
  try { splitTimingPoints = localStorage.getItem('moddingHelperNotepadSplitTimingPoints') !== '0'; } catch (e) {}
  try { colorValues = localStorage.getItem('moddingHelperNotepadColorValues') !== '0'; } catch (e) {}
  try { upperJudgementLine = localStorage.getItem('moddingHelperNotepadUpperJudgementLine') === '1'; } catch (e) {}
  /* メモ帳: 元の行を保持し、現在位置の周辺だけを描く（大量のノーツでも軽くする）。 */
  var notepadPanel = document.createElement('section');
  notepadPanel.id = 'etb-notepad';
  notepadPanel.classList.toggle('etb-notepad-colors', colorValues);
  notepadPanel.style.setProperty('--etb-notepad-playhead-position', upperJudgementLine ? '20%' : '50%');
  ['don', 'kat', 'roll', 'denden'].forEach(function(kind) {
    notepadPanel.style.setProperty('--etb-notepad-' + kind, TAIKO_COLORS[kind]);
  });
  notepadPanel.innerHTML =
    '<div class="etb-notepad-toolbar">' +
      '<label for="etb-notepad-diff" data-i18n="electronNotepadDifficulty">' + electronText('electronNotepadDifficulty') + '</label>' +
      '<select id="etb-notepad-diff"></select>' +
      '<span id="etb-notepad-status" role="status"></span>' +
    '</div>' +
    '<div class="etb-notepad-columns">' +
      '<section class="etb-notepad-column"><h3>[TimingPoints]</h3><div class="etb-notepad-viewport"><pre></pre><div class="etb-notepad-playhead"></div></div></section>' +
      '<section class="etb-notepad-column etb-notepad-green"><h3 data-i18n="electronNotepadGreenLines">' + electronText('electronNotepadGreenLines') + '</h3><div class="etb-notepad-viewport"><pre></pre><div class="etb-notepad-playhead"></div></div></section>' +
      '<section class="etb-notepad-column"><h3>[HitObjects]</h3><div class="etb-notepad-viewport"><pre></pre><div class="etb-notepad-playhead"></div></div></section>' +
    '</div>';
  container.appendChild(notepadPanel);
  var notepadSelect = notepadPanel.querySelector('select');
  var notepadStatus = notepadPanel.querySelector('#etb-notepad-status');
  var notepadViews = Array.from(notepadPanel.querySelectorAll('.etb-notepad-viewport'));
  var notepadPre = notepadViews.map(function(view) { return view.querySelector('pre'); });
  var notepadPlayheads = notepadViews.map(function(view) { return view.querySelector('.etb-notepad-playhead'); });
  var notepadRanges = [];
  var notepadRawRef = null, notepadSource = null, notepadSelectedFile = null;
  var notepadOrderRef = null, notepadOrderedDiffs = [];
  // 全TimingPoints / HitObjects / 赤線 / 緑線を保持する。
  var notepadSections = [[], [], [], []];
  var notepadRenderKeys = ['', '', ''];
  var notepadRaf = null;
  var notepadEmptyDiffs = [];
  var notepadEmptyOrder = [];
  var notepadManualTime = null, notepadTime = null;
  var notepadLastOsuTime = null, notepadLastMode = null;
  var notepadWheelLast = -Infinity, notepadWheelDirection = 0, notepadWheelSteps = 1;

  var applySplitLayout = function() {
    var columns = notepadPanel.querySelectorAll('.etb-notepad-column');
    var heading = columns[0].querySelector('h3');
    columns[0].classList.toggle('etb-notepad-red', splitTimingPoints);
    columns[1].hidden = !splitTimingPoints;
    if (splitTimingPoints) heading.setAttribute('data-i18n', 'electronNotepadRedLines');
    else heading.removeAttribute('data-i18n');
    heading.textContent = splitTimingPoints ? electronText('electronNotepadRedLines') : '[TimingPoints]';
    notepadRenderKeys = ['', '', ''];
  };
  applySplitLayout();
  if (settingsBody) {
    var displaySection = document.createElement('div');
    displaySection.className = 'etb-sfx-settings';
    var displayTitle = document.createElement('div');
    displayTitle.className = 'etb-sfx-settings-title';
    displayTitle.setAttribute('data-i18n', 'electronDisplaySettings');
    displayTitle.textContent = electronText('electronDisplaySettings');
    displaySection.appendChild(displayTitle);
    var label = document.createElement('label');
    label.className = 'etb-sfx-opt';
    var checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'etb-notepad-split-timingpoints';
    checkbox.checked = splitTimingPoints;
    checkbox.addEventListener('change', function() {
      splitTimingPoints = checkbox.checked;
      try { localStorage.setItem('moddingHelperNotepadSplitTimingPoints', splitTimingPoints ? '1' : '0'); } catch (e) {}
      applySplitLayout();
      if (active) refreshNotepad();
    });
    var caption = document.createElement('span');
    caption.setAttribute('data-i18n', 'electronNotepadSplitTimingPoints');
    caption.textContent = electronText('electronNotepadSplitTimingPoints');
    label.appendChild(checkbox);
    label.appendChild(document.createTextNode(' '));
    label.appendChild(caption);
    displaySection.appendChild(label);
    var colorLabel = document.createElement('label');
    colorLabel.className = 'etb-sfx-opt';
    var colorCheckbox = document.createElement('input');
    colorCheckbox.type = 'checkbox';
    colorCheckbox.id = 'etb-notepad-color-values';
    colorCheckbox.checked = colorValues;
    colorCheckbox.addEventListener('change', function() {
      colorValues = colorCheckbox.checked;
      try { localStorage.setItem('moddingHelperNotepadColorValues', colorValues ? '1' : '0'); } catch (e) {}
      notepadPanel.classList.toggle('etb-notepad-colors', colorValues);
    });
    var colorCaption = document.createElement('span');
    colorCaption.setAttribute('data-i18n', 'electronNotepadColorValues');
    colorCaption.textContent = electronText('electronNotepadColorValues');
    colorLabel.appendChild(colorCheckbox);
    colorLabel.appendChild(document.createTextNode(' '));
    colorLabel.appendChild(colorCaption);
    displaySection.appendChild(colorLabel);
    var upperLabel = document.createElement('label');
    upperLabel.className = 'etb-sfx-opt';
    var upperCheckbox = document.createElement('input');
    upperCheckbox.type = 'checkbox';
    upperCheckbox.id = 'etb-notepad-upper-judgement-line';
    upperCheckbox.checked = upperJudgementLine;
    upperCheckbox.addEventListener('change', function() {
      upperJudgementLine = upperCheckbox.checked;
      try { localStorage.setItem('moddingHelperNotepadUpperJudgementLine', upperJudgementLine ? '1' : '0'); } catch (e) {}
      notepadPanel.style.setProperty('--etb-notepad-playhead-position', upperJudgementLine ? '20%' : '50%');
      notepadRenderKeys = ['', '', ''];
      if (active) refreshNotepad();
    });
    var upperCaption = document.createElement('span');
    upperCaption.setAttribute('data-i18n', 'electronNotepadUpperJudgementLine');
    upperCaption.textContent = electronText('electronNotepadUpperJudgementLine');
    upperLabel.appendChild(upperCheckbox);
    upperLabel.appendChild(document.createTextNode(' '));
    upperLabel.appendChild(upperCaption);
    displaySection.insertBefore(upperLabel, label);
    settingsBody.appendChild(displaySection);
  }

  var renderNotepadLine = function(line, row, hitObject) {
    var values = row.text.split(',');
    var red = Number(values[6]) !== 0;
    var type = Number(values[3]), hitSound = Number(values[4]);
    var kind = type & 8 ? 'denden' : type & 2 ? 'roll' : type & 1 ? (hitSound & 10 ? 'kat' : 'don') : '';
    var circle = kind === 'don' || kind === 'kat';
    var sampleIndex = type & 8 ? 6 : type & 2 ? 10 : 5;
    var tokens = [];
    values.forEach(function(value, index) {
      if (index) tokens.push({ text: ',', color: '' });
      var color = hitObject ? (index === 2 ? 'time' : (circle ? index === 4 : index === 3) ? kind : '')
        : index === 0 ? 'time' : index === 1 ? (red ? 'red' : 'green')
        : index === 5 ? 'volume' : index === 7 && (Number(value) & 1) ? 'kiai'
        : index === 7 && red && (Number(value) & 8) ? 'omit' : '';
      if (hitObject && index === sampleIndex) {
        value.split(':').forEach(function(part, samplePart) {
          if (samplePart) tokens.push({ text: ':', color: '' });
          tokens.push({ text: part, color: samplePart === 3 ? 'volume' : color });
        });
      } else tokens.push({ text: value, color: color });
    });
    // 行と値の要素を再利用し、色分けの切替でもDOMを作り直さない。
    while (line.children.length > tokens.length) line.lastElementChild.remove();
    while (line.children.length < tokens.length) line.appendChild(document.createElement('span'));
    tokens.forEach(function(token, index) {
      var element = line.children[index];
      if (element.textContent !== token.text) element.textContent = token.text;
      var className = token.color ? 'etb-notepad-value etb-notepad-' + token.color : '';
      if (element.className !== className) element.className = className;
    });
  };

  var parseNotepadSections = function(text) {
    var sections = [[], [], [], []], section = -1;
    String(text || '').split(/\r?\n/).forEach(function(line) {
      var trimmed = line.trim();
      if (/^\[.*\]$/.test(trimmed)) {
        section = trimmed === '[TimingPoints]' ? 0 : trimmed === '[HitObjects]' ? 1 : -1;
        return;
      }
      if (section < 0 || !trimmed || trimmed.indexOf('//') === 0) return;
      var values = line.split(',');
      var value = values[section === 0 ? 0 : 2];
      if (value == null || !value.trim()) return;
      var time = Number(value);
      if (Number.isFinite(time)) {
        var row = { time: time, text: line };
        sections[section].push(row);
        if (section === 0) sections[Number(values[6]) === 0 ? 3 : 2].push(row);
      }
    });
    sections.forEach(function(rows) { rows.sort(function(a, b) { return a.time - b.time; }); });
    return sections;
  };
  var findNotepadRow = function(rows, time) {
    if (!rows.length || time == null) return -1;
    var lo = 0, hi = rows.length;
    while (lo < hi) {
      var mid = (lo + hi) >>> 1;
      if (rows[mid].time <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  };
  var refreshNotepad = function() {
    var raw = window.__loadedDiffs || notepadEmptyDiffs;
    var order = window.__loadedDiffOrder || notepadEmptyOrder;
    if (raw !== notepadRawRef || order !== notepadOrderRef) {
      notepadRawRef = raw;
      notepadOrderRef = order;
      notepadOrderedDiffs = sortResultsForDisplay(raw, order);
      notepadSelect.textContent = '';
      notepadOrderedDiffs.forEach(function(diff) {
        var option = document.createElement('option');
        option.value = diff.fileName;
        var diffName = diff.fileName.match(/\[(.*)\]\.osu$/i);
        option.textContent = diffName ? diffName[1]
          : (typeof parseMetadataValue === 'function' && parseMetadataValue(diff.text || '', 'Version')) || diff.fileName;
        notepadSelect.appendChild(option);
      });
    }
    // osu! モードでは現在エディタで開いている難易度に追従する。
    var wanted = getPanelMode() === 'osu' && getCurrentDiffFile() ? getCurrentDiffFile()
      : notepadSelectedFile || (notepadSource && notepadSource.fileName);
    var source = raw.find(function(diff) { return diff.fileName === wanted; });
    if (!source && !(getPanelMode() === 'osu' && getCurrentDiffFile())) source = notepadOrderedDiffs[0];
    var disabled = getPanelMode() === 'osu' || !raw.length;
    if (notepadSelect.disabled !== disabled) notepadSelect.disabled = disabled;
    var selectedValue = source ? source.fileName : '';
    if (notepadSelect.value !== selectedValue) notepadSelect.value = selectedValue;
    if (source !== notepadSource) {
      notepadSource = source;
      notepadManualTime = null;
      notepadWheelLast = -Infinity;
      notepadSections = parseNotepadSections(source && source.text);
      notepadRenderKeys = ['', '', ''];
    }
    var mode = getPanelMode();
    var osuTime = mode === 'osu' ? getOsuTime() : null;
    // 一時停止中の同じ時刻では手動位置を保ち、再生・シークで時刻が動いたら追従へ戻す。
    if (mode !== notepadLastMode || (osuTime != null && osuTime !== notepadLastOsuTime)) {
      notepadManualTime = null;
      notepadWheelLast = -Infinity;
    }
    notepadLastMode = mode;
    notepadLastOsuTime = osuTime;
    var time = notepadManualTime != null ? notepadManualTime : mode === 'osu' ? osuTime : getSpreadTime();
    notepadTime = time;
    // 全列のサイズを先に読み、列ごとのDOM更新による同期レイアウトを避ける。
    var heights = notepadViews.map(function(view) { return view.clientHeight; });
    var milliseconds = Math.round(time);
    var timestamp = (milliseconds < 0 ? '-' : '') +
      String(Math.floor(Math.abs(milliseconds) / 60000)).padStart(2, '0') + ':' +
      String(Math.floor(Math.abs(milliseconds) / 1000) % 60).padStart(2, '0') + ':' +
      String(Math.abs(milliseconds) % 1000).padStart(3, '0');
    var statusText = !source ? electronText('electronNoBeatmapLoadedPlain')
      : time == null ? electronText('electronNotepadWaiting') : electronText('electronNotepadCurrentTime') + ' ' + timestamp + ' (' + milliseconds + ' ms)';
    if (notepadStatus.textContent !== statusText) notepadStatus.textContent = statusText;
    notepadViews.forEach(function(view, side) {
      if (side === 1 && !splitTimingPoints) return;
      var section = side === 2 ? 1 : side === 1 ? 3 : splitTimingPoints ? 2 : 0;
      var rows = notepadSections[section];
      var index = findNotepadRow(rows, time);
      var exact = index >= 0 && rows[index].time === time;
      // 一致時は行の中央、それ以外は直前の行と次の行の境界を中央線に合わせる。
      var position = exact ? index + 0.5 : index + 1;
      var height = heights[side];
      var key = position + ':' + height + ':' + document.documentElement.lang;
      if (notepadRenderKeys[side] === key) return;
      notepadRenderKeys[side] = key;
      var pre = notepadPre[side];
      // 行と判定線を同じピクセル位置に置き、割合指定の端数差を避ける。
      var judgementY = Math.round(height * (upperJudgementLine ? 0.2 : 0.5));
      notepadPlayheads[side].style.top = judgementY + 'px';
      var before = Math.ceil(judgementY / 24) + 1;
      var after = Math.ceil((height - judgementY) / 24) + 1;
      var range = notepadRanges[side];
      // 余裕を持った行範囲を保持し、ノーツ通過ごとの全行再生成を避ける。
      if (!range || range.rows !== rows || range.height !== height ||
          Math.max(0, index - before) < range.start || Math.min(rows.length, index + after + 1) > range.end) {
        var start = Math.max(0, index - before - 16);
        var end = Math.min(rows.length, index + after + 17);
        range = { rows: rows, height: height, start: start, end: end };
        notepadRanges[side] = range;
        if (pre.firstChild && pre.firstChild.nodeType === 3) pre.textContent = '';
        while (pre.children.length > end - start) pre.lastElementChild.remove();
        while (pre.children.length < end - start) pre.appendChild(document.createElement('span'));
        for (var row = start; row < end; row++) {
          renderNotepadLine(pre.children[row - start], rows[row], section === 1);
        }
      }
      pre.style.top = (judgementY + (range.start - position) * 24) + 'px';
      if (!rows.length) {
        pre.textContent = electronText(source ? 'electronNotepadEmptySection' : 'electronNoBeatmapLoadedPlain');
        return;
      }
      for (var offset = 0; offset < pre.children.length; offset++) {
        var line = pre.children[offset];
        var className = exact && range.start + offset === index ? 'etb-notepad-current' : '';
        if (line.className !== className) line.className = className;
      }
    });
  };
  notepadSelect.addEventListener('change', function() {
    notepadSelectedFile = notepadSelect.value;
    refreshNotepad();
  });
  notepadViews.forEach(function(view, side) {
    view.addEventListener('wheel', function(event) {
      if (!active || !event.deltaY || event.shiftKey || event.ctrlKey || event.metaKey) return;
      // 最新の譜面と再生位置を基準に、ホイールを回した列の行をたどる。
      refreshNotepad();
      var section = side === 2 ? 1 : side === 1 ? 3 : splitTimingPoints ? 2 : 0;
      var rows = notepadSections[section];
      if (!rows.length) return;
      event.preventDefault();
      var direction = event.deltaY > 0 ? 1 : -1;
      var now = performance.now();
      notepadWheelSteps = direction === notepadWheelDirection && now - notepadWheelLast < 90
        ? Math.min(notepadWheelSteps + 1, 6) : 1;
      notepadWheelLast = now;
      notepadWheelDirection = direction;
      var base = notepadTime;
      var index = findNotepadRow(rows, base);
      if (direction > 0) index += notepadWheelSteps;
      else {
        while (index >= 0 && rows[index].time >= base) index--;
        index -= notepadWheelSteps - 1;
      }
      index = Math.max(0, Math.min(rows.length - 1, index));
      notepadManualTime = rows[index].time;
      refreshNotepad();
    }, { passive: false });
  });
  var notepadLoop = function() {
    notepadRaf = null;
    if (!active) return;
    refreshNotepad();
    notepadRaf = requestAnimationFrame(notepadLoop);
  };

  function setActive(on) {
    active = on;
    if (active && notepadRaf == null) notepadLoop();
    if (!active && notepadRaf != null) {
      cancelAnimationFrame(notepadRaf);
      notepadRaf = null;
    }
  }
  return { setActive };
}
