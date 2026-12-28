const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function target(extra = {}) {
  const handlers = {};
  return Object.assign({
    addEventListener(name, fn) { (handlers[name] ||= []).push(fn); },
    fire(name, values = {}) {
      const e = { button: 0, clientX: 0, clientY: 0, currentTarget: this, prevented: false,
        preventDefault() { this.prevented = true; }, ...values };
      for (const fn of handlers[name] || []) fn(e);
      return e;
    }
  }, extra);
}
function fixture(snap = 4, displayMode = 'stable', timingPoints = [{ time: 0, beatLength: 500 }]) {
  const noteA = { time: 1000 }, noteB = { time: 1500 }, noteC = { time: 2000 };
  const diffs = [{ notes: [noteA, noteB] }, { notes: [noteC] }];
  const hits = [
    { x: 70, x2: 70, y: 20, r: 5, note: noteA, diff: diffs[0] },
    { x: 100, x2: 100, y: 20, r: 5, note: noteB, diff: diffs[0] },
    { x: 70, x2: 70, y: 60, r: 5, note: noteC, diff: diffs[1] }
  ];
  const canvas = target({ style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }),
    __spreadGeom: { hits, playX0: 50, topPad: 0, laneH: 40, n: 2 } });
  const progress = target({ getBoundingClientRect: () => ({ left: 10, width: 100 }) });
  const time = target();
  const menus = [];
  const document = target({ getElementById: id => id === 'etb-sb-time' ? time : progress });
  const window = target();
  const playback = { manualTime: 1000, lastTime: 1000, dragging: false };
  const audio = { paused: true, currentTime: 1, duration: 10,
    pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); } };
  let active = true, clock = 1000, lane = 0, copies = 0, toggles = 0, silences = 0, resets = 0, zoom = 1;
  const snapSteps = [], laneScrolls = [];
  let laneScrollRatio = 0;
  const scope = vm.createContext({ document, window, performance: { now: () => clock } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../checks/common/snapTiming.js'), 'utf8'), scope);
  for (const file of ['previewHitTesting.js', 'previewGridTiming.js', 'previewInput.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../electron/inject', file), 'utf8'), scope);
  }
  const input = scope.createElectronPreviewInput({ canvas, playback,
    isActive: () => active, getDiffs: () => diffs,
    getTimingPoints: () => timingPoints, getSnap: () => snap,
    getDisplayMode: () => displayMode,
    stepSnap: direction => snapSteps.push(direction),
    setLaneScroll: ratio => { laneScrollRatio = ratio; laneScrolls.push(ratio); },
    getLaneScrollRatio: () => laneScrollRatio,
    getPxPerMs: () => zoom, setZoom: value => { zoom = value; },
    getTime: () => playback.manualTime, setManual: value => { playback.manualTime = value; },
    getAudio: () => audio, hasAudio: () => true, getDuration: () => 10000,
    silenceSeekSounds: () => silences++, resetHitSounds: () => resets++,
    selectSoundLane: value => { lane = value; }, copyCurrentTimestamp: () => copies++, togglePlay: () => toggles++,
    showTimestampMenu: (kind, time, notes) => menus.push({ kind, time, notes: Array.from(notes) })
  });
  const click = (x, y, keys = {}) => {
    canvas.fire('mousedown', { clientX: x, clientY: y, ...keys });
    window.fire('mouseup', { clientX: x, clientY: y, ...keys });
  };
  return { input, canvas, progress, time, menus, document, window, playback, audio, noteA, noteB, noteC, click,
    setActive: value => { active = value; }, advance: ms => { clock += ms; },
    setDisplayMode: value => { displayMode = value; },
    lane: () => lane, copies: () => copies, toggles: () => toggles,
    silences: () => silences, resets: () => resets, zoom: () => zoom, snapSteps, laneScrolls };
}

