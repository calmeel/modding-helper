function mount() {
  const match = location.pathname.match(/^\/beatmapsets\/(\d+)\/?$/);
  const host = document.querySelector(".beatmapset-header__buttons");
  const existing = document.getElementById("modding-helper-launch");
  if (!match || !host) { existing?.remove(); return; }
  if (existing?.dataset.setId === match[1] && host.contains(existing)) return;
  existing?.remove();
  const wrapper = document.createElement("div");
  wrapper.id = "modding-helper-launch";
  wrapper.dataset.setId = match[1];
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn-osu-big btn-osu-big--beatmapset-header";
  button.title = label("taiko 全難易度を Modding Helper で開く", "Open all taiko difficulties in Modding Helper");
  const content = document.createElement("span");
  content.className = "btn-osu-big__content";
  const left = document.createElement("span");
  left.className = "btn-osu-big__left";
  const text = document.createElement("span");
  text.className = "btn-osu-big__text-top";
  text.textContent = "modding helper";
  left.append(text);
  const icon = document.createElement("span");
  icon.className = "btn-osu-big__icon";
  icon.setAttribute("aria-hidden", "true");
  const check = document.createElement("i");
  check.className = "fas fa-check fa-fw";
  icon.append(check);
  content.append(left, icon);
  button.append(content);
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  status.style.cssText = "display:block;font-size:12px;max-width:300px;white-space:normal";
  wrapper.append(button, status);
  host.append(wrapper);
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      status.textContent = label("難易度一覧を取得中…", "Fetching difficulties…");
      const setId = Number(wrapper.dataset.setId);
      // Fetch a fresh snapshot: embedded JSON can be stale after SPA navigation.
      const html = await fetchText(`https://osu.ppy.sh/beatmapsets/${setId}`);
      const page = new DOMParser().parseFromString(html, "text/html");
      const set = JSON.parse(page.querySelector("#json-beatmapset")?.textContent || "null");
      if (set?.id !== setId || !Array.isArray(set.beatmaps)) throw new Error(label("難易度一覧を取得できませんでした。", "Could not read the difficulty list."));
      const maps = set.beatmaps.filter(map => map.mode === "taiko" || map.mode_int === 1);
      if (!maps.length) throw new Error(label("taiko の難易度がありません。", "No taiko difficulties found."));
      if (maps.length > 256) throw new Error("Too many difficulties.");
      const intervalMs = maps.length < 10 ? 250 : 1000;
      const payload = { setId, maps: [] };
      let size = 0;
      for (const map of maps) {
        if (!Number.isSafeInteger(map.id) || map.id <= 0) throw new Error("Invalid beatmap ID.");
        status.textContent = label(`譜面を取得中… ${payload.maps.length + 1}/${maps.length}`, `Fetching beatmaps… ${payload.maps.length + 1}/${maps.length}`);
        const text = await fetchText(`https://osu.ppy.sh/osu/${map.id}`, intervalMs);
        if (!/^\uFEFF?osu file format v\d+/.test(text) || !/^Mode\s*:\s*1\s*$/m.test(text)) throw new Error(label("taiko 譜面を取得できませんでした。再実行してください。", "Could not fetch a taiko beatmap. Please retry."));
        size += text.length;
        if (text.length > 10 * 1024 * 1024 || size > 32 * 1024 * 1024) throw new Error("Beatmap set is too large.");
        payload.maps.push({ id: map.id, text });
      }
      const token = crypto.randomUUID();
      GM_setValue(keyFor(token), { createdAt: Date.now(), payload });
      try {
        GM_openInTab(`${helperUrl}#osu-import=${token}`, { active: true, insert: true });
      } catch (error) {
        GM_deleteValue(keyFor(token));
        throw error;
      }
      status.textContent = label(`${maps.length} 難易度を取得しました。`, `Fetched ${maps.length} difficulties.`);
    } catch (error) {
      status.textContent = label("取得失敗: ", "Import failed: ") + error.message;
    } finally {
      button.disabled = false;
    }
  });
}
