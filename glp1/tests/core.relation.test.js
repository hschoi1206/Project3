const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

test('weeklyRelation: one point per completed week with weights, mg = weekly average amount', () => {
  const doses = [0, 7, 14, 21].map(d => ({ day: d, mg: 0.25 }));
  const weights = [{ day: 1, weight: 90 }, { day: 3, weight: 89 }, { day: 9, weight: 88.5 }, { day: 20, weight: 88 }];
  const r = C.weeklyRelation('wegovy', doses, weights, 0, 22);
  assert.deepEqual(r.map(p => p.week), [1, 2, 3]);
  assert.equal(r[0].kg, 89.5);
  assert.ok(Math.abs(r[0].mg - C.toMg('wegovy', C.weekAvg('wegovy', doses, 7))) < 1e-9);
  assert.equal(r[2].kg, 88);
});
test('weeklyRelation: weeks without weights are skipped, incomplete week excluded', () => {
  const r = C.weeklyRelation('wegovy', [{ day: 0, mg: 0.25 }], [{ day: 16, weight: 80 }, { day: 20, weight: 79 }], 0, 20);
  assert.deepEqual(r.map(p => p.week), [3].filter(() => false));
  const r2 = C.weeklyRelation('wegovy', [{ day: 0, mg: 0.25 }], [{ day: 16, weight: 80 }], 0, 21);
  assert.deepEqual(r2.map(p => p.week), [3]);
});
