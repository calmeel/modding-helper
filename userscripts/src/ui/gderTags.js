let gderUi = null;

function findGderTagsHeading() {
  const found = heading => {
    for (const row of document.querySelectorAll("[data-mh-gder-fallback]")) row.remove();
    return heading;
  };
  for (const row of document.querySelectorAll(".beatmapset-info__row")) {
    if (row.hasAttribute("data-mh-gder-fallback")) continue;
    const heading = row.querySelector(".beatmapset-info__header");
    if (!heading) continue;
    if (/^(マッパータグ|Mapper tags)$/i.test(heading.textContent.trim())) return found(heading);
    // Mapper tag links use a plain q value; user tags/source use tag=/source=.
    // This also locates the heading when osu! is displayed in another language.
    const links = [...row.querySelectorAll("a.beatmapset-info__link")];
    if (links.length && links.every(link => {
      const url = new URL(link.href, location.href);
      const query = url.searchParams.get("q");
      return url.pathname === "/beatmapsets" && query !== null && !/^(tag|source)=/.test(query);
    })) return found(heading);
  }
  // osu! hides the entire mapper tag row when there are no tags.
  const metadata = document.querySelector(".beatmapset-info__row--half")?.parentElement;
  if (!metadata) return null;
  const existing = metadata.querySelector("[data-mh-gder-fallback] .beatmapset-info__header");
  if (existing) return existing;
  const row = document.createElement("div");
  row.className = "beatmapset-info__row";
  row.setAttribute("data-mh-gder-fallback", "");
  const heading = document.createElement("h3");
  heading.className = "beatmapset-info__header beatmapset-info__header--sticky";
  heading.textContent = label("マッパータグ", "Mapper tags");
  row.append(heading);
  metadata.append(row);
  return heading;
}

function installGderStyles() {
  if (document.getElementById("modding-helper-gder-style")) return;
  const style = document.createElement("style");
  style.id = "modding-helper-gder-style";
  style.textContent = `
    #modding-helper-gder-button { display:inline-flex; align-items:center; justify-content:center;
      width:26px; height:26px; padding:2px; margin-left:8px; vertical-align:middle;
      border:0; border-radius:50%; background:#ffffff0d; cursor:pointer; color:#ffd36b; }
    #modding-helper-gder-button:hover { background:#ffffff24; }
    #modding-helper-gder-button:focus-visible { outline:2px solid currentColor; outline-offset:3px; }
    #modding-helper-gder-button[data-level="error"] { color:#ff7d91; }
    #modding-helper-gder-button[data-level="ok"] { color:#96d88d; }
    #modding-helper-gder-button[aria-busy="true"] { display:none; }
    #modding-helper-gder-dialog { box-sizing:border-box; width:min(960px,calc(100vw - 32px));
      max-height:85vh; padding:24px; border:1px solid #ffffff26; border-radius:12px;
      background:#272e33; color:#fff; box-shadow:0 20px 80px #0009; font:inherit; font-size:13px; line-height:1.6; }
    #modding-helper-gder-dialog::backdrop { background:#10151acc; }
    #modding-helper-gder-dialog .mh-gder-head { position:relative; display:flex; align-items:center; gap:12px; margin-bottom:12px; padding-right:38px; }
    #modding-helper-gder-dialog .mh-gder-title { display:flex; flex:1; align-items:baseline; flex-wrap:wrap; gap:6px 12px; min-width:0; }
    #modding-helper-gder-dialog h2 { margin:0; font-size:18px; color:#fff; white-space:nowrap; }
    #modding-helper-gder-dialog .mh-gder-legend { font-size:12px; }
    #modding-helper-gder-dialog .mh-gder-author { font-size:11px; color:#b0bec7; white-space:nowrap; }
    #modding-helper-gder-dialog .mh-gder-author a { text-decoration:none; }
    #modding-helper-gder-dialog h3 { margin:20px 0 10px; font-size:15px; color:#fff; }
    #modding-helper-gder-dialog button { padding:5px 12px; border:1px solid #ffffff30;
      border-radius:6px; color:#fff; background:#ffffff0d; cursor:pointer; font:inherit; flex-shrink:0; }
    #modding-helper-gder-dialog button:disabled { opacity:.5; cursor:wait; }
    #modding-helper-gder-dialog .mh-gder-close { position:absolute; top:0; right:0;
      display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px;
      padding:0; border:0; background:transparent; font-size:26px; line-height:1; }
    #modding-helper-gder-dialog .mh-gder-close:hover { background:#ffffff18; }
    #modding-helper-gder-dialog .mh-gder-scroll { overflow-x:auto; }
    #modding-helper-gder-dialog table { width:100%; min-width:630px; table-layout:fixed; border-collapse:collapse; text-align:left; }
    #modding-helper-gder-dialog th:first-child { width:12%; }
    #modding-helper-gder-dialog th:nth-child(2) { width:27%; }
    #modding-helper-gder-dialog .mh-gder-role { white-space:nowrap; }
    #modding-helper-gder-dialog th { background:#ffffff08; color:#d0d9df; font-weight:600; }
    #modding-helper-gder-dialog td, #modding-helper-gder-dialog th { padding:8px 12px; border-bottom:1px solid #ffffff18; vertical-align:top; }
    #modding-helper-gder-dialog td { overflow-wrap:anywhere; }
    #modding-helper-gder-dialog a { color:#a4def5; }
    #modding-helper-gder-dialog small { display:block; font-size:11px; color:#b0bec7; }
    #modding-helper-gder-dialog .mh-gder-library { margin:-6px 0 10px; }
    #modding-helper-gder-dialog .mh-fa-notice { margin:-6px 0 10px; }
    #modding-helper-gder-dialog .mh-gder-error { color:#ff7d91; }
    #modding-helper-gder-dialog .mh-gder-warn { color:#ffd36b; }
    #modding-helper-gder-dialog .mh-gder-present { color:#fff; }
    #modding-helper-gder-dialog .mh-gder-empty { color:#89959d; }
    @media(max-width:600px) {
      #modding-helper-gder-dialog { padding:14px; }
      #modding-helper-gder-dialog .mh-gder-head { flex-wrap:wrap; }
      #modding-helper-gder-dialog .mh-gder-title { flex-basis:100%; }
    }
  `;
  document.head.append(style);
}

