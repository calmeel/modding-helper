function renderCoordinateResult(results, dom, t) {
  if (!dom.coordinateOutput) return;
  setResultHtml(dom.coordinateOutput, results
    ? formatMultipleCoordinateResults(results, t)
    : escapeHtml(t("noFileLoaded")));
}

function renderClapWhistleResult(results, dom, t) {
  if (!results || !dom.output) return;

  setResultHtml(dom.output, formatMultipleResults(
    results,
    t,
    dom.showClap,
    dom.showWhistle
  ));
}

function renderOffsetResultFromSources(sources, dom, t) {
  if (!dom.shiftOutput) return null;

  if (!sources) {
    setResultHtml(dom.shiftOutput, t("noFileLoaded"));
    return null;
  }

  const includeAdvancedSnaps = dom.includeAdvancedOffsetSnaps
    ? dom.includeAdvancedOffsetSnaps.checked
    : false;

  const results = sources.map(source =>
    runOffset1msCheck(source.text, source.fileName, {
      includeAdvancedSnaps
    })
  );

  setResultHtml(dom.shiftOutput, formatMultipleShiftResults(results, t));

  return results;
}

function renderDoubleSvResultFromSources(sources, dom, t) {
  if (!dom.doubleSvOutput) return;

  if (!sources) {
    setResultHtml(dom.doubleSvOutput, t("noFileLoaded"));
    return null;
  }

  const results = analyzeDoubleSvSourcesFromSources(sources, dom);
  setResultHtml(dom.doubleSvOutput, formatMultipleDoubleSvResults(results, t));

  return results;
}

function renderBarlineResultFromSources(sources, dom, t) {
  if (!dom.barlineOutput) return;

  if (!sources) {
    setResultHtml(dom.barlineOutput, t("noFileLoaded"));
    return null;
  }

  const results = sources.map(source =>
    runBarlineCheck(source.text, source.fileName)
  );

  setResultHtml(dom.barlineOutput, formatMultipleBarlineResults(results, t));

  return results;
}

