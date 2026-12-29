const assert = require('node:assert/strict');
const vm = require('node:vm');
const { test } = require('node:test');
const { loadScripts } = require('../helpers/loadScripts.cjs');

function runtime() {
  const scope = vm.createContext({});
  loadScripts(scope, 'app/parsers/osuParser.js');
  return scope;
}

function plain(records) {
  return Array.from(records, record => ({ ...record }));
}

test('circle, spinner and hold records preserve fractional start and explicit end times', () => {
  const scope = runtime();
  const circle = '256,192,1212.07126336657,21,4,0:0:0:0:';
  const spinner = '256,192,1500.75,12,0,2000.9999,0:0:0:0:';
  const hold = '64,192,2100.25,128,2,2500.567891234:1:2:3:60:sample.wav';
  assert.deepEqual(plain(scope.parseHitObjectRecords(`[HitObjects]\n${circle}\n${spinner}\n${hold}`)), [
    { x: 256, y: 192, time: 1212.07126336657, endTime: 1212.07126336657,
      type: 21, hitSound: 4, objectType: 'circle', raw: circle, lineNo: 2 },
    { x: 256, y: 192, time: 1500.75, endTime: 2000.9999,
      type: 12, hitSound: 0, objectType: 'spinner', raw: spinner, lineNo: 3 },
    { x: 64, y: 192, time: 2100.25, endTime: 2500.567891234,
      type: 128, hitSound: 2, objectType: 'hold', raw: hold, lineNo: 4 }
  ]);
});

test('sliders retain fractional starts and length inputs without calculating an end time', () => {
  const scope = runtime();
  scope.calculateHitObjectSliderEndTime = () => { throw new Error('must not calculate'); };
  scope.parseTimingPoints = () => { throw new Error('must not apply timing'); };
  const slider = '256,192,1212.07126336657,38,8,B|300:192|400:192,3,123.456789,0|2,1:0|2:0';
  const zeroLength = '0,0,0.5,2,0,L|0:0,1,0';
  assert.deepEqual(plain(scope.parseHitObjectRecords(`[HitObjects]\n${slider}\n${zeroLength}`)), [
    { x: 256, y: 192, time: 1212.07126336657, endTime: null,
      type: 38, hitSound: 8, objectType: 'slider', repeatCount: 3, pixelLength: 123.456789,
      raw: slider, lineNo: 2 },
    { x: 0, y: 0, time: 0.5, endTime: null,
      type: 2, hitSound: 0, objectType: 'slider', repeatCount: 1, pixelLength: 0,
      raw: zeroLength, lineNo: 3 }
  ]);
});

