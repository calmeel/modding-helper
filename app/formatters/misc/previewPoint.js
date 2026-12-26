/** その他：プレビューポイント */
function formatPreviewPointResult(results, t) {
  if (!results || !results.length) {
    return t("noOsuFiles");
  }

  const missingResults = results.filter(result => result.previewTime === null);
  const validResults = results.filter(result => result.previewTime !== null);
  const groups = groupPreviewPointResults(validResults);
  const audioWarnings = getPreviewPointAudioWarnings(results);
  const lines = [];

  lines.push(formatSectionTitle(t("previewPointConsistencyTitle")));

  if (missingResults.length) {
    lines.push(formatPreviewPointDifficultyNames(missingResults));
    lines.push("");
    lines.push(`<span class="result-error">${escapeHtml(t("previewPointMissingError"))}</span>`);
    lines.push("");
  }

  if (!validResults.length) {
    lines.push(t("previewPointConsistencyUnavailable"));
  } else if (missingResults.length && groups.length === 1) {
    // Show the configured difficulties without claiming that the entire
    // mapset is consistent when some difficulties have no preview point.
    lines.push(formatPreviewPointConsistencyGroup(groups[0]));
  } else if (results.length === 1) {
    lines.push(t("diffConsistencySingle"));
  } else if (groups.length === 1) {
    lines.push(formatPreviewPointConsistencyGroup(groups[0], t("previewPointConsistencyOk")));
  } else if (groups.length > 1) {
    lines.push(`<span class="result-error">${escapeHtml(t("previewPointMismatch"))}</span>`);
    lines.push("");

    for (const group of groups) {
      lines.push(formatPreviewPointConsistencyGroup(group));
      lines.push("");
    }
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("previewPointSnapTitle")));

  const wheelResults = validResults.flatMap(result =>
    (result.wheelResults ?? []).map(item => ({
      ...item, previewTime: result.previewTime, fileName: result.fileName
    }))
  );
  if (wheelResults.length) {
    lines.push(formatSectionTitle(t("offsetResnapHeading")));
  }

  const snapGroups = groupPreviewPointSnapResults(validResults);
  const snapWidths = getDetailColumnWidths(snapGroups.map(group => getPreviewPointResultCells(group.items[0], t)));
  for (const group of snapGroups) {
    lines.push(formatPreviewPointDifficultyNames(group.items));
    lines.push("");
    lines.push(formatPreviewPointSingleResult(group.items[0], t, snapWidths));
    lines.push("");
  }

  if (wheelResults.length) {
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

function formatPreviewPointConsistencyGroup(group, message = "") {
  const item = group.items[0];
  const lines = [formatPreviewPointDifficultyNames(group.items), ""];
  if (message) lines.push(escapeHtml(message));
  lines.push(formatTimestampLink(item.previewTime));
  return lines.join("\n");
}

function groupPreviewPointResults(results) {
  const map = new Map();

  for (const result of results) {
    const key = String(result.previewTime);

    if (!map.has(key)) {
      map.set(key, []);
    }

    map.get(key).push(result);
  }

  return [...map.values()].map(items => ({ items }));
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

function formatPreviewPointSingleResult(item, t, widths) {
  return formatAlignedDetailRows([getPreviewPointResultCells(item, t)], widths)[0];
}

function getPreviewPointResultCells(item, t) {
  const diffText =
    item.diff === null
      ? "-"
      : `${item.diff >= 0 ? "+" : "-"}${Math.abs(item.diff)} ms`;

  const levelClass =
    item.level === "warn"
      ? "result-warn"
      : "";

  const note = item.timingUnavailable ? t("timingSnapUnavailable") : formatSnapCompatibility(item, t);
  const supplemental = formatSnapSupplemental(item, t);
  const cells = [
    `<span class="${levelClass}">${formatTimestampLink(item.previewTime)}`,
    item.snap ? `${item.snap} snap` : "-", diffText
  ];
  if (item.level !== "warn") cells.push(formatStatusCell(t("sourceOk")));
  if (note) cells.push(escapeHtml(note));
  else if (item.level === "warn") cells.push(escapeHtml(t("previewPointSnapWarning")));
  cells[cells.length - 1] += (supplemental ? ` ${escapeHtml(supplemental)}` : "") + "</span>";
  return cells;
}
