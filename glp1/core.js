// 화면과 무관한 계산: 약물 정의, 날짜, 1구획 약동학 농도, 표준 일정, 시뮬레이션, 눈금.
// 근사 모델이며 상대 농도만 다룬다. 시간 단위: 농도식 내부는 시간(h), 외부 인터페이스는 일(day).
(function (root) {
  'use strict';
  const DAY = 86400000;
  const dn = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const isoOf = n => new Date(Math.round(n) * DAY).toISOString().slice(0, 10);

  const DRUGS = {
    wegovy: { key: 'wegovy', name: '위고비', halfLifeH: 168, tmaxH: 56, steps: [0.25, 0.5, 1, 1.7, 2.4] },
    mounjaro: { key: 'mounjaro', name: '마운자로', halfLifeH: 120, tmaxH: 24, steps: [2.5, 5, 7.5, 10, 12.5, 15] },
  };

  const pkCache = {};
  function pk(drug) {
    if (pkCache[drug]) return pkCache[drug];
    const { halfLifeH, tmaxH } = DRUGS[drug];
    const ke = Math.LN2 / halfLifeH;
    const f = k => Math.log(k / ke) / (k - ke) - tmaxH;
    let lo = ke * 1.01, hi = 5;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    return (pkCache[drug] = { ke, ka: (lo + hi) / 2 });
  }

  function concAt(drug, doses, t) {
    const { ke, ka } = pk(drug), k = ka / (ka - ke);
    let s = 0;
    for (const d of doses) {
      const h = (t - d.day) * 24;
      if (h > 0) s += d.mg * k * (Math.exp(-ke * h) - Math.exp(-ka * h));
    }
    return s;
  }
  const ssAvg = (drug, mg) => mg / pk(drug).ke / 168;
  function weekAvg(drug, doses, t) {
    const n = 7 * 96, dt = 7 / n;
    let s = 0;
    for (let i = 0; i < n; i++) s += concAt(drug, doses, t - 7 + (i + 0.5) * dt);
    return s / n;
  }
  const pct = (drug, raw, baseMg) => raw / ssAvg(drug, baseMg) * 100;

  const G1Core = { DRUGS, dn, isoOf, pk, concAt, ssAvg, weekAvg, pct };
  root.G1Core = G1Core;
  if (typeof module !== 'undefined' && module.exports) module.exports = G1Core;
})(typeof self !== 'undefined' ? self : globalThis);
