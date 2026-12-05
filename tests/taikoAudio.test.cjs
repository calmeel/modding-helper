const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
test('Default hits stay short, audible and smoothly faded at common sample rates', () => {
  const scope = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/electron/taikoAudio.js'), 'utf8'), scope);
  for (const sampleRate of [44100, 48000]) {
    const ctx = { sampleRate, createBuffer(_, length) {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    } };
    for (const [kind, duration] of [['don', 0.060], ['kat', 0.045]]) {
      const samples = scope.createTaikoDefaultBuffer(ctx, kind).getChannelData(0);
      assert.equal(samples.length, Math.ceil(sampleRate * duration));
      assert.equal(Math.abs(samples[0]), 0);
      assert.ok(Math.abs(samples.at(-1)) < 0.001, 'End of fade has no abrupt step');
      let peak = 0, attackEnergy = 0, tailEnergy = 0;
      const attackEnd = Math.ceil(sampleRate * 0.010);
      const tailStart = Math.ceil(sampleRate * 0.030);
      for (const [i, value] of samples.entries()) {
        assert.ok(Number.isFinite(value));
        peak = Math.max(peak, Math.abs(value));
        if (i < attackEnd) attackEnergy += value * value;
        if (i >= tailStart) tailEnergy += value * value;
      }
      assert.ok(peak > 0.97 && peak < 0.99, 'Peak volume is retained');
      assert.ok(Math.sqrt(attackEnergy / attackEnd) > 0.25, 'Click attack stays audible');
      assert.ok(Math.sqrt(tailEnergy / (samples.length - tailStart)) < 0.03,
        'Click tail decays quickly for consecutive notes');
    }
  }
});
function harness(decode) {
  const scope = vm.createContext({ fetch: async url => ({ arrayBuffer: async () => url }) });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/electron/taikoAudio.js'), 'utf8'), scope);
  scope.window = {};
  const sources = [], gains = [], requests = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, disconnect() { this.disconnected = true; } });
  const source = kind => {
    const n = Object.assign(node(), { kind, frequency: param(), stops: [],
      start(t) { this.started = t; }, stop(t) { this.stops.push(t); } });
    sources.push(n); return n;
  };
  const ctx = { currentTime: 10, sampleRate: 1000, state: 'running', destination: {},
    createGain() { const g = Object.assign(node(), { gain: param() }); gains.push(g); return g; },
    createOscillator: () => source('oscillator'), createBufferSource: () => source('sample'),
    createBiquadFilter: () => Object.assign(node(), { frequency: param(), Q: param() }),
    createBuffer: (_, size) => { const samples = new Float32Array(size); return { getChannelData: () => samples }; },
    async decodeAudioData(data) { requests.push(data); return decode ? decode(data) : { data }; },
    close() { throw new Error('Must not close shared context'); } };
  return { kit: map => scope.createTaikoSampleKit(map, ctx), sources, gains, requests };
}
test('sample kit tries formats in order and uses the normal sound for missing big samples', async () => {
  const h = harness(data => { if (data === 'bad wav') throw new Error('corrupt'); return { data }; });
  const kit = h.kit({ don: ['bad wav', 'good ogg', 'unused mp3'], kat: ['kat'] });
  assert.equal((await kit.ready).defaultCount, 0);
  assert.deepEqual(h.requests.filter(x => x !== 'kat'), ['bad wav', 'good ogg']);
  kit.don(true, 12); kit.kat(false, 11);
  assert.deepEqual(h.sources.map(s => [s.buffer.data, s.started]), [['good ogg', 12], ['kat', 11]]);
  assert.equal(h.gains.at(-2).gain.value, 1);
  assert.equal(h.gains.at(-1).gain.value, 0.85);
  kit.stopAll(); assert.ok(h.sources.every(s => s.stops.length));
});
test('missing normal samples fall back per type even when a big-only sample is available', async () => {
  const h = harness(); const kit = h.kit({ donBig: 'big don' });
  const result = await kit.ready;
  assert.equal(result.available, 1); assert.equal(result.defaultCount, 3);
  kit.setVolume(0.3);
  assert.equal(h.gains[0].gain.value, 0.3); assert.equal(h.gains[1].gain.value, 0.3);
  kit.don(false, 14); kit.don(true, 15); kit.kat(true, 16);
  assert.equal(h.sources[0].kind, 'sample'); assert.equal(h.sources[0].started, 14);
  assert.equal(h.sources[1].buffer.data, 'big don'); assert.equal(h.sources[1].started, 15);
  assert.equal(h.sources[2].started, 16);
  kit.dispose(); assert.ok(h.gains.slice(0, 2).every(g => g.disconnected));
  assert.ok(h.sources.every(s => s.stops.length));
  const count = h.sources.length; kit.don(true, 17); kit.kat(false, 17);
  assert.equal(h.sources.length, count);
});
test('a disposed pending decoder cannot play later or close the shared music context', async () => {
  let finish; const h = harness(() => new Promise(resolve => { finish = resolve; }));
  const kit = h.kit({ don: 'slow' });
  while (!finish) await new Promise(resolve => setImmediate(resolve));
  kit.dispose(); finish({ data: 'slow' }); await kit.ready;
  kit.don(false, 20); assert.equal(h.sources.length, 0);
});
