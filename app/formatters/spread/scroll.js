function formatSpreadScrollSpeedResult(
  results,
  t,
  diffOrder = null,
  manualCategories = {},
  gradientMode = "linear",
  ignoreFinishers = false
) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sortedResults = diffOrder
    ? applySpreadDiffOrder(results, diffOrder)
    : sortSpreadResults(results);

  const lines = [];

  lines.push(formatSpreadScrollSpeedSummaryTable(sortedResults, t, manualCategories));

  lines.push(formatSeparator());
  lines.push(formatSpreadRapidScrollChanges(sortedResults, t, manualCategories));
  lines.push(formatSeparator());
  lines.push(formatSpreadScrollSpeedProgressionByEvent(sortedResults, t, manualCategories));

  lines.push(formatSeparator());
  lines.push(formatSpreadScrollChangeConsistency(sortedResults, t, manualCategories));

  if (isSpreadLinearSvFeatureEnabled()) {
    lines.push(formatSeparator());
    lines.push(formatSpreadLinearSvGradients(
      sortedResults,
      t,
      gradientMode,
      ignoreFinishers
    ));
  }

  return lines.join("\n").trimEnd();
}

function formatSpreadScrollSpeedSectionTitle(text) {
  return formatSectionTitle(String(text).replace(/[:\uFF1A]\s*$/, ""));
}

function getSpreadScrollGradientModeFromDom(dom) {
  const select =
    dom?.spreadScrollGradientMode ??
    (typeof dom?.getElementById === "function"
      ? dom.getElementById("spreadScrollGradientMode")
      : null) ??
    (typeof document !== "undefined"
      ? document.getElementById("spreadScrollGradientMode")
      : null);
  return select?.value === "geometric" ? "geometric" : "linear";
}

function getSpreadScrollIgnoreFinishersFromDom(dom) {
  const checkbox =
    dom?.spreadScrollIgnoreFinishers ??
    (typeof dom?.getElementById === "function"
      ? dom.getElementById("spreadScrollIgnoreFinishers")
      : null) ??
    (typeof document !== "undefined"
      ? document.getElementById("spreadScrollIgnoreFinishers")
      : null);
  return checkbox?.checked ?? false;
}

function getSpreadScrollSpeedGradients(
  scrollSpeed,
  gradientMode = "linear",
  ignoreFinishers = false
) {
  if (gradientMode === "geometric") {
    return ignoreFinishers
      ? scrollSpeed?.geometricGradientsWithoutFinishers ?? []
      : scrollSpeed?.geometricGradients ?? [];
  }

  return ignoreFinishers
    ? scrollSpeed?.linearGradientsWithoutFinishers ?? []
    : scrollSpeed?.linearGradients ?? [];
}

function formatSpreadLinearSvGradients(
  results,
  t,
  gradientMode = "linear",
  ignoreFinishers = false
) {
  const lines = [
    formatSpreadScrollSpeedSectionTitle(t("spreadLinearSvGradients")),
    formatSpreadSvGradientOptions(t, gradientMode, ignoreFinishers)
  ];
  let hasAny = false;

  for (const result of results) {
    const gradients = getSpreadScrollSpeedGradients(
      result.scrollSpeed,
      gradientMode,
      ignoreFinishers
    );
    if (!gradients.length) continue;

    hasAny = true;
    lines.push("");
    lines.push(getDifficultyName(result.fileName));
    lines.push(formatSpreadLinearSvGradientTable(gradients, t));
  }

  if (!hasAny) {
    lines.push("");
    lines.push(t("spreadNoLinearSvGradients"));
  }

  return lines.join("\n");
}

function formatSpreadSvGradientOptions(
  t,
  gradientMode = "linear",
  ignoreFinishers = false
) {
  const isGeometric = gradientMode === "geometric";
  return (
    `<div class="result-option-group spread-scroll-gradient-options">` +
    `<label>` +
    `<span>${escapeHtml(t("spreadScrollGradientMode"))}</span>` +
    `<select id="spreadScrollGradientMode">` +
    `<option value="linear"${isGeometric ? "" : " selected"}>` +
    `${escapeHtml(t("spreadScrollGradientModeLinear"))}` +
    `</option>` +
    `<option value="geometric"${isGeometric ? " selected" : ""}>` +
    `${escapeHtml(t("spreadScrollGradientModeGeometric"))}` +
    `</option>` +
    `</select>` +
    `</label>` +
    `<label>` +
    `<input type="checkbox" id="spreadScrollIgnoreFinishers"` +
    `${ignoreFinishers ? " checked" : ""}>` +
    `<span>${escapeHtml(t("spreadScrollIgnoreFinishers"))}</span>` +
    `</label>` +
    `</div>`
  );
}

