# GLP-1 투약 농도 시뮬레이터 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 위고비·마운자로 투약 이력의 추정 상대 농도를 표준 증량 곡선과 비교하고, 단약·재개를 시뮬레이션하며, 체중을 같은 날짜축으로 보는 오프라인 PWA + Android APK.

**Architecture:** 화면과 무관한 계산은 `glp1/core.js`(약동학·일정·시뮬레이션·눈금)와 `glp1/io.js`(CSV·백업·저장 상태)에 두고 `node --test`로 검증한다. `glp1/chart.js`는 Chart.js 위에 확대·이동·연동·보조눈금을 얹은 차트 모듈, `glp1/index.html`은 화면. `apk/`는 Capacitor로 `glp1/`을 감싼다(Project1 `apk/` + v1.0.1 수정과 같은 구조).

**Tech Stack:** 순수 JS(ES2020, 빌드 도구 없음), Chart.js 4.x UMD(저장소에 포함), Node 22 `node:test`, Playwright(로컬 UI 스모크), Capacitor 7.6.11, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-29-glp1-concentration-design.md`

## Global Constraints

- 외부 네트워크 호출 금지: CDN·분석 도구 없음. Chart.js는 `glp1/vendor/chart.umd.js`로 포함
- 저장은 localStorage 키 `glp1Sim.v1`만 사용
- 절대 농도(nmol/L) 표시 금지. 상대 %만
- 모든 화면 하단 면책 문구(정확히): `추정 모델이며 실측 농도·의학적 조언이 아님. 용량 결정은 처방의와 상의.`
- 실무 기준표 위 경고 문구(정확히): `라벨 기준이 아닌 참고용 관행입니다. 실제 재개 용량은 반드시 처방의와 상의하세요.`
- 한국어 UI, 폭 380px부터 레이아웃이 깨지지 않을 것
- 날짜는 `YYYY-MM-DD` 문자열 ↔ UTC 일 번호(`dn`)로만 계산(시간대 영향 없음). Project1 `core.js`의 `dn`/`isoOf`와 같은 정의
- 앱 ID `io.github.hschoi1206.glp1`, 앱 이름 `GLP-1 농도`, 서명 키 별칭 `weight`(Project1과 같은 Secrets 이름)
- 첫 버전 `1.0.0`. 버전 올릴 때 `apk/package.json` version, `glp1/index.html` `APP_VERSION`, `glp1/sw.js` `CACHE`, `CHANGELOG.md`를 함께 수정
- 테스트 명령: `node --test glp1/tests/` (UI 스모크는 별도: `node glp1/tests/ui-smoke.js`)

## Review Focus

1. 투약 기록이 날짜 순서가 뒤섞이거나 같은 날짜가 두 번 입력됨 → 항상 날짜순 정렬, 같은 날짜는 나중 입력으로 교체 (Task 5 `upsertDose` 테스트)
2. 투약 기록이 하나도 없거나 시작일이 오늘 이후 → 표준 기준선만 그리고 요약 카드는 `-`, 오류 없음 (Task 2 `positionOnStandard` null 테스트, Task 6 스모크)
3. 자정 전후·서머타임 지역에서 날짜가 하루 밀림 → 모든 날짜 계산을 UTC 일 번호로 (Task 1 `dn` 왕복 테스트)
4. Project1 CSV가 엑셀을 거쳐 BOM·따옴표·쉼표 포함 메모·빈 줄을 가짐 → 정상 파싱, 잘못된 행만 건너뜀, 메모 왕복 보존 (Task 4 테스트)
5. 백업 JSON에 라벨에 없는 용량(예: 0.75mg)이나 다른 앱 파일이 들어옴 → 해당 회차 거부 또는 파일 전체 거부, 기존 데이터 유지 (Task 4·5 테스트)

---

## File Structure

| 파일 | 책임 |
|---|---|
| `glp1/core.js` | 약물 정의, 날짜 변환, 농도·주평균, 표준 일정, 내 위치, 누락 칸, 재개 시뮬레이션, 눈금 계산. 전역 `G1Core` + `module.exports` |
| `glp1/io.js` | Project1 CSV 파싱·내보내기, 투약 메모 태그, 상태 정규화·백업·localStorage. 전역 `G1IO` + `module.exports`. `core.js`에 의존 |
| `glp1/chart.js` | Chart.js 래퍼: 시계열 차트 생성, X축 확대·이동·두 번 탭 초기화, 차트 간 연동, Y축 자동 맞춤, 보조눈금 점선, 용량 띠·오늘선·투약 표시 플러그인. 전역 `G1Chart` |
| `glp1/index.html` | 화면(요약 카드, 차트, 투약 기록, 시뮬레이터, 가이드, 체중, 설정·백업) |
| `glp1/vendor/chart.umd.js` | Chart.js 4.x |
| `glp1/sw.js`, `glp1/manifest.json`, `glp1/icons/*` | PWA |
| `glp1/tests/*.test.js` | `node --test` |
| `glp1/tests/ui-smoke.js` | Playwright 스모크(수동 실행) |
| `apk/*`, `.github/workflows/android-apk.yml` | APK 빌드 |
| `CHANGELOG.md`, `README.md` | 문서 |

모듈 패턴(세 파일 공통): Project1 `weight/core.js`와 같은 IIFE `(function (root) { ... root.G1Core = G1Core; if (typeof module !== 'undefined' && module.exports) module.exports = G1Core; })(typeof self !== 'undefined' ? self : globalThis);`. `io.js`는 Node에서 `require('./core.js')`, 브라우저에서 `root.G1Core`를 쓴다.

---

### Task 1: 약동학 모델과 기준값

**Files:**
- Create: `glp1/core.js`, `glp1/tests/core.pk.test.js`

**Interfaces:**
- Produces:
  - `DRUGS: { wegovy: {key:'wegovy', name:'위고비', halfLifeH:168, tmaxH:56, steps:[0.25,0.5,1,1.7,2.4]}, mounjaro: {key:'mounjaro', name:'마운자로', halfLifeH:120, tmaxH:24, steps:[2.5,5,7.5,10,12.5,15]} }`
  - `dn(iso: string) -> number` (UTC 일 번호), `isoOf(n: number) -> string`
  - `pk(drug: string) -> {ke: number, ka: number}` (시간 단위, 결과 캐시)
  - `concAt(drug, doses: {day:number, mg:number}[], t: number) -> number` 원시 상대값, t는 일(소수 허용). 투여 시점 h ≤ 0 회차는 기여 0
  - `ssAvg(drug, mg) -> number` = `mg / ke / 168`
  - `weekAvg(drug, doses, t) -> number` 구간 [t−7, t)의 평균, 1/96일 간격 중점 적분
  - `pct(drug, raw, baseMg) -> number` = `raw / ssAvg(drug, baseMg) * 100`

- [ ] **Step 1: 실패하는 테스트 작성** (`near(a,b,0.5)` = 절댓값 차 < 0.5%p)

```js
const W = 'wegovy';
const start = C.dn('2026-09-27');
const stdMg = i => i < 4 ? .25 : i < 8 ? .5 : 1;
const doses = n => Array.from({ length: n }, (_, i) => ({ day: start + i * 7, mg: stdMg(i) }));
test('dn/isoOf round trip, Sunday', () => { assert.equal(C.isoOf(C.dn('2026-11-29')), '2026-11-29'); assert.equal(C.dn('2026-11-29') - start, 63); });
test('ka solved from Tmax', () => { near(C.pk(W).ka, 0.0479, 0.0005); near(C.pk('mounjaro').ka, 0.1380, 0.0005); });
test('ssAvg 1.0mg', () => near(C.ssAvg(W, 1), 1.443, 0.002));
test('pre-dose 10 (11/29)', () => near(C.pct(W, C.concAt(W, doses(9), start + 63), 1), 56.2));
test('pre-dose 9 / peak after', () => {
  near(C.pct(W, C.concAt(W, doses(8), start + 56), 1), 36.7);
  let pk = 0; for (let t = 56; t < 63; t += 0.01) pk = Math.max(pk, C.concAt(W, doses(9), start + t));
  near(C.pct(W, pk, 1), 84.7);
});
test('skip 1/2/3 weeks before resume', () => [28.1, 14.1, 7.0].forEach((v, k) => near(C.pct(W, C.concAt(W, doses(9), start + 63 + 7 * (k + 1)), 1), v)));
test('steady state 1.0mg trough/peak', () => { /* 60 weekly 1mg doses, scan last week: trough 75.8, peak 117.5 */ });
test('week avg after 11/29 dose vs 2.4mg', () => near(C.pct(W, C.weekAvg(W, doses(10), start + 70), 2.4), 35.8));
```

(steady state 테스트 본문: `Array.from({length:60},(_,i)=>({day:i*7,mg:1}))`, t를 59·7부터 60·7까지 0.01 간격으로 훑어 최소·최대를 `pct(...,1)`로 비교)

- [ ] **Step 2: 실패 확인** — `node --test glp1/tests/` → `Cannot find module '../core.js'`
- [ ] **Step 3: `core.js`에 위 Interfaces 구현.** ka는 `ln(ka/ke)/(ka−ke) = tmaxH`를 `[ke·1.01, 5]`에서 이분법 200회
- [ ] **Step 4: 통과 확인** — `node --test glp1/tests/` → 모두 pass
- [ ] **Step 5: 커밋** — `git add glp1/core.js glp1/tests/core.pk.test.js && git commit -m "feat(glp1): PK model with reference values"`

---

### Task 2: 표준 일정, 내 위치, 누락 칸

**Files:**
- Modify: `glp1/core.js`
- Create: `glp1/tests/core.schedule.test.js`

**Interfaces:**
- Consumes: Task 1 전부
- Produces:
  - `stdMgAt(drug, i: number) -> number` i번째(0부터) 회차의 표준 용량: `steps[min(floor(i/4), steps.length−1)]`
  - `standardDoses(drug, startDay, untilDay) -> {day,mg}[]` startDay부터 7일마다, day ≤ untilDay
  - `positionOnStandard(drug, doses, startDay, today) -> {day:number, week:number} | null` 내 `weekAvg(today)`와 같거나 큰 표준 경로 `weekAvg`의 첫 시점(0.25일 간격 탐색, 탐색 끝 = startDay + steps.length·28 + 56). week = `floor((day−startDay)/7)+1`. 투약 기록이 없거나 내 값 ≤ 0이면 null. 끝까지 못 찾으면 `{day: 탐색 끝, week: …, beyond: true}`
  - `missedSlots(doses) -> number[]` 정렬된 이웃 투약 간격이 11일 이상이면 `prev+7, prev+14, …` 중 `< next − 3`인 날
  - `nextDoseDay(doses, today) -> number | null` 마지막 투약 + 7, 그 값이 today보다 이전이면 today 이후 첫 `마지막 + 7k`

- [ ] **Step 1: 실패하는 테스트**

```js
test('stdMgAt wegovy/mounjaro', () => { assert.equal(C.stdMgAt('wegovy', 0), .25); assert.equal(C.stdMgAt('wegovy', 8), 1); assert.equal(C.stdMgAt('wegovy', 40), 2.4); assert.equal(C.stdMgAt('mounjaro', 20), 15); });
test('standardDoses weekly', () => { const d = C.standardDoses('wegovy', 0, 63); assert.equal(d.length, 10); assert.deepEqual(d[9], { day: 63, mg: 1 }); });
test('position: following standard = same day', () => { const s = C.standardDoses('wegovy', 0, 63); const p = C.positionOnStandard('wegovy', s, 0, 63.01); assert.ok(Math.abs(p.day - 63) <= 1); });
test('position: 0.5mg held, 1 missed (mockup) ≈ week 6', () => {
  const mine = [0,7,14,21,28,35,49,56,63].map((d, i) => ({ day: d, mg: i < 4 ? .25 : .5 }));
  assert.equal(C.positionOnStandard('wegovy', mine, 0, 63.01).week, 6);
});
test('position: no doses → null', () => assert.equal(C.positionOnStandard('wegovy', [], 0, 10), null));
test('missedSlots', () => { assert.deepEqual(C.missedSlots([{day:35},{day:49}]), [42]); assert.deepEqual(C.missedSlots([{day:0},{day:10}]), []); assert.deepEqual(C.missedSlots([{day:0},{day:28}]), [7,14,21]); });
test('nextDoseDay', () => { assert.equal(C.nextDoseDay([{day:63}], 63), 70); assert.equal(C.nextDoseDay([{day:49}], 63), 70); assert.equal(C.nextDoseDay([], 63), null); });
```

- [ ] **Step 2: 실패 확인** — `node --test glp1/tests/` → `C.stdMgAt is not a function`
- [ ] **Step 3: 구현** (Interfaces대로)
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(glp1): standard schedule, position, missed slots`

