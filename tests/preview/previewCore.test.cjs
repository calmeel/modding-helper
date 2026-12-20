const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(file, globals = {}) {
  const scope = vm.createContext(globals);
  scope.window = scope;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../electron/inject', file), 'utf8'), scope);
  return scope;
}

test('preview hit testing respects drawing order, label area and Diff selection', () => {
  const diffA = {}, diffB = {};
  const circle = { x: 70, x2: 70, y: 20, r: 10, diff: diffA };
  const roll = { x: 100, x2: 60, y: 20, r: 5, diff: diffB };
  const canvas = {
    getBoundingClientRect: () => ({ left: 10, top: 30 }),
    __spreadGeom: { playX0: 50, hits: [circle, roll] }
  };
  const hit = load('previewHitTesting.js').createElectronPreviewHitTesting(canvas);
  assert.equal(hit.point({ clientX: 80, clientY: 50 }).x, 70);
  assert.equal(hit.point({ clientX: 80, clientY: 50 }).y, 20);
  assert.equal(hit.hitTest(70, 20), roll);
  assert.equal(hit.hitTest(70, 29), circle);
  assert.equal(hit.hitTest(104, 24), null);
  assert.equal(hit.hitTest(105, 20), roll);
  assert.equal(hit.hitTest(49, 20), null);
  assert.deepEqual(Array.from(hit.hitsInRect(110, 30, 60, 10, diffA)), [circle]);
  assert.deepEqual(Array.from(hit.hitsInRect(0, 0, 49, 40)), []);
  assert.deepEqual(Array.from(hit.hitsInRect(50, 10, 69.9, 30)), [], 'touching the circle edge does not select it');
  assert.deepEqual(Array.from(hit.hitsInRect(50, 10, 70, 30)), [circle], 'reaching the head center selects it');
  assert.deepEqual(Array.from(hit.hitsInRect(80, 30, 70, 10)), [circle], 'reverse dragging uses the same center boundary');
  assert.deepEqual(Array.from(hit.hitsInRect(65, 10, 75, 19.9)), [], 'vertical overlap alone is insufficient');
  assert.deepEqual(Array.from(hit.hitsInRect(80, 10, 99.9, 30, diffB)), [], 'a roll body or tail does not select its head');
  assert.deepEqual(Array.from(hit.hitsInRect(80, 10, 100, 30, diffB)), [roll], 'roll selection uses x, not the midpoint or tail');
  delete canvas.__spreadGeom;
  assert.equal(hit.hitTest(70, 20), null);
});

