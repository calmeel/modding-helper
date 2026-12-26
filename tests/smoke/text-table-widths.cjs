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
  "app/formatters/spread/scroll.js", "app/formatters/misc/file.js", "app/formatters/kiai/compare.js",
  "app/formatters/misc/earlyNote.js", "app/formatters/sv/sliderSettings.js", "app/formatters/volume/compare.js",
  "checks/sv/barlineCheck.js", "app/formatters/sv/barline.js", "app/formatters/sv/unappliedSv.js"];

function renderAndMeasure() {
  const names = ["Kantan", "Δ–— Ω ё Ł", "e\u0301 Oni", "日本語の難易度", "ｶﾝﾀﾝ", "👩‍💻 Oni"];
  const results = names.map((name, index) => ({ fileName: `song [${name}].osu`,
    actualFileName: `${name}<&>.osu`, matches: true, noteCount: 100 + index * 17,
    totalDuration: 18592, hasImplicitKiaiEnd: index === 1 }));
  const event = { beforeSpeed: 932, afterSpeed: 1720, delta: 788, ratio: 1.845, gapMs: 684 };
  const group = { items: results.slice(1).map(result => ({ fileName: result.fileName, event })) };
  const t = key => window.i18n[document.documentElement.lang][key];
  const cases = [
    ["Scroll speed Progression", formatSpreadScrollSpeedProgressionEventTable(group, results, t)],
    ["Scroll change consistency", formatSpreadScrollChangeConsistencyTable(group, results, t)],
    ["Note counts and recommended ranges", formatSpreadNoteCountTable(results, t)],
    ["Unicode filenames", formatOsuFileNameSummaryTable(results, t)],
    ["Kiai duration lower bounds", formatKiaiDurationTable(results, t)],
    ["Order with excluded difficulties", formatSpreadDiffOrderTable(results, t, null, {}, [results[1].fileName])],
    ["Missing OD/HP and comparison targets", formatSpreadOdHpTable([
      { fileName: "[Kantan].osu", od: 4, hp: 7 }, { fileName: "[Oni].osu", od: null, hp: Infinity }
    ], t)],
    ["Early note: no target versus calculation error", formatEarlyNoteSummaryTable([
      { fileName: "[Kantan].osu", level: "none", firstHitTime: null, bpm: null, sv: null, visibleTime: null, positionPercent: null },
      { fileName: "[Oni].osu", level: "error", firstHitTime: 1000, bpm: null, sv: null, visibleTime: null, positionPercent: null }
    ], t)],
    ["Slider settings: unavailable and invalid values", formatSliderSettingsSummaryTable([
      { fileName: "[Kantan].osu", tripletRatio: 0, sliderMultiplier: null, sliderTickRate: NaN, expectedTickRate: 1, issues: [] },
      { fileName: "[Oni].osu", tripletRatio: 0, sliderMultiplier: 1.4, sliderTickRate: 1, expectedTickRate: 1, issues: [] }
    ], t)],
    ["Volume: unavailable and invalid values", formatVolumeCompareResult({ results: [{ start: 0, end: 1000, diff: 100, states: [
      { fileName: "[Kantan].osu", volume: null }, { fileName: "[Futsuu].osu", volume: 0 }, { fileName: "[Oni].osu", volume: Infinity }
    ] }] }, t)],
    ["Scroll speed: data and calculation errors", formatSpreadScrollSpeedSummaryTable([
      { fileName: "[Kantan].osu", scrollSpeed: { sliderMultiplier: 1.4, summary: null, summaryUnavailableReason: "noObjects" } },
      { fileName: "[Oni].osu", scrollSpeed: { sliderMultiplier: 1.4, summary: null, summaryUnavailableReason: "timingUnavailable" } }
    ], t)],
    ["Rapid scroll change labels", formatSpreadRapidScrollChanges([
      { fileName: "[Kantan].osu", scrollSpeed: { rapidChanges: [
        { fromTime: 1000, toTime: 1001, beforeSpeed: 100, afterSpeed: 300, delta: 200, absDelta: 200, ratio: 3, gapMs: 1 },
        { fromTime: 2000, toTime: 2100, beforeSpeed: 1200, afterSpeed: 2000, delta: 800, absDelta: 800, ratio: 1.67, gapMs: 100 }
      ] } }
    ], t)],
    ["Barline scroll difference labels", formatBarlineNoteBarlineSeparationLines({ detachedBarlines: [
      { barlineTime: 1000, noteTime: 1001, barlineSpeed: 20, noteSpeed: 25, delta: 5, clients: ["stable"] },
      { barlineTime: 2000.25, noteTime: 2001, barlineSpeed: 200.25, noteSpeed: 300.5, delta: 100.25, clients: ["stable", "lazer"] }
    ] }, t).join("\n")],
    ["Unapplied SV difference labels", formatMultipleUnappliedSvResults([
      { fileName: "[Oni].osu", barlineIssues: [], noteIssues: [
        { targetType: "note", targetTime: 1000, greenTime: 1001, offset: 1, targetGreenLine: { beatLength: -100 }, greenLine: { beatLength: -80 } },
        { targetType: "note", targetTime: 2000.25, greenTime: 2012, offset: 11.75, targetGreenLine: { beatLength: -50 }, greenLine: { beatLength: -100 } }
      ] }
    ], t)]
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
      const styleErrors = [];
      const title = section.querySelector("h2").textContent;
      const japanese = document.documentElement.lang === "ja";
      if (title === "Note counts and recommended ranges") {
        const label = japanese ? "推奨範囲:" : "Recommended:";
        if (!pre.textContent.includes(label)) styleErrors.push("Missing localized recommended range");
        if (japanese && /recommended:/i.test(pre.textContent)) styleErrors.push("Untranslated recommended range");
      }
      if (title === "Slider settings: unavailable and invalid values") {
        const label = japanese ? "推奨:" : "Expected:";
        if (!pre.textContent.includes(label)) styleErrors.push("Missing localized slider recommendation");
        if (japanese && pre.textContent.includes("Expected:")) styleErrors.push("Untranslated slider recommendation");
      }
      const colourAt = index => getComputedStyle(nodes.find(entry =>
        entry.offset <= index && index < entry.offset + entry.node.length).node.parentElement).color;
      const eventTable = /Scroll speed Progression|Scroll change consistency/.test(section.querySelector("h2").textContent);
      if (eventTable) {
        for (const span of pre.querySelectorAll(".ok")) {
          if (span.textContent !== "-") styleErrors.push("Only missing hyphens should be gray");
        }
      }
      let start = 0;
      const rows = pre.textContent.split("\n").map(line => {
        const divider = /^-+(?:\+-+)+$/.test(line);
        const markers = Array.from(line.matchAll(divider ? /\+/g : /\|/g), match => rectAt(start + match.index).x);
        for (const match of line.matchAll(/\bOK\b/g)) {
          if (colourAt(start + match.index) !== "rgb(154, 160, 166)") styleErrors.push("OK is not gray");
        }
        for (const label of [t("resultDataUnavailable"), t("resultCalculationError")]) {
          for (let index = line.indexOf(label); index !== -1; index = line.indexOf(label, index + label.length)) {
            if (colourAt(start + index) !== "rgb(255, 107, 107)") styleErrors.push("Error message is not red");
          }
        }
        if (eventTable) {
          for (const match of line.matchAll(/\|/g)) {
            if (colourAt(start + match.index) !== getComputedStyle(pre).color) styleErrors.push("Delimiter colour changed");
          }
        }
        start += line.length + 1;
        return { markers, divider };
      }).filter(row => row.markers.length);
      const reference = rows[0].markers;
      const errors = rows.flatMap(row => row.markers.map((x, i) => Math.abs(x - reference[i])));
      measurements.push({ title: section.querySelector("h2").textContent,
        maxErrorPx: Math.max(...errors), rows: rows.length, styleErrors,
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
        `--user-data-dir=${profile}`, "--virtual-time-budget=2000", "--window-size=1500,3300", "--dump-dom"];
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
        assert.deepEqual(item.styleErrors, [], JSON.stringify(item));
      }
      fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(measurements, null, 2));
    }
  }
}