---

### Task 3: 재개 시뮬레이션과 눈금 계산

**Files:**
- Modify: `glp1/core.js`
- Create: `glp1/tests/core.sim.test.js`, `glp1/tests/core.ticks.test.js`

**Interfaces:**
- Consumes: Task 1·2
- Produces:
  - `simulateResume(drug, {baseMg, gapWeeks, resumeMg}) -> {doses, lastDay:0, resumeDay, baseline}` — baseMg로 day −70·7 … 0까지 매주 투여(정상상태), 빠진 회차 수 = gapWeeks, `resumeDay = 7·(gapWeeks+1)`. 재개 후 resumeMg로 4주, 그다음 steps에서 한 단계씩 올려 4주마다, baseMg 도달 후 유지, `resumeDay + 7·16`까지. `baseline = weekAvg(drug, doses, 0.001)` (단약 직전 주평균)
  - `resumeStats(drug, sim) -> {troughPct, firstPeakPct, recoveryWeeks: number|null}` — 모두 최대 유지용량(steps 마지막) 기준 %. trough = `concAt(resumeDay)`, firstPeak = `(resumeDay, resumeDay+7]` 최대, recovery = `weekAvg(t) ≥ 0.95·baseline`인 첫 t(0.25일 간격, t > resumeDay)에서 `(t − resumeDay)/7`을 소수 1자리로, 끝까지 못 찾으면 null
  - `controlDoses(drug, baseMg)` 단약 없이 계속 맞은 비교 곡선(같은 기간)
  - `PCT_STEPS = [1, 2.5, 5, 10, 20]`, `PCT_MINOR = {1:.2, 2.5:.5, 5:1, 10:2, 20:5}`; `KG_STEPS = [.1, .2, .5, 1, 2, 5]`, `KG_MINOR = {.1:.02, .2:.05, .5:.1, 1:.2, 2:.5, 5:1}`
  - `niceTicks(lo, hi, steps, minorMap) -> {min, max, step, minor}` — steps 중 `ceil(hi/step)−floor(lo/step) ≤ 8`인 가장 작은 step, min/max는 step 배수로 내림/올림. 모두 안 맞으면 마지막 step
  - `fitRange(values: number[], padRatio = 0.05) -> [lo, hi]` — 보이는 값의 최소·최대에 폭의 5% 여유(값 하나면 ±1)
  - `dayTicks(spanDays) -> {step, minor}` — span > 84 → `{28, 7}`, > 14 → `{7, 1}`, 그 외 `{1, null}`

