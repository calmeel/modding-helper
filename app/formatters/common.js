function msToTimestamp(ms, { calculated = false } = {}) {
  const sign = ms < 0 ? "-" : "";
  ms = Math.abs(ms);

  const fraction = formatNumberFraction(ms, { calculated });
  if (Number.isFinite(ms) && !Number.isInteger(ms)) {
    ms = Math.trunc(ms);
  }

  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = ms % 1000;

  return `${sign}${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}:${String(millis).padStart(3, "0")}${fraction}`;
}

// osu! destinations use non-negative integer milliseconds; displayed times keep their sign.
function msToOsuTimestamp(ms) {
  return msToTimestamp(Math.max(0, Math.trunc(ms)));
}

function formatNumberFraction(value, { calculated = false } = {}) {
  if (!Number.isFinite(value) || Number.isInteger(value)) return "";

  // Split decimal text instead of multiplying the fraction, so displaying a
  // calculated value cannot round it across a decimal boundary.
  const [coefficient, exponent = "0"] = String(Math.abs(value)).split("e");
  const [integer, decimals = ""] = coefficient.split(".");
  const digits = integer + decimals;
  const position = integer.length + Number(exponent);
  const decimalText = position < 0
    ? "0".repeat(-position) + digits
    : digits.slice(position);
  return calculated && decimalText.length > 3
    ? `.${decimalText.slice(0, 3)}…`
    : `.${decimalText}`;
}

function formatDuration(ms) {
  return msToTimestamp(ms);
}

function formatSvValue(beatLength) {
  const value = beatLength < 0 ? -100 / beatLength : 1;
  if (!Number.isFinite(value)) return "N/A";
  return (Math.round(value * 1000) / 1000).toString();
}

function getDifficultyNameText(fileNameOrResult) {
  if (fileNameOrResult && typeof fileNameOrResult === "object") {
    if (fileNameOrResult.difficultyName) {
      return `[${fileNameOrResult.difficultyName}]`;
    }

    return getDifficultyNameText(fileNameOrResult.fileName);
  }

  const fileName = fileNameOrResult;
  if (!fileName) return "[Unknown]";

  const registeredDifficultyName = getRegisteredDifficultyName(fileName);
  if (registeredDifficultyName) {
    return `[${registeredDifficultyName}]`;
  }

  const match = fileName.match(/\[(.*)\]\.osu$/i);

  if (match) {
    return `[${match[1]}]`;
  }

  return fileName;
}

function getDifficultyName(fileNameOrResult) {
  return `<span class="diff-name">${escapeHtml(getDifficultyNameText(fileNameOrResult))}</span>`;
}

function getRegisteredDifficultyName(fileName) {
  if (typeof window === "undefined") return null;

  const registry = window.moddingHelperDifficultyNames;
  if (!registry || typeof registry.get !== "function") return null;

  return registry.get(fileName) || null;
}

/** Taiko結果の表示整形関数 */
function formatSortedResults(results, formatter, t) {
  return sortResultsForDisplay(results)
    .map(result => formatter(result, t))
    .join("\n\n");
}

/** 問題なしのDiffは最後にまとめ、詳細はDiffごとに表示する。 */
function formatGroupedNoIssueResults(results, formatter, t, isNoIssue, noIssueKey) {
  const sorted = sortResultsForDisplay(results);
  const cleanResults = sorted.filter(isNoIssue);
  const cleanSet = new Set(cleanResults);
  const blocks = [];

  for (const result of sorted) {
    if (!cleanSet.has(result)) {
      blocks.push(formatter(result, t));
    }
  }

  if (cleanResults.length) blocks.push(formatNoIssueDiffGroup(cleanResults, t, noIssueKey));

  return blocks.join("\n\n");
}

function formatNoIssueDiffGroup(results, t, noIssueKey) {
  return results.map(item => getDifficultyName(item)).join(", ") +
    "\n\n" + escapeHtml(t(noIssueKey));
}

