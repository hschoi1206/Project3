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

  const stepsOf = drug => DRUGS[drug].steps;
  const stdMgAt = (drug, i) => { const st = stepsOf(drug); return st[Math.min(Math.floor(i / 4), st.length - 1)]; };
  function standardDoses(drug, startDay, untilDay) {
    const out = [];
    for (let i = 0, d = startDay; d <= untilDay; i++, d += 7) out.push({ day: d, mg: stdMgAt(drug, i) });
    return out;
  }
  const byDay = doses => [...doses].sort((a, b) => a.day - b.day);

  // 내 최근 7일 평균과 같거나 큰 값이 되는 표준 경로의 첫 시점
  function positionOnStandard(drug, doses, startDay, today) {
    if (!doses.length) return null;
    const mine = weekAvg(drug, doses, today);
    if (!(mine > 0)) return null;
    const end = startDay + stepsOf(drug).length * 28 + 56;
    const std = standardDoses(drug, startDay, end);
    const wk = day => Math.floor((day - startDay) / 7) + 1;
    for (let t = startDay + 0.25; t <= end; t += 0.25) {
      if (weekAvg(drug, std, t) >= mine) return { day: t, week: wk(t) };
    }
    return { day: end, week: wk(end), beyond: true };
  }

  // 연속 투약 간격이 11일 이상이면 이전 투약 +7, +14 … (다음 투약 3일 전까지) 자리를 누락으로 본다
  function missedSlots(doses) {
    const s = byDay(doses), out = [];
    for (let i = 1; i < s.length; i++) {
      const prev = s[i - 1].day, next = s[i].day;
      if (next - prev < 11) continue;
      for (let d = prev + 7; d < next - 3; d += 7) out.push(d);
    }
    return out;
  }
  // 마지막 투약 + 7k 중 오늘 이후(오늘 포함) 첫 날. 단 마지막 투약 당일은 제외
  function nextDoseDay(doses, today) {
    if (!doses.length) return null;
    const last = Math.max(...doses.map(d => d.day));
    let d = last + 7;
    while (d < today) d += 7;
    return d;
  }

  const G1Core = { DRUGS, dn, isoOf, pk, concAt, ssAvg, weekAvg, pct,
    stdMgAt, standardDoses, positionOnStandard, missedSlots, nextDoseDay };
  root.G1Core = G1Core;
  if (typeof module !== 'undefined' && module.exports) module.exports = G1Core;
})(typeof self !== 'undefined' ? self : globalThis);
