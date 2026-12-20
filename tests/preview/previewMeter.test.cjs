const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function fixture() {
  const lights = Array.from({ length: 8 }, () => {
    const classes = new Set();
    const properties = {};
    return { hidden: true, classes, properties,
      style: { setProperty(name, value) { properties[name] = value; } },
      classList: { toggle(name, on) { on ? classes.add(name) : classes.delete(name); } } };
  });
  const elements = {
    'etb-spread-meter': { textContent: '' },
    'etb-spread-meter-signature': { textContent: '' },
    'etb-spread-beat-indicators': { children: lights, classList: { toggle() {} } }
  };
  const options = { beatIndicator: 'flash' };
  const scope = vm.createContext({ document: { getElementById: id => elements[id] }, spSoundLane: 0, options });
  scope.window = scope;
  const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
  vm.runInContext(read('app/electron/taikoNotes.js'), scope);
  const source = read('electron/inject/previewController.js');
  vm.runInContext(source.slice(source.indexOf('    var updateSpreadMeterUi'), source.indexOf('    /* ── 音楽付き再生')), scope);
  const update = (diffs, time, lane = 0) => {
    scope.spSoundLane = lane;
    scope.updateSpreadMeterUi(diffs, time);
    return {
      position: elements['etb-spread-meter'].textContent,
      signature: elements['etb-spread-meter-signature'].textContent,
      count: lights.filter(light => !light.hidden).length,
      active: lights.findIndex(light => !light.hidden && light.classes.has('active'))
    };
  };
  return { update, lights, options };
}
const diff = meter => ({ red: [{ time: 1000, beatLength: 500, meter }] });
test('dot mode fades like flash mode and switching modes preserves brightness', () => {
  const { update, lights, options } = fixture();
  options.beatIndicator = 'dot';
  const diffs = [diff(4)];
  update(diffs, 1000);
  assert.equal(Number(lights[0].properties['--beat-flash']), 1);
  update(diffs, 1200);
  assert.equal(Number(lights[0].properties['--beat-flash']), 0.5);
  update(diffs, 1400);
  assert.equal(Number(lights[0].properties['--beat-flash']), 0);
  update(diffs, 1500);
  assert.equal(Number(lights[0].properties['--beat-flash']), 0);
  assert.equal(Number(lights[1].properties['--beat-flash']), 1);
  update(diffs, 1700);
  assert.equal(Number(lights[1].properties['--beat-flash']), 0.5);
  options.beatIndicator = 'flash';
  update(diffs, 1700);
  assert.equal(Number(lights[1].properties['--beat-flash']), 0.5);
  update(diffs, 1900);
  assert.equal(Number(lights[1].properties['--beat-flash']), 0);
});
test('meter follows the timeline selected visible lane, including fallback and missing timing', () => {
  const { update } = fixture();
  assert.deepEqual(update([diff(4), diff(3)], 3000), { position: '1:0', signature: '4/4', count: 4, active: 0 });
  assert.deepEqual(update([diff(4), diff(3)], 3000, 1), { position: '1:1', signature: '3/4', count: 3, active: 1 });
  assert.equal(update([diff(3)], 3000, 5).signature, '3/4');
  assert.deepEqual(update([], 3000), { position: '--:--', signature: '--/4', count: 0, active: -1 });
  assert.equal(update([{ red: [] }], 3000).count, 0);
});

test('beat flash follows playback time, fades within 400ms and resets on seeks and lane changes', () => {
  const { update, lights } = fixture();
  const diffs = [diff(4), { red: [{ time: 0, beatLength: 250, meter: 3 }] }];
  const brightness = index => Number(lights[index].properties['--beat-flash']);
  update(diffs, 1000);
  assert.equal(brightness(0), 1);
  update(diffs, 1200);
  assert.equal(brightness(0), 0.5);
  update(diffs, 1400);
  assert.equal(brightness(0), 0);
  update(diffs, 1500);
  assert.equal(brightness(1), 1);
  assert.equal(brightness(0), 0);
  update(diffs, 1200);
  assert.equal(brightness(0), 0.5);
  assert.equal(brightness(1), 0);
  update(diffs, 1200, 1);
  assert.equal(brightness(1), 0.2);
  update([], 1200);
  assert.ok(lights.every(light => Number(light.properties['--beat-flash']) === 0));
});
test('beat indicators cap at eight, reserve the first for downbeats and loop the other seven', () => {
  const { update } = fixture();
  for (const meter of [1, 3, 4, 8, 9, 256]) {
    for (let beat = 0; beat < meter; beat++) {
      const state = update([diff(meter)], 1000 + beat * 500);
      assert.equal(state.count, Math.min(8, meter));
      assert.equal(state.position, `0:${beat}`);
      assert.equal(state.active, beat === 0 ? 0 : 1 + (beat - 1) % 7);
    }
    assert.equal(update([diff(meter)], 1000 + meter * 500).active, 0);
  }
  assert.deepEqual(update([diff(4)], 500), { position: '-1:3', signature: '4/4', count: 4, active: 3 });
  const changing = { red: [{ time: 0, beatLength: 500, meter: 4 }, { time: 2000, beatLength: 250, meter: 3 }] };
  assert.deepEqual(update([changing], 2000), { position: '0:0', signature: '3/4', count: 3, active: 0 });
});