test('context menus use selected notes only when clicked, otherwise the timeline coordinate', () => {
  const f = fixture();
  Object.assign(f.canvas.__spreadGeom, { currentTime: 1000, judgmentX: 80 });
  f.click(70, 20);
  f.click(100, 20, { ctrlKey: true });
  f.canvas.fire('contextmenu', { clientX: 70, clientY: 20 });
  assert.deepEqual(f.menus.pop(), { kind: 'selection', time: null, notes: [f.noteA, f.noteB] });
  for (const [x, y] of [[70, 60], [150, 20]]) {
    f.canvas.fire('contextmenu', { clientX: x, clientY: y });
    assert.deepEqual(f.menus.pop(), { kind: 'position', time: 1000 + x - 80, notes: [] });
  }
  assert.equal(f.input.notes.length, 2);
  f.time.fire('contextmenu');
  f.playback.manualTime = 2000;
  assert.deepEqual(f.menus.pop(), { kind: 'current', time: 1000, notes: [] });
  f.canvas.fire('contextmenu', { clientX: 20, clientY: 20 });
  assert.equal(f.menus.length, 0);
});

test('timeline context menus preserve negative positions without seeking or changing notes', () => {
  const f = fixture();
  Object.assign(f.canvas.__spreadGeom, { currentTime: 0, judgmentX: 100 });
  const before = JSON.stringify([f.playback, f.noteA, f.noteB, f.noteC]);
  f.canvas.fire('contextmenu', { clientX: 60, clientY: 20 });
  assert.deepEqual(f.menus.pop(), { kind: 'position', time: -40, notes: [] });
  assert.equal(JSON.stringify([f.playback, f.noteA, f.noteB, f.noteC]), before);
  assert.equal(f.audio.currentTime, 1);
  assert.equal(f.silences(), 0);
  assert.equal(f.resets(), 0);
});

test('right clicks on progress open a menu without seeking; right drags suppress menus', () => {
  const f = fixture();
  f.progress.fire('mousedown', { button: 2, clientX: 60 });
  f.window.fire('mouseup', { button: 2, clientX: 60 });
  f.progress.fire('contextmenu', { clientX: 60 });
  assert.deepEqual(f.menus.pop(), { kind: 'position', time: 5000, notes: [] });
  assert.equal(f.playback.manualTime, 1000);
  for (const surface of [f.progress, f.canvas]) {
    surface.fire('mousedown', { button: 2, clientX: 60, clientY: 20 });
    f.window.fire('mousemove', { clientX: 80, clientY: 20 });
    f.window.fire('mouseup', { button: 2, clientX: 80, clientY: 20 });
    surface.fire('contextmenu', { clientX: 80, clientY: 20 });
    assert.equal(f.menus.length, 0);
  }
});

test('preview clicks toggle additive notes and replace selections across difficulties', () => {
  const f = fixture();
  f.click(70, 20);
  f.click(100, 20, { ctrlKey: true });
  assert.deepEqual(Array.from(f.input.notes), [f.noteA, f.noteB]);
  f.click(70, 20, { ctrlKey: true });
  assert.deepEqual(Array.from(f.input.notes), [f.noteB]);
  f.click(70, 60, { metaKey: true });
  assert.deepEqual(Array.from(f.input.notes), [f.noteC]);
  f.click(150, 60);
  assert.equal(f.input.notes.length, 0);
  assert.equal(f.lane(), 1);
  f.click(150, 95);
  assert.equal(f.lane(), 1);
});

test('name wheel scrolls lanes cumulatively without seeking; hover alone does not scroll', () => {
  const f = fixture();
  const geom = f.canvas.__spreadGeom;
  Object.assign(geom, { maxLaneScroll: 200, diffLabelW: 50, viewportHeight: 100 });
  const hover = (x, y, extra = {}) => f.canvas.fire('mousemove', { clientX: x, clientY: y, ...extra });
  hover(20, 0); hover(20, 50); hover(20, 100);
  assert.deepEqual(f.laneScrolls, []);
  f.audio.paused = false;
  const wheel = (deltaY, extra = {}) => f.canvas.fire('wheel', { clientX: 20, clientY: 50, deltaY, ...extra });
  assert.equal(wheel(25).prevented, true);
  wheel(25);
  wheel(1, { deltaMode: 1 });
  wheel(-1, { deltaMode: 2 });
  wheel(1000, { ctrlKey: true });
  wheel(-1000);
  wheel(0);
  assert.deepEqual(f.laneScrolls, [0.2, 0.4, 0.6, 0.4, 0.6, 0.4]);
  assert.deepEqual(f.snapSteps, []);
  assert.equal(f.audio.paused, false);
  assert.equal(f.audio.currentTime, 1);
  assert.equal(f.silences(), 0);
  assert.equal(f.resets(), 0);
  assert.equal(f.playback.manualTime, 1000);
  assert.equal(f.input.notes.length, 0);
  geom.maxLaneScroll = 0;
  assert.equal(wheel(100).prevented, true);
  assert.equal(f.playback.manualTime, 1000, 'names never seek even when all lanes fit');
  // スクロール後の描画座標と topPad に合わせて、クリック先のDiffも切り替わる。
  geom.topPad = -40;
  geom.hits.forEach(hit => { hit.y -= 40; });
  f.click(70, 20);
  assert.deepEqual(Array.from(f.input.notes), [f.noteC]);
  f.click(150, 20);
  assert.equal(f.lane(), 1);
});

