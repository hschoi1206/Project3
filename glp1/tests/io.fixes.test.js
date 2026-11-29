const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const IO = require('../io.js');

test('decodeText: UTF-8 as is, CP949 (Korean Excel CSV) falls back', () => {
  const head = Buffer.from('date,weight_kg,waist_cm,memo\r\n2026-10-01,90.0,,');
  const cp949 = new Uint8Array([...head, 190, 198, 196, 167, 13, 10]);
  assert.equal(IO.parseP1Csv(IO.decodeText(cp949)).records[0].memo, '아침');
  const utf8 = new Uint8Array(Buffer.from('﻿date,weight_kg,waist_cm,memo\r\n2026-10-01,90.0,,아침\r\n'));
  assert.equal(IO.parseP1Csv(IO.decodeText(utf8)).records[0].memo, '아침');
});
test('backup without state object is rejected', () => {
  assert.throws(() => IO.fromBackup('{"app":"glp1Sim","v":1}'), /백업 파일이 아닙니다/);
});
test('backup weights outside 20–400 kg / 30–250 cm are dropped', () => {
  const s = IO.emptyState();
  s.weights = [{ date: '2026-10-01', weight: 1e9, waist: null, memo: '' }, { date: '2026-10-02', weight: -3, waist: null, memo: '' },
    { date: '2026-10-03', weight: 90, waist: 999, memo: '' }, { date: '2026-10-04', weight: 89.5, waist: 100, memo: '' }];
  const w = IO.fromBackup(IO.toBackup(s)).weights;
  assert.deepEqual(w.map(x => [x.date, x.weight, x.waist]), [['2026-10-03', 90, null], ['2026-10-04', 89.5, 100]]);
});
test('Android build disables auto-backup of app data', () => {
  const wf = fs.readFileSync(path.join(__dirname, '../../.github/workflows/android-apk.yml'), 'utf8');
  assert.match(wf, /allowBackup="false"/);
});
