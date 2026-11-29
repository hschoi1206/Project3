const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const near = (a, b, e) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('bioavailability per drug', () => {
  assert.equal(C.DRUGS.wegovy.F, 0.89);
  assert.equal(C.DRUGS.mounjaro.F, 0.8);
});
test('steady-state average amount in body (mg)', () => {
  near(C.toMg('wegovy', C.ssAvg('wegovy', 2.4)), 3.08, 0.01);
  near(C.toMg('mounjaro', C.ssAvg('mounjaro', 15)), 12.37, 0.02);
});
test('mg ticks: ≤8 intervals, refine when zoomed', () => {
  const wide = C.niceTicks(0, 3.6, C.MG_STEPS, C.MG_MINOR), narrow = C.niceTicks(0.9, 1.3, C.MG_STEPS, C.MG_MINOR);
  assert.equal(wide.step, 0.5); assert.equal(wide.minor, 0.1);
  assert.equal(narrow.step, 0.05); assert.equal(narrow.minor, 0.01);
  assert.equal(C.niceTicks(0, 16, C.MG_STEPS, C.MG_MINOR).step, 2);
});
