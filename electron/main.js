const { app, BrowserWindow, Menu, screen, ipcMain, shell, clipboard, dialog } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const { readMapset } = require('./osu/readMapset');
const { createSkinSoundService } = require('./services/sounds');
const { createSongsLibrary } = require('./services/songsLibrary');
const mapsetWatcher = require('./osu/mapsetWatcher');
const popouts = require('./windows/popouts');
const { createDiffOrderPreferences } = require('./services/diffOrderPreferences');
const updater = require('./services/updater');
const windowState = require('./services/windowState');
const { bundledFFmpegPath, decodeSpectrogramAudio } = require('./services/spectrogramAudio');
const { configureWindowLinks } = require('./services/windowLinks');
const osuWatcher = require('./osu/osuWatcher');

const root     = path.join(__dirname, '..');
const { version } = require('../package.json');
const iconUrl  = 'file:///' + path.join(root, 'images', 'icon.png').replace(/\\/g, '/');
const docsPath = path.join(root, 'docs', 'docs.html');
let beatmapActionMode = 'file';
let fileBeatmapMeta = null;
let fileBeatmapPath = null;
let selectedSongsFolder = null;
let songsLoadGeneration = 0;

function positiveOsuId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseOsuId(text, key) {
  const match = String(text || '').match(new RegExp('^\\s*' + key + '\\s*:\\s*(-?\\d+)\\s*$', 'mi'));
  if (!match) return null;
  const value = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(value) ? value : null;
}

// 読み込みモードに応じたタイトルバー操作の対象を返す。
// renderer にはパス自体を渡さず、操作の可否だけを公開する。
function getCurrentBeatmapActionTarget() {
  if (beatmapActionMode !== 'osu') {
    const fileFolder = fileBeatmapPath && /\.osu$/i.test(fileBeatmapPath) ? path.dirname(fileBeatmapPath) : null;
    const folder = beatmapActionMode === 'songs' ? selectedSongsFolder : fileFolder;
    return {
      folder,
      canOpenFolder: !!(folder && fs.existsSync(folder)),
      beatmapSetId: positiveOsuId(fileBeatmapMeta && fileBeatmapMeta.beatmapSetId),
      beatmapId: positiveOsuId(fileBeatmapMeta && fileBeatmapMeta.beatmapId),
    };
  }
  const osuPath = osuWatcher.getCurrentOsuPath();
  if (!osuPath) return null;

  const folder = path.dirname(osuPath);
  let beatmapSetId = null;
  let beatmapId = null;
  try {
    const text = fs.readFileSync(osuPath, 'utf8');
    beatmapSetId = parseOsuId(text, 'BeatmapSetID');
    beatmapId = parseOsuId(text, 'BeatmapID');
  } catch (_) {}

  return {
    folder,
    canOpenFolder: fs.existsSync(folder),
    beatmapSetId: beatmapSetId > 0 ? beatmapSetId : null,
    beatmapId: beatmapId > 0 ? beatmapId : null,
  };
}

// ── renderer への注入コード ──
// 巨大な文字列を main.js に埋めると編集も構文チェックもできないため、
// electron/inject/ に実ファイルとして置き、実行時に読み込んで注入する。
// ui.js 側は iconUrl / version をラッパー引数 __etbIconUrl / __etbVersion で受け取る。
const { loadInjectCss, buildInjectScript } = require('./inject/bundle');
function buildInjectJs() { return buildInjectScript(iconUrl, version); }

let mainWin = null;

