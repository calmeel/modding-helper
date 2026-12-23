// osu-web's metadata links encode the current setting as g/l, regardless of locale.
let genreLanguageSettingsSnapshot = null;

function mountGenreLanguageSettings() {
  const className = "mh-unspecified-setting";
  const onBeatmapset = /^\/beatmapsets\/\d+\/?$/.test(location.pathname);
  const links = [...document.querySelectorAll(
    `.beatmapset-info__row--half a.beatmapset-info__link, a.${className}`)];
  const hrefs = links.map(link => link.href);
  const previous = genreLanguageSettingsSnapshot;
  if (previous && previous.onBeatmapset === onBeatmapset && links.length === previous.links.length &&
      links.every((link, index) => link === previous.links[index] && hrefs[index] === previous.hrefs[index])) return;
  genreLanguageSettingsSnapshot = { onBeatmapset, links, hrefs };
  for (const link of links) {
    let unspecified = false;
    if (onBeatmapset && link.closest(".beatmapset-info__half-entry")) {
      try {
        const url = new URL(link.href, location.href);
        unspecified = url.origin === location.origin && url.pathname === "/beatmapsets" &&
          [["g", "genre"], ["l", "language"]].some(([parameter, kind]) =>
            url.searchParams.get(parameter) === String(GENRE_LANGUAGE_TAG_RULES[kind].unspecifiedId));
      } catch { /* Ignore malformed links. */ }
    }
    link.classList.toggle(className, unspecified);
  }
  if (!onBeatmapset || document.getElementById("modding-helper-genre-language-style")) return;
  const style = document.createElement("style");
  style.id = "modding-helper-genre-language-style";
  style.textContent = `.beatmapset-info__row--half a.beatmapset-info__link.${className} { color:#ff7d91; }`;
  document.head.append(style);
}

function renderGenreLanguageTags(dialog, report, element) {
  const title = element("h3", label("ジャンル&言語タグ", "Genre & Language tag"));
  title.id = "modding-helper-genre-language-section";
  dialog.append(title);
  const scroll = element("div", undefined, "mh-gder-scroll");
  const table = element("table");
  table.id = "modding-helper-genre-language-table";
  table.setAttribute("aria-labelledby", title.id);
  const thead = element("thead");
  const headings = element("tr");
  for (const text of [label("種類", "Type"), label("osu!webでの設定", "osu!web setting"),
    label("追加可能なタグ", "Optional Tags"), label("その他の追加済みのタグ", "Other Added Tags")]) {
    const th = element("th", text); th.setAttribute("scope", "col"); headings.append(th);
  }
  thead.append(headings); table.append(thead);
  const tbody = element("tbody");
  for (const result of report.results) {
    const row = element("tr"); row.dataset.level = result.level;
    const kind = element("th", result.kind === "genre" ? label("ジャンル", "Genre") : label("言語", "Language"), "mh-gder-role");
    kind.setAttribute("scope", "row");
    const setting = element("td", result.settingName || label("取得できませんでした", "Unavailable"));
    if (result.unspecified) setting.className = "mh-gder-error";
    if (result.unavailable) setting.append(element("small", label("設定またはタグの情報を取得できませんでした。手動で確認してください。",
      "Setting or Tags information is unavailable. Please verify manually."), "mh-gder-warn"));
    const optional = element("td");
    for (const item of result.suggested) {
      if (optional.childNodes.length) optional.append(document.createTextNode(" "));
      const token = element("span", item.tag, item.present === true ? "mh-gder-present" : "mh-gder-warn");
      token.title = item.present === true ? label("追加済み", "Present")
        : item.present === false ? label("追加可能", "Optional") : label("手動確認してください。", "Please verify manually.");
      optional.append(token);
    }
    if (result.needsOtherTag) optional.append(element("small", result.kind === "genre"
      ? label("最低1つのジャンルタグを、タグに含める必要があります", "Include at least one genre tag in Tags")
      : label("最低1つの言語タグを、タグに含める必要があります", "Include at least one language tag in Tags"), "mh-gder-warn"));
    if (!optional.childNodes.length) optional.append(element("span", "-", "mh-gder-empty"));
    const added = element("td");
    if (result.added.length) added.append(element("span", result.added.join(" "), "mh-gder-present"));
    if (result.noTags) added.append(element("small", result.kind === "genre"
      ? label("ジャンルタグを検出できませんでした。1つ以上のジャンルタグを追加する必要があります。", "No genre tags detected. Add at least one genre tag.")
      : label("言語タグを検出できませんでした。1つ以上の言語タグを追加する必要があります。", "No language tags detected. Add at least one language tag."), "mh-gder-error"));
    if (!added.childNodes.length) added.append(element("span", "-", "mh-gder-empty"));
    row.append(kind, setting, optional, added); tbody.append(row);
  }
  table.append(tbody); scroll.append(table); dialog.append(scroll);
}
