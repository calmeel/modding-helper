function formatMultipleTagResults(results, t) {
  if (!results.length) {
    return t("noOsuFiles");
  }

  const sortedResults = sortResultsForDisplay(results);
  const compared = compareTagsAcrossDiffs(sortedResults);

  const lines = [];

  lines.push(formatTagTokenView(sortedResults, t));
  lines.push("");
  lines.push(formatSeparator());

  lines.push(formatSectionTitle(t("tagConsistencyCheck")));
  lines.push("");

  if (sortedResults.length > 1 && compared.base) {
    lines.push(`(${t("baseDiff")}: ${getDifficultyName(compared.base.fileName)})`);
    lines.push("");
  }

  if (sortedResults.length === 1) {
    lines.push(t("diffConsistencySingle"));
  } else if (!compared.hasMismatch) {
    lines.push(t("tagNoMismatch"));
  } else {
    lines.push(`<span class="result-error">${escapeHtml(t("tagMismatchFound"))}</span>`);
    lines.push("");

    for (const mismatch of compared.mismatches) {
      lines.push(getDifficultyName(mismatch.fileName));
      lines.push("");

      lines.push(...formatTagComparisonDetails(mismatch, t));

      if (mismatch.removed.length) {
        lines.push(`<span class="result-error">${escapeHtml(t("tagRemoved"))}:</span> ${mismatch.removed.map(tag => `<code>${escapeHtml(tag)}</code>`).join(" ")}`);
      }

      if (mismatch.added.length) {
        lines.push(`<span class="result-error">${escapeHtml(t("tagAdded"))}:</span> ${mismatch.added.map(tag => `<code>${escapeHtml(tag)}</code>`).join(" ")}`);
      }

      lines.push("");
    }
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("tagSpacingCheck")));
  lines.push("");

  const spacingGroups = groupTagSpacingResults(sortedResults);

  if (!spacingGroups.length) {
    lines.push(t("noTagIssues"));
  } else {
    lines.push(
      spacingGroups
        .map(group => formatTagSpacingGroupResult(group, t))
        .join("\n\n")
    );
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("tagDuplicateCheck")));
  lines.push("");

  const duplicateGroups = groupTagIssueResults(sortedResults, "duplicateTags", item => ({
    variants: [...new Set(item.variants ?? [item.tag])].sort(),
    count: item.count
  }));

  if (!duplicateGroups.length) {
    lines.push(t("noDuplicateTags"));
  } else {
    lines.push(
      duplicateGroups
        .map(group => formatTagDuplicateResult(group.representative, t, group))
        .join("\n\n")
    );
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("tagMetadataDuplicateCheck")));
  lines.push("");

  const metadataDuplicateGroups = groupTagMetadataDuplicateTags(sortedResults);

  if (!metadataDuplicateGroups.length) {
    lines.push(t("noTagMetadataDuplicateTags"));
  } else {
    lines.push(
      metadataDuplicateGroups
        .map(group => formatTagMetadataDuplicateGroup(group, t))
        .join("\n\n")
    );
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("tagSpellingCheck")));
  lines.push("");

  const spellingGroups = groupTagIssueResults(sortedResults, "spellingSuggestions", item => ({
    tag: item.tag,
    suggestion: item.suggestion
  }));

  if (!spellingGroups.length) {
    lines.push(t("noTagSpellingSuggestions"));
  } else {
    lines.push(
      spellingGroups
        .map(group => formatTagSpellingResult(group.representative, t, group))
        .join("\n\n")
    );
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("tagRelatedCheck")));
  lines.push("");

  const relatedGroups = groupTagIssueResults(sortedResults, "relatedSuggestions", item => ({
    present: [...new Set(item.present ?? [])].sort(),
    presentSuggestions: [...new Set(item.presentSuggestions ?? [])].sort(),
    presentSourceSuggestions: [...new Set(item.presentSourceSuggestions ?? [])].sort(),
    suggestions: [...new Set(item.suggestions ?? [])].sort()
  }));

  if (!relatedGroups.length) {
    lines.push(t("noTagRelatedSuggestions"));
  } else {
    lines.push(
      relatedGroups
        .map(group => formatTagRelatedResult(group.representative, t, group))
        .join("\n\n")
    );
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("tagMetadataRelatedCheck")));
  lines.push("");

  const metadataGroups = groupTagMetadataSuggestions(sortedResults);

  if (!metadataGroups.length) {
    lines.push(t("noTagMetadataSuggestions"));
  } else {
    lines.push(
      metadataGroups
        .map(group => formatTagMetadataSuggestionGroup(group, t))
        .join("\n\n")
    );
  }

  lines.push("");
  lines.push(formatSeparator());
  lines.push(formatSectionTitle(t("tagSourceRelatedCheck")));
  lines.push("");

  const sourceGroups = groupTagSourceSuggestions(sortedResults);

  if (!sourceGroups.length) {
    lines.push(t("noTagSourceSuggestions"));
  } else {
    lines.push(
      sourceGroups
        .map(group => formatTagSourceSuggestionGroup(group, t))
        .join("\n\n")
    );
  }

  return lines.join("\n").trimEnd();
}

