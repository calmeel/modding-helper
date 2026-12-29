// Render the actual formatters and styles in Chromium, then measure delimiters
// with DOM Ranges rather than reusing the application's width calculation.
// Run: node tests/smoke/text-table-widths.cjs [path-to-chrome-or-edge]
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawnSync } = require("node:child_process");
const { startSmokeRun } = require("../helpers/smokeRun.cjs");

const root = path.resolve(__dirname, "../..");
const out = startSmokeRun({ output: path.join(root, "electron/dist-verify/text-table-widths") });
if (!out) return;
const browser = process.argv[2] || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const source = file => fs.readFileSync(path.join(root, file), "utf8");
const files = ["app/i18n.js", "app/formatters/common.js", "checks/spread/difficulty.js",
  "checks/spread/scrollSpeedCheck.js", "app/formatters/spread/order.js",
  "app/formatters/spread/scroll.js", "app/formatters/misc/file.js", "app/formatters/kiai/compare.js",
  "app/formatters/misc/earlyNote.js", "app/formatters/sv/sliderSettings.js", "app/formatters/volume/compare.js",
  "checks/sv/barlineCheck.js", "app/formatters/sv/barline.js", "app/formatters/sv/unappliedSv.js",
  "app/electron/taikoTiming.js", "app/electron/taikoNotes.js",
  "app/electron/taikoSpreadView.js", "app/electron/spectrogram.js",
  "app/formatters/notes/clapWhistle.js", "app/formatters/notes/coordinates.js",
  "app/formatters/notes/offset.js", "app/formatters/spread/density.js"];

