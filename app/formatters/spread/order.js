function formatSpreadDiffOrderTable(results, t, diffOrder = null, manualCategories = {}, excludedDiffs = []) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const excluded = new Set(excludedDiffs);
  const sortedResults = getSpreadOrderRows(results, diffOrder, excludedDiffs);
  const activeCount = sortedResults.filter(r => !excluded.has(r.fileName)).length;

  const rows = sortedResults.map((result, index) => {
    const isExcluded = excluded.has(result.fileName);
    const order = isExcluded ? '—' : String(index + 1);
    const diff = getDifficultyNameText(result.fileName);
    const estimated = formatSpreadSortLabel(result.sortInfo, t);
    const category = isExcluded ? 'excluded' : getSpreadEffectiveCategory(result, manualCategories);

    const categoryLabel = getSpreadCategoryOptions(t).find(([value]) => value === category)?.[1] ?? category;
    return { result, order, diff, estimated, category, categoryLabel, index, isExcluded };
  });

  const headers = {
    order: t("spreadOrderNumber"),
    move: t("spreadOrderMove"),
    diff: "Diff",
    category: t("spreadOrderCategory"),
    estimated: t("spreadOrderEstimated")
  };

  const widths = {
    order: Math.max(visibleWidth(headers.order), ...rows.map(r => visibleWidth(r.order))),
    // 操作部品は枠・余白・ドロップダウン矢印の分も列幅に含める。
    move: Math.max(visibleWidth(headers.move), visibleWidth("↑ ↓") + 4),
    diff: Math.max(visibleWidth(headers.diff), ...rows.map(r => visibleWidth(r.diff))),
    category: Math.max(visibleWidth(headers.category), ...rows.map(r => visibleWidth(r.categoryLabel) + 3)),
    estimated: Math.max(visibleWidth(headers.estimated), ...rows.map(r => visibleWidth(r.estimated)))
  };

  const lines = [];

  lines.push(
    `${padStartVisual(headers.order, widths.order)} | ` +
    `${padEndVisual(headers.move, widths.move)} | ` +
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padEndVisual(headers.category, widths.category)} | ` +
    `${padEndVisual(headers.estimated, widths.estimated)}`
  );

  lines.push(
    `${"-".repeat(widths.order)}-+-` +
    `${"-".repeat(widths.move)}-+-` +
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.category)}-+-` +
    `${"-".repeat(widths.estimated)}`
  );

  for (const row of rows) {
    const upDisabled = row.isExcluded || row.index === 0 ? " disabled" : "";
    const downDisabled = row.isExcluded || row.index === activeCount - 1 ? " disabled" : "";

    const moveButtons =
      `<button class="spread-order-button" data-spread-order-action="up" data-file-name="${escapeHtml(row.result.fileName)}"${upDisabled}>↑</button>` +
      `<button class="spread-order-button" data-spread-order-action="down" data-file-name="${escapeHtml(row.result.fileName)}"${downDisabled}>↓</button>`;

    const categorySelect = formatSpreadCategorySelect(row.result.fileName, row.category, t, widths.category);

    const diffText = getDifficultyName(row.result.fileName) +
      " ".repeat(widths.diff - visibleWidth(row.diff));

    lines.push(
      (row.isExcluded ? '<span style="opacity:0.55">' : '') +
      `${padStartVisual(row.order, widths.order)} | ` +
      `<span class="spread-order-move" style="width:${widths.move}ch">${moveButtons}</span> | ` +
      `${diffText} | ` +
      `${categorySelect} | ` +
      `${padEndVisual(row.estimated, widths.estimated)}` + (row.isExcluded ? '</span>' : '')
    );
  }

  return `<pre>${lines.join("\n")}</pre>`;
}

function getSpreadCategoryOptions(t) {
  return [
    ["kantan", "Kantan"],
    ["futsuu", "Futsuu"],
    ["muzukashii", "Muzukashii"],
    ["oni", "Oni"],
    ["innerPlus", "Inner Oni+"],
    ["unknown", t("summaryUnknown")],
    ["excluded", t("spreadExcludeFromAnalysis")]
  ];
}

function formatSpreadCategorySelect(fileName, selectedCategory, t, width) {
  const options = getSpreadCategoryOptions(t);

  const extraClass = selectedCategory === "unknown"
    ? " spread-category-unknown"
    : "";

  const widthStyle = width === undefined ? "" : ` style="width:${width}ch"`;
  return `<select class="spread-category-select${extraClass}" data-file-name="${escapeHtml(fileName)}"${widthStyle}>` +
    options.map(([value, label]) => {
      const selected = value === selectedCategory ? " selected" : "";
      return `<option value="${escapeHtml(value)}"${selected}>${escapeHtml(label)}</option>`;
    }).join("") +
    `</select>`;
}

