const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  const source = fs.readFileSync(path.join(__dirname, '../../electron/inject/previewController.js'), 'utf8');
  const handlers = {}, copied = [], menus = [];
  const timeEl = { addEventListener: (name, fn) => { handlers[name] = fn; },
    getBoundingClientRect: () => ({ left: 28, top: 740, width: 70, height: 20 }),
    classList: { add() {}, remove() {} } };
  let time = 1234;
  const scope = vm.createContext({
    window: { location: {}, electronAPI: {
      copyText: text => copied.push(text),
    } },
    document: { getElementById: () => timeEl },
    setTimeout: fn => fn(), electronText: key => key,
    previewInput: { notes: [] }, getSpreadTime: () => time,
    timestampMenu: { show: options => menus.push(options) },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../checks/common/snapTiming.js'), 'utf8'), scope);
  vm.runInContext(source, scope);
  scope.fmtSpreadTime = ms => scope.formatElectronPreviewTime(ms, 'stable');
  // Execute the controller's timestamp handlers with isolated UI and bridge dependencies.
  vm.runInContext(source.slice(source.indexOf('    var timestampText ='), source.indexOf('    /* 毎フレーム:')), scope);
  return { scope, handlers, copied, menus, setTime: value => { time = value; },
    choose: async action => { menus.at(-1)[action === 'open' ? 'onOpen' : 'onCopy'](); } };
}

test('time double click retains timestamp copying and selected-note formatting', () => {
  const f = fixture();
  let prevented = false;
  f.handlers.dblclick({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(f.copied.pop(), '00:01:234 - ');
  f.scope.previewInput.notes = [{ time: 2000, combo: 7 }, { time: 1000, combo: 4 }];
  f.handlers.dblclick({ preventDefault() {} });
  assert.equal(f.copied.pop(), '00:01:000 (4,7) - ');
});

test('menus open and copy identical single or multiple note timestamps', async () => {
  const f = fixture();
  for (const notes of [[{ time: 1000, combo: 4 }], [{ time: 2000, combo: 7 }, { time: 1000, combo: 4 }]]) {
    const expected = notes.length === 1 ? '00:01:000 (4)' : '00:01:000 (4,7)';
    f.scope.showTimestampMenu('selection', null, notes, { clientX: 100, clientY: 200 });
    assert.equal(f.menus.at(-1).preview, expected + ' - ');
    await f.choose('open');
    assert.equal(f.scope.window.location.href, 'osu://edit/' + expected);
    f.scope.showTimestampMenu('selection', null, notes, { clientX: 100, clientY: 200 });
    await f.choose('copy');
    assert.equal(f.copied.pop(), expected + ' - ');
  }
});

test('current time menus freeze their timestamp independently of selection and playback', async () => {
  const f = fixture();
  f.scope.previewInput.notes = [{ time: 9000, combo: 9 }];
  f.scope.showTimestampMenu('current', 1234, [], { clientX: 10, clientY: 20 });
  f.setTime(5678);
  await f.choose('copy');
  assert.equal(f.copied.pop(), '00:01:234 - ');
  assert.equal(f.menus[0].openLabel, 'electronPreviewOpenCurrent');
  assert.equal(f.menus[0].preview, '');
  assert.equal(f.menus[0].anchorRect.left, 28);
  assert.equal(f.menus[0].anchorRect.top, 740);
});

test('negative positions and selections copy signed times but open zero in both display modes', async () => {
  for (const mode of ['stable', 'lazer']) {
    const f = fixture();
    f.scope.fmtSpreadTime = ms => f.scope.formatElectronPreviewTime(ms, mode);
    for (const [kind, notes, expected] of [
      ['current', [], '-00:01:234'],
      ['position', [], '-00:01:234'],
      ['selection', [{ time: -1234, combo: 2 }], '-00:01:234 (2)'],
      ['selection', [{ time: 1000, combo: 3 }, { time: -1234, combo: 2 }], '-00:01:234 (2,3)']
    ]) {
      f.scope.showTimestampMenu(kind, -1234, notes, { clientX: 10, clientY: 20 });
      f.setTime(5678);
      await f.choose('open');
      assert.equal(f.scope.window.location.href, 'osu://edit/00:00:000');
      await f.choose('copy');
      assert.equal(f.copied.pop(), expected + ' - ');
      f.setTime(-1234);
      f.scope.previewInput.notes = notes;
      f.handlers.dblclick({ preventDefault() {} });
      assert.equal(f.copied.pop(), expected + ' - ');
    }
  }
});

test('time menus stay above the time label regardless of click position; timeline menus follow the pointer', () => {
  let element;
  const makeElement = () => ({
    style: {}, appendChild() {}, setAttribute() {}, addEventListener() {},
    contains: () => false, remove() {},
    getBoundingClientRect: () => ({ width: 220, height: 80 }),
    querySelector: () => ({ focus() {} })
  });
  const scope = vm.createContext({
    document: { addEventListener() {}, createElement: makeElement,
      body: { appendChild: el => { element = el; } } },
    window: { addEventListener() {}, innerWidth: 1280, innerHeight: 800 }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../electron/inject/previewTimestampMenu.js'), 'utf8'), scope);
  const menu = scope.createElectronPreviewTimestampMenu();
  for (const x of [28, 65, 98]) {
    menu.show({ x, y: 750, anchorRect: { left: 28, top: 740 } });
    assert.equal(element.style.left, '28px');
    assert.equal(element.style.top, '652px');
  }
  menu.show({ x: 300, y: 200 });
  assert.equal(element.style.left, '300px');
  assert.equal(element.style.top, '200px');
});
