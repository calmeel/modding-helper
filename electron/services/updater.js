// オートアップデート（electron-updater + GitHub Releases）を設定するモジュール。
//
// 起動少し後に更新を確認し、ダイアログで承諾を得てからダウンロード＆再起動する。
// 進捗はタスクバーとアプリ内バーの両方に出す。
const { app, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');

let getMainWin = () => null;
let currentLang = 'ja';

const messages = {
  en: {
    title: 'Update',
    failed: 'The update failed.',
    installManually: 'Please install the latest version manually.',
    available: (version) => 'A new version, v' + version + ', is available.',
    confirm: 'Update now?\n(The app will restart automatically after downloading.)',
    update: 'Update',
    later: 'Later',
    downloaded: (version) => 'Version ' + version + ' has finished downloading.',
    restartToApply: 'Restart the app to apply the update.',
    restartNow: 'Restart now',
  },
  ja: {
    title: 'アップデート',
    failed: 'アップデートに失敗しました。',
    installManually: 'お手数ですが、最新版を手動でインストールしてください。',
    available: (version) => '新しいバージョン v' + version + ' があります。',
    confirm: '今すぐアップデートしますか？\n（ダウンロード後、自動で再起動して適用します）',
    update: 'アップデート',
    later: '後で',
    downloaded: (version) => 'v' + version + ' のダウンロードが完了しました。',
    restartToApply: '再起動して適用します。',
    restartNow: '今すぐ再起動',
  },
};

function text(key, value) {
  const entry = messages[currentLang][key];
  return typeof entry === 'function' ? entry(value) : entry;
}

function setLanguage(lang) {
  currentLang = lang === 'en' ? 'en' : 'ja';
}

// 生きているメイン窓（無ければ null）。ダイアログの親に使う
function liveWin() {
  const w = getMainWin();
  return w && !w.isDestroyed() ? w : null;
}

// main.js から mainWin の取得方法を受け取る
function init(opts) {
  if (opts && typeof opts.getMainWin === 'function') getMainWin = opts.getMainWin;
}

// electron-updater のイベントを配線し、少し遅らせて更新確認を開始する
function setupAutoUpdate() {
  if (!app.isPackaged) return;  // 開発時(electron .)は更新しない
  autoUpdater.autoDownload = false;              // ダイアログで承諾を得てから DL する
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.disableDifferentialDownload = true; // 差分DLの不具合を避け、確実なフルDLにする

  let dialogOpen = false;
  let updating = false;

  const sendProgress = (pct, phase = 'downloading') => {
    const w = liveWin();
    if (!w) return;
    // 準備中も動作中と分かるよう、タスクバーを不定進捗表示にする。
    w.setProgressBar(pct < 0 ? -1 : phase === 'downloading' ? pct / 100 : 2);
    try { w.webContents.send('update-progress', pct, phase); } catch (_) {}
  };

  const onUpdateError = (err) => {
    console.error('[updater]', err && err.message ? err.message : err);
    if (!updating) return;  // ユーザーが更新を開始していない時は黙る
    updating = false;
    sendProgress(-1);
    dialog.showMessageBox(liveWin(), {
      type: 'error', title: text('title'), noLink: true, buttons: ['OK'],
      message: text('failed'),
      detail: (err && err.message ? err.message : String(err)) +
        '\n\n' + text('installManually'),
    }).catch(() => {});
  };

  autoUpdater.on('update-available', (info) => {
    if (dialogOpen || updating) return;
    dialogOpen = true;
    dialog.showMessageBox(liveWin(), {
      type: 'info',
      title: text('title'),
      message: text('available', info.version),
      detail: text('confirm'),
      buttons: [text('update'), text('later')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    }).then((res) => {
      dialogOpen = false;
      if (res.response === 0) {
        updating = true;
        sendProgress(0, 'preparing');  // ダウンロード開始前から即時表示
        autoUpdater.downloadUpdate().catch(onUpdateError);
      }
    }).catch(() => { dialogOpen = false; });
  });

  autoUpdater.on('download-progress', (p) => {
    if (!updating) return;
    const pct = Math.max(0, Math.min(100, Math.floor(p.percent)));
    sendProgress(pct, pct >= 100 ? 'finalizing' : 'downloading');
  });

  autoUpdater.on('update-downloaded', (info) => {
    updating = false;
    sendProgress(-1);
    dialog.showMessageBox(liveWin(), {
      type: 'info',
      title: text('title'),
      message: text('downloaded', info.version),
      detail: text('restartToApply'),
      buttons: [text('restartNow'), text('later')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    }).then((res) => {
      if (res.response === 0) {
        setImmediate(() => autoUpdater.quitAndInstall());
      }
    }).catch(() => {});
  });

  autoUpdater.on('error', onUpdateError);

  // メイン窓が表示された後に確認（UI 表示前にダイアログが出ないよう少し遅延）
  setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 4000);
}

module.exports = { init, setLanguage, setupAutoUpdate };