- [ ] **Step 1: 실패하는 테스트**

```js
// core.sim.test.js
test('resume after 1 missed: trough = concentration from pre-stop doses only', () => {
  const s = C.simulateResume('wegovy', { baseMg: 1, gapWeeks: 1, resumeMg: 1 });
  assert.equal(s.resumeDay, 14);
  near(C.resumeStats('wegovy', s).troughPct, C.pct('wegovy', C.concAt('wegovy', s.doses.filter(d => d.day <= 0), 14), 2.4), 0.01);
});
test('lower resume dose recovers later', () => {
  const r = m => C.resumeStats('wegovy', C.simulateResume('wegovy', { baseMg: 1, gapWeeks: 1, resumeMg: m })).recoveryWeeks;
  assert.ok(r(1) < r(.5) && r(.5) < r(.25));
});
test('re-escalation reaches baseMg', () => { const s = C.simulateResume('wegovy', { baseMg: 1, gapWeeks: 2, resumeMg: .25 }); assert.equal(s.doses.at(-1).mg, 1); });
// core.ticks.test.js
const T = (lo, hi) => { const t = C.niceTicks(lo, hi, C.PCT_STEPS, C.PCT_MINOR); return [t.step, t.minor]; };
test('pct ticks per spec', () => { assert.deepEqual(T(12, 31), [2.5, .5]); assert.deepEqual(T(18, 24), [1, .2]); assert.deepEqual(T(0, 120), [20, 5]); });
test('kg ticks', () => assert.deepEqual([C.niceTicks(87.8, 88.6, C.KG_STEPS, C.KG_MINOR).step], [.1]));
test('dayTicks', () => { assert.deepEqual(C.dayTicks(140), { step: 28, minor: 7 }); assert.deepEqual(C.dayTicks(30), { step: 7, minor: 1 }); assert.deepEqual(C.dayTicks(7), { step: 1, minor: null }); });
```

