// Render the actual formatters and styles in Chromium, then measure delimiters
// with DOM Ranges rather than reusing the application's width calculation.
// Run: node tests/smoke/text-table-widths.cjs [path-to-chrome-or-edge]
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "../..");
const out = path.join(root, "electron/dist-verify/text-table-widths");
fs.mkdirSync(out, { recursive: true });
const browser = process.argv[2] || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const source = file => fs.readFileSync(path.join(root, file), "utf8");
const files = ["app/i18n.js", "app/formatters/common.js", "checks/spread/difficulty.js",
  "checks/spread/scrollSpeedCheck.js", "app/formatters/spread/order.js",
  "app/formatters/spread/scroll.js", "app/formatters/misc/file.js", "app/formatters/kiai/compare.js"];

function renderAndMeasure() {
  const names = ["Kantan", "Δ–— Ω ё Ł", "e\u0301 Oni", "日本語の難易度", "ｶﾝﾀﾝ", "👩‍💻 Oni"];
  const results = names.map((name, index) => ({ fileName: `song [${name}].osu`,
    actualFileName: `${name}<&>.osu`, matches: true, noteCount: 100 + index * 17,
    totalDuration: 18592, hasImplicitKiaiEnd: index === 1 }));
  const event = { beforeSpeed: 932, afterSpeed: 1720, delta: 788, ratio: 1.845, gapMs: 684 };
  const group = { items: results.slice(1).map(result => ({ fileName: result.fileName, event })) };
  const t = key => window.i18n[document.documentElement.lang][key];
  const cases = [
    ["Scroll speed Progression", formatSpreadScrollSpeedProgressionEventTable(group, results)],
    ["Scroll change consistency", formatSpreadScrollChangeConsistencyTable(group, results)],
    ["Note counts and recommended ranges", formatSpreadNoteCountTable(results, t)],
    ["Unicode filenames", formatOsuFileNameSummaryTable(results, t)],
    ["Kiai duration lower bounds", formatKiaiDurationTable(results, t)],
    ["Order with excluded difficulties", formatSpreadDiffOrderTable(results, t, null, {}, [results[1].fileName])]
  ];
  for (const [title, html] of cases) {
    const section = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = title;
    section.append(heading);
    const content = document.createElement("div");
    content.innerHTML = html.startsWith("<pre>") ? html : `<pre>${html}</pre>`;
    section.append(content);
    document.body.append(section);
  }
  document.fonts.ready.then(() => {
    const measurements = [];
    for (const section of document.querySelectorAll("section")) {
      const pre = section.querySelector("pre");
      const nodes = [], walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
      let node, offset = 0;
      while ((node = walker.nextNode())) {
        nodes.push({ node, offset });
        offset += node.length;
      }
      const rectAt = index => {
        const entry = nodes.find(entry => entry.offset <= index && index < entry.offset + entry.node.length);
        const range = document.createRange();
        range.setStart(entry.node, index - entry.offset);
        range.setEnd(entry.node, index - entry.offset + 1);
        return range.getBoundingClientRect();
      };
      let start = 0;
      const rows = pre.textContent.split("\n").map(line => {
        const divider = /^-+(?:\+-+)+$/.test(line);
        const markers = Array.from(line.matchAll(divider ? /\+/g : /\|/g), match => rectAt(start + match.index).x);
        start += line.length + 1;
        return { markers, divider };
      }).filter(row => row.markers.length);
      const reference = rows[0].markers;
      const errors = rows.flatMap(row => row.markers.map((x, i) => Math.abs(x - reference[i])));
      measurements.push({ title: section.querySelector("h2").textContent,
        maxErrorPx: Math.max(...errors), rows: rows.length,
        font: getComputedStyle(pre).fontFamily, fontSize: getComputedStyle(pre).fontSize });
    }
    const result = document.createElement("script");
    result.id = "measurements";
    result.type = "application/json";
    result.textContent = JSON.stringify(measurements);
    document.body.append(result);
  });
}

for (const mode of ["web", "electron"]) {
  for (const lang of ["ja", "en"]) {
    for (const size of [13, 16]) {
      const name = `${mode}-${lang}-${size}`;
      const file = path.join(out, `${name}.html`);
      const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8">
        <title>Plain text table alignment</title>
        <style>${source("app/main.css")}${source("app/styles/controls.css")}${source("app/styles/comparisons.css")}
        ${mode === "electron" ? source("electron/inject/base.css") : ""}
        body{padding:16px}pre{font-size:${size}px;white-space:pre;margin:0}h2{font-size:16px;margin:16px 0 8px}
        section{margin-bottom:20px}section+section{border-top:1px solid #555}</style>
        <script>${files.map(source).join("\n").replaceAll("</script>", "<\\/script>")}</script>
        <body><script>(${renderAndMeasure.toString()})();</script></body></html>`;
      fs.writeFileSync(file, html);
      const profile = fs.mkdtempSync(path.join(os.tmpdir(), "modding-table-test-"));
      const args = ["--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
        `--user-data-dir=${profile}`, "--virtual-time-budget=2000", "--window-size=1500,1700", "--dump-dom"];
      if (mode === "electron" && lang === "ja" && size === 13) {
        args.push(`--screenshot=${path.join(out, "tables.png")}`);
      }
      args.push(pathToFileURL(file).href);
      const run = spawnSync(browser, args, { encoding: "utf8", windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
      assert.equal(run.status, 0, run.error?.message || run.stderr);
      const match = run.stdout.match(/<script id="measurements" type="application\/json">(.*?)<\/script>/s);
      assert.ok(match, `No render measurements: ${run.stdout.slice(-1000)}`);
      const measurements = JSON.parse(match[1]);
      for (const item of measurements) {
        console.log(`${name}: ${item.title}: ${item.maxErrorPx.toFixed(3)} px`);
        assert.ok(item.maxErrorPx <= 0.75, JSON.stringify(item));
      }
      fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(measurements, null, 2));
    }
  }
}