test('unsorted, simultaneous and duplicate hit objects retain file order and line numbers', () => {
  const scope = runtime();
  const rows = [
    '256,192,2000.75,1,0',
    '256,192,1212.9,1,0',
    '256,192,1212.1,8,0,1600.5',
    '256,192,1212.1,1,0',
    '256,192,1212.1,1,0',
    '256,192,3000,1,0',
    '256,192,1212.1,1,2'
  ];
  const records = plain(scope.parseHitObjectRecords(`[HitObjects]\n${rows.join('\n')}`));
  assert.deepEqual(records.map(record => record.raw), rows);
  assert.deepEqual(records.map(record => record.lineNo), [2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(records.map(record => record.time),
    [2000.75, 1212.9, 1212.1, 1212.1, 1212.1, 3000, 1212.1]);
});

test('negative, zero, integer and exponential times remain unrounded and unclamped', () => {
  const scope = runtime();
  const text = '[HitObjects]\n256,192,-1234.567,8,0,-0.5\n' +
    '256,192,0,1,0\n256,192,1234,1,0\n64,192,1.23e-7,128,0,2.34e-7:0:0:0:0:\n' +
    '256,192,1000.75,8,0,999.25';
  const records = plain(scope.parseHitObjectRecords(text));
  assert.deepEqual(records.map(record => [record.time, record.endTime]), [
    [-1234.567, -0.5], [0, 0], [1234, 1234], [1.23e-7, 2.34e-7], [1000.75, 999.25]
  ]);
});

test('comments, whitespace and section boundaries preserve physical line numbers with CRLF', () => {
  const scope = runtime();
  const text = [
    '[General]', '256,192,999,1,0', '[HitObjects]', '', ' // comment',
    ' 256 , 192 , 1212.07126336657 , 1 , 0 ',
    '64,192,1500.75,128,0, 1700.25 :0:0:0:0:', '[TimingPoints]', '256,192,3000,1,0'
  ].join('\r\n');
  const records = plain(scope.parseHitObjectRecords(text));
  assert.deepEqual(records.map(record => record.lineNo), [6, 7]);
  assert.equal(records[0].raw, '256 , 192 , 1212.07126336657 , 1 , 0');
  assert.equal(records[1].endTime, 1700.25);
  assert.deepEqual(plain(scope.parseHitObjectRecords('')), []);
  assert.deepEqual(plain(scope.parseHitObjectRecords('[General]\n256,192,1000,1,0')), []);
});

test('invalid common hit object fields are skipped without renumbering subsequent records', () => {
  const scope = runtime();
  const rows = [
    '256,192,1000,1', '256,192,,1,0', '256,192,NaN,1,0',
    '256,192,Infinity,1,0', '256,192,1000ms,1,0', 'invalid,192,1000,1,0',
    '256,Infinity,1000,1,0', '256,192,1000,1.5,0', '256,192,1000,4,0',
    '256,192,1000,3,0', '256,192,1000,-1,0', '256,192,1000,1,NaN',
    '256,192,1000,1,0.5', '256,192,1000,1,-1', '256,192,1234.75,1,0'
  ];
  const records = plain(scope.parseHitObjectRecords(`[HitObjects]\n${rows.join('\n')}`));
  assert.equal(records.length, 1);
  assert.equal(records[0].time, 1234.75);
  assert.equal(records[0].lineNo, 16);
});

test('invalid end times and slider lengths are not replaced with invented time values', () => {
  const scope = runtime();
  const rows = [
    '256,192,1000,8,0', '256,192,1000,8,0,', '256,192,1000,8,0,NaN',
    '256,192,1000,8,0,Infinity', '256,192,1000,8,0,1500ms',
    '64,192,1000,128,0', '64,192,1000,128,0,:0:0:0:0:',
    '64,192,1000,128,0,NaN:0:0:0:0:', '64,192,1000,128,0,Infinity:0:0:0:0:',
    '256,192,1000,2,0,L|400:192,1', '256,192,1000,2,0,,1,100',
    '256,192,1000,2,0,L|400:192,0,100', '256,192,1000,2,0,L|400:192,1.5,100',
    '256,192,1000,2,0,L|400:192,1,Infinity', '256,192,1000,2,0,L|400:192,1,-100',
    '256,192,1000.25,8,0,1500.75'
  ];
  const records = plain(scope.parseHitObjectRecords(`[HitObjects]\n${rows.join('\n')}`));
  assert.equal(records.length, 1);
  assert.equal(records[0].time, 1000.25);
  assert.equal(records[0].endTime, 1500.75);
  assert.equal(records[0].lineNo, 17);
});

test('existing hit object and end time readers retain their behavior independently', () => {
  const scope = runtime();
  const rows = ['256,192,1212.75,1,0', '256,192,1700.75,8,0,1800.75'];
  const text = `[HitObjects]\n${rows.join('\n')}`;
  const records = plain(scope.parseHitObjectRecords(text));
  assert.deepEqual(records.map(record => [record.time, record.endTime]),
    [[1212.75, 1212.75], [1700.75, 1800.75]]);
  assert.deepEqual(Array.from(scope.parseHitObjects(text)), rows);
  assert.equal(scope.getLastHitObjectTime(text), 1700);
  assert.equal(scope.getLastHitObjectEndTime(text), 1800);
});