(정상상태에서의 누락은 Task 1 기준값의 증량 중 누락과 이력이 달라 같은 수치가 아니므로, 기대값을 모델 식으로 직접 계산해 비교한다.)

- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(glp1): resume simulation and adaptive ticks`

---

### Task 4: Project1 CSV·메모 태그·백업

**Files:**
- Create: `glp1/io.js`, `glp1/tests/io.test.js`

**Interfaces:**
- Consumes: `G1Core.dn`, `isoOf`, `DRUGS`
- Produces:
  - 상태 형태: `State = { v:1, drug:'wegovy'|'mounjaro', unit:'max'|'current', drugs: { wegovy: Plan, mounjaro: Plan }, weights: Weight[] }`, `Plan = { start: iso|null, weekday: 0-6|null, doses: {date:iso, mg:number}[] }`, `Weight = { date:iso, weight:number|null, waist:number|null, memo:string }`
  - `emptyState() -> State`
  - `parseP1Csv(text) -> {records: Weight[], skipped: number}` — BOM 제거, 헤더 정확히 `date,weight_kg,waist_cm,memo`가 아니면 `Error('체중 기록 CSV 형식이 아닙니다')`, 따옴표·쉼표·줄바꿈 셀(Project1 `csvRows`와 같은 규칙), 날짜 유효성, 체중·허리·메모 모두 비면 건너뜀. 메모는 `stripDoseTag` 적용
  - `importWeights(existing: Weight[], text, startIso) -> {weights, added, excludedBefore, skipped}` — `date < startIso` 행 제외, 같은 날짜는 파일 값(빈 칸은 기존 유지, Project1 `mergeRecords` 규칙)
  - `DOSE_TAG = '💉'`, `doseTag(drug, mg) -> '💉위고비 0.5mg'`, `stripDoseTag(memo) -> string` — ` | 💉`부터 끝까지 제거, 메모가 `💉`로 시작하면 빈 문자열
  - `exportP1Csv(weights, drug, doses) -> string` — `﻿` + 헤더 + CRLF, 날짜순. 투약일 메모 = `memo ? memo + ' | ' + tag : tag`. 체중 기록 없는 투약일은 `date,,,tag` 행 추가. 숫자는 `toFixed(1)`. 셀 인용 규칙은 Project1 `csvCell`
  - `toBackup(state) -> string` JSON `{app:'glp1Sim', v:1, state}`; `fromBackup(text) -> State` — app이 다르면 `Error('이 앱의 백업 파일이 아닙니다')`, `normalizeState` 통과
  - `normalizeState(raw) -> State` — 모르는 필드 버림, 각 약의 doses에서 `DRUGS[drug].steps`에 없는 mg·잘못된 날짜 제거, 날짜순·같은 날짜 하나
  - `loadState(storage) / saveState(storage, state)` — 키 `glp1Sim.v1`, 파싱 실패 시 `emptyState()`

- [ ] **Step 1: 실패하는 테스트**

```js
const csv = '﻿date,weight_kg,waist_cm,memo\r\n2026-09-20,93.0,,전\r\n2026-09-28,92.1,101.0,"아침, 공복"\r\n2026-10-05,91.5,,기록 | 💉위고비 0.25mg\r\n,,,\r\n';
test('import filters before start, strips tag, keeps comma memo', () => {
  const r = IO.importWeights([], csv, '2026-09-27');
  assert.equal(r.excludedBefore, 1);
  assert.deepEqual(r.weights.map(w => w.memo), ['아침, 공복', '기록']);
});
test('wrong header rejected', () => assert.throws(() => IO.parseP1Csv('a,b\n1,2'), /형식이 아닙니다/));
test('export round trip with Project1 header and dose-only row', () => {
  const out = IO.exportP1Csv([{ date: '2026-09-28', weight: 92.1, waist: null, memo: '아침, 공복' }], 'wegovy', [{ date: '2026-09-27', mg: .25 }, { date: '2026-09-28', mg: .25 }]);
  assert.ok(out.startsWith('﻿date,weight_kg,waist_cm,memo\r\n'));
  assert.ok(out.includes('2026-09-27,,,💉위고비 0.25mg'));
  assert.ok(out.includes('2026-09-28,92.1,,"아침, 공복 | 💉위고비 0.25mg"'));
  assert.equal(IO.parseP1Csv(out).records.find(r => r.date === '2026-09-28').memo, '아침, 공복');
});
test('stripDoseTag', () => { assert.equal(IO.stripDoseTag('💉마운자로 5mg'), ''); assert.equal(IO.stripDoseTag('a | 💉위고비 1mg'), 'a'); assert.equal(IO.stripDoseTag('a'), 'a'); });
test('backup rejects other app, drops off-label mg', () => {
  assert.throws(() => IO.fromBackup('{"app":"weight"}'), /백업 파일이 아닙니다/);
  const s = IO.emptyState(); s.drugs.wegovy.doses = [{ date: '2026-10-01', mg: .75 }, { date: '2026-09-27', mg: .25 }];
  assert.deepEqual(IO.fromBackup(IO.toBackup(s)).drugs.wegovy.doses, [{ date: '2026-09-27', mg: .25 }]);
});
```

- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `node --test glp1/tests/` 전체 pass
- [ ] **Step 5: 커밋** — `feat(glp1): Project1 CSV import/export, dose memo tag, backup`

---

### Task 5: 투약 기록 조작 함수

**Files:**
- Modify: `glp1/io.js`, `glp1/tests/io.test.js`

**Interfaces:**
- Produces (모두 새 State를 반환, 원본 불변):
  - `setPlan(state, drug, {start, weekday})`
  - `fillStandard(state, drug, todayIso)` — start부터 todayIso까지 weekday 기준 매주 회차를 `stdMgAt`로 채움(기존 같은 날짜는 유지)
  - `upsertDose(state, drug, {date, mg}, oldDate?)` — oldDate가 있으면 그 회차를 옮김, 같은 날짜는 교체, mg가 steps에 없으면 `Error('라벨에 없는 용량')`
  - `removeDose(state, drug, date)`, `toggleToday(state, drug, todayIso)` — 오늘 회차가 있으면 삭제, 없으면 마지막 용량(없으면 steps[0])으로 추가
  - `upsertWeight(state, {date, weight, memo})`, `removeWeight(state, date)`
  - `dosesAsDays(plan) -> {day, mg}[]` (core 입력용)

- [ ] **Step 1: 실패하는 테스트** — `upsertDose`로 순서 뒤섞어 3건 넣으면 날짜순, 같은 날짜 두 번이면 1건(나중 mg), 0.75 거부, `fillStandard`(2026-09-27 일요일, today 2026-11-29) → 10건이고 마지막 mg 1, `toggleToday` 두 번이면 원상태
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(glp1): dose and weight log operations`

