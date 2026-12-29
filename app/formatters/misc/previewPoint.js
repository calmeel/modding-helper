/** その他：プレビューポイント */
function formatPreviewPointResult(results, t) {
  if (!results || !results.length) {
    return t("noOsuFiles");
  }

  const validResults = results.filter(result => result.previewTime !== null);
  const audioWarnings = getPreviewPointAudioWarnings(results);
  const lines = [formatPreviewPointSummaryTable(results, t)];

  const wheelResults = validResults.flatMap(result =>
    (result.wheelResults ?? []).map(item => ({
      ...item, previewTime: result.previewTime, fileName: result.fileName
    }))
  );
  if (wheelResults.length) {
    lines.push("", formatSeparator());
    lines.push(formatSectionTitle(t("offsetWheelHeading")));
    const wheelGroups = groupPreviewPointSnapResults(wheelResults);
    const wheelRows = formatAlignedDetailRows(wheelGroups.map(group => {
      const item = group.items[0];
      return [`<span>${formatTimestampLink(item.previewTime)}`, `${escapeHtml(item.snap)} ${escapeHtml(t("snap"))}`,
        `${escapeHtml(formatSnapCompatibility(item, t))}</span>`];
    }));
    for (const [index, group] of wheelGroups.entries()) {
      lines.push(formatPreviewPointDifficultyNames(group.items));
      lines.push("");
      lines.push(wheelRows[index]);
      lines.push("");
    }
  }

  appendPreviewPointAudioSection(lines, audioWarnings, t);

  return lines.join("\n").trimEnd();
}

function formatPreviewPointSummaryTable(results, t) {
  const mismatch = new Set(results.filter(item => item.previewTime !== null)
    .map(item => item.previewTime)).size > 1;
  const headers = ["Diff", t("tabPreviewPoint"), t("previewPointSnapHeader"), t("status")];
  const colored = (text, level) => `<span class="result-${level}">${escapeHtml(text)}</span>`;
  const rows = sortResultsForDisplay(results).map(item => {
    const missing = item.previewTime === null;
    let status;
    if (missing) status = colored(t("previewPointMissingSummary"), "error");
    else if (mismatch) status = colored(t("previewPointMismatch"), "error");
    else if (item.timingUnavailable) status = colored(t("timingSnapUnavailable"), "error");
    else if (item.level === "warn") status = colored(t("previewPointSnapSummaryWarning"), "warn");
    else status = formatStatusCell(t("sourceOk"));

    let snap = "-";
    if (!missing && item.timingUnavailable) snap = colored("-", "error");
    else if (!missing && item.snap) {
      const diff = item.diff === null ? "-" : `${item.diff >= 0 ? "+" : "-"}${Math.abs(item.diff)} ms`;
      const compatibility = formatSnapCompatibility(item, t);
      const supplemental = formatSnapSupplemental(item, t);
      const snapText = [`${item.snap} snap ${diff}`, compatibility, supplemental].filter(Boolean).join(" ");
      snap = item.level === "warn" || (item.diff !== null && item.diff !== 0) || compatibility || supplemental
        ? colored(snapText, "warn") : escapeHtml(snapText);
    }
    return [getDifficultyName(item.fileName),
      missing ? colored("-", "error") : formatTimestampLink(item.previewTime), snap, status];
  });
  const widths = getDetailColumnWidths([headers, ...rows]);
  return formatTextTable([
    ...formatAlignedDetailRows([headers], widths),
    widths.map(width => "-".repeat(width)).join("-+-"),
    ...formatAlignedDetailRows(rows, widths)
  ].join("\n"));
}

function appendPreviewPointAudioSection(lines, audioWarnings, t) {
  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("previewPointAudioTitle")));

  if (!audioWarnings.length) {
    lines.push(t("previewPointVbrOk"));
    return;
  }

  for (const warning of audioWarnings) {
    lines.push(
      `<span class="result-warn">${escapeHtml(t("previewPointVbrWarning"))}</span>`
    );
    lines.push(escapeHtml(warning.displayName));
    lines.push("");
  }
}

function getPreviewPointAudioWarnings(results) {
  const warnings = [];
  const seen = new Set();

  for (const result of results ?? []) {
    const audio = result.audioBitrate;
    if (!audio?.isVbr) continue;

    const displayName = audio.audioEntryName || audio.audioFileName || "mp3";
    const key = displayName.toLowerCase();
    if (seen.has(key)) continue;

    seen.add(key);
    warnings.push({ displayName });
  }

  return warnings;
}

function formatPreviewPointDifficultyNames(results) {
  return sortResultsForDisplay(results)
    .map(result => getDifficultyName(result.fileName))
    .join(", ");
}

function groupPreviewPointSnapResults(results) {
  const groups = new Map();

  for (const result of sortResultsForDisplay(results)) {
    const key = [
      result.previewTime,
      result.snap,
      result.diff,
      result.level,
      result.compatibility,
      result.timingUnavailable,
      JSON.stringify(result.supplementalSnaps ?? [])
    ].join("|");

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key).push(result);
  }

  return [...groups.values()].map(items => ({ items }));
}