/** メイン画面とプレビューで共有する表示順。公開時は配列の差し替えも通知する。 */
function getDisplayDiffOrder() {
  return typeof window !== "undefined" ? (window.__loadedDiffOrder || []) : [];
}

function publishDisplayDiffOrder(diffOrder) {
  window.__loadedDiffOrder = [...diffOrder];
  window.dispatchEvent(new Event("modding-helper-diff-order-changed"));
}

function compareAutomaticDiffOrder(a, b) {
  const info = result => result.sortInfo ||
    (typeof getSpreadSortInfo === "function" ? getSpreadSortInfo(result) : null);
  const sa = info(a);
  const sb = info(b);
  const score = (sa?.score ?? getTaikoDifficultySortKey(a)) -
    (sb?.score ?? getTaikoDifficultySortKey(b));
  if (score) return score;
  if (sa?.base === 999 && sb?.base === 999) {
    const count = result => Number.isFinite(result.noteCount) ? result.noteCount :
      (typeof result.text === "string" && typeof countCircleNotes === "function" ? countCircleNotes(result.text) : null);
    const ac = count(a);
    const bc = count(b);
    if (ac !== null && bc !== null && ac !== bc) return ac - bc;
  }
  return getDifficultyNameText(a).localeCompare(getDifficultyNameText(b));
}

function sortResultsForDisplay(results, diffOrder = getDisplayDiffOrder()) {
  const rank = new Map(diffOrder.map((fileName, index) => [fileName, index]));
  return [...results].sort((a, b) => {
    const ai = rank.get(a.fileName) ?? Infinity;
    const bi = rank.get(b.fileName) ?? Infinity;
    if (ai !== bi) return ai < bi ? -1 : 1;
    return compareAutomaticDiffOrder(a, b);
  });
}

function getTaikoDifficultySortKey(fileNameOrResult) {
  // スプレッド比較・Electronプレビューと同じ難易度分類を使用する。
  // これにより Overdrive Oni などの修飾語付き Oni も Inner Oni より上に並ぶ。
  if (typeof getSpreadSortInfo === "function") {
    const sortInfo = getSpreadSortInfo(fileNameOrResult);

    if (Number.isFinite(sortInfo?.score)) {
      return sortInfo.score;
    }
  }

  const name = normalizeDifficultyName(getDifficultyNameText(fileNameOrResult));

  // Guest diff: "___'s Oni" → "Oni" を拾う
  if (/\bkantan\b/.test(name)) return 10;
  if (/\bfutsuu\b/.test(name)) return 20;
  if (/\bmuzukashii\b/.test(name)) return 30;

  // Hell Oni は Inner Oni より後ろ
  if (/\bhell\s+oni\b/.test(name)) return 60;

  // Inner / Ura / Extra / Another など + Oni
  if (/\b(inner|ura)\s+oni\b/.test(name)) return 50;

  // 通常 Oni
  if (/\boni\b/.test(name)) return 40;

  // それ以外のカスタム難易度
  return 1000;
}

