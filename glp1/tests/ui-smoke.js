// UI 스모크 (수동 실행): node glp1/tests/ui-smoke.js [--shot 경로]
// Playwright로 index.html을 열어 화면 동작을 확인한다. 실패하면 exit 1.
const path = require('path');
const { chromium } = require('playwright');
const URL = 'file://' + path.resolve(__dirname, '../index.html');
const shotArg = process.argv.indexOf('--shot');
const SHOT = shotArg > 0 ? process.argv[shotArg + 1] : null;

const mockState = () => {
  const doses = [];
  const day0 = Date.UTC(2026, 8, 27) / 864e5;
  for (let i = 0; i <= 9; i++) {
    if (i === 6) continue; // 11/8 누락
    doses.push({ date: new Date((day0 + i * 7) * 864e5).toISOString().slice(0, 10), mg: i < 4 ? 0.25 : 0.5 });
  }
  return { v: 1, drug: 'wegovy', unit: 'max', drugs: { wegovy: { start: '2026-09-27', weekday: 0, doses }, mounjaro: { start: null, weekday: null, doses: [] } }, weights: [] };
};

const tab = (page, t) => page.click(`#tabs button[data-tab="${t}"]`);
function check(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; throw new Error(msg); } console.log('ok -', msg); }

async function pinch(page, sel, from, to, fx = 0.5) {
  const box = await page.locator(sel).boundingBox();
  const cx = box.x + box.width * fx, cy = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const pts = d => [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + (to - from) * i / 8) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(150);
}

async function open(browser, state, now = '2026-11-29T00:10:00') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.clock.setFixedTime(new Date(now));
  await page.goto(URL);
  if (state) { await page.evaluate(s => localStorage.setItem('glp1Sim.v1', JSON.stringify(s)), state); await page.reload(); }
  await page.waitForTimeout(300);
  return { page, ctx, errors };
}

