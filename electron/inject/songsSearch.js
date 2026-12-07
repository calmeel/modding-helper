// One search control moves between the wide card and the compact bar.
function createElectronSongsSearch({ text, onChoose }) {
  var element = document.createElement('div');
  element.id = 'etb-songs-search';
  var input = document.createElement('input');
  input.id = 'etb-songs-query'; input.type = 'search'; input.maxLength = 1000;
  input.autocomplete = 'off'; input.spellcheck = false;
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-controls', 'etb-songs-options');
  element.appendChild(input);
  // A fixed popup escapes card overflow and does not move the checklist/results.
  var popup = document.createElement('div');
  popup.id = 'etb-songs-popup'; popup.hidden = true;
  var status = document.createElement('div'); status.className = 'etb-songs-status';
  status.setAttribute('role', 'status');
  var list = document.createElement('div'); list.id = 'etb-songs-options'; list.setAttribute('role', 'listbox');
  popup.appendChild(status); popup.appendChild(list); document.body.appendChild(popup);
  var active = false, composing = false, opened = false, timer, serial = 0, choiceSerial = 0, selected = -1;
  var response = { phase: 'scanning', results: [] }, loading = false, failed = false, searching = false;
  function close() {
    opened = false; popup.hidden = true; input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function position() {
    var rect = input.getBoundingClientRect();
    popup.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - rect.width - 4)) + 'px';
    popup.style.top = (rect.bottom + 3) + 'px'; popup.style.width = Math.min(rect.width, window.innerWidth - 8) + 'px';
    popup.style.maxHeight = Math.max(60, Math.min(190, window.innerHeight - rect.bottom - 8)) + 'px';
  }
  function render() {
    input.placeholder = text('songsSearchPlaceholder'); input.setAttribute('aria-label', text('songsSearchPlaceholder'));
    list.replaceChildren(); selected = -1; input.removeAttribute('aria-activedescendant');
    var key = loading ? 'songsLoading' : failed ? 'songsLoadError' : searching ? 'songsSearching' : {
      unconfigured: 'songsUnconfigured', missing: 'songsMissing', error: 'songsIndexError',
      scanning: 'songsScanning', updating: 'songsUpdating', partial: 'songsPartial'
    }[response.phase];
    if (!key && response.watchError) key = 'songsWatchError';
    if (!key && response.cacheError) key = 'songsCacheError';
    if (!key && !response.results.length) key = input.value.trim() ? 'songsNoResults' : 'songsSearchHint';
    status.textContent = key ? text(key) : '';
    if (key === 'songsScanning' || key === 'songsUpdating') {
      status.textContent += ' (' + (response.checked || 0).toLocaleString() + ' / ' + (response.total || 0).toLocaleString() + ')';
    }
    status.hidden = !key;
    if (!loading) response.results.forEach(function(row, index) {
      var option = document.createElement('div'); option.className = 'etb-songs-option';
      option.id = 'etb-songs-option-' + index; option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false'); option.textContent = row.label; option.title = row.label;
      option.addEventListener('pointerdown', function(event) { event.preventDefault(); choose(index); });
      list.appendChild(option);
    });
    if (opened) position();
  }
  function open() {
    if (!active) return;
    opened = true; popup.hidden = false; input.setAttribute('aria-expanded', 'true'); render();
  }
  async function search() {
    if (!active || composing) return;
    var id = ++serial, query = input.value;
    try {
      var result = await window.electronAPI.searchSongs(query);
      if (id !== serial || !active || composing || query !== input.value) return;
      searching = false; response = result; response.results = response.results || []; render();
    } catch {
      if (id !== serial || !active) return;
      searching = false; response = { phase: 'error', results: [] }; render();
    }
  }
  function schedule() {
    ++serial; clearTimeout(timer); failed = false;
    searching = true; response.results = []; render();
    if (composing) return;
    open(); timer = setTimeout(search, 180);
  }
  async function choose(index) {
    var row = response.results[index];
    if (!row || loading) return;
    var choice = ++choiceSerial;
    ++serial; clearTimeout(timer); loading = true; failed = false; render();
    var success = false;
    try { success = await onChoose(row.id); } catch { /* Show the load error below. */ }
    if (choice !== choiceSerial) return;
    failed = !success;
    loading = false;
    if (failed) render();
    else {
      ++serial; clearTimeout(timer);
      input.value = ''; response.results = []; searching = false;
      close(); render();
    }
  }
  input.addEventListener('focus', function() { open(); void search(); });
  input.addEventListener('input', schedule);
  input.addEventListener('compositionstart', function() {
    composing = true; ++serial; clearTimeout(timer); searching = true; response.results = []; render();
  });
  input.addEventListener('compositionend', function() { composing = false; schedule(); });
  input.addEventListener('keydown', function(event) {
    if (composing || event.isComposing) return;
    if (event.key === 'Escape' || event.key === 'Tab') { close(); return; }
    if (event.key === 'Enter' && selected >= 0) { event.preventDefault(); void choose(selected); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!opened) open();
    if (!list.children.length) return;
    selected = selected < 0 ? (event.key === 'ArrowDown' ? 0 : list.children.length - 1)
      : (selected + (event.key === 'ArrowDown' ? 1 : -1) + list.children.length) % list.children.length;
    Array.from(list.children).forEach(function(option, index) { option.setAttribute('aria-selected', String(index === selected)); });
    input.setAttribute('aria-activedescendant', list.children[selected].id);
    list.children[selected].scrollIntoView({ block: 'nearest' });
  });
  input.addEventListener('blur', close);
  document.addEventListener('pointerdown', function(event) { if (!element.contains(event.target) && !popup.contains(event.target)) close(); });
  window.addEventListener('resize', close);
  document.addEventListener('scroll', function(event) { if (opened && !popup.contains(event.target)) close(); }, true);
  window.electronAPI.onSongsIndexState(function(state) {
    response = Object.assign({}, response, state);
    if (opened && !composing && !loading) { clearTimeout(timer); timer = setTimeout(search, 200); }
  });
  window.electronAPI.onSongsRootChanged(function() {
    ++serial; ++choiceSerial; loading = false; response = { phase: 'scanning', results: [] }; failed = false; render();
  });
  render();
  return { element, close, refreshLanguage: render, setActive: function(value) {
    if (!value) { ++choiceSerial; loading = false; }
    active = value; ++serial; clearTimeout(timer); close();
    if (active) void search();
  } };
}
