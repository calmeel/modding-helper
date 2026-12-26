function renderBnCompareResult(result, dom, t, options = {}) {
  if (!result) {
    if (dom.bnNotesOutput) setResultHtml(dom.bnNotesOutput, t("bnNoResult"));
    if (dom.bnTimelineOutput) setResultHtml(dom.bnTimelineOutput, t("bnNoResult"));
    if (dom.bnTimingOutput) setResultHtml(dom.bnTimingOutput, t("bnNoResult"));
    if (dom.bnMetadataOutput) setResultHtml(dom.bnMetadataOutput, t("bnNoResult"));
    if (dom.bnDifficultyOutput) {setResultHtml(dom.bnDifficultyOutput, formatBnDifficultyTable(options.resultsByPair ?? [], t));
  }
    return;
  }

  if (dom.bnNotesOutput) {
    setResultHtml(dom.bnNotesOutput, formatBnNotesResult(result.notes, t));
  }

  if (dom.bnTimelineOutput) {
    setResultHtml(dom.bnTimelineOutput, formatBnTimelineResult(result.timeline, t));
  }

  if (dom.bnTimingOutput) {
    setResultHtml(dom.bnTimingOutput, formatBnTimingResult(result.timing, t, options));
  }

  if (dom.bnMetadataOutput) {
    setResultHtml(dom.bnMetadataOutput, formatBnMetadataResult(result.metadata, t));
  }

  if (dom.bnDifficultyOutput) {
    setResultHtml(dom.bnDifficultyOutput,
      formatBnDifficultyTable(
        options.resultsByPair ?? [],
        t
      ));
  }
}