(async () => {
  const browser = await chromium.launch();
  try {
    // 빈 상태
    {
      const { page, ctx, errors } = await open(browser, null);
      check(errors.length === 0, 'empty state: no console errors ' + errors.join('|'));
      check((await page.locator('#kpiMine').innerText()).trim() === '-', 'empty state: KPI shows -');
      check(!(await page.locator('#viewSeg').isVisible()), 'empty state: view toggle hidden');
      await ctx.close();
    }
    // 목업 시나리오
    const { page, ctx, errors } = await open(browser, mockState());
    check(errors.length === 0, 'scenario: no console errors ' + errors.join('|'));
    check((await page.locator('#kpiPos').innerText()).includes('6주차'), 'position card shows 6주차');
    check((await page.locator('body').innerText()).includes('추정 모델이며 실측 농도·의학적 조언이 아님. 용량 결정은 처방의와 상의.'), 'disclaimer present');
    check(!(await page.locator('#weightWrap').isVisible()), 'weight chart hidden without records');
    const ends = await page.evaluate(() => { const c = window.__g1.charts.conc; return [c.data.datasets[0].data.at(-1).x, c.data.datasets[2].data.at(-1).x]; });
    check(Math.abs(ends[0] - ends[1]) < 0.3, `projection reaches chart end (${ends.join(' / ')})`);
    await tab(page, 'log');
    const months = await page.locator('#doseList details.month').count(), opened = await page.locator('#doseList details.month[open]').count();
    check(months === 3 && opened === 1, `dose list folded by month (${months} months, ${opened} open)`);
    await tab(page, 'home');
    const before = await page.evaluate(() => ({ y: window.__g1.charts.conc.options.scales.y.ticks.stepSize, span: window.__g1.charts.conc.scales.x.max - window.__g1.charts.conc.scales.x.min }));
    await pinch(page, '#concCanvas', 40, 120, 0.3);
    await pinch(page, '#concCanvas', 40, 120, 0.3);
    const after = await page.evaluate(() => ({ y: window.__g1.charts.conc.options.scales.y.ticks.stepSize, span: window.__g1.charts.conc.scales.x.max - window.__g1.charts.conc.scales.x.min }));
    check(after.span < before.span, `pinch zooms x (${before.span.toFixed(1)} → ${after.span.toFixed(1)})`);
    check(after.y < before.y, `y major step refines (${before.y} → ${after.y})`);
    if (SHOT) await page.screenshot({ path: SHOT, fullPage: true });
    await ctx.close();
    // Task 7: 약물 토글, 시작일 + 표준 일정 채우기, 저장 유지
    {
      const { page, ctx, errors } = await open(browser, mockState());
      await page.click('#drugSeg button[data-d="mounjaro"]');
      const labels = await page.evaluate(() => window.__g1.charts.conc.$g1.decor.bands.map(b => b.label));
      check(labels.includes('15mg'), 'mounjaro bands include 15mg');
      await tab(page, 'log');
      await page.fill('#planStart', '2026-09-27');
      await page.selectOption('#planWeekday', '0');
      await page.click('#fillStd');
      check(await page.locator('#doseList tr.dose').count() === 10, 'fill standard → 10 dose rows');
      await page.reload(); await page.waitForTimeout(200);
      check(await page.locator('#doseList tr.dose').count() === 10, 'doses persist after reload');
      await tab(page, 'log');
      await page.click('#drugSeg button[data-d="wegovy"]');
      check(await page.locator('#doseList tr.dose').count() === 9, 'wegovy records untouched (9)');
      check(await page.locator('#doseList tr.miss').count() === 1, 'missed slot row shown');
      await page.click('#todayToggle');
      check(await page.locator('#doseList tr.dose').count() === 8, 'today toggle removes today dose');
      await page.locator('#doseList tr.dose').first().locator('select').selectOption('1');
      check(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.at(-1).mg) === 1, 'dose mg edit saved');
      check(errors.length === 0, 'task7: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    // Task 8: 단약·재개 시뮬레이터와 누락 가이드
    {
      const st = mockState(); st.drugs.wegovy.doses.push({ date: '2026-12-06', mg: 1 });
      const { page, ctx, errors } = await open(browser, st);
      await tab(page, 'sim');
      check(await page.inputValue('#simBase') === '1', 'sim base defaults to last dose 1mg');
      await page.selectOption('#simGap', '1');
      const rows = await page.locator('#simTable tr[data-mg]').evaluateAll(trs => trs.map(t => [+t.dataset.mg, +t.dataset.rec]));
      check(rows.length === 3, 'sim table has 3 rows (same / one down / start)');
      const rec = Object.fromEntries(rows);
      check(rec[1] < rec[0.5] && rec[0.5] < rec[0.25], `recovery order 1 < 0.5 < 0.25 (${JSON.stringify(rec)})`);
      check((await page.locator('body').innerText()).includes('라벨 기준이 아닌 참고용 관행입니다. 실제 재개 용량은 반드시 처방의와 상의하세요.'), 'practice-table warning present');
      await page.click('#guideTable tr[data-gap="5"]');
      check(await page.inputValue('#simGap') === '5', 'guide row sets gap 5');
      const checked = await page.locator('#simDoses input:checked').evaluateAll(xs => xs.map(x => +x.value));
      check(JSON.stringify(checked) === '[0.25]', 'guide 5+ row checks start dose only');
      check(errors.length === 0, 'task8: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    // Task 9: 체중 기록, CSV 불러오기, 연동 체중 차트
    {
      const { page, ctx, errors } = await open(browser, mockState());
      const csv = '\uFEFFdate,weight_kg,waist_cm,memo\r\n2026-09-20,93.0,,전\r\n2026-09-28,92.1,101.0,"아침, 공복"\r\n2026-10-05,91.5,,기록 | 💉위고비 0.25mg\r\n';
      await page.setInputFiles('#weightFile', { name: 'weight.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
      await page.waitForTimeout(300);
      check((await page.locator('#toast').innerText()).includes('투약 전 기록 1건 제외'), 'import toast reports excluded pre-start row');
      check(await page.locator('#viewSeg').isVisible(), 'view toggle shown once weights exist');
      check(await page.locator('#weightWrap').isVisible() && await page.evaluate(() => window.__g1.charts.conc.options.scales.w.display) === false, 'split is the default view');
      await page.click('#viewSeg button[data-v="overlay"]');
      const ov = await page.evaluate(() => { const ds = window.__g1.charts.conc.data.datasets; return { w: ds.filter(d => d.yAxisID === 'w').map(d => d.showLine), stepped: ds.some(d => d.stepped) }; });
      check(JSON.stringify(ov.w) === '[true]', 'overlay: weight shows 7-day average line only (no daily points)');
      check(!ov.stepped, 'overlay: no step line');
      check(await page.evaluate(() => { const d = window.__g1.charts.conc.data.datasets[1].data; let flips = 0; for (let i = 2; i < d.length; i++) if ((d[i].y - d[i-1].y) * (d[i-1].y - d[i-2].y) < -1e-12) flips++; return flips; }) < 6, 'overlay: drug curve is 7-day averaged (no weekly saw-tooth)');
      check(!(await page.locator('#weightWrap').isVisible()), 'overlay: separate weight chart hidden');
      await page.reload(); await page.waitForTimeout(300);
      check(await page.locator('#weightWrap').isVisible(), 'reopening always starts in split view');
      await page.click('#viewSeg button[data-v="overlay"]');
      await tab(page, 'log'); await page.click('#logSeg button[data-l="weight"]');
      await page.fill('#wDate', '2026-11-29'); await page.fill('#wValue', '88.4'); await page.click('#wSave');
      check(await page.locator('#weightList tr[data-date]').count() === 3, 'manual weight entry added (3 rows)');
      await page.fill('#wDate', '2026-09-01'); await page.fill('#wValue', '95'); await page.click('#wSave');
      check(await page.locator('#weightList tr[data-date]').count() === 3, 'entry before start date rejected');
      await page.evaluate(() => { navigator.canShare = undefined; }); // 헤드리스 공유 시트 대신 다운로드 경로 확인
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#wExport')]).catch(async e => { console.error('toast:', await page.locator('#toast').innerText()); throw e; });
      const text = require('fs').readFileSync(await dl.path(), 'utf8');
      check(text.startsWith('\uFEFFdate,weight_kg,waist_cm,memo') && text.includes('"아침, 공복"') && text.includes('💉위고비 0.5mg'), 'export is weight CSV with dose tags');
      await tab(page, 'home');
      await page.click('#viewSeg button[data-v="rel"]');
      check(await page.locator('#relCanvas').isVisible() && !(await page.locator('#concCanvas').isVisible()), 'relation view replaces time chart');
      check(await page.evaluate(() => window.__g1.charts.rel.data.datasets[0].data.length) >= 1, 'relation chart has weekly points');
      check(!(await page.locator('#concLeg').isVisible()), 'relation view hides time-chart legend');
      check(await page.evaluate(() => window.__g1.charts.rel.$plateau) === null, 'no maintenance marker while still escalating');
      await page.click('#viewSeg button[data-v="split"]');
      check(await page.locator('#weightWrap').isVisible() && await page.evaluate(() => window.__g1.charts.conc.options.scales.w.display) === false, 'split view: separate weight chart, no right axis');
      const hs = await page.evaluate(() => [document.getElementById('concCanvas').clientHeight, document.getElementById('weightCanvas').clientHeight]);
      check(hs[0] === hs[1], `split view charts have equal height (${hs})`);
      await pinch(page, '#concCanvas', 60, 300);
      const xs = await page.evaluate(() => [window.__g1.charts.conc.scales.x.min, window.__g1.charts.weight.scales.x.min, window.__g1.charts.conc.scales.x.max, window.__g1.charts.weight.scales.x.max]);
      check(Math.abs(xs[0] - xs[1]) < 1e-6 && Math.abs(xs[2] - xs[3]) < 1e-6, 'conc and weight x ranges linked');
      check(errors.length === 0, 'task9: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    // Task 10: 서비스워커(정적 서버), 백업 내보내기 → 초기화 → 불러오기
    {
      const http = require('http'), fs = require('fs');
      const root = path.resolve(__dirname, '..');
      const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
      const srv = http.createServer((q, r) => {
        const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
        if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
      }).listen(8123);
      try {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
        const page = await ctx.newPage();
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.goto('http://localhost:8123/');
        const sw = await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(r => !!r.active), new Promise(r => setTimeout(() => r(false), 5000))]));
        check(sw, 'service worker active');
        check(await page.evaluate(() => fetch('manifest.json').then(r => r.json()).then(m => m.name)) === 'GLP-1 농도', 'manifest name');
        await page.evaluate(s => localStorage.setItem('glp1Sim.v1', JSON.stringify(s)), mockState()); await page.reload();
        await page.evaluate(() => { navigator.canShare = undefined; });
        await page.click('#tabs button[data-tab="set"]');
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#bkExport')]);
        const file = await dl.path();
        page.once('dialog', d => d.accept('초기화'));
        await page.click('#resetAll'); await page.waitForTimeout(200);
        check(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.length) === 0, 'reset clears records');
        page.once('dialog', d => d.accept());
        await page.setInputFiles('#bkFile', file); await page.waitForTimeout(300);
        check(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.length) === 9, 'backup restores 9 doses');
        check(errors.length === 0, 'task10: no page errors ' + errors.join('|'));
        await ctx.close();
      } finally { srv.close(); }
    }
    // Final review fixes: 월요일 시작 + 일요일 투약 정렬, 2년 기록 렌더 시간, CP949 CSV
    {
      const st = mockState();
      st.drugs.wegovy = { start: '2026-09-28', weekday: 0, doses: [] };
      const d0 = Date.UTC(2026, 9, 4) / 864e5, mg = i => (i < 4 ? 0.25 : i < 8 ? 0.5 : 1);
      for (let i = 0; i < 9; i++) st.drugs.wegovy.doses.push({ date: new Date((d0 + i * 7) * 864e5).toISOString().slice(0, 10), mg: mg(i) });
      const { page, ctx, errors } = await open(browser, st);
      const [mine, std, pos] = await Promise.all(['#kpiMine', '#kpiStd', '#kpiPos'].map(s => page.locator(s).innerText()));
      check(mine === std && pos.startsWith('9주차'), `on-schedule Monday-start user matches standard (${mine} / ${std} / ${pos})`);
      const csv = Buffer.concat([Buffer.from('date,weight_kg,waist_cm,memo\r\n2026-10-05,90.0,,'), Buffer.from([190, 198, 196, 167]), Buffer.from('\r\n')]);
      await page.setInputFiles('#weightFile', { name: 'excel.csv', mimeType: 'text/csv', buffer: csv });
      await page.waitForTimeout(200);
      check(await page.evaluate(() => window.__g1.state.weights[0]?.memo) === '아침', 'CP949 CSV memo decoded');
      check(errors.length === 0, 'fixes: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    {
      const st = mockState(), day0 = Date.UTC(2024, 11, 1) / 864e5, iso = d => new Date(d * 864e5).toISOString().slice(0, 10);
      st.drugs.wegovy = { start: iso(day0), weekday: 0, doses: Array.from({ length: 104 }, (_, i) => ({ date: iso(day0 + i * 7), mg: i < 16 ? [0.25, 0.5, 1, 1.7][i >> 2] : 2.4 })) };
      st.weights = Array.from({ length: 726 }, (_, i) => ({ date: iso(day0 + i), weight: 95 - i * 0.02, waist: null, memo: '' }));
      const { page, ctx, errors } = await open(browser, st);
      const ms = await page.evaluate(() => { const t = performance.now(); for (let i = 0; i < 3; i++) window.__g1.render(); return (performance.now() - t) / 3; });
      check(ms < 400, `2-year history render ${ms.toFixed(0)}ms < 400ms`);
      check(!(await page.locator('#kpiPos').innerText()).includes('최대 용량 이상'), 'long-term label user is not shown as beyond max');
      await page.click('#viewSeg button[data-v="rel"]');
      const pl = await page.evaluate(() => window.__g1.charts.rel.$plateau);
      check(pl && Math.abs(pl.mg - 3.08) < 0.1, `maintenance marker at ≈3.08mg on 2.4mg maintenance (${pl && pl.mg.toFixed(2)})`);
      check(errors.length === 0, 'long history: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    // 감량(테이퍼링) 시뮬레이션: 1.0mg 매주 20회 맞은 기록에서 출발
    {
      const st = mockState(), d0 = Date.UTC(2026, 6, 19) / 864e5, iso = d => new Date(d * 864e5).toISOString().slice(0, 10);
      st.drugs.wegovy = { start: iso(d0), weekday: 0, doses: Array.from({ length: 20 }, (_, i) => ({ date: iso(d0 + i * 7), mg: 1 })) };
      const { page, ctx, errors } = await open(browser, st);
      await tab(page, 'sim');
      await page.click('#simSeg button[data-s="taper"]');
      check(await page.locator('#taperCard').isVisible() && !(await page.locator('#simCard').isVisible()), 'taper view replaces resume view');
      const pcts = await page.locator('#taperTable tr[data-pct]').evaluateAll(trs => trs.map(t => +t.dataset.pct));
      check(JSON.stringify(pcts) === '[88,78,70]', `default preset: interval 8/9/10 days → 88/78/70% (7/8, 7/9, 7/10) (${pcts})`);
      check((await page.locator('#taperDates').innerText()).includes('12/6'), 'dose dates start at next scheduled dose (12/6)');
      check((await page.locator('#taperCard').innerText()).includes('라벨에 없는 사용법'), 'off-label warning shown');
      await page.click('#taperPresets button[data-p="down"]');
      const p2 = await page.locator('#taperTable tr[data-pct]').evaluateAll(trs => trs.map(t => +t.dataset.pct));
      check(p2[0] === 50, `dose-down preset: 0.5mg weekly → 50% (${p2})`);
      const before = await page.locator('#taperScen [data-sc="0"] tr.stage').count();
      await page.click('#taperScen [data-sc="0"] button[data-act="addStage"]');
      check(await page.locator('#taperScen [data-sc="0"] tr.stage').count() === before + 1, 'add a stage to scenario 1');
      await page.locator('#taperScen [data-sc="0"] tr.stage').last().locator('input[data-f="interval"]').fill('14');
      await page.locator('#taperScen [data-sc="0"] tr.stage').last().locator('input[data-f="interval"]').dispatchEvent('change');
      check(await page.evaluate(() => window.__g1.charts.taper.data.datasets.length) >= 2, 'taper chart drawn with baseline + scenarios');
      check(errors.length === 0, 'taper: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    // v1.2.0 투약 시각: 지금 투약 + 되돌리기, 시각 수정, 미입력 일괄 적용, 시간 단위 확대
    {
      const st = mockState(); st.drugs.wegovy.doses.pop();   // 오늘(11/29) 기록 없음
      const { page, ctx, errors } = await open(browser, st, '2026-11-29T21:07:00');
      await tab(page, 'log');
      check((await page.locator('#todayToggle').innerText()).trim() === '지금 투약', 'button reads 지금 투약');
      await page.click('#todayToggle');
      check(JSON.stringify(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.at(-1))) === '{"date":"2026-11-29","mg":0.5,"time":"21:07"}', 'now-dose recorded with current time 21:07');
      check((await page.locator('#todayToggle').innerText()).includes('21:07'), 'toggle shows recorded time');
      await page.click('#toast button');
      check(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.length) === 8, 'undo removes the now-dose');
      await page.click('#todayToggle');
      await page.click('#todayToggle');
      check(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.length) === 8, 'second press cancels (toggle kept)');
      check(await page.locator('#bulkTime').isVisible() && (await page.locator('#bulkTimeCount').innerText()).includes('8건'), 'missing-time count shown');
      const row = page.locator('#doseList tr.dose').first();
      await row.locator('input[data-act="time"]').fill('20:30');
      await row.locator('input[data-act="time"]').dispatchEvent('change');
      check(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.at(-1).time) === '20:30', 'row time edit saved');
      await page.fill('#bulkTimeVal', '21:00'); await page.click('#bulkTimeApply');
      const times = await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.map(d => d.time));
      check(times.every(t => t) && times.at(-1) === '20:30' && times[0] === '21:00', 'bulk apply fills only missing times');
      check(!(await page.locator('#bulkTime').isVisible()), 'bulk row hidden when none missing');
      await tab(page, 'home');
      check((await page.locator('#kpiNext').innerText()).includes('20:30'), 'next dose shows inherited time');
      for (let i = 0; i < 8; i++) {
        const span = await page.evaluate(() => { const x = window.__g1.charts.conc.scales.x; return x.max - x.min; });
        if (span <= 3) break;
        await pinch(page, '#concCanvas', 30, 150, 0.7);
      }
      const z = await page.evaluate(() => { const c = window.__g1.charts.conc; return { span: c.scales.x.max - c.scales.x.min, step: c.$g1.xStep, labels: c.scales.x.ticks.map(t => t.label) }; });
      check(z.span <= 3 && z.step === 0.25 && z.labels.some(l => /시$/.test(l)), `zoomed ≤3 days → 6-hour ticks (${z.span.toFixed(2)}d, ${z.labels.join(' ')})`);
      check(errors.length === 0, 'dose time: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    if (!process.exitCode) console.log('OK');
  } catch (e) { if (!process.exitCode) { console.error(e); process.exitCode = 1; } }
  finally { await browser.close(); }
})();
