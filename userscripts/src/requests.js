// Allow short bursts for small sets, but bound all requests in this tab to
// 60 per rolling minute, across button clicks and SPA navigation.
const requestTimes = [];
let lastRequestFinishedAt = null;
let retryNotBefore = 0;
let requestQueue = Promise.resolve();
function fetchText(url, intervalMs = 1000) {
  const request = requestQueue.then(async () => {
    while (true) {
      const now = Date.now();
      while (requestTimes.length && requestTimes[0] <= now - 60000) requestTimes.shift();
      const nextRequestAt = Math.max(
        lastRequestFinishedAt === null ? 0 : lastRequestFinishedAt + intervalMs,
        retryNotBefore,
        requestTimes.length >= 60 ? requestTimes[0] + 60000 : 0
      );
      if (nextRequestAt <= now) break;
      await new Promise(resolve => setTimeout(resolve, nextRequestAt - now));
    }
    requestTimes.push(Date.now());
    try {
      const response = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      retryNotBefore = Date.now() + 1000;
      throw error;
    } finally {
      lastRequestFinishedAt = Date.now();
    }
  });
  requestQueue = request.catch(() => {});
  return request;
}

async function fetchBeatmapset(setId) {
  const html = await fetchText(`https://osu.ppy.sh/beatmapsets/${setId}`);
  const page = new DOMParser().parseFromString(html, "text/html");
  const set = JSON.parse(page.querySelector("#json-beatmapset")?.textContent || "null");
  if (set?.id !== setId || !Array.isArray(set.beatmaps)) {
    throw new Error(label("難易度一覧を取得できませんでした。", "Could not read the difficulty list."));
  }
  return set;
}
