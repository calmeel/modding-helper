function formatMultipleResults(results, t, showClap, showWhistle) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sortedResults = sortResultsForDisplay(results);
  const lines = [];

  lines.push(formatClapWhistleSummaryTable(sortedResults, t));
  lines.push("");
  lines.push(formatSeparator());

  lines.push(
    sortedResults
      .map(result => formatResult(result, t, showClap, showWhistle))
      .join("\n\n")
  );

  return lines.join("\n");
}

function formatClapWhistleSummaryTable(results, t) {
  const diffNames = results.map(result => getDifficultyNameText(result.fileName));

  const diffWidth = Math.max(
    visibleWidth("Diff"),
    ...diffNames.map(name => visibleWidth(name))
  );

  const whistleHeader = t("whistleOnly");
  const clapHeader = t("clapOnly");
  const bothHeader = t("both");
  const countWidths = [whistleHeader, clapHeader, bothHeader].map((header, index) =>
    Math.max(visibleWidth(header), ...results.map(result =>
      visibleWidth(result.counts[["whistle", "clap", "both"][index]]))));

  const lines = [];

  lines.push(
    `${padEndVisual("Diff", diffWidth)} | ${padStartVisual(whistleHeader, countWidths[0])} | ${padStartVisual(clapHeader, countWidths[1])} | ${padStartVisual(bothHeader, countWidths[2])}`
  );

  lines.push(
    [diffWidth, ...countWidths].map(width => "-".repeat(width)).join("-+-")
  );

  for (const result of results) {
    const plainName = getDifficultyNameText(result.fileName);
    const coloredName = getDifficultyName(result.fileName);

    const padding = " ".repeat(diffWidth - visibleWidth(plainName));
    const mixed = result.counts.whistle > 0 && result.counts.clap > 0;

    lines.push(
      `${coloredName}${padding} | ` +
      `${formatWarningCount(result.counts.whistle, countWidths[0], mixed)} | ` +
      `${formatWarningCount(result.counts.clap, countWidths[1], mixed)} | ` +
      `${formatWarningCount(result.counts.both, countWidths[2], true)}`
    );
  }

  return formatTextTable(lines.join("\n"));
}

function formatResult(result, t, showClap, showWhistle) {
  const { fileName, counts, times } = result;

  const lines = [];

  lines.push(`${getDifficultyName(fileName)}`);
  lines.push("");

  lines.push(...formatTimestampList(t("timestampsBoth"), times.both, t));
  lines.push("");

  if (!showClap || showClap.checked) {
    lines.push(...formatTimestampList(t("timestampsClap"), times.clap, t));
    lines.push("");
  }

  if (!showWhistle || showWhistle.checked) {
    lines.push(...formatTimestampList(t("timestampsWhistle"), times.whistle, t));
    lines.push("");
  }

  return lines.join("\n");
}

function formatTimestampList(label, msList, t) {
  if (!msList.length) {
    return [`${label}: ${t("none")}`];
  }

  const lines = [`${label}:`];
  const sorted = [...msList].sort((a, b) => a - b);

  for (const ms of sorted) {
    lines.push(formatTimestampLink(ms));
  }

  return lines;
}