test('name wheel aligns a partial drag to the next boundary within one lane in either direction', () => {
  for (const laneH of [40, 93.6]) {
    for (const deltaY of [-1, 1]) {
      const f = fixture();
      const maxLaneScroll = laneH * 5;
      Object.assign(f.canvas.__spreadGeom, { laneH, maxLaneScroll, diffLabelW: 50, viewportHeight: 100 });
      const offset = laneH * 1.25;
      f.canvas.fire('mousedown', { clientX: 20, clientY: 50 });
      f.window.fire('mousemove', { clientX: 20, clientY: 50 - offset });
      f.window.fire('mouseup');
      const wheel = () => f.canvas.fire('wheel', { clientX: 20, clientY: 50, deltaY });
      wheel();
      const expected = deltaY > 0 ? laneH * 2 : laneH;
      assert.ok(Math.abs(f.laneScrolls.at(-1) * maxLaneScroll - expected) < 1e-7);
      assert.ok(Math.abs(expected - offset) < laneH);
      // 描画フレームを挟まない連続入力でも、現在の比率から次の境界を求める。
      wheel();
      assert.ok(Math.abs(f.laneScrolls.at(-1) * maxLaneScroll - (expected + deltaY * laneH)) < 1e-7);
      for (let i = 0; i < 10; i++) wheel();
      assert.equal(f.laneScrolls.at(-1), deltaY > 0 ? 1 : 0);
      assert.equal(f.playback.manualTime, 1000);
    }
  }
});

test('left dragging names scrolls vertically without selecting notes or scrubbing audio', () => {
  const f = fixture();
  Object.assign(f.canvas.__spreadGeom, { maxLaneScroll: 200, diffLabelW: 50, viewportHeight: 100 });
  f.audio.paused = false;
  f.canvas.fire('mousedown', { button: 0, clientX: 20, clientY: 50 });
  assert.equal(f.input.marquee, null);
  f.window.fire('mousemove', { clientX: 120, clientY: 50 });
  assert.deepEqual(f.laneScrolls, [], 'horizontal movement does not start vertical dragging');
  f.window.fire('mousemove', { clientX: 120, clientY: 40 });
  f.window.fire('mousemove', { clientX: 120, clientY: 100 });
  f.window.fire('mousemove', { clientX: 120, clientY: -500 });
  assert.deepEqual(f.laneScrolls, [0.05, 0, 1]);
  assert.equal(f.input.marquee, null);
  assert.equal(f.input.notes.length, 0);
  assert.equal(f.audio.paused, false);
  assert.equal(f.playback.dragging, false);
  assert.equal(f.playback.manualTime, 1000);
  f.window.fire('mouseup', { button: 0 });
  f.window.fire('mousemove', { clientX: 120, clientY: 20 });
  assert.deepEqual(f.laneScrolls, [0.05, 0, 1]);
  f.canvas.__spreadGeom.maxLaneScroll = 0;
  f.canvas.fire('mousedown', { button: 0, clientX: 20, clientY: 50 });
  f.window.fire('mousemove', { clientX: 120, clientY: 90 });
  f.window.fire('mouseup', { button: 0 });
  assert.equal(f.playback.manualTime, 1000);
  assert.equal(f.audio.paused, false);
  f.canvas.fire('mousedown', { button: 2, clientX: 20, clientY: 50 });
  f.window.fire('mousemove', { clientX: 120, clientY: 90 });
  f.window.fire('mouseup', { button: 2 });
  assert.equal(f.input.marquee, null);
  assert.equal(f.input.notes.length, 0);
  assert.equal(f.playback.manualTime, 1000);
  assert.equal(f.audio.paused, false);
  f.click(20, 60);
  assert.equal(f.lane(), 1, 'a plain name click still selects the sound lane');
});