function audioFixture(decode = async () => ({ duration: 30 })) {
  const sources = [], timers = new Map();
  let timerId = 0;
  const ctx = {
    currentTime: 0, destination: {}, decodeAudioData: decode,
    createGain: () => ({ connect() {}, gain: {
      value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}
    } }),
    createBufferSource() {
      const source = { connect() {}, start() {}, stop() {}, onended: null };
      sources.push(source);
      return source;
    }
  };
  const scope = load('previewAudio.js', {
    fetch: async url => ({ arrayBuffer: async () => url }),
    setInterval: fn => { timers.set(++timerId, fn); return timerId; },
    clearInterval: id => timers.delete(id)
  });
  return { audio: scope.createElectronPreviewAudio(() => ctx), ctx, sources, timers };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('Kiai glow draws without a skin image and retains lane clipping and fade timing', () => {
  const scope = vm.createContext({
    document: { baseURI: 'file:///test/index.html' },
    Image: function () { throw new Error('Kiai glow must not load a skin image'); },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/taikoSpreadView.js'), 'utf8'), scope);
  const fills = [], clips = [], arcs = [];
  const ctx = new Proxy({
    createRadialGradient: () => ({ addColorStop() {} }),
    rect: (...args) => clips.push(args),
    arc: (...args) => arcs.push(args),
    fill: () => fills.push(ctx.globalAlpha),
    drawImage: () => { throw new Error('Kiai glow must draw its own geometry'); },
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const marks = { kiai: [{ start: 1000, end: 2000 }] };
  assert.equal(scope.taikoKiaiGlowAlphaAt(marks, 999), 0);
  assert.equal(scope.taikoKiaiGlowAlphaAt(marks, 1500), 1);
  assert.equal(scope.taikoKiaiGlowAlphaAt(marks, 2150), 0.5);
  assert.equal(scope.taikoKiaiGlowAlphaAt(marks, 2300), 0);
  scope.drawTaikoKiaiGlow(ctx, 300, 80, 40, 80, 24, 120, 600, 0.5);
  assert.deepEqual(clips, [[120, 41, 480, 78]]);
  assert.ok(fills.length > 0);
  assert.ok(fills.every(alpha => alpha === 0.5));
  assert.equal(arcs.at(-1)[2], 24 * 1.22, 'orange band extends outside the judgment circle when space permits');
  const curves = [];
  ctx.bezierCurveTo = (...args) => curves.push(args);
  scope.drawTaikoKiaiGlow(ctx, 300, 80, 40, 80, 38, 120, 600, 1);
  assert.ok(arcs.at(-1)[2] <= 38, 'tight lanes constrain the outer circle');
  assert.ok(curves.flatMap(curve => [curve[1], curve[3], curve[5]]).every(y => y >= -38 && y <= 38), 'accent stays inside the lane');
});

test('preview audio keeps position across pause, seek and playback speed changes', async () => {
  const { audio, ctx, sources, timers } = audioFixture();
  audio.setSrc('song');
  await settle();
  assert.equal(audio.readyState, 4);
  assert.equal(audio.duration, 30);
  await audio.play();
  ctx.currentTime = 3;
  assert.equal(audio.currentTime, 3);
  audio.pause();
  ctx.currentTime = 8;
  assert.equal(audio.currentTime, 3);
  audio.currentTime = 5;
  await audio.play();
  ctx.currentTime = 9;
  assert.equal(audio.currentTime, 6);
  audio.playbackRate = 0.5;
  assert.equal(audio.currentTime, 6);
  ctx.currentTime = 11;
  assert.equal(audio.currentTime, 7);
  assert.equal(timers.size, 1);
  audio.pause();
  assert.equal(timers.size, 0);
  audio.playbackRate = 1;
  let ended = 0;
  audio.addEventListener('ended', () => ended++);
  await audio.play();
  sources.at(-1).onended();
  assert.equal(ended, 1);
  assert.equal(audio.paused, true);
  assert.equal(audio.currentTime, 30);
});

test('preview audio ignores stale decodes and honors play requested during loading', async () => {
  const pending = new Map();
  const { audio } = audioFixture(url => new Promise(resolve => pending.set(url, resolve)));
  audio.setSrc('old');
  assert.equal(audio.loadState, 'loading');
  audio.setSrc('new');
  await audio.play();
  await settle();
  pending.get('new')({ duration: 40 });
  await settle();
  assert.equal(audio.paused, false);
  pending.get('old')({ duration: 10 });
  await settle();
  assert.equal(audio.duration, 40);
  assert.equal(audio.decodedBuffer.duration, 40);
  assert.equal(audio.loadState, 'ready');
  audio.setSrc(null);
  assert.equal(audio.readyState, 0);
  assert.equal(audio.paused, true);
  assert.equal(audio.currentTime, 0);
  assert.equal(audio.decodedBuffer, null);
  assert.equal(audio.loadState, 'empty');
});

test('preview audio exposes decode failure and ignores a stale failure after replacement', async () => {
  let rejectOld;
  const { audio } = audioFixture(url => url === 'old'
    ? new Promise((resolve, reject) => { rejectOld = reject; })
    : url === 'bad' ? Promise.reject(new Error('decode failed')) : Promise.resolve({ duration: 5 }));
  audio.setSrc('old');
  await settle();
  audio.setSrc('new');
  await settle();
  rejectOld(new Error('stale failure'));
  await settle();
  assert.equal(audio.loadState, 'ready');
  audio.setSrc('bad');
  await settle();
  assert.equal(audio.loadState, 'error');
  assert.equal(audio.decodedBuffer, null);
});

test('preview timing before the first red line uses its BPM and volume with default SV', () => {
  const scope = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../app/electron/taikoTiming.js'), 'utf8'), scope);
  for (const leadingGreen of ['', '100,-25,4,1,0,20,0,0\n']) {
    const points = scope.parseTaikoTimingInfoPoints('[TimingPoints]\n' + leadingGreen +
      '500,500,4,1,0,80,1,0\n500,-50,4,1,0,40,0,0\n1000,400,4,1,0,60,1,0');
    for (const time of [-100, 0, 100, 499]) {
      assert.deepEqual({ ...scope.getTaikoTimingInfoAt(points, time) }, { bpm: 120, sv: 1, volume: 80 });
    }
    assert.deepEqual({ ...scope.getTaikoTimingInfoAt(points, 500) }, { bpm: 120, sv: 2, volume: 40 });
    assert.deepEqual({ ...scope.getTaikoTimingInfoAt(points, 1000) }, { bpm: 150, sv: 1, volume: 60 });
    assert.deepEqual({ ...scope.getTaikoTimingInfoAt(points, 0) }, { bpm: 120, sv: 1, volume: 80 });
  }
  assert.equal(scope.getTaikoTimingInfoAt([], 0), null);
});

test('preview data uses Version and preserves note start and end times', () => {
  const scope = load('previewDiffData.js', {
    parseElectronPreviewGridTiming: () => [],
    parseMetadataValue: text => text === 'named' ? 'Inner Oni' : '',
    parseTaikoNotes: text => text === 'named'
      ? [{ time: 1000 }, { time: 2000, endTime: 5000 }] : []
  });
  const diffs = scope.prepareElectronPreviewDiffs([
    { fileName: 'Artist - Title.osu', text: 'named' },
    { fileName: 'Fallback.osu', text: 'empty' }
  ]);
  assert.equal(diffs[0].name, 'Inner Oni');
  assert.equal(diffs[1].name, 'Fallback.osu');
  assert.equal(diffs[0].notes[0].time, 1000);
  assert.equal(diffs[0].notes[1].endTime, 5000);
  assert.equal(diffs[1].notes.length, 0);
});

test('selected notes share a yellow bounding frame while drag selection has only a pale white fill', () => {
  const scope = vm.createContext({});
  scope.window = scope;
  for (const file of ['app/electron/taikoTiming.js', 'app/electron/taikoNotes.js', 'app/electron/taikoSpreadView.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../..', file), 'utf8'), scope);
  }
  const frames = [], fills = [], strokes = [];
  const ctx = new Proxy({
    measureText: text => ({ width: text.length * 7 }),
    stroke() { strokes.push(ctx.strokeStyle); },
    strokeRect(...rect) { frames.push({ color: ctx.strokeStyle, rect }); },
    fillRect(...rect) { fills.push({ color: ctx.fillStyle, rect }); }
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const canvas = { clientWidth: 1000, clientHeight: 300, getContext: () => ctx };
  const notes = [{ time: 1000, kind: 'don' }, { time: 1200, endTime: 1500, kind: 'drumroll', big: true },
    { time: 1800, kind: 'kat' }];
  const selected = note => note !== notes[2];
  scope.drawTaikoSpread(canvas, [{ name: 'Oni', red: [], notes }], 1000, {
    pxPerMs: 0.5, isSelected: selected, marquee: { x0: 700, x1: 600, y0: 100, y1: 50 }
  });
  const hits = canvas.__spreadGeom.hits.filter(hit => selected(hit.note));
  assert.equal(hits.length, 2);
  // 選択した通常ノーツと連打の始点・終点だけが黄色い輪郭になる。
  assert.equal(strokes.filter(color => color === '#ffcc22').length, 3);
  assert.ok(strokes.includes('rgba(255,255,255,0.9)'));
  const left = Math.min(...hits.map(hit => Math.min(hit.x, hit.x2) - hit.r - 4));
  const right = Math.max(...hits.map(hit => Math.max(hit.x, hit.x2) + hit.r + 4));
  const top = Math.min(...hits.map(hit => hit.y - hit.r - 4));
  const bottom = Math.max(...hits.map(hit => hit.y + hit.r + 4));
  assert.deepEqual(frames, [{ color: '#ffcc22', rect: [Math.round(left), Math.round(top), Math.round(right-left), Math.round(bottom-top)] }]);
  assert.ok(fills.some(fill => fill.color === 'rgba(255,255,255,0.12)' &&
    JSON.stringify(fill.rect) === JSON.stringify([600, 50, 100, 50])));
  frames.length = 0;
  strokes.length = 0;
  scope.drawTaikoSpread(canvas, [{ name: 'Oni', red: [], notes }], 1000, { isSelected: () => false });
  assert.equal(frames.length, 0);
  assert.equal(strokes.filter(color => color === '#ffcc22').length, 0);
});
