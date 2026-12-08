const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(scope, file) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
}

test('note information uses each onset including timing boundaries and red-line resets', () => {
  const scope = vm.createContext({});
  scope.window = scope;
  load(scope, 'app/electron/taikoTiming.js');
  scope.parseTaikoNotes = () => [-1, 0, 499, 500, 1000].map(time => ({ time }));
  load(scope, 'electron/inject/previewDiffData.js');
  const [diff] = scope.prepareElectronPreviewDiffs([{ text: '[TimingPoints]\n' +
    '0,500,4,1,0,80,1,0\n500,-99.00990099,4,1,0,0,0,0\n1000,400,4,1,0,60,1,0' }]);
  assert.deepEqual(Array.from(diff.notes, n => n.infoVolume), [80, 80, 80, 0, 60]);
  assert.deepEqual(Array.from(diff.notes, n => n.infoSv.toFixed(2)),
    ['1.00', '1.00', '1.00', '1.01', '1.00']);
});

test('note labels stay centered and opaque after all bodies, with translucent heads only when enabled', () => {
  const scope = vm.createContext({});
  scope.window = scope;
  load(scope, 'app/electron/taikoTiming.js');
  load(scope, 'app/electron/taikoNotes.js');
  load(scope, 'app/electron/taikoSpreadView.js');
  const events = [], states = [];
  let state = { globalAlpha: 1 };
  const ctx = new Proxy({
    save() { states.push({ ...state }); },
    restore() { state = states.pop(); },
    fill() { events.push({ type: 'fill', alpha: state.globalAlpha }); },
    fillText(text, x, y) { events.push({ type: 'text', text, x, y, alpha: state.globalAlpha }); },
    measureText: text => ({ width: text.length * 7 }),
  }, {
    get: (target, key) => key in target ? target[key] : key in state ? state[key] : () => {},
    set: (_, key, value) => { state[key] = value; return true; },
  });
  const canvas = { clientWidth: 1000, clientHeight: 500, getContext: () => ctx };
  const notes = [
    { time: 1000, kind: 'don' }, { time: 1020, kind: 'kat', big: true },
    { time: 1200, endTime: 1600, kind: 'drumroll' },
    { time: 1800, endTime: 2400, kind: 'denden', requiredHits: 8 },
  ].map((note, i) => ({ ...note, combo: i + 1, infoVolume: 80, infoSv: 1.01, vel: 0.3 }));
  const diff = { name: 'Oni', notes, red: [] };
  for (const svMode of [false, true]) {
    for (const mode of ['none', 'combo', 'volume', 'sv']) {
      events.length = 0;
      scope.drawTaikoSpread(canvas, [diff], 1000, { noteInfo: mode, svMode });
      const infoLabels = events.filter(e => e.type === 'text' &&
        canvas.__spreadGeom.hits.some(hit => e.x === hit.x && e.y === hit.y));
      if (mode === 'none') {
        assert.equal(infoLabels.length, 0);
        assert.ok(!events.some(e => e.type === 'fill' && e.alpha === 0.7));
      } else {
        assert.equal(infoLabels.length, 4);
        assert.ok(infoLabels.every(e => e.alpha === 1));
        assert.deepEqual(infoLabels.map(e => e.text), mode === 'combo' ? ['4', '3', '2', '1']
          : Array(4).fill(mode === 'volume' ? '80' : '1.01'));
        assert.equal(events.filter(e => e.type === 'fill' && e.alpha === 0.7).length, 4);
        const required = events.find(e => e.type === 'text' && e.text === '8');
        const balloon = canvas.__spreadGeom.hits.find(hit => hit.note.kind === 'denden');
        assert.ok(required.x > balloon.x, 'required hits stay on the body');
      }
    }
  }
});
