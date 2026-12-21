const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
test('Default hits stay short, audible and smoothly faded at common sample rates', () => {
  const scope = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/taikoAudio.js'), 'utf8'), scope);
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
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/taikoAudio.js'), 'utf8'), scope);
  scope.window = {};
  const sources = [], gains = [], requests = [];
  const param = () => ({ value: 0, events: [], setValueAtTime(v, t) { this.events.push(['set', v, t]); }, exponentialRampToValueAtTime() {},
    cancelScheduledValues(t) { this.events.push(['cancel', t]); },
    linearRampToValueAtTime(v, t) { this.events.push(['ramp', v, t]); } });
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
  return { kit: map => scope.createTaikoSampleKit(map, ctx), sources, gains, requests, scope, ctx };
}

test('preview large seeks cancel skin and fallback hits and skip crossed notes', async () => {
  const h = harness();
  const kit = h.kit({ don: 'skin don' });
  await kit.ready;
  h.scope.performance = { now: () => 1000 };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../electron/inject/previewHitSounds.js'), 'utf8'), h.scope);
  const scheduler = h.scope.createElectronPreviewHitSounds(30);
  const notes = Array.from({ length: 1000 }, (_, i) => ({
    time: 1050 + i * 50, kind: i % 2 ? 'kat' : 'don'
  }));
  const state = { playing: true, enabled: true, rate: 1, lane: 0, silentUntil: 0,
    timingAdjustment: 0, audio: { currentTime: 1, readyState: 4 }, synth: kit };
  const schedule = () => scheduler.schedule([{ notes }], state);
  schedule();
  assert.equal(h.sources.length, 2); // Skin don and Default kat in the first window.
  const initial = h.sources.slice();
  state.audio.currentTime = 40;
  schedule();
  assert.ok(initial.every(source => source.stops.length === 1));
  assert.equal(h.sources.length, 4, 'Only the destination window sounds after a forward jump');
  const forward = h.sources.slice(2);
  state.audio.currentTime = 1;
  schedule();
  assert.ok(forward.every(source => source.stops.length === 1));
  assert.equal(h.sources.length, 6, 'Backward jump schedules only the destination window');
  // The input handler stops existing sources and resets reservations during a drag.
  kit.stopAll(); scheduler.reset(); state.silentUntil = 1120;
  state.audio.currentTime = 20; schedule();
  state.audio.currentTime = 35; schedule();
  assert.equal(h.sources.length, 6, 'No hits accumulate during continuous seeking');
  state.silentUntil = 0;
  schedule(); schedule();
  assert.equal(h.sources.length, 8, 'Normal playback resumes once from the final position');
});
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

test('per-hit volume scales skin and Default gains independently of master volume', async () => {
  const h = harness();
  const kit = h.kit({ don: 'skin don', donBig: 'skin big don' });
  await kit.ready;
  kit.setVolume(0.4);
  kit.don(false, 12, 0.5);
  assert.equal(h.gains.at(-1).gain.value, 0.85 * 0.5);
  kit.don(true, 12.1, 0.25);
  assert.equal(h.gains.at(-1).gain.value, 0.25);
  kit.kat(false, 12.2, 0.5); // Missing skin kat falls back to Default.
  assert.equal(h.gains.at(-1).gain.value, 0.92 * 0.5);
  assert.equal(h.gains[0].gain.value, 0.4);
  assert.equal(h.gains[1].gain.value, 0.4);
  const count = h.sources.length;
  kit.don(false, 13, 0); kit.kat(true, 13, 0);
  assert.equal(h.sources.length, count, 'Zero volume schedules no sources');
  const synth = h.scope.createTaikoHitSynth(h.ctx);
  synth.setVolume(0.6);
  synth.don(true, 14, 0.3);
  assert.equal(h.gains.at(-1).gain.value, 0.3);
  synth.kat(false, 15);
  assert.equal(h.gains.at(-1).gain.value, 0.92, 'Omitted per-hit volume retains full volume');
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

test('seek cancellation fades sounding skin and fallback hits but cancels future hits immediately', async () => {
  const h = harness();
  const kit = h.kit({ don: 'skin don' }); await kit.ready;
  kit.don(false, 10); const skinGain = h.gains.at(-1);
  kit.kat(false, 10); const fallbackGain = h.gains.at(-1);
  kit.don(false, 11); const futureGain = h.gains.at(-1);
  kit.stopAll();
  assert.deepEqual(skinGain.gain.events, [['cancel', 10], ['set', 0.85, 10], ['ramp', 0, 10.008]]);
  assert.deepEqual(fallbackGain.gain.events, [['cancel', 10], ['set', 0.92, 10], ['ramp', 0, 10.008]]);
  assert.deepEqual(futureGain.gain.events, []);
  assert.deepEqual(h.sources.map(s => s.stops), [[10.008], [10.008], [10]]);
  for (const source of h.sources) source.onended();
  assert.ok([skinGain, fallbackGain, futureGain].every(g => g.disconnected));
});
