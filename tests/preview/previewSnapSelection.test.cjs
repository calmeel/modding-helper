const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function fixture(saved = {}) {
  const store = new Map(Object.entries(saved));
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { value: '', handlers: {},
      addEventListener(name, fn) { this.handlers[name] = fn; },
      setCustomValidity(message) { this.error = message; },
      checkValidity() { return !this.error; }, reportValidity() {},
      fire(name) { this.handlers[name]({ stopPropagation() {}, preventDefault() {} }); }
    });
    return elements.get(id);
  };
  const scope = vm.createContext({
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    spBar: { querySelector: get }, document: { getElementById: id => get('#' + id) },
    electronText: key => key
  });
  const source = fs.readFileSync(path.join(__dirname, '../../electron/inject/previewController.js'), 'utf8');
  vm.runInContext(source.slice(source.indexOf('    var SP_SNAP_GROUPS'), source.indexOf('    var spPlaybackRate')) +
    source.slice(source.indexOf('    var spSnapSlider'), source.indexOf('    /* 再生速度')), scope);
  const group = name => { get('#etb-spread-snap-group').value = name; get('#etb-spread-snap-group').fire('change'); };
  const input = value => { get('#etb-spread-snap-input').value = value; get('#etb-spread-snap-input').fire('input'); };
  return { scope, store, get, group, input };
}
test('preview groups preserve selections and migrate the old setting', () => {
  const f = fixture({ moddingHelperPreviewSnap: '7' });
  assert.equal(f.scope.spSnap, 7);
  f.scope.stepSnap(1);
  assert.equal(f.scope.spSnap, 8);
  f.group('uncommon');
  assert.equal(f.scope.spSnap, 10);
  const candidates = Array.from(f.scope.SP_SNAP_DIVS);
  assert.deepEqual(candidates, [...new Set(candidates)].sort((a, b) => a - b));
  for (const divisor of f.scope.SP_SNAP_GROUPS.common) assert.ok(candidates.includes(divisor));
  f.scope.stepSnap(-1);
  assert.equal(f.scope.spSnap, 9);
  f.scope.stepSnap(1);
  assert.equal(f.scope.spSnap, 10);
  f.scope.stepSnap(1);
  assert.equal(f.scope.spSnap, 11);
  f.group('all');
  assert.equal(f.scope.spSnap, 11);
  f.input('192');
  f.scope.stepSnap(1);
  assert.equal(f.scope.spSnap, 192);
  f.group('common');
  assert.equal(f.scope.spSnap, 8);
  f.group('uncommon');
  assert.equal(f.scope.spSnap, 11);
  f.group('all');
  const restored = fixture(Object.fromEntries(f.store));
  assert.equal(restored.scope.spSnapGroupName, 'all');
  assert.equal(restored.scope.spSnap, 192);
  assert.equal(restored.get('#etb-spread-snap-slider').hidden, true);
});
test('invalid All input preserves the active snap and blur restores it', () => {
  const f = fixture();
  f.group('all');
  f.input('37');
  for (const value of ['', '0', '-1', '193', '1.5', 'Infinity']) {
    f.input(value);
    assert.equal(f.scope.spSnap, 37);
    assert.ok(f.get('#etb-spread-snap-input').error);
  }
  f.get('#etb-spread-snap-input').fire('blur');
  assert.equal(f.get('#etb-spread-snap-input').value, '37');
  f.input('1');
  f.scope.stepSnap(-1);
  assert.equal(f.scope.spSnap, 1);
});
