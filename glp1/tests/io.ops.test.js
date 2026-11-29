const test = require('node:test');
const assert = require('node:assert/strict');
const IO = require('../io.js');
const W = 'wegovy';

test('upsertDose sorts, replaces same date, immutable', () => {
  const s0 = IO.emptyState();
  let s = IO.upsertDose(s0, W, { date: '2026-10-11', mg: 0.25 });
  s = IO.upsertDose(s, W, { date: '2026-09-27', mg: 0.25 });
  s = IO.upsertDose(s, W, { date: '2026-10-04', mg: 0.25 });
  s = IO.upsertDose(s, W, { date: '2026-10-04', mg: 0.5 });
  assert.deepEqual(s.drugs[W].doses.map(d => d.date), ['2026-09-27', '2026-10-04', '2026-10-11']);
  assert.equal(s.drugs[W].doses[1].mg, 0.5);
  assert.equal(s0.drugs[W].doses.length, 0);
});
test('upsertDose moves with oldDate', () => {
  let s = IO.upsertDose(IO.emptyState(), W, { date: '2026-10-04', mg: 0.25 });
  s = IO.upsertDose(s, W, { date: '2026-10-06', mg: 0.25 }, '2026-10-04');
  assert.deepEqual(s.drugs[W].doses, [{ date: '2026-10-06', mg: 0.25 }]);
});
test('upsertDose rejects off-label mg and bad date', () => {
  assert.throws(() => IO.upsertDose(IO.emptyState(), W, { date: '2026-10-04', mg: 0.75 }), /라벨에 없는 용량/);
  assert.throws(() => IO.upsertDose(IO.emptyState(), W, { date: '2026-02-30', mg: 0.25 }), /날짜/);
});
test('fillStandard: 2026-09-27 Sunday to 11/29 → 10 doses, last 1mg, keeps existing', () => {
  let s = IO.setPlan(IO.emptyState(), W, { start: '2026-09-27', weekday: 0 });
  s = IO.upsertDose(s, W, { date: '2026-10-04', mg: 0.5 });
  s = IO.fillStandard(s, W, '2026-11-29');
  const d = s.drugs[W].doses;
  assert.equal(d.length, 10);
  assert.equal(d.at(-1).mg, 1);
  assert.equal(d.find(x => x.date === '2026-10-04').mg, 0.5);
});
test('fillStandard aligns to weekday after start', () => {
  let s = IO.setPlan(IO.emptyState(), W, { start: '2026-09-25', weekday: 0 });
  s = IO.fillStandard(s, W, '2026-10-05');
  assert.deepEqual(s.drugs[W].doses.map(d => d.date), ['2026-09-27', '2026-10-04']);
});
test('toggleToday twice restores', () => {
  const s0 = IO.upsertDose(IO.emptyState(), W, { date: '2026-11-22', mg: 1 });
  const s1 = IO.toggleToday(s0, W, '2026-11-29');
  assert.deepEqual(s1.drugs[W].doses.at(-1), { date: '2026-11-29', mg: 1 });
  assert.deepEqual(IO.toggleToday(s1, W, '2026-11-29'), s0);
  assert.equal(IO.toggleToday(IO.emptyState(), 'mounjaro', '2026-11-29').drugs.mounjaro.doses[0].mg, 2.5);
});
test('removeDose', () => {
  const s = IO.upsertDose(IO.emptyState(), W, { date: '2026-11-22', mg: 1 });
  assert.equal(IO.removeDose(s, W, '2026-11-22').drugs[W].doses.length, 0);
});
test('weights upsert/remove', () => {
  let s = IO.upsertWeight(IO.emptyState(), { date: '2026-10-02', weight: 91.2, memo: '' });
  s = IO.upsertWeight(s, { date: '2026-10-01', weight: 91.5, memo: 'a' });
  s = IO.upsertWeight(s, { date: '2026-10-02', weight: 91.0, memo: '' });
  assert.deepEqual(s.weights.map(w => [w.date, w.weight]), [['2026-10-01', 91.5], ['2026-10-02', 91]]);
  assert.equal(IO.removeWeight(s, '2026-10-01').weights.length, 1);
});
test('dosesAsDays', () => {
  const C = require('../core.js');
  assert.deepEqual(IO.dosesAsDays({ doses: [{ date: '2026-09-27', mg: 0.25 }] }), [{ day: C.dn('2026-09-27'), mg: 0.25 }]);
});
