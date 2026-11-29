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

function check(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; throw new Error(msg); } console.log('ok -', msg); }

async function pinch(page, sel, from, to) {
  const box = await page.locator(sel).boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const pts = d => [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + (to - from) * i / 8) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(150);
}

async function open(browser, state) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.clock.setFixedTime(new Date('2026-11-29T00:10:00'));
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
      await ctx.close();
    }
    // 목업 시나리오
    const { page, ctx, errors } = await open(browser, mockState());
    check(errors.length === 0, 'scenario: no console errors ' + errors.join('|'));
    check((await page.locator('#kpiPos').innerText()).includes('6주차'), 'position card shows 6주차');
    check((await page.locator('body').innerText()).includes('추정 모델이며 실측 농도·의학적 조언이 아님. 용량 결정은 처방의와 상의.'), 'disclaimer present');
    check(!(await page.locator('#weightWrap').isVisible()), 'weight chart hidden without records');
    const before = await page.evaluate(() => ({ y: window.__g1.charts.conc.options.scales.y.ticks.stepSize, span: window.__g1.charts.conc.scales.x.max - window.__g1.charts.conc.scales.x.min }));
    await pinch(page, '#concCanvas', 60, 340);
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
      await page.fill('#planStart', '2026-09-27');
      await page.selectOption('#planWeekday', '0');
      await page.click('#fillStd');
      check(await page.locator('#doseList tr.dose').count() === 10, 'fill standard → 10 dose rows');
      await page.reload(); await page.waitForTimeout(200);
      check(await page.locator('#doseList tr.dose').count() === 10, 'doses persist after reload');
      await page.click('#drugSeg button[data-d="wegovy"]');
      check(await page.locator('#doseList tr.dose').count() === 9, 'wegovy records untouched (9)');
      check(await page.locator('#doseList tr.miss').count() === 1, 'missed slot row shown');
      await page.click('#todayToggle');
      check(await page.locator('#doseList tr.dose').count() === 8, 'today toggle removes today dose');
      await page.locator('#doseList tr.dose').last().locator('select').selectOption('1');
      check(await page.evaluate(() => window.__g1.state.drugs.wegovy.doses.at(-1).mg) === 1, 'dose mg edit saved');
      check(errors.length === 0, 'task7: no console errors ' + errors.join('|'));
      await ctx.close();
    }
    // Task 8: 단약·재개 시뮬레이터와 누락 가이드
    {
      const st = mockState(); st.drugs.wegovy.doses.push({ date: '2026-12-06', mg: 1 });
      const { page, ctx, errors } = await open(browser, st);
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
    if (!process.exitCode) console.log('OK');
  } catch (e) { if (!process.exitCode) { console.error(e); process.exitCode = 1; } }
  finally { await browser.close(); }
})();
