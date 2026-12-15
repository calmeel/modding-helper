// Pure evaluation of website settings and whitespace-delimited mapper tags.
function checkGenreLanguageTags(set, rules = GENRE_LANGUAGE_TAG_RULES) {
  const tagsAvailable = typeof set?.tags === "string";
  const tags = new Set(tagsAvailable ? set.tags.toLowerCase().split(/\s+/u).filter(Boolean) : []);
  const results = ["genre", "language"].map(kind => {
    const rule = rules[kind];
    const setting = set?.[kind];
    const id = set?.[`${kind}_id`] ?? setting?.id;
    const known = Number.isSafeInteger(id) &&
      (Object.hasOwn(rule.settings, id) || id === rule.unspecifiedId || id === rule.otherId);
    const settingName = typeof setting?.name === "string" && setting.name.trim() ? setting.name : null;
    const candidates = known && Object.hasOwn(rule.settings, id) ? rule.settings[id] : [];
    const detected = [...Object.values(rule.settings), ...rule.additional]
      .filter(group => group.every(tag => tags.has(tag)));
    const extraSuggestions = known ? rule.extraSuggestions?.[id] || [] : [];
    const suggested = [...extraSuggestions, ...candidates].map(tag => ({ tag, present: tagsAvailable ? tags.has(tag) : null }));
    const added = detected.filter(group => !group.every(tag => candidates.includes(tag)))
      .map(group => group.join(" "));
    const unspecified = id === rule.unspecifiedId;
    const other = id === rule.otherId;
    const noTags = tagsAvailable && detected.length === 0;
    const needsOtherTag = other && noTags;
    const unavailable = !known || !settingName || !tagsAvailable;
    const missingSuggested = tagsAvailable && suggested.some(item => !item.present);
    const level = unspecified || noTags ? "error"
      : unavailable || missingSuggested ? "warn" : "ok";
    return { kind, settingId: id, settingName, suggested, added, unspecified,
      other, noTags, needsOtherTag, unavailable, missingSuggested, level };
  });
  return { results, tags,
    level: results.some(row => row.level === "error") ? "error"
      : results.some(row => row.level === "warn") ? "warn" : "ok" };
}
