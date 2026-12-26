// ファイル読み込みの世代管理、結果反映、Diff設定と音源・メタデータの公開を管理する。
function createFileSessionController({ state, dom, t, isChartPopout,
  getSourceMode, getReceivedDiffOrder, synchronizeDiffOrder, renderLoadedFileResults, renderTimelineResult, onCleared }) {
  const { openBeatmapPage, fileName, timelineOutput, output } = dom;
  let activeMapsetFolder = null;
  let analysisFile = null, analysisOptions = {};
  let allSources = [];
  let appliedPreferences = null;
  let earlyDiffOrderVisible = false;
  function showDiffOrderLoading() {
    if (!dom.spreadOrderOutput) return;
    earlyDiffOrderVisible = true;
    dom.spreadOrderOutput.inert = true;
    if (dom.spreadResetOrderButton) dom.spreadResetOrderButton.disabled = true;
    dom.spreadOrderOutput.setAttribute('aria-busy', 'true');
    // Keep the previous list until the new ordering data is ready to avoid a flash.
  }
  function showEarlyDiffOrder(sources, preferences) {
    if (!dom.spreadOrderOutput) return;
    const taikoSources = sources.filter(source => parseMode(source.text) === 1);
    // Only ordering data is needed here; media and the other checks remain in processFile.
    const results = taikoSources.map(source => {
      registerDifficultyName(source.fileName, source.text);
      return { fileName: source.fileName, sortInfo: getSpreadSortInfo(source.fileName),
        noteCount: countCircleNotes(source.text) };
    });
    const restored = restoreSpreadDiffPreferences(results,
      resolveSpreadDiffPreferences(taikoSources, preferences));
    earlyDiffOrderVisible = true;
    dom.spreadOrderOutput.inert = true;
    if (dom.spreadResetOrderButton) dom.spreadResetOrderButton.disabled = true;
    dom.spreadOrderOutput.setAttribute('aria-busy', 'true');
    setResultHtml(dom.spreadOrderOutput, formatSpreadDiffOrderTable(results, t,
      restored.diffOrder, restored.manualCategories, restored.excludedDiffs));
  }
  function finishEarlyDiffOrder(success) {
    if (!earlyDiffOrderVisible || !dom.spreadOrderOutput) return;
    earlyDiffOrderVisible = false;
    dom.spreadOrderOutput.inert = false;
    if (dom.spreadResetOrderButton) dom.spreadResetOrderButton.disabled = false;
    dom.spreadOrderOutput.removeAttribute('aria-busy');
    if (success && state.spread.results) {
      setResultHtml(dom.spreadOrderOutput, formatSpreadDiffOrderTable(state.spread.allResults || state.spread.results, t,
        state.spread.diffOrder, state.spread.manualCategories, state.spread.excludedDiffs));
    } else dom.spreadOrderOutput.textContent = t('osuSourceNoMap');
  }
  // プレビュー側はファイル名を使い、永続化時にDiff順と同じVersionキーへ変換する。
  window.__setPreviewHiddenDiffs = function (hiddenDiffs) {
    state.spread.hiddenDiffs = Object.keys(hiddenDiffs).filter(name => hiddenDiffs[name]);
    void persistDiffPreferences();
  };
  function publishPreviewVisibility() {
    window.__allAnalysisDiffsExcluded = !!state.spread.allResults?.length && !state.spread.results?.length;
    window.__previewHiddenDiffs = Object.assign(Object.create(null),
      Object.fromEntries((state.spread.hiddenDiffs || []).map(name => [name, true])));
  }
  async function persistDiffPreferences() {
    if (isChartPopout || !activeMapsetFolder || !['osu', 'songs'].includes(getSourceMode()) ||
        !window.electronAPI?.saveDiffOrderPreferences) return;
    try {
      const saved = await window.electronAPI.saveDiffOrderPreferences(activeMapsetFolder,
        serializeSpreadDiffPreferences(allSources, state.spread));
      if (!saved) console.warn('Could not save Diff order preferences.');
    } catch (error) {
      console.warn('Could not save Diff order preferences:', error);
    }
  }
  let beatmapPageUrl = null;
  let beatmapPageLoadId = 0;
  if (openBeatmapPage) {
    openBeatmapPage.addEventListener("click", () => {
      if (beatmapPageUrl) window.open(beatmapPageUrl, "_blank", "noopener,noreferrer");
    });
  }
  async function handleFile(file, processOptions = {}) {
    if (!file) return;

    const pageLoadId = ++beatmapPageLoadId;
    beatmapPageUrl = null;
    if (openBeatmapPage) openBeatmapPage.disabled = true;

    state.selectedFileName = processOptions.displayName || file.name;

    if (fileName) {
      fileName.textContent = state.selectedFileName;
      fileName.title = state.selectedFileName;
    }

    try {
      const preferencesFolder = !isChartPopout && processOptions.mapsetFolder &&
        window.electronAPI?.loadDiffOrderPreferences ? processOptions.mapsetFolder : null;
      let savedPreferences = processOptions.diffPreferences ||
        (preferencesFolder && activeMapsetFolder === preferencesFolder
          ? serializeSpreadDiffPreferences(allSources, state.spread) : null);
      if (preferencesFolder && !processOptions.diffPreferences) {
        try {
          savedPreferences = await window.electronAPI.loadDiffOrderPreferences(preferencesFolder) || savedPreferences;
        } catch (error) {
          console.warn('Could not load Diff order preferences:', error);
        }
      }
      if (pageLoadId !== beatmapPageLoadId) return;
      const result = await processFile(file, { ...processOptions,
        prepareSources: sources => {
          const preferences = isChartPopout ? getReceivedDiffOrder() :
            resolveSpreadDiffPreferences(sources, savedPreferences);
          return preferences?.excludedDiffs || [];
        }
      });
      if (pageLoadId !== beatmapPageLoadId) return;
      allSources = result.allSources || result.offsetSources;
      analysisFile = file;
      analysisOptions = { ...processOptions };
      delete analysisOptions.diffPreferences;
      if (pageLoadId === beatmapPageLoadId) {
        beatmapPageUrl = getBeatmapPageUrlFromSources(result.offsetSources);
        if (openBeatmapPage) openBeatmapPage.disabled = !beatmapPageUrl;
      }

      state.clapWhistle = result.clapWhistle;
      state.coordinates = result.coordinates;
      state.offsetSources = result.offsetSources;
      state.timelineSources = result.offsetSources;
      // スプレッド表示(exe)用に全難易度のテキストを公開
      window.__loadedDiffs = result.offsetSources;
      // スプレッド表示(exe)の音楽再生用に、先頭難易度の音源を Blob URL で公開
      try {
        const wfs = (result.offsetWaveformSources || []).find(s => s && s.audioBlob);
        const signature = wfs && processOptions.audioSignatures?.[wfs.audioEntryName];
        const keepAudio = signature && window.__loadedAudio?.signature === signature;
        if (!keepAudio) {
          if (window.__loadedAudioUrl) {
            URL.revokeObjectURL(window.__loadedAudioUrl);
            window.__loadedAudioUrl = null;
          }
          if (wfs && wfs.audioBlob) {
            window.__loadedAudioUrl = URL.createObjectURL(wfs.audioBlob);
            window.__loadedAudio = { url: window.__loadedAudioUrl, durationMs: wfs.audioDurationMs || 0, signature };
          } else {
            window.__loadedAudio = null;
          }
        }
      } catch (e) {
        window.__loadedAudio = null;
      }
      state.offset = result.offset;
      state.timeline = null;
      state.doubleSvSources = result.doubleSvSources;
      state.barlineSources = result.barlineSources;
      state.unappliedSv = result.unappliedSv;
      state.kiaiCompare = result.kiaiCompare;
      state.kiaiSnap = result.kiaiSnap;
      state.svVolumeSources = result.svVolumeSources;
      state.volumeCompareSources = result.volumeCompareSources;
      state.redGreenMatch = result.redGreenMatch;
      state.sampleSet = result.sampleSet;
      state.earlyNote = result.earlyNote;
      state.sliderSettings = result.sliderSettings;
      state.artist = result.artist;
      state.title = result.title;
      state.source = result.source;
      state.tag = result.tag;
      state.previewPoint = result.previewPoint;
      state.bgOffset = result.bgOffset;
      state.fileCheck = result.fileCheck;
      state.epilepsyWarning = result.epilepsyWarning;
      state.spread.results = result.spread;
      state.spread.allResults = result.diffCatalog || result.spread;
      const restoredPreferences = restoreSpreadDiffPreferences(result.diffCatalog || result.spread || [],
        resolveSpreadDiffPreferences(allSources, savedPreferences));
      state.spread.diffOrder = restoredPreferences.diffOrder;
      state.spread.manualCategories = restoredPreferences.manualCategories;
      state.spread.hiddenDiffs = restoredPreferences.hiddenDiffs || [];
      state.spread.excludedDiffs = restoredPreferences.excludedDiffs || [];
      publishPreviewVisibility();
      activeMapsetFolder = preferencesFolder;
      const receivedDiffOrder = getReceivedDiffOrder();
      if (isChartPopout && receivedDiffOrder) {
        state.spread.diffOrder = [...receivedDiffOrder.diffOrder];
        state.spread.manualCategories = { ...receivedDiffOrder.manualCategories };
        state.spread.excludedDiffs = [...(receivedDiffOrder.excludedDiffs || [])];
      }
      // スプレッド表示(exe)用に難易度順（易→難）を公開。表示側で逆順=難→易に並べる
      synchronizeDiffOrder();
      if (savedPreferences) void persistDiffPreferences();
      state.offsetWaveformSources = result.offsetWaveformSources;
      state.contentPermission = result.contentPermission;

      if (timelineOutput) {
        timelineOutput.textContent = t("timelineNotRendered");
      }

      appliedPreferences = serializeSpreadDiffPreferences(allSources, state.spread);
      renderLoadedFileResults();

      // file モードのときは読み込んだファイルのメタデータを左パネルに表示
      lastLoadedFileForMeta = file;
      if (getSourceMode() !== "osu") {
        publishChartSourceFile(file);
        await renderFileMetaToPanel(file);
      }
      return true;
    } catch (err) {
      if (pageLoadId !== beatmapPageLoadId) return;
      if (err.message === "invalidFile") {
        output.textContent = t("invalidFile");
      } else {
        output.textContent = `${t("errorPrefix")}\n${err.message}`;
        console.error(err);
      }
      return false;
    }
  }

  // ファイルモードで左パネルと分離グラフへ公開する情報。
  let lastLoadedFileForMeta = null;  // file モードで左パネルに出すため最後に読んだ File を保持
  let chartSourcePublishId = 0;

  async function publishChartSourceFile(file) {
    const publishId = ++chartSourcePublishId;
    if (!window.electronAPI || typeof window.electronAPI.setChartSourceFile !== "function") return;
    if (!file) {
      window.electronAPI.setChartSourceFile(null);
      return;
    }

    try {
      // Electron 32以降はpreloadのwebUtils経由でパスを取得する。
      // ブラウザやメモリ上のFileではArrayBufferにフォールバックする。
      const filePath = getNativeFilePath(file);
      let source;
      if (filePath) {
        source = { name: file.name, type: file.type || "", path: filePath };
      } else {
        source = {
          name: file.name,
          type: file.type || "",
          buffer: await file.arrayBuffer()
        };
      }
      if (publishId === chartSourcePublishId) {
        window.electronAPI.setChartSourceFile(source);
      }
    } catch (_) {
      if (publishId === chartSourcePublishId) window.electronAPI.setChartSourceFile(null);
    }
  }

  async function renderFileMetaToPanel(file) {
    if (!window.__osuPanel || typeof window.__osuPanel.renderFileMeta !== "function") return;
    const loadId = beatmapPageLoadId;
    try {
      const fileMeta = await extractMapMetaFromFile(file);
      if (loadId !== beatmapPageLoadId || getSourceMode() === 'osu') return;
      window.__osuPanel.renderFileMeta(fileMeta);
    } catch { /* メタ抽出失敗は無視（チェック結果には影響しない） */ }
  }

  function clearOsuCheckResults() {
    finishEarlyDiffOrder(false);
    ++beatmapPageLoadId;
    beatmapPageUrl = null;
    if (openBeatmapPage) openBeatmapPage.disabled = true;
    // Preserve independent BN comparison inputs.
    for (const key of Object.keys(state)) {
      if (!["bnCompare", "spread"].includes(key)) state[key] = null;
    }
    state.spread = { results: null, diffOrder: [], manualCategories: {} };
    publishPreviewVisibility();
    activeMapsetFolder = null;
    analysisFile = null;
    allSources = [];
    window.__loadedDiffs = null;
    synchronizeDiffOrder();
    if (window.__loadedAudioUrl) URL.revokeObjectURL(window.__loadedAudioUrl);
    window.__loadedAudioUrl = null;
    window.__loadedAudio = null;
    lastLoadedFileForMeta = null;
    onCleared();
  }

  async function refreshAnalysis() {
    if (!analysisFile) return;
    const file = analysisFile;
    const hadTimeline = !!state.timeline;
    const options = { ...analysisOptions,
      diffPreferences: serializeSpreadDiffPreferences(allSources, state.spread) };
    showDiffOrderLoading();
    const success = await handleFile(file, options);
    if (success === false && appliedPreferences) {
      const restored = restoreSpreadDiffPreferences(state.spread.allResults || [],
        resolveSpreadDiffPreferences(allSources, appliedPreferences));
      Object.assign(state.spread, restored, { excludedDiffs: restored.excludedDiffs || [] });
    }
    if (success !== undefined) finishEarlyDiffOrder(success !== false);
    if (success && hadTimeline && renderTimelineResult) renderTimelineResult();
  }

  return {
    refreshAnalysis,
    showDiffOrderLoading, showEarlyDiffOrder, finishEarlyDiffOrder,
    handleFile, persistDiffPreferences, publishChartSourceFile, renderFileMetaToPanel,
    clearResults: clearOsuCheckResults,
    invalidateLoads() { ++beatmapPageLoadId; },
    get lastFile() { return lastLoadedFileForMeta; }
  };
}
