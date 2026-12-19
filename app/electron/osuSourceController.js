// Electronの読み込みモード、保存監視、再読み込みと状態表示を管理する。
function createOsuSourceController({ t, invalidateLoads, handleFile, clearResults, onModeChanged,
  showDiffOrderLoading, showEarlyDiffOrder, finishEarlyDiffOrder, persistMode = true }) {
  let osuSourceMode        = "file";
  let osuLastLoadedFolder  = null;
  let osuLastSkipped = false;
  let osuLoadId = 0;
  let songsSelectedId = null;
  let skipMultipleAudioMapsets = true;
  let osuStatusKey         = "";
  let osuStatusCls         = "";
  function refreshOsuSourceStatus() {
    const el = document.getElementById("osuSourceStatus");
    if (!el) return;
    el.classList.remove("error", "ok");
    if (!osuStatusKey) { el.textContent = ""; return; }
    el.textContent = t(osuStatusKey);
    if (osuStatusCls) el.classList.add(osuStatusCls);
  }

  function setOsuStatus(key, cls) {
    osuStatusKey = key;
    osuStatusCls = cls || "";
    refreshOsuSourceStatus();
  }

  function applyOsuSourceMode(mode) {
    finishEarlyDiffOrder?.(false);
    ++osuLoadId;
    invalidateLoads();
    osuLastLoadedFolder = null;
    osuLastSkipped = false;
    const nextMode = mode === 'osu' || mode === 'songs' ? mode : 'file';
    if (nextMode !== osuSourceMode && (nextMode === 'songs' || osuSourceMode === 'songs')) {
      clearResults();
    }
    songsSelectedId = null;
    osuSourceMode = nextMode;
    const select = document.getElementById('osuSourceSelect');
    if (select) select.value = osuSourceMode;
    const skipOptionLabel = document.getElementById('skipMultipleAudioOption');
    if (skipOptionLabel) skipOptionLabel.hidden = osuSourceMode !== 'osu';
    const skipOption = document.getElementById("skipMultipleAudioMapsets");
    if (skipOption) {
      skipOption.disabled = osuSourceMode !== "osu";
      skipOption.checked = osuSourceMode === "osu" && skipMultipleAudioMapsets;
    }
    if (persistMode) {
      try { localStorage.setItem("moddingHelperCheckSource", osuSourceMode); } catch {}
    }
    if (window.electronAPI && typeof window.electronAPI.setChartSourceMode === "function") {
      window.electronAPI.setChartSourceMode(osuSourceMode);
    }

    if (osuSourceMode !== "osu") setOsuStatus("", "");
    onModeChanged(osuSourceMode);
  }

  async function loadFromSongs(id) {
    if (osuSourceMode !== 'songs') return false;
    const loadId = ++osuLoadId;
    if (songsSelectedId !== id) clearResults();
    songsSelectedId = id;
    window.__osuPanel?.renderFileMeta(null);
    showDiffOrderLoading?.();
    setOsuStatus('songsLoading', '');
    try {
      const res = await window.electronAPI.loadSongsMapset(id, loadId);
      if (loadId !== osuLoadId || osuSourceMode !== 'songs') return false;
      if (!res) throw new Error('missing-mapset');
      const file = new File([res.buffer], res.name, { type: 'application/octet-stream' });
      const loaded = await handleFile(file, { mapsetFolder: res.folder, audioSignatures: res.audioSignatures });
      if (loadId !== osuLoadId || osuSourceMode !== 'songs') return false;
      finishEarlyDiffOrder?.(loaded === true);
      setOsuStatus(loaded ? '' : 'songsLoadError', loaded ? '' : 'error');
      return loaded === true;
    } catch {
      if (loadId !== osuLoadId || osuSourceMode !== 'songs') return false;
      finishEarlyDiffOrder?.(false); setOsuStatus('songsLoadError', 'error');
      return false;
    }
  }

  async function loadFromOsu(force) {
    if (osuSourceMode !== "osu") return;
    const loadId = ++osuLoadId;
    invalidateLoads();
    setOsuStatus("osuSourceLoading", "");

    let res;
    try {
      res = await window.electronAPI.getCurrentMapset(force ? null : osuLastLoadedFolder, {
        skipMultipleAudio: skipMultipleAudioMapsets, requestId: loadId
      });
    } catch {
      if (loadId !== osuLoadId || osuSourceMode !== "osu") return;
      finishEarlyDiffOrder?.(false);
      setOsuStatus("osuSourceNoMap", "error");
      return;
    }
    if (loadId !== osuLoadId || osuSourceMode !== "osu") return;

    if (!res) {
      finishEarlyDiffOrder?.(false);
      osuLastLoadedFolder = null;
      setOsuStatus("osuSourceNoMap", "error");
      return;
    }
    if (res.unchanged) {
      finishEarlyDiffOrder?.(true);
      setOsuStatus(osuLastSkipped ? "osuSourceMultipleAudioSkipped" : "", "");
      return;
    }
    if (res.skipped === "multiple-audio") {
      osuLastLoadedFolder = res.folder;
      osuLastSkipped = true;
      clearResults();
      finishEarlyDiffOrder?.(false);
      setOsuStatus("osuSourceMultipleAudioSkipped", "");
      return;
    }

    osuLastSkipped = false;
    try {
      const file = new File([res.buffer], res.name, { type: "application/octet-stream" });
      const loaded = await handleFile(file, { mapsetFolder: res.folder, audioSignatures: res.audioSignatures });
      if (loadId !== osuLoadId || osuSourceMode !== "osu") return;
      finishEarlyDiffOrder?.(loaded === true);
      if (!loaded) { setOsuStatus("osuSourceNoMap", "error"); return; }
      osuLastLoadedFolder = res.folder;
      // フォルダ監視による再解析では osu! 側のファイルパス自体は変わらないため、
      // osuWatcher はメタデータを自動では読み直さない。現在開いている .osu を
      // 明示的に再読込し、メタデータカードとリアルタイム表示のTiming情報を更新する。
      if (typeof window.electronAPI.requestMapInfo === "function") {
        window.electronAPI.requestMapInfo();
      }
      setOsuStatus("", "");
    } catch {
      if (loadId !== osuLoadId || osuSourceMode !== "osu") return;
      finishEarlyDiffOrder?.(false);
      setOsuStatus("osuSourceNoMap", "error");
    }
  }

  function setupOsuSourceMode() {
    const settings = document.getElementById("osuSourceSettings");
    if (!settings ||
        !window.electronAPI ||
        typeof window.electronAPI.getCurrentMapset !== "function") {
      return;
    }
    settings.hidden = false;
    window.electronAPI.onMapsetProgress?.(progress => {
      if (osuSourceMode !== (progress.source || 'osu') || progress.requestId !== osuLoadId) return;
      if (progress.phase === 'loading' && progress.folder !== osuLastLoadedFolder) {
        showDiffOrderLoading?.();
      } else if (progress.phase === 'beatmaps') {
        showEarlyDiffOrder?.(progress.sources, progress.preferences);
      }
    });

    let saved = "file";
    try { saved = localStorage.getItem("moddingHelperCheckSource") || "file"; } catch {}
    try {
      skipMultipleAudioMapsets = localStorage.getItem("moddingHelperSkipMultipleAudioMapsets") !== "false";
    } catch {}
    const skipOption = document.getElementById("skipMultipleAudioMapsets");
    if (skipOption) skipOption.addEventListener("change", () => {
      if (osuSourceMode !== "osu") return;
      skipMultipleAudioMapsets = skipOption.checked;
      try { localStorage.setItem("moddingHelperSkipMultipleAudioMapsets", String(skipMultipleAudioMapsets)); } catch {}
      osuLastLoadedFolder = null;
      osuLastSkipped = false;
      loadFromOsu(true);
    });

    const select = document.getElementById('osuSourceSelect');
    select?.addEventListener('change', () => {
      applyOsuSourceMode(select.value);
      if (select.value === 'osu') loadFromOsu(true);
    });
    window.__songsSource = { load: loadFromSongs };
    window.electronAPI.onSongsRootChanged?.(() => {
      if (osuSourceMode !== 'songs') return;
      ++osuLoadId; songsSelectedId = null; clearResults();
      window.__osuPanel?.renderFileMeta(null);
    });

    // osu! 側で譜面が変わったら（osu モード時）自動で再読み込み
    if (typeof window.electronAPI.onOsuMapInfo === "function") {
      window.electronAPI.onOsuMapInfo(() => {
        if (osuSourceMode === "osu") loadFromOsu(false);
      });
    }

    // 同じ譜面の .osu が更新（osu! エディタで保存）されたら強制再読み込み
    if (typeof window.electronAPI.onMapsetChanged === "function") {
      window.electronAPI.onMapsetChanged(() => {
        if (osuSourceMode === "osu") loadFromOsu(true);
        if (osuSourceMode === 'songs' && songsSelectedId) void loadFromSongs(songsSelectedId);
      });
    }

    applyOsuSourceMode(saved);
    if (saved === "osu") loadFromOsu(true);
  }

  return { setup: setupOsuSourceMode, setMode: applyOsuSourceMode, refreshStatus: refreshOsuSourceStatus,
    get mode() { return osuSourceMode; } };
}
