function checkFaTags(set) {
  const tags = new Set(typeof set?.tags === "string" ? set.tags.toLowerCase().split(/\s+/u).filter(Boolean) : []);
  const hasBadge = Number.isSafeInteger(set?.track_id) && set.track_id > 0;
  const unavailable = (!hasBadge && set?.track_id !== null) || typeof set?.tags !== "string";
  const featuredArtist = tags.has("featured") && tags.has("artist");
  const fa = tags.has("fa");
  const removed = [...(featuredArtist ? ["featured artist"] : []), ...(fa ? ["fa"] : [])];
  const level = unavailable ? "warn" : hasBadge
    ? !featuredArtist ? "error" : !fa ? "warn" : "ok"
    : removed.length ? "error" : "ok";
  return { hasBadge, unavailable, tags, removed, level,
    visible: hasBadge || unavailable || removed.length > 0 };
}
