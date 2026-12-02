const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const W = 'wegovy';

test('expandTaper: stages become dose days; last stage continues until horizon', () => {
  const d = C.expandTaper([{ mg: 1, interval: 10, count: 2 }, { mg: 0.5, interval: 10 }], 100, 160);
  assert.deepEqual(d, [{ day: 100, mg: 1 }, { day: 110, mg: 1 }, { day: 120, mg: 0.5 }, { day: 130, mg: 0.5 }, { day: 140, mg: 0.5 }, { day: 150, mg: 0.5 }, { day: 160, mg: 0.5 }]);
});
test('expandTaper: a stage interval shorter than 1 day or count < 1 is rejected', () => {
  assert.throws(() => C.expandTaper([{ mg: 1, interval: 0 }], 0, 10));
  assert.throws(() => C.expandTaper([{ mg: 1, interval: 7, count: 0 }, { mg: 1, interval: 7 }], 0, 10));
});
test('cycleLevels: steady weekly average, trough, peak for a dose and interval', () => {
  const q7 = C.cycleLevels(W, 1, 7), q10 = C.cycleLevels(W, 1, 10), q14 = C.cycleLevels(W, 1, 14), h7 = C.cycleLevels(W, 0.5, 7);
  near(q7.avg, 1.28); near(q7.trough, 0.97); near(q7.peak, 1.51);
  near(q10.avg, 0.90); near(q10.trough, 0.58); near(q10.peak, 1.17);
  near(q14.avg, 0.64); near(q14.trough, 0.32); near(q14.peak, 0.97);
  near(h7.avg, 0.64); near(h7.trough, 0.49);
});
test('taperResult: final level vs current, reach time from the switch', () => {
  const hist = []; for (let t = -700; t <= 0; t += 7) hist.push({ day: t, mg: 1 });
  const r = C.taperResult(W, hist, [{ mg: 1, interval: 10 }], 7, 1);
  near(r.final.avg, 0.90); assert.equal(r.pctOfCurrent, 70);
  assert.ok(r.reachWeeks > 2 && r.reachWeeks < 4, String(r.reachWeeks));
  assert.deepEqual(r.doses.slice(0, 3).map(d => d.day), [7, 17, 27]);
});