function normalizeDifficultyName(name) {
  return String(name)
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** HTMLエスケープ関数 */
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const visualWidthSegments = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const japaneseUiFontFamily = 'Consolas, Meiryo, "Yu Gothic UI", "Modding Helper Emoji", monospace';

function usesJapaneseUiFont() {
  return typeof document !== "undefined" && document.documentElement?.lang === "ja";
}

/** Canvasも表示言語に合わせ、サイズ・太さを保ってフォントを切り替える。 */
function getAppCanvasFont(font, family = japaneseUiFontFamily) {
  return usesJapaneseUiFont() ? font.replace(/(px\s+).+$/, `$1${family}`) : font;
}

/** プレビューとスペクトログラムの描画文字は通常のUIと同じ書体を使う。 */
function getAppCanvasUiFont(font) {
  return getAppCanvasFont(font, 'Arial, Meiryo, "Yu Gothic UI", "Hiragino Sans", sans-serif');
}

/** 等幅テキストの列数。結合文字は基底文字に含め、全角文字は2列。 */
function visibleWidth(text) {
  let width = 0;
  for (const { segment } of visualWidthSegments.segment(String(text).normalize("NFC"))) {
    // Emoji sequences (ZWJ, skin tones, flags and keycaps) occupy one wide cell.
    if (/\p{Emoji_Presentation}|\p{Regional_Indicator}|\u20e3/u.test(segment) ||
        (/\p{Extended_Pictographic}/u.test(segment) && segment.includes("\ufe0f"))) {
      width += 2;
      continue;
    }
    for (const ch of segment) {
      if (/[\p{Mark}\p{Default_Ignorable_Code_Point}\p{Control}]/u.test(ch)) continue;
      const code = ch.codePointAt(0);
      const wide =
        (code >= 0x1100 && code <= 0x115f) || code === 0x2329 || code === 0x232a ||
        (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
        (code >= 0xa960 && code <= 0xa97c) || (code >= 0xac00 && code <= 0xd7a3) ||
        (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe10 && code <= 0xfe19) ||
        (code >= 0xfe30 && code <= 0xfe6f) || (code >= 0xff01 && code <= 0xff60) ||
        (code >= 0xffe0 && code <= 0xffe6) || (code >= 0x16fe0 && code <= 0x18dff) ||
        (code >= 0x1aff0 && code <= 0x1b2ff) || (code >= 0x1f200 && code <= 0x1f2ff) ||
        (code >= 0x20000 && code <= 0x3fffd);
      width += wide ? 2 : 1;
    }
  }
  return width;
}

/** 列揃えが必要なテキスト表だけを文字幅補正の対象にする。 */
function formatTextTable(html) {
  return `<span class="text-table">${html}</span>`;
}

/** 表内の文字をConsolasの列幅に揃え、説明文・見出し・リンクは分割しない。 */
function applyMonospaceTextLayout(root) {
  if (!usesJapaneseUiFont() || typeof root?.querySelectorAll !== "function") return;
  const tables = root.matches?.(".text-table") ? [root] : Array.from(root.querySelectorAll(".text-table"));
  for (const table of tables) {
    const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if (/[^\x00-\x7f]/.test(node.data) &&
          !node.parentElement.closest(".text-grid-cell, a, h1, h2, h3, h4, h5, h6, button, select, textarea, script, style")) nodes.push(node);
    }
    for (const textNode of nodes) {
      const fragment = document.createDocumentFragment();
      let plain = "";
      for (const { segment } of visualWidthSegments.segment(textNode.data)) {
        const width = /[^\x00-\x7f]/.test(segment) ? visibleWidth(segment) : 0;
        if (!width) {
          plain += segment;
          continue;
        }
        if (plain) {
          fragment.appendChild(document.createTextNode(plain));
          plain = "";
        }
        const cell = document.createElement("span");
        cell.className = "text-grid-cell";
        cell.style.width = `${width}ch`;
        cell.textContent = segment;
        fragment.appendChild(cell);
      }
      if (plain) fragment.appendChild(document.createTextNode(plain));
      textNode.replaceWith(fragment);
    }
  }
}

function setResultHtml(element, html) {
  element.innerHTML = html;
  applyMonospaceTextLayout(element);
}

function padEndVisual(text, width) {
  const s = String(text);
  return s + " ".repeat(Math.max(0, width - visibleWidth(s)));
}

function padStartVisual(text, width) {
  const s = String(text);
  return " ".repeat(Math.max(0, width - visibleWidth(s))) + s;
}

/** リンク・色付け用HTMLを除いた表示文字列の幅。エスケープ済みの文字は一度だけ復元する。 */
function getDetailCellWidth(html) {
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  const text = String(html).replace(/<[^>]*>/g, "").replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
    (match, entity) => {
      if (entity[0] !== "#") return entities[entity.toLowerCase()];
      const code = entity[1].toLowerCase() === "x"
        ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
  );
  return visibleWidth(text);
}

function getDetailColumnWidths(rows) {
  const widths = [];
  for (const cells of rows) {
    cells.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, getDetailCellWidth(cell));
    });
  }
  return widths;
}