test('preview rectangle selection remains in its starting difficulty and clears on reload', () => {
  const f = fixture();
  f.canvas.fire('mousedown', { clientX: 60, clientY: 10 });
  f.window.fire('mousemove', { clientX: 110, clientY: 10 });
  assert.deepEqual(Array.from(f.input.notes), [f.noteA, f.noteB]);
  f.window.fire('mousemove', { clientX: 110, clientY: 70 });
  assert.deepEqual(Array.from(f.input.notes), [f.noteA, f.noteB]);
  assert.equal(f.input.marquee.y0, 0);
  assert.equal(f.input.marquee.y1, 40);
  f.window.fire('mouseup', { clientX: 110, clientY: 70 });
  assert.equal(f.input.marquee, null);
  assert.equal(f.input.isSelected(f.noteA), true);
  f.input.clearSelection();
  assert.equal(f.input.isSelected(f.noteA), false);
});

test('selection rectangle follows the starting lane edges after vertical scrolling', () => {
  const f = fixture();
  const geom = f.canvas.__spreadGeom;
  geom.topPad = -15;
  geom.hits.forEach(hit => { hit.y -= 15; });
  f.canvas.fire('mousedown', { clientX: 100, clientY: 55 });
  f.window.fire('mousemove', { clientX: 60, clientY: 0 });
  assert.equal(f.input.marquee.x0, 100);
  assert.equal(f.input.marquee.x1, 60);
  assert.equal(f.input.marquee.y0, 25);
  assert.equal(f.input.marquee.y1, 65);
  assert.deepEqual(Array.from(f.input.notes), [f.noteC]);
  f.window.fire('mouseup');
  assert.equal(f.input.marquee, null);
});

test('right drag starts scrubbing only after its threshold and pauses music', () => {
  const f = fixture();
  f.audio.paused = false;
  f.canvas.fire('mousedown', { button: 2, clientX: 50, clientY: 20 });
  f.window.fire('mousemove', { clientX: 53, clientY: 20 });
  assert.equal(f.audio.paused, false);
  assert.equal(f.playback.dragging, false);
  f.window.fire('mousemove', { clientX: 60, clientY: 20 });
  assert.equal(f.audio.paused, true);
  assert.equal(f.playback.dragging, true);
  f.window.fire('mousemove', { clientX: 80, clientY: 20 });
  assert.equal(f.playback.manualTime, 980);
  f.window.fire('mouseup');
  assert.equal(f.playback.dragging, false);
  assert.equal(f.canvas.style.cursor, '');
});

test('waveform clicks and left drags do not select notes or change the sound lane', () => {
  const f = fixture();
  f.canvas.__spreadGeom.rowCount = 3;
  f.click(150, 60);
  assert.equal(f.lane(), 1);
  f.click(70, 90);
  assert.equal(f.lane(), 1);
  f.canvas.fire('mousedown', { clientX: 60, clientY: 90 });
  f.window.fire('mousemove', { clientX: 110, clientY: 10 });
  f.window.fire('mouseup', { clientX: 110, clientY: 10 });
  assert.equal(f.input.notes.length, 0);
  assert.equal(f.input.marquee, null);
});

