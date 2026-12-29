// Test the web app in a real browser, without Electron or a preload bridge.
// node tests/smoke/browser-smoke.cjs [absolute path to Chrome/Edge]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const { withTimeout } = require('../helpers/wait.cjs');
const { createSmokeReport, snapshotExpression } = require('../helpers/smokeReport.cjs');
const { startSmokeRun } = require('../helpers/smokeRun.cjs');
const JSZip = require('jszip');
const root = path.resolve(__dirname, '../..');
const output = startSmokeRun({ output: path.join(root, 'electron', 'dist-verify', 'browser-smoke') });
if (!output) return;
const profile = fs.mkdtempSync(path.join(output, 'profile-'));
const executable = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const report = createSmokeReport({ output, name: 'browser', metadata: { executable, profile } });
let failurePromise;
const beatmap = `osu file format v14
[General]
AudioFilename: audio.ogg
PreviewTime:1000
Mode:1
[Metadata]
Title:Browser regression test
Artist:Test
Creator:Test
Version:Oni
BeatmapID:123
BeatmapSetID:456
[Difficulty]
HPDrainRate:5
CircleSize:5
OverallDifficulty:5
ApproachRate:5
SliderMultiplier:1.4
SliderTickRate:1
[Events]
0,0,"bg.png",0,0
[TimingPoints]
0,500,4,1,0,100,1,0
1000,-100,4,1,0,100,0,1
[HitObjects]
256,192,1000,1,0,0:0:0:0:
256,192,1500,1,2,0:0:0:0:
256,192,2000,1,8,0:0:0:0:
`;
const osuFile = path.join(output, 'Browser [Oni].osu');
const oszFile = path.join(output, 'Browser.osz');
fs.writeFileSync(osuFile, beatmap);
const errors = [];
const failedAssets = [];
let browser;
let browserLaunchError;
let browserStderr = '';
let socket;
let id = 0;
const pending = new Map();
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const target = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  // Match the published static site: no access to node_modules or Electron files.
  if (!target.startsWith(root + path.sep) || !/^\/(index\.html|app\/|checks\/|images\/|docs\/|third-party\/jszip\/)/.test(pathname === '/' ? '/index.html' : pathname)) {
    response.writeHead(404).end(); return;
  }
  fs.readFile(target, (error, data) => {
    if (error) { response.writeHead(404).end(); return; }
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon' };
    response.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
    response.end(data);
  });
});
async function until(predicate, description) {
  for (let i = 0; i < 300; i++) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${description}`);
}
function command(method, params = {}) {
  return new Promise((resolve, reject) => {
    const messageId = ++id;
    pending.set(messageId, { resolve, reject });
    socket.send(JSON.stringify({ id: messageId, method, params }));
  });
}
async function evaluate(expression) {
  const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function selectFile(filePath, expectedName) {
  const { root: document } = await command('DOM.getDocument');
  const { nodeId } = await command('DOM.querySelector', { nodeId: document.nodeId, selector: '#fileInput' });
  await command('DOM.setFileInputFiles', { nodeId, files: [filePath] });
  await evaluate(`document.getElementById('fileInput').dispatchEvent(new Event('change')); true`);
  await until(async () => await evaluate('window.__loadedDiffs?.[0]?.fileName') === expectedName, expectedName);
}
async function run() {
  report.checkpoint('browser/startup');
  const zip = new JSZip();
  zip.file('日本語テスト [Oni].osu', beatmap);
  zip.file('audio.ogg', fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'silence.ogg')));
  zip.file('bg.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));
  fs.writeFileSync(oszFile, await zip.generateAsync({ type: 'nodebuffer' }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = spawn(executable, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  browser.stderr.on('data', data => { browserStderr = (browserStderr + data).slice(-16384); });
  browser.on('error', error => { browserLaunchError = error; errors.push(error.message); });
  await until(() => {
    if (browserLaunchError) throw browserLaunchError;
    if (browser.exitCode !== null || browser.signalCode !== null) {
      throw new Error(`Browser exited before debugger startup (code=${browser.exitCode}, signal=${browser.signalCode}). ${browserStderr}`);
    }
    return fs.existsSync(path.join(profile, 'DevToolsActivePort'));
  }, 'browser debugger');
  const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args.map(arg => arg.description || arg.value).join(' '));
    } else if (message.method === 'Network.responseReceived') {
      const response = message.params.response;
      if (response.status >= 400 && /127\.0\.0\.1|jszip/.test(response.url)) failedAssets.push(response);
    }
  };
  await command('Runtime.enable'); await command('Page.enable'); await command('Network.enable');
  await command('Network.setBlockedURLs', { urls: ['https://cdn.jsdelivr.net/*'] });
  const version = await command('Browser.getVersion');
  // Previously saved visibility settings must not restore the retired tab.
  await command('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (!localStorage.getItem('moddingHelperVisibleTabs')) {
      localStorage.setItem('moddingHelperVisibleTabs', JSON.stringify({ timeline: true }));
    }`
  });
  for (const pageUrl of [`http://127.0.0.1:${server.address().port}/`, pathToFileURL(path.join(root, 'index.html')).href]) {
    report.checkpoint((pageUrl.startsWith('http') ? 'http' : 'file') + '/startup-settings');
    await command('Page.navigate', { url: pageUrl });
    await until(async () => await evaluate(`document.readyState === 'complete' && typeof JSZip === 'function' && typeof window.__loadModdingHelperFile === 'function'`), 'web initialization and bundled ZIP library');
    assert.equal(await evaluate('typeof window.electronAPI'), 'undefined');
    assert.equal(await evaluate(`document.querySelectorAll(
      '.tab-visibility-toggle[data-target-tab="timeline"], .tab-button[data-tab="timeline"], #tab-timeline, #timelineRunButton'
    ).length`), 0);
    assert.equal(await evaluate('typeof require'), 'undefined');
    assert.equal(await evaluate(`document.querySelectorAll(
      '.tab-visibility-toggle[data-target-tab="offsetWaveform"], .tab-button[data-tab="offsetWaveform"], #tab-offsetWaveform, #offsetWaveformCanvas'
    ).length`), 0);
    assert.equal(await evaluate(`document.querySelectorAll('template[data-disabled-tool="offsetWaveform"]').length`), 3);
    for (const manual of ['docs/docs.html', 'docs/docs-en.html']) {
      const html = fs.readFileSync(path.join(root, manual), 'utf8');
      assert.equal(await evaluate(`(() => {
        const doc = new DOMParser().parseFromString(${JSON.stringify(html)}, 'text/html');
        return doc.querySelectorAll('[data-doc-tab="offsetWaveform"], [data-doc-tab-panel="offsetWaveform"]').length;
      })()`), 0, 'manual does not offer the disabled tool');
    }
    await evaluate(`localStorage.setItem('moddingHelperVisibleTabs', JSON.stringify({ offsetWaveform: true }));
      applyTabVisibilitySettings(); true`);
    assert.equal(await evaluate(`document.getElementById('tab-offsetWaveform')`), null);
    assert.equal(await evaluate('JSZip.version'), '3.10.2');
    assert.equal(await evaluate(`getNativeFilePath(new File(['test'], 'test.osu'))`), '');
    assert.equal(await evaluate(`document.querySelector('script[src*="jszip"]').src`), new URL('third-party/jszip/jszip.min.js', pageUrl).href);
    for (const language of ['Ja', 'Ja', 'En', 'En']) {
      await evaluate(`document.getElementById('lang${language}').click(); true`);
      const docsPath = language === 'Ja' ? 'docs/docs.html' : 'docs/docs-en.html';
      assert.equal(await evaluate(`document.getElementById('manualLink').href`), new URL(docsPath, pageUrl).href);
    }
    await evaluate(`document.getElementById('langJa').click();
      document.getElementById('toggleTabSettings').focus();
      document.getElementById('toggleTabSettings').click(); true`);
    assert.equal(await evaluate(`document.getElementById('tabSettingsModal').matches(':modal')`), true);
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.tab-settings-group legend'), el => el.textContent)`),
      ['ノーツ', 'Kiai', 'SV', 'ボリューム', 'メタデータ', 'スプレッド比較', 'その他', 'ツール']);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.tab-settings-group [data-electron-only]')).display`), 'none');
    await evaluate(`document.querySelector('.tab-visibility-toggle[data-target-tab="clapWhistle"]').click(); true`);
    assert.equal(await evaluate(`document.querySelector('.tab-button[data-tab="clapWhistle"]').classList.contains('hidden-tab')`), true);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('moddingHelperVisibleTabs')).clapWhistle`), false);

    if (pageUrl.startsWith('http')) {
      for (const [name, width, height] of [['desktop', 1280, 900], ['mobile', 390, 740]]) {
        await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        assert.equal(await evaluate(`(() => {
          const r = document.getElementById('tabSettingsModal').getBoundingClientRect();
          const panel = document.getElementById('tabSettingsPanel');
          return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
            panel.scrollWidth <= panel.clientWidth;
        })()`), true, `${name} settings fit the viewport`);
        const screenshot = await command('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(output, `settings-${name}.png`), Buffer.from(screenshot.data, 'base64'));
      }
      await command('Emulation.clearDeviceMetricsOverride');
    }
    await evaluate(`document.getElementById('closeTabSettings').click(); true`);
    assert.equal(await evaluate(`document.getElementById('tabSettingsModal').open`), false);
    assert.equal(await evaluate('document.activeElement.id'), 'toggleTabSettings');
    await evaluate('window.__browserSmokeBeforeReload = true; true');
    await command('Page.reload');
    await until(async () => await evaluate(`!window.__browserSmokeBeforeReload && document.readyState === 'complete' && typeof window.__loadModdingHelperFile === 'function'`), 'settings persistence after reload');
    assert.equal(await evaluate(`document.querySelector('.tab-visibility-toggle[data-target-tab="clapWhistle"]').checked`), false);
    await evaluate(`document.getElementById('toggleTabSettings').click();
      document.querySelector('.tab-visibility-toggle[data-target-tab="clapWhistle"]').click(); true`);
    await command('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(async () => await evaluate(`!document.getElementById('tabSettingsModal').open`), 'Escape closes settings');
    await evaluate(`document.getElementById('toggleTabSettings').click(); true`);
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: 2, y: 2, button: 'left', clickCount: 1 });
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 2, y: 2, button: 'left', clickCount: 1 });
    assert.equal(await evaluate(`document.getElementById('tabSettingsModal').open`), false);
    await evaluate(`document.getElementById('langEn').click(); true`);
    console.log('PASS grouped settings dialog, saved visibility, close button, Escape and backdrop');
    report.checkpoint((pageUrl.startsWith('http') ? 'http' : 'file') + '/files-charts');
    await selectFile(osuFile, path.basename(osuFile));
    await until(async () => await evaluate(`!document.getElementById('openBeatmapPage').disabled && document.getElementById('output').textContent.includes('Oni')`), 'osu results');
    report.checkpoint((pageUrl.startsWith('http') ? 'http' : 'file') + '/metadata-consistency');
    const separatorCounts = {};
    for (const scenario of ['mismatch', 'matching', 'single']) {
      await evaluate(`(async () => {
        const zip = new JSZip();
        const base = ${JSON.stringify(beatmap)}.replace('Artist:Test', 'Artist:Test\\nArtistUnicode:Test')
          .replace('Title:Browser regression test', 'Title:Browser regression test\\nTitleUnicode:Browser regression test\\nSource:Example series\\nTags:example rhythm');
        zip.file('Metadata [Oni].osu', base);
        if (${JSON.stringify(scenario)} !== 'single') {
          const second = base.replace('Version:Oni', 'Version:Muzukashii');
          zip.file('Metadata [Muzukashii].osu', ${JSON.stringify(scenario)} === 'mismatch'
            ? second.replaceAll('Artist:Test', 'Artist:Other').replaceAll('ArtistUnicode:Test', 'ArtistUnicode:Other')
              .replaceAll('Browser regression test', 'Other title').replace('Source:Example series', 'Source:Other series')
              .replace('Tags:example rhythm', 'Tags:example other') : second);
        }
        await window.__loadModdingHelperFile(new File([await zip.generateAsync({ type: 'uint8array' })], 'Metadata.osz'));
      })()`);
      assert.equal(await evaluate('window.__loadedDiffs.length'), scenario === 'single' ? 1 : 2);
      for (const language of ['ja', 'en']) {
        await evaluate(`document.getElementById('lang${language === 'ja' ? 'Ja' : 'En'}').click(); true`);
        for (const key of ['artist', 'title', 'tag', 'source']) {
          const result = await evaluate(`(() => {
            document.querySelector('.tab-button[data-tab="metadata"][data-bn-subtab-target="metadata-${key}"]').click();
            const output = document.getElementById('${key}Output');
            const t = name => window.i18n.${language}[name];
            const next = '${key}' === 'source' ? 'sourceCheckTitle' : '${key}' === 'tag' ? 'tagSpacingCheck' : 'metadataSymbolRomanisationCheck';
            const text = output.textContent;
            const rect = output.getBoundingClientRect();
            return {
              visible: rect.width > 0 && rect.height > 0 && getComputedStyle(output).visibility === 'visible',
              heading: text.includes(t('${key}ConsistencyCheck')),
              mismatch: text.includes(t('${key}MismatchFound')),
              success: text.includes(t('${key}NoMismatch')) || text.includes(t('diffConsistencySingle')),
              otherChecks: text.includes(t(next)),
              separators: output.querySelectorAll('.result-separator-line').length
            };
          })()`);
          assert.equal(result.visible, true, `${key} output is visible`);
          assert.equal(result.heading, scenario === 'mismatch', `${key} ${scenario} ${language} heading`);
          assert.equal(result.mismatch, scenario === 'mismatch', `${key} ${scenario} ${language} result`);
          assert.equal(result.success, false);
          assert.equal(result.otherChecks, true);
          if (scenario === 'mismatch') separatorCounts[key] = result.separators;
          else assert.equal(result.separators, separatorCounts[key] - 1, `${key} separator hidden`);
          if (pageUrl.startsWith('http') && language === 'ja') {
            await evaluate(`document.getElementById('${key}Output').scrollIntoView({ block: 'start' }); true`);
            const screenshot = await command('Page.captureScreenshot', { format: 'png' });
            fs.writeFileSync(path.join(output, `metadata-${key}-${scenario}.png`), Buffer.from(screenshot.data, 'base64'));
          }
        }
      }
    }
    console.log('PASS metadata consistency headings, results and separators for matching, mismatched and single Diffs in Japanese and English');
    await selectFile(osuFile, path.basename(osuFile));
    report.checkpoint((pageUrl.startsWith('http') ? 'http' : 'file') + '/files-charts-continued');
    assert.deepEqual(await evaluate(`document.getElementById('shiftOutput').textContent.split('\\n').find(line => line.startsWith('[Oni]') && line.includes(' | ')).split(' | ').slice(1, 4).map(cell => cell.trim())`), ['3', '0', '0']);
    await evaluate(`document.querySelector('.tab-button[data-tab="shift1ms"]').click(); true`);
    assert.equal(await evaluate(`document.querySelector('#shiftOutput table') === null && document.getElementById('shiftOutput').tagName === 'PRE'`), true);
    if (pageUrl.startsWith('http')) {
      await evaluate(`(() => {
        const t = key => window.i18n.ja[key] || key;
        const times = [[480, 240, 120], [480, 240, 160, 120, 81], [480, 240, 160, 120, 80, 61], [480, 96, 481]];
        const names = ['Kantan', 'Futsuu', 'Muzukashii', 'Oni'];
        const results = times.map((values, i) => runOffset1msCheck(
          '[TimingPoints]\\n0,480,4,1,0,100,1,0\\n[HitObjects]\\n' + values.map(time => '256,192,' + time + ',1,0').join('\\n'),
          '[' + names[i] + '].osu'
        ));
        document.getElementById('shiftOutput').innerHTML = formatMultipleShiftResults(results, t);
        document.getElementById('shiftOutput').scrollIntoView();
      })()`);
      const screenshot = await command('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(output, 'offset-summary.png'), Buffer.from(screenshot.data, 'base64'));
    }
    const stamp = await evaluate(`document.querySelector('.timestamp-link')?.getAttribute('href')`);
    assert.match(stamp, /^osu:\/\/edit\//);
    await selectFile(oszFile, '日本語テスト [Oni].osu');
    await until(async () => await evaluate('!!window.__loadedAudio?.url'), 'archive audio blob');
    assert.ok(await evaluate('window.__loadedAudio.durationMs > 0'), 'archive audio duration');
    assert.equal(await evaluate('window.__loadedDiffs.length'), 1);
    for (const tab of ['doubleBarline', 'kiaiCompare', 'spread']) {
      await evaluate(`document.querySelector('.tab-button[data-tab="${tab}"]').click(); true`);
      assert.equal(await evaluate(`document.getElementById('tab-${tab}').classList.contains('active')`), true);
    }
    for (const language of ['Ja', 'En']) {
      await evaluate(`document.getElementById('lang${language}').click();
        document.querySelector('.tab-button[data-tab="barline"]').click(); true`);
      const alignment = await evaluate(`(() => {
        const output = document.getElementById('barlineOutput');
        const previous = output.innerHTML;
        const t = key => window.i18n.${language.toLowerCase()}[key] || key;
        const completed = runBarlineCheck(
          '[TimingPoints]\\n0.2,250,4,1,0,80,1,0\\n1005.8,500,4,1,0,80,1,0\\n' +
          '[HitObjects]\\n256,192,3000,1,0', '[Complement].osu');
        setResultHtml(output, formatMultipleBarlineResults([completed], t));
        const rows = Array.from(output.querySelectorAll('.result-error'));
        const result = {
          notices: output.querySelectorAll('.result-note').length,
          gaps: completed.doubleBarlines.map(issue => issue.gap),
          prefixes: rows.map(row => row.textContent.split('00:01:000')[0]),
          positions: rows.map(row => row.querySelector('.timestamp-link').getBoundingClientRect().left)
        };
        output.innerHTML = previous;
        return result;
      })()`);
      assert.deepEqual(alignment.prefixes, ['[osu!stable] ', '[osu!lazer]  ']);
      assert.equal(alignment.gaps.length, 2);
      assert.equal(alignment.gaps[0], 5);
      assert.ok(Math.abs(alignment.gaps[1] - 5.6) < 1e-7);
      assert.equal(alignment.notices, 0, 'separate rows shared by both clients do not show the notice');
      assert.ok(Math.abs(alignment.positions[0] - alignment.positions[1]) < 0.1,
        `${language} barline timestamps align: ${alignment.positions}`);
      const speedLayout = await evaluate(`(() => {
        const output = document.getElementById('barlineOutput');
        const previous = output.innerHTML;
        const t = key => window.i18n.${language.toLowerCase()}[key] || key;
        const makeResult = beat => runBarlineCheck(
          '[Difficulty]\\nSliderMultiplier:1.4\\n[TimingPoints]\\n' +
          '0,500,4,1,0,80,1,0\\n94925,266.666666666667,4,1,0,80,1,0\\n' +
          '98125,266.666666666667,4,1,0,80,1,8\\n' +
          '98126,' + beat + ',4,1,0,80,1,0\\n[HitObjects]\\n256,192,98140,1,0',
          '[Speed].osu');
        const first = makeResult('266.666666666667');
        const second = makeResult('250');
        setResultHtml(output, formatMultipleBarlineResults([{
          ...first, doubleBarlines: [...first.doubleBarlines, ...second.doubleBarlines]
        }], t));
        const rows = Array.from(output.querySelectorAll('.text-table > .result-warn, .text-table > .result-error')).filter(el =>
          el.textContent.startsWith('[osu!lazer]') && el.querySelector('.timestamp-link'));
        const result = rows.map(row => {
          const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          const pipes = [];
          while (walker.nextNode()) {
            const node = walker.currentNode;
            for (let i = 0; i < node.length; i++) {
              if (node.textContent[i] !== '|') continue;
              const range = document.createRange();
              range.setStart(node, i); range.setEnd(node, i + 1);
              pipes.push(range.getBoundingClientRect().left);
            }
          }
          return { pipes, error: row.classList.contains('result-error'),
            warning: row.classList.contains('result-warn'),
            color: getComputedStyle(row).color, text: row.textContent };
        });
        const notice = output.querySelector('.result-note');
        const layout = {
          rows: result,
          noticeCount: output.querySelectorAll('.result-note').length,
          noticeText: notice?.textContent,
          noticeFollowingWhitespace: notice?.nextSibling?.textContent,
          expectedNotice: t('barlineSingleClientNotice'),
          noticeAfterHeading: output.querySelector('.result-section-title').nextElementSibling === notice,
          noticeColor: notice && getComputedStyle(notice).color
        };
        output.innerHTML = previous;
        return layout;
      })()`);
      assert.equal(speedLayout.noticeCount, 1);
      assert.equal(speedLayout.noticeText, speedLayout.expectedNotice);
      assert.equal(speedLayout.noticeFollowingWhitespace, '\n\n');
      assert.equal(speedLayout.noticeAfterHeading, true);
      const speedRows = speedLayout.rows;
      assert.equal(speedRows.length, 2);
      assert.deepEqual(speedRows.map(row => row.error), [false, true]);
      assert.deepEqual(speedRows.map(row => row.warning), [true, false]);
      assert.notEqual(speedRows[0].color, speedRows[1].color);
      assert.notEqual(speedLayout.noticeColor, speedRows[1].color);
      assert.ok(speedRows[1].text.includes('+61.25 px/s'));
      for (let column = 0; column < 4; column++) {
        assert.equal(speedRows[0].pipes.length, 4);
        assert.equal(speedRows[1].pipes.length, 4);
        assert.ok(Math.abs(speedRows[0].pipes[column] - speedRows[1].pipes[column]) < 0.1,
          language + ' double-barline speed column ' + column + ' aligns');
      }
      const negativeOutput = await evaluate(`(() => {
        const output = document.getElementById('barlineOutput');
        const previous = output.innerHTML;
        const t = key => window.i18n.${language.toLowerCase()}[key] || key;
        const result = runBarlineCheck(
          '[TimingPoints]\\n-1000,500,4,1,0,80,1,0\\n-10,500,4,1,0,80,1,0\\n-9,500,4,1,0,80,1,0\\n' +
          '[HitObjects]\\n256,192,3000,1,0', 'negative.osu');
        output.innerHTML = formatBarlineDoubleBarlineLines(result, t).join('\\n');
        const row = output.querySelector('.result-error');
        const actual = { text: row?.textContent, visible: !!row?.getClientRects().length };
        output.innerHTML = previous;
        return actual;
      })()`);
      assert.ok(negativeOutput.visible);
      assert.ok(negativeOutput.text.includes('-00:00:010 -> -00:00:009'));
      const splitReasons = await evaluate(`(() => {
        const output = document.getElementById('barlineOutput');
        const previous = output.innerHTML;
        const t = key => window.i18n.${language.toLowerCase()}[key] || key;
        const result = runBarlineCheck(
          '[TimingPoints]\\n-1999.8,1500,4,1,0,80,1,0\\n1000,750,4,1,0,80,1,0\\n' +
          '4000.00000001,500,4,1,0,80,1,0\\n[HitObjects]\\n256,192,10000,1,0', 'hidden-common-pair.osu');
        setResultHtml(output, formatMultipleBarlineResults([result], t));
        const rows = Array.from(output.querySelectorAll('.result-error'));
        const bugNote = t('barlineNegativeStartDoubleMessage').replace('{message}', '');
        const overlapNote = t('barlineExactOverlapMessage').replace('{message}', '').replace(/[。.]$/, '');
        const actual = {
          clients: result.doubleBarlines.map(issue => issue.clients.join()),
          reasons: result.doubleBarlines.map(issue => issue.reason),
          counts: result.doubleBarlines.map(issue => issue.count),
          both: result.doubleBarlines.map(issue => issue.occursInBothClients),
          bugNotes: rows.map(row => row.textContent.includes(bugNote)),
          overlapNotes: rows.map(row => row.textContent.includes(overlapNote)),
          positions: rows.map(row => row.querySelector('.timestamp-link').getBoundingClientRect().left),
          notices: output.querySelectorAll('.result-note').length
        };
        output.innerHTML = previous;
        return actual;
      })()`);
      assert.deepEqual(splitReasons.clients, ['stable', 'lazer']);
      assert.deepEqual(splitReasons.reasons, ['stable-initial-overshoot', 'lazer-boundary']);
      assert.deepEqual(splitReasons.counts, [3, 2]);
      assert.deepEqual(splitReasons.both, [true, true]);
      assert.deepEqual(splitReasons.bugNotes, [true, false]);
      assert.deepEqual(splitReasons.overlapNotes, [true, true]);
      assert.equal(splitReasons.notices, 0);
      assert.ok(Math.abs(splitReasons.positions[0] - splitReasons.positions[1]) < 0.1);
      const splitCounts = await evaluate(`(() => {
        const output = document.getElementById('barlineOutput');
        const previous = output.innerHTML;
        const t = key => window.i18n.${language.toLowerCase()}[key] || key;
        const result = runBarlineCheck(
          '[TimingPoints]\\n0,250,4,1,0,80,1,0\\n1000,250,4,1,0,80,1,0\\n' +
          '1000,500,4,1,0,80,1,0\\n[HitObjects]\\n256,192,5000,1,0', 'coincident-reds.osu');
        setResultHtml(output, formatMultipleBarlineResults([result], t));
        const rows = Array.from(output.querySelectorAll('.result-error, .result-warn'));
        const actual = {
          clients: result.doubleBarlines.map(issue => issue.clients.join()),
          counts: result.doubleBarlines.map(issue => issue.count),
          messages: rows.map(row => row.textContent.includes(t('barlineSameTimeMultiple')
            .replace('{count}', '2').replace(/[。.]$/, ''))),
          rowCount: rows.length,
          lazerRows: rows.filter(row => row.textContent.startsWith('[osu!lazer]')).length,
          positions: rows.map(row => row.querySelector('.timestamp-link').getBoundingClientRect().left),
          notices: output.querySelectorAll('.result-note').length
        };
        output.innerHTML = previous;
        return actual;
      })()`);
      assert.deepEqual(splitCounts.clients, ['stable', 'lazer']);
      assert.deepEqual(splitCounts.counts, [2, 2]);
      assert.deepEqual(splitCounts.messages, [true, true]);
      assert.equal(splitCounts.rowCount, 2);
      assert.equal(splitCounts.lazerRows, 1);
      assert.ok(Math.abs(splitCounts.positions[0] - splitCounts.positions[1]) < 0.1);
    }
    console.log('PASS barline client labels, single-client notice, speed-column alignment and warning colours in Japanese and English');
    assert.equal(await evaluate('offsetWaveformChartState.initialized'), false);
    assert.equal(await evaluate('offsetWaveformChartState.audioContext'), null);
    report.checkpoint((pageUrl.startsWith('http') ? 'http' : 'file') + '/drop-import');
    // Exercise browser drag-and-drop with an in-memory File (no native path).
    await evaluate(`(() => {
      const files = new DataTransfer();
      files.items.add(new File([${JSON.stringify(beatmap)}], 'Dropped [Oni].osu'));
      document.querySelector('.drop-area').dispatchEvent(new DragEvent('drop', {dataTransfer: files, bubbles: true, cancelable: true}));
    })()`);
    await until(async () => await evaluate('window.__loadedDiffs?.[0]?.fileName') === 'Dropped [Oni].osu', 'browser drag and drop');
    if (pageUrl.startsWith('http')) {
      // Run the actual userscript in a different JS world from the app, as in a
      // browser extension. Test both startup orders with real DOM events and ZIPs.
      const { frameTree } = await command('Page.getFrameTree');
      const { executionContextId } = await command('Page.createIsolatedWorld', {
        frameId: frameTree.frame.id, worldName: 'userscript-bridge-test'
      });
      const isolated = async expression => {
        const result = await command('Runtime.evaluate', { expression, contextId: executionContextId,
          awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
        return result.result.value;
      };
      // Adapt only the deployment URL/path to the local smoke server.
      const userscript = fs.readFileSync(path.join(root, 'userscripts/modding-helper.user.js'), 'utf8')
        .replace('const helperUrl = "https://calmeel.github.io/modding-helper/";', `const helperUrl = ${JSON.stringify(pageUrl)};`)
        .replace('location.pathname.startsWith("/modding-helper/")', 'location.pathname.startsWith("/")');
      for (const appFirst of [true, false]) {
        await evaluate(`location.hash = 'osu-import=12345678-1234-1234-1234-123456789abc';
          document.getElementById('websiteImportStatus')?.remove(); true`);
        const startApp = () => evaluate(`setupWebsiteImport({ loadFile: window.__loadModdingHelperFile,
          t: key => window.i18n.en[key] || key }); true`);
        if (appFirst) await startApp();
        await isolated(`window.__bridgeDeleted = false;
          window.GM_listValues = () => [];
          window.GM_getValue = () => ({ createdAt: Date.now(), payload: { setId: 456, maps: [
            { id: 123, text: ${JSON.stringify(beatmap)} },
            { id: 124, text: ${JSON.stringify(beatmap)}.replace('BeatmapID:123', 'BeatmapID:124').replace('Version:Oni', 'Version:Kantan') }
          ] } });
          window.GM_deleteValue = () => { window.__bridgeDeleted = true; };
          ${appFirst ? userscript : userscript.replace('bridge.dispatchEvent(new Event("modding-helper-import-data"));', '/* Simulate a suppressed sandbox event. */')}
          true`);
        if (!appFirst) await startApp();
        await until(() => isolated('window.__bridgeDeleted'), `isolated userscript acknowledgment (appFirst=${appFirst})`);
        assert.equal(await evaluate(`document.getElementById('modding-helper-import-bridge')`), null);
      }
      assert.equal(await evaluate('window.__loadedDiffs.length'), 2);
      assert.equal(await evaluate(`document.getElementById('fileName').textContent`), '456 Test - Browser regression test');
      await evaluate(`document.getElementById('langJa').click(); true`);
      assert.equal(await evaluate(`document.getElementById('fileName').textContent`), '456 Test - Browser regression test');
      await evaluate(`document.getElementById('langEn').click(); true`);
      assert.equal(await evaluate('window.__loadedAudio'), null);
      assert.equal(await evaluate('location.hash'), '');
      assert.match(await evaluate(`document.getElementById('websiteImportStatus').textContent`), /2 taiko difficulties/);
      assert.match(await evaluate(`document.getElementById('fileCheckOutput').textContent`), /skipped/);
      assert.equal(await evaluate(`document.getElementById('offsetWaveformEmpty')`), null);
      assert.equal(await evaluate(`document.querySelectorAll('.tab-button.is-unavailable').length`), 1);
      await evaluate(`document.querySelector('.tab-button[data-tab="fileCheck"]').click(); window.scrollTo(0, 0); true`);
      assert.equal(await evaluate(`document.getElementById('tab-fileCheck').classList.contains('active')`), true);
      await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
      const importScreenshot = await command('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(output, 'website-import.png'), Buffer.from(importScreenshot.data, 'base64'));
      assert.equal(await evaluate(`document.getElementById('openBeatmapPage').disabled`), false);
      await selectFile(osuFile, path.basename(osuFile));
      assert.doesNotMatch(await evaluate(`document.getElementById('fileCheckOutput').textContent`), /website import/);
      assert.equal(await evaluate(`document.querySelectorAll('.tab-button.is-unavailable').length`), 0);
      assert.equal(await evaluate('offsetWaveformChartState.initialized'), false);
    }
    console.log(`PASS ${version.product} ${pageUrl.startsWith('http') ? 'HTTP site' : 'local HTML'}: bundled ZIP, .osu/.osz, Japanese filenames, audio, drop, tabs, docs/languages, timestamps`);
  }
  assert.deepEqual(failedAssets, []);
  assert.deepEqual(errors, []);
  if (failurePromise) return;
  report.finish();
  console.log(JSON.stringify({ status: 'passed', browser: version.product, errors, failedAssets }));
}
function fail(error) {
  if (failurePromise) return failurePromise;
  process.exitCode = 1;
  console.error(error);
  console.error(JSON.stringify({ errors, failedAssets }));
  failurePromise = report.saveFailure(error, {
    details: { errors, failedAssets, browserStderr, browserExitCode: browser?.exitCode },
    targets: socket?.readyState === WebSocket.OPEN ? [{
      id: 'page', snapshot: () => evaluate(snapshotExpression),
      screenshot: async () => Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
    }] : [],
  });
  return failurePromise;
}
const deadline = setTimeout(() => {
  void fail(new Error('Browser smoke test timed out')).finally(() => { browser?.kill(); process.exit(1); });
}, 120000);
run().catch(fail).finally(async () => {
  clearTimeout(deadline);
  if (failurePromise) await failurePromise;
  try {
    if (socket?.readyState === WebSocket.OPEN) {
      await withTimeout(() => command('Browser.close'), 1500, 'browser cleanup');
    }
  } catch (_) {}
  socket?.close();
  browser?.kill(); server.closeAllConnections(); server.close();
});
