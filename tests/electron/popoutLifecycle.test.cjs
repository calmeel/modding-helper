const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

test('only realtime panels open, start hidden, show when ready and receive timing updates', () => {
  const windows = [], mainMessages = [];
  class BrowserWindow {
    constructor(options) {
      this.options = options;
      this.size = [options.width, options.height];
      this.minimumSize = [options.minWidth, options.minHeight];
      this.maximumSize = [0, options.maxHeight];
      this.events = {};
      this.messages = [];
      this.visible = false;
      this.destroyed = false;
      this.focused = false;
      this.webContents = {
        send: (...args) => this.messages.push(args),
        on: (event, fn) => { this.events[event] = fn; }
      };
      windows.push(this);
    }
    setMenu() {}
    setAlwaysOnTop() {}
    getSize() { return this.size; }
    setSize(width, height) { this.size = [width, height]; }
    setMinimumSize(width, height) { this.minimumSize = [width, height]; }
    setMaximumSize(width, height) { this.maximumSize = [width, height]; }
    loadURL(url) { this.url = url; }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    show() { this.visible = true; }
    focus() { this.focused = true; }
    on(event, fn) { this.events[event] = fn; }
    destroy() { this.destroyed = true; this.events.closed(); }
  }
  const filename = path.join(__dirname, '../../electron/windows/popouts.js');
  const context = { __dirname: path.dirname(filename), module: { exports: {} }, setTimeout() {},
    require(name) {
      if (name === 'electron') return { BrowserWindow, screen: { getPrimaryDisplay: () => ({ workAreaSize: { height: 900 } }) } };
      if (name === '../services/windowLinks') return { configureWindowLinks() {} };
      return require(name);
    } };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context);
  const popouts = context.module.exports;
  popouts.init({ getMainWin: () => ({ isDestroyed: () => false,
    webContents: { send: (...args) => mainMessages.push(args) } }) });
  popouts.openPopout('metadata', 'ja');
  assert.equal(windows.length, 0, 'retired metadata panel cannot be opened');
  popouts.openChartPopout('offsetWaveformCanvas', 'ja');
  assert.equal(windows.length, 0, 'disabled waveform tool cannot open a chart popout');
  assert.equal(popouts.sendMapMetaToPopout, undefined);
  const initial = { time: 1000 };
  popouts.broadcastOsuData('osu-timing-info', initial);
  popouts.setViewMode('compact');
  popouts.openPopout('timing', 'en');
  const win = windows[0];
  assert.equal(win.options.show, false);
  assert.equal(win.options.alwaysOnTop, true);
  assert.deepEqual(win.minimumSize, [210, 216]);
  assert.deepEqual(win.size, [210, 216]);
  assert.equal(win.isVisible(), false);
  win.events['did-finish-load']();
  assert.equal(win.isVisible(), true, 'normal app still shows realtime panel when ready');
  assert.deepEqual(win.messages, [['osu-timing-info', initial], ['app-view-mode-changed', 'compact']]);
  popouts.setViewMode('wide');
  assert.deepEqual(win.minimumSize, [230, 230]);
  assert.deepEqual(win.maximumSize, [0, 230]);
  assert.deepEqual(win.size, [230, 230]);
  assert.deepEqual(win.messages.at(-1), ['app-view-mode-changed', 'wide']);
  popouts.setViewMode('compact');
  assert.deepEqual(win.minimumSize, [210, 216]);
  assert.deepEqual(win.maximumSize, [0, 216]);
  assert.deepEqual(win.size, [210, 216]);
  win.setSize(300, 216);
  popouts.setViewMode('wide');
  assert.deepEqual(win.size, [300, 230], 'preserve a manually expanded width');
  const messageCount = win.messages.length;
  popouts.setViewMode('invalid');
  assert.equal(win.messages.length, messageCount);
  const next = { time: 2000 };
  popouts.broadcastOsuData('osu-timing-info', next);
  assert.deepEqual(win.messages.at(-1), ['osu-timing-info', next]);
  popouts.openPopout('timing', 'ja');
  assert.equal(windows.length, 1);
  assert.equal(win.focused, true);
  popouts.closeAll();
  assert.equal(win.isDestroyed(), true);
  assert.deepEqual(mainMessages.at(-1), ['panel-redocked', 'timing']);
});

test('realtime panel applies compact mode and restores wide mode while open', () => {
  const classes = new Set();
  const root = { classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } } };
  let onViewMode;
  const html = fs.readFileSync(path.join(__dirname, '../../electron/windows/popout.html'), 'utf8');
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    URLSearchParams,
    location: { search: '?panel=timing&lang=ja' },
    document: { documentElement: {}, getElementById: id => id === 'root' ? root : { addEventListener() {} } },
    window: { electronAPI: { onViewMode: callback => { onViewMode = callback; } } },
  });
  onViewMode('compact');
  assert.equal(classes.has('etb-compact'), true);
  onViewMode('wide');
  assert.equal(classes.has('etb-compact'), false);
});
