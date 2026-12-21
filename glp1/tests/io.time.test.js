const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const IO = require('../io.js');
const W = 'wegovy';

test('normalizeState keeps valid time, drops invalid, old records unchanged', () => {
  const s = IO.normalizeState({ drugs: { wegovy: { doses: [
    { date: '2026-12-06', mg: 1 },
    { date: '2026-12-13', mg: 1, time: '21:07' },
    { date: '2026-12-20', mg: 1, time: '25:00' },
    { date: '2026-12-27', mg: 1, time: '9:5' },
  ] } } });
  assert.deepEqual(s.drugs[W].doses, [
    { date: '2026-12-06', mg: 1 },
    { date: '2026-12-13', mg: 1, time: '21:07' },
    { date: '2026-12-20', mg: 1 },
    { date: '2026-12-27', mg: 1 },
  ]);
});
test('backup round trip keeps time', () => {
  const s = IO.upsertDose(IO.emptyState(), W, { date: '2026-12-13', mg: 1, time: '08:30' });
  assert.deepEqual(IO.fromBackup(IO.toBackup(s)).drugs[W].doses, [{ date: '2026-12-13', mg: 1, time: '08:30' }]);
});
test('upsertDose: time set, changed, cleared; bad time rejected', () => {
  let s = IO.upsertDose(IO.emptyState(), W, { date: '2026-12-13', mg: 1, time: '21:00' });
  s = IO.upsertDose(s, W, { date: '2026-12-13', mg: 1, time: '07:15' });
  assert.deepEqual(s.drugs[W].doses, [{ date: '2026-12-13', mg: 1, time: '07:15' }]);
  s = IO.upsertDose(s, W, { date: '2026-12-13', mg: 1, time: '' });
  assert.deepEqual(s.drugs[W].doses, [{ date: '2026-12-13', mg: 1 }]);
  assert.throws(() => IO.upsertDose(s, W, { date: '2026-12-13', mg: 1, time: '24:00' }), /시각/);
});
test('toggleToday records the given time, second press cancels', () => {
  const s0 = IO.upsertDose(IO.emptyState(), W, { date: '2026-12-13', mg: 1, time: '21:00' });
  const s1 = IO.toggleToday(s0, W, '2026-12-20', '21:07');
  assert.deepEqual(s1.drugs[W].doses.at(-1), { date: '2026-12-20', mg: 1, time: '21:07' });
  assert.deepEqual(IO.toggleToday(s1, W, '2026-12-20', '21:30'), s0);
});
test('applyTimeToMissing fills only records without time', () => {
  let s = IO.upsertDose(IO.emptyState(), W, { date: '2026-12-06', mg: 1 });
  s = IO.upsertDose(s, W, { date: '2026-12-13', mg: 1, time: '08:00' });
  s = IO.applyTimeToMissing(s, W, '21:00');
  assert.deepEqual(s.drugs[W].doses.map(d => d.time), ['21:00', '08:00']);
  assert.throws(() => IO.applyTimeToMissing(s, W, ''), /시각/);
});
test('dosesAsDays adds time fraction; missing time = 00:00', () => {
  const d = C.dn('2026-12-13');
  assert.deepEqual(IO.dosesAsDays({ doses: [{ date: '2026-12-13', mg: 1, time: '21:00' }, { date: '2026-12-20', mg: 1 }] }),
    [{ day: d + 0.875, mg: 1 }, { day: d + 7, mg: 1 }]);
});
test('weight CSV export tags dose time and import strips it', () => {
  const csv = IO.exportP1Csv([], W, [{ date: '2026-12-13', mg: 1, time: '21:07' }, { date: '2026-12-20', mg: 1 }]);
  assert.ok(csv.includes('💉위고비 1mg 21:07'));
  assert.ok(csv.includes('2026-12-20,,,💉위고비 1mg\r\n'));
  assert.equal(IO.stripDoseTag('공복 | 💉위고비 1mg 21:07'), '공복');
});
