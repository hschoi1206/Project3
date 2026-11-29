const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

function numericWeekAvg(drug, doses, t) {
  const n = 7 * 96, dt = 7 / n; let s = 0;
  for (let i = 0; i < n; i++) s += C.concAt(drug, doses, t - 7 + (i + 0.5) * dt);
  return s / n;
}
test('weekAvg closed form matches numeric integration', () => {
  const d = [{ day: 0, mg: 1 }, { day: 7, mg: 1 }, { day: 15, mg: 0.5 }];
  for (const t of [3, 7.2, 16, 40]) {
    const a = C.weekAvg('wegovy', d, t), b = numericWeekAvg('wegovy', d, t);
    assert.ok(Math.abs(a - b) / b < 1e-4, `${t}: ${a} vs ${b}`);
  }
});
test('weekAvg is fast for 2 years of doses', () => {
  const d = Array.from({ length: 104 }, (_, i) => ({ day: i * 7, mg: 2.4 }));
  const t0 = Date.now(); for (let i = 0; i < 1000; i++) C.weekAvg('wegovy', d, 700); 
  assert.ok(Date.now() - t0 < 200, `${Date.now() - t0}ms`);
});
test('label-following user on maintenance is at their own week, not beyond', () => {
  for (const wk of [30, 60]) {
    const std = C.standardDoses('wegovy', 0, (wk - 1) * 7);
    const p = C.positionOnStandard('wegovy', std, 0, (wk - 1) * 7 + 0.01);
    assert.ok(p && !p.beyond && p.week === wk, `${wk}: ${JSON.stringify(p)}`);
  }
  const m = C.standardDoses('mounjaro', 0, 70 * 7);
  const pm = C.positionOnStandard('mounjaro', m, 0, 70 * 7 + 0.01);
  assert.ok(!pm.beyond && pm.week === 71, JSON.stringify(pm));
});
test('above maximum maintenance is still beyond', () => {
  const big = Array.from({ length: 60 }, (_, i) => ({ day: i * 7, mg: 2.4 }));
  big.push({ day: 59 * 7 + 3, mg: 2.4 });
  assert.ok(C.positionOnStandard('wegovy', big, 0, 60 * 7 - 1).beyond);
});
test('firstDoseDay aligns start to weekday', () => {
  assert.equal(C.isoOf(C.firstDoseDay('2026-09-28', 0)), '2026-10-04');
  assert.equal(C.isoOf(C.firstDoseDay('2026-09-27', 0)), '2026-09-27');
  assert.equal(C.isoOf(C.firstDoseDay('2026-09-28', null)), '2026-09-28');
});
test('pct ticks stay ≤8 for wide current-dose ranges', () => {
  const t = C.niceTicks(0, 1100, C.PCT_STEPS, C.PCT_MINOR);
  assert.ok((t.max - t.min) / t.step <= 8, JSON.stringify(t));
  assert.ok(t.minor > 0);
});
