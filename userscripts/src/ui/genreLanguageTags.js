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
    label("追加可能なタグ", "Optional Tags"), label("追加済みのタグ", "Added Tags")]) {
    const th = element("th", text); th.setAttribute("scope", "col"); headings.append(th);
  }
  thead.append(headings); table.append(thead);
  const tbody = element("tbody");
  for (const result of report.results) {
    const row = element("tr"); row.dataset.level = result.level;
    const kind = element("th", result.kind === "genre" ? label("ジャンル", "Genre") : label("言語", "Language"));
    kind.setAttribute("scope", "row");
    const setting = element("td", result.settingName || label("取得できませんでした", "Unavailable"));
    if (result.unspecified) setting.append(element("small", label("設定する必要があります", "A setting is required"), "mh-gder-error"));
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
    for (const text of result.added) added.append(element("div", text, "mh-gder-present"));
    if (result.noTags) added.append(element("small", result.kind === "genre"
      ? label("ジャンルタグを検出できませんでした", "No genre tags detected")
      : label("言語タグを検出できませんでした", "No language tags detected"), "mh-gder-error"));
    if (!added.childNodes.length) added.append(element("span", "-", "mh-gder-empty"));
    row.append(kind, setting, optional, added); tbody.append(row);
  }
  table.append(tbody); scroll.append(table); dialog.append(scroll);
}