function formatSpreadLinearSvGradientTable(gradients, t) {
  const outlierWidths = getDetailColumnWidths(gradients
    .flatMap(gradient => gradient.status === "warn" ? gradient.outliers : [])
    .map(outlier => getSpreadLinearSvOutlierCells(outlier, t)));
  const rows = gradients.map(gradient => ({
    gradient,
    time:
      `${formatTimestampLink(gradient.startTime)} - ` +
      `${formatTimestampLink(gradient.endTime)}`,
    timeText:
      `${msToTimestamp(gradient.startTime)} - ` +
      `${msToTimestamp(gradient.endTime)}`,
    sv:
      `x${formatSpreadGradientSv(gradient.startSv, t)} -> ` +
      `x${formatSpreadGradientSv(gradient.endSv, t)}`,
    type: getSpreadSvGradientTypeLabel(gradient, t),
    status: getResultValueError([
      formatSpreadGradientSv(gradient.startSv, t), formatSpreadGradientSv(gradient.endSv, t)
    ], t) ?? (gradient.status === "warn"
        ? t("summaryWarning")
        : "OK")
  }));

  const headers = {
    time: t("spreadLinearSvTime"),
    sv: "SV",
    type: t("spreadLinearSvKind"),
    status: t("status")
  };
  const widths = {
    time: Math.max(
      visibleWidth(headers.time),
      ...rows.map(row => visibleWidth(row.timeText))
    ),
    sv: Math.max(
      visibleWidth(headers.sv),
      ...rows.map(row => visibleWidth(row.sv))
    ),
    type: Math.max(
      visibleWidth(headers.type),
      ...rows.map(row => visibleWidth(row.type))
    ),
    status: Math.max(
      visibleWidth(headers.status),
      ...rows.map(row => visibleWidth(row.status))
    )
  };
  const lines = [
    `${padEndVisual(headers.time, widths.time)} | ` +
    `${padEndVisual(headers.sv, widths.sv)} | ` +
    `${padEndVisual(headers.type, widths.type)} | ` +
    `${padEndVisual(headers.status, widths.status)}`,
    `${"-".repeat(widths.time)}-+-` +
    `${"-".repeat(widths.sv)}-+-` +
    `${"-".repeat(widths.type)}-+-` +
    `${"-".repeat(widths.status)}`
  ];

  for (const row of rows) {
    const status = formatResultCell(row.status, widths.status, t, row.gradient.status);

    lines.push(
      `${row.time}${" ".repeat(widths.time - visibleWidth(row.timeText))} | ` +
      `${formatResultCell(row.sv, widths.sv, t)} | ` +
      `${padEndVisual(row.type, widths.type)} | ` +
      status
    );

    if (row.gradient.status === "warn") {
      for (const outlier of row.gradient.outliers) {
        lines.push(formatSpreadLinearSvOutlierLine(outlier, t, outlierWidths));
      }
    }
  }

  return formatTextTable(lines.join("\n"));
}

function getSpreadSvGradientTypeLabel(gradient, t) {
  return gradient.type === "geometric"
    ? t("spreadGeometricSvType")
    : t("spreadLinearSvType");
}

function formatSpreadLinearSvOutlierLine(outlier, t, widths) {
  return formatAlignedDetailRows([getSpreadLinearSvOutlierCells(outlier, t)], widths)[0];
}

function getSpreadLinearSvOutlierCells(outlier, t) {
  const errorText =
    `${outlier.error >= 0 ? "+" : ""}${formatSpreadGradientSv(outlier.error, t)}`;

  return [
    `  <span class="result-warn">` +
    `${formatTimestampLink(outlier.time)}`,
    formatResultCell(`${t("spreadBrokenSvCurrent")}: x${formatSpreadGradientSv(outlier.actualSv, t)}`, 0, t),
    formatResultCell(`${t("spreadBrokenSvExpected")}: x${formatSpreadGradientSv(outlier.expectedSv, t)}`, 0, t),
    formatResultCell(`${t("spreadBrokenSvError")}: ${errorText}`, 0, t) +
    `</span>`
  ];
}