function formatTagComparisonDetails(mismatch, t) {
  const lines = [];
  const message = (key, values) => t(key).replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
  const title = key => `<span class="result-warn">${escapeHtml(t(key))}</span>`;
  const pair = (base, current) =>
    `${escapeHtml(t("tagBaseValue"))}: ${base} / ${escapeHtml(t("tagCurrentValue"))}: ${current}`;
  const code = text => `<code>${escapeHtml(text)}</code>`;

  for (const change of mismatch.caseChanges) {
    const diff = formatTextDiffPair(change.base, change.current, "source-text-diff");
    lines.push(`${title("tagCaseDifference")} ${pair(`<code>${diff.actual}</code>`, `<code>${diff.expected}</code>`)}`);
  }
  if (mismatch.orderChanged) {
    const base = mismatch.orderBase;
    const current = mismatch.orderCurrent;
    const first = base.findIndex((token, index) => token.id !== current[index].id);
    const start = Math.max(0, first - 1);
    const stop = Math.min(base.length, first + 3);
    const snippet = (tokens, other) => {
      const value = tokens.slice(start, stop).map((token, index) => {
        const chars = Array.from(token.word);
        const word = escapeHtml(chars.slice(0, 40).join("") + (chars.length > 40 ? "…" : ""));
        return token.id !== other[start + index].id ? `<span class="source-text-diff">${word}</span>` : word;
      }).join(" ");
      return `<code>${start ? "… " : ""}${value}${stop < tokens.length ? " …" : ""}</code>`;
    };
    lines.push(`${title("tagOrderDifference")} ${pair(snippet(base, current), snippet(current, base))}`);
  }
  const describeWhitespace = whitespace => {
    if (!whitespace) return t("tagWhitespaceNone");
    const types = { " ": "tagWhitespaceHalf", "　": "tagWhitespaceFull", "\t": "tagWhitespaceTab" };
    return Array.from(whitespace.matchAll(/([\s\S])\1*/gu), match => message(
      types[match[1]] ?? "tagWhitespaceOther", { count: Array.from(match[0]).length }
    )).join(t("tagWhitespaceJoin"));
  };
  const gapContext = gap => {
    if (!gap.left && !gap.right) return t("tagWhitespaceEntire");
    if (!gap.left) return message("tagWhitespaceStart", { right: gap.right });
    if (!gap.right) return message("tagWhitespaceEnd", { left: gap.left });
    return message("tagWhitespaceBetween", { left: gap.left, right: gap.right });
  };
  for (const change of mismatch.spacingChanges) {
    const baseContext = gapContext(change.base);
    const currentContext = gapContext(change.current);
    const baseValue = escapeHtml(describeWhitespace(change.base.whitespace));
    const currentValue = escapeHtml(describeWhitespace(change.current.whitespace));
    const context = baseContext === currentContext ? `${escapeHtml(baseContext)}: ` : "";
    lines.push(`${title("tagSpacingDifference")} ${context}${pair(
      (context ? "" : `${escapeHtml(baseContext)}: `) + `<span class="source-text-diff">${baseValue}</span>`,
      (context ? "" : `${escapeHtml(currentContext)}: `) + `<span class="source-text-diff">${currentValue}</span>`
    )}`);
  }
  for (const change of mismatch.countChanges) {
    lines.push(`${title("tagCountDifference")} ${code(change.tag)} — ${pair(
      escapeHtml(message("tagOccurrenceCount", { count: change.baseCount })),
      escapeHtml(message("tagOccurrenceCount", { count: change.currentCount }))
    )}`);
  }
  return lines;
}