function setGderButtonState(state, level, message) {
  state.button.dataset.level = level;
  state.button.title = message;
  state.button.setAttribute("aria-label", label("タグチェック: ", "Tags check: ") + message);
  state.button.replaceChildren();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "22"); svg.setAttribute("height", "22");
  svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8"); svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round"); svg.setAttribute("aria-hidden", "true");
  const circle = document.createElementNS(svg.namespaceURI, "circle");
  circle.setAttribute("cx", "12"); circle.setAttribute("cy", "12"); circle.setAttribute("r", "9");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", level === "ok" ? "m7.5 12 3 3 6-6" : level === "error"
    ? "m9 9 6 6 M15 9l-6 6" : "M12 7.5v5 M12 16h.01");
  svg.append(circle, path); state.button.append(svg);
}

function gderIsCurrent(state) {
  return gderUi === state && state.button.isConnected &&
    location.pathname.replace(/\/$/, "") === `/beatmapsets/${state.setId}`;
}

function disposeGderUi() {
  if (!gderUi) return;
  if (gderUi.dialog.open) gderUi.dialog.close();
  gderUi.dialog.remove(); gderUi.button.remove(); gderUi = null;
}

let gderPageJsonSnapshot = { text: null, signature: "" };

function getGderPageSignature(heading) {
  const text = document.querySelector("#json-beatmapset")?.textContent || "";
  if (text !== gderPageJsonSnapshot.text) {
    let signature = text;
    try {
      const set = JSON.parse(text);
      const identity = user => user && [user.id, user.username, user.is_deleted];
      signature = JSON.stringify([set.id, set.user_id, identity(set.user),
        set.related_users?.map(identity), set.tags, set.genre_id, set.genre, set.language_id, set.language, set.track_id,
        set.beatmaps?.map(map => [map.id, map.user_id, map.owners?.map(identity)])]);
    } catch { /* A missing or incomplete page JSON must not prevent DOM updates. */ }
    gderPageJsonSnapshot = { text, signature };
  }
  const values = nodes => [...nodes].map(node => [node.textContent, node.getAttribute("href")]);
  return JSON.stringify([
    values(heading.parentElement.querySelectorAll("a.beatmapset-info__link")),
    values(document.querySelectorAll(".beatmapset-info__row--half a.beatmapset-info__link")),
    values(document.querySelectorAll(".beatmapset-header .beatmapset-mapping__user, .beatmapset-header__diff-extra a[href*='/users/']")),
    document.querySelector(".beatmapset-header .beatmapset-badge--featured_artist")?.getAttribute("href") || "",
    gderPageJsonSnapshot.signature,
  ]);
}

