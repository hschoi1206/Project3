// 저장 상태, Project1(체중앱) CSV 불러오기·내보내기, 투약 메모 태그, 백업.
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.G1Core;
  const KEY = 'glp1Sim.v1';
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const validIso = s => typeof s === 'string' && ISO.test(s) && C.isoOf(C.dn(s)) === s;

  const emptyPlan = () => ({ start: null, weekday: null, doses: [] });
  const emptyState = () => ({ v: 1, drug: 'wegovy', unit: 'max', drugs: { wegovy: emptyPlan(), mounjaro: emptyPlan() }, weights: [] });

  /* ===== 투약 메모 태그 ===== */
  const DOSE_TAG = '💉';
  const doseTag = (drug, mg) => `${DOSE_TAG}${C.DRUGS[drug].name} ${mg}mg`;
  function stripDoseTag(memo) {
    const m = String(memo || '');
    if (m.startsWith(DOSE_TAG)) return '';
    const i = m.indexOf(` | ${DOSE_TAG}`);
    return i >= 0 ? m.slice(0, i) : m;
  }

  /* ===== Project1 CSV (date,weight_kg,waist_cm,memo) — 규칙은 Project1 core.js와 같음 ===== */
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
      const tag = doseTag(drug, d.mg);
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
    for (const d of Array.isArray(p.doses) ? p.doses : []) if (d && validIso(d.date) && steps.includes(d.mg)) m.set(d.date, { date: d.date, mg: d.mg });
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
      const weight = typeof w.weight === 'number' ? w.weight : null, waist = typeof w.waist === 'number' ? w.waist : null, memo = typeof w.memo === 'string' ? w.memo : '';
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
    if (!o || o.app !== 'glp1Sim') throw new Error('이 앱의 백업 파일이 아닙니다');
    return normalizeState(o.state);
  }
  function loadState(storage) {
    try { const t = storage.getItem(KEY); return t ? normalizeState(JSON.parse(t)) : emptyState(); } catch { return emptyState(); }
  }
  const saveState = (storage, state) => storage.setItem(KEY, JSON.stringify(state));

  const G1IO = { KEY, emptyState, DOSE_TAG, doseTag, stripDoseTag, parseP1Csv, importWeights, exportP1Csv,
    normalizeState, toBackup, fromBackup, loadState, saveState };
  root.G1IO = G1IO;
  if (typeof module !== 'undefined' && module.exports) module.exports = G1IO;
})(typeof self !== 'undefined' ? self : globalThis);
