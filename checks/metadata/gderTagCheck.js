// Shared tag evaluation. Callers supply identities; this module never reads pages
// or infers creators from difficulty names. Library identity matching is exact.
function evaluateGderTags(people, tagText, rules) {
  const byId = new Map(rules.map(rule => [rule.userId, rule]));
  const tags = new Set(tagText.toLowerCase().split(/\s+/u).filter(Boolean));
  const field = text => ({ text: text.toLowerCase(),
    tags: [...new Set(text.toLowerCase().split(/\s+/u).filter(Boolean))] });
  const results = people.map(person => {
    const rule = byId.get(person.userId);
    const reason = person.isDeleted ? "deleted-account" : !rule ? "unregistered" : person.missingName ? "missing-name"
      : person.names.some(name => name !== rule.username) ? "name-mismatch" : null;
    const fields = { required: [], optional: [] };
    if (!reason) {
      const groups = person.role === "host" ? [rule.hostOrGuest] : [rule.guestOnly, rule.hostOrGuest];
      for (const group of groups) {
        for (const kind of ["required", "optional"]) {
          if (group[kind].text) fields[kind].push(field(group[kind].text));
        }
      }
    } else if (!person.isDeleted && Number.isSafeInteger(person.userId) && person.userId > 0 &&
        !person.missingName && person.names.length === 1) {
      const name = person.names[0];
      const parts = name.split(" ");
      // A space-delimited single character includes punctuation (e.g. "- Lenkon").
      const singleCharacter = parts.length > 1 && parts.some(part => [...part].length === 1);
      const underscored = name.replace(/ /g, "_");
      if (singleCharacter) fields.required.push(field(underscored));
      else {
        if (person.role === "guest") fields.required.push(field(name));
        if (parts.length > 1) fields.optional.push(field(underscored));
      }
    }
    const required = [...new Set(fields.required.flatMap(item => item.tags))];
    // Required tokens take precedence over optional candidates.
    fields.optional = fields.optional.filter(item => item.tags.some(tag => !required.includes(tag)));
    const optional = [...new Set(fields.optional.flatMap(item => item.tags))]
      .filter(tag => !required.includes(tag));
    const missingRequired = required.filter(tag => !tags.has(tag));
    const missingOptional = optional.filter(tag => !tags.has(tag));
    return { ...person, username: person.names[0] || rule?.username || "",
      registeredUsername: rule?.username || "", reason, fields, missingRequired, missingOptional,
      level: missingRequired.length ? "error" : reason || missingOptional.length ? "warn" : "ok" };
  });
  return { results, tags,
    level: results.some(result => result.level === "error") ? "error"
      : results.some(result => result.level === "warn") ? "warn" : "ok" };
}
