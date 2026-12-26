const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture() {
  const scope = vm.createContext({});
  scope.window = scope;
  for (const file of ['app/formatters/common.js', 'app/parsers/osuParser.js', 'checks/sv/barlineTiming.js',
    'app/electron/taikoTiming.js', 'app/electron/taikoNotes.js',
    'app/electron/taikoSpreadView.js', 'electron/inject/previewGridTiming.js',
    'electron/inject/previewDiffData.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
  }
  const events = [], states = [];
  let state = { globalAlpha: 1 };
  const ctx = new Proxy({
    save() { states.push({ ...state }); },
    restore() { state = states.pop(); },
    measureText: text => ({ width: text.length * 7 }),
    fill() { events.push({ type: 'fill', alpha: state.globalAlpha, color: state.fillStyle }); },
    stroke() { events.push({ type: 'stroke', alpha: state.globalAlpha, color: state.strokeStyle }); },
  }, {
    get: (target, key) => key in target ? target[key] : key in state ? state[key] : () => {},
    set: (_, key, value) => { state[key] = value; return true; }
  });
  const canvas = { clientWidth: 1000, clientHeight: 400, getContext: () => ctx };
  const prepare = timing => scope.prepareElectronPreviewDiffs([{ text:
    '[Difficulty]\nSliderMultiplier:1.4\n[TimingPoints]\n' + timing +
    '\n[HitObjects]\n256,192,20000,8,0,22000' }])[0];
  const draw = (diff, time, mode = 'stable', options = {}) => {
    events.length = 0;
    scope.drawTaikoSpread(canvas, [diff], time, { svMode: true, displayMode: mode, ...options });
    return canvas.__spreadGeom.hits;
  };
  const body = () => events.find(event => event.type === 'fill' && event.color === '#d9dce2');
  const ring = () => events.find(event => event.type === 'stroke' && event.color === 'rgba(244,246,250,0.9)');
  return { scope, canvas, ctx, events, prepare, draw, body, ring };
}

// Fixed expectations from stable IL: 06003A25 (P), 06001136 (L),
// 0600112A / 0600112B (warning/body fades), 06003D2E (float SV clamp).
test('stable spinner timings match first-red, green-first, same-time ordering and own SV examples', () => {
  const f = fixture();
  const cases = [
    ['0,500,4,1,0,80,1,0', 2551, 2551],
    ['0,100,4,1,0,80,1,0\n1000,500,4,1,0,80,1,0\n15000,-1000,4,1,0,80,0,0', 510, 25510],
    ['0,-100,4,1,0,80,0,0\n100,500,4,1,0,80,1,0', 5000, 2551],
    ['0,500,4,1,0,80,1,0\n0,-50,4,1,0,80,0,0', 1275, 1275],
    ['0,-50,4,1,0,80,0,0\n0,500,4,1,0,80,1,0', 2551, 2551],
    ['0,500,4,1,0,80,1,0\n15000,-50,4,1,0,80,0,0', 2551, 1275],
    ['0,500,4,1,0,80,1,0\n15000,400,4,1,0,80,1,0', 2551, 2040],
    ['0,500,4,1,0,80,1,0\n15000,-1,4,1,0,80,0,0', 2551, 255],
    ['0,500,4,1,0,80,1,0\n15000,-20000,4,1,0,80,0,0', 2551, 255102],
    ['0,500,4,1,0,80,1,0\n15000,100,4,1,0,80,0,0', 2551, 2551],
    ['0,196.000005,4,1,0,80,1,0', 1000, 1000],
    ['0,500,4,1,0,80,1,0\n0.9,-50,4,1,0,80,0,0', 1275, 1275],
  ];
  for (const [timing, preempt, lifetime] of cases) {
    const [note] = f.prepare(timing).notes;
    assert.equal(note.stableSwellPreemptMs, preempt, timing);
    assert.equal(note.stableSwellLifetimeMs, lifetime, timing);
  }
});

test('stable warning obeys both P and L, and warning/body fades retain their separate boundaries', () => {
  const f = fixture();
  const diff = f.prepare('0,500,4,1,0,80,1,0\n15000,-1000,4,1,0,80,0,0');
  assert.equal(f.draw(diff, 20000 - 2552).length, 0);
  assert.equal(f.draw(diff, 20000 - 2551).length, 1);
  assert.equal(f.ring().alpha, 0);
  f.draw(diff, 20000 - 2550);
  assert.ok(f.ring().alpha > 0 && f.ring().alpha < 1);
  f.draw(diff, 20000 - 1530);
  assert.equal(f.ring().alpha, 1);
  assert.equal(f.body().alpha, 0);
  f.draw(diff, 19999);
  assert.equal(f.body().alpha, 0);
  f.draw(diff, 20000);
  assert.equal(f.body().alpha, 1 / 201);
  f.draw(diff, 20200);
  assert.equal(f.body().alpha, 1);
  const fast = f.prepare('0,500,4,1,0,80,1,0\n15000,-50,4,1,0,80,0,0');
  assert.equal(f.draw(fast, 20000 - 1276).length, 0, 'own SV limits display even with a longer P');
});

test('lazer low-SV spinner stays visible before stable P and has no stable warning/body fade', () => {
  const f = fixture();
  const diff = f.prepare('0,500,4,1,0,80,1,0\n1000,-1000,4,1,0,80,0,0');
  assert.equal(f.draw(diff, 10000, 'stable').length, 0);
  assert.equal(f.draw(diff, 10000, 'lazer').length, 1);
  assert.equal(f.body().alpha, 1);
  assert.equal(f.ring().alpha, 1);
  assert.equal(f.draw(diff, -100000, 'lazer').length, 0, 'a spinner outside the screen does not appear');
  const normal = f.prepare('0,500,4,1,0,80,1,0');
  assert.equal(f.draw(normal, 10000, 'lazer').length, 0, 'normal SV has a shorter visible lead-in');
  const highFirst = f.prepare('0,100,4,1,0,80,1,0\n1000,500,4,1,0,80,1,0\n1000,-1000,4,1,0,80,0,0');
  const x = f.draw(diff, 10000, 'lazer')[0].x;
  assert.equal(f.draw(highFirst, 10000, 'lazer')[0].x, x, 'lazer ignores first-point preempt');
  assert.equal(f.body().alpha, 1);
});

test('lazer upper layer begins at S-100, keeps hit testing in drawing order and reverses on seek', () => {
  const f = fixture();
  const diff = f.prepare('0,500,4,1,0,80,1,0\n1000,-1000,4,1,0,80,0,0');
  const spinner = diff.notes[0];
  const circle = { time: 19900, kind: 'don', vel: spinner.vel };
  diff.notes.unshift(circle);
  const last = (time, mode = 'lazer') => f.draw(diff, time, mode).at(-1).note;
  assert.equal(last(19899), circle);
  assert.equal(last(19900), spinner);
  assert.equal(f.events.filter(event => event.type === 'fill').at(-1).color, '#747983');
  assert.equal(last(19900, 'stable'), circle);
  assert.equal(last(19899), circle, 'seeking backwards restores the normal layer');
  const x = last(20000) && f.canvas.__spreadGeom.hits.at(-1).x;
  last(21000);
  assert.equal(f.canvas.__spreadGeom.hits.at(-1).x, x, 'spinner stops at the judgment target');
  assert.equal(f.draw(diff, 22300, 'lazer').some(hit => hit.note === spinner), false);
});

test('equal-speed and note-information views retain the spinner duration representation', () => {
  const f = fixture();
  const diff = f.prepare('0,500,4,1,0,80,1,0');
  for (const options of [{ svMode: false }, { noteInfo: 'combo' }]) {
    const snapshot = mode => Array.from(f.draw(diff, 19500, mode, options), hit => [hit.x, hit.x2]);
    const stable = snapshot('stable');
    assert.ok(stable.length);
    assert.ok(stable[0][1] > stable[0][0]);
    assert.deepEqual(snapshot('lazer'), stable);
  }
});
