# 모드 규칙 스위치 (src/data/difficulty.json)

코드는 모드 이름으로 분기하지 않고 `rulesFor(state)`(src/systems/difficulty.js)로 아래 값을 읽는다. `defaults`는 모드 선택 이전의 기존 게임 동작이라서, 모드가 없는 기존 저장 데이터도 똑같이 재생된다. 각 모드는 바꿀 값만 적는다.

| 스위치 | 허용 값 | 기본(기존) | 이지 | 노멀 | 하드 | 자유 실험실 |
|---|---|---|---|---|---|---|
| `recipe.prefill` 입력칸 초기값 | target / blank | target | target | **blank** | **blank** | target |
| `recipe.locked` 레시피 고정 | true/false | false | **true** | false | false | false |
| `alignment.showNumbers` 정렬 오차 숫자 | live / after-exposure / never | live | live | **after-exposure** | **after-exposure** | live |
| `metrology.autoMeasure` 자동 계측 | true/false | false | **true** | false | false | false |
| `tryChange.enabled` 조건 바꿔보기 | true/false | false | **true** | false | false | false |
| `tour.enabled` 이지 투어 진행 | true/false | false | **true** | false | false | false |
| `cases.enabled` 하드 사례 진행 | true/false | false | false | false | **true** | false |
| `rework.sameOperation` 같은 공정 재실행 | true/false | true | **false** | true | true | true |
| `rework.photoRestartLimit` 포토 재작업 횟수 | 정수 / null(무제한) | null | **0** | null | null | null |
| `rework.rollbackLimit` 다른 공정 되돌리기 | 정수 / null(무제한) | 0 | 0 | **1** | 0 | 0 |
| `hold.autoOnFail` 불합격 시 자동 HOLD | true/false | false | false | **true** | false | false |
| `guidance.nextStepHint` 다음 할 일 안내 | true/false | true | true | true | **false** | true |
| `guidance.showSpecVerdict` 합격/불합격 표시 | true/false | true | true | true | **false** | true |

새 스위치를 추가할 때는 `RULE_SCHEMA`(difficulty.js), `defaults`, 이 표를 함께 고친다. 형식이 틀리면 앱이 시작할 때와 `npm test`에서 오류가 난다.

## 코드 연결 현황

| 스위치 | 읽는 곳 | 상태 |
|---|---|---|
| `recipe.prefill`, `recipe.locked` | src/ui/processPanels.js `parameters()` | 연결됨 |
| `alignment.showNumbers` | src/ui/alignment.js `bindAlignment()` (노광 기록에는 항상 정렬값 표시) | 연결됨 |
| `rework.sameOperation` | src/systems/runsheet.js execute | 연결됨 |
| `rework.photoRestartLimit` | src/systems/runsheet.js `canRestartPhoto()` | 연결됨 |
| `rework.rollbackLimit` | src/systems/runsheet.js `rollbackOptions()` / `rollback` 동작, src/ui/rollbackPanel.js | 연결됨 |
| `hold.autoOnFail` | src/systems/runsheet.js `applyAction()` 후처리 | 연결됨 |
| `tour.enabled`, `metrology.autoMeasure`, `tryChange.enabled` | src/systems/easyTour.js | 연결됨 |
| `cases.enabled` | src/systems/hardCase.js, src/ui/casePanel.js | 연결됨 |
| `guidance.nextStepHint`, `guidance.showSpecVerdict` | 하드 모드 일반 진행 화면 | 미연결 (사례 화면은 원래 안내 없음) |

되돌리기는 각 단계의 첫 공정을 처음 실행하기 직전 상태를 저장해 두고 웨이퍼 상태만 복원한다. 장비 상태(계측 드리프트·교정), 감점, 재작업 수, 기록 이력은 유지하고(이전 기록은 superseded 표시) 재작업 감점을 붙인다. 돌발 상황 퀘스트·운영 캠페인 Lot에서는 쓸 수 없다.
