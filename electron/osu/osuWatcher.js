// Modding Helper — Copyright (c) 2026 calmeel
// SPDX-License-Identifier: GPL-3.0-only
// Monitoring integration modified for Modding Helper, 2026-12-06.
// Implementation references and retained notices: THIRD_PARTY_NOTICES.md.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// 監視処理の構成と関連プロジェクトは docs/development/realtime-monitoring.md を参照。
// powershell.exe は asar 内ファイルを読めないため、パッケージ版では asarUnpack で
// 展開された app.asar.unpacked 側のパスを使う（開発時は 'app.asar' を含まないので無変換）。
const PS1_PATH = path.join(__dirname, 'osuMemory.ps1').replace('app.asar', 'app.asar.unpacked');
const VISUAL_BPM_REFERENCE_SLIDER_MULTIPLIER = 1.4;

let psProcess = null;
let win_ = null;
let lastSentPath = null;
let cachedTimingPoints = null;
let cachedSliderMultiplier = VISUAL_BPM_REFERENCE_SLIDER_MULTIPLIER;
let lastTimingMs = -2;  // -2 = 未初期化、-1 = 取得不可
let lastEditing = null; // 直近の editing フラグ（状態変化検出用）
let lastState = -999;   // 直近の osu! 状態（dev ログ用）

// osu! の状態(OsuModes)。Play はゲームプレイと「エディタのテストプレイ」の両方で 2 になり、
// 状態値だけでは区別できない。そこで「Play に入る直前の画面」を覚えておき、
// Edit から入った Play＝テストプレイ とみなす（本番プレイは選曲画面から入る）。
const OSU_EDIT = 1, OSU_PLAY = 2;
// 一瞬だけ挟まることがある状態。これらは「直前の画面」として採用しない
const OSU_TRANSIENT = [8 /*Update*/, 9 /*Busy*/, 10 /*Unknown*/];
let lastScreen = -999;  // Play・一時状態を除いた直近の画面

// データ配信の差し替え口。main.js がブロードキャスタ（メイン+ポップアウトへ送信）を
// 設定する。未設定ならメインウィンドウへ直接送る。
let deliverFn = null;
function setDeliver(fn) { deliverFn = fn; }
function deliver(channel, data) {
  if (deliverFn) { deliverFn(channel, data); return; }
  if (win_ && !win_.isDestroyed()) win_.webContents.send(channel, data);
}

function parseOsuFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/);
  const meta = {};
  const timingPoints = [];
  let sliderMultiplier = VISUAL_BPM_REFERENCE_SLIDER_MULTIPLIER;
  let section = '';

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1);
      continue;
    }
    if (section === 'Metadata') {
      const idx = line.indexOf(':');
      if (idx !== -1) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        meta[key] = val;
      }
    }
    if (section === 'Difficulty' && line.startsWith('SliderMultiplier:')) {
      const value = parseFloat(line.slice(line.indexOf(':') + 1));
      if (Number.isFinite(value) && value > 0) sliderMultiplier = value;
    }
    if (section === 'Events') {
      const match = line.match(/^0,0,"(.+?)"/);
      if (match) meta.Background = match[1];
    }
    if (section === 'TimingPoints') {
      const parts = line.split(',');
      if (parts.length >= 7) {
        const offset      = parseFloat(parts[0]);
        const beatLength  = parseFloat(parts[1]);
        const parsedMeter = Number(parts[2]);
        const meter       = Number.isInteger(parsedMeter) && parsedMeter > 0 ? parsedMeter : 4;
        const parsedVolume = parseInt(parts[5], 10);
        const volume      = Number.isFinite(parsedVolume) ? parsedVolume : 100;
        const uninherited = parseInt(parts[6], 10) === 1;
        if (!isNaN(offset) && !isNaN(beatLength) && beatLength !== 0) {
          timingPoints.push({ offset, beatLength, meter, volume, uninherited });
        }
      }
    }
  }

  timingPoints.sort((a, b) => a.offset - b.offset);
  meta._timingPoints = timingPoints;
  meta._sliderMultiplier = sliderMultiplier;
  return meta;
}

