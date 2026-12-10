// Web identity comes from the page JSON, never from difficulty name guesses.
function checkGderTags(set, rules = GDER_TAG_RULES) {
  if (!Number.isSafeInteger(set?.id) || !Array.isArray(set.beatmaps) ||
      typeof set.tags !== "string") {
    throw new Error(label("制作者・Tagsの情報を取得できませんでした。", "Could not read mapper and Tags information."));
  }
  const byId = new Map(rules.map(rule => [rule.userId, rule]));
  const related = new Map((set.related_users || []).map(user => [user.id, user.username]));
  if (set.user?.id === set.user_id) related.set(set.user.id, set.user.username);
  const people = new Map();
  const validId = id => Number.isSafeInteger(id) && id > 0;
  const addPerson = (id, name, map, host = false) => {
    const key = validId(id) ? id : host ? "unknown-host" : `unknown-${map.id}`;
    if (!people.has(key)) people.set(key, {
      userId: validId(id) ? id : null, names: [], diffs: [],
      role: host || (validId(id) && id === set.user_id) ? "host" : "guest",
      missingName: false,
    });
    const person = people.get(key);
    if (typeof name !== "string" || !name || name === "[deleted user]") person.missingName = true;
    else if (!person.names.includes(name)) person.names.push(name);
    const diff = map && String(map.version || map.id);
    if (diff && !person.diffs.includes(diff)) person.diffs.push(diff);
  };
  const hostName = set.user?.id === set.user_id ? set.user.username : related.get(set.user_id);
  addPerson(set.user_id, hostName, null, true);
  for (const map of set.beatmaps) {
    if (Array.isArray(map.owners) && map.owners.length) {
      for (const owner of map.owners) addPerson(owner?.id, owner?.username ?? related.get(owner?.id), map);
    } else {
      // Some page responses omit owners; only use a fallback with a verified name.
      addPerson(map.user_id, related.get(map.user_id), map);
    }
  }
  const tags = new Set(set.tags.toLowerCase().split(/\s+/u).filter(Boolean));
  const results = [...people.values()].map(person => {
    const rule = byId.get(person.userId);
    const reason = !rule ? "unregistered" : person.missingName ? "missing-name"
      : person.names.some(name => name !== rule.username) ? "name-mismatch" : null;
    const fields = { required: [], optional: [] };
    if (!reason) {
      const groups = person.role === "host" ? [rule.hostOrGuest] : [rule.guestOnly, rule.hostOrGuest];
      for (const group of groups) {
        for (const kind of ["required", "optional"]) if (group[kind].text) fields[kind].push(group[kind]);
      }
    }
    const required = [...new Set(fields.required.flatMap(field => field.tags))];
    const optional = [...new Set(fields.optional.flatMap(field => field.tags))]
      .filter(tag => !required.includes(tag));
    const missingRequired = required.filter(tag => !tags.has(tag));
    const missingOptional = optional.filter(tag => !tags.has(tag));
    return { ...person, username: person.names[0] || rule?.username || "",
      registeredUsername: rule?.username || "", reason, fields, missingRequired, missingOptional,
      level: reason ? "warn" : missingRequired.length ? "error" : missingOptional.length ? "warn" : "ok" };
  });
  return { results, tags,
    level: results.some(result => result.level === "error") ? "error"
      : results.some(result => result.level === "warn") ? "warn" : "ok" };
}