function mountGderTags() {
  mountGenreLanguageSettings();
  const match = location.pathname.match(/^\/beatmapsets\/(\d+)\/?$/);
  const heading = match ? findGderTagsHeading() : null;
  if (!heading) mountMapperTagHighlights(null);
  if (!match) { disposeGderUi(); return; }
  if (!heading) { disposeGderUi(); return; }
  const signature = getGderPageSignature(heading);
  const currentReport = gderUi?.setId === Number(match[1]) && heading.contains(gderUi.button) &&
    gderUi.signature === signature && !gderUi.loading && !gderUi.error ? gderUi.report : null;
  mountMapperTagHighlights(heading, currentReport);
  if (gderUi?.setId === Number(match[1]) && heading.contains(gderUi.button)) {
    if (gderUi.signature !== signature) { gderUi.signature = signature; refreshGderTags(gderUi); }
    return;
  }
  disposeGderUi(); installGderStyles();
  const button = document.createElement("button");
  button.id = "modding-helper-gder-button"; button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-controls", "modding-helper-gder-dialog");
  const dialog = document.createElement("dialog");
  dialog.id = "modding-helper-gder-dialog";
  dialog.setAttribute("aria-labelledby", "modding-helper-gder-title");
  const state = { button, dialog, heading, setId: Number(match[1]), signature, request: 0 };
  gderUi = state;
  button.addEventListener("click", () => { if (!dialog.open) dialog.showModal(); });
  dialog.addEventListener("click", event => {
    const box = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
  });
  dialog.addEventListener("close", () => { if (gderIsCurrent(state)) button.focus(); });
  heading.append(button); document.body.append(dialog);
  refreshGderTags(state);
}

async function refreshGderTags(state) {
  const request = ++state.request;
  state.loading = true;
  mountMapperTagHighlights(state.heading);
  state.button.setAttribute("aria-busy", "true");
  renderGderDialog(state);
  try {
    const set = await fetchBeatmapset(state.setId);
    if (!gderIsCurrent(state) || request !== state.request) return;
    state.report = checkGderTags(set);
    state.faReport = checkFaTags(set);
    state.genreLanguageReport = checkGenreLanguageTags(set); state.error = null;
  } catch (error) {
    if (!gderIsCurrent(state) || request !== state.request) return;
    state.report = null; state.genreLanguageReport = null; state.faReport = null; state.error = error.message;
  } finally {
    if (gderIsCurrent(state) && request === state.request) {
      state.loading = false;
      mountMapperTagHighlights(state.heading, state.error ? null : state.report);
      const { level, message } = getGderButtonStatus(state);
      setGderButtonState(state, level, message);
      state.button.setAttribute("aria-busy", "false");
      renderGderDialog(state);
    }
  }
}

function getGderButtonStatus(state) {
  const { report, genreLanguageReport, faReport } = state;
  const levels = [report?.level || "warn", genreLanguageReport?.level || "warn", faReport?.level || "warn"];
  const level = levels.includes("error") ? "error" : levels.includes("warn") ? "warn" : "ok";
  const needsManualCheck = !report || !genreLanguageReport || !faReport ||
    report.results.some(result => result.reason) ||
    genreLanguageReport.results.some(result => result.unavailable) || faReport.unavailable;
  const message = level === "error" ? label("修正が必要です", "Changes are required")
    : needsManualCheck ? label("手動確認が必要です", "Manual verification is required")
      : level === "warn" ? label("追加可能なタグがあります", "Optional tags are available")
        : label("問題は見つかりませんでした", "No issues found");
  return { level, message };
}

