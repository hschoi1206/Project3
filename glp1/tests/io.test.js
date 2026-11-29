const test = require('node:test');
const assert = require('node:assert/strict');
const IO = require('../io.js');

const csv = '﻿date,weight_kg,waist_cm,memo\r\n2026-09-20,93.0,,전\r\n2026-09-28,92.1,101.0,"아침, 공복"\r\n2026-10-05,91.5,,기록 | 💉위고비 0.25mg\r\n,,,\r\n';

test('import filters before start, strips tag, keeps comma memo', () => {
  const r = IO.importWeights([], csv, '2026-09-27');
  assert.equal(r.excludedBefore, 1);
  assert.equal(r.added, 2);
  assert.deepEqual(r.weights.map(w => w.memo), ['아침, 공복', '기록']);
  assert.equal(r.weights[0].waist, 101);
});
test('import merges same date: blank cells keep existing', () => {
  const r = IO.importWeights([{ date: '2026-09-28', weight: 90, waist: 99, memo: 'x' }], 'date,weight_kg,waist_cm,memo\n2026-09-28,91.0,,\n', '2026-09-27');
  assert.deepEqual(r.weights[0], { date: '2026-09-28', weight: 91, waist: 99, memo: 'x' });
});
test('wrong header rejected', () => assert.throws(() => IO.parseP1Csv('a,b\n1,2'), /형식이 아닙니다/));
test('invalid rows skipped', () => assert.equal(IO.parseP1Csv('date,weight_kg,waist_cm,memo\n2026-02-30,90,,\nabc,1,,\n2026-03-01,x,,\n').skipped, 3));
test('export round trip with weight CSV header and dose-only row', () => {
  const out = IO.exportP1Csv([{ date: '2026-09-28', weight: 92.1, waist: null, memo: '아침, 공복' }], 'wegovy',
    [{ date: '2026-09-27', mg: 0.25 }, { date: '2026-09-28', mg: 0.25 }]);
  assert.ok(out.startsWith('﻿date,weight_kg,waist_cm,memo\r\n'));
  assert.ok(out.includes('2026-09-27,,,💉위고비 0.25mg\r\n'));
  assert.ok(out.includes('2026-09-28,92.1,,"아침, 공복 | 💉위고비 0.25mg"'));
  assert.ok(out.indexOf('2026-09-27') < out.indexOf('2026-09-28'));
  assert.equal(IO.parseP1Csv(out).records.find(r => r.date === '2026-09-28').memo, '아침, 공복');
});
test('quote in memo round trip', () => {
  const out = IO.exportP1Csv([{ date: '2026-09-28', weight: 92, waist: null, memo: '그가 "좋다"' }], 'wegovy', []);
  assert.equal(IO.parseP1Csv(out).records[0].memo, '그가 "좋다"');
});
test('stripDoseTag', () => {
  assert.equal(IO.stripDoseTag('💉마운자로 5mg'), '');
  assert.equal(IO.stripDoseTag('a | 💉위고비 1mg'), 'a');
  assert.equal(IO.stripDoseTag('a'), 'a');
});
test('doseTag', () => assert.equal(IO.doseTag('mounjaro', 7.5), '💉마운자로 7.5mg'));
test('backup rejects other app, drops off-label mg, sorts', () => {
  assert.throws(() => IO.fromBackup('{"app":"weight"}'), /백업 파일이 아닙니다/);
  assert.throws(() => IO.fromBackup('not json'), /백업 파일이 아닙니다/);
  const s = IO.emptyState();
  s.drugs.wegovy.doses = [{ date: '2026-10-01', mg: 0.75 }, { date: '2026-10-04', mg: 0.25 }, { date: '2026-09-27', mg: 0.25 }];
  assert.deepEqual(IO.fromBackup(IO.toBackup(s)).drugs.wegovy.doses, [{ date: '2026-09-27', mg: 0.25 }, { date: '2026-10-04', mg: 0.25 }]);
});
test('load/save state via storage', () => {
  const store = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; } };
  assert.deepEqual(IO.loadState(store), IO.emptyState());
  const s = IO.emptyState(); s.drug = 'mounjaro';
  IO.saveState(store, s);
  assert.ok('glp1Sim.v1' in store.m);
  assert.equal(IO.loadState(store).drug, 'mounjaro');
  store.m['glp1Sim.v1'] = '{broken';
  assert.deepEqual(IO.loadState(store), IO.emptyState());
});