---

### Task 6: 차트 모듈 + 앱 셸 + 농도 차트(A)

**Files:**
- Create: `glp1/chart.js`, `glp1/index.html`, `glp1/vendor/chart.umd.js`, `glp1/tests/ui-smoke.js`

**Interfaces:**
- Consumes: `G1Core`, `G1IO`
- Produces:
  - `G1Chart.series(canvas, {datasets, kind:'pct'|'kg', decor}) -> handle` — X축 linear(일 번호), Y축은 `fitRange` + `niceTicks`로 보이는 구간에 맞춰 매 갱신마다 다시 계산. 주눈금 격자 실선, 보조눈금 점선(`setLineDash([2,3])`, 옅은 색)은 플러그인으로. X 눈금은 `dayTicks` + 라벨 `M/D`
  - `decor`: `{bands:[{from,to,label,current}], today:number, doseMarks:number[], missMarks:number[]}`
  - `G1Chart.link(handles, {fullMin, fullMax})` — 공유 X 범위. 포인터 이벤트: 두 손가락 거리 변화 = 두 손가락 중점 기준 X 확대·축소(최소 폭 7일, 최대 = 전체), 한 손가락 끌기 = 이동(범위 밖으로 못 나감), 300ms 안 두 번 탭 = 전체 보기. 데스크톱 휠도 같은 확대. 캔버스에 `touch-action: pan-y`(세로 스크롤은 페이지에 맡김)
  - `handle.update(datasets, decor)`
