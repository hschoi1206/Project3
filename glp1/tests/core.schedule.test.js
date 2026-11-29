const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('stdMgAt wegovy/mounjaro', () => {
  assert.equal(C.stdMgAt('wegovy', 0), 0.25);
  assert.equal(C.stdMgAt('wegovy', 8), 1);
  assert.equal(C.stdMgAt('wegovy', 40), 2.4);
  assert.equal(C.stdMgAt('mounjaro', 20), 15);
});
test('standardDoses weekly', () => {
  const d = C.standardDoses('wegovy', 0, 63);
  assert.equal(d.length, 10);
  assert.deepEqual(d[9], { day: 63, mg: 1 });
});
test('position: following standard = same day', () => {
  const s = C.standardDoses('wegovy', 0, 63);
  const p = C.positionOnStandard('wegovy', s, 0, 63.01);
  assert.ok(Math.abs(p.day - 63) <= 1, String(p.day));
});
test('position: 0.5mg held, 1 missed (mockup) ≈ week 6', () => {
  const mine = [0, 7, 14, 21, 28, 35, 49, 56, 63].map((d, i) => ({ day: d, mg: i < 4 ? 0.25 : 0.5 }));
  assert.equal(C.positionOnStandard('wegovy', mine, 0, 63.01).week, 6);
});
test('position: no doses → null', () => assert.equal(C.positionOnStandard('wegovy', [], 0, 10), null));
test('position: above standard max → beyond', () => {
  const big = Array.from({ length: 60 }, (_, i) => ({ day: i * 7, mg: 2.4 }));
  const p = C.positionOnStandard('wegovy', big, 0, 60 * 7 - 3);
  assert.ok(p && (p.beyond || p.week >= 17));
});
test('missedSlots', () => {
  assert.deepEqual(C.missedSlots([{ day: 35 }, { day: 49 }]), [42]);
  assert.deepEqual(C.missedSlots([{ day: 0 }, { day: 10 }]), []);
  assert.deepEqual(C.missedSlots([{ day: 0 }, { day: 28 }]), [7, 14, 21]);
  assert.deepEqual(C.missedSlots([{ day: 49 }, { day: 35 }]), [42]);
});
test('nextDoseDay', () => {
  assert.equal(C.nextDoseDay([{ day: 63 }], 63), 70);
  assert.equal(C.nextDoseDay([{ day: 49 }], 63), 63);
  assert.equal(C.nextDoseDay([{ day: 49 }], 64), 70);
  assert.equal(C.nextDoseDay([], 63), null);
});