// 指定 ms 時点でのタイミングプロパティを計算する
// 赤線 (uninherited) ごとに SV をリセットし、直後の緑線 (inherited) で上書き
function computeTimingAt(timingPoints, ms) {
  const firstRed = timingPoints.find(tp => tp.uninherited);
  // 最初の赤線より前は、その赤線のBPM・拍子・音量と既定SVを使う。
  // 同時刻の緑線は、その時刻に到達してから反映する。
  if (firstRed && ms < firstRed.offset) {
    return { bpm: 60000 / firstRed.beatLength, meter: firstRed.meter, sv: 1.0, volume: firstRed.volume };
  }
  let bpm = null;
  let meter = null;
  let sv = 1.0;
  let volume = firstRed ? firstRed.volume : 100;

  for (const tp of timingPoints) {
    if (tp.offset > ms) break;
    if (tp.uninherited) {
      bpm    = 60000 / tp.beatLength;
      meter  = tp.meter;
      sv     = 1.0;
      volume = tp.volume;
    } else {
      sv     = -100 / tp.beatLength;
      volume = tp.volume;
    }
  }

  return { bpm, meter, sv, volume };
}

function sendMapInfo(filePath) {
  if (!win_ || win_.isDestroyed()) return;
  try {
    const meta = parseOsuFile(filePath);
    cachedTimingPoints = meta._timingPoints || [];
    cachedSliderMultiplier = meta._sliderMultiplier;
    lastTimingMs = -2;

    const bgFile = meta.Background
      ? path.join(path.dirname(filePath), meta.Background)
      : null;

    let bgDataUrl = null;
    if (bgFile && fs.existsSync(bgFile)) {
      const ext  = path.extname(bgFile).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
      bgDataUrl  = `data:${mime};base64,${fs.readFileSync(bgFile).toString('base64')}`;
    }

    deliver('osu-map-info', {
      title:         meta.Title         || '',
      titleUnicode:  meta.TitleUnicode  || '',
      artist:        meta.Artist        || '',
      artistUnicode: meta.ArtistUnicode || '',
      creator:       meta.Creator       || '',
      source:        meta.Source        || '',
      tags:          meta.Tags          || '',
      diffFileName:  path.basename(filePath),  // 現在 osu! で開いている .osu 名（グラフのマーカー用）
      bgDataUrl,
    });
  } catch (_) {}
}

function clearMapInfo() {
  if (!win_ || win_.isDestroyed()) return;
  cachedTimingPoints = null;
  cachedSliderMultiplier = VISUAL_BPM_REFERENCE_SLIDER_MULTIPLIER;
  lastTimingMs = -2;
  deliver('osu-map-info', null);
  deliver('osu-timing-info', null);
}

function resolveBeatmapPath(filePath) {
  if (fs.existsSync(filePath)) return filePath;

  // osu! 内部にだけフォルダ名末尾の半角スペースが残る場合がある。
  // 元のパスを優先し、補正先の譜面が実在する場合だけ採用する。
  const folder = path.dirname(filePath);
  const folderName = path.basename(folder);
  const trimmedFolderName = folderName.replace(/ +$/, '');
  if (!trimmedFolderName || trimmedFolderName === folderName) return filePath;
  const candidate = path.join(path.dirname(folder), trimmedFolderName, path.basename(filePath));
  return fs.existsSync(candidate) ? candidate : filePath;
}