function formatSpreadGradientSv(value, t) {
  return formatResultNumber(value, t, number => number.toFixed(3), "resultCalculationError");
}

function formatSpreadScrollSpeedSummaryTable(results, t, manualCategories = {}) {
  const rows = results.map(result => {
    const summary = result.scrollSpeed?.summary;
    const category = getSpreadEffectiveCategory(result, manualCategories);

    const tooFastLevel = getSpreadTooFastScrollLevel(result.scrollSpeed, category);
    const limitValue = getSpreadTooFastScrollRule(category);

    const unavailableKey = result.scrollSpeed?.summaryUnavailableReason === "timingUnavailable"
      ? "resultCalculationError" : "resultDataUnavailable";
    const summaryNumber = (value, format) => formatResultNumber(value, t, format, unavailableKey);
    const speedWithUnit = value => `${Math.round(value)} px/s`;
    const min = summaryNumber(summary?.minSpeed, speedWithUnit);
    const max = summaryNumber(summary?.maxSpeed, speedWithUnit);
    const p90 = summaryNumber(summary?.percentile90Speed, speedWithUnit);
    const delta = summaryNumber(summary?.deltaSpeed, speedWithUnit);
    const ratio = summaryNumber(summary?.ratio, formatSpreadRatio);
    const sv = summary
      ? `${summaryNumber(summary.minSv, formatSpreadSv)} - ${summaryNumber(summary.maxSv, formatSpreadSv)}`
      : t(unavailableKey);
    const sm = formatResultNumber(result.scrollSpeed?.sliderMultiplier ?? result.sliderMultiplier, t);

    return {
      result,
      diff: getDifficultyNameText(result.fileName),
      category,
      categoryLabel: category,
      min, max, p90,
      limitValue,
      tooFastLevel,
      status: getResultValueError([min, max, p90, delta, ratio, sv, sm], t)
        ?? (tooFastLevel === "warn" ? t("summaryWarning") : "OK"),
      delta, ratio, sv, sm
    };
  });

  const headers = {
    diff: "Diff",
    min: t("spreadScrollSummaryMin"),
    max: t("spreadScrollSummaryMax"),
    delta: t("spreadScrollSummaryDelta"),
    ratio: t("spreadScrollSummaryRatio"),
    p90: t("spreadScrollSummaryP90"),
    sv: t("spreadScrollSummarySv"),
    sm: "SliderMultiplier",
    status: t("status")
  };

  const widths = {
    diff: Math.max(visibleWidth(headers.diff), ...rows.map(r => visibleWidth(r.diff))),
    min: Math.max(visibleWidth(headers.min), ...rows.map(r => visibleWidth(r.min))),
    max: Math.max(visibleWidth(headers.max), ...rows.map(r => visibleWidth(r.max))),
    p90: Math.max(visibleWidth(headers.p90), ...rows.map(r => visibleWidth(r.p90))),
    delta: Math.max(visibleWidth(headers.delta), ...rows.map(r => visibleWidth(r.delta))),
    ratio: Math.max(visibleWidth(headers.ratio), ...rows.map(r => visibleWidth(r.ratio))),
    sv: Math.max(visibleWidth(headers.sv), ...rows.map(r => visibleWidth(r.sv))),
    sm: Math.max(visibleWidth(headers.sm), ...rows.map(r => visibleWidth(String(r.sm)))),
    status: Math.max(visibleWidth(headers.status), ...rows.map(r => visibleWidth(r.status)))
  };

  const lines = [];

  lines.push(
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padStartVisual(headers.min, widths.min)} | ` +
    `${padStartVisual(headers.max, widths.max)} | ` +
    `${padStartVisual(headers.delta, widths.delta)} | ` +
    `${padStartVisual(headers.ratio, widths.ratio)} | ` +
    `${padStartVisual(headers.p90, widths.p90)} | ` +
    `${padEndVisual(headers.sv, widths.sv)} | ` +
    `${padStartVisual(headers.sm, widths.sm)} | ` +
    `${padEndVisual(headers.status, widths.status)}`
  );

  lines.push(
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.min)}-+-` +
    `${"-".repeat(widths.max)}-+-` +
    `${"-".repeat(widths.delta)}-+-` +
    `${"-".repeat(widths.ratio)}-+-` +
    `${"-".repeat(widths.p90)}-+-` +
    `${"-".repeat(widths.sv)}-+-` +
    `${"-".repeat(widths.sm)}-+-` +
    `${"-".repeat(widths.status)}`
  );

  for (const row of rows) {
    const isWarn = row.tooFastLevel === "warn";

    lines.push(
      `${getDifficultyName(row.result.fileName)}${" ".repeat(widths.diff - visibleWidth(row.diff))} | ` +
      `${formatResultCell(row.min, widths.min, t, null, true)} | ` +
      `${formatResultCell(row.max, widths.max, t, null, true)} | ` +
      `${formatResultCell(row.delta, widths.delta, t, null, true)} | ` +
      `${formatResultCell(row.ratio, widths.ratio, t, null, true)} | ` +
      `${formatResultCell(row.p90, widths.p90, t, isWarn ? "warn" : null, true)} | ` +
      `${formatResultCell(row.sv, widths.sv, t)} | ` +
      `${formatResultCell(row.sm, widths.sm, t, null, true)} | ` +
      formatResultCell(row.status, widths.status, t, isWarn ? "warn" : null)
    );
  }

  const table = formatTextTable(lines.join("\n"));
  const notes = ["", escapeHtml(t("spreadScrollSummaryP90Help"))];

  const tooFastRows = rows.filter(row => row.tooFastLevel === "warn");

  if (tooFastRows.length) {
    notes.push(formatSeparator());
    notes.push(formatSpreadScrollSpeedSectionTitle(t("spreadScrollSummaryTooFast")));

    for (const row of tooFastRows) {
      notes.push(
        `<span class="result-warn">` +
        `${getDifficultyName(row.result.fileName)}: ` +
        escapeHtml(t("spreadScrollSummaryTooFastDetail")
          .replace("{category}", row.categoryLabel)
          .replace("{limit}", formatSpreadScrollSpeed(row.limitValue, t))) +
        `</span>`
      );
    }
  }

  return [table, ...notes].join("\n");
}

