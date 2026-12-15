// Web identity comes from the page JSON, never from difficulty name guesses.
function checkGderTags(set, rules = GDER_TAG_RULES) {
  if (!Number.isSafeInteger(set?.id) || !Array.isArray(set.beatmaps) ||
      typeof set.tags !== "string") {
    throw new Error(label("制作者・Tagsの情報を取得できませんでした。", "Could not read mapper and Tags information."));
  }
  const related = new Map((set.related_users || []).map(user => [user.id, user]));
  if (set.user?.id === set.user_id) {
    const previous = related.get(set.user.id);
    related.set(set.user.id, { ...previous, ...set.user,
      is_deleted: typeof set.user.is_deleted === "boolean" ? set.user.is_deleted : previous?.is_deleted });
  }
  const people = new Map();
  const validId = id => Number.isSafeInteger(id) && id > 0;
  const addPerson = (id, name, map, host = false, deleted = related.get(id)?.is_deleted) => {
    const key = validId(id) ? id : host ? "unknown-host" : `unknown-${map.id}`;
    if (!people.has(key)) people.set(key, {
      userId: validId(id) ? id : null, names: [], diffs: [],
      role: host || (validId(id) && id === set.user_id) ? "host" : "guest",
      missingName: false, isDeleted: false,
    });
    const person = people.get(key);
    person.isDeleted ||= typeof deleted === "boolean" ? deleted : /^DeletedUser_\d+$/i.test(name || "");
    if (typeof name !== "string" || !name || name === "[deleted user]") person.missingName = true;
    else if (!person.names.includes(name)) person.names.push(name);
    const diff = map && String(map.version || map.id);
    if (diff && !person.diffs.includes(diff)) person.diffs.push(diff);
  };
  const hostName = related.get(set.user_id)?.username;
  addPerson(set.user_id, hostName, null, true);
  for (const map of set.beatmaps) {
    if (Array.isArray(map.owners) && map.owners.length) {
      for (const owner of map.owners) addPerson(owner?.id, owner?.username ?? related.get(owner?.id)?.username,
        map, false, typeof owner?.is_deleted === "boolean" ? owner.is_deleted : related.get(owner?.id)?.is_deleted);
    } else {
      // Some page responses omit owners; only use a fallback with a verified name.
      addPerson(map.user_id, related.get(map.user_id)?.username, map);
    }
  }
  return evaluateGderTags([...people.values()], set.tags, rules);
}
