const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(scope, file) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
}

test('Snap labels share editor rounding, 1ms tolerance and staged special candidates', () => {
  const scope = vm.createContext({});
  load(scope, 'checks/common/snapTiming.js');
  const candidates = (time, beat, red = 0) => Array.from(
    scope.getTimingSnapDisplayCandidates(time, [{ time: red, beatLength: beat }]));
  for (const divisor of [1, 2, 3, 4, 6, 8, 12, 16, 5, 7, 9,
    10, 14, 18, 24, 32, 48, 11, 13, 15, 17, 19, 20, 21, 27, 28, 30, 36]) {
    for (const shift of [-1, 0, 1]) {
      assert.ok(candidates(10000 + shift, divisor * 10000).includes(divisor), `1/${divisor}, ${shift}ms`);
    }
    for (const shift of [-2, 2]) {
      assert.deepEqual(candidates(10000 + shift, divisor * 10000), []);
    }
  }
  assert.deepEqual(candidates(500, 500), [1], 'whole beats use the coarsest normal snap');
  assert.deepEqual(candidates(101, 500), [5], 'first-stage near match suppresses later stages');
  assert.deepEqual(candidates(51, 500), [10, 48], 'all matches in the earliest stage remain visible');
  for (const shift of [-1, 0, 1]) {
    assert.deepEqual(candidates(10000 + shift, 240000), [24], '1/24 suppresses redundant 1/48');
    assert.deepEqual(candidates(10000 + shift, 150000), [15], '1/15 suppresses redundant 1/30');
    assert.deepEqual(candidates(10000 + shift, 480000), [48], '1/48 remains when 1/24 does not match');
    assert.deepEqual(candidates(10000 + shift, 300000), [30], '1/30 remains when 1/15 does not match');
  }
  assert.deepEqual(Array.from(scope.findSupplementalOffsetSnaps(10000,
    { time: 0, beatLength: 240000 }), match => match.snap), [24, 48],
  'detailed snap checks retain their original candidate list');
  for (const [time, expected] of [[191948, 3], [191949, 1]]) {
    assert.deepEqual(candidates(time, 208.333333333333, 182574), [expected],
      'exact integer matches take priority before choosing the coarsest snap');
  }
  assert.deepEqual(candidates(-60, 480), [8], 'first red line extends backwards');
  assert.deepEqual(Array.from(scope.getTimingSnapDisplayCandidates(0, [])), []);
  assert.deepEqual(candidates(0, 0), []);
});

test('preview caches Snap labels for note positions, including new timing sections and unknown positions', () => {
  const scope = vm.createContext({});
  scope.window = scope;
  for (const file of ['checks/common/snapTiming.js', 'app/electron/taikoTiming.js',
    'app/electron/taikoNotes.js', 'electron/inject/previewGridTiming.js',
    'electron/inject/previewDiffData.js']) load(scope, file);
  scope.parseTaikoNotes = () => [0, 60, 121, 1000, 1100, 1102].map(time => ({ time }));
  const [diff] = scope.prepareElectronPreviewDiffs([{ text: '[TimingPoints]\n' +
    '0,480,4,1,0,80,1,0\n1000,600,4,1,0,80,1,0' }]);
  assert.deepEqual(Array.from(diff.notes, n => n.infoSnapText), ['1/1', '1/8', '1/4', '1/1', '1/6', '']);
});