function formatSpreadRapidScrollChanges(results, t, manualCategories = {}) {
  const lines = [];

  lines.push(formatSpreadScrollSpeedSectionTitle(t("spreadRapidScrollChanges")));

  let hasAny = false;

  for (const result of results) {
    const category = getSpreadEffectiveCategory(result, manualCategories);
    const rapidChanges = result.scrollSpeed?.rapidChanges ?? [];

    const warned = rapidChanges.filter(change =>
      getSpreadRapidScrollLevel(change, category) === "warn"
    );

    if (!warned.length) continue;

    hasAny = true;

    lines.push("");
    lines.push(getDifficultyName(result.fileName));

    const detailRows = warned.map(change => {
      const speedText =
        `${formatSpreadScrollSpeed(change.beforeSpeed, t)} -> ${formatSpreadScrollSpeed(change.afterSpeed, t)}`;

      const deltaText =
        `${change.delta >= 0 ? "+" : ""}${formatSpreadScrollSpeed(change.delta, t)}`;

      const ratioText =
        formatSpreadRatio(change.ratio, t);

      return [
        `<span class="result-warn">${formatTimestampLink(change.fromTime)} -> ${formatTimestampLink(change.toTime)}`,
        formatResultCell(`${speedText} px/s`, 0, t), formatResultCell(`${t("spreadScrollDelta")} ${deltaText} px/s`, 0, t),
        formatResultCell(ratioText, 0, t), `${change.gapMs} ms</span>`
      ];
    });
    lines.push(...formatAlignedDetailRows(detailRows));
  }

  if (!hasAny) {
    lines.push("");
    lines.push(t("spreadNoRapidScrollChanges"));
  }

  return lines.join("\n");
}

/** スクロール Progression */
function formatSpreadScrollSpeed(value, t) {
  return formatResultNumber(value, t, number => String(Math.round(number)), "resultCalculationError");
}

function formatSpreadScrollSpeedWithUnit(value, t, signed = false) {
  return formatResultNumber(value, t,
    number => `${signed && number >= 0 ? "+" : ""}${Math.round(number)} px/s`,
    "resultCalculationError");
}

function formatSpreadSv(value, t) {
  return formatResultNumber(value, t, number => `x${number.toFixed(2)}`, "resultCalculationError");
}

