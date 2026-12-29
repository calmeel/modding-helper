/** Slider設定 */
function formatMultipleSliderSettingsResults(results, t) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sortedResults = sortResultsForDisplay(results);
  const lines = [];

  lines.push(formatSliderSettingsSummaryTable(sortedResults, t));

  const issueResults = sortedResults.filter(result => result.issues.length > 0);

  lines.push("");
  lines.push(formatSeparator());

  if (!issueResults.length) {
    lines.push(t("noSliderSettingsIssues"));
    return lines.join("\n");
  }

  lines.push(t("sliderSettingsIssueDetails"));
  lines.push("");

  lines.push(
    issueResults
      .map(result => formatSliderSettingsIssueDetail(result, t))
      .join("\n\n")
  );

  return lines.join("\n").trimEnd();
}

function formatSliderSettingsSummaryTable(results, t) {
  const rows = results.map(result => {
    const diff = getDifficultyNameText(result.fileName);
    const ratio = formatResultNumber(result.tripletRatio, t, value => `${(value * 100).toFixed(1)}%`);
    const smValue = formatSliderSettingValue(result.sliderMultiplier, t);
    const smSuffix = ` (${t("sliderSummaryExpectedLabel")}: 1.4)`;
    const sm = `${smValue}${smSuffix}`;
    const strValue = formatSliderSettingValue(result.sliderTickRate, t);
    const strSuffix = ` (${t("sliderSummaryExpectedLabel")}: ${formatResultNumber(result.expectedTickRate, t)})`;
    const str = `${strValue}${strSuffix}`;
    const hasSmIssue = result.issues.some(issue => issue.type === "sliderMultiplier");
    const hasStrIssue = result.issues.some(issue => issue.type === "sliderTickRate");
    const status = getResultValueError([ratio, sm, str], t) ?? (result.issues.length ? t("summaryWarning") : "OK");

    return {
      result,
      diff,
      ratio,
      sm,
      smValue,
      smSuffix,
      hasSmIssue,
      str,
      strValue,
      strSuffix,
      hasStrIssue,
      status
    };
  });

  const headers = {
    diff: "Diff",
    ratio: t("tripletSnapRatio"),
    sm: "SliderMultiplier",
    str: "SliderTickRate",
    status: t("status")
  };

  const widths = {
    diff: Math.max(visibleWidth(headers.diff), ...rows.map(r => visibleWidth(r.diff))),
    ratio: Math.max(visibleWidth(headers.ratio), ...rows.map(r => visibleWidth(r.ratio))),
    sm: Math.max(visibleWidth(headers.sm), ...rows.map(r => visibleWidth(r.sm))),
    str: Math.max(visibleWidth(headers.str), ...rows.map(r => visibleWidth(r.str))),
    status: Math.max(visibleWidth(headers.status), ...rows.map(r => visibleWidth(r.status)))
  };

  const lines = [];

  lines.push(
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padStartVisual(headers.ratio, widths.ratio)} | ` +
    `${padStartVisual(headers.sm, widths.sm)} | ` +
    `${padStartVisual(headers.str, widths.str)} | ` +
    `${padEndVisual(headers.status, widths.status)}`
  );

  lines.push(
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.ratio)}-+-` +
    `${"-".repeat(widths.sm)}-+-` +
    `${"-".repeat(widths.str)}-+-` +
    `${"-".repeat(widths.status)}`
  );

  for (const row of rows) {
    const diffText = getDifficultyName(row.result.fileName) +
      " ".repeat(widths.diff - visibleWidth(row.diff));

    const statusText = formatResultCell(row.status, widths.status, t, row.result.issues.length ? "warn" : null);
    const smText = formatSliderSettingsSummaryValue(
      row.smValue,
      row.smSuffix,
      widths.sm,
      row.hasSmIssue, t
    );
    const strText = formatSliderSettingsSummaryValue(
      row.strValue,
      row.strSuffix,
      widths.str,
      row.hasStrIssue, t
    );

    lines.push(
      `${diffText} | ` +
      `${formatResultCell(row.ratio, widths.ratio, t, null, true)} | ` +
      `${smText} | ` +
      `${strText} | ` +
      `${statusText}`
    );
  }

  return formatTextTable(lines.join("\n"));
}

function formatSliderSettingsSummaryValue(value, suffix, width, isWarning, t) {
  const plainText = `${value}${suffix}`;
  const padding = " ".repeat(Math.max(0, width - visibleWidth(plainText)));
  const valueText = formatResultCell(value, visibleWidth(value), t, isWarning ? "warn" : null);

  return `${padding}${valueText}${escapeHtml(suffix)}`;
}

function formatSliderSettingsIssueDetail(result, t) {
  const lines = [];

  lines.push(`${getDifficultyName(result.fileName)}`);
  lines.push("");

  const rows = [];
  for (const issue of result.issues) {
    if (issue.type === "sliderMultiplier") {
      rows.push([
        `<span class="result-warn">${escapeHtml(t("sliderMultiplierIssue"))}`,
        `${formatResultCell(formatSliderSettingValue(issue.value, t), 0, t)} (${t("expected")}: ${issue.expected})</span>`
      ]);
    }

    if (issue.type === "sliderTickRate") {
      rows.push([
        `<span class="result-warn">${escapeHtml(t("sliderTickRateIssue"))}`,
        `${formatResultCell(formatSliderSettingValue(issue.value, t), 0, t)} (${t("expected")}: ${issue.expected})</span>`
      ]);
    }
  }

  lines.push(...formatAlignedDetailRows(rows));
  return lines.join("\n");
}

function formatSliderSettingValue(value, t) {
  return formatResultNumber(value, t);
}
