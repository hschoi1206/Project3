// 화면과 무관한 계산: 약물 정의, 날짜, 1구획 약동학 농도, 표준 일정, 시뮬레이션, 눈금.
// 근사 모델이며 상대 농도만 다룬다. 시간 단위: 농도식 내부는 시간(h), 외부 인터페이스는 일(day).
(function (root) {
  'use strict';
  const DAY = 86400000;
  const dn = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  // 소수 일(시각 포함)도 그날 날짜로 (내림). 부동소수 오차 대비 1e-9
  const isoOf = n => new Date(Math.floor(n + 1e-9) * DAY).toISOString().slice(0, 10);
  const calDay = n => Math.floor(n + 1e-9);
  // 'HH:MM' → 하루 중 비율. 없으면 0 (00:00)
  const timeFrac = t => { if (!t) return 0; const [h, m] = t.split(':').map(Number); return (h * 60 + m) / 1440; };

  const DRUGS = {
    wegovy: { key: 'wegovy', name: '위고비', halfLifeH: 168, tmaxH: 56, F: 0.89, steps: [0.25, 0.5, 1, 1.7, 2.4] },
    mounjaro: { key: 'mounjaro', name: '마운자로', halfLifeH: 120, tmaxH: 24, F: 0.8, steps: [2.5, 5, 7.5, 10, 12.5, 15] },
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
  // 구간 [t−days, t)의 평균 농도. 투여별 농도식을 닫힌 형태로 적분 (O(투여 수))
  function windowAvg(drug, doses, t, days) {
    const { ke, ka } = pk(drug), k = ka / (ka - ke), W = days * 24;
    let s = 0;
    for (const d of doses) {
      const b = (t - d.day) * 24;
      if (b <= 0) continue;
      const a = Math.max(0, b - W);
      s += d.mg * k * ((Math.exp(-ke * a) - Math.exp(-ke * b)) / ke - (Math.exp(-ka * a) - Math.exp(-ka * b)) / ka);
    }
    return s / W;
  }
  const weekAvg = (drug, doses, t) => windowAvg(drug, doses, t, 7);
  // 체내 잔존량(mg) = 모델값 × 피하 흡수율 F
  const toMg = (drug, raw) => raw * DRUGS[drug].F;
  const pct = (drug, raw, baseMg) => raw / ssAvg(drug, baseMg) * 100;

  const stepsOf = drug => DRUGS[drug].steps;
  const stdMgAt = (drug, i) => { const st = stepsOf(drug); return st[Math.min(Math.floor(i / 4), st.length - 1)]; };
  function standardDoses(drug, startDay, untilDay) {
    const out = [];
    for (let i = 0, d = startDay; d <= untilDay; i++, d += 7) out.push({ day: d, mg: stdMgAt(drug, i) });
    return out;
  }
  const byDay = doses => [...doses].sort((a, b) => a.day - b.day);

  // 내 최근 7일 평균의 표준 경로상 위치. 같은 날 표준값과 ±0.5% 이내면 오늘 그 자리(유지 단계 포함),
  // 아니면 내 값 이상이 되는 표준 경로의 첫 시점. 끝까지 없으면 beyond(최대 유지용량 이상)
  function positionOnStandard(drug, doses, startDay, today) {
    if (!doses.length) return null;
    const mine = weekAvg(drug, doses, today);
    if (!(mine > 0)) return null;
    const end = Math.max(startDay + stepsOf(drug).length * 28 + 56, today);
    const std = standardDoses(drug, startDay, end);
    const wk = day => Math.floor((day - startDay) / 7) + 1;
    if (today >= startDay && Math.abs(weekAvg(drug, std, today) - mine) <= 0.005 * mine) return { day: today, week: wk(today) };
    for (let t = startDay + 0.25; t <= end; t += 0.25) {
      if (weekAvg(drug, std, t) >= mine) return { day: t, week: wk(t) };
    }
    return { day: end, week: wk(end), beyond: true };
  }
  // 시작일 당일 또는 그 이후 첫 투약 요일 (요일 미지정이면 시작일)
  function firstDoseDay(startIso, weekday) {
    let d = dn(startIso);
    if (weekday != null) while (new Date(d * DAY).getUTCDay() !== weekday) d++;
    return d;
  }

  // 연속 투약 간격이 11일 이상이면 이전 투약 +7, +14 … (다음 투약 3일 전까지) 자리를 누락으로 본다
  // 달력 기준(정수 일)으로 판단: 투약 시각은 무시
  function missedSlots(doses) {
    const s = byDay(doses).map(d => ({ day: calDay(d.day) })), out = [];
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
    const last = calDay(Math.max(...doses.map(d => d.day)));
    let d = last + 7;
    while (d < today) d += 7;
    return d;
  }

  /* ===== 단약·재개 시뮬레이션 =====
   * 기준 용량으로 정상상태(70주) → day 0 마지막 투약 → gapWeeks회 누락 → resumeDay 재개.
   * 재개 용량으로 4주, 이후 4주마다 한 단계씩 올려 기준 용량 도달 후 유지. */
  const SIM_WEEKS_AFTER = 16;
  function simulateResume(drug, { baseMg, gapWeeks, resumeMg }) {
    const st = stepsOf(drug), doses = [];
    for (let d = -70 * 7; d <= 0; d += 7) doses.push({ day: d, mg: baseMg });
    const resumeDay = 7 * (gapWeeks + 1);
    const baseIdx = st.indexOf(baseMg);
    let idx = st.indexOf(resumeMg);
    for (let w = 0, d = resumeDay; d <= resumeDay + 7 * SIM_WEEKS_AFTER; w++, d += 7) {
      if (w > 0 && w % 4 === 0 && idx < baseIdx) idx++;
      doses.push({ day: d, mg: st[idx] });
    }
    return { doses, lastDay: 0, resumeDay, baseline: weekAvg(drug, doses, 0.001) };
  }
  function controlDoses(drug, baseMg) {
    const out = [];
    for (let d = -70 * 7; d <= 7 * (6 + SIM_WEEKS_AFTER); d += 7) out.push({ day: d, mg: baseMg });
    return out;
  }
  function resumeStats(drug, sim) {
    const maxMg = stepsOf(drug).at(-1), { doses, resumeDay, baseline } = sim;
    const troughPct = pct(drug, concAt(drug, doses, resumeDay), maxMg);
    let peak = 0;
    for (let t = resumeDay + 0.05; t <= resumeDay + 7; t += 0.05) peak = Math.max(peak, concAt(drug, doses, t));
    let recoveryWeeks = null;
    for (let t = resumeDay + 0.25; t <= resumeDay + 7 * SIM_WEEKS_AFTER; t += 0.25) {
      if (weekAvg(drug, doses, t) >= 0.95 * baseline) { recoveryWeeks = Math.round((t - resumeDay) / 7 * 10) / 10; break; }
    }
    return { troughPct, firstPeakPct: pct(drug, peak, maxMg), recoveryWeeks };
  }

  /* ===== 눈금 ===== */
  const PCT_STEPS = [1, 2.5, 5, 10, 20, 50, 100, 200], PCT_MINOR = { 1: 0.2, 2.5: 0.5, 5: 1, 10: 2, 20: 5, 50: 10, 100: 20, 200: 50 };
  const KG_STEPS = [0.1, 0.2, 0.5, 1, 2, 5], KG_MINOR = { 0.1: 0.02, 0.2: 0.05, 0.5: 0.1, 1: 0.2, 2: 0.5, 5: 1 };
  const MG_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5], MG_MINOR = { 0.01: 0.002, 0.02: 0.005, 0.05: 0.01, 0.1: 0.02, 0.2: 0.05, 0.5: 0.1, 1: 0.2, 2: 0.5, 5: 1 };
  const EPS = 1e-9;
  // (hi−lo)/간격이 8 이하가 되는 가장 작은 간격 (spec 예시 12–31% → 2.5%)
  function niceTicks(lo, hi, steps, minorMap) {
    let step = steps.at(-1);
    for (const s of steps) if (Math.ceil((hi - lo) / s - EPS) <= 8) { step = s; break; }
    const r = v => Math.round(v * 1e6) / 1e6;
    return { min: r(Math.floor(lo / step + EPS) * step), max: r(Math.ceil(hi / step - EPS) * step), step, minor: minorMap[step] };
  }
  function fitRange(values, padRatio = 0.05) {
    const v = values.filter(Number.isFinite);
    if (!v.length) return [0, 1];
    const lo = Math.min(...v), hi = Math.max(...v);
    if (hi - lo < EPS) return [lo - 1, hi + 1];
    const p = (hi - lo) * padRatio;
    return [lo - p, hi + p];
  }
  const dayTicks = span => (span > 84 ? { step: 28, minor: 7 } : span > 14 ? { step: 7, minor: 1 } : span > 3 ? { step: 1, minor: null } : { step: 0.25, minor: 1 / 24 });

  // 곡선 샘플 시점: 기본 6시간 격자 + 각 투약 후 3일은 1시간 간격 + 투약 시점 자체 (오름차순, 중복 제거)
  function sampleTimes(doses, from, to) {
    const ts = [];
    for (let t = from; t <= to + 1e-9; t += 0.25) ts.push(t);
    for (const d of doses) {
      if (d.day > to || d.day + 3 < from) continue;
      for (let h = 0; h <= 72; h++) { const t = d.day + h / 24; if (t >= from && t <= to) ts.push(t); }
    }
    ts.push(to);
    ts.sort((a, b) => a - b);
    return ts.filter((t, i) => i === 0 || t - ts[i - 1] > 1e-6);
  }

  // 관계도용 주별 점: 시작일부터 완료된 주마다 (그 주 평균 잔존량 mg, 그 주 평균 체중). 체중 없는 주는 제외
  function weeklyRelation(drug, doses, weights, startDay, today) {
    const out = [];
    for (let w = 1, t = startDay + 7; t <= today; w++, t += 7) {
      const ws = weights.filter(p => p.day >= t - 7 && p.day < t && p.weight != null);
      if (!ws.length) continue;
      out.push({ week: w, day: t, mg: toMg(drug, weekAvg(drug, doses, t)), kg: Math.round(ws.reduce((a, b) => a + b.weight, 0) / ws.length * 100) / 100 });
    }
    return out;
  }

  /* ===== 감량(테이퍼링) =====
   * 단계 = { mg, interval(일), count }. 마지막 단계는 count 없이 horizon까지 계속 */
  function expandTaper(stages, firstDay, horizon) {
    const out = [];
    let day = firstDay;
    stages.forEach((st, i) => {
      const last = i === stages.length - 1;
      if (!(st.interval >= 1)) throw new Error('간격은 1일 이상');
      if (!last && !(st.count >= 1)) throw new Error('횟수는 1회 이상');
      for (let n = 0; last ? day <= horizon : n < st.count; n++, day += st.interval) out.push({ day, mg: st.mg });
    });
    return out;
  }
  // 한 용량을 일정 간격으로 계속 맞았을 때의 안정 상태: 주평균·투약 직전 최저·최고 (mg, 흡수율 반영)
  function cycleLevels(drug, mg, interval) {
    const { ke, ka } = pk(drug), k = ka / (ka - ke), tau = interval * 24;
    const c = h => mg * k * (Math.exp(-ke * h) / (1 - Math.exp(-ke * tau)) - Math.exp(-ka * h) / (1 - Math.exp(-ka * tau)));
    let peak = 0;
    for (let h = 0.5; h <= tau; h += 0.5) peak = Math.max(peak, c(h));
    return { avg: toMg(drug, mg / (ke * tau)), trough: toMg(drug, c(tau)), peak: toMg(drug, peak) };
  }
  // 오늘까지 기록(hist) 뒤에 감량 계획을 이어 붙인 결과. 도달 = 마지막 단계 간격만큼의 평균이 최종 수준 ±5% 안에 든 시점
  function taperResult(drug, hist, stages, firstDay, currentMg) {
    const finite = stages.slice(0, -1).reduce((a, st) => a + st.interval * st.count, 0);
    const horizon = firstDay + finite + 7 * 20;
    const doses = expandTaper(stages, firstDay, horizon);
    const lastSt = stages.at(-1), final = cycleLevels(drug, lastSt.mg, lastSt.interval);
    const current = cycleLevels(drug, currentMg, 7);
    const all = hist.filter(d => d.day < firstDay).concat(doses);
    let reachWeeks = null;
    for (let t = firstDay + 0.5; t <= horizon; t += 0.5) {
      if (Math.abs(toMg(drug, windowAvg(drug, all, t, lastSt.interval)) - final.avg) <= 0.05 * final.avg) { reachWeeks = Math.round((t - firstDay) / 7 * 10) / 10; break; }
    }
    return { doses, all, final, current, pctOfCurrent: Math.round(final.avg / current.avg * 100), reachWeeks, horizon, finiteEnd: firstDay + finite };
  }

  const G1Core = { timeFrac, calDay, sampleTimes, windowAvg, expandTaper, cycleLevels, taperResult, weeklyRelation, DRUGS, dn, isoOf, pk, concAt, ssAvg, weekAvg, pct, toMg, MG_STEPS, MG_MINOR,
    stdMgAt, standardDoses, positionOnStandard, firstDoseDay, missedSlots, nextDoseDay,
    simulateResume, controlDoses, resumeStats, PCT_STEPS, PCT_MINOR, KG_STEPS, KG_MINOR, niceTicks, fitRange, dayTicks };
  root.G1Core = G1Core;
  if (typeof module !== 'undefined' && module.exports) module.exports = G1Core;
})(typeof self !== 'undefined' ? self : globalThis);