function renderUnappliedSvResultFromResults(results, dom, t) {
  if (!dom.unappliedSvOutput) return;

  if (!results) {
    setResultHtml(dom.unappliedSvOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.unappliedSvOutput, formatMultipleUnappliedSvResults(results, t));
}

function renderOffsetWaveformResultFromSources(sources, dom, t) {
  if (!dom.offsetWaveformCanvas) return null;

  renderOffsetWaveformChart(sources, dom, t);
  return sources;
}

function renderKiaiCompareResult(results, dom, t) {
  if (!dom.kiaiOutput) return;

  if (!results) {
    setResultHtml(dom.kiaiOutput, t("noFileLoaded"));
    renderKiaiCompareChart(null, dom, t);
    return;
  }

  setResultHtml(dom.kiaiOutput, formatKiaiCompareResult(results, t));
  renderKiaiCompareChart(results, dom, t);
}

function renderKiaiSnapResultFromResults(results, dom, t) {
  if (!dom.kiaiSnapOutput) return;

  if (!results) {
    setResultHtml(dom.kiaiSnapOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.kiaiSnapOutput, formatMultipleKiaiSnapResults(results, t));
}

function analyzeDoubleSvSourcesFromSources(sources, dom) {
  if (!sources) return null;

  const maxGapMs = dom.doubleSvGap
    ? parseInt(dom.doubleSvGap.value, 10)
    : 2;

  return sources.map(source =>
    runDoubleSvCheck(source.text, source.fileName, {
      maxGapMs
    })
  );
}

function renderSvVolumeResultFromSources(sources, dom, t) {
  if (!dom.svVolumeOutput) return;

  if (!sources) {
    setResultHtml(dom.svVolumeOutput, t("noFileLoaded"));
    return null;
  }

  const thresholdMode = dom.svVolumeThreshold
    ? dom.svVolumeThreshold.value
    : "16snap";

  const largeChangeOnly = dom.svVolumeLargeChangeOnly
    ? dom.svVolumeLargeChangeOnly.checked
    : false;

  const results = sources.map(source =>
    runSvVolumeCheck(source.text, source.fileName, {
      thresholdMode,
      largeChangeOnly,
      largeChangeThreshold: 15
    })
  );
  
  setResultHtml(dom.svVolumeOutput, formatMultipleSvVolumeResults(results, t));

  return results;
}

function renderRedGreenMatchResultFromResults(results, dom, t) {
  if (!dom.redGreenMatchOutput) return;

  if (!results) {
    setResultHtml(dom.redGreenMatchOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.redGreenMatchOutput, formatMultipleRedGreenMatchResults(results, t));
}

function renderSampleSetResultFromResults(results, dom, t) {
  if (!dom.sampleSetOutput) return;

  if (!results) {
    setResultHtml(dom.sampleSetOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.sampleSetOutput, formatMultipleSampleSetResults(results, t));
}

function renderVolumeCompareResultFromSources(sources, dom, t) {
  if (!dom.volumeCompareOutput) return null;

  if (!sources) {
    setResultHtml(dom.volumeCompareOutput, t("noFileLoaded"));
    renderVolumeCompareChart(null, dom, t);
    return null;
  }

  const result = runVolumeCompareCheck(sources, {
    thresholdOnly: dom.volumeCompareThresholdOnly?.checked ?? true,
    thresholdPercent: 5,
    minDurationOnly: dom.volumeCompareMinDurationOnly?.checked ?? true,
    minDurationMs: 50
  });

  setResultHtml(dom.volumeCompareOutput, formatVolumeCompareResult(result, t));
  renderVolumeCompareChart(result, dom, t);

  return result;
}

function renderTagResultFromResults(results, dom, t) {
  if (!dom.tagOutput) return;

  if (!results) {
    setResultHtml(dom.tagOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.tagOutput, formatMultipleTagResults(results, t));
}

function renderSourceResultFromResults(results, dom, t) {
  if (!dom.sourceOutput) return;

  if (!results) {
    setResultHtml(dom.sourceOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.sourceOutput, formatMultipleSourceResults(results, t));
}

function renderContentPermissionResultFromResults(results, dom, t) {
  if (!dom.contentPermissionOutput) return;

  if (!results) {
    dom.contentPermissionOutput.textContent =
      t("noFileLoaded");
    return;
  }

  setResultHtml(dom.contentPermissionOutput,
    formatMultipleContentPermissionResults(results, t));
}

function renderSliderSettingsResultFromResults(results, dom, t) {
  if (!dom.sliderSettingsOutput) return;

  if (!results) {
    setResultHtml(dom.sliderSettingsOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.sliderSettingsOutput, formatMultipleSliderSettingsResults(results, t));
}

function renderEarlyNoteResultFromResults(results, dom, t) {
  if (!dom.earlyNoteOutput) return;

  if (!results) {
    setResultHtml(dom.earlyNoteOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.earlyNoteOutput, formatMultipleEarlyNoteResults(results, t));
}

/** スプレッドタブ */
function renderSpreadResultFromResults(spreadState, dom, t) {
  const results = spreadState?.results;

  if (!results) {
    updateSpreadSubtabIssueStates(spreadState);
    if (dom.spreadOrderOutput && !dom.spreadOrderOutput.inert) setResultHtml(dom.spreadOrderOutput, t("noFileLoaded"));
    if (dom.spreadOdHpOutput) setResultHtml(dom.spreadOdHpOutput, t("noFileLoaded"));
    if (dom.spreadScrollSpeedOutput) setResultHtml(dom.spreadScrollSpeedOutput, t("noFileLoaded"));
    if (dom.spreadNoteCountOutput) setResultHtml(dom.spreadNoteCountOutput, t("noFileLoaded"));
    if (dom.spreadDensityOutput) setResultHtml(dom.spreadDensityOutput, t("noFileLoaded"));
    if (dom.spreadRestMomentsOutput) setResultHtml(dom.spreadRestMomentsOutput, t("noFileLoaded"));
    if (dom.spreadRestThresholdTable) setResultHtml(dom.spreadRestThresholdTable, "");
    if (dom.spreadFinishersOutput) setResultHtml(dom.spreadFinishersOutput, t("noFileLoaded"));
    renderSpreadScrollChart(null, dom, t);
    renderSpreadDensityChart(null, dom, t);
    if (typeof renderSpreadRestMomentBpmChart === "function") {
      renderSpreadRestMomentBpmChart(null, dom, t);
    }
    return;
  }

  const restMomentOptions = getSpreadRestMomentOptionsFromDom(dom);
  const restResults = applySpreadRestMomentOptions(results, restMomentOptions);

  if (dom.spreadOrderOutput && !dom.spreadOrderOutput.inert) {
    setResultHtml(dom.spreadOrderOutput, formatSpreadDiffOrderTable(
      spreadState.allResults || results,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories,
      spreadState.excludedDiffs
    ));
  }

  if (!results.length && spreadState.allResults?.length) {
    for (const key of ["spreadOdHpOutput", "spreadScrollSpeedOutput", "spreadNoteCountOutput",
      "spreadDensityOutput", "spreadRestMomentsOutput", "spreadFinishersOutput"]) {
      if (dom[key]) dom[key].textContent = t("noAnalysisDiffs");
    }
    if (dom.spreadRestThresholdTable) setResultHtml(dom.spreadRestThresholdTable, "");
    renderSpreadScrollChart(null, dom, t);
    renderSpreadDensityChart(null, dom, t);
    if (typeof renderSpreadRestMomentBpmChart === "function") renderSpreadRestMomentBpmChart(null, dom, t);
    updateSpreadSubtabIssueStates(spreadState);
    return;
  }

  if (dom.spreadOdHpOutput) {
    setResultHtml(dom.spreadOdHpOutput, formatSpreadOdHpTable(
      results,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories
    ));
  }

  if (dom.spreadNoteCountOutput) {
    setResultHtml(dom.spreadNoteCountOutput, formatSpreadNoteCountTable(
      results,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories
    ));
  }

  if (dom.spreadDensityOutput) {
    renderSpreadDensityChart(
      results,
      dom,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories,
      dom.spreadDensityMinDiff
        ? parseInt(dom.spreadDensityMinDiff.value, 10)
        : 1
    );

    setResultHtml(dom.spreadDensityOutput, formatSpreadDensityResult(
      results,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories,
      dom.spreadDensityMinDiff
        ? parseInt(dom.spreadDensityMinDiff.value, 10)
        : 1
    ));
  }

  if (dom.spreadFinishersOutput) {
    setResultHtml(dom.spreadFinishersOutput, formatSpreadFinishersTable(
      results,
      t,
      spreadState.diffOrder
    ));
  }

  if (dom.spreadRestMomentsOutput) {
    if (typeof renderSpreadRestMomentBpmChart === "function") {
      renderSpreadRestMomentBpmChart(
        restResults,
        dom,
        t,
        spreadState.diffOrder,
        restMomentOptions
      );
    }

    if (dom.spreadRestThresholdTable) {
      setResultHtml(dom.spreadRestThresholdTable, formatSpreadRestThresholdTable(
        restResults,
        t,
        spreadState.diffOrder,
        restMomentOptions
      ));
    }

    setResultHtml(dom.spreadRestMomentsOutput, formatSpreadRestMomentsResult(
      restResults,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories
    ));
  }

  if (dom.spreadScrollSpeedOutput) {
    const scrollGradientMode = getSpreadScrollGradientModeFromDom(dom);
    const scrollIgnoreFinishers = getSpreadScrollIgnoreFinishersFromDom(dom);
    if (spreadState) {
      spreadState.scrollGradientMode = scrollGradientMode;
      spreadState.scrollIgnoreFinishers = scrollIgnoreFinishers;
    }

    renderSpreadScrollChart(
      results,
      dom,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories
    );

    setResultHtml(dom.spreadScrollSpeedOutput, formatSpreadScrollSpeedResult(
      results,
      t,
      spreadState.diffOrder,
      spreadState.manualCategories,
      scrollGradientMode,
      scrollIgnoreFinishers
    ));
  }

  updateSpreadSubtabIssueStates({
    ...spreadState,
    results: restResults
  });
}

function renderFileCheckResultFromResults(results, dom, t) {
  if (!dom.fileCheckOutput) return;

  if (!results) {
    dom.fileCheckOutput.textContent = t("noFileLoaded");
    return;
  }

  setResultHtml(dom.fileCheckOutput, formatFileCheckResult(
    results,
    t
  ));
}

/** その他タブ：プレビューポイント */
function renderPreviewPointResultFromResults(results, dom, t) {
  if (!dom.previewPointOutput) return;

  if (!results) {
    setResultHtml(dom.previewPointOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.previewPointOutput, formatPreviewPointResult(results, t));
}

/** その他タブ：BGオフセット */
function renderBgOffsetResultFromResults(results, dom, t) {
  if (!dom.bgOffsetOutput) return;

  if (!results) {
    setResultHtml(dom.bgOffsetOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.bgOffsetOutput, formatBgOffsetResult(results, t));
}

/** その他タブ：てんかん警告 */
function renderEpilepsyWarningResultFromResults(results, dom, t) {
  if (!dom.epilepsyWarningOutput) return;

  if (!results) {
    setResultHtml(dom.epilepsyWarningOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.epilepsyWarningOutput, formatMultipleEpilepsyWarningResults(results, t));
}

/** アーティスト・タイトル */
function renderArtistResultFromResults(results, dom, t) {
  if (!dom.artistOutput) return;

  if (!results) {
    setResultHtml(dom.artistOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.artistOutput, formatMultipleArtistResults(results, t));
}

function renderTitleResultFromResults(results, dom, t) {
  if (!dom.titleOutput) return;

  if (!results) {
    setResultHtml(dom.titleOutput, t("noFileLoaded"));
    return;
  }

  setResultHtml(dom.titleOutput, formatMultipleTitleResults(results, t));
}

/** タイムライン表示 */
function renderTimelineResultFromSources(sources, dom, t, options = {}) {
  if (!dom.timelineOutput) return null;

  if (!sources) {
    setResultHtml(dom.timelineOutput, t("noFileLoaded"));
    return null;
  }

  const result = runTimelineCheck(sources, {
    diffOrder: options.diffOrder ?? []
  });

  setResultHtml(dom.timelineOutput, formatTimelineResult(result, t));

  return result;
}