/** スクロール変化量 */
function formatSpreadScrollChangeConsistency(results, t, manualCategories = {}) {
  const analysis = analyzeSpreadScrollChangeConsistency(results, manualCategories);

  const lines = [];

  lines.push(formatSpreadScrollSpeedSectionTitle(t("spreadScrollChangeConsistency")));

  if (!analysis.issueGroups.length) {
    lines.push("");
    lines.push(t("spreadNoScrollChangeConsistencyIssues"));
    return lines.join("\n");
  }

  for (const group of analysis.issueGroups) {
    lines.push("");
    lines.push(`${formatTimestampLink(group.time)}`);

    lines.push(formatSpreadScrollChangeConsistencyTable(group, results, t));

    lines.push("");
    lines.push(t("spreadScrollChangeConsistencyReview"));

    for (const issue of group.issues) {
      if (issue.type === "strongerLowerDiff") {
        lines.push(
          `<span class="result-warn">` +
          `${getDifficultyName(issue.lower.fileName)} ${t("spreadHasStrongerScrollChangeThan")} ${getDifficultyName(issue.higher.fileName)} ` +
          `(|Δ| ${formatSpreadScrollSpeed(issue.lower.event.absDelta, t)} > ${formatSpreadScrollSpeed(issue.higher.event.absDelta, t)})` +
          `</span>`
        );
      }

      if (issue.type === "directionMismatch") {
        lines.push(
          `<span class="result-warn">` +
          `${getDifficultyName(issue.lower.fileName)} / ${getDifficultyName(issue.higher.fileName)} ${t("spreadScrollDirectionMismatch")}` +
          `</span>`
        );
      }
    }
  }

  return lines.join("\n");
}

/** スクロール速度 Progression */
function formatSpreadScrollSpeedProgressionByEvent(results, t, manualCategories = {}) {
  const analysis = analyzeSpreadScrollSpeedProgressionByEvent(results, manualCategories);

  const lines = [];

  lines.push(formatSpreadScrollSpeedSectionTitle(t("spreadScrollSpeedProgression")));

  if (!analysis.issueGroups.length) {
    lines.push("");
    lines.push(t("spreadNoScrollSpeedProgressionIssues"));
    return lines.join("\n");
  }

  for (const group of analysis.issueGroups) {
    lines.push("");
    lines.push(`${formatTimestampLink(group.time)}`);

    lines.push(formatSpreadScrollSpeedProgressionEventTable(group, results, t));

    lines.push("");
    lines.push(t("spreadScrollSpeedProgressionReview"));

    for (const issue of group.issues) {
      lines.push(
        `<span class="result-warn">` +
        `${getDifficultyName(issue.prev.fileName)} -> ${getDifficultyName(issue.cur.fileName)}: ` +
        `${formatSpreadScrollSpeed(issue.prev.event.afterSpeed, t)} -> ${formatSpreadScrollSpeed(issue.cur.event.afterSpeed, t)} px/s ` +
        `(${issue.prevDirection} -> ${issue.curDirection})` +
        `</span>`
      );
    }
  }

  return lines.join("\n");
}

function formatSpreadScrollSpeedProgressionEventTable(group, results, t) {
  const byFileName = new Map(
    group.items.map(item => [item.fileName, item.event])
  );

  const rows = results.map(result => {
    const event = byFileName.get(result.fileName);

    return {
      fileName: result.fileName,
      diff: getDifficultyNameText(result.fileName),
      event
    };
  });

  const headers = {
    diff: "Diff",
    before: t("spreadScrollBefore"),
    after: t("spreadScrollAfter"),
    delta: t("spreadScrollDelta"),
    interval: t("spreadScrollNoteInterval")
  };

  const rowTexts = rows.map(row => {
    if (!row.event) {
      return {
        ...row,
        before: "-",
        after: "-",
        delta: "-",
        interval: "-"
      };
    }

    return {
      ...row,
      before: formatSpreadScrollSpeedWithUnit(row.event.beforeSpeed, t),
      after: formatSpreadScrollSpeedWithUnit(row.event.afterSpeed, t),
      delta: formatSpreadScrollSpeedWithUnit(row.event.delta, t, true),
      interval: formatResultNumber(row.event.gapMs, t, value => `${value} ms`)
    };
  });

  const widths = {
    diff: Math.max(visibleWidth(headers.diff), ...rowTexts.map(row => visibleWidth(row.diff))),
    before: Math.max(visibleWidth(headers.before), ...rowTexts.map(row => visibleWidth(row.before))),
    after: Math.max(visibleWidth(headers.after), ...rowTexts.map(row => visibleWidth(row.after))),
    delta: Math.max(visibleWidth(headers.delta), ...rowTexts.map(row => visibleWidth(row.delta))),
    interval: Math.max(visibleWidth(headers.interval), ...rowTexts.map(row => visibleWidth(row.interval)))
  };

  const lines = [];

  lines.push(
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padStartVisual(headers.before, widths.before)} | ` +
    `${padStartVisual(headers.after, widths.after)} | ` +
    `${padStartVisual(headers.delta, widths.delta)} | ` +
    `${padStartVisual(headers.interval, widths.interval)}`
  );

  lines.push(
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.before)}-+-` +
    `${"-".repeat(widths.after)}-+-` +
    `${"-".repeat(widths.delta)}-+-` +
    `${"-".repeat(widths.interval)}`
  );

  for (const row of rowTexts) {
    const diffText =
      getDifficultyName(row.fileName) +
      " ".repeat(widths.diff - visibleWidth(row.diff));

    lines.push(
      `${diffText} | ` +
      `${formatSpreadScrollEventCell(row.before, widths.before, true, t)} | ` +
      `${formatSpreadScrollEventCell(row.after, widths.after, true, t)} | ` +
      `${formatSpreadScrollEventCell(row.delta, widths.delta, true, t)} | ` +
      `${formatSpreadScrollEventCell(row.interval, widths.interval, true, t)}`
    );
  }

  return formatTextTable(lines.join("\n"));
}

