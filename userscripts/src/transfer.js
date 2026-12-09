// Remove abandoned transfers, including those whose tab was never opened.
for (const key of GM_listValues()) {
  if (key.startsWith(prefix)) {
    const value = GM_getValue(key);
    if (!value || Date.now() - value.createdAt > ttl) GM_deleteValue(key);
  }
}

if (location.origin === new URL(helperUrl).origin && location.pathname.startsWith("/modding-helper/")) {
  const token = new URLSearchParams(location.hash.slice(1)).get("osu-import");
  if (!/^[a-f0-9-]{36}$/.test(token || "")) return;
  const transfer = GM_getValue(keyFor(token));
  const showError = message => {
    const node = document.createElement("p");
    node.setAttribute("role", "alert");
    node.textContent = message;
    (document.querySelector(".drop-area") || document.body).after(node);
  };
  if (!transfer || Date.now() - transfer.createdAt > ttl) {
    showError(label("譜面データの有効期限が切れています。osu! のページから再実行してください。", "Beatmap transfer expired. Please retry from the osu! page."));
    return;
  }
  let sent = false;
  let finished = false;
  const stop = () => {
    finished = true;
    clearInterval(timer);
    clearTimeout(deadline);
    document.removeEventListener("modding-helper-import-state", receive);
  };
  function receive() {
    if (finished) return;
    const bridge = document.getElementById("modding-helper-import-bridge");
    if (!bridge || bridge.dataset.token !== token) return;
    if (bridge.dataset.state === "ready" && !sent) {
      sent = true;
      bridge.textContent = JSON.stringify(transfer.payload);
      bridge.dispatchEvent(new Event("modding-helper-import-data"));
    } else if (bridge.dataset.state === "complete" && sent) {
      GM_deleteValue(keyFor(token));
      stop();
      bridge.remove();
    } else if (bridge.dataset.state === "error") stop();
  }
  document.addEventListener("modding-helper-import-state", receive);
  // Read persistent state as well as events, so either side may start first.
  const timer = setInterval(receive, 250);
  const deadline = setTimeout(() => {
    stop();
    showError(label("連携がタイムアウトしました。スクリプトと Web 版の両方を更新し、osu! のページから再実行してください。", "Import timed out. Update both the userscript and web app, then retry from osu!."));
  }, 60000);
  receive();
  return;
}