function renderAndMeasure() {
  const names = ["Kantan", "Δ–— Ω ё Ł", "e\u0301 Oni", "日本語の難易度", "ｶﾝﾀﾝ", "👩‍💻 Oni"];
  const results = names.map((name, index) => ({ fileName: `song [${name}].osu`,
    actualFileName: `${name}<&>.osu`, matches: true, noteCount: 100 + index * 17,
    totalDuration: 18592, hasImplicitKiaiEnd: index === 1 }));
  const event = { beforeSpeed: 932, afterSpeed: 1720, delta: 788, ratio: 1.845, gapMs: 684 };
  const group = { items: results.slice(1).map(result => ({ fileName: result.fileName, event })) };
  const t = key => window.i18n[document.documentElement.lang][key];
  const cases = [
    ["Clap and whistle summary", formatClapWhistleSummaryTable(results.map(result => ({
      ...result, counts: { whistle: 1, clap: 2, both: 3 }
    })), t)],
    ["Coordinate summary", formatMultipleCoordinateResults(results.map(result => ({
      ...result, counts: { center: 10, other: 1 }, issues: []
    })), t)],
    ["Offset summary", formatOffsetSnapSummary(results.map(result => ({
      ...result, summary: { snapped: 10, shifted: 1, unknown: 0, status: 'resnap', usedSnaps: [4], resnapDivisor: 4 }
    })), t)],
    ["Density summary", formatSpreadDensityGroupTable({
      measuresByFileName: new Map(results.map(result => [result.fileName, { noteCount: 10 }]))
    }, results, t)],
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
    setResultHtml(content, html.startsWith("<pre>") ? html : `<pre>${html}</pre>`);
    section.append(content);
    document.body.append(section);
  }
  document.fonts.ready.then(() => {
    const measurements = [];
    const japanese = document.documentElement.lang === "ja";
    const fontErrors = [];
    const probe = document.createElement("div");
    probe.innerHTML = '<span id="etb-title">osu!taiko Modding Helper<span id="etb-title-suffix"> for Desktop</span></span><div id="etb-nav"><button>Check</button></div><h3>表示 ABC</h3><button>ボタン ABC</button><input><select><option>選択 ABC</option></select><textarea></textarea>';
    document.body.append(probe);
    for (const element of [document.body, ...probe.querySelectorAll("*")]) {
      const family = getComputedStyle(element).fontFamily;
      const mixed = family.includes("Consolas") && family.includes("Meiryo");
      if (japanese ? !family.startsWith("Arial") : mixed) fontErrors.push(`Unexpected UI font on ${element.tagName}`);
    }
    probe.remove();
    if (getAppCanvasFont("bold 12px Arial, sans-serif").includes("Meiryo") !== japanese) {
      fontErrors.push("Canvas font does not follow the language");
    }
    const canvasLabels = [];
    const originalFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
      canvasLabels.push({ text: String(text), font: this.font });
      return originalFillText.call(this, text, ...args);
    };
    try {
      const canvas = document.createElement("canvas");
      Object.defineProperties(canvas, { clientWidth: { value: 900 }, clientHeight: { value: 300 } });
      drawTaikoSpread(canvas, [{ name: 'Preview Oni', red: [], notes: [
        { time: 1000, kind: 'don', combo: 1, vel: 0.3 }
      ] }], 1000, { noteInfo: 'combo' });
      drawTaikoSpectrogram(canvas, { cols: 2, bins: 3, nyquist: 22050, duration: 2,
        floorDb: -120, ceilDb: 0, mag: [0, 0, 1, 0, 0, 0] });
    } finally {
      CanvasRenderingContext2D.prototype.fillText = originalFillText;
    }
    for (const text of ['Preview Oni', '22.05 kHz', '00:00', '0 dB']) {
      const label = canvasLabels.find(label => label.text === text);
      if (!label) fontErrors.push(`Missing Canvas label: ${text}`);
      else if (japanese && (!label.font.includes('Arial') || label.font.includes('Consolas'))) {
        fontErrors.push(`Canvas label is not Arial: ${text}`);
      } else if (!japanese && !label.font.endsWith('sans-serif')) {
        fontErrors.push(`English Canvas font changed: ${text}`);
      }
    }
    const language = document.documentElement.lang;
    document.documentElement.lang = "ja";
    if (visibleWidth("Δ") !== 1 || visibleWidth("ABC日本語") !== 9) fontErrors.push("Japanese glyph widths are incorrect");
    document.documentElement.lang = "en";
    if (visibleWidth("Δ") !== 1 || visibleWidth("ABC日本語") !== 9) fontErrors.push("English glyph widths changed");
    document.documentElement.lang = language;
    const textProbe = document.createElement("pre");
    document.body.append(textProbe);
    const original = '日本語 ABC e\u0301 カ\u3099 👩‍💻 <&>';
    const linkLabel = 'DMCA通知（2022年）';
    setResultHtml(textProbe, `<span class="result-warn">${escapeHtml(original)}</span><a href="#copy">${linkLabel}</a>`);
    if (!getComputedStyle(textProbe).fontFamily.replaceAll('"', '').startsWith("Consolas")) fontErrors.push("Output lost its Consolas font");
    const expectedText = original + linkLabel;
    if (textProbe.textContent !== expectedText || textProbe.innerText !== expectedText) fontErrors.push("Display padding changed the text");
    const selection = window.getSelection();
    const selectedRange = document.createRange();
    selectedRange.selectNodeContents(textProbe);
    selection.removeAllRanges();
    selection.addRange(selectedRange);
    if (selection.toString() !== expectedText) fontErrors.push("Display padding changed copied text");
    selection.removeAllRanges();
    const cellCount = textProbe.querySelectorAll('.text-grid-cell').length;
    if (cellCount) fontErrors.push("Ordinary text or links were split into character cells");
    if (textProbe.querySelector('a').firstChild?.nodeType !== Node.TEXT_NODE ||
        textProbe.querySelector('a').childNodes.length !== 1) fontErrors.push("Reference link is not continuous text");
    if (getComputedStyle(textProbe.querySelector('a')).textDecorationLine !== 'underline') {
      fontErrors.push("Reference link lost its underline");
    }
    const tableProbe = document.createElement("pre");
    document.body.append(tableProbe);
    setResultHtml(tableProbe, formatTextTable(`<span class="result-warn">${escapeHtml(original)}</span>` +
      `<a href="#copy">${linkLabel}</a>${formatSectionTitle('日本語の見出し')}`));
    if (tableProbe.querySelector('a .text-grid-cell, h3 .text-grid-cell')) {
      fontErrors.push("Link or heading inside a table was split into character cells");
    }
    const tableCellCount = tableProbe.querySelectorAll('.text-grid-cell').length;
    applyMonospaceTextLayout(textProbe);
    applyMonospaceTextLayout(tableProbe);
    if (textProbe.querySelectorAll('.text-grid-cell').length !== cellCount ||
        tableProbe.querySelectorAll('.text-grid-cell').length !== tableCellCount) fontErrors.push("Repeated formatting nested cells");
    if (japanese) {
      const cell = tableProbe.querySelector('.text-grid-cell');
      const glyph = document.createRange();
      glyph.selectNodeContents(cell);
      const size = parseFloat(getComputedStyle(textProbe).fontSize);
      if (Math.abs(glyph.getBoundingClientRect().width - size) > 0.2) fontErrors.push("Japanese glyph was resized");
      if (cell.getBoundingClientRect().width <= glyph.getBoundingClientRect().width) fontErrors.push("Japanese table cell has no padding");
      if (getComputedStyle(cell).color !== 'rgb(251, 188, 4)') fontErrors.push("Cell lost its warning colour");
    } else if (tableCellCount) fontErrors.push("English output was padded");
    tableProbe.remove();
    textProbe.remove();
    for (const section of document.querySelectorAll("section")) {
      const pre = section.querySelector("pre");
      for (const cell of pre.querySelectorAll('.text-grid-cell')) {
        if (!cell.closest('.text-table') || cell.closest('a, h1, h2, h3, h4, h5, h6')) {
          fontErrors.push("Character layout escaped the table scope");
        }
      }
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
      const styleErrors = [...fontErrors];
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
        const markerIndex = line.search(divider ? /\+/ : /\|/);
        const y = markerIndex >= 0 ? rectAt(start + markerIndex).y : null;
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
        return { markers, divider, y };
      }).filter(row => row.markers.length);
      const lineGaps = rows.slice(1).map((row, index) => row.y - rows[index].y);
      if (japanese && title === "Note counts and recommended ranges" &&
          Math.max(...lineGaps) - Math.min(...lineGaps) > 0.05) {
        styleErrors.push(`Uneven Japanese row spacing: ${lineGaps}`);
      }
      const reference = rows[0].markers;
      const errors = rows.flatMap(row => row.markers.map((x, i) => Math.abs(x - reference[i])));
      measurements.push({ title: section.querySelector("h2").textContent,
        maxErrorPx: Math.max(...errors), rows: rows.length, styleErrors, lineGaps,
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
        ${mode === "electron" ? ["base.css", "titlebar.css", "titlebarOverrides.css"].map(file => source(`electron/inject/${file}`)).join("\n") : ""}
        body{padding:16px}pre{font-size:${size}px;white-space:pre;margin:0}h2{font-size:16px;margin:16px 0 8px}
        section{margin-bottom:20px}section+section{border-top:1px solid #555}</style>
        <script>${files.map(source).join("\n").replaceAll("</script>", "<\\/script>")}</script>
        <body><script>(${renderAndMeasure.toString()})();</script></body></html>`;
      fs.writeFileSync(file, html);
      const profile = fs.mkdtempSync(path.join(out, "profile-"));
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
