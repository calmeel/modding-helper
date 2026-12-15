const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');

const directory = path.join(__dirname, '../../electron/osu');
const source = fs.readFileSync(path.join(directory, 'osuWatcher.js'), 'utf8');
const beatmapPath = path.join(directory, 'Test [Oni].osu');
const beatmap = `[Metadata]
Title:Watcher test
Artist:Test
[Difficulty]
SliderMultiplier:1.8
[TimingPoints]
500,500,3,1,0,80,1,0
1000,-50,7,1,0,40,0,0
1500,400,5,1,0,80,1,0
1700,-50,9,1,0,40,0,0
`;

function fixture({ missingScript = false, packaged = false, files = new Map() } = {}) {
  const calls = [], children = [], messages = [], timers = [];
  const io = {
    ...fs,
    existsSync(file) {
      return files.has(file) || fs.existsSync(file);
    },
    readFileSync(file, encoding) {
      if (files.has(file)) return files.get(file);
      return file === beatmapPath ? beatmap : fs.readFileSync(file, encoding);
    },
    accessSync(file, mode) {
      calls.push({ file, mode });
      if (missingScript) throw Object.assign(new Error('Reader missing'), { code: 'ENOENT' });
      // Packaged paths are exercised without creating an app.asar fixture.
      if (!packaged) fs.accessSync(file, mode);
    },
  };
  const spawn = (command, args, options) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.killed = false;
    child.kill = () => { child.killed = true; child.emit('exit'); };
    children.push({ child, command, args, options });
    return child;
  };
  const context = { module: { exports: {} },
    __dirname: packaged ? path.join('test-app.asar', 'electron', 'osu') : directory,
    console: { log() {} }, setTimeout: (fn, delay) => { timers.push({ fn, delay }); },
    require: name => {
      if (name === 'child_process') return { spawn };
      if (name === 'fs') return io;
      if (name === 'path') return path;
      throw new Error(`Unexpected dependency: ${name}`);
    },
  };
  vm.runInNewContext(source, context, { filename: path.join(directory, 'osuWatcher.js') });
  const watcher = context.module.exports;
  const win = { isDestroyed: () => false, webContents: { send: (...args) => messages.push(args) } };
  const feed = text => children.at(-1).child.stdout.emit('data', Buffer.from(text, 'utf8'));
  const last = channel => messages.filter(([name]) => name === channel).at(-1)?.[1];
  return { watcher, win, feed, last, calls, children, messages, timers };
}

test('watcher requires its PowerShell source before spawning, including unpacked builds', () => {
  const f = fixture();
  f.watcher.start(f.win);
  assert.equal(f.calls[0].file, path.join(directory, 'osuMemory.ps1'));
  assert.equal(f.children[0].command, 'powershell.exe');
  assert.equal(f.children[0].args.at(-1), f.calls[0].file);
  f.watcher.stop();
  const missing = fixture({ missingScript: true });
  assert.throws(() => missing.watcher.start(missing.win), { code: 'ENOENT' });
  assert.equal(missing.children.length, 0);
  const packaged = fixture({ packaged: true });
  packaged.watcher.start(packaged.win);
  assert.ok(packaged.children[0].args.at(-1).includes('test-app.asar.unpacked'));
  packaged.watcher.stop();
});

test('real watcher parses fragmented reader output and computes BPM, SV, volume and visual BPM', () => {
  const f = fixture();
  f.watcher.start(f.win);
  f.feed(beatmapPath.slice(0, 10));
  assert.equal(f.watcher.getCurrentOsuPath(), null);
  f.feed(beatmapPath.slice(10) + '\r\nTIME:0:1\r\n');
  assert.equal(f.watcher.getCurrentOsuPath(), beatmapPath);
  assert.equal(f.last('osu-map-info').title, 'Watcher test');
  assert.equal(f.last('osu-timing-info').bpm, 120);
  assert.equal(f.last('osu-timing-info').sv, 1);
  f.feed('TIME:12');
  f.feed('50:1\n');
  const timing = f.last('osu-timing-info');
  assert.equal(timing.time, 1250);
  assert.equal(timing.bpm, 120);
  assert.equal(timing.sv, 2);
  assert.equal(timing.volume, 40);
  assert.ok(Math.abs(timing.vbpm - 120 * 2 * 1.8 / 1.4) < 1e-9);
  const count = f.messages.length;
  f.feed('TIME:1250:1\n');
  assert.equal(f.messages.length, count, 'identical updates are deduplicated');
  f.watcher.stop();
});

