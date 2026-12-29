// node tests/smoke/userscript-gder-smoke.cjs [--source|--distributed] [absolute Chrome/Edge executable path]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { withTimeout } = require('../helpers/wait.cjs');
const { createSmokeReport, snapshotExpression } = require('../helpers/smokeReport.cjs');
const { startSmokeRun } = require('../helpers/smokeRun.cjs');
const { assembleUserscript } = require('../../userscripts/build.cjs');
const root = path.resolve(__dirname, '../..');
const args = process.argv.slice(2);
const distributed = args[0] === '--distributed';
if (distributed || args[0] === '--source') args.shift();
if (args.length > 1 || args[0]?.startsWith('--')) {
  throw new Error('Usage: node tests/smoke/userscript-gder-smoke.cjs [--source|--distributed] [absolute Chrome/Edge executable path]');
}
const mode = distributed ? 'distributed' : 'source';
const executable = args[0] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
let script;
const output = startSmokeRun({ output: path.join(root, `electron/dist-verify/userscript-gder-${mode}`) });
if (!output) return;
const profile = fs.mkdtempSync(path.join(output, 'profile-'));
console.log(`Testing userscript: ${distributed ? 'distributed file' : 'latest source assembled in memory'}`);
const report = createSmokeReport({ output, name: 'userscript', metadata: { executable, profile, mode } });
let failurePromise;
// Match osu-web's Info component, including the separate user-tag search links.
const mapperRow = `<div class="beatmapset-info__row" id="mapper-row">
  <h3 class="beatmapset-info__header">Tags du mappeur</h3>
  <div><a class="beatmapset-info__link" href="/beatmapsets?q=-_lenkon">-_lenkon</a></div></div>`;
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>GDer smoke test</title>
  <style>body{margin:40px;background:#1c2226;color:white;font:15px Arial,sans-serif}
  .beatmapset-info{margin-top:30px;max-width:350px;background:#30393e;padding:20px}
  a{color:#a4def5}h3{font-size:17px}.beatmapset-header__buttons{display:flex}</style></head>
  <body><div class="beatmapset-header__buttons"></div><div class="beatmapset-info">
  <div class="beatmapset-info__row"><h3 class="beatmapset-info__header">User tags</h3>
  <a class="beatmapset-info__link" href="/beatmapsets?q=tag%3D%22%22fast%22%22">fast</a></div>
  <div class="beatmapset-info__row"><h3 class="beatmapset-info__header">Source</h3>
  <a class="beatmapset-info__link" href="/beatmapsets?q=source%3D%22%22test%22%22">test</a></div>
  <div class="beatmapset-info__row beatmapset-info__row--half">
    <div class="beatmapset-info__half-entry"><h3 class="beatmapset-info__header">Genre</h3>
      <a id="fixture-genre" class="beatmapset-info__link" href="/beatmapsets?g=10">エレクトロニック</a></div>
    <div class="beatmapset-info__half-entry"><h3 class="beatmapset-info__header">Language</h3>
      <a id="fixture-language" class="beatmapset-info__link" href="/beatmapsets?l=3">日本語</a></div>
  </div>
  ${mapperRow}</div><script id="json-beatmapset" type="application/json">{"id":999}</script></body></html>`;
const host = { id: 13894938, username: '- Lenkon' };
const initial = { id: 20, user_id: host.id, user: host, creator: 'Stale Name', track_id: null,
  genre_id: 10, genre: { id: 10, name: 'エレクトロニック' },
  language_id: 3, language: { id: 3, name: '日本語' },
  tags: '-_lenkon ][ electronic japanese english french', beatmaps: [
    { id: 100, mode: 'osu', version: "Charlotte's Insane", owners: [{ id: 3686901, username: 'Charlotte' }] },
    { id: 101, mode: 'taiko', version: "Roger's Oni", owners: [{ id: 1538223, username: 'Roger' }] },
    { id: 102, mode: 'fruits', version: 'Collab', owners: [host, { id: 1538223, username: 'Roger' }] },
    { id: 103, mode: 'mania', version: 'Unknown 4K', owners: [{ id: 99999, username: '<img src=x onerror=alert(1)>' }] },
  ] };
let browser, socket, commandId = 0;
const pending = new Map(), errors = [];
const server = http.createServer((request, response) => response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  .end(request.url === '/docs/gderTagLibrary.html' || request.url === '/docs/gderTagLibrary.en.html'
    ? fs.readFileSync(path.join(root, request.url), 'utf8')
    : request.url?.endsWith('?lang=en') ? html.replace('lang="ja"', 'lang="en"') : html));
const command = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++commandId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function until(expression, description) {
  for (let i = 0; i < 150; i++) {
    if (await evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out: ${description}`);
}
const button = `document.getElementById('modding-helper-gder-button')`;
const dialog = `document.getElementById('modding-helper-gder-dialog')`;
const gderTable = `${dialog}.querySelector('table[aria-labelledby="modding-helper-gder-section"]')`;
const genreTable = `document.getElementById('modding-helper-genre-language-table')`;
const faTable = `document.getElementById('modding-helper-fa-table')`;
async function settled(level) {
  await until(`${button}?.getAttribute('aria-busy') === 'false' && ${button}.dataset.level === '${level}'`, level);
}
async function refresh(level) {
  const count = await evaluate('__requests.length');
  await evaluate(`document.querySelector('#mapper-row a').textContent += ' '; true`);
  await until(`__requests.length > ${count} && ${button}.getAttribute('aria-busy') === 'false' && ${button}.dataset.level === '${level}'`, level);
}

async function run() {
  report.checkpoint('browser/startup');
  script = distributed
    ? fs.readFileSync(path.join(root, 'userscripts/modding-helper.user.js'), 'utf8')
    : assembleUserscript({ includeMapperTagHighlights: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = spawn(executable, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let launchError;
  let browserLog = '';
  browser.on('error', error => { launchError = error; });
  browser.stderr.on('data', data => { browserLog = (browserLog + data).slice(-2000); });
  for (let i = 0; !fs.existsSync(path.join(profile, 'DevToolsActivePort')); i++) {
    if (launchError || browser.exitCode !== null || browser.signalCode !== null || i > 200) {
      throw new Error(`Browser debugger unavailable (${executable}): ${launchError?.message || browserLog || `exit=${browser.exitCode}, signal=${browser.signalCode}`}`);
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const waiter = pending.get(message.id); pending.delete(message.id);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error))); else waiter.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
  };
  await command('Runtime.enable'); await command('Page.enable');
  // Keep requestAnimationFrame active in the headless Windows browser session.
  await command('Emulation.setFocusEmulationEnabled', { enabled: true });
  await command('Emulation.setDeviceMetricsOverride', { width: 1150, height: 850, deviceScaleFactor: 1, mobile: false });
  await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/beatmapsets/20` });
  await command('Page.bringToFront');
  await until(`document.readyState === 'complete' && !!document.getElementById('mapper-row')`, 'fixture');
  await evaluate(`window.__set = ${JSON.stringify(initial)}; window.__requests = [];
    window.GM_listValues = () => []; window.GM_setValue = () => { throw Error('Unexpected storage'); };
    window.GM_openInTab = () => { throw Error('Unexpected tab'); };
    window.fetch = async url => {
      __requests.push(url); const data = JSON.stringify(__set);
      if (__holdNext) { __holdNext = false; await new Promise(resolve => { window.__release = resolve; }); }
      if (__fail) throw Error('HTTP 503');
      return { ok: true, text: async () => '<script id="json-beatmapset" type="application/json">' + data + '</script>' };
    }; window.__holdNext = false; window.__fail = false;
    ${script}
    true`);
  await settled('error');
  assert.equal(await evaluate(`document.querySelector('#mapper-row a').classList.contains('mh-gder-tag')`), !distributed);
  assert.equal(await evaluate(`!!document.getElementById('modding-helper-mapper-tag-style')`), !distributed);
  if (distributed) {
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#mapper-row a')).color`), 'rgb(164, 222, 245)');
    assert.equal(await evaluate(`document.querySelector('#mapper-row a').getAttribute('title')`), null);
  }
  report.checkpoint('userscript/dialog');
  assert.equal(await evaluate(`${button}.parentElement.parentElement.id`), 'mapper-row');
  assert.equal(await evaluate(`${button}.querySelector('svg circle').getAttribute('r')`), '9');
  await evaluate(`${button}.click(); true`);
  assert.equal(await evaluate(`${dialog}.open`), true);
  assert.deepEqual(await evaluate(`[...${genreTable}.querySelectorAll('thead th')].map(n => n.textContent)`),
    ['種類', 'osu!webでの設定', '追加可能なタグ', 'その他の追加済みのタグ']);
  assert.deepEqual(await evaluate(`[...${genreTable}.querySelectorAll('tbody tr')].map(n => n.cells[0].textContent)`), ['ジャンル', '言語']);
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('tbody th[scope="row"]').length`), 2);
  assert.equal(await evaluate(`getComputedStyle(${genreTable}.querySelector('tbody th')).backgroundColor === getComputedStyle(${genreTable}.querySelector('thead th')).backgroundColor`), true);
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('tbody tr')[1].cells[3].textContent`), 'english french');
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('tbody tr')[1].cells[3].querySelectorAll('div').length`), 0);
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-title .mh-gder-legend').textContent`), '白：追加済み ／ 赤：追加必須 ／ 黄：追加可能');
  assert.equal(await evaluate(`${dialog}.querySelectorAll('.mh-gder-notice').length`), 0);
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-title .mh-gder-author').textContent`), 'by Vanity8');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-author a').href`), 'https://osu.ppy.sh/users/12029122');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-author').previousElementSibling.id`), 'modding-helper-gder-title');
  assert.equal(await evaluate(`getComputedStyle(${genreTable}.querySelector('tbody td')).paddingTop`), '8px');
  assert.equal(await evaluate(`${button}.title`), '修正が必要です');
  assert.equal(await evaluate(`getComputedStyle(${dialog}).fontSize`), '13px');
  assert.deepEqual(await evaluate(`[...${genreTable}.querySelectorAll('tbody tr')].map(n => n.cells[1].textContent)`), ['エレクトロニック', '日本語']);
  assert.equal(await evaluate(`${genreTable}.querySelector('tbody .mh-gder-present').textContent`), 'electronic');
  assert.equal(await evaluate(`getComputedStyle(${genreTable}.querySelector('tbody .mh-gder-present')).color`), 'rgb(255, 255, 255)');
  assert.equal(await evaluate(`${dialog}.querySelectorAll('h3')[0].id`), 'modding-helper-genre-language-section');
  assert.equal(await evaluate(`${dialog}.querySelector('a[href$="/docs/gderTagLibrary.html"]').textContent`), 'こちら');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-library').textContent`), '検出可能なGDerタグのライブラリーはこちら');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-library').previousElementSibling.id`), 'modding-helper-gder-section');
  assert.equal(await evaluate(`getComputedStyle(${dialog}.querySelector('.mh-gder-library')).fontSize`), '11px');
  assert.deepEqual(await evaluate(`[...${gderTable}.querySelectorAll('thead th')].map(n => n.textContent)`),
    ['種類', 'ユーザー名', '追加必須のタグ', '追加可能なタグ']);
  assert.equal(await evaluate(`${gderTable}.querySelectorAll('tbody tr').length`), 4);
  assert.deepEqual(await evaluate(`[...${gderTable}.querySelectorAll('tbody th[scope="row"]')].map(n => n.textContent)`), ['ホスト', 'ゲスト']);
  assert.equal(await evaluate(`${gderTable}.querySelector('tbody a').href`), 'https://osu.ppy.sh/users/13894938');
  assert.equal(await evaluate(`${dialog}.querySelectorAll('img').length`), 0);
  assert.equal(await evaluate(`${gderTable}.querySelector('a[href$="/users/1538223"]').closest('tr').lastElementChild.textContent`), '][ -gh- ][ ][_-gh-_][');
  assert.equal(await evaluate(`${gderTable}.querySelector('a[href$="/users/1538223"]').closest('tr').lastElementChild.querySelectorAll('.mh-gder-present').length`), 2);
  fs.writeFileSync(path.join(output, 'popup-desktop.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate(`${dialog}.getBoundingClientRect().width <= 390`), true);
  fs.writeFileSync(path.join(output, 'popup-mobile.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await until(`!${dialog}.open && document.activeElement === ${button}`, 'Escape and return focus');
  await evaluate(`${button}.click(); __set.beatmaps.pop(); __set.tags = '-_lenkon charlotte roger electronic japanese'; true`);
  await refresh('warn');
  assert.equal(await evaluate(`${button}.title`), '追加可能なタグがあります');
  await evaluate(`__set.tags += ' lenkon ][ -gh- ][_-gh-_]['; true`);
  await refresh('ok');
  assert.equal(await evaluate(`${button}.title`), '問題は見つかりませんでした');
  assert.equal(await evaluate(`${gderTable}.querySelector('tbody').querySelectorAll('.mh-gder-error,.mh-gder-warn').length`), 0);
  report.checkpoint('userscript/fa-tags');
  // FA reports use the same JSON snapshot, and contribute to the combined icon.
  assert.equal(await evaluate(`!!${faTable}`), false);
  await evaluate(`window.__baseTags = __set.tags; __set.track_id = 123; true`);
  await refresh('error');
  assert.deepEqual(await evaluate(`[...${faTable}.querySelectorAll('thead th')].map(n => n.textContent)`),
    ['種類', 'osu!webでのFAバッジの有無', '追加必須のタグ', '追加可能なタグ']);
  assert.equal(await evaluate(`${faTable}.querySelector('tbody tr').cells[1].textContent`), 'あり');
  assert.equal(await evaluate(`${faTable}.querySelectorAll('.mh-gder-error').length`), 2);
  assert.equal(await evaluate(`${faTable}.querySelector('.mh-gder-warn').textContent`), 'fa');
  assert.equal(await evaluate(`getComputedStyle(${faTable}.querySelector('.mh-gder-error')).color`), 'rgb(255, 125, 145)');
  assert.equal(await evaluate(`getComputedStyle(${dialog}.querySelector('.mh-fa-notice')).fontSize`), '11px');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-fa-notice').previousElementSibling.textContent`), 'FAタグ');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-fa-notice').textContent`),
    'FAバッジの有無で自動判定しています。誤っている場合は、FA曲リストに載っているかどうかで手動確認してください。');
  assert.deepEqual(await evaluate(`[...${dialog}.querySelectorAll('h3')].map(n => n.textContent)`), ['ジャンル&言語タグ', 'GDerタグ', 'FAタグ']);
  await evaluate(`__set.tags += ' FEATURED ARTIST'; true`); await refresh('warn');
  assert.equal(await evaluate(`${faTable}.querySelectorAll('.mh-gder-present').length`), 2);
  await evaluate(`__set.tags += ' FA'; true`); await refresh('ok');
  assert.equal(await evaluate(`${faTable}.querySelectorAll('.mh-gder-present').length`), 3);
  fs.writeFileSync(path.join(output, 'fa-present.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await evaluate(`__set.track_id = null; true`); await refresh('error');
  assert.deepEqual(await evaluate(`[...${faTable}.querySelectorAll('thead th')].map(n => n.textContent)`),
    ['種類', 'osu!webでのFAバッジの有無', '削除必須のタグ']);
  assert.equal(await evaluate(`${faTable}.querySelector('tbody tr').cells[2].textContent`), 'featured artist fa');
  assert.equal(await evaluate(`${faTable}.querySelectorAll('.mh-gder-error').length`), 2);
  fs.writeFileSync(path.join(output, 'fa-absent.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await evaluate(`__set.tags = __baseTags + ' featured fa'; true`); await refresh('error');
  assert.equal(await evaluate(`${faTable}.querySelector('tbody tr').cells[2].textContent`), 'fa');
  await evaluate(`__set.tags = __baseTags + ' artist'; true`); await refresh('ok');
  assert.equal(await evaluate(`!!${faTable}`), false);
  await evaluate(`__set.tags = __baseTags; delete __set.track_id; true`); await refresh('warn');
  assert.equal(await evaluate(`!!${faTable}`), false);
  assert.ok(await evaluate(`${dialog}.textContent.includes('FAバッジまたはタグの情報を取得できませんでした。')`));
  assert.equal(await evaluate(`${button}.title`), '手動確認が必要です');
  await evaluate(`__set.track_id = null; true`); await refresh('ok');
  await evaluate(`__set.genre_id = 2; __set.genre.name = 'ゲーム'; __set.tags += ' VIDEO game'; true`);
  await refresh('ok');
  assert.equal(await evaluate(`${genreTable}.querySelector('tbody tr').cells[2].textContent`), 'video game');
  assert.equal(await evaluate(`${genreTable}.querySelector('tbody tr').cells[2].querySelectorAll('.mh-gder-present').length`), 2);
  await evaluate(`__set.tags = __set.tags.replace(' VIDEO', ''); true`);
  await refresh('warn');
  assert.equal(await evaluate(`${genreTable}.querySelector('tbody tr').cells[2].textContent`), 'video game');
  assert.equal(await evaluate(`${genreTable}.querySelector('tbody tr').cells[2].querySelector('.mh-gder-warn').textContent`), 'video');
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('.mh-gder-error').length`), 0);
  await evaluate(`__set.tags = __set.tags.replace(' game', ''); true`);
  await evaluate(`__set.genre_id = 9; __set.genre.name = 'ヒップホップ'; __set.tags += ' hop'; true`);
  await refresh('warn');
  assert.equal(await evaluate(`${genreTable}.querySelector('.mh-gder-warn').textContent`), 'hip');
  assert.equal(await evaluate(`getComputedStyle(${genreTable}.querySelector('.mh-gder-warn')).color`), 'rgb(255, 211, 107)');
  assert.equal(await evaluate(`${genreTable}.querySelector('tbody tr').cells[3].textContent`), 'electronic');
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('.mh-gder-error').length`), 0);
  report.checkpoint('userscript/settings-identity');
  // Editing a visible genre/language setting refreshes both reports without a tag edit.
  const settingRequests = await evaluate('__requests.length');
  await evaluate(`__set.genre_id = 6; __set.genre.name = 'その他'; __set.language_id = 14; __set.language.name = 'その他';
    __set.tags = __set.tags.replace('japanese', 'conlang');
    document.getElementById('fixture-genre').href = '/beatmapsets?g=6';
    document.getElementById('fixture-genre').textContent = 'その他';
    document.getElementById('fixture-language').href = '/beatmapsets?l=14';
    document.getElementById('fixture-language').textContent = 'その他'; true`);
  await until(`__requests.length > ${settingRequests} && ${button}.getAttribute('aria-busy') === 'false' && ${button}.dataset.level === 'ok'`, 'setting edit refresh');
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('.mh-gder-warn').length`), 0);
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('tbody tr')[1].cells[3].textContent`), 'conlang');
  await evaluate(`__set.tags = '-_lenkon charlotte roger lenkon ][ -gh- ][_-gh-_][ hiphop constructed language'; true`);
  await refresh('error');
  assert.deepEqual(await evaluate(`[...${genreTable}.querySelectorAll('.mh-gder-error')].map(n => n.textContent)`),
    ['ジャンルタグを検出できませんでした。1つ以上のジャンルタグを追加する必要があります。', '言語タグを検出できませんでした。1つ以上の言語タグを追加する必要があります。']);
  assert.equal(await evaluate(`${genreTable}.querySelectorAll('.mh-gder-warn').length`), 2);
  assert.equal(await evaluate(`getComputedStyle(${genreTable}.querySelector('.mh-gder-error')).color`), 'rgb(255, 125, 145)');
  await evaluate(`__set.genre_id = 1; __set.genre.name = '未分類'; __set.language_id = 1; __set.language.name = '未分類'; __set.tags += ' electronic conlang'; true`);
  await refresh('error');
  assert.deepEqual(await evaluate(`[...${genreTable}.querySelectorAll('.mh-gder-error')].map(n => n.textContent)`),
    ['未分類', '未分類']);
  assert.equal(await evaluate(`${genreTable}.textContent.includes('設定する必要があります')`), false);
  assert.equal(await evaluate(`getComputedStyle(${genreTable}.querySelector('tbody tr').cells[1]).color`), 'rgb(255, 125, 145)');
  await evaluate(`__set.genre_id = 10; __set.genre = { id: 10, name: 'エレクトロニック' };
    __set.language_id = 3; __set.language = { id: 3, name: '日本語' };
    __set.tags = '-_lenkon charlotte roger lenkon ][ -gh- ][_-gh-_][ electronic japanese'; true`);
  await refresh('ok');
  await evaluate(`__set.beatmaps[0].owners[0].username = 'Charlotte New'; __set.tags = __set.tags.replace('charlotte', ''); true`);
  await refresh('error');
  assert.ok(await evaluate(`${dialog}.textContent.includes('Charlotte New') && ${dialog}.textContent.includes('ライブラリーに登録されたユーザー名と異なります。直近でユーザー名が変更された可能性があります。')`));
  assert.ok(await evaluate(`!${dialog}.textContent.includes('userId:') && !${dialog}.textContent.includes('取得した名前:') && !${dialog}.textContent.includes('登録名:')`));
  assert.equal(await evaluate(`[...${gderTable}.querySelectorAll('tbody tr')][1].cells[2].textContent`), 'charlotte new');
  assert.ok(await evaluate(`[...${gderTable}.querySelectorAll('tbody tr')][1].lastElementChild.textContent.includes('charlotte_new') && ![...${gderTable}.querySelectorAll('tbody tr')][1].lastElementChild.querySelector('small')`));
  assert.ok(await evaluate(`${gderTable}.querySelector('a[href$="/users/3686901"]').parentElement.querySelector('small').textContent.endsWith('手動で確認してください。')`));
  await evaluate(`__set.tags += ' CHARLOTTE NEW CHARLOTTE_NEW'; true`);
  await refresh('warn');
  assert.equal(await evaluate(`${button}.title`), '手動確認が必要です');
  await evaluate(`__set.beatmaps[0].owners[0] = { id: 99998, username: '- sensei -' }; true`);
  await refresh('error');
  assert.ok(await evaluate(`${dialog}.textContent.includes('ライブラリーに登録されていないユーザー名です。手動で確認してください。')`));
  assert.equal(await evaluate(`[...${gderTable}.querySelectorAll('tbody tr')][1].cells[2].textContent`), '-_sensei_-');
  await evaluate(`__set.tags += ' -_SENSEI_-'; true`);
  await refresh('warn');
  assert.equal(await evaluate(`${gderTable}.querySelectorAll('tbody td:last-child small').length`), 0);
  await evaluate(`__set.beatmaps[0].owners[0] = { id: 99998, username: 'DeletedUser_99998', is_deleted: true }; true`);
  await refresh('warn');
  assert.equal(await evaluate(`${gderTable}.querySelector('a[href$="/users/99998"]').parentElement.querySelector('small').textContent`),
    '削除されたアカウントです。手動で確認してください。');
  assert.equal(await evaluate(`${button}.title`), '手動確認が必要です');
  assert.deepEqual(await evaluate(`[...${gderTable}.querySelector('a[href$="/users/99998"]').closest('tr').querySelectorAll('td')].slice(-2).map(cell => cell.textContent)`), ['-', '-']);
  report.checkpoint('userscript/navigation-recovery');
  await evaluate(`window.__fail = true; true`); await refresh('warn');
  assert.ok(await evaluate(`${dialog}.textContent.includes('HTTP 503')`));
  assert.equal(await evaluate(`${button}.title`), '手動確認が必要です');
  await evaluate(`window.__fail = false; window.__holdNext = true; ${dialog}.querySelector('.mh-gder-retry').click(); true`);
  await until(`typeof __release === 'function'`, 'held old-page response');
  await evaluate(`__set.id = 21; __set.beatmaps = []; __set.tags = '-_lenkon lenkon electronic japanese';
    history.pushState({}, '', '/beatmapsets/21'); window.dispatchEvent(new PopStateEvent('popstate')); true`);
  // The shared request queue completes the old request before starting the new one.
  await evaluate(`__release(); true`);
  await until(`${button}?.getAttribute('aria-busy') === 'false' && ${button}.dataset.level === 'ok'`, 'SPA new page');
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(await evaluate(`${button}.dataset.level`), 'ok');
  assert.equal(await evaluate(`document.querySelectorAll('#modding-helper-gder-dialog').length`), 1);
  await evaluate(`document.getElementById('mapper-row').remove(); true`);
  await until(`!!document.querySelector('[data-mh-gder-fallback] #modding-helper-gder-button')`, 'empty tag fallback');
  await settled('ok');
  await evaluate(`document.querySelector('.beatmapset-info').insertAdjacentHTML('beforeend', ${JSON.stringify(mapperRow)}); true`);
  await until(`!!document.querySelector('#mapper-row #modding-helper-gder-button') && !document.querySelector('[data-mh-gder-fallback]')`, 'native tag row restored');
  await settled('ok');
  const count = await evaluate(`__requests.length`);
  await evaluate(`document.querySelector('#mapper-row a').textContent = 'changed'; true`);
  await until(`__requests.length === ${count + 1} && ${button}.getAttribute('aria-busy') === 'false'`, 'tag edit refresh');
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(await evaluate(`__requests.length`), count + 1, 'UI mutations must not start a request loop');
  assert.ok((await evaluate(`__requests`)).every(url => /^https:\/\/osu\.ppy\.sh\/beatmapsets\/\d+$/.test(url)));
  await evaluate(`history.pushState({}, '', '/home'); window.dispatchEvent(new PopStateEvent('popstate')); true`);
  assert.equal(await evaluate(`${dialog} === null && ${button} === null`), true);
  await command('Emulation.setDeviceMetricsOverride', { width: 1150, height: 850, deviceScaleFactor: 1, mobile: false });
  report.checkpoint('library/ja');
  await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/docs/gderTagLibrary.html` });
  await until(`document.readyState === 'complete' && !!document.getElementById('library-table')`, 'library page');
  const total = await evaluate(`document.querySelectorAll('#library-table tbody tr').length`);
  assert.ok(total > 0);
  assert.equal(await evaluate(`document.querySelectorAll('#library-table tbody tr a').length`), total);
  assert.equal(await evaluate(`document.querySelector('#user-search').hidden`), false);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('#library-table thead th')].map(th => th.textContent)`), ['ユーザー名', 'タグ']);
  assert.equal(await evaluate(`!!document.querySelector('#library-table caption, #search-count, label[for="username-search"]')`), false);
  assert.equal(await evaluate(`document.getElementById('username-search').placeholder`), 'ユーザー名で検索');
  assert.ok(await evaluate(`[...document.querySelectorAll('#library-table tbody tr')].every(row => row.querySelectorAll('td').length === 1)`));
  assert.ok(await evaluate(`[...document.querySelectorAll('#library-table .rule-tag')].every(chip => !chip.textContent.includes(' '))`));
  assert.ok(await evaluate(`[...document.querySelectorAll('#library-table tbody th a')].every(a => getComputedStyle(a).textDecorationLine === 'none')`));
  assert.equal(await evaluate(`!!document.querySelector('a[href*="tagChecklist"]')`), false);
  fs.writeFileSync(path.join(output, 'library-desktop.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await evaluate(`document.getElementById('username-search').value = 'lEnKoN'; document.getElementById('username-search').dispatchEvent(new Event('input')); true`);
  assert.ok(await evaluate(`document.querySelectorAll('#library-table tbody tr:not([hidden])').length > 0 && [...document.querySelectorAll('#library-table tbody tr:not([hidden])')].every(row => row.textContent.toLowerCase().includes('lenkon'))`));
  await evaluate(`document.getElementById('username-search').value = 'no_such_username_999999999'; document.getElementById('username-search').dispatchEvent(new Event('input')); true`);
  assert.equal(await evaluate(`document.getElementById('no-results').hidden`), false);
  await evaluate(`document.getElementById('username-search').value = ''; document.getElementById('username-search').dispatchEvent(new Event('input')); true`);
  assert.equal(await evaluate(`document.querySelectorAll('#library-table tbody tr:not([hidden])').length`), total);
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
  assert.equal(await evaluate(`document.querySelector('.table-scroll').scrollWidth > document.querySelector('.table-scroll').clientWidth`), true);
  fs.writeFileSync(path.join(output, 'library-mobile.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await command('Emulation.setScriptExecutionDisabled', { value: true });
  await command('Page.reload');
  await until(`document.readyState === 'complete' && !!document.getElementById('library-table')`, 'static library');
  assert.equal(await evaluate(`document.querySelectorAll('#library-table tbody tr:not([hidden])').length`), total);
  assert.equal(await evaluate(`document.getElementById('user-search').hidden`), true);
  await command('Emulation.setScriptExecutionDisabled', { value: false });
  report.checkpoint('library/en');
  await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/docs/gderTagLibrary.en.html` });
  await until(`document.readyState === 'complete' && !!document.getElementById('library-table')`, 'English library');
  assert.equal(await evaluate(`document.documentElement.lang`), 'en');
  assert.equal(await evaluate(`document.getElementById('username-search').placeholder`), 'Search by username');
  assert.equal(await evaluate(`document.querySelectorAll('#library-table tbody tr').length`), total);
  await evaluate(`document.getElementById('username-search').value = 'lEnKoN'; document.getElementById('username-search').dispatchEvent(new Event('input')); true`);
  assert.ok(await evaluate(`document.querySelectorAll('#library-table tbody tr:not([hidden])').length > 0`));
  await command('Emulation.setDeviceMetricsOverride', { width: 1150, height: 850, deviceScaleFactor: 1, mobile: false });
  fs.writeFileSync(path.join(output, 'library-english.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  report.checkpoint('userscript/en');
  await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/beatmapsets/22?lang=en` });
  await until(`document.readyState === 'complete' && !!document.getElementById('mapper-row')`, 'English userscript fixture');
  await evaluate(`window.GM_listValues = () => []; window.fetch = async () => ({ ok: true, text: async () => '<script id="json-beatmapset" type="application/json">' + JSON.stringify(${JSON.stringify({ ...initial, id: 22, genre: { id: 10, name: 'Electronic' }, language: { id: 3, name: 'Japanese' } })}) + '</script>' }); ${script}\ntrue`);
  await settled('error');
  await evaluate(`${button}.click(); true`);
  assert.equal(await evaluate(`${dialog}.querySelector('a[href$="/docs/gderTagLibrary.en.html"]').textContent`), 'here');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-library').textContent`), 'The library of detectable GDer tags is available here.');
  assert.equal(await evaluate(`${dialog}.querySelector('h3').textContent`), 'Genre & Language tag');
  assert.equal(await evaluate(`${dialog}.querySelector('.mh-gder-title .mh-gder-legend').textContent`), 'White: present ／ Red: required ／ Yellow: optional');
  assert.deepEqual(await evaluate(`[...${genreTable}.querySelectorAll('thead th')].map(n => n.textContent)`),
    ['Type', 'osu!web setting', 'Optional Tags', 'Other Added Tags']);
  assert.equal(await evaluate(`${button}.title`), 'Changes are required');
  assert.deepEqual(await evaluate(`[...${genreTable}.querySelectorAll('tbody tr')].map(n => n.cells[1].textContent)`), ['Electronic', 'Japanese']);
  assert.deepEqual(errors, []);
  if (failurePromise) return;
  report.finish();
  console.log(`PASS Tags (${mode}): genre/language rows, localized settings, colors, Other/Unspecified, excluded tags, setting edit refresh; GDer all modes, identity, SVG states, refresh, Escape/focus, mobile, empty tags, SPA races, no API/.osu requests; libraries, search, mobile scrolling, static HTML`);
}
function fail(error) {
  if (failurePromise) return failurePromise;
  process.exitCode = 1;
  console.error(error);
  console.error(JSON.stringify({ errors }));
  failurePromise = report.saveFailure(error, {
    details: { errors },
    targets: socket?.readyState === WebSocket.OPEN ? [{
      id: 'page', snapshot: () => evaluate(snapshotExpression),
      screenshot: async () => Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
    }] : [],
  });
  return failurePromise;
}
const deadline = setTimeout(() => {
  void fail(new Error('GDer smoke test timed out')).finally(() => { browser?.kill(); process.exit(1); });
}, 90000);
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