function formatSpreadSortLabel(sortInfo, t) {
  if (!sortInfo) return t("summaryUnknown");

  const baseNames = {
    "-1": t("summaryBelowKantan"),
    "0": "Kantan",
    "1": "Futsuu",
    "2": "Muzukashii",
    "3": "Oni",
    "4": t("summaryAboveOni"),
    "999": t("summaryUnknown")
  };

  const base = baseNames[String(sortInfo.base)] ?? t("summaryUnknown");

  if (sortInfo.modifier < 0) return `Lite ${base}`;
  if (sortInfo.modifier === 1) return `Inner ${base}`;
  if (sortInfo.modifier === 2) return `Ura ${base}`;
  if (sortInfo.modifier >= 3) return `Above Inner ${base}`;

  return base;
}

function getSpreadOdHpRule(category) {
  switch (category) {
    case "belowKantan":
    case "kantan":
      return { od: "<= 3", hp: ">= 8", odMax: 3, hpMin: 8 };
    case "futsuu":
      return { od: "<= 4", hp: ">= 7", odMax: 4, hpMin: 7 };
    case "muzukashii":
      return { od: "<= 5", hp: ">= 6", odMax: 5, hpMin: 6 };
    case "oni":
      return { od: ">= 5", hp: ">= 5", odMin: 5, hpMin: 5 };
    case "innerPlus":
      return { od: ">= 6", hp: ">= 5", odMin: 6, hpMin: 5 };
    default:
      return null;
  }
}

function getSpreadOdHpLevel(result, manualCategories = {}) {
  const category = getSpreadEffectiveCategory(result, manualCategories);
  const rule = getSpreadOdHpRule(category);

  const od = result.od;
  const hp = result.hp;

  // ① Unknownカテゴリは常にWarning
  if (category === "unknown" || !rule) {
    return "warn";
  }

  // ③ ルール違反のみError
  if (rule.odMax !== undefined && od > rule.odMax) return "warn";
  if (rule.odMin !== undefined && od < rule.odMin) return "warn";
  if (rule.hpMin !== undefined && hp < rule.hpMin) return "warn";

  return "ok";
}

function getSpreadOdLevel(result, manualCategories = {}) {
  const category = getSpreadEffectiveCategory(result, manualCategories);
  const rule = getSpreadOdHpRule(category);

  if (category === "unknown" || !rule) return "warn";

  const od = result.od;
  if (od === null || od === undefined) return "warn";

  if (rule.odMax !== undefined && od > rule.odMax) return "warn";
  if (rule.odMin !== undefined && od < rule.odMin) return "warn";

  return "ok";
}

function getSpreadHpLevel(result, manualCategories = {}) {
  const category = getSpreadEffectiveCategory(result, manualCategories);
  const rule = getSpreadOdHpRule(category);

  if (category === "unknown" || !rule) return "warn";

  const hp = result.hp;
  if (hp === null || hp === undefined) return "warn";

  if (rule.hpMin !== undefined && hp < rule.hpMin) return "warn";

  return "ok";
}

function formatSpreadOdHpRuleText(category, t) {
  const rule = getSpreadOdHpRule(category);

  if (!rule) return t("summaryUnknown");

  return `OD ${rule.od} / HP ${rule.hp}`;
}

function formatSpreadOdHpStatus(level, t) {
  if (level === "warn") return t("summaryWarning");
  if (level === "error") return t("summaryError");
  return "OK";
}

