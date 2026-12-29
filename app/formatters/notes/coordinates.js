function formatMultipleCoordinateResults(results, t) {
  if (!results.length) return t("noOsuFiles");

  const sorted = sortResultsForDisplay(results);
  const diffWidth = Math.max(visibleWidth("Diff"), ...sorted.map(result =>
    visibleWidth(getDifficultyNameText(result.fileName))
  ));
  const centerHeader = t("coordinateCenter");
  const otherHeader = t("coordinateOther");
  const centerWidth = Math.max(visibleWidth(centerHeader),
    ...sorted.map(result => visibleWidth(result.counts.center)));
  const otherWidth = Math.max(visibleWidth(otherHeader),
    ...sorted.map(result => visibleWidth(result.counts.other)));
  const lines = [
    `${padEndVisual("Diff", diffWidth)} | ${padStartVisual(centerHeader, centerWidth)} | ${padStartVisual(otherHeader, otherWidth)}`,
    `${"-".repeat(diffWidth)}-+-${"-".repeat(centerWidth)}-+-${"-".repeat(otherWidth)}`
  ];

  for (const result of sorted) {
    const padding = " ".repeat(diffWidth - visibleWidth(getDifficultyNameText(result.fileName)));
    lines.push(
      `${getDifficultyName(result.fileName)}${padding} | ` +
      `${padStartVisual(result.counts.center, centerWidth)} | ` +
      `${formatWarningCount(result.counts.other, otherWidth, true)}`
    );
  }

  const details = formatGroupedNoIssueResults(sorted, formatCoordinateResult, t,
    result => !result.issues.length, "coordinateNoIssues");
  return [formatTextTable(lines.join("\n")), "", formatSeparator(), "", details]
    .join("\n").trimEnd();
}

function formatCoordinateResult(result, t) {
  const lines = [getDifficultyName(result.fileName), ""];
  const rows = result.issues.map(item => {
    const label = t(item.objectType === "slider" ? "coordinateSlider" : "coordinateNote");
    return [
      `<span class="result-warn">${formatTimestampLink(item.time)}`,
      escapeHtml(label), `X=${item.x} / Y=${item.y}</span>`
    ];
  });
  lines.push(...formatAlignedDetailRows(rows));
  return lines.join("\n");
}
