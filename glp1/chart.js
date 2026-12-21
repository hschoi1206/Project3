// Chart.js 위에 얹은 시계열 차트: X축(일 번호) 확대·이동·연동, 보이는 구간에 맞춘 Y축 자동 눈금,
// 보조눈금 점선, 용량 띠·오늘선·투약 표시. 브라우저 전용.
(function (root) {
  'use strict';
  const C = root.G1Core;
  const COLORS = { grid: '#2f424e', minor: '#27373f', text: '#8fa3ac', today: '#ff8f80', dose: '#7aa7ff', miss: '#ff8f80', label: '#c5d2d7', labelBg: 'rgba(28,42,50,.92)' };
  const MIN_SPAN = 1;   // 최소 1일까지 확대 (시간 단위 눈금)

  // 자정은 날짜(12/21), 그 외 시각은 '6시'처럼
  const labelOf = day => {
    const h = Math.round((day - C.calDay(day)) * 24);
    if (h % 24) return `${h}시`;
    const s = C.isoOf(day + 0.5); return `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
  };

  // 보조눈금(점선)과 X 보조눈금, 장식(용량 띠, 오늘선, 투약 ▼ / 누락 ✕)
  const decorPlugin = {
    id: 'g1decor',
    beforeDatasetsDraw(chart) {
      const g = chart.$g1; if (!g) return;
      const { ctx, chartArea: a, scales: { x, y } } = chart;
      ctx.save();
      ctx.beginPath(); ctx.rect(a.left, a.top, a.right - a.left, a.bottom - a.top); ctx.clip();
      const d = g.decor || {};
      for (const b of d.bands || []) {
        const x1 = Math.max(a.left, x.getPixelForValue(b.from)), x2 = Math.min(a.right, x.getPixelForValue(b.to));
        if (x2 <= x1) continue;
        ctx.fillStyle = b.current ? 'rgba(122,167,255,.13)' : b.i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,0)';
        ctx.fillRect(x1, a.top, x2 - x1, a.bottom - a.top);
      }
      // 보조눈금 점선
      ctx.strokeStyle = COLORS.minor; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      const ym = g.yMinor;
      if (ym) for (let v = Math.ceil(y.min / ym - 1e-9) * ym; v <= y.max + 1e-9; v += ym) {
        if (Math.abs(v / g.yStep - Math.round(v / g.yStep)) < 1e-6) continue;
        const py = Math.round(y.getPixelForValue(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
      }
      const xm = g.xMinor;
      if (xm) for (let v = g.anchor + Math.ceil((x.min - g.anchor) / xm) * xm; v <= x.max; v += xm) {
        const k = (v - g.anchor) / g.xStep;
        if (Math.abs(k - Math.round(k)) < 1e-6) continue;
        const px = Math.round(x.getPixelForValue(v)) + 0.5;
        ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    },
    afterDatasetsDraw(chart) {
      const g = chart.$g1; if (!g) return;
      const { ctx, chartArea: a, scales: { x } } = chart, d = g.decor || {};
      ctx.save();
      ctx.beginPath(); ctx.rect(a.left, a.top, a.right - a.left, a.bottom - a.top); ctx.clip();
      if (d.today != null) {
        const tx = x.getPixelForValue(d.today);
        ctx.strokeStyle = COLORS.today; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(tx, a.top); ctx.lineTo(tx, a.bottom); ctx.stroke(); ctx.setLineDash([]);
        if (d.todayLabel) { ctx.fillStyle = COLORS.today; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('오늘', tx + 3, a.bottom - 4); }
      }
      ctx.font = '9px sans-serif'; ctx.textAlign = 'center';
      const markY = a.top + 11;
      ctx.fillStyle = COLORS.dose; for (const m of d.doseMarks || []) ctx.fillText('▼', x.getPixelForValue(m), markY);
      ctx.fillStyle = COLORS.miss; for (const m of d.missMarks || []) ctx.fillText('✕', x.getPixelForValue(m), markY);
      ctx.restore();
    },
  };
  // 용량 띠 라벨은 그래프 영역 바깥 위쪽 한 줄에 (곡선·격자와 겹치지 않게)
  const bandLabelPlugin = {
    id: 'g1bandLabels',
    afterDraw(chart) {
      const d = chart.$g1 && chart.$g1.decor; if (!d || !d.bands) return;
      const { ctx, chartArea: a, scales: { x } } = chart;
      ctx.save(); ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const b of d.bands) {
        const x1 = Math.max(a.left, x.getPixelForValue(b.from)), x2 = Math.min(a.right, x.getPixelForValue(b.to));
        if (x2 - x1 < ctx.measureText(b.label).width + 4) continue;
        ctx.fillStyle = b.current ? '#e6edef' : COLORS.label;
        ctx.fillText(b.label, (x1 + x2) / 2, a.top - 9);
        ctx.strokeStyle = COLORS.grid; ctx.beginPath(); ctx.moveTo(Math.round(x1) + 0.5, a.top - 16); ctx.lineTo(Math.round(x1) + 0.5, a.top); ctx.stroke();
      }
      ctx.restore();
    },
  };
  Chart.register(decorPlugin, bandLabelPlugin);

  function toChartDatasets(list) {
    return list.map(s => ({
      data: s.data, borderColor: s.color, backgroundColor: s.color, borderWidth: s.width || 2, borderDash: s.dash || [],
      showLine: s.line !== false, pointRadius: s.points ? (s.pointRadius || 2) : 0, pointBackgroundColor: s.pointColor || s.color,
      spanGaps: false, tension: 0, yAxisID: s.axis === 'w' ? 'w' : 'y',
    }));
  }

  // 현재 X 범위에 맞춰 Y·X 눈금을 다시 계산
  function applyRange(h) {
    const { chart, kind } = h, [lo, hi] = h.range;
    const vis = [], vis2 = [];
    for (const s of h.datasets) for (const p of s.data) if (p.y != null && p.x >= lo && p.x <= hi) (s.axis === 'w' ? vis2 : vis).push(p.y);
    const w = chart.options.scales.w;
    w.display = h.datasets.some(s => s.axis === 'w');
    if (w.display) {
      const [a2, b2] = C.fitRange(vis2.length ? vis2 : [60, 80]);
      const t2 = C.niceTicks(a2, b2, C.KG_STEPS, C.KG_MINOR);
      Object.assign(w, { min: t2.min, max: t2.max }); w.ticks.stepSize = t2.step; h.wStep = t2.step;
    }
    let [ylo, yhi] = C.fitRange(vis.length ? vis : kind === 'kg' ? [60, 80] : [0, 1]);
    if (kind !== 'kg') ylo = Math.max(0, ylo);
    const T = { pct: [C.PCT_STEPS, C.PCT_MINOR], mg: [C.MG_STEPS, C.MG_MINOR], kg: [C.KG_STEPS, C.KG_MINOR] }[kind];
    const t = C.niceTicks(ylo, yhi, T[0], T[1]);
    const xt = C.dayTicks(hi - lo);
    Object.assign(chart.options.scales.x, { min: lo, max: hi });
    Object.assign(chart.options.scales.y, { min: t.min, max: t.max });
    chart.options.scales.y.ticks.stepSize = t.step;
    chart.$g1 = { ...chart.$g1, yStep: t.step, yMinor: t.minor, xStep: xt.step, xMinor: xt.minor, anchor: h.anchor };
    h.xStep = xt.step; h.yStep = t.step;
    chart.update('none');
  }

  function series(canvas, { kind, datasets, decor, anchor, showX = true, yWidth = 44, labelFn = labelOf, topLabels = false }) {
    const h = { kind, datasets, anchor, range: [0, 1] };
    const unit = { pct: '%', mg: 'mg', kg: 'kg' }[kind];
    const fmt = v => { const dec = (String(h.yStep || 1).split('.')[1] || '').length; return v.toFixed(dec) + unit; };
    h.chart = new Chart(canvas, {
      type: 'line',
      data: { datasets: toChartDatasets(datasets) },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, parsing: false, normalized: true,
        events: [], plugins: { legend: { display: false }, tooltip: { enabled: false } },
        layout: { padding: { right: 6, top: topLabels ? 20 : 4 } },
        scales: {
          x: {
            type: 'linear', grid: { color: COLORS.grid },
            ticks: { display: showX, font: { size: 10 }, color: COLORS.text, maxRotation: 0, autoSkip: false, callback: v => labelFn(v) },
            afterBuildTicks: ax => {
              const st = h.xStep || 28, out = [];
              for (let v = h.anchor + Math.ceil((ax.min - h.anchor) / st) * st; v <= ax.max + 1e-9; v += st) out.push({ value: v });
              ax.ticks = out;
            },
          },
          y: { grid: { color: COLORS.grid }, ticks: { font: { size: 10 }, color: COLORS.text, callback: fmt }, afterFit: s => { s.width = yWidth; } },
          w: { position: 'right', display: false, grid: { display: false }, ticks: { font: { size: 10 }, color: '#f0a36a', callback: v => v.toFixed((String(h.wStep || 1).split('.')[1] || '').length) + 'kg' }, afterFit: s => { s.width = yWidth; } },
        },
      },
    });
    h.chart.$g1 = { decor };
    h.update = (ds, dec, anc) => {
      h.datasets = ds; if (anc != null) h.anchor = anc;
      h.chart.data.datasets = toChartDatasets(ds);
      h.chart.$g1 = { ...h.chart.$g1, decor: dec };
      applyRange(h);
    };
    h.setRange = (lo, hi) => { h.range = [lo, hi]; applyRange(h); };
    return h;
  }

  // 여러 차트의 X 범위를 함께 움직인다. 두 손가락 = 확대·축소, 한 손가락 = 이동, 두 번 탭 = 전체 보기
  function link(handles, { fullMin, fullMax, initial }) {
    const L = { handles, full: [fullMin, fullMax], range: initial ? [...initial] : [fullMin, fullMax] };
    const clamp = (lo, hi) => {
      const fullSpan = L.full[1] - L.full[0];
      let span = Math.min(Math.max(hi - lo, Math.min(MIN_SPAN, fullSpan)), fullSpan);
      lo = Math.min(Math.max(lo, L.full[0]), L.full[1] - span);
      return [lo, lo + span];
    };
    L.set = (lo, hi) => { L.range = clamp(lo, hi); for (const h of L.handles) h.setRange(...L.range); };
    L.reset = () => L.set(...L.full);
    L.setFull = (lo, hi, keep) => { L.full = [lo, hi]; keep ? L.set(...L.range) : L.reset(); };

    const area = h => h.chart.chartArea;
    const valAt = (h, clientX) => {
      const r = h.chart.canvas.getBoundingClientRect(), a = area(h);
      const f = (clientX - r.left - a.left) / (a.right - a.left);
      return { f: Math.min(Math.max(f, 0), 1), v: L.range[0] + f * (L.range[1] - L.range[0]) };
    };
    for (const h of handles) {
      const cv = h.chart.canvas;
      cv.style.touchAction = 'pan-y';
      let g = null, lastTap = 0;
      cv.addEventListener('touchstart', e => {
        const t = e.touches;
        if (t.length === 2) {
          const cx = (t[0].clientX + t[1].clientX) / 2;
          g = { mode: 'pinch', d0: Math.abs(t[0].clientX - t[1].clientX) || 1, r0: [...L.range], c: valAt(h, cx) };
          e.preventDefault();
        } else if (t.length === 1) {
          g = { mode: 'pan', x0: t[0].clientX, y0: t[0].clientY, r0: [...L.range], moved: false };
        }
      }, { passive: false });
      cv.addEventListener('touchmove', e => {
        if (!g) return;
        const t = e.touches, w = area(h).right - area(h).left;
        if (g.mode === 'pinch' && t.length === 2) {
          const d = Math.abs(t[0].clientX - t[1].clientX) || 1;
          const span = (g.r0[1] - g.r0[0]) * g.d0 / d;
          const lo = g.c.v - g.c.f * span;
          L.set(lo, lo + span);
          e.preventDefault();
        } else if (g.mode === 'pan' && t.length === 1) {
          const dx = t[0].clientX - g.x0, dy = t[0].clientY - g.y0;
          if (!g.moved && Math.abs(dx) < 6) return;
          if (!g.moved && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
          g.moved = true;
          const dd = -dx / w * (g.r0[1] - g.r0[0]);
          L.set(g.r0[0] + dd, g.r0[1] + dd);
          e.preventDefault();
        }
      }, { passive: false });
      cv.addEventListener('touchend', e => {
        if (g && g.mode === 'pan' && !g.moved && e.touches.length === 0) {
          const now = Date.now();
          if (now - lastTap < 300) { L.reset(); lastTap = 0; } else lastTap = now;
        }
        if (e.touches.length === 0) g = null;
      });
      // 데스크톱: 트랙패드 핀치(ctrl+휠) 확대, 끌어서 이동, 더블클릭 전체 보기
      cv.addEventListener('wheel', e => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        const c = valAt(h, e.clientX), span = (L.range[1] - L.range[0]) * Math.exp(e.deltaY * 0.01);
        const lo = c.v - c.f * span; L.set(lo, lo + span);
      }, { passive: false });
      let drag = null;
      cv.addEventListener('mousedown', e => { drag = { x0: e.clientX, r0: [...L.range] }; });
      root.addEventListener('mousemove', e => {
        if (!drag) return;
        const dd = -(e.clientX - drag.x0) / (area(h).right - area(h).left) * (drag.r0[1] - drag.r0[0]);
        L.set(drag.r0[0] + dd, drag.r0[1] + dd);
      });
      root.addEventListener('mouseup', () => { drag = null; });
      cv.addEventListener('dblclick', () => L.reset());
    }
    L.set(...L.range);
    return L;
  }

  root.G1Chart = { series, link, labelOf };
})(typeof self !== 'undefined' ? self : globalThis);
