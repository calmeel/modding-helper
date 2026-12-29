const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const vm = require('node:vm');
const { test } = require('node:test');
const { loadScripts } = require('../helpers/loadScripts.cjs');

const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture({ packaged = true, response = 0 } = {}) {
  const updater = new EventEmitter();
  const messages = [], taskbar = [], dialogs = [], downloads = [], timers = [];
  let checks = 0;
  updater.checkForUpdates = async () => { checks++; };
  updater.downloadUpdate = () => new Promise((resolve, reject) => downloads.push({ resolve, reject }));
  updater.quitAndInstall = () => {};
  const scope = vm.createContext({ module: { exports: {} }, console: { error() {} }, setImmediate,
    setTimeout: callback => timers.push(callback),
    require(name) {
      if (name === 'electron') return { app: { isPackaged: packaged }, dialog: {
        showMessageBox: async (_, options) => {
          dialogs.push(options);
          return { response };
        }
      } };
      if (name === 'electron-updater') return { autoUpdater: updater };
      throw new Error('Unexpected dependency: ' + name);
    }
  });
  loadScripts(scope, 'electron/services/updater.js');
  const service = scope.module.exports;
  service.init({ getMainWin: () => ({ isDestroyed: () => false,
    setProgressBar: value => taskbar.push(value),
    webContents: { send: (...args) => messages.push(args) }
  }) });
  service.setupAutoUpdate();
  return { updater, service, messages, taskbar, dialogs, downloads, timers,
    get checks() { return checks; },
    async accept() {
      updater.emit('update-available', { version: '2.0.0' });
      await tick();
    }
  };
}

test('update progress starts immediately, stays active at 100%, and clears before the restart dialog', async () => {
  const f = fixture({ response: 1 });
  await f.accept();
  assert.equal(f.downloads.length, 0, 'Later must not start progress or a download');
  assert.deepEqual(f.messages, []);

  const accepted = fixture();
  await accepted.accept();
  assert.equal(accepted.downloads.length, 1);
  assert.deepEqual(accepted.messages.at(-1), ['update-progress', 0, 'preparing']);
  assert.equal(accepted.taskbar.at(-1), 2);
  for (const [percent, pct, phase, taskbar] of [
    [0, 0, 'downloading', 0], [42.8, 42, 'downloading', 0.42],
    [99.9, 99, 'downloading', 0.99], [100, 100, 'finalizing', 2]
  ]) {
    accepted.updater.emit('download-progress', { percent });
    assert.deepEqual(accepted.messages.at(-1), ['update-progress', pct, phase]);
    assert.equal(accepted.taskbar.at(-1), taskbar);
    assert.equal(accepted.dialogs.length, 1, 'progress must remain until download completion');
  }
  accepted.updater.emit('update-downloaded', { version: '2.0.0' });
  assert.equal(accepted.messages.at(-1)[1], -1);
  assert.equal(accepted.taskbar.at(-1), -1);
  assert.equal(accepted.dialogs.length, 2);
  assert.match(accepted.dialogs[1].message, /2\.0\.0/);
  await tick();
  const count = accepted.messages.length;
  accepted.updater.emit('download-progress', { percent: 100 });
  assert.equal(accepted.messages.length, count, 'late progress must not redisplay the bar');
});

test('download failure clears progress, ignores late events and allows a new attempt', async () => {
  const f = fixture();
  await f.accept();
  const error = new Error('Connection lost');
  f.updater.emit('error', error);
  f.downloads[0].reject(error);
  await tick();
  assert.equal(f.messages.at(-1)[1], -1);
  assert.equal(f.taskbar.at(-1), -1);
  assert.equal(f.dialogs.length, 2, 'error event and rejected promise share one error dialog');
  assert.equal(f.dialogs[1].type, 'error');
  const count = f.messages.length;
  f.updater.emit('download-progress', { percent: 42 });
  assert.equal(f.messages.length, count);
  await f.accept();
  assert.equal(f.downloads.length, 2);
  assert.deepEqual(f.messages.at(-1), ['update-progress', 0, 'preparing']);
});

test('update checks remain disabled in development and delayed in packaged apps', async () => {
  const dev = fixture({ packaged: false });
  assert.equal(dev.timers.length, 0);
  assert.equal(dev.updater.listenerCount('update-available'), 0);
  const packaged = fixture();
  assert.equal(packaged.checks, 0);
  packaged.timers[0]();
  await tick();
  assert.equal(packaged.checks, 1);
  assert.equal(packaged.updater.autoDownload, false);
});