function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;

  if (trimmed === 'NOT_RUNNING' || trimmed === 'NOT_FOUND') {
    if (lastSentPath !== null) {
      lastSentPath = null;
      clearMapInfo();
    }
    return;
  }

  // 旧形式との互換性: 裸の .osu パスを beatmap として扱う
  if (trimmed.endsWith('.osu')) {
    const filePath = resolveBeatmapPath(trimmed);
    if (filePath === lastSentPath) return;
    lastSentPath = filePath;
    sendMapInfo(filePath);
    return;
  }

  if (trimmed.startsWith('TIME:')) {
    // 形式: "TIME:<ms>:<status>"。status: 0=Menu,1=Edit,2=Play,...,22=Tourney,-1=失敗。
    const rest = trimmed.slice(5);
    const ci = rest.indexOf(':');
    const ms = parseInt(ci >= 0 ? rest.slice(0, ci) : rest, 10);
    const state = ci >= 0 ? parseInt(rest.slice(ci + 1), 10) : -1;
    // Play 以外（かつ一時状態でない）なら「直前の画面」として記憶しておく。
    // Play 中は更新しないので、Play に入る前の画面が保持され続ける。
    if (state !== OSU_PLAY && OSU_TRANSIENT.indexOf(state) < 0) lastScreen = state;

    // プレビュー追従を許可する条件:
    //   ・Edit 画面
    //   ・Edit から入った Play＝エディタのテストプレイ
    // 本番プレイ（選曲画面から入った Play）は不許可。ツール起動時に既に Play だった
    // 場合は lastScreen が未初期化のままなので不許可＝フェイルセーフに倒れる。
    const editing = state === OSU_EDIT || (state === OSU_PLAY && lastScreen === OSU_EDIT);
    if (!win_ || win_.isDestroyed()) return;

    if (state !== lastState) {
      lastState = state;
      console.log('[osu] status =', state, editing ? '(プレビュー追従 ON)' : '(プレビュー追従 OFF)');
    }

    if (ms < 0) {
      if (lastTimingMs !== -1) {
        lastTimingMs = -1;
        deliver('osu-timing-info', null);
      }
      return;
    }

    // time も editing も変わっていなければスキップ（状態変化は必ず通す）
    if (ms === lastTimingMs && editing === lastEditing) return;
    lastTimingMs = ms;
    lastEditing = editing;

    if (!cachedTimingPoints || cachedTimingPoints.length === 0) {
      deliver('osu-timing-info', { time: ms, bpm: null, meter: null, sv: null, volume: null, vbpm: null, editing });
      return;
    }

    const { bpm, meter, sv, volume } = computeTimingAt(cachedTimingPoints, ms);
    // スプレッド比較と同じく、SliderMultiplier 1.40・SV 1.00 を基準に換算する。
    const vbpm = bpm !== null
      ? bpm * sv * (cachedSliderMultiplier / VISUAL_BPM_REFERENCE_SLIDER_MULTIPLIER)
      : null;
    deliver('osu-timing-info', { time: ms, bpm, meter, sv, volume, vbpm, editing });
    return;
  }
}

function spawnWatcher() {
  if (!win_ || win_.isDestroyed()) return;

  psProcess = spawn('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy', 'Bypass',
    '-File', PS1_PATH,
  ], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });

  let buf = '';
  psProcess.stdout.on('data', (data) => {
    buf += data.toString('utf8');
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) handleLine(line);
  });

  psProcess.on('exit', () => {
    psProcess = null;
    if (win_ && !win_.isDestroyed()) {
      setTimeout(spawnWatcher, 3000);
    }
  });
}

function start(win) {
  // 配布・チェックアウト時の欠落を、再起動ループで隠さず呼び出し元へ知らせる。
  fs.accessSync(PS1_PATH, fs.constants.R_OK);
  win_ = win;
  spawnWatcher();
}

function stop() {
  win_ = null;
  if (psProcess) {
    psProcess.kill();
    psProcess = null;
  }
}

// 現在 osu! で開いている .osu の絶対パス（なければ null）
function getCurrentOsuPath() {
  return lastSentPath;
}

// 現在の譜面情報をもう一度送る。
// 通常は「パスが変わった時」しか送らないので、ツール側が後から osu! モードへ
// 切り替えた場合に何も届かない（osu! 側で譜面を切り替えるまで空のまま）。
// sendMapInfo が lastTimingMs をリセットするため、時刻が動いていなくても
// 次の TIME 行が届く＝リアルタイム表示も埋まる。
function resendMapInfo() {
  if (!win_ || win_.isDestroyed()) return;
  if (lastSentPath) sendMapInfo(lastSentPath);
  else clearMapInfo();
}

module.exports = { start, stop, getCurrentOsuPath, setDeliver, resendMapInfo };