test('wheel seeks snap to beats and keep music playing; Ctrl changes snap', () => {
  const f = fixture();
  f.audio.paused = false;
  f.canvas.fire('wheel', { deltaY: 1 });
  assert.equal(f.playback.manualTime, 1500);
  assert.equal(f.audio.currentTime, 1.5);
  f.advance(50);
  f.canvas.fire('wheel', { deltaY: 1 });
  assert.equal(f.playback.manualTime, 2000);
  assert.equal(f.audio.paused, false);
  assert.equal(f.silences(), 2);
  assert.equal(f.resets(), 2);
  assert.equal(f.canvas.fire('wheel', { deltaY: -1, ctrlKey: true }).prevented, true);
  f.canvas.fire('wheel', { deltaY: 1, ctrlKey: true });
  f.canvas.fire('wheel', { deltaY: 0, ctrlKey: true });
  assert.deepEqual(f.snapSteps, [1, -1]);
  assert.equal(f.zoom(), 1);
  assert.equal(f.playback.manualTime, 2000);
  assert.equal(f.audio.currentTime, 2);
  assert.equal(f.audio.paused, false);
  assert.equal(f.silences(), 2);
});

test('rapid wheel events keep a constant step in both modes, with playback correction preserved', () => {
  for (const mode of ['stable', 'lazer']) {
    for (const playing of [false, true]) {
      for (const beatLength of [500, 100]) {
        const f = fixture(4, mode, [{ time: 0, beatLength }]);
        let expected = 3000;
        f.playback.manualTime = expected;
        f.audio.currentTime = expected / 1000;
        f.audio.paused = !playing;
        const step = !playing ? beatLength / 4
          : mode === 'stable' ? (beatLength === 100 ? 300 : 500)
          : beatLength === 100 ? 1500 : 500;
        const directions = [1, 1, 1, -1, -1, 1, 1, -1];
        const gaps = [0, 50, 1, 100, 89, 0, 20, 90];
        for (let i = 0; i < directions.length; i++) {
          f.advance(gaps[i]);
          f.canvas.fire('wheel', { deltaY: directions[i] });
          expected += directions[i] * step;
          assert.equal(f.playback.manualTime, expected, `${mode}, playing=${playing}, beat=${beatLength}, event=${i}`);
          assert.equal(f.audio.paused, !playing);
          if (playing) assert.equal(f.audio.currentTime, expected / 1000);
        }
        assert.deepEqual(f.snapSteps, []);
      }
    }
  }
});

test('bottom timeline wheel matches canvas seeking and never scrolls Diff lanes', () => {
  for (const mode of ['stable', 'lazer']) {
    for (const playing of [false, true]) {
      const f = fixture(4, mode, [{ time: 0, beatLength: 100 }]);
      const canvas = fixture(4, mode, [{ time: 0, beatLength: 100 }]);
      for (const item of [f, canvas]) {
        item.playback.manualTime = 3000;
        item.audio.currentTime = 3;
        item.audio.paused = !playing;
        Object.assign(item.canvas.__spreadGeom, { diffLabelW: 50, viewportHeight: 100, maxLaneScroll: 200 });
      }
      for (const direction of [1, 1, -1]) {
        const e = f.progress.fire('wheel', { deltaY: direction, clientX: 20, clientY: 20 });
        canvas.canvas.fire('wheel', { deltaY: direction, clientX: 100, clientY: 20 });
        assert.equal(e.prevented, true);
        assert.equal(f.playback.manualTime, canvas.playback.manualTime);
        assert.equal(f.audio.currentTime, canvas.audio.currentTime);
        assert.equal(f.audio.paused, !playing);
      }
      assert.deepEqual(f.laneScrolls, []);
      assert.equal(f.silences(), 3);
      assert.equal(f.resets(), playing ? 3 : 0);
    }
  }
});

test('bottom timeline Ctrl-wheel changes snap, and zero delta does not seek', () => {
  const f = fixture();
  assert.equal(f.progress.fire('wheel', { deltaY: -1, ctrlKey: true }).prevented, true);
  f.progress.fire('wheel', { deltaY: 1, ctrlKey: true });
  f.progress.fire('wheel', { deltaY: 0 });
  assert.deepEqual(f.snapSteps, [1, -1]);
  assert.equal(f.playback.manualTime, 1000);
  assert.equal(f.silences(), 0);
});

test('paused lazer wheel seeking retains fractional fifth, seventh and ninth beat divisions', () => {
  for (const snap of [5, 7, 9]) {
    const f = fixture(snap, 'lazer');
    f.canvas.fire('wheel', { deltaY: 1 });
    assert.ok(Math.abs(f.playback.manualTime - (1000 + 500 / snap)) < 1e-9);
    assert.equal(f.audio.paused, true);
    f.advance(100);
    f.canvas.fire('wheel', { deltaY: -1 });
    assert.ok(Math.abs(f.playback.manualTime - 1000) < 1e-9);
  }
});

