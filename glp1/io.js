// 저장 상태, 체중 CSV 불러오기·내보내기, 투약 메모 태그, 백업.
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.G1Core;
  const KEY = 'glp1Sim.v1';
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const validIso = s => typeof s === 'string' && ISO.test(s) && C.isoOf(C.dn(s)) === s;
  const validTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  // 투약 1건: { date, mg, time? } (time은 기기 현지 시각 HH:MM, 없으면 00:00으로 계산)
  const doseRec = (date, mg, time) => (validTime(time) ? { date, mg, time } : { date, mg });

  const emptyPlan = () => ({ start: null, weekday: null, doses: [] });
  const emptyState = () => ({ v: 1, drug: 'wegovy', unit: 'max', drugs: { wegovy: emptyPlan(), mounjaro: emptyPlan() }, weights: [] });

  /* ===== 투약 메모 태그 ===== */
  const DOSE_TAG = '💉';
  const doseTag = (drug, mg, time) => `${DOSE_TAG}${C.DRUGS[drug].name} ${mg}mg${time ? ' ' + time : ''}`;
  function stripDoseTag(memo) {
    const m = String(memo || '');
    if (m.startsWith(DOSE_TAG)) return '';
    const i = m.indexOf(` | ${DOSE_TAG}`);
    return i >= 0 ? m.slice(0, i) : m;
  }

  /* ===== 체중 CSV (date,weight_kg,waist_cm,memo) ===== */
  const CSV_HEAD = ['date', 'weight_kg', 'waist_cm', 'memo'];
  const csvCell = v => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  function csvRows(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  // '' → null, 범위 밖·숫자 아님 → undefined(행 건너뜀)
  function parseNum(s, lo, hi) {
    const t = String(s ?? '').trim();
    if (!t) return null;
    const v = Number(t);
    return Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : undefined;
  }
  // 파일 바이트 → 문자열. UTF-8이 아니면 한국어 엑셀 기본 CSV(CP949/EUC-KR)로 읽는다
  function decodeText(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { return new TextDecoder('euc-kr').decode(bytes); }
  }
  function parseP1Csv(text) {
    const rows = csvRows(String(text).replace(/^﻿/, ''));
    if (!rows.length || rows[0].map(h => h.trim()).join(',') !== CSV_HEAD.join(',')) throw new Error('체중 기록 CSV 형식이 아닙니다');
    const byDate = new Map(); let skipped = 0;
    for (const r of rows.slice(1)) {
      if (r.every(c => !c.trim())) continue;
      const date = (r[0] || '').trim(), weight = parseNum(r[1], 20, 400), waist = parseNum(r[2], 30, 250), memo = stripDoseTag((r[3] || '').trim());
      if (!validIso(date) || weight === undefined || waist === undefined || (weight == null && waist == null && !memo)) { skipped++; continue; }
      byDate.set(date, { date, weight, waist, memo });
    }
    return { records: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)), skipped };
  }
  function importWeights(existing, text, startIso) {
    const { records, skipped } = parseP1Csv(text);
    const m = new Map(existing.map(r => [r.date, { ...r }]));
    let added = 0, excludedBefore = 0;
    for (const r of records) {
      if (startIso && r.date < startIso) { excludedBefore++; continue; }
      const cur = m.get(r.date);
      if (!cur) { m.set(r.date, { ...r }); added++; continue; }
      if (r.weight != null) cur.weight = r.weight;
      if (r.waist != null) cur.waist = r.waist;
      if (r.memo) cur.memo = r.memo;
    }
    return { weights: [...m.values()].sort((a, b) => a.date.localeCompare(b.date)), added, excludedBefore, skipped };
  }
  function exportP1Csv(weights, drug, doses) {
    const m = new Map(weights.map(w => [w.date, { ...w }]));
    for (const d of doses) {
      const w = m.get(d.date) || { date: d.date, weight: null, waist: null, memo: '' };
      const tag = doseTag(drug, d.mg, d.time);
      w.memo = w.memo ? `${w.memo} | ${tag}` : tag;
      m.set(d.date, w);
    }
    const rows = [...m.values()].sort((a, b) => a.date.localeCompare(b.date))
      .map(r => [r.date, r.weight != null ? r.weight.toFixed(1) : '', r.waist != null ? r.waist.toFixed(1) : '', csvCell(r.memo || '')].join(','));
    return '﻿' + [CSV_HEAD.join(','), ...rows].join('\r\n') + '\r\n';
  }

  /* ===== 상태 정규화·백업·저장 ===== */
  function normPlan(drug, p) {
    const steps = C.DRUGS[drug].steps, out = emptyPlan();
    if (!p || typeof p !== 'object') return out;
    if (validIso(p.start)) out.start = p.start;
    if (Number.isInteger(p.weekday) && p.weekday >= 0 && p.weekday <= 6) out.weekday = p.weekday;
    const m = new Map();
    for (const d of Array.isArray(p.doses) ? p.doses : []) if (d && validIso(d.date) && steps.includes(d.mg)) m.set(d.date, doseRec(d.date, d.mg, d.time));
    out.doses = [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
    return out;
  }
  function normalizeState(raw) {
    const s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    if (raw.drug in C.DRUGS) s.drug = raw.drug;
    if (raw.unit === 'current') s.unit = 'current';
    for (const k of Object.keys(C.DRUGS)) s.drugs[k] = normPlan(k, raw.drugs && raw.drugs[k]);
    const m = new Map();
    for (const w of Array.isArray(raw.weights) ? raw.weights : []) {
      if (!w || !validIso(w.date)) continue;
      const inR = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : null);
      const weight = inR(w.weight, 20, 400), waist = inR(w.waist, 30, 250), memo = typeof w.memo === 'string' ? w.memo : '';
      if (weight == null && waist == null && !memo) continue;
      m.set(w.date, { date: w.date, weight, waist, memo });
    }
    s.weights = [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
    return s;
  }
  const toBackup = state => JSON.stringify({ app: 'glp1Sim', v: 1, state });
  function fromBackup(text) {
    let o;
    try { o = JSON.parse(text); } catch { o = null; }
    if (!o || o.app !== 'glp1Sim' || !o.state || typeof o.state !== 'object') throw new Error('이 앱의 백업 파일이 아닙니다');
    return normalizeState(o.state);
  }
  function loadState(storage) {
    try { const t = storage.getItem(KEY); return t ? normalizeState(JSON.parse(t)) : emptyState(); } catch { return emptyState(); }
  }
  const saveState = (storage, state) => storage.setItem(KEY, JSON.stringify(state));

  /* ===== 기록 조작 (모두 새 상태 반환) ===== */
  const clone = s => JSON.parse(JSON.stringify(s));
  const sortDoses = a => a.sort((x, y) => x.date.localeCompare(y.date));
  function setPlan(state, drug, { start, weekday }) {
    const s = clone(state);
    s.drugs[drug].start = validIso(start) ? start : null;
    s.drugs[drug].weekday = Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 ? weekday : null;
    return s;
  }
  function upsertDose(state, drug, { date, mg, time }, oldDate) {
    if (!validIso(date)) throw new Error('날짜가 올바르지 않습니다');
    if (!C.DRUGS[drug].steps.includes(mg)) throw new Error('라벨에 없는 용량입니다');
    if (time && !validTime(time)) throw new Error('시각이 올바르지 않습니다');
    const s = clone(state), p = s.drugs[drug];
    p.doses = p.doses.filter(d => d.date !== date && d.date !== oldDate);
    p.doses.push(doseRec(date, mg, time));
    sortDoses(p.doses);
    return s;
  }
  function removeDose(state, drug, date) {
    const s = clone(state);
    s.drugs[drug].doses = s.drugs[drug].doses.filter(d => d.date !== date);
    return s;
  }
  // 시작일 이후 첫 투약 요일부터 오늘까지 매주, 회차 번호에 맞는 표준 용량. 이미 있는 날짜는 유지
  function fillStandard(state, drug, todayIso) {
    const s = clone(state), p = s.drugs[drug];
    if (!p.start) return s;
    let d = C.firstDoseDay(p.start, p.weekday);
    const have = new Set(p.doses.map(x => x.date));
    for (let i = 0; d <= C.dn(todayIso); i++, d += 7) {
      const iso = C.isoOf(d);
      if (!have.has(iso)) p.doses.push({ date: iso, mg: C.stdMgAt(drug, i) });
    }
    sortDoses(p.doses);
    return s;
  }
  // 오늘 기록이 없으면 지금 시각(time)으로 추가, 있으면 취소
  function toggleToday(state, drug, todayIso, time) {
    const p = state.drugs[drug];
    if (p.doses.some(d => d.date === todayIso)) return removeDose(state, drug, todayIso);
    const mg = p.doses.length ? p.doses.at(-1).mg : C.DRUGS[drug].steps[0];
    return upsertDose(state, drug, { date: todayIso, mg, time });
  }
  // 시각이 없는 기록에만 같은 시각을 넣는다
  function applyTimeToMissing(state, drug, time) {
    if (!validTime(time)) throw new Error('시각을 입력하세요');
    const s = clone(state);
    s.drugs[drug].doses = s.drugs[drug].doses.map(d => (d.time ? d : { ...d, time }));
    return s;
  }
  function upsertWeight(state, { date, weight, memo }) {
    if (!validIso(date)) throw new Error('날짜가 올바르지 않습니다');
    const s = clone(state), cur = s.weights.find(w => w.date === date);
    const rec = { date, weight: weight ?? null, waist: cur ? cur.waist : null, memo: memo || '' };
    s.weights = s.weights.filter(w => w.date !== date);
    if (rec.weight != null || rec.waist != null || rec.memo) s.weights.push(rec);
    s.weights.sort((a, b) => a.date.localeCompare(b.date));
    return s;
  }
  function removeWeight(state, date) {
    const s = clone(state);
    s.weights = s.weights.filter(w => w.date !== date);
    return s;
  }
  // 약물량 계산용 소수 일 (날짜 + 시각). 달력 로직은 core에서 정수 일로 내려 쓴다
  const dosesAsDays = plan => plan.doses.map(d => ({ day: C.dn(d.date) + C.timeFrac(d.time), mg: d.mg }));

  const G1IO = { KEY, emptyState, decodeText, DOSE_TAG, doseTag, stripDoseTag, parseP1Csv, importWeights, exportP1Csv,
    normalizeState, toBackup, fromBackup, loadState, saveState,
    setPlan, upsertDose, removeDose, fillStandard, toggleToday, applyTimeToMissing, upsertWeight, removeWeight, dosesAsDays };
  root.G1IO = G1IO;
  if (typeof module !== 'undefined' && module.exports) module.exports = G1IO;
})(typeof self !== 'undefined' ? self : globalThis);
