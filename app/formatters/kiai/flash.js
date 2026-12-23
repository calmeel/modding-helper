/** その他：Kiaiフラッシュ */
function formatMultipleEpilepsyWarningResults(results, t) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sorted = sortResultsForDisplay(results);
  const cleanResults = sorted.filter(result =>
    !result.flashIssues?.length && !result.bpmIssues?.length
  );
  const blocks = [];

  if (cleanResults.length < sorted.length) {
    blocks.push(
      '<span class="note-subtext">' + escapeHtml(t("epilepsyWarningNotice")) + '</span>\n' +
      '<span class="note-subtext">' + escapeHtml(t("epilepsyWarningToggleNote")) + '</span>'
    );
  }

  for (const section of [
    { key: "flashIssues", title: "epilepsyKiaiFlashIssues", format: formatEpilepsyFlashItems },
    { key: "bpmIssues", title: "epilepsyHighBpmKiaiIssues", format: formatEpilepsyHighBpmItems }
  ]) {
    const issueResults = sorted.filter(result => result[section.key]?.length);
    if (!issueResults.length) continue;

    blocks.push(escapeHtml(t(section.title)));
    for (const result of issueResults) {
      blocks.push(getDifficultyName(result) + "\n\n" + section.format(result[section.key]));
    }
  }

  if (cleanResults.length) {
    blocks.push(formatNoIssueDiffGroup(cleanResults, t, "noEpilepsyWarningIssues"));
  }

  return blocks.join("\n\n");
}

function formatEpilepsyFlashItems(items) {
  return formatAlignedDetailRows(items.map(item => {
    const cls = item.level === "warn" ? "result-warn" : "ok";
    const hzText = item.hz.toFixed(2);
    const intervalText = Math.round(item.intervalMs) + " ms";

    return [
      '<span class="' + cls + '">' + formatTimestampLink(item.prevTime) + ' -> ' + formatTimestampLink(item.time),
      hzText + ' Hz', intervalText + '</span>'
    ];
  })).join("\n");
}

function formatEpilepsyHighBpmItems(items) {
  return formatAlignedDetailRows(items.map(item => {
    const cls = item.level === "warn" ? "result-warn" : "ok";
    const bpmText = item.bpm.toFixed(3);
    const hzText = item.hz.toFixed(2);

    return [
      '<span class="' + cls + '">' + formatTimestampLink(item.start) + ' - ' + formatTimestampLink(item.end),
      bpmText + ' BPM', hzText + ' Hz</span>'
    ];
  })).join("\n");
}