- 화면(이 태스크): 헤더(약물 토글은 다음 태스크), 요약 카드 4개, 농도 차트 A(표준 기준선 회색 점선, 내 곡선 파란 실선, 현재 용량 유지 예측 파란 점선 8주, 용량 띠, 오늘선, ▼/✕), 단위 토글(최대 유지용량 기준 / 현재 용량 기준), 하단 면책 문구, 버전 표시 `버전 1.0.0`(Capacitor 안이면 ` (안드로이드 앱)`). 표시 범위는 spec 6.2. 곡선 샘플 간격 0.25일
- 디자인: 목업(`목업 · 가상 데이터` 화면)의 톤 유지. frontend-design 스킬 참고

- [ ] **Step 1: 실패하는 스모크 작성** — `ui-smoke.js`: Playwright로 `file://.../glp1/index.html` 열기(뷰포트 390×844), 콘솔 오류 0. localStorage에 목업 시나리오(0.25×4, 0.5 유지, 11/8 누락) 주입 후 새로고침, 오늘을 `2026-11-29`로 고정(`page.clock.setFixedTime`). 확인: 카드 텍스트에 `6주차` 포함, 면책 문구 존재. CDP `Input.dispatchTouchEvent`로 차트 중앙 두 손가락 벌리기(간격 100→300px) 후 `window.__g1.charts.conc.scales.y` 주눈금 간격이 확대 전보다 작음, 체중 없음이면 체중 차트 숨김. 빈 상태(기록 없음)로도 콘솔 오류 0, 카드 `-`
- [ ] **Step 2: 실패 확인** — `node glp1/tests/ui-smoke.js` → 파일 없음 실패
- [ ] **Step 3: Chart.js 4.x UMD를 `npm pack chart.js@4`에서 꺼내 `glp1/vendor/chart.umd.js`로 복사, `chart.js`·`index.html` 구현.** 디버그 핸들 `window.__g1 = {charts}` 노출
- [ ] **Step 4: 통과 확인** — `node glp1/tests/ui-smoke.js` → `OK`, 스크린샷 `scratchpad`에 저장해 눈으로 확인
- [ ] **Step 5: 커밋** — `feat(glp1): concentration chart with pinch zoom and adaptive ticks`

