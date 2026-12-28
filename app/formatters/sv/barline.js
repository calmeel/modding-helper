/** Barline系の表示関数 */
function formatMultipleBarlineResults(results, t) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  return formatBarlineResultGroup(sortResultsForDisplay(results), t);
}

function formatBarlineResultGroup(results, t) {
  const lines = [];

  lines.push(formatSectionTitle(t("barlineDoubleBarline")));
  if (results.some(result => result.doubleBarlines.some(item =>
    item.clients?.length === 1 && !item.occursInBothClients
  ))) {
    lines.push(`<span class="result-note">${escapeHtml(t("barlineSingleClientNotice"))}</span>`);
    lines.push("");
  }

  lines.push(formatGroupedNoIssueResults(results,
    result => [getDifficultyName(result.fileName),
      ...formatBarlineDoubleBarlineLines(result, t)].join("\n"), t,
    result => !result.doubleBarlines.length, "barlineNoDoubleBarline"));
  lines.push("");

  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("barlineNegativeStartBug")));

  lines.push(formatGroupedNoIssueResults(results,
    result => [getDifficultyName(result.fileName),
      ...formatBarlineNegativeStartWarningLines(result, t)].join("\n"), t,
    result => !result.negativeStartBarlineWarnings?.length,
    "barlineNoNegativeStartBug"));
  lines.push("");

  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("barlineNoteBarlineSeparation")));

  lines.push(formatGroupedNoIssueResults(results,
    result => [getDifficultyName(result.fileName),
      ...formatBarlineNoteBarlineSeparationLines(result, t)].join("\n"), t,
    result => !result.detachedBarlines?.length &&
      !result.intentionalDetachedBarlines?.length,
    "barlineNoNoteBarlineSeparation"));

  return lines.join("\n").trimEnd();
}

function formatBarlineDoubleBarlineLines(result, t) {
  if (!result.doubleBarlines.length) {
    return [t("barlineNoDoubleBarline")];
  }

  return formatAlignedDetailRows(result.doubleBarlines.map(item => {
    const isBothClients =
      item.clients?.includes("stable") &&
      item.clients?.includes("lazer");
    const isSameTime =
      Math.abs(item.redLineTime - item.barlineTime) <=
      BARLINE_ISSUE_TIME_EPSILON;
    const count = Math.max(
      2,
      ...Object.values(item.clientCounts ?? {})
    );
    let message = isSameTime
      ? t("barlineSameTimeMultiple")
          .replace("{count}", String(count))
      : t("barlineCloseMultiple")
          .replace(
            "{gap}",
            formatBarlinePreciseNumber(
              Math.abs(item.redLineTime - item.barlineTime), t
            )
          );
    if (item.barlineTime === item.redLineTime) {
      message = t("barlineExactOverlapMessage").replace("{message}", message.replace(/[。.]$/, ""));
    }
    const detailedMessage = item.reason === "stable-initial-overshoot"
      ? t("barlineNegativeStartDoubleMessage").replace("{message}", message.replace(/[。.]$/, ""))
      : message;
    const timestamps = isSameTime
      ? formatBarlineTimestampLink(item.barlineTime, t)
      : `${formatBarlineTimestampLink(item.barlineTime, t)} -> ` +
        `${formatBarlineTimestampLink(item.redLineTime, t)}`;
    const classAttribute = isBothClients || item.level === "error"
      ? ` class="result-error"`
      : item.level === "warn" ? ` class="result-warn"` : "";

    const cells = [
      `<span${classAttribute}>${formatBarlineClientScope(item, t)}${timestamps}`,
      formatResultCell(detailedMessage, 0, t)
    ];
    if (item.reason === "omit-boundary") {
      cells.push(
        `${escapeHtml(t("barlineFirstBarline"))}: ${formatBarlineSpeed(item.firstBarlineSpeed, t)} px/s`,
        `${escapeHtml(t("barlineSecondBarline"))}: ${formatBarlineSpeed(item.secondBarlineSpeed, t)} px/s`,
        `${escapeHtml(t("barlineDoubleDelta"))}: ${item.delta > 0 ? "+" : ""}${formatBarlineSpeed(item.delta, t)} px/s`
      );
    }
    cells[cells.length - 1] += "</span>";
    return cells;
  }));
}