// 「標準的なデスクトップのウィンドウサイズ」。最大化を解いてこの大きさで中央に置く。
// 固定はせずユーザーが後から自由にリサイズできる（サイズを与えるだけ）。
const STD_WIN_W = 1280, STD_WIN_H = 800;
function applyStandardSize(win) {
  if (!win || win.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea;   // タスクバーを除いた領域
  const w = Math.max(560, Math.min(STD_WIN_W, wa.width  - 40));
  const h = Math.max(400, Math.min(STD_WIN_H, wa.height - 40));
  if (win.isMaximized()) win.unmaximize();
  win.setBounds({
    x: wa.x + Math.round((wa.width  - w) / 2),
    y: wa.y + Math.round((wa.height - h) / 2),
    width: w, height: h,
  });
}



function createWindow() {
  // 前回終了時の位置・サイズ・最大化状態を復元する。
  // 表示モード（ワイド/コンパクト）はレンダラー側の設定なので、
  // ここで大きさを覚えていないと「コンパクトで終了→次回は全画面」とちぐはぐになる。
  const st = windowState.getInitialState();

  const win = new BrowserWindow({
    x: st.x,
    y: st.y,
    width: st.width,
    height: st.height,
    // これ以上狭めるとタイトルバーのタブがウィンドウ操作ボタンを押し出すため下限を設ける
    minWidth: 560,
    minHeight: 400,
    frame: false,
    show: false,            // 注入完了までは非表示にして Web UI のちらつきを防ぐ
    backgroundColor: '#1e1e1e',
    title: `osu!taiko Modding Helper v${version}`,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
      additionalArguments: ['--modding-helper-main-window'],
    },
    icon: path.join(root, 'images', 'icon.ico'),
  });

  // 監視を先に張ってから最大化する（順序が逆だと最初の maximize を取りこぼす）
  windowState.track(win);
  if (st.maximized) win.maximize();

  // 最大化 / 元に戻す → レンダラーに通知
  win.on('maximize',   () => win.webContents.send('win-maximized'));
  win.on('unmaximize', () => win.webContents.send('win-unmaximized'));

  // target="_blank" リンク・新規ウィンドウをすべて外部ブラウザで開く
  configureWindowLinks(win, pathToFileURL(path.join(root, 'index.html')).href);

  win.webContents.once('did-finish-load', async () => {
    try {
      // CSS と DOM の注入を完了させ、Electron 用レイアウトが描画可能に
      // なってから表示する。insertCSS() も非同期なので必ず待つ。
      await win.webContents.insertCSS(loadInjectCss());
      await win.webContents.executeJavaScript(buildInjectJs());
      await win.webContents.executeJavaScript(
        '(function() {' +
          'window.electronAPI.revealStartupUI();' +
          'return new Promise(function(resolve) {' +
            'requestAnimationFrame(function() {' +
              'requestAnimationFrame(resolve);' +
            '});' +
          '});' +
        '})()'
      );
    } catch (error) {
      console.error('Electron UI initialization failed:', error);
      try {
        await win.webContents.executeJavaScript(
          'window.electronAPI.revealStartupUI();'
        );
      } catch (_) {}
    } finally {
      if (!win.isDestroyed()) win.show();
      osuWatcher.setDeliver(popouts.broadcastOsuData);
      osuWatcher.start(win);
    }
  });

  win.loadFile(path.join(root, 'index.html')).catch(function(error) {
    console.error('Failed to load Electron UI:', error);
    if (!win.isDestroyed()) win.show();
  });

  win.on('page-title-updated', function(e) { e.preventDefault(); });
  win.on('closed', function() {
    osuWatcher.stop();
    mapsetWatcher.close();
    popouts.closeAll(); // メインを閉じたら分離ウィンドウも閉じる
    mainWin = null;
  });

  return win;
}

