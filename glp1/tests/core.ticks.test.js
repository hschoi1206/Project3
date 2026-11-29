const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const T = (lo, hi) => { const t = C.niceTicks(lo, hi, C.PCT_STEPS, C.PCT_MINOR); return [t.step, t.minor]; };
test('pct ticks per spec', () => {
  assert.deepEqual(T(12, 31), [2.5, 0.5]);
  assert.deepEqual(T(18, 24), [1, 0.2]);
  assert.deepEqual(T(0, 120), [20, 5]);
});
test('niceTicks bounds are step multiples', () => {
  const t = C.niceTicks(12, 31, C.PCT_STEPS, C.PCT_MINOR);
  assert.deepEqual([t.min, t.max], [10, 32.5]);
});
test('kg ticks', () => assert.equal(C.niceTicks(87.8, 88.6, C.KG_STEPS, C.KG_MINOR).step, 0.1));
test('fitRange pads 5%', () => {
  assert.deepEqual(C.fitRange([10, 30]), [9, 31]);
  assert.deepEqual(C.fitRange([5]), [4, 6]);
});
test('dayTicks', () => {
  assert.deepEqual(C.dayTicks(140), { step: 28, minor: 7 });
  assert.deepEqual(C.dayTicks(30), { step: 7, minor: 1 });
  assert.deepEqual(C.dayTicks(7), { step: 1, minor: null });
});