function formatSpreadScrollChangeConsistencyTable(group, results, t) {
  const byFileName = new Map(
    group.items.map(item => [item.fileName, item.event])
  );

  const rows = results.map(result => {
    const event = byFileName.get(result.fileName);

    return {
      fileName: result.fileName,
      diff: getDifficultyNameText(result.fileName),
      event
    };
  });

  const headers = {
    diff: "Diff",
    delta: t("spreadScrollDelta"),
    speed: t("spreadScrollSpeedChange"),
    interval: t("spreadScrollNoteInterval")
  };

  const rowTexts = rows.map(row => {
    if (!row.event) {
      return {
        ...row,
        delta: "-",
        speed: "-",
        interval: "-"
      };
    }

    return {
      ...row,
      delta: formatSpreadScrollSpeedWithUnit(row.event.delta, t, true),
      speed:
        `${formatSpreadScrollSpeedWithUnit(row.event.beforeSpeed, t)} → ` +
        `${formatSpreadScrollSpeedWithUnit(row.event.afterSpeed, t)} ` +
        `(${formatSpreadRatio(row.event.ratio, t)})`,
      interval: formatResultNumber(row.event.gapMs, t, value => `${value} ms`)
    };
  });

  const widths = {
    diff: Math.max(visibleWidth(headers.diff), ...rowTexts.map(r => visibleWidth(r.diff))),
    delta: Math.max(visibleWidth(headers.delta), ...rowTexts.map(r => visibleWidth(r.delta))),
    speed: Math.max(visibleWidth(headers.speed), ...rowTexts.map(r => visibleWidth(r.speed))),
    interval: Math.max(visibleWidth(headers.interval), ...rowTexts.map(r => visibleWidth(r.interval)))
  };

  const lines = [];

  lines.push(
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padStartVisual(headers.delta, widths.delta)} | ` +
    `${padStartVisual(headers.speed, widths.speed)} | ` +
    `${padStartVisual(headers.interval, widths.interval)}`
  );

  lines.push(
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.delta)}-+-` +
    `${"-".repeat(widths.speed)}-+-` +
    `${"-".repeat(widths.interval)}`
  );

  for (const row of rowTexts) {
    lines.push(
      `${getDifficultyName(row.fileName)}${" ".repeat(widths.diff - visibleWidth(row.diff))} | ` +
      `${formatSpreadScrollEventCell(row.delta, widths.delta, true, t)} | ` +
      `${formatSpreadScrollEventCell(row.speed, widths.speed, true, t)} | ` +
      `${formatSpreadScrollEventCell(row.interval, widths.interval, true, t)}`
    );
  }

  return formatTextTable(lines.join("\n"));
}

/** イベントなしのハイフンだけを灰色にし、空白・区切り文字には着色しない。 */
function formatSpreadScrollEventCell(value, width, alignRight = true, t) {
  return formatResultCell(value, width, t, null, alignRight);
}

/** ノーツ密度 */
