/** 赤線&緑線 */
function formatMultipleRedGreenMatchResults(results, t) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  return formatGroupedNoIssueResults(results, formatRedGreenMatchResult, t,
    result => !result.results.length, "noRedGreenMismatch");
}

function formatRedGreenMatchResult(result, t) {
  const lines = [];

  lines.push(`${getDifficultyName(result.fileName)}`);
  lines.push("");

  if (!result.results.length) {
    lines.push(t("noRedGreenMismatch"));
    return lines.join("\n");
  }

  const entries = result.results.map(item => {
    const rows = [];
    if (item.volumeMismatch) rows.push([
      `<span class="result-warn">  ${escapeHtml(t("volumeMismatch"))}`,
      `${t("red")} ${item.redVolume}% / ${t("green")} ${item.greenVolume}%</span>`
    ]);
    if (item.kiaiMismatch) rows.push([
      `<span class="result-warn">  ${escapeHtml(t("kiaiMismatch"))}`,
      `red ${formatKiaiState(item.redKiai)} / green ${formatKiaiState(item.greenKiai)}</span>`
    ]);
    if (item.sampleSetMismatch) rows.push([
      `<span class="result-warn">  ${escapeHtml(t("sampleSetMismatch"))}`,
      `${t("red")} ${item.redSampleSet} (${formatSampleSetDisplayName(getSampleSetName(item.redSampleSet), item.redSampleSet, t)}) / ${t("green")} ${item.greenSampleSet} (${formatSampleSetDisplayName(getSampleSetName(item.greenSampleSet), item.greenSampleSet, t)})</span>`
    ]);
    return { item, rows };
  });
  const widths = getDetailColumnWidths(entries.flatMap(entry => entry.rows));
  for (const { item, rows } of entries) {
    lines.push(`${formatTimestampLink(item.time)}`);
    lines.push(...formatAlignedDetailRows(rows, widths));
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

function formatKiaiState(enabled) {
  return enabled ? "ON" : "OFF";
}
