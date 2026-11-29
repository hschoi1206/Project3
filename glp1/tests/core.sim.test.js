const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const near = (a, b, e = 0.5) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test('resume after 1 missed: trough = concentration from pre-stop doses only', () => {
  const s = C.simulateResume('wegovy', { baseMg: 1, gapWeeks: 1, resumeMg: 1 });
  assert.equal(s.resumeDay, 14);
  near(C.resumeStats('wegovy', s).troughPct, C.pct('wegovy', C.concAt('wegovy', s.doses.filter(d => d.day <= 0), 14), 2.4), 0.01);
});
test('lower resume dose recovers later', () => {
  const r = m => C.resumeStats('wegovy', C.simulateResume('wegovy', { baseMg: 1, gapWeeks: 1, resumeMg: m })).recoveryWeeks;
  assert.ok(r(1) < r(0.5) && r(0.5) < r(0.25), `${r(1)} ${r(0.5)} ${r(0.25)}`);
});
test('re-escalation reaches baseMg', () => {
  const s = C.simulateResume('wegovy', { baseMg: 1, gapWeeks: 2, resumeMg: 0.25 });
  assert.equal(s.doses.at(-1).mg, 1);
  assert.equal(s.doses.find(d => d.day === s.resumeDay + 28).mg, 0.5);
});
test('control doses continue weekly at baseMg', () => {
  const c = C.controlDoses('wegovy', 1);
  assert.ok(c.some(d => d.day === 7) && c.every(d => d.mg === 1));
});