function renderGderDialog(state) {
  const { dialog, report } = state;
  dialog.replaceChildren();
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const head = element("div", undefined, "mh-gder-head");
  const titleGroup = element("div", undefined, "mh-gder-title");
  const title = element("h2", label("タグチェック", "Tags check"));
  title.id = "modding-helper-gder-title";
  const credit = element("span", undefined, "mh-gder-author");
  const author = element("a", "Vanity8");
  author.href = "https://osu.ppy.sh/users/12029122";
  author.target = "_blank"; author.rel = "noopener noreferrer";
  credit.append(document.createTextNode("by "), author);
  const legend = element("span", undefined, "mh-gder-legend");
  legend.append(
    element("span", label("白：追加済み", "White: present"), "mh-gder-present"),
    document.createTextNode(" ／ "),
    element("span", label("赤：追加必須", "Red: required"), "mh-gder-error"),
    document.createTextNode(" ／ "),
    element("span", label("黄：追加可能", "Yellow: optional"), "mh-gder-warn"));
  titleGroup.append(title, credit, legend);
  head.append(titleGroup);
  if (state.error && !state.loading) {
    const refresh = element("button", label("再確認", "Refresh"), "mh-gder-retry");
    refresh.type = "button";
    refresh.addEventListener("click", () => refreshGderTags(state));
    head.append(refresh);
  }
  const close = element("button", "×", "mh-gder-close");
  close.setAttribute("aria-label", label("閉じる", "Close"));
  close.title = label("閉じる", "Close");
  close.type = "button"; close.addEventListener("click", () => dialog.close());
  head.append(close); dialog.append(head);
  if (state.loading || state.error) {
    const status = element("p", state.loading
      ? label("ジャンル・言語と全モードの制作者・タグを確認中…", "Checking genre, language, mappers and Tags across all modes…")
      : label("手動で確認してください。取得失敗: ", "Please verify manually. Could not fetch data: ") + state.error);
    status.setAttribute("role", "status"); dialog.append(status);
  }
  if (dialog.open && !dialog.contains(document.activeElement)) close.focus();
  if (state.loading || !report) return;
  if (state.genreLanguageReport) renderGenreLanguageTags(dialog, state.genreLanguageReport, element);
  const sectionTitle = element("h3", label("GDerタグ", "GDer tag"));
  sectionTitle.id = "modding-helper-gder-section";
  dialog.append(sectionTitle);
  const libraryInfo = element("small", undefined, "mh-gder-library");
  const libraryLink = element("a", label("こちら", "here"));
  libraryLink.href = "https://calmeel.github.io/modding-helper/docs/" + label("gderTagLibrary.html", "gderTagLibrary.en.html");
  libraryLink.target = "_blank"; libraryLink.rel = "noopener noreferrer";
  libraryInfo.append(document.createTextNode(label("検出可能なGDerタグのライブラリーは", "The library of detectable GDer tags is available ")),
    libraryLink, document.createTextNode(label("", ".")));
  dialog.append(libraryInfo);
  const scroll = element("div", undefined, "mh-gder-scroll");
  const table = element("table"); const thead = element("thead"); const tr = element("tr");
  table.setAttribute("aria-labelledby", sectionTitle.id);
  for (const text of [label("種類", "Role"), label("ユーザー名", "Username"),
    label("追加必須のタグ", "Required Tags"), label("追加可能なタグ", "Optional Tags")]) {
    const th = element("th", text); th.setAttribute("scope", "col"); tr.append(th);
  }
  thead.append(tr); table.append(thead); const tbody = element("tbody");
  const orderedResults = [
    ...report.results.filter(result => result.role === "host"),
    ...report.results.filter(result => result.role === "guest")
      .sort((a, b) => a.username.localeCompare(b.username, "en", { sensitivity: "base" })),
  ];
  const shownRoles = new Set();
  for (const result of orderedResults) {
    const row = element("tr"); row.dataset.level = result.level;
    if (!shownRoles.has(result.role)) {
      const roleCell = element("th", result.role === "host" ? label("ホスト", "Host") : label("ゲスト", "Guest"), "mh-gder-role");
      roleCell.setAttribute("scope", "row");
      roleCell.rowSpan = orderedResults.filter(person => person.role === result.role).length;
      row.append(roleCell);
      shownRoles.add(result.role);
    }
    const nameCell = element("td");
    const name = element(result.userId ? "a" : "span", result.username || label("作成者不明", "Unknown mapper"));
    if (result.userId) {
      name.href = `https://osu.ppy.sh/users/${result.userId}`; name.target = "_blank"; name.rel = "noopener noreferrer";
    }
    nameCell.append(name);
    if (result.reason) {
      const reason = result.reason === "deleted-account" ? label("削除されたアカウントです。", "This account has been deleted.")
        : result.reason === "unregistered" ? label("ライブラリーに登録されていないユーザー名です。", "This username is not registered in the library.")
        : result.reason === "missing-name" ? label("ユーザー名を取得できません。", "Username unavailable.")
          : label("ライブラリーに登録されたユーザー名と異なります。直近でユーザー名が変更された可能性があります。", "The username differs from the library entry. It may have changed recently.");
      nameCell.append(element("small", reason + label("手動で確認してください。", " Please verify manually."), "mh-gder-warn"));
    }
    row.append(nameCell);
    for (const kind of ["required", "optional"]) {
      const cell = element("td");
      if (result.reason === "deleted-account") {
        cell.append(element("span", "-", "mh-gder-empty"));
        row.append(cell);
        continue;
      }
      if (!result.fields[kind].length) cell.append(element("span", "-", "mh-gder-empty"));
      else for (const field of result.fields[kind]) {
        const line = element("div");
        for (const part of field.text.split(/(\s+)/u)) {
          if (!part) continue;
          if (/^\s+$/u.test(part)) line.append(document.createTextNode(part));
          else {
            const present = report.tags.has(part.toLowerCase());
            const token = element("span", part, present ? "mh-gder-present" : kind === "required" ? "mh-gder-error" : "mh-gder-warn");
            token.title = present ? label("追加済み", "Present") : kind === "required" ? label("追加が必要", "Required") : label("追加可能", "Optional");
            line.append(token);
          }
        }
        cell.append(line);
      }
      row.append(cell);
    }
    tbody.append(row);
  }
  table.append(tbody); scroll.append(table); dialog.append(scroll);
  if (state.faReport) renderFaTags(dialog, state.faReport, element);
}
