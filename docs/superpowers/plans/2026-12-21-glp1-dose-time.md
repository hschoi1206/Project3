# v1.2.0 투약 시각 반영 — 계획

**목표:** 투약 기록에 시각(HH:MM)을 넣어 약물량 곡선이 시간 단위로 맞게 움직이게 한다. "지금 투약" 한 번으로 현재 시각 기록, 과거 기록은 시각을 다시 입력·조정.

## 결정 (2026-12-21)
1. 시각 미입력 기록은 **00:00** 가정 (v1.1.0 결과와 동일). 목록에 "미입력" 표시 + 일괄 적용 버튼
2. "지금 투약"은 **바로 기록**하고 알림에서 **되돌리기** 제공
3. 오늘 기록이 있으면 다시 눌러 **취소하는 토글 유지** (취소도 되돌리기 가능)

## 원칙: 달력은 정수 일, 약물량만 소수 일
- 기록: `{ date, mg, time? }`, `time`은 기기 현지 시각 `HH:MM` (선택)
- `IO.dosesAsDays`가 유일한 변환점: `day = dn(date) + (시×60+분)/1440`
- 달력 로직(`missedSlots`, `nextDoseDay`, 날짜 표시)은 내부에서 정수 일로 내림 → 저녁 기록이 다음 날로 밀리지 않음
- `isoOf`는 반올림 → 내림(정수 입력에는 결과 동일)
- 약동학 식은 이미 시간(h) 단위라 수정 없음

## 작업
| # | 파일 | 내용 | 검증 |
|---|---|---|---|
| 1 | core.js | `isoOf` 내림, `missedSlots`·`nextDoseDay` 정수 일, `dayTicks` 3일 이하 6시간 눈금, `timeFrac`, `sampleTimes`(투약 후 3일은 1시간 간격 + 투약 시점) | `core.time.test.js` |
| 2 | io.js | `time` 정규화(백업 호환), `upsertDose` time, `toggleToday(…, time)`, `applyTimeToMissing`, `dosesAsDays` 소수 일, CSV 태그에 시각 | `io.time.test.js` |
| 3 | chart.js | 최소 확대 7일 → 1일, 시간 라벨(`6시`), 보조눈금 소수 허용 | ui-smoke |
| 4 | index.html | "지금 투약" + 되돌리기 알림, 기록 행 시각 입력, 미입력 일괄 적용, 다음 예정일 시각, 예측·감량 첫 투약이 직전 시각을 이어받음 | ui-smoke |
| 5 | 버전 | 1.2.0: `apk/package.json`, `APP_VERSION`, `sw.js` CACHE v8, CHANGELOG, README | 테스트 전체 통과 |
