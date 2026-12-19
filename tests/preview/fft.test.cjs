const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const referenceFFT = require('../helpers/referenceFFT.cjs');

test('cached FFT matches the previous transform exactly at all supported sizes', () => {
  const scope = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/spectrogram.js'), 'utf8'), scope);
  const create = scope.createTaikoFFTPlan;
  let plans = 0;
  scope.createTaikoFFTPlan = n => { plans++; return create(n); };
  for (let n = 2; n <= 32768; n *= 2) {
    for (const ArrayType of [Float32Array, Float64Array]) {
      const re = ArrayType.from({ length: n }, (_, i) => Math.sin(i * 1.7) + Math.cos(i / 17));
      const im = ArrayType.from({ length: n }, (_, i) => Math.cos(i * 0.3) * 0.2);
      const expectedRe = re.slice(), expectedIm = im.slice();
      referenceFFT(expectedRe, expectedIm); scope.taikoFFT(re, im);
      assert.deepEqual(re, expectedRe); assert.deepEqual(im, expectedIm);
    }
  }
  assert.equal(plans, 15, 'one plan per size, shared across repeated transforms');
});
