const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('steadyLevel: weekly average amount if this dose were continued', () => {
  near(C.steadyLevel('wegovy', 0.25), 0.32); near(C.steadyLevel('wegovy', 0.5), 0.64);
  near(C.steadyLevel('wegovy', 1), 1.28); near(C.steadyLevel('wegovy', 1.7), 2.18); near(C.steadyLevel('wegovy', 2.4), 3.08);
});
test('steadySteps: a step at each dose change, held to the end', () => {
  const doses = [{ day: 0, mg: 0.25 }, { day: 7, mg: 0.25 }, { day: 14, mg: 0.5 }, { day: 21, mg: 0.5 }];
  const s = C.steadySteps('wegovy', doses, 40);
  assert.deepEqual(s.map(p => p.x), [0, 14, 40]);
  near(s[0].y, 0.32); near(s[1].y, 0.64); near(s[2].y, 0.64);
  assert.deepEqual(C.steadySteps('wegovy', [], 40), []);
});