/** セル内の文字・数値・HTMLは保ったまま、区切りの直前に空白を補う。 */
function formatAlignedDetailRows(rows, widths = getDetailColumnWidths(rows)) {
  return rows.map(cells => formatTextTable(cells.map((cell, index) => String(cell) +
    (index < cells.length - 1
      ? " ".repeat(Math.max(0, widths[index] - getDetailCellWidth(cell))) : "")
  ).join(" | ")));
}

function formatWarningCount(count, width, warn) {
  const value = String(count);
  const padding = " ".repeat(Math.max(0, width - visibleWidth(value)));
  const text = escapeHtml(value);
  return padding + (warn && count > 0
    ? `<span class="result-warn">${text}</span>` : text);
}

/** Status列は左揃え。OKだけ灰色、警告・エラーは従来の判定色。 */
function formatStatusCell(value, width = visibleWidth(value), level = null) {
  const text = String(value);
  const className = text === "OK" || text === "-" ? "ok"
    : level === "warn" ? "result-warn" : level === "error" ? "result-error" : "";
  const html = className ? `<span class="${className}">${escapeHtml(text)}</span>` : escapeHtml(text);
  return html + " ".repeat(Math.max(0, width - visibleWidth(text)));
}

/** 値の欠落と計算不能を、列幅の計算にも使えるプレーンテキストで区別する。 */
function formatResultNumber(value, t, format = String, missingKey = "resultDataUnavailable") {
  if (value === null || value === undefined) return t(missingKey);
  if (!Number.isFinite(value)) return t("resultCalculationError");
  const text = format(value);
  return /NaN|Infinity/.test(String(text)) ? t("resultCalculationError") : text;
}

function formatResultCell(value, width, t, level = null, alignRight = false) {
  const text = String(value);
  const invalid = text.includes(t("resultDataUnavailable")) || text.includes(t("resultCalculationError"));
  const className = invalid ? "result-error" : text === "-" || text === "OK" ? "ok"
    : level === "error" ? "result-error" : level === "warn" ? "result-warn" : "";
  const html = className ? `<span class="${className}">${escapeHtml(text)}</span>` : escapeHtml(text);
  const padding = " ".repeat(Math.max(0, width - visibleWidth(text)));
  return alignRight ? padding + html : html + padding;
}

function getResultValueError(values, t) {
  return [t("resultCalculationError"), t("resultDataUnavailable")]
    .find(label => values.some(value => String(value).includes(label))) ?? null;
}

function formatSectionTitle(text) {
  return `<h3 class="result-section-title">${escapeHtml(text)}</h3>`;
}


/** 区切り線 */
function formatSeparator() {
  return '<span class="result-separator-line"></span>';
}

/** 値が同じDiffを表示順のまままとめる。 */
function groupDiffsByValue(results, getValue) {
  const groups = new Map();
  for (const result of results) {
    const value = getValue(result);
    if (!groups.has(value)) groups.set(value, { value, fileNames: [] });
    groups.get(value).fileNames.push(result.fileName);
  }
  return [...groups.values()];
}

// 全Diffに共通する内容にはDiff見出しを付けず、一部だけなら対象を示す。
function formatMetadataDiffHeader(group, results = []) {
  const names = [...new Set(group.fileNames)];
  const allNames = new Set(results.map(result => result.fileName));
  if (allNames.size && names.length === allNames.size && names.every(name => allNames.has(name))) {
    return [];
  }
  return [names.map(name => escapeHtml(getDifficultyNameText(name))).join(", "), ""];
}

// 指摘内容の集約後、同じ対象Diff集合を持つ指摘を一つの見出しにまとめる。
function formatMetadataIssueGroups(groups, results, formatGroup) {
  const byDiffs = new Map();
  const displayOrder = results.map(result => result.fileName);
  for (const group of groups) {
    const names = new Set(group.fileNames);
    const key = JSON.stringify([...names].sort());
    if (!byDiffs.has(key)) {
      byDiffs.set(key, {
        fileNames: [...new Set([...displayOrder, ...names])].filter(name => names.has(name)),
        groups: []
      });
    }
    byDiffs.get(key).groups.push(group);
  }
  // 見出しのない全Diff共通の内容が、一部Diffの見出しに属して見えないよう先に置く。
  const buckets = [...byDiffs.values()].map(bucket => ({
    ...bucket, header: formatMetadataDiffHeader(bucket, results)
  }));
  buckets.sort((a, b) => Number(!!a.header.length) - Number(!!b.header.length));
  return buckets.map(bucket => [
    ...bucket.header,
    bucket.groups.map(formatGroup).join("\n\n")
  ].join("\n")).join("\n\n");
}