---

### Task 7: 투약 기록 입력과 약물 토글

**Files:**
- Modify: `glp1/index.html`, `glp1/tests/ui-smoke.js`

**Interfaces:**
- Consumes: Task 5 함수, `loadState/saveState`
- 화면: 약물 토글 [위고비 | 마운자로](선택 상태 저장, 약마다 기록 분리), 시작일·요일 입력, [표준 일정으로 채우기], 회차 목록(날짜·용량 선택 상자, 삭제, 누락 칸은 목록에 ✕ 회색 행), [회차 추가], 오늘 투약 토글. 모든 변경은 즉시 저장 + 차트·카드 갱신

- [ ] **Step 1: 스모크에 추가** — 마운자로로 전환 → 차트 띠 라벨에 `15mg`, 위고비 기록은 그대로. 시작일 2026-09-27 + 채우기 → 회차 10개. 새로고침 후에도 유지
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `node --test glp1/tests/ && node glp1/tests/ui-smoke.js`
- [ ] **Step 5: 커밋** — `feat(glp1): dose log input and drug toggle`

---

### Task 8: 단약·재개 시뮬레이터와 누락 가이드

**Files:**
- Modify: `glp1/index.html`, `glp1/tests/ui-smoke.js`

**Interfaces:**
- Consumes: `simulateResume`, `resumeStats`, `controlDoses`, `G1Chart.series`/`link`(시뮬레이터 차트는 독립 링크)
- 화면: 기준 용량(기본 = 마지막 투약 용량, 없으면 steps[0]), 공백 주수 1·2·3·4·5주 이상(5 = gapWeeks 5), 재개 용량 체크(기준 용량 이하 steps 전부, 기본 체크: 같은 용량·한 단계 아래·시작 용량). 차트: 단약 2주 전 ~ 재개 후 12주, 용량별 색 + 단약 안 함(회색). 표: 재개 용량 | 재개 직전 % | 재개 후 첫 최고 % | 회복(주) (`null` → `16주 내 미회복`)
- 누락 가이드: 약별 라벨 기준 문구(spec 6.6 그대로, 출처 "미국 라벨"/"유럽 라벨" 표기), 경고 박스(Global Constraints 문구), 실무 기준표 4행. 행을 누르면 시뮬레이터의 공백 주수·재개 용량 체크가 그 행 조건으로 설정(1주 → 같은 용량, 2주 → 같은+한 단계 아래, 3–4주 → 3주 + 한 단계 아래, 5주 이상 → 5 + 시작 용량)

- [ ] **Step 1: 스모크에 추가** — 위고비 1.0 기준, 공백 1주: 표에 3행, 회복 주수가 1.0 < 0.5 < 0.25 순. 가이드 "5주 이상" 행 누르면 공백 5·시작 용량만 체크. 경고 문구 존재
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(glp1): resume simulator and missed-dose guide`

---

### Task 9: 체중 기록과 체중 차트(C)

**Files:**
- Modify: `glp1/index.html`, `glp1/tests/ui-smoke.js`

**Interfaces:**
- Consumes: `importWeights`, `exportP1Csv`, `upsertWeight`, `removeWeight`, `G1Chart.series(kind:'kg')`, `G1Chart.link([conc, weight])`
- 화면: 체중 입력(날짜 기본 오늘, 시작일 이전 날짜는 입력 거부), 기록 목록 수정·삭제, [Project1 기록 불러오기](파일 선택 → 결과 토스트 `N건 추가 · 투약 전 기록 M건 제외 · 잘못된 행 K건`), [Project1용 내보내기](파일명 `glp1-weight-YYYY-MM-DD.csv`; Capacitor면 Project2와 같이 Filesystem+Share 플러그인으로 공유). 체중 차트: 기록이 있을 때만 농도 차트 바로 아래, 일별 점 + 7일 평균선, X 범위 연동
- 시작일이 없으면 불러오기 버튼 비활성 + 안내 `먼저 투약 시작일을 입력하세요`

- [ ] **Step 1: 스모크에 추가** — Task 4 테스트의 CSV를 파일 입력으로 넣음 → 토스트에 `투약 전 기록 1건 제외`, 체중 차트 보임, 두 손가락 확대 후 두 차트 `scales.x.min`이 같음
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(glp1): weight log, Project1 CSV, linked weight chart`

