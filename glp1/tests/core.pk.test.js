const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const near = (a, b, e = 0.5) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const W = 'wegovy';
const start = C.dn('2026-09-27');
const stdMg = i => (i < 4 ? 0.25 : i < 8 ? 0.5 : 1);
const doses = n => Array.from({ length: n }, (_, i) => ({ day: start + i * 7, mg: stdMg(i) }));

test('dn/isoOf round trip, Sunday', () => {
  assert.equal(C.isoOf(C.dn('2026-11-29')), '2026-11-29');
  assert.equal(C.dn('2026-11-29') - start, 63);
});
test('ka solved from Tmax', () => {
  near(C.pk(W).ka, 0.0479, 0.0005);
  near(C.pk('mounjaro').ka, 0.1380, 0.0005);
});
test('ssAvg 1.0mg', () => near(C.ssAvg(W, 1), 1.443, 0.002));
test('pre-dose 10 (11/29)', () => near(C.pct(W, C.concAt(W, doses(9), start + 63), 1), 56.2));
test('pre-dose 9 / peak after', () => {
  near(C.pct(W, C.concAt(W, doses(8), start + 56), 1), 36.7);
  let pk = 0;
  for (let t = 56; t < 63; t += 0.01) pk = Math.max(pk, C.concAt(W, doses(9), start + t));
  near(C.pct(W, pk, 1), 84.7);
});
test('skip 1/2/3 weeks before resume', () =>
  [28.1, 14.1, 7.0].forEach((v, k) => near(C.pct(W, C.concAt(W, doses(9), start + 63 + 7 * (k + 1)), 1), v)));
test('steady state 1.0mg trough/peak', () => {
  const ss = Array.from({ length: 60 }, (_, i) => ({ day: i * 7, mg: 1 }));
  let lo = Infinity, hi = 0;
  for (let t = 59 * 7; t < 60 * 7; t += 0.01) { const v = C.concAt(W, ss, t); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  near(C.pct(W, lo, 1), 75.8);
  near(C.pct(W, hi, 1), 117.5);
});
test('week avg after 11/29 dose vs 2.4mg', () => near(C.pct(W, C.weekAvg(W, doses(10), start + 70), 2.4), 35.8));
test('dose at or after t contributes nothing', () => assert.equal(C.concAt(W, [{ day: 5, mg: 1 }], 5), 0));
