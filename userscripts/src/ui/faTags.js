function renderFaTags(dialog, report, element) {
  if (!report.visible) return;
  const title = element("h3", label("FAタグ", "FA tag"));
  title.id = "modding-helper-fa-section";
  dialog.append(title);
  dialog.append(element("small", label(
    "FAバッジの有無で自動判定しています。誤っている場合は、FA曲リストに載っているかどうかで手動確認してください。",
    "Automatically checked using the FA badge. If the result is incorrect, manually check whether the track is in the Featured Artist catalogue."), "mh-fa-notice"));
  if (report.unavailable) {
    dialog.append(element("p", label("FAバッジまたはタグの情報を取得できませんでした。手動で確認してください。",
      "FA badge or Tags information is unavailable. Please verify manually."), "mh-gder-warn"));
    return;
  }
  const scroll = element("div", undefined, "mh-gder-scroll");
  const table = element("table");
  table.id = "modding-helper-fa-table";
  table.setAttribute("aria-labelledby", title.id);
  const thead = element("thead");
  const headings = element("tr");
  for (const text of [label("種類", "Type"), label("osu!webでのFAバッジの有無", "FA badge on osu!web"),
    ...(report.hasBadge ? [label("追加必須のタグ", "Required Tags"), label("追加可能なタグ", "Optional Tags")]
      : [label("削除必須のタグ", "Tags to Remove")])]) {
    const th = element("th", text); th.setAttribute("scope", "col"); headings.append(th);
  }
  thead.append(headings); table.append(thead);
  const tbody = element("tbody");
  const row = element("tr"); row.dataset.level = report.level;
  const kind = element("th", label("FAタグ", "FA tag"), "mh-gder-role");
  kind.setAttribute("scope", "row");
  row.append(kind, element("td", report.hasBadge ? label("あり", "Present") : label("なし", "Absent")));
  if (report.hasBadge) {
    for (const [words, missingClass, missingTitle] of [
      [["featured", "artist"], "mh-gder-error", label("追加が必要", "Required")],
      [["fa"], "mh-gder-warn", label("追加可能", "Optional")],
    ]) {
      const cell = element("td");
      for (const word of words) {
        if (cell.childNodes.length) cell.append(document.createTextNode(" "));
        const present = report.tags.has(word);
        const token = element("span", word, present ? "mh-gder-present" : missingClass);
        token.title = present ? label("追加済み", "Present") : missingTitle;
        cell.append(token);
      }
      row.append(cell);
    }
  } else {
    const cell = element("td");
    for (const tag of report.removed) {
      if (cell.childNodes.length) cell.append(document.createTextNode(" "));
      const token = element("span", tag, "mh-gder-error");
      token.title = label("削除が必要", "Must be removed"); cell.append(token);
    }
    row.append(cell);
  }
  tbody.append(row); table.append(tbody); scroll.append(table); dialog.append(scroll);
}