test('reader folder trailing spaces resolve to an existing map for metadata and mapset loading', () => {
  const folder = path.join(directory, '2609033 Jane Remover (NUMBER');
  const actualPath = path.join(folder, "Jane Remover [SEIABELLA'S ONI].osu");
  const reportedPath = path.join(folder + ' ', path.basename(actualPath));
  const f = fixture({ files: new Map([[actualPath, beatmap]]) });
  f.watcher.start(f.win);
  f.feed(reportedPath + '\nTIME:1250:1\n');
  assert.equal(f.watcher.getCurrentOsuPath(), actualPath, 'mapset loading uses the resolved path');
  assert.equal(f.last('osu-map-info').title, 'Watcher test');
  assert.equal(f.last('osu-timing-info').bpm, 120);
  const count = f.messages.length;
  f.feed(reportedPath + '\n' + actualPath + '\n');
  assert.equal(f.messages.length, count, 'equivalent paths do not resend metadata');
  f.watcher.resendMapInfo();
  assert.equal(f.last('osu-map-info').diffFileName, path.basename(actualPath));
  f.watcher.stop();
});

test('existing reported paths take priority and missing fallback paths are not adopted', () => {
  const folder = path.join(directory, 'Folder');
  const actualPath = path.join(folder, 'Map.osu');
  const reportedPath = path.join(folder + ' ', 'Map.osu');
  for (const files of [new Map([[actualPath, beatmap], [reportedPath, beatmap]]), new Map()]) {
    const f = fixture({ files });
    f.watcher.start(f.win);
    f.feed(reportedPath + '\n');
    assert.equal(f.watcher.getCurrentOsuPath(), reportedPath);
    f.watcher.stop();
  }
});

test('meter follows red lines, uses the first red before its offset, and ignores green lines', () => {
  const f = fixture();
  f.watcher.start(f.win);
  f.feed(beatmapPath + '\n');
  for (const [time, meter] of [[0, 3], [499, 3], [500, 3], [1000, 3], [1499, 3],
    [1500, 5], [1700, 5], [499, 3]]) {
    f.feed('TIME:' + time + ':1\n');
    assert.equal(f.last('osu-timing-info').meter, meter, 'meter at ' + time);
  }
  f.watcher.stop();
});

test('editor and editor test play follow; ordinary gameplay does not', () => {
  const f = fixture();
  f.watcher.start(f.win);
  f.feed('TIME:100:2\n');
  assert.equal(f.last('osu-timing-info').editing, false, 'starting during gameplay');
  f.feed('TIME:100:1\nTIME:100:2\n');
  assert.equal(f.last('osu-timing-info').editing, true, 'test play entered from editor');
  f.feed('TIME:100:0\nTIME:100:2\n');
  assert.equal(f.last('osu-timing-info').editing, false, 'ordinary gameplay');
  f.watcher.stop();
});

test('resend and reader disconnect clear metadata and timing via the broadcast callback', () => {
  const f = fixture();
  f.watcher.setDeliver((...args) => f.messages.push(args));
  f.watcher.start(f.win);
  f.feed(beatmapPath + '\nTIME:1250:1\n');
  const count = f.messages.length;
  f.watcher.resendMapInfo();
  assert.equal(f.messages.length, count + 1);
  assert.equal(f.last('osu-map-info').diffFileName, path.basename(beatmapPath));
  f.feed('NOT_RUNNING\n');
  assert.equal(f.watcher.getCurrentOsuPath(), null);
  assert.equal(f.last('osu-map-info'), null);
  assert.equal(f.last('osu-timing-info'), null);
  f.watcher.stop();
});

test('reader exit schedules recovery; stopping kills the process without restarting', () => {
  const f = fixture();
  f.watcher.start(f.win);
  f.children[0].child.emit('exit');
  assert.equal(f.timers[0].delay, 3000);
  f.timers[0].fn();
  assert.equal(f.children.length, 2);
  f.watcher.stop();
  assert.equal(f.children[1].child.killed, true);
  assert.equal(f.timers.length, 1);
});