---

### Task 10: PWA·백업·문서

**Files:**
- Create: `glp1/sw.js`, `glp1/manifest.json`, `glp1/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `CHANGELOG.md`, `README.md`
- Modify: `glp1/index.html`

**Interfaces:**
- `sw.js`: Project1 `weight/sw.js`와 같은 캐시 우선 전략, `CACHE = 'glp1-sim-v1'`, ASSETS에 `index.html, core.js, io.js, chart.js, vendor/chart.umd.js, manifest.json, icons/*`
- `manifest.json`: name `GLP-1 농도`, short_name `GLP-1 농도`, start_url/scope `./`, display standalone, portrait, lang ko, 아이콘 3종(Project1 형식)
- 설정 영역: 전체 백업 내보내기/불러오기(`toBackup`/`fromBackup`, 불러오기 전 확인창 `현재 기록을 백업 파일로 바꿉니다`), 모든 기록 삭제(`초기화` 입력 확인, Project1과 같은 방식)
- 아이콘: 주사기/곡선 모티프 단순 도형, Python Pillow로 생성
- `CHANGELOG.md`: `## 1.0.0 — 2026-11-29` 아래 기능 목록. `README.md`: 기능, 데이터 저장 위치, 설치(PWA 주소 `https://hschoi1206.github.io/project3/glp1/`), 버전 올리는 법(4곳), 테스트 명령, Project1 메모 덮어쓰기 주의(Project1에서 같은 날짜 메모를 나중에 바꾼 경우 내보내기 파일이 덮어씀)

- [ ] **Step 1: 스모크에 추가** — `navigator.serviceWorker`는 file://에서 안 되므로 `npx http-server glp1 -p 8123`로 띄워 등록 확인, 백업 내보내기 → 초기화 → 불러오기 후 회차 수 동일
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(glp1): PWA, backup, docs, changelog`

---

### Task 11: Android APK

**Files:**
- Create: `apk/package.json`, `apk/package-lock.json`, `apk/capacitor.config.json`, `apk/.gitignore`, `apk/res/values/styles.xml`, `apk/res/values/app_colors.xml`, `apk/res/values/ic_launcher_background.xml`, `apk/res/mipmap-*/ic_launcher*.png`, `apk/README.md`, `.github/workflows/android-apk.yml`

**Interfaces:**
- Project1 `apk/`와 워크플로를 기준으로 바꿀 값만: name `glp1-sim-apk`, version `1.0.0`, `copy-web`이 `../glp1/` 의 `index.html core.js io.js chart.js vendor manifest.json icons`를 `www/`로 복사, capacitor `appId io.github.hschoi1206.glp1`, `appName GLP-1 농도`, `android.backgroundColor` = 앱 배경색, `adjustMarginsForEdgeToEdge: "auto"`. `styles.xml`·`app_colors.xml`은 Project1 v1.0.1 방식(앱 배경이 밝으면 Project2 방식: 밝은 바 + 어두운 아이콘). 의존성: `@capacitor/android`·`core`·`cli` 7.6.11, `filesystem` 7.1.9, `share` 7.0.4
- 워크플로: paths `glp1/**, apk/**, .github/workflows/android-apk.yml`, 테스트 단계 `node --test glp1/tests/` 추가(APK 빌드 전), 산출물 `glp1-sim-<버전>.apk`, Release `v<버전>`, 키 별칭 `weight`

- [ ] **Step 1: 워크플로 문법 확인** — `npx --yes @action-validator/cli .github/workflows/android-apk.yml` (불가하면 YAML 파싱만: `node -e "require('yaml')"` 대신 `python3 -c "import yaml,sys;yaml.safe_load(open(sys.argv[1]))" .github/workflows/android-apk.yml`)
- [ ] **Step 2: 로컬 확인** — `cd apk && npm install && npm run copy-web && ls www` → 파일 7종
- [ ] **Step 3: push 후 Actions 빌드 확인** — Secrets 없으면 "빌드 확인만" 경고로 성공해야 함
- [ ] **Step 4: 커밋** — `feat(apk): Capacitor Android build for GLP-1 app v1.0.0`