function formatSpreadOdHpTable(results, t, diffOrder = null, manualCategories = {}) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sortedResults = diffOrder
    ? applySpreadDiffOrder(results, diffOrder)
    : sortSpreadResults(results);

  const rows = sortedResults.map((result, index) => {
    const prev = sortedResults[index - 1];

    const diff = getDifficultyNameText(result.fileName);
    const od = formatResultNumber(result.od, t);
    const hp = formatResultNumber(result.hp, t);

    const category = getSpreadEffectiveCategory(result, manualCategories);
    const rule = formatSpreadOdHpRuleText(category, t);

    let odDelta = null;
    let hpDelta = null;

    if (prev) {
      if (prev.od !== null && prev.od !== undefined && result.od !== null && result.od !== undefined) {
        odDelta = result.od - prev.od;
      }

      if (prev.hp !== null && prev.hp !== undefined && result.hp !== null && result.hp !== undefined) {
        hpDelta = result.hp - prev.hp;
      }
    }

    const deltaText = (value, current, previous) => !prev ? "-"
      : current === null || current === undefined || previous === null || previous === undefined
        ? t("resultDataUnavailable") : formatResultNumber(value, t, formatSpreadDelta);
    const odDeltaText = deltaText(odDelta, result.od, prev?.od);
    const hpDeltaText = deltaText(hpDelta, result.hp, prev?.hp);

    const ruleLevel = getSpreadOdHpLevel(result, manualCategories);
    const odLevel = getSpreadOdLevel(result, manualCategories);
    const hpLevel = getSpreadHpLevel(result, manualCategories);

    // ODは上がるのが正常。下がったらWarning（+0 もwarning）
    const odDeltaLevel =
      odDelta !== null && odDelta < 0
        ? "warn"
        : "ok";

    // HPは下がるのが正常。上がったらWarning（+0 はwarningしない）
    const hpDeltaLevel =
      hpDelta !== null && hpDelta !== undefined && hpDelta > 0
        ? "warn"
        : "ok";

    const statusLevel =
      ruleLevel === "warn" || odDeltaLevel === "warn" || hpDeltaLevel === "warn"
        ? "warn"
        : "ok";

    const status = getResultValueError([od, hp, odDeltaText, hpDeltaText], t) ?? formatSpreadOdHpStatus(statusLevel, t);

    return {
      result,
      diff,
      od,
      hp,
      odDelta,
      hpDelta,
      odDeltaText,
      hpDeltaText,
      category,
      rule,
      ruleLevel,
      odLevel,
      hpLevel,
      odDeltaLevel,
      hpDeltaLevel,
      statusLevel,
      status
    };
  });

  const headers = {
    diff: "Diff",
    od: "OD",
    odDelta: "Δ OD",
    hp: "HP",
    hpDelta: "Δ HP",
    rule: t("spreadOdHpGuidelines"),
    status: t("status")
  };

  const widths = {
    diff: Math.max(visibleWidth(headers.diff), ...rows.map(r => visibleWidth(r.diff))),
    od: Math.max(visibleWidth(headers.od), ...rows.map(r => visibleWidth(r.od))),
    odDelta: Math.max(visibleWidth(headers.odDelta), ...rows.map(r => visibleWidth(r.odDeltaText))),
    hp: Math.max(visibleWidth(headers.hp), ...rows.map(r => visibleWidth(r.hp))),
    hpDelta: Math.max(visibleWidth(headers.hpDelta), ...rows.map(r => visibleWidth(r.hpDeltaText))),
    rule: Math.max(visibleWidth(headers.rule), ...rows.map(r => visibleWidth(r.rule))),
    status: Math.max(visibleWidth(headers.status), ...rows.map(r => visibleWidth(r.status)))
  };

  const lines = [];

  // ヘッダー：1回だけ
  lines.push(
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padStartVisual(headers.od, widths.od)} | ` +
    `${padStartVisual(headers.odDelta, widths.odDelta)} | ` +
    `${padStartVisual(headers.hp, widths.hp)} | ` +
    `${padStartVisual(headers.hpDelta, widths.hpDelta)} | ` +
    `${padEndVisual(headers.rule, widths.rule)} | ` +
    `${padEndVisual(headers.status, widths.status)}`
  );

  // 区切り線：1回だけ
  lines.push(
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.od)}-+-` +
    `${"-".repeat(widths.odDelta)}-+-` +
    `${"-".repeat(widths.hp)}-+-` +
    `${"-".repeat(widths.hpDelta)}-+-` +
    `${"-".repeat(widths.rule)}-+-` +
    `${"-".repeat(widths.status)}`
  );

  // データ行：ここだけループ
  for (const row of rows) {
    const diffText = getDifficultyName(row.result.fileName) +
      " ".repeat(widths.diff - visibleWidth(row.diff));

    const odText = formatResultCell(row.od, widths.od, t, row.odLevel, true);
    const odDeltaText = formatResultCell(row.odDeltaText, widths.odDelta, t, row.odDeltaLevel, true);
    const hpText = formatResultCell(row.hp, widths.hp, t, row.hpLevel, true);
    const hpDeltaText = formatResultCell(row.hpDeltaText, widths.hpDelta, t, row.hpDeltaLevel, true);
    const ruleText = padEndVisual(row.rule, widths.rule);
    const statusText = formatResultCell(row.status, widths.status, t, row.statusLevel);

    lines.push(
      `${diffText} | ` +
      `${odText} | ` +
      `${odDeltaText} | ` +
      `${hpText} | ` +
      `${hpDeltaText} | ` +
      `${wrapSpreadLevel(ruleText, row.ruleLevel)} | ` +
      statusText
    );
  }

  lines.push("");
  lines.push(escapeHtml(t("spreadOdHpHpFootnote")));

  return lines.join("\n");
}

function sortSpreadResults(results) {
  return sortResultsForDisplay(results, []);
}

function formatSpreadValue(value, t) {
  return formatResultNumber(value, t);
}