test('note information uses each onset including timing boundaries and red-line resets', () => {
  const scope = vm.createContext({});
  scope.window = scope;
  load(scope, 'app/electron/taikoTiming.js');
  scope.parseTaikoNotes = () => [-1, 0, 499, 500, 1000].map(time => ({ time }));
  load(scope, 'electron/inject/previewGridTiming.js');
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
  load(scope, 'app/formatters/common.js');
  load(scope, 'app/electron/taikoSpreadView.js');
  const events = [], states = [];
  let state = { globalAlpha: 1 };
  const ctx = new Proxy({
    save() { states.push({ ...state }); },
    restore() { state = states.pop(); },
    fill() { events.push({ type: 'fill', alpha: state.globalAlpha }); },
    fillText(text, x, y) { events.push({ type: 'text', text, x, y, alpha: state.globalAlpha, font: ctx.font }); },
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
  ].map((note, i) => ({ ...note, combo: i + 1, infoVolume: 80, infoSv: 1.01, infoSnapText: '1/8', vel: 0.3 }));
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
          : Array(4).fill(mode === 'volume' ? '80' : mode === 'snap' ? '1/8' : '1.01'));
        assert.equal(events.filter(e => e.type === 'fill' && e.alpha === 0.7).length, 4);
        const required = events.find(e => e.type === 'text' && e.text === '8');
        const balloon = canvas.__spreadGeom.hits.find(hit => hit.note.kind === 'denden');
        assert.ok(required.x > balloon.x, 'required hits stay on the body');
      }
    }
  }
  for (const count of [1, 2, 3]) {
    notes[0].infoSnapText = ['1/11', '1/13', '1/17'].slice(0, count).join('\n');
    events.length = 0;
    scope.drawTaikoSpread(canvas, [diff], 1000, { noteInfo: 'snap', fitLanes: true });
    const hit = canvas.__spreadGeom.hits.find(hit => hit.note === notes[0]);
    const labels = events.filter(e => e.type === 'text' && /^(11|13|17)$/.test(e.text));
    assert.equal(labels.length, count);
    assert.ok(labels.every(e => Math.abs(e.x - hit.x) < hit.r && e.y > hit.y && e.y < hit.y + hit.r));
    assert.ok(Math.abs((labels[0].x + labels.at(-1).x) / 2 - hit.x) < 1e-9);
  }
  scope.document = { documentElement: { lang: 'ja' } };
  events.length = 0;
  scope.drawTaikoSpread(canvas, [diff], 1000, { noteInfo: 'combo' });
  assert.ok(events.some(event => event.text === 'Oni'));
  assert.ok(events.filter(event => event.type === 'text').every(event => event.font.includes('Arial') && !event.font.includes('Consolas')));
  scope.document.documentElement.lang = 'en';
  events.length = 0;
  scope.drawTaikoSpread(canvas, [diff], 1000, { noteInfo: 'combo' });
  assert.equal(events.find(event => event.text === 'Oni').font, '13px sans-serif');
});

test('Snap fractions use equal numerator and denominator sizes and horizontal bars within the note', () => {
  const scope = vm.createContext({});
  load(scope, 'app/formatters/common.js');
  load(scope, 'app/electron/taikoSpreadView.js');
  const text = [], bars = [];
  const ctx = {
    save() {}, restore() {},
    measureText(value) { return { width: value.length * parseFloat(this.font) * 0.6 }; },
    fillText(value, x, y) { text.push({ value, x, y, size: parseFloat(this.font) }); },
    fillRect(...args) { bars.push(args); },
  };
  for (const radius of [4, 12, 24]) {
    for (const candidates of ['1/8', '1/10\n1/48', '1/11\n1/13\n1/17']) {
      text.length = 0; bars.length = 0;
      scope.drawTaikoSnapFractions(ctx, candidates, 100, 50, radius);
      assert.equal(bars.length, candidates.split('\n').length);
      for (let i = 0; i < text.length; i += 2) {
        const numerator = text[i], denominator = text[i + 1];
        assert.equal(numerator.value, '1');
        assert.equal(numerator.size, denominator.size);
        assert.equal(numerator.x, denominator.x);
        assert.ok(numerator.y < bars[i / 2][1] && bars[i / 2][1] < denominator.y);
        for (const label of [numerator, denominator]) {
          assert.ok(Math.abs(label.x - 100) < radius);
          assert.ok(Math.abs(label.y - 50) + label.size / 2 <= radius);
        }
      }
      assert.ok(Math.abs((bars[0][0] + bars.at(-1)[0] + bars.at(-1)[2]) / 2 - 100) < 1e-9);
    }
  }
  assert.equal(scope.taikoNoteInfoText({}, 'snap'), '？');
});
