const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/formatters/common.js'), 'utf8'), scope);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/taikoSpreadView.js'), 'utf8'), scope);

function draw(snap, beatWidth, left = 0, right = beatWidth) {
  const strokes = [];
  const ctx = {
    beginPath() {}, moveTo(x) { this.x = x; }, lineTo() {},
    stroke() { strokes.push({ x: this.x, color: this.strokeStyle }); }
  };
  scope.drawTaikoGrid(ctx, [{ time: 0, beatLength: 480, meter: 4 }],
    0, 0, beatWidth / 480, left, right, 0, 100, snap);
  return strokes;
}

test('1/48 grid progressively retains 1/48, 1/24 and 1/12 at the 2px threshold', () => {
  for (const [width, divisions] of [[96, 48], [60, 24], [30, 12], [15, 6]]) {
    const strokes = draw(48, width);
    assert.equal(strokes.length, divisions + 1);
    for (let i = 0; i < strokes.length; i++) {
      assert.ok(Math.abs(strokes[i].x - i * width / divisions) < 1e-8);
    }
  }
});

test('thinning retains original snap colors and alignment before the timing origin', () => {
  const full = draw(48, 96);
  const thinned = draw(48, 60);
  thinned.forEach((stroke, i) => assert.equal(stroke.color, full[i * 2].color));
  const negative = draw(48, 60, -59, -1);
  assert.equal(negative.length, 23);
  negative.forEach((stroke, i) => assert.ok(Math.abs(stroke.x - (-57.5 + i * 2.5)) < 1e-8));
});

test('odd and prime snaps stay on the selected grid, and extreme zoom retains measure lines', () => {
  assert.equal(draw(9, 12).length, 4); // 1/9 -> 1/3
  assert.equal(draw(7, 12).length, 2); // No compatible subdivision between 1/7 and beats.
  const measures = draw(48, 1, 0, 8);
  assert.deepEqual(measures.map(stroke => stroke.x), [0, 4, 8]);
});