test('wheel seeking reads the display mode on every operation without moving on selection', () => {
  const f = fixture(7);
  f.canvas.fire('wheel', { deltaY: 1 });
  assert.equal(f.playback.manualTime, 1071);
  f.setDisplayMode('lazer');
  assert.equal(f.playback.manualTime, 1071);
  f.advance(100);
  f.canvas.fire('wheel', { deltaY: 1 });
  assert.ok(Math.abs(f.playback.manualTime - 16 * (500 / 7)) < 1e-9);
  const before = f.playback.manualTime;
  f.canvas.fire('wheel', { deltaY: 0 });
  assert.equal(f.playback.manualTime, before);
});

test('wheel seeking supplies playback state for stable lookahead boundary selection', () => {
  const points = [{ time: 0, beatLength: 500 }, { time: 1100, beatLength: 1000 }];
  for (const playing of [false, true]) {
    const f = fixture(4, 'stable', points);
    f.playback.manualTime = 1095;
    f.audio.paused = !playing;
    f.canvas.fire('wheel', { deltaY: 1 });
    assert.equal(f.playback.manualTime, playing ? 2125 : 1250);
  }
});

test('stable wheel seeking rounds a fractional audio or manual position before seeking', () => {
  for (const playing of [false, true]) {
    const f = fixture();
    f.playback.manualTime = 1062.5;
    f.audio.currentTime = 1.0625;
    f.audio.paused = !playing;
    f.canvas.fire('wheel', { deltaY: 1 });
    assert.equal(f.playback.manualTime, playing ? 1500 : 1125);
    if (playing) assert.equal(f.audio.currentTime, 1.5);
  }
});

test('playing wheel correction uses the selected client and returns to paused snap distances', () => {
  for (const [mode, first, paused] of [['stable', 1500, 1525], ['lazer', 2700, 2725]]) {
    const f = fixture(4, mode, [{ time: 0, beatLength: 100 }]);
    f.playback.manualTime = 1200;
    f.audio.currentTime = 1.2;
    f.audio.paused = false;
    f.canvas.fire('wheel', { deltaY: 1 });
    assert.equal(f.playback.manualTime, first);
    assert.equal(f.audio.currentTime, first / 1000);
    assert.equal(f.audio.paused, false);
    f.audio.pause();
    f.advance(100);
    f.canvas.fire('wheel', { deltaY: 1 });
    assert.equal(f.playback.manualTime, paused);
    assert.equal(f.audio.paused, true);
    assert.deepEqual(f.snapSteps, [], 'playback correction does not change the chosen snap');
  }
});

test('BPM142 lazer wheel goes back 500ms on canvas and timeline while music keeps playing', () => {
  for (const surface of ['canvas', 'progress']) {
    const f = fixture(8, 'lazer', [{ time: -428, beatLength: 422.535211267606 }]);
    f.playback.manualTime = 30000;
    f.audio.duration = 120;
    f.audio.currentTime = 30;
    f.audio.paused = false;
    let expected = 30000;
    for (const direction of [-1, -1, 1]) {
      // Simulate 100ms of playback between successive wheel events.
      expected += 100;
      f.playback.manualTime = expected;
      f.audio.currentTime = expected / 1000;
      f[surface].fire('wheel', { deltaY: direction });
      expected += direction * 500;
      assert.ok(Math.abs(f.playback.manualTime - expected) < 1e-9);
      assert.ok(Math.abs(f.audio.currentTime - expected / 1000) < 1e-9);
      assert.equal(f.audio.paused, false);
    }
    f.audio.pause();
    f.playback.manualTime = 30000;
    f[surface].fire('wheel', { deltaY: -1 });
    assert.ok(Math.abs(f.playback.manualTime - 29994.53521126763) < 1e-9);
    assert.deepEqual(f.snapSteps, []);
  }
});