function formatSpreadDelta(delta) {
  if (delta === null || delta === undefined) return "-";

  const rounded = Math.round(delta * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded);
  return rounded >= 0 ? `+${text}` : text;
}

function formatSpreadRatio(ratio, t) {
  if (ratio === null || ratio === undefined) return "-";
  if (!Number.isFinite(ratio)) return t("resultCalculationError");
  return `x${ratio.toFixed(2)}`;
}

function wrapSpreadLevel(text, level) {
  if (level === "error") {
    return `<span class="result-error">${escapeHtml(text)}</span>`;
  }

  if (level === "warn") {
    return `<span class="result-warn">${escapeHtml(text)}</span>`;
  }

  return escapeHtml(text);
}

function formatSpreadNoteCountTable(results, t, diffOrder = null, manualCategories = {}) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sortedResults = diffOrder
    ? applySpreadDiffOrder(results, diffOrder)
    : sortSpreadResults(results);

  const rows = sortedResults.map((result, index) => {
    const prev = sortedResults[index - 1];

    const diff = getDifficultyNameText(result.fileName);
    const notes = result.noteCount ?? 0;

    let delta = null;
    let ratio = null;

    if (prev) {
      const prevNotes = prev.noteCount ?? 0;
      delta = notes - prevNotes;
      ratio = prevNotes > 0 ? notes / prevNotes : null;
    }

    const deltaText = !prev ? "-" : formatResultNumber(delta, t, formatSpreadDelta);
    const ratioText = !prev || (prev.noteCount ?? 0) === 0 ? "-" : formatResultNumber(ratio, t, formatSpreadRatio);
    const level = getSpreadNoteRatioLevel(ratio, prev, result, manualCategories);
    const rule = ratio !== null && ratio !== undefined && Number.isFinite(ratio)
      ? getSpreadNoteRatioRule(prev, result, manualCategories)
      : null;
    const statusText = getResultValueError([deltaText, ratioText], t) ?? formatSpreadNoteStatus(level, rule, t);

    return {
      result,
      diff,
      notes,
      delta,
      ratio,
      deltaText,
      ratioText,
      level,
      rule,
      statusText
    };
  });

  const headers = {
    diff: "Diff",
    notes: t("spreadNotesHeader"),
    delta: t("spreadNotesDeltaHeader"),
    ratio: t("spreadNotesRatioHeader"),
    status: t("status")
  };

  const widths = {
    diff: Math.max(visibleWidth(headers.diff), ...rows.map(r => visibleWidth(r.diff))),
    notes: Math.max(visibleWidth(headers.notes), ...rows.map(r => visibleWidth(String(r.notes)))),
    delta: Math.max(visibleWidth(headers.delta), ...rows.map(r => visibleWidth(r.deltaText))),
    ratio: Math.max(visibleWidth(headers.ratio), ...rows.map(r => visibleWidth(r.ratioText))),
    status: Math.max(visibleWidth(headers.status), ...rows.map(r => visibleWidth(r.statusText)))
  };

  const lines = [];

  lines.push(
    `${padEndVisual(headers.diff, widths.diff)} | ` +
    `${padStartVisual(headers.notes, widths.notes)} | ` +
    `${padStartVisual(headers.delta, widths.delta)} | ` +
    `${padStartVisual(headers.ratio, widths.ratio)} | ` +
    `${padEndVisual(headers.status, widths.status)}`
  );

  lines.push(
    `${"-".repeat(widths.diff)}-+-` +
    `${"-".repeat(widths.notes)}-+-` +
    `${"-".repeat(widths.delta)}-+-` +
    `${"-".repeat(widths.ratio)}-+-` +
    `${"-".repeat(widths.status)}`
  );

  for (const row of rows) {
    const diffText = getDifficultyName(row.result.fileName) +
      " ".repeat(widths.diff - visibleWidth(row.diff));

    const statusText = formatResultCell(row.statusText, widths.status, t, row.level);

    lines.push(
      `${diffText} | ` +
      `${padStartVisual(String(row.notes), widths.notes)} | ` +
      `${formatResultCell(row.deltaText, widths.delta, t, row.level, true)} | ` +
      `${formatResultCell(row.ratioText, widths.ratio, t, row.level, true)} | ` +
      statusText
    );
  }

  return lines.join("\n");
}

function formatSpreadNoteStatus(level, rule = null, t) {
  if (level === "ok") return "OK";
  if (level === "none") return "-";

  const base =
    level === "error" ? t("summaryError") :
    level === "warn" ? t("summaryWarning") :
    t("resultCalculationError");

  if (!rule) return base;

  return `${base} (${t("recommendedRangeLabel")}: x${rule.warnLow.toFixed(2)}–${rule.warnHigh.toFixed(2)})`;
}
