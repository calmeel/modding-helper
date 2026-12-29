const assert = require('node:assert/strict');
const vm = require('node:vm');
const { test } = require('node:test');
const { loadScripts } = require('../helpers/loadScripts.cjs');

function runtime() {
  const scope = vm.createContext({});
  loadScripts(scope, 'app/parsers/osuParser.js');
  return scope;
}

// Array.from also handles NaN without JSON conversion or cross-realm prototypes.
function plain(records) {
  return Array.from(records, record => ({ ...record }));
}

test('timing records retain fractional red and green times and every timing field', () => {
  const scope = runtime();
  const red = '1212.07126336657,428.571428571429,3,2,4,75,1,9';
  const green = '1212.75,-66.6666666666667,4,3,5,60,0,0';
  assert.deepEqual(plain(scope.parseTimingPointRecords(`[TimingPoints]\n${red}\n${green}`)), [
    { time: 1212.07126336657, beatLength: 428.571428571429, meter: 3,
      sampleSet: 2, sampleIndex: 4, volume: 75, uninherited: 1, effects: 9,
      kiai: true, raw: red, lineNo: 2 },
    { time: 1212.75, beatLength: -66.6666666666667, meter: 4,
      sampleSet: 3, sampleIndex: 5, volume: 60, uninherited: 0, effects: 0,
      kiai: false, raw: green, lineNo: 3 }
  ]);
});

test('timing records preserve unsorted file order, simultaneous lines and repeated groups', () => {
  const scope = runtime();
  const rows = [
    '2000,-100,4,1,0,80,0,0',
    '1212.9,500,4,1,0,80,1,0',
    '1212.1,-50,4,1,0,80,0,1',
    '1212.1,400,4,1,0,80,1,0',
    '1212.1,400,4,1,0,80,1,0',
    '3000,600,4,1,0,80,1,0',
    '1212.1,-100,4,1,0,80,0,0'
  ];
  const records = plain(scope.parseTimingPointRecords(`[TimingPoints]\n${rows.join('\n')}`));
  assert.deepEqual(records.map(record => record.raw), rows);
  assert.deepEqual(records.map(record => record.lineNo), [2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(records.map(record => record.time),
    [2000, 1212.9, 1212.1, 1212.1, 1212.1, 3000, 1212.1]);
});

test('negative, zero, integer and exponential timing values retain Number precision', () => {
  const scope = runtime();
  const times = ['-1234.567', '-0.5', '0', '1234', '1.23e-7'];
  const rows = times.map((time, index) => `${time},${index % 2 ? -100 : 500},4,1,0,80,${index % 2 ? 0 : 1},0`);
  const records = plain(scope.parseTimingPointRecords(`[TimingPoints]\n${rows.join('\n')}`));
  assert.deepEqual(records.map(record => record.time), [-1234.567, -0.5, 0, 1234, 1.23e-7]);
  assert.deepEqual(records.map(record => record.raw.split(',')[0]), times);
});

test('section boundaries, comments and whitespace retain physical line numbers with CRLF', () => {
  const scope = runtime();
  const text = [
    '[General]', '999,500,4,1,0,80,1,0', '[TimingPoints]', '', ' // comment',
    ' 1212.07126336657 , 500 , 4 , 1 , 0 , 80 , 1 , 0 ',
    '1212.75,-100,4,1,0,60,0,1', '[HitObjects]', '3000,500,4,1,0,80,1,0'
  ].join('\r\n');
  const records = plain(scope.parseTimingPointRecords(text));
  assert.deepEqual(records.map(record => record.lineNo), [6, 7]);
  assert.deepEqual(records.map(record => record.time), [1212.07126336657, 1212.75]);
  assert.equal(records[0].raw, '1212.07126336657 , 500 , 4 , 1 , 0 , 80 , 1 , 0');
  assert.deepEqual(plain(scope.parseTimingPointRecords('')), []);
  assert.deepEqual(plain(scope.parseTimingPointRecords('[HitObjects]\n1000,500,4,1,0,80,1,0')), []);
});

test('invalid records are skipped without renumbering subsequent valid lines', () => {
  const scope = runtime();
  const rows = [
    '1000,500,4,1,0,80,1',
    ',500,4,1,0,80,1,0',
    'NaN,500,4,1,0,80,1,0',
    'Infinity,500,4,1,0,80,1,0',
    '1000ms,500,4,1,0,80,1,0',
    '1000,Infinity,4,1,0,80,1,0',
    '1000,500,4,1,0,80,2,0',
    '1000,500,4,1,0,80.5,1,0',
    '1000,500,4,1,,80,1,0',
    '1000,500,4,1,0,80,1,invalid',
    '1234.75,500,4,1,0,80,1,0'
  ];
  const records = plain(scope.parseTimingPointRecords(`[TimingPoints]\n${rows.join('\n')}`));
  assert.equal(records.length, 1);
  assert.equal(records[0].time, 1234.75);
  assert.equal(records[0].lineNo, 12);
});

test('inherited NaN beat length is preserved without accepting invalid red beat lengths', () => {
  const scope = runtime();
  const records = plain(scope.parseTimingPointRecords('[TimingPoints]\n' +
    '1000.25,NaN,4,1,0,80,0,0\n1000.5,NaN,4,1,0,80,1,0\n' +
    '1000.75,invalid,4,1,0,80,0,0'));
  assert.equal(records.length, 1);
  assert.equal(records[0].time, 1000.25);
  assert.ok(Number.isNaN(records[0].beatLength));
  assert.equal(records[0].uninherited, 0);
});

test('existing timing parsers retain their rounding and sorting independently of the new reader', () => {
  const scope = runtime();
  const text = '[TimingPoints]\n2000.75,500,4,1,0,80,1,0\n' +
    '1212.07126336657,-100,4,1,0,60,0,1\n1000.25,400,4,1,0,80,1,0';
  scope.parseTimingPointRecords(text);
  assert.deepEqual(Array.from(scope.parseTimingPoints(text), point => point.time), [1000.25, 2000.75]);
  assert.deepEqual(Array.from(scope.parseInheritedTimingPoints(text), point => point.time), [1212]);
  assert.deepEqual(Array.from(scope.parseAllTimingPoints(text), point => point.time), [1000, 1212, 2001]);
  assert.deepEqual(Array.from(scope.parseTimingPointsDetailed(text), point => point.time), [1000, 1212, 2001]);
});
