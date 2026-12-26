const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createChartCanvas } = require('./chartCanvas.cjs');

test('chart surfaces isolate mutable state and preserve caller-owned drawing recorders', () => {
  const bands = [];
  const first = createChartCanvas({ fillRect: (...args) => bands.push(args) });
  const second = createChartCanvas();
  first.wrap.clientWidth = 800;
  first.wrap.dataset.chartFill = '1';
  first.canvas.style.left = '20px';
  first.ctx.strokeStyle = 'red';
  first.canvas.getContext('2d').fillRect(1, 2, 3, 4);
  second.ctx.fillRect(5, 6, 7, 8);
  assert.deepEqual(bands, [[1, 2, 3, 4]]);
  assert.equal(second.wrap.clientWidth, 600);
  assert.equal(second.wrap.dataset.chartFill, undefined);
  assert.equal(second.canvas.style.left, undefined);
  assert.notEqual(second.ctx.strokeStyle, 'red');
  assert.notEqual(first.canvas.classList, second.canvas.classList);
});
