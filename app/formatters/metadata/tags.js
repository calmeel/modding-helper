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

  if (sortedResults.length === 1) {
    lines.push(t("diffConsistencySingle"));
  } else if (!compared.hasMismatch) {
    lines.push(t("tagNoMismatch"));
  } else {
    lines.push(`<span class="result-error">${escapeHtml(t("tagMismatchFound"))}</span>`);
    lines.push("");

    lines.push(formatTagConsistencyGroups(sortedResults, t));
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

/** 基準Diffを置かず、Tagの有無と各種の違いを表示する。 */
function formatTagConsistencyGroups(results, t) {
  const lines = [];
  const message = (key, values) => t(key).replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
  const code = value => `<code>${escapeHtml(value)}</code>`;
  const states = results.map(result => {
    const counts = new Map();
    const tokens = getTagWords(result.tags ?? "").map(word => {
      const key = normalizeTagToken(word);
      const occurrence = counts.get(key) ?? 0;
      counts.set(key, occurrence + 1);
      return { word, key, id: JSON.stringify([key, occurrence]) };
    });
    return { ...result, tokens, counts };
  });
  const allTags = [...new Set(states.flatMap(state => state.tokens.map(token => token.key)))];
  const tagNames = new Map();
  for (const state of states) {
    for (const token of state.tokens) {
      if (!tagNames.has(token.key)) tagNames.set(token.key, token.word);
    }
  }
  const appendGroups = (items, value, render) => {
    const groups = groupDiffsByValue(items, value);
    for (const group of groups) lines.push(formatDiffValueGroup(group, render(group.value, group)));
    lines.push("");
  };
  const heading = key => lines.push(`<span class="result-warn">${escapeHtml(t(key))}</span>`);

  const missingStates = states.map(state => ({
    ...state, missing: allTags.filter(tag => !state.counts.has(tag))
  })).filter(state => state.missing.length);
  if (missingStates.length) {
    lines.push(escapeHtml(t("tagMissingAcrossDiffs")));
    lines.push("");
    appendGroups(missingStates, state => JSON.stringify(state.missing), value =>
      JSON.parse(value).map(tag => code(tagNames.get(tag))).join(" "));
  }

  for (const tag of allTags) {
    const present = states.filter(state => state.counts.has(tag));
    const spellings = state => JSON.stringify([...new Set(
      state.tokens.filter(token => token.key === tag).map(token => token.word)
    )].sort());
    if (new Set(present.map(spellings)).size > 1) {
      heading("tagCaseDifference");
      appendGroups(present, spellings, value => JSON.parse(value).map(code).join(" "));
    }
  }

  // 各組で共通するTagの出現を比較し、欠落Tagのために順序差を隠さない。
  const orderSets = new Set();
  for (let i = 0; i < states.length; i++) {
    for (const other of states.slice(i + 1)) {
      const otherIds = new Set(other.tokens.map(token => token.id));
      const ids = states[i].tokens.map(token => token.id).filter(id => otherIds.has(id));
      const idSet = new Set(ids);
      const otherOrder = other.tokens.filter(token => idSet.has(token.id)).map(token => token.id);
      if (JSON.stringify(ids) === JSON.stringify(otherOrder)) continue;
      const key = JSON.stringify([...ids].sort());
      if (orderSets.has(key)) continue;
      orderSets.add(key);
      const applicable = states.filter(state => ids.every(id => state.tokens.some(token => token.id === id)));
      const orders = applicable.map(state => state.tokens.filter(token => idSet.has(token.id)));
      const first = ids.findIndex((_, index) => orders.some(order => order[index].id !== orders[0][index].id));
      const start = Math.max(0, first - 1);
      const stop = Math.min(ids.length, first + 4);
      heading("tagOrderDifference");
      appendGroups(applicable, state => JSON.stringify(
        state.tokens.filter(token => idSet.has(token.id)).map(token => token.id)
      ), (value, group) => {
        const order = JSON.parse(value);
        const representative = applicable.find(state => state.fileName === group.fileNames[0]);
        const words = order.slice(start, stop).map(id => {
          const word = representative.tokens.find(token => token.id === id).word;
          return escapeHtml(Array.from(word).slice(0, 40).join("") + (Array.from(word).length > 40 ? "…" : ""));
        }).join(" ");
        return `<code>${start ? "… " : ""}${words}${stop < order.length ? " …" : ""}</code>`;
      });
    }
  }

  const gaps = new Map();
  for (const state of states) {
    const spaces = String(state.tags ?? "").split(/\S+/u);
    spaces.forEach((whitespace, index) => {
      const left = state.tokens[index - 1];
      const right = state.tokens[index];
      const key = !left && !right ? "entire" : !left ? "start" : !right ? "end" : `gap:${index}`;
      if (!gaps.has(key)) gaps.set(key, { left, right, items: [] });
      gaps.get(key).items.push({ ...state, whitespace, left, right });
    });
  }
  const describeWhitespace = whitespace => {
    if (!whitespace) return t("tagWhitespaceNone");
    const types = { " ": "tagWhitespaceHalf", "　": "tagWhitespaceFull", "\t": "tagWhitespaceTab" };
    return Array.from(whitespace.matchAll(/([\s\S])\1*/gu), match => message(
      types[match[1]] ?? "tagWhitespaceOther", { count: Array.from(match[0]).length }
    )).join(t("tagWhitespaceJoin"));
  };
  for (const [key, gap] of gaps) {
    if (new Set(gap.items.map(item => item.whitespace)).size < 2) continue;
    heading("tagSpacingDifference");
    const contextFor = item => key === "entire" ? t("tagWhitespaceEntire")
      : key === "start" ? message("tagWhitespaceStart", { right: item.right.word })
        : key === "end" ? message("tagWhitespaceEnd", { left: item.left.word })
          : message("tagWhitespaceBetween", { left: item.left.word, right: item.right.word });
    const contexts = new Set(gap.items.map(contextFor));
    if (contexts.size === 1) lines.push(escapeHtml(contextFor(gap.items[0])));
    appendGroups(gap.items, item => JSON.stringify([
      contexts.size === 1 ? "" : contextFor(item), item.whitespace
    ]), value => {
      const [context, whitespace] = JSON.parse(value);
      return escapeHtml((context ? `${context}: ` : "") + describeWhitespace(whitespace));
    });
  }

  for (const tag of allTags) {
    const present = states.filter(state => state.counts.has(tag));
    if (new Set(present.map(state => state.counts.get(tag))).size < 2) continue;
    heading("tagCountDifference");
    lines.push(code(tagNames.get(tag)));
    appendGroups(present, state => state.counts.get(tag), value =>
      escapeHtml(message("tagOccurrenceLabel", { count: value })));
  }
  return lines.join("\n").trimEnd();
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
    ` | ${escapeHtml(t("metadataField"))}: <code>${escapeHtml(getMetadataFieldLabel(issue.fieldName))}</code>` +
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