function formatBarlineNegativeStartWarningLines(result, t) {
  if (!result.negativeStartBarlineWarnings?.length) {
    return [t("barlineNoNegativeStartBug")];
  }

  return formatAlignedDetailRows(result.negativeStartBarlineWarnings.map(item => [
    `<span class="result-warn">${formatBarlineClientScope(item, t)}` +
      formatBarlineTimestampLink(item.nextRedLineTime, t),
    `${escapeHtml(t(item.stableLazerMessageKey))}</span>`
  ]));
}

function formatBarlineNoteBarlineSeparationLines(result, t) {
  const items = [
    ...(result.detachedBarlines ?? []),
    ...(result.intentionalDetachedBarlines ?? [])
  ].sort((a, b) =>
    a.barlineTime - b.barlineTime ||
    a.noteTime - b.noteTime
  );

  if (!items.length) {
    return [t("barlineNoNoteBarlineSeparation")];
  }

  return formatAlignedDetailRows(items.map(item => getBarlineDetachedBarlineCells(item, t)));
}

function formatBarlineDetachedBarlineLine(item, t) {
  return getBarlineDetachedBarlineCells(item, t).join(" | ");
}

function getBarlineDetachedBarlineCells(item, t) {
  const deltaSign = item.delta > 0 ? "+" : "";
  const objectLabel = item.objectType === "slider"
    ? t("offsetObjectSlider")
    : item.objectType === "spinner"
      ? t("offsetObjectSpinner")
      : t("barlineNote");
  return [
    `<span class="result-warn">` +
    `${formatBarlineClientScope(item, t)}` +
    `${formatBarlineTimestampLink(item.barlineTime, t)} ` +
    `${escapeHtml(t("barlineGeneratedBarline"))}: ${formatBarlineSpeed(item.barlineSpeed, t)} px/s`,
    `${formatTimestampLink(item.noteTime)} ` +
    `${escapeHtml(objectLabel)}: ${formatBarlineSpeed(item.noteSpeed, t)} px/s`,
    `${escapeHtml(t("barlineDelta"))}: ${deltaSign}${formatBarlineSpeed(item.delta, t)} px/s` +
    `</span>`
  ];
}

function formatBarlineSpeed(value, t) {
  return formatResultCell(formatResultNumber(value, t,
    number => (Math.round(number * 100) / 100).toString(), "resultCalculationError"), 0, t);
}

function formatBarlineClientScope(item, t) {
  const clients = item?.clients ?? [];
  if (!clients.length) return "";

  const labels = clients.map(client =>
    client === "stable" ? "osu!stable" : "osu!lazer"
  );

  if (labels.length === 1) {
    return `[${labels[0]}]${clients[0] === "lazer" ? "  " : " "}`;
  }

  return `[${labels.join(", ")}] `;
}

function formatBarlineTimestampLink(time, t) {
  if (!Number.isFinite(time)) return formatResultCell(t("resultCalculationError"), 0, t);

  const integerTime = Math.trunc(time);
  // Keep negative positions visible instead of clamping them to zero in the shared link formatter.
  const link = time < 0
    ? `-${msToTimestamp(Math.abs(integerTime))}`
    : formatTimestampLink(integerTime);
  const fraction = time - integerTime;

  if (Math.abs(fraction) <= BARLINE_ISSUE_TIME_EPSILON) {
    return link;
  }

  const [milliseconds, decimals] = Math.abs(time).toFixed(3).split(".");
  const timestamp = `${time < 0 ? "-" : ""}${msToTimestamp(Number(milliseconds))}.${decimals}`;
  return time < 0 ? timestamp
    : `<a class="timestamp-link" href="osu://edit/${msToTimestamp(integerTime)}">${timestamp}</a>`;
}

function formatBarlinePreciseNumber(value, t) {
  return formatResultNumber(value, t, number => (Math.round(number * 1000) / 1000).toString(), "resultCalculationError");
}
