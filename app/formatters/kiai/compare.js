/** Kiai Compare系の表示関数 */
function formatKiaiCompareResult(results, t) {
  const lines = [];

  if (!results.length) {
    return t("noOsuFiles");
  }

  results = sortResultsForDisplay(results);

  lines.push(formatKiaiDurationTable(results, t));

  lines.push("", formatSeparator(), "");

  if (results.length < 2) {
    lines.push(t("kiaiMismatchSections"));
    lines.push(t("needTwoDiffs"));
    return lines.join("\n");
  }

  const compared = compareKiaiResults(results);

  lines.push(t("kiaiMismatchSections"));
  lines.push("");

  if (!compared.mismatchSections.length) {
    lines.push(t("noKiaiMismatch"));
    return lines.join("\n");
  }

  lines.push(formatKiaiMismatchTable(compared.mismatchSections, results, t));
  return lines.join("\n").trimEnd();
}

function formatKiaiDurationTable(results, t) {
  const headers = ["Diff", t("kiaiSummaryTotalTime"), t("status")];
  const rows = results.map(result => [
    getDifficultyName(result),
    result.hasImplicitKiaiEnd
      ? `<span class="result-warn">≥ ${escapeHtml(formatDuration(result.totalDuration))}</span>`
      : escapeHtml(formatDuration(result.totalDuration)),
    result.hasImplicitKiaiEnd
      ? `<span class="result-warn">${escapeHtml(t("warningImplicitKiaiEnd"))}</span>`
      : '<span class="ok">OK</span>'
  ]);
  const widths = getDetailColumnWidths([headers, ...rows]);
  return formatTextTable([
    ...formatAlignedDetailRows([headers], widths),
    widths.map(width => "-".repeat(width)).join("-+-"),
    ...formatAlignedDetailRows(rows, widths)
  ].join("\n"));
}

function formatKiaiMismatchTable(sections, results, t) {
  const sortedResults = sortResultsForDisplay(results);

  const diffHeaders = sortedResults.map(result => ({
    plain: getDifficultyNameText(result.fileName),
    html: getDifficultyName(result.fileName)
  }));

  const rows = sections.map(section => {
    const values = sortedResults.map(result => {
      const state = section.states.find(s => s.fileName === result.fileName);
      const plain = state?.kiai ? "ON" : "OFF";

      return {
        plain: state?.kiai ? "ON" : "- ",
        html: state?.kiai
          ? "ON"
          : "- "
      };
    });

    const timeText =
      `${formatTimestampLink(section.start)} - ${section.end === null ? "∞" : formatTimestampLink(section.end)}`;

    const plainTimeText =
      `${msToTimestamp(section.start)} - ${section.end === null ? "∞" : msToTimestamp(section.end)}`;

    return {
      timeText,
      plainTimeText,
      values
    };
  });

  const timeWidth = Math.max(
    visibleWidth(t("tableTime")),
    ...rows.map(row => visibleWidth(row.plainTimeText))
  );

  const colWidths = diffHeaders.map((header, index) => {
    let maxWidth = visibleWidth(header.plain);

    for (const row of rows) {
      maxWidth = Math.max(maxWidth, visibleWidth(row.values[index].plain));
    }

    return maxWidth;
  });

  const lines = [];

  lines.push(
    `${padEndVisual(t("tableTime"), timeWidth)} | ` +
    diffHeaders.map((header, index) => {
      const padding = " ".repeat(colWidths[index] - visibleWidth(header.plain));
      return header.html + padding;
    }).join(" | ")
  );

  lines.push(
    `${"-".repeat(timeWidth)}-+-` +
    colWidths.map(width => "-".repeat(width)).join("-+-")
  );

  for (const row of rows) {
    const timePadding =
      " ".repeat(timeWidth - visibleWidth(row.plainTimeText));

    lines.push(
      `${row.timeText}${timePadding} | ` +
      row.values.map((value, index) => {
        const padding = " ".repeat(colWidths[index] - visibleWidth(value.plain));
        return value.html + padding;
      }).join(" | ")
    );
  }

  return formatTextTable(lines.join("\n"));
}
