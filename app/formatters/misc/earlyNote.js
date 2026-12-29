/** プチフリ */
function formatMultipleEarlyNoteResults(results, t) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sortedResults = sortResultsForDisplay(results);
  const lines = [];

  lines.push(formatEarlyNoteSummaryTable(sortedResults, t));

  const issueResults = sortedResults.filter(result =>
    result.level === "warn" || result.level === "error"
  );

  lines.push("");
  lines.push(formatSeparator());

  if (!issueResults.length) {
    lines.push(t("noEarlyNoteIssues"));
    return lines.join("\n");
  }

  lines.push(formatSectionTitle(t("earlyNoteIssueDetails")));
  lines.push("");

  lines.push(
    issueResults
      .map(result => formatEarlyNoteIssueDetail(result, t))
      .join("\n\n")
  );

  return lines.join("\n").trimEnd();
}

function formatEarlyNoteSummaryTable(results, t) {
  const rows = results.map(result => {
    const diff = getDifficultyNameText(result.fileName);

    const noTarget = result.level === "none" && result.firstHitTime === null;
    const calculate = (value, format) => noTarget ? "-"
      : formatResultNumber(value, t, format, "resultCalculationError");
    const firstNote = noTarget ? "-" : formatResultNumber(result.firstHitTime, t, msToTimestamp);
    const bpm = calculate(result.bpm, value => value.toFixed(3));
    const sv = calculate(result.sv, value => value.toFixed(3));
    const visibleTime = calculate(result.visibleTime, value => `${Math.round(value)} ms`);
    const position = calculate(result.positionPercent, value => `${value.toFixed(1)}%`);

    const status = noTarget ? "-" : getResultValueError([firstNote, bpm, sv, visibleTime, position], t) ?? (
      result.level === "error"
        ? t("summaryError")
        : result.level === "warn"
          ? t("summaryWarning")
          : "OK");

    return {
      result,
      diff,
      firstNote,
      bpm,
      sv,
      visibleTime,
      position,
      status
    };
  });

  const headers = {
    diff: "Diff",
    firstNote: t("earlyNoteFirstNote"),
    bpm: "BPM",
    sv: "SV",
    visibleTime: t("earlyNoteVisibleTime"),
    position: t("earlyNoteRemainingDistance"),
    status: t("status")
  };

  const widths = {
    diff: Math.max(visibleWidth(headers.diff), ...rows.map(r => visibleWidth(r.diff))),
    firstNote: Math.max(visibleWidth(headers.firstNote), ...rows.map(r => visibleWidth(r.firstNote))),
    bpm: Math.max(visibleWidth(headers.bpm), ...rows.map(r => visibleWidth(r.bpm))),
    sv: Math.max(visibleWidth(headers.sv), ...rows.map(r => visibleWidth(r.sv))),
    visibleTime: Math.max(visibleWidth(headers.visibleTime), ...rows.map(r => visibleWidth(r.visibleTime))),
    position: Math.max(visibleWidth(headers.position), ...rows.map(r => visibleWidth(r.position))),
    status: Math.max(visibleWidth(headers.status), ...rows.map(r => visibleWidth(r.status)))
  };

  const lines = [];

  lines.push(
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padStartVisual(headers.firstNote, widths.firstNote)} | ` +
    `${padStartVisual(headers.bpm, widths.bpm)} | ` +
    `${padStartVisual(headers.sv, widths.sv)} | ` +
    `${padStartVisual(headers.visibleTime, widths.visibleTime)} | ` +
    `${padStartVisual(headers.position, widths.position)} | ` +
    `${padEndVisual(headers.status, widths.status)}`
  );

  lines.push(
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.firstNote)}-+-` +
    `${"-".repeat(widths.bpm)}-+-` +
    `${"-".repeat(widths.sv)}-+-` +
    `${"-".repeat(widths.visibleTime)}-+-` +
    `${"-".repeat(widths.position)}-+-` +
    `${"-".repeat(widths.status)}`
  );

  for (const row of rows) {
    const diffText =
      getDifficultyName(row.result.fileName) +
      " ".repeat(widths.diff - visibleWidth(row.diff));

    const statusText = formatResultCell(row.status, widths.status, t, row.result.level);
    const firstNoteText = Number.isFinite(row.result.firstHitTime)
      ? " ".repeat(widths.firstNote - visibleWidth(row.firstNote)) +
        formatTimestampLink(row.result.firstHitTime)
      : formatResultCell(row.firstNote, widths.firstNote, t, null, true);

    lines.push(
      `${diffText} | ` +
      `${firstNoteText} | ` +
      `${formatResultCell(row.bpm, widths.bpm, t, null, true)} | ` +
      `${formatResultCell(row.sv, widths.sv, t, null, true)} | ` +
      `${formatResultCell(row.visibleTime, widths.visibleTime, t, null, true)} | ` +
      `${formatResultCell(row.position, widths.position, t, null, true)} | ` +
      `${statusText}`
    );
  }

  return formatTextTable(lines.join("\n"));
}

function formatEarlyNoteIssueDetail(result, t) {
  const lines = [];

  lines.push(`${getDifficultyName(result.fileName)}`);
  lines.push("");

  const cls =
    result.level === "error"
      ? "result-error"
      : "result-warn";

  lines.push(`${t("earlyNoteFirstNote")}: ${formatTimestampLink(result.firstHitTime)}`);
  lines.push("");

  if (result.reason === "firstNoteBeforeFirstRedLine") {
    lines.push(
      `<span class="${cls}">${escapeHtml(t("earlyNoteBeforeFirstRedLine"))}</span>`
    );
    lines.push(`${t("earlyNotePosition")}: ${formatResultCell(t("resultCalculationError"), 0, t)}`);
    lines.push("");
    lines.push(
      `<span class="${cls}">${escapeHtml(t("earlyNoteRecommendation"))}</span>`
    );

    return lines.join("\n");
  }

  const positionText =
    Number.isFinite(result.positionPercent)
      ? `${t("earlyNotePositionSuffix")} ${result.positionPercent.toFixed(1)}%`
      : formatResultCell(t("resultCalculationError"), 0, t);

  lines.push(
    `<span class="${cls}">${t("earlyNotePosition")}: ${positionText}</span>`
  );

  lines.push("");
  lines.push(
    `<span class="${cls}">${escapeHtml(t("earlyNoteRecommendation"))}</span>`
  );

  return lines.join("\n");
}