app.whenReady().then(() => {
  const audioDecodes = new Map();
  const allowedAudioUrl = pathToFileURL(path.join(root, 'index.html')).href;
  const allowAudioRequest = event => BrowserWindow.fromWebContents(event.sender) &&
    event.senderFrame === event.sender.mainFrame &&
    event.senderFrame.url.split(/[?#]/)[0] === allowedAudioUrl;
  const cancelAudio = senderId => {
    const active = audioDecodes.get(senderId);
    if (active) { audioDecodes.delete(senderId); active.task.cancel(); }
  };
  ipcMain.handle('spectrogram-decode-audio', async (event, bytes, requestId) => {
    if (!allowAudioRequest(event) || !Number.isSafeInteger(requestId) || requestId < 1) {
      throw new Error('Invalid audio request');
    }
    const senderId = event.sender.id;
    cancelAudio(senderId);
    const task = decodeSpectrogramAudio(bytes, { executable: bundledFFmpegPath({
      isPackaged: app.isPackaged, resourcesPath: process.resourcesPath,
    }) });
    const entry = { task, requestId };
    audioDecodes.set(senderId, entry);
    const destroyed = () => cancelAudio(senderId);
    event.sender.once('destroyed', destroyed);
    try { return await task.promise; }
    finally {
      event.sender.removeListener('destroyed', destroyed);
      if (audioDecodes.get(senderId) === entry) audioDecodes.delete(senderId);
    }
  });
  ipcMain.on('spectrogram-cancel-audio', (event, requestId) => {
    if (allowAudioRequest(event) && audioDecodes.get(event.sender.id)?.requestId === requestId) {
      cancelAudio(event.sender.id);
    }
  });
  app.on('before-quit', () => { for (const senderId of audioDecodes.keys()) cancelAudio(senderId); });
  const skinSounds = createSkinSoundService(app.getPath('userData'));
  const songsLibrary = createSongsLibrary(app.getPath('userData'), state => {
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('songs-index-state', state);
  });
  let songsStarted = false, songsRoot;
  let songsConfiguration = Promise.resolve();
  function ensureSongsRoot() {
    const work = songsConfiguration.then(async () => {
      const folder = await skinSounds.getOsuFolder();
      if (!songsStarted || songsRoot !== folder) {
        songsStarted = true; songsRoot = folder; selectedSongsFolder = null; songsLoadGeneration++;
        if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('songs-root-changed');
      }
      await songsLibrary.configure(folder);
    });
    songsConfiguration = work.catch(() => { songsStarted = false; });
    return work;
  }
  let skinDialogOpen = false;
  const allowSkinRequest = event => mainWin && !mainWin.isDestroyed() &&
    event.sender === mainWin.webContents && event.senderFrame === event.sender.mainFrame;
  ipcMain.handle('skin-sounds-state', async event => {
    if (!allowSkinRequest(event)) return { error: 'not-allowed' };
    try { return await skinSounds.getState(); } catch (_) { return { error: 'read-failed' }; }
  });
  ipcMain.handle('skin-sounds-select', async (event, name) => {
    if (!allowSkinRequest(event)) return { error: 'not-allowed' };
    try { return await skinSounds.selectSkin(name); } catch (_) { return { error: 'select-failed' }; }
  });
  ipcMain.handle('skin-sounds-clear', async event => {
    if (!allowSkinRequest(event)) return { error: 'not-allowed' };
    try {
      const result = await skinSounds.clear();
      if (songsStarted) await ensureSongsRoot();
      return result;
    } catch (_) { return { error: 'save-failed' }; }
  });
  ipcMain.handle('skin-sounds-choose-folder', async event => {
    if (!allowSkinRequest(event) || skinDialogOpen) return { cancelled: true };
    skinDialogOpen = true;
    try {
      const chosen = await dialog.showOpenDialog(mainWin, { properties: ['openDirectory'] });
      if (chosen.canceled || !chosen.filePaths.length) return { cancelled: true };
      const result = await skinSounds.setFolder(chosen.filePaths[0]);
      if (songsStarted) await ensureSongsRoot();
      return result;
    } catch (error) { return { error: error.message === 'invalid-folder' ? 'invalid-folder' : 'save-failed' }; }
    finally { skinDialogOpen = false; }
  });
  const diffOrderPreferences = createDiffOrderPreferences(app.getPath('userData'));
  ipcMain.handle('songs-search', async (event, query) => {
    if (!allowSkinRequest(event) || typeof query !== 'string' || query.length > 1000) return { phase: 'error', results: [] };
    try { await ensureSongsRoot(); return await songsLibrary.search(query); }
    catch { return { phase: 'error', results: [] }; }
  });
  ipcMain.handle('songs-load-mapset', async (event, id, requestId) => {
    if (!allowSkinRequest(event) || beatmapActionMode !== 'songs' || typeof id !== 'string' ||
        !Number.isSafeInteger(requestId)) return null;
    await ensureSongsRoot();
    const generation = ++songsLoadGeneration;
    selectedSongsFolder = null; fileBeatmapMeta = null;
    const folder = await songsLibrary.resolve(id);
    if (!folder || generation !== songsLoadGeneration || beatmapActionMode !== 'songs') return null;
    const result = await readMapset(folder, {
      skipMultipleAudio: false,
      onBeatmaps: async sources => {
        const preferences = await diffOrderPreferences.load(folder);
        if (generation === songsLoadGeneration && !event.sender.isDestroyed()) event.sender.send('osu-mapset-progress', {
          requestId, folder, phase: 'beatmaps', sources, preferences, source: 'songs'
        });
      }
    });
    if (generation !== songsLoadGeneration || beatmapActionMode !== 'songs') return null;
    selectedSongsFolder = result ? folder : null;
    mapsetWatcher.watch(selectedSongsFolder, event.sender);
    return result;
  });
  let preferencesFlushedForQuit = false;
  let waitingForPreferences = false;
  app.on('before-quit', event => {
    if (preferencesFlushedForQuit) return;
    event.preventDefault();
    if (waitingForPreferences) return;
    waitingForPreferences = true;
    void Promise.all([diffOrderPreferences.flush(), songsLibrary.close()]).catch(error => {
      console.warn('Could not save Diff order preferences before quitting:', error);
    }).finally(() => {
      preferencesFlushedForQuit = true;
      app.quit();
    });
  });
  ipcMain.handle('diff-order-preferences-load', (event, folder) => {
    if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents ||
        event.senderFrame !== event.sender.mainFrame) return null;
    return diffOrderPreferences.load(folder);
  });
  ipcMain.handle('diff-order-preferences-save', (event, folder, preferences) => {
    if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents ||
        event.senderFrame !== event.sender.mainFrame) return false;
    return diffOrderPreferences.save(folder, preferences);
  });
  Menu.setApplicationMenu(null);
  // 別モジュールにも mainWin の取得方法を渡す（循環 require を避けるため関数で渡す）
  popouts.init({ getMainWin: () => mainWin });
  updater.init({ getMainWin: () => mainWin });
  mainWin = createWindow();
  updater.setupAutoUpdate();

  ipcMain.handle('clipboard-write-text', async (event, text) => {
    const allowedUrls = [
      pathToFileURL(path.join(root, 'index.html')).href,
      pathToFileURL(path.join(__dirname, 'windows', 'popout.html')).href,
    ];
    const senderUrl = event.senderFrame && event.senderFrame.url.split(/[?#]/)[0];
    if (!BrowserWindow.fromWebContents(event.sender) ||
        event.senderFrame !== event.sender.mainFrame || !allowedUrls.includes(senderUrl) ||
        typeof text !== 'string') return false;
    await clipboard.writeText(text);
    return true;
  });

  ipcMain.on('app-language-changed', (event, lang) => updater.setLanguage(lang));
  ipcMain.on('app-view-mode-changed', (event, mode) => {
    if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return;
    popouts.setViewMode(mode);
  });

  ipcMain.on('win-minimize',  () => { if (mainWin) mainWin.minimize(); });
  /* 最大化の解除は「標準のデスクトップサイズ」に落とす。
     起動時は作業領域いっぱいで開くため、素の unmaximize() では戻り先が定まらない。 */
  ipcMain.on('win-maximize',  () => {
    if (!mainWin) return;
    const wa = screen.getPrimaryDisplay().workArea;
    const b = mainWin.getBounds();
    const isFull = mainWin.isMaximized() ||
      (b.width >= wa.width - 8 && b.height >= wa.height - 8);
    if (isFull) applyStandardSize(mainWin); else mainWin.maximize();
  });
  // 表示モードを「コンパクト」にした時など、レンダラーから標準サイズを要求する
  ipcMain.on('win-standard-size', () => applyStandardSize(mainWin));
  // 「ワイド」にした時。トグルではなく必ず作業領域いっぱいにする
  ipcMain.on('win-maximize-full', () => {
    if (mainWin && !mainWin.isDestroyed() && !mainWin.isMaximized()) mainWin.maximize();
  });
  ipcMain.on('win-close',     () => { if (mainWin) mainWin.close(); });
  ipcMain.on('win-open-docs', () => { shell.openExternal('file:///' + docsPath.replace(/\\/g, '/')); });

  ipcMain.handle('osu-get-current-map-actions', () => {
    const target = getCurrentBeatmapActionTarget();
    return {
      canOpenFolder: !!(target && target.canOpenFolder),
      canOpenBeatmapPage: !!(target && target.beatmapSetId),
    };
  });

  ipcMain.handle('osu-open-current-folder', async () => {
    const target = getCurrentBeatmapActionTarget();
    if (!target || !target.canOpenFolder) return false;
    try {
      return (await shell.openPath(target.folder)) === '';
    } catch (_) {
      return false;
    }
  });

  ipcMain.handle('osu-open-current-beatmap-page', async () => {
    const target = getCurrentBeatmapActionTarget();
    if (!target || !target.beatmapSetId) return false;
    let url = 'https://osu.ppy.sh/beatmapsets/' + target.beatmapSetId;
    if (target.beatmapId) url += '#taiko/' + target.beatmapId;
    try {
      await shell.openExternal(url);
      return true;
    } catch (_) {
      return false;
    }
  });

  // リアルタイム表示を別ウィンドウで開く
  ipcMain.on('detach-panel', (e, name, lang) => {
    popouts.openPopout(name, lang);
  });

  // グラフを別ウィンドウに分離
  ipcMain.on('detach-chart', (e, chartId, lang) => popouts.openChartPopout(chartId, lang));
  ipcMain.on('chart-source-file', (event, source) => {
    if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return;
    fileBeatmapPath = source && typeof source.path === 'string' && path.isAbsolute(source.path)
      ? source.path
      : null;
    popouts.setChartSourceFile(source);
  });
  ipcMain.on('chart-source-mode', (event, mode) => {
    if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return;
    beatmapActionMode = ['osu', 'songs'].includes(mode) ? mode : 'file';
    songsLoadGeneration++;
    selectedSongsFolder = null;
    mapsetWatcher.watch(null);
    popouts.setChartSourceMode(mode);
  });
  ipcMain.on('diff-order-changed', (event, payload) => {
    if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return;
    popouts.setDiffOrder(payload);
  });

  /* 「osu! で開いている譜面」へ切り替えた直後など、レンダラーから現在の譜面情報を要求する。
     監視は譜面が変わった時しか送らないので、これが無いと切替時に空のままになる。 */
  ipcMain.on('osu-request-map-info', () => osuWatcher.resendMapInfo());

  // file モードの譜面ページを開く操作に使うメタデータを保持する。
  ipcMain.on('file-beatmap-meta', (e, data) => {
    if (mainWin && !mainWin.isDestroyed() && e.sender === mainWin.webContents) {
      fileBeatmapMeta = data || null;
    }
  });

  // 現在 osu! で開いている譜面のフォルダを .osz 相当の zip にまとめて返す。
  // knownFolder と同じフォルダなら再構築せず { unchanged:true } を返す。
  ipcMain.handle('osu-get-current-mapset', async (event, knownFolder, options) => {
    const osuPath = osuWatcher.getCurrentOsuPath();
    if (!osuPath) { mapsetWatcher.watch(null); return null; }

    const folder = path.dirname(osuPath);
    const sendProgress = payload => {
      if (!event.sender.isDestroyed()) event.sender.send('osu-mapset-progress', {
        requestId: options?.requestId, folder, ...payload
      });
    };
    if (knownFolder !== folder) sendProgress({ phase: 'loading' });
    // このフォルダの .osu 更新を監視（保存で自動反映）
    mapsetWatcher.watch(folder, event.sender);
    return readMapset(folder, {
      knownFolder,
      skipMultipleAudio: options?.skipMultipleAudio !== false,
      onBeatmaps: async sources => {
        const preferences = await diffOrderPreferences.load(folder);
        sendProgress({ phase: 'beatmaps', sources, preferences });
      }
    });
  });
});

app.on('window-all-closed', () => app.quit());