/** Tagを一覧表示 */
function formatTagTokenView(results, t) {
  const groups = groupTagResultsByNormalizedTags(results);

  const lines = [];

  lines.push(formatSectionTitle(t("tagTokenView")));
  lines.push("");

  for (const group of groups) {
    const result = group.representative;
    const tags = getTagWords(result.tags);

    lines.push(formatGroupedTagHeader(group));
    lines.push("");

    if (!tags.length) {
      lines.push(t("tagTokenViewEmpty"));
      lines.push("");
      continue;
    }

    lines.push(
      `<div class="tag-token-list">` +
      tags
        .map(tag => `<span class="tag-token">${escapeHtml(tag)}</span>`)
        .join(" ") +
      `</div>`
    );

    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

/** アーティストとタイトルのスペース問題感知用の共通関数 */
function formatMetadataSpacingIssue(issue, t) {
  const message =
    issue.type === "multipleHalfWidthSpaces"
      ? t("metadataMultipleHalfWidthSpaces")
      : issue.type === "fullWidthSpace"
        ? t("metadataFullWidthSpace")
        : "Spacing issue";

  return (
    `<span class="result-error">${escapeHtml(message)}</span>` +
    ` | ${escapeHtml(t("metadataField"))}: <code>${escapeHtml(issue.fieldName)}</code>` +
    ` | ${escapeHtml(t("metadataContext"))}: <code>${escapeHtml(issue.context)}</code>`
  );
}

/** タグ */
function formatTagSpacingGroupResult(group, t) {
  const lines = [];

  lines.push(formatGroupedTagHeader(group));
  lines.push("");

  for (const item of group.items) {
    if (item.type === "missing") {
      lines.push(`<span class="result-error">${escapeHtml(t("tagMissing"))}</span>`);
      continue;
    }

    const label =
      item.type === "multipleSpaces"
        ? t("tagMultipleSpaces")
        : t("tagFullWidthSpace");

    lines.push(`<span class="result-warn">${escapeHtml(label)}: ${escapeHtml(t("detected"))}</span>`);
    lines.push(`  <code>${escapeHtml(item.context)}</code>`);
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

function groupTagSpacingResults(results) {
  const groups = new Map();

  for (const result of results) {
    for (const item of result.results ?? []) {
      const key = getTagSpacingGroupKey(item);

      if (!groups.has(key)) {
        groups.set(key, {
          representative: result,
          fileNames: [],
          items: []
        });
      }

      const group = groups.get(key);

      group.fileNames.push(result.fileName);

      if (!group.items.length) {
        group.items.push(item);
      }
    }
  }

  return [...groups.values()];
}

function getTagSpacingGroupKey(item) {
  if (item.type === "missing") {
    return "missing";
  }

  return [
    item.type,
    item.context ?? ""
  ].join("::");
}

function groupTagResultsByNormalizedTags(results) {
  const groups = new Map();

  for (const result of results) {
    const key = result.normalizedTags ?? "";

    if (!groups.has(key)) {
      groups.set(key, {
        representative: result,
        fileNames: []
      });
    }

    groups.get(key).fileNames.push(result.fileName);
  }

  return [...groups.values()];
}

// Tag全体ではなく、個々の指摘の表示内容でDiffをまとめる。
function groupTagIssueResults(results, issueKey, normalizeIssue) {
  const groups = new Map();

  for (const result of results) {
    for (const issue of result[issueKey] ?? []) {
      const item = normalizeIssue(issue);
      const key = JSON.stringify(item);

      if (!groups.has(key)) {
        groups.set(key, {
          representative: { [issueKey]: [item] },
          fileNames: []
        });
      }

      const group = groups.get(key);
      if (!group.fileNames.includes(result.fileName)) {
        group.fileNames.push(result.fileName);
      }
    }
  }

  return [...groups.values()];
}

function formatGroupedTagHeader(group) {
  const names = group.fileNames.map(fileName => escapeHtml(getDifficultyNameText(fileName)));

  if (names.length === 1) {
    return names[0];
  }

  return names.join(", ");
}

function formatTagSpellingResult(result, t, group = null) {
  const lines = [];

  lines.push(group ? formatGroupedTagHeader(group) : escapeHtml(getDifficultyNameText(result.fileName)));
  lines.push("");

  for (const item of result.spellingSuggestions) {
    lines.push(
      `<span class="result-error">${escapeHtml(t("tagPossibleTypo"))}:</span> <code>${escapeHtml(item.tag)}</code> → <code>${escapeHtml(item.suggestion)}</code>`
    );
  }

  return lines.join("\n").trimEnd();
}

function formatTagDuplicateResult(result, t, group = null) {
  const lines = [];

  lines.push(group ? formatGroupedTagHeader(group) : escapeHtml(getDifficultyNameText(result.fileName)));
  lines.push("");

  for (const item of result.duplicateTags ?? []) {
    const variants = (item.variants ?? [item.tag])
      .map(tag => `<code>${escapeHtml(tag)}</code>`)
      .join(" ");

    lines.push(
      `<span class="result-warn">${escapeHtml(t("tagDuplicateFound"))}:</span> ` +
      `${variants} ` +
      `<span class="result-note">(${escapeHtml(t("tagDuplicateCount"))}: ${escapeHtml(String(item.count))})</span>`
    );
  }

  return lines.join("\n").trimEnd();
}

function groupTagMetadataDuplicateTags(results) {
  const map = new Map();

  for (const result of results) {
    for (const item of result.metadataDuplicateTags ?? []) {
      const fields = [...new Set(item.fields ?? [])].sort();
      const variants = [...new Set(item.metadataVariants ?? [])].sort();
      if (!fields.length) continue;

      const key = [
        normalizeTagToken(item.tag),
        fields.join("|"),
        variants.join("|")
      ].join("::");

      if (!map.has(key)) {
        map.set(key, {
          tag: item.tag,
          fields,
          metadataVariants: variants,
          fileNames: []
        });
      }

      map.get(key).fileNames.push(result.fileName);
    }
  }

  return [...map.values()];
}

function formatTagMetadataDuplicateGroup(group, t) {
  const lines = [];

  lines.push(
    group.fileNames
      .map(fileName => escapeHtml(getDifficultyNameText(fileName)))
      .join(", ")
  );

  lines.push("");
  lines.push(
    `${escapeHtml(t("tagMetadataDuplicateFound"))}: ` +
    escapeHtml(group.tag)
  );
  lines.push(
    `${escapeHtml(t("tagMetadataFields"))}: ` +
    group.fields
      .map(field => escapeHtml(field))
      .join(" ")
  );

  if (group.metadataVariants?.length) {
    lines.push(
      `<span class="result-warn">${escapeHtml(t("tagMetadataDuplicateSourceWords"))}:</span> ` +
      group.metadataVariants
        .map(tag => `<code>${escapeHtml(tag)}</code>`)
        .join(" ")
    );
  }

  return lines.join("\n");
}

function formatTagRelatedResult(result, t, group = null) {
  const lines = [];

  lines.push(group ? formatGroupedTagHeader(group) : escapeHtml(getDifficultyNameText(result.fileName)));
  lines.push("");

  for (const item of result.relatedSuggestions) {
    const present = item.present
      .map(tag => escapeHtml(tag))
      .join(" ");

    const alreadyIncluded = (item.presentSuggestions ?? [])
      .map(tag => escapeHtml(tag))
      .join(" ");

    const alreadyIncludedInSource = (item.presentSourceSuggestions ?? [])
      .map(tag => escapeHtml(tag))
      .join(" ");

    const suggestions = item.suggestions
      .map(tag => `<code>${escapeHtml(tag)}</code>`)
      .join(" ");

    lines.push(`${escapeHtml(t("tagRelatedTrigger"))}: ${present}`);

    if (alreadyIncluded) {
      lines.push(`${escapeHtml(t("tagAlreadyIncluded"))}: ${alreadyIncluded}`);
    }
    if (alreadyIncludedInSource) {
      lines.push(
        `${escapeHtml(t("tagAlreadyIncludedInSource"))}: ${alreadyIncludedInSource}`
      );
    }

    lines.push(`<span class="result-warn">${escapeHtml(t("tagSuggestedAdditions"))}:</span> ${suggestions}`);
    lines.push("");
  }

  return lines.join("\n").trimEnd();
}

function groupTagSourceSuggestions(results) {
  const map = new Map();

  for (const result of results) {
    const tagSet = new Set(getNormalizedTagWords(result.tags ?? ""));

    for (const item of result.sourceSuggestions ?? []) {
      const suggestions = [...new Set(item.suggestions ?? [])].sort();
      if (!suggestions.length) continue;

      const alreadyIncluded = [...new Set(item.expectedTags ?? [])]
        .map(normalizeTagToken)
        .filter(tag => tagSet.has(tag))
        .sort();

      const key = [
        item.source,
        alreadyIncluded.join("|"),
        suggestions.join("|")
      ].join("::");

      if (!map.has(key)) {
        map.set(key, {
          source: item.source,
          alreadyIncluded,
          suggestions,
          fileNames: []
        });
      }

      map.get(key).fileNames.push(result.fileName);
    }
  }

  return [...map.values()];
}

function groupTagMetadataSuggestions(results) {
  const map = new Map();

  for (const result of results) {
    for (const item of result.metadataSuggestions ?? []) {
      const fields = [...new Set(item.fields ?? [])].sort();
      const suggestions = [...new Set(item.suggestions ?? [])].sort();
      if (!fields.length || !suggestions.length) continue;

      const key = [
        fields.join("|"),
        item.marker ?? "",
        suggestions.join("|")
      ].join("::");

      if (!map.has(key)) {
        map.set(key, {
          fields,
          marker: item.marker,
          suggestions,
          fileNames: []
        });
      }

      map.get(key).fileNames.push(result.fileName);
    }
  }

  return [...map.values()];
}

function formatTagMetadataSuggestionGroup(group, t) {
  const lines = [];

  lines.push(
    group.fileNames
      .map(fileName => escapeHtml(getDifficultyNameText(fileName)))
      .join(", ")
  );

  lines.push("");
  lines.push(
    `${escapeHtml(t("tagMetadataFields"))}: ` +
    group.fields
      .map(field => escapeHtml(field))
      .join(" ")
  );
  lines.push(
    `${escapeHtml(t("tagMetadataMarker"))}: ` +
    escapeHtml(group.marker)
  );
  lines.push(
    `<span class="result-warn">${escapeHtml(t("tagSuggestedAdditions"))}:</span> ` +
    group.suggestions
      .map(tag => `<code>${escapeHtml(tag)}</code>`)
      .join(" ")
  );

  return lines.join("\n");
}

function formatTagSourceSuggestionGroup(group, t) {
  const lines = [];

  lines.push(
    group.fileNames
      .map(fileName => escapeHtml(getDifficultyNameText(fileName)))
      .join(", ")
  );

  lines.push("");

  lines.push(
    `${escapeHtml(t("tagSource"))}: ` +
    escapeHtml(group.source)
  );

  if (group.alreadyIncluded?.length) {
    lines.push(
      `${escapeHtml(t("tagAlreadyIncluded"))}: ` +
      group.alreadyIncluded
        .map(tag => escapeHtml(tag))
        .join(" ")
    );
  }

  lines.push(
    `<span class="result-warn">${escapeHtml(t("tagSuggestedAdditions"))}:</span> ` +
    group.suggestions
      .map(tag => `<code>${escapeHtml(tag)}</code>`)
      .join(" ")
  );

  return lines.join("\n");
}