test('double click and progress dragging align audio and clamp progress outside the bar', () => {
  const f = fixture();
  f.audio.paused = false;
  f.canvas.fire('dblclick', { clientX: 100, clientY: 20 });
  assert.equal(f.playback.manualTime, 1500);
  assert.equal(f.audio.currentTime, 1.5);
  assert.equal(f.silences(), 1);
  f.progress.fire('mousedown', { button: 2, clientX: 60 });
  assert.equal(f.playback.manualTime, 1500);
  f.window.fire('mousemove', { clientX: 65 });
  assert.equal(f.playback.manualTime, 5500);
  f.window.fire('mousemove', { clientX: 200 });
  assert.equal(f.playback.manualTime, 10000);
  assert.equal(f.audio.currentTime, 10);
  assert.equal(f.silences(), 3);
  assert.equal(f.audio.paused, false);
  f.window.fire('mouseup');
  f.window.fire('mousemove', { clientX: 10 });
  assert.equal(f.playback.manualTime, 10000);
  assert.equal(f.silences(), 3);
});

test('preview shortcuts respect visibility and text input while allowing focused checkboxes', () => {
  const f = fixture();
  const key = values => f.document.fire('keydown', values);
  f.setActive(false);
  key({ code: 'Space' });
  key({ key: 'c', ctrlKey: true });
  assert.equal(f.toggles(), 0);
  assert.equal(f.copies(), 0);
  f.setActive(true);
  for (const target of [{ tagName: 'TEXTAREA' }, { tagName: 'INPUT', type: 'text' }, { isContentEditable: true }]) {
    assert.equal(key({ code: 'Space', target }).prevented, false);
    assert.equal(key({ key: 'c', ctrlKey: true, target }).prevented, false);
  }
  key({ code: 'Space', target: { tagName: 'INPUT', type: 'checkbox' } });
  key({ key: 'C', metaKey: true });
  assert.equal(f.toggles(), 1);
  assert.equal(f.copies(), 1);
  f.click(70, 20);
  assert.equal(key({ key: 'Escape' }).prevented, true);
  assert.equal(f.input.notes.length, 0);
  key({ key: '+' });
  assert.equal(f.zoom(), 1.05);
  key({ key: '-', target: { tagName: 'INPUT' } });
  assert.equal(f.zoom(), 1.05);
  key({ key: '-' });
  assert.equal(f.zoom(), 1);
});

test('selection clears on other UI clicks but survives Space and play/pause controls', () => {
  const f = fixture();
  const select = () => { f.click(70, 20); assert.equal(f.input.isSelected(f.noteA), true); };
  for (const target of [{}, { closest: () => null }, f.progress]) {
    select();
    f.document.fire('click', { target });
    assert.equal(f.input.notes.length, 0);
  }
  select();
  f.document.fire('keydown', { code: 'Space' });
  assert.equal(f.toggles(), 1);
  assert.equal(f.input.isSelected(f.noteA), true);
  for (const id of ['etb-sb-play', 'etb-sb-pause']) {
    const button = { id };
    const child = { closest: selector => selector.includes('#' + id) ? button : null };
    f.document.fire('click', { target: child });
    assert.equal(f.input.isSelected(f.noteA), true);
  }
  f.document.fire('click', { target: f.canvas });
  assert.equal(f.input.isSelected(f.noteA), true);
  f.canvas.__spreadGeom.rowCount = 3;
  f.click(150, 90);
  assert.equal(f.input.notes.length, 0, 'waveform and padding clicks clear selection');
  select();
  f.click(150, 20, { ctrlKey: true });
  assert.equal(f.input.notes.length, 0, 'Ctrl-clicking empty space also clears selection');
});

test('leaving preview clears selection and cancels pending drags', () => {
  const f = fixture();
  f.click(70, 20);
  f.canvas.fire('mousedown', { clientX: 60, clientY: 10 });
  f.window.fire('mousemove', { clientX: 110, clientY: 10 });
  assert.equal(f.input.notes.length, 2);
  f.input.deactivate();
  assert.equal(f.input.notes.length, 0);
  assert.equal(f.input.marquee, null);
  f.window.fire('mousemove', { clientX: 110, clientY: 10 });
  f.window.fire('mouseup', { clientX: 110, clientY: 10 });
  assert.equal(f.input.notes.length, 0, 'a drag cannot restore selection after leaving the tab');
});