function getMetadataFieldLabel(field, fallback = field) {
  const labels = {
    artistunicode: "Artist",
    artist: "Romanised Artist",
    titleunicode: "Title",
    title: "Romanised Title"
  };
  return labels[String(field).toLowerCase()] ?? fallback;
}

function formatMetadataConsistencyGroups(results, fields, t) {
  const findings = [];
  for (const field of fields) {
    const groups = groupDiffsByValue(results, result => result[field.key] ?? "");
    if (groups.length < 2) continue;
    for (const group of groups) {
      const value = group.value
        ? `<code>${escapeHtml(group.value)}</code>`
        : escapeHtml(t("metadataEmptyValue"));
      findings.push({
        fileNames: group.fileNames,
        messages: fields.length > 1 ? [escapeHtml(field.label), value] : [value]
      });
    }
  }
  return formatMetadataIssueGroups(findings, results, group => group.messages.join("\n"));
}

/** タイムスタンプのリンク用 */
function formatTimestampLink(ms, options) {
  const ts = msToTimestamp(ms, options);
  return `<a class="timestamp-link" href="osu://edit/${msToOsuTimestamp(ms)}">${ts}</a>`;
}

// Character-level comparison shared by filenames and metadata suggestions.
function formatTextDiffPair(actualValue, expectedValue, differenceClass = "result-warn") {
  const actualChars = [...String(actualValue ?? "")];
  const expectedChars = [...String(expectedValue ?? "")];
  const actualMatched = new Array(actualChars.length).fill(false);
  const expectedMatched = new Array(expectedChars.length).fill(false);
  const lcs = Array.from(
    { length: actualChars.length + 1 },
    () => new Uint16Array(expectedChars.length + 1)
  );

  for (let i = actualChars.length - 1; i >= 0; i--) {
    for (let j = expectedChars.length - 1; j >= 0; j--) {
      lcs[i][j] = actualChars[i] === expectedChars[j]
        ? lcs[i + 1][j + 1] + 1
        : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  let actualIndex = 0;
  let expectedIndex = 0;

  while (
    actualIndex < actualChars.length &&
    expectedIndex < expectedChars.length
  ) {
    if (actualChars[actualIndex] === expectedChars[expectedIndex]) {
      actualMatched[actualIndex] = true;
      expectedMatched[expectedIndex] = true;
      actualIndex++;
      expectedIndex++;
    } else if (
      lcs[actualIndex + 1][expectedIndex] >=
      lcs[actualIndex][expectedIndex + 1]
    ) {
      actualIndex++;
    } else {
      expectedIndex++;
    }
  }

  return {
    actual: formatTextDiffValue(actualChars, actualMatched, differenceClass),
    expected: formatTextDiffValue(expectedChars, expectedMatched, differenceClass)
  };
}

function formatTextDiffValue(chars, matched, differenceClass) {
  const parts = [];
  let start = 0;

  while (start < chars.length) {
    const isDifferent = !matched[start];
    let end = start + 1;

    while (end < chars.length && !matched[end] === isDifferent) {
      end++;
    }

    const text = escapeHtml(chars.slice(start, end).join(""));
    parts.push(
      isDifferent
        ? `<span class="${escapeHtml(differenceClass)}">${text}</span>`
        : text
    );
    start = end;
  }

  return parts.join("");
}

function formatSampleSetDisplayName(name, value, t) {
  return name === `Unknown(${value})`
    ? t("unknownSampleSet").replace("{value}", String(value)) : name;
}
