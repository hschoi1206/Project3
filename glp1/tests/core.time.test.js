const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('timeFrac: HH:MM → fraction of day, missing → 0', () => {
  assert.equal(C.timeFrac('21:00'), 0.875);
  assert.equal(C.timeFrac('00:00'), 0);
  assert.ok(Math.abs(C.timeFrac('21:07') - 1267 / 1440) < 1e-12);
  assert.equal(C.timeFrac(undefined), 0);
});
test('isoOf: evening fraction stays on the same date', () => {
  const d = C.dn('2026-12-20');
  assert.equal(C.isoOf(d + 0.875), '2026-12-20');
  assert.equal(C.isoOf(d + 0.999), '2026-12-20');
  assert.equal(C.isoOf(d), '2026-12-20');
});
test('nextDoseDay: calendar date even when last dose was in the evening', () => {
  assert.equal(C.nextDoseDay([{ day: 63.875 }], 64), 70.0);
  assert.equal(C.nextDoseDay([{ day: 49.9 }], 63), 63);
});
test('missedSlots: uses calendar days (evening dose does not shift the gap)', () => {
  // 0일 21:36 투약 → 11일 00:00 투약: 달력상 11일 간격이므로 7일 자리는 누락
  assert.deepEqual(C.missedSlots([{ day: 0.9 }, { day: 11 }]), [7]);
  assert.deepEqual(C.missedSlots([{ day: 0.9 }, { day: 14.2 }]), [7]);
});
test('dayTicks: 3 days or less → 6-hour major, 1-hour minor', () => {
  assert.deepEqual(C.dayTicks(3), { step: 0.25, minor: 1 / 24 });
  assert.deepEqual(C.dayTicks(1), { step: 0.25, minor: 1 / 24 });
  assert.deepEqual(C.dayTicks(7), { step: 1, minor: null });
});
test('sampleTimes: hourly for 3 days after each dose, includes dose instant, sorted unique', () => {
  const ts = C.sampleTimes([{ day: 10.875 }], 10, 20);
  assert.ok(ts.includes(10.875), 'dose instant');
  assert.equal(ts[0], 10);
  assert.equal(ts.at(-1), 20);
  for (let i = 1; i < ts.length; i++) assert.ok(ts[i] > ts[i - 1], 'strictly increasing');
  const near = ts.filter(t => t > 10.875 && t <= 11.875);
  assert.ok(near.length >= 24, `hourly after dose (${near.length})`);
  const far = ts.filter(t => t > 15 && t < 19);
  assert.ok(far.length <= 17, `6-hour grid far from dose (${far.length})`);
});
test('evening dose: curve stays flat before injection time on that day', () => {
  const d = C.dn('2026-12-20');
  const dose = [{ day: d + 0.875, mg: 1 }];
  assert.equal(C.concAt('mounjaro', dose, d + 0.8), 0);
  assert.ok(C.concAt('mounjaro', dose, d + 0.9) > 0);
});
