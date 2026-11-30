# 콘텐츠 데이터 계약서 (CONTRACTS.md)

계약 버전: **1** · 최종 수정: 2026-11-29 · 관리: 팀원 A(엔진)

이 문서는 팀원 B가 쓰는 콘텐츠 파일과 엔진 사이의 약속이다. B는 이 문서만 보고 `src/data/content/` 아래 파일을 작성하고, 엔진은 이 형식만 읽는다. 형식이 바뀌면 이 문서와 `version` 값을 함께 올린다.

## 0. 공통 규칙

### 파일 위치

| 파일 | 내용 | 장 |
|---|---|---|
| `src/data/content/easy_steps.json` | 이지 투어 단계 | 1 |
| `src/data/content/personas.json` | 부서 캐릭터 | 2 |
| `src/data/content/cases/case-001.json`, `case-002.json` … | 하드 사례 (파일 하나에 사례 하나) | 3 |
| `src/data/content/debrief_rules.json` | 디브리핑 피드백 규칙 | 4 |
| `docs/content-notes.md` | B의 작업 메모, 출처, "검증 필요" 목록 (형식 자유) | – |

B는 위 파일만 수정한다. 엔진 쪽에서 이 파일을 고쳐야 하면 커밋 메시지에 이유를 남긴다.

### 검사 방법

```bash
npm run check:content   # 콘텐츠만 빠르게 검사. 틀린 파일·필드 경로·이유를 한 줄씩 보여준다
npm test                # 전체 테스트 (콘텐츠 검사 포함). main에 합치기 전에 반드시 통과
```

출력 예: `✗ [easy_steps.json] steps[3].quiz.answer: 정답 보기의 번호(0~3, 첫 보기가 0)여야 합니다 (현재: 4)`

- `✗` 오류: 고칠 때까지 테스트가 실패한다.
- `⚠` 경고: 테스트는 통과한다. "아직 없는 공정/부서"처럼 완성 전에 채울 항목이다.

### 모든 파일에 공통

- 최상위는 객체이고 `"version": 1`이 있어야 한다. 메모용 `"$comment"` 필드는 어느 파일 최상위에나 넣을 수 있다(엔진은 무시).
- 문서에 없는 필드를 넣으면 오류다. 오타(`explian`)를 잡기 위해서다.
- **id 규칙**: 소문자 영문·숫자·하이픈만 (`oven-log`, `ref-reads-thick`). 같은 파일 안에서 중복 금지.
- 문자열 필드는 비워 둘 수 없다.
- 물리 수치나 공정 지식이 불확실하면 지어내지 말고 `docs/content-notes.md`에 "검증 필요"와 출처를 적는다.

### 엔진과 AI의 역할 (콘텐츠를 쓸 때 꼭 알아야 할 것)

- **정답·채점은 엔진만 한다.** `trueCause`, `answer`, `fixes`, `good`, `refutedBy` 같은 정답 정보는 AI에게 넘어가지 않는다. AI는 플레이어가 확인한 증거와, 엔진이 이미 내린 판정 결과만 받아 대사를 연기한다.
- `hidden.fact`(부서가 숨긴 사정)는 플레이어가 `unlockBy` 조사를 마친 뒤에만 AI 프롬프트에 들어간다.
- 따라서 `claim`, `concedeLine`, `tone`, `bias`는 AI가 읽고 말투·방향을 잡는 **지시문**이고, `evidence.text`, `explain`, `why`, `message`는 화면에 그대로(또는 AI가 다듬어서) 보이는 **본문**이다.

## 1. easy_steps.json — 이지 투어 단계

이지 모드는 단계마다 **설명 → 실행(정답 레시피 고정) → 단면 전후 비교 → 퀴즈** 순서로 진행한다. 배열 순서가 곧 투어 순서다.

```json
{
  "version": 1,
  "steps": [
    {
      "id": "field-oxide",
      "processGroup": {"number": 2, "name": "산화"},
      "stageId": "field-oxide",
      "title": "Field 산화: 소자 사이를 갈라 놓는 두꺼운 산화막",
      "explain": ["문장 1", "문장 2", "문장 3"],
      "quiz": {
        "question": "질문",
        "options": ["보기0", "보기1", "보기2", "보기3"],
        "answer": 1,
        "why": "해설"
      },
      "tryChange": {"operationId": "field-oxidation", "param": "ambient", "value": "dry", "note": "바꾸면 무엇이 달라지는지"}
    }
  ]
}
```

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `id` | ✓ | id | 단계 id. 진행 저장과 퀴즈 로그에 쓰인다. 보통 `stageId`와 같게 쓴다 |
| `processGroup.number` | ✓ | 1~8 | 8대 공정 번호 |
| `processGroup.name` | ✓ | 문자열 | 아래 표의 이름과 **글자까지 똑같이** |
| `stageId` | ✓ | 문자열 또는 `null` | 실행할 공정 스테이지(아래 표). 실행 없는 설명 단계(패키징)만 `null` |
| `title` | ✓ | 문자열 | 화면 제목 |
| `explain` | ✓ | 문자열 2~3개 | 설명 문장. 한 항목에 한 문장 권장 |
| `quiz.question` | ✓ | 문자열 | 질문 |
| `quiz.options` | ✓ | 문자열 정확히 4개 | 보기. 서로 달라야 함 |
| `quiz.answer` | ✓ | 0~3 | 정답 보기 번호. **첫 보기가 0** |
| `quiz.why` | ✓ | 문자열 | 정답 해설 (맞혀도 틀려도 보여줌) |
| `tryChange` | | 객체 | "조건 바꿔보기". 엔진이 상태를 복제해 이 값으로 한 번 더 실행해 보여주고 원래대로 되돌린다 |
| `tryChange.operationId` | ✓* | 문자열 | 그 스테이지 안의 공정 id(아래 표). 한 스테이지에 공정이 여럿이고 같은 키(`minutes` 등)를 함께 쓰기 때문에 필요 |
| `tryChange.param` | ✓* | 문자열 | 그 공정의 레시피 파라미터 키(아래 표) |
| `tryChange.value` | ✓* | 숫자 또는 선택지 | 허용 범위(min~max) 안의 숫자, 또는 선택지 중 하나. 정답값과 같으면 경고 |
| `tryChange.note` | ✓* | 문자열 | 무엇이 달라지는지 안내 |

\* `tryChange`를 쓸 때만 필수.

### 8대 공정 번호와 이름

| number | name | 이 프로그램의 스테이지 |
|---|---|---|
| 1 | 웨이퍼 제조 | `clean` (웨이퍼 입고 + RCA 세정) |
| 2 | 산화 | `field-oxide`, `gate-oxide` |
| 3 | 포토 | `active-photo` (`gate-photo-etch`, `contact`, `metal-photo-etch`에도 포토 포함) |
| 4 | 식각 | `field-etch` (`gate-photo-etch`, `contact`, `metal-photo-etch`에도 식각 포함) |
| 5 | 증착·이온주입 | `poly-film`, `source-drain`, `contact`(층간 절연막) |
| 6 | 금속배선 | `metal-film`, `metal-photo-etch` |
| 7 | EDS | `electrical-test` |
| 8 | 패키징 | 없음 (`stageId: null`, 설명만) |

한 스테이지를 여러 단계에서 다뤄도 된다(예: 포토 설명과 식각 설명을 따로). 8대 공정이 모두 한 번 이상 나오지 않으면 경고가 뜬다.

### 공정별로 바꿀 수 있는 파라미터 (`tryChange.operationId`, `param`)

| stageId | operationId | param: 허용 범위 (정답값) |
|---|---|---|
| `field-oxide` | `field-oxidation` | `temperatureC`: 920~1100 °C (1000)<br>`timeMinutes`: 1~240 분 (60)<br>`ambient`: dry / wet (wet) |
| `active-photo` | `active-hmds` | `treatment`: apply / skip (apply) |
| `active-photo` | `active-spin` | `rpm`: 1000~6000 rpm (3000) |
| `active-photo` | `active-exposure` | `dose`: 10~300 mJ/cm² (100)<br>`offsetXUm`: -8~8 µm (0)<br>`offsetYUm`: -8~8 µm (0)<br>`rotationDeg`: -5~5 ° (0) |
| `active-photo` | `active-develop` | `seconds`: 5~180 초 (60) |
| `field-etch` | `active-boe` | `minutes`: 0.01~20 분 (5.16) |
| `gate-oxide` | `gate-oxidation` | `temperatureC`: 920~1100 °C (1000)<br>`timeMinutes`: 1~120 분 (20)<br>`ambient`: dry / wet (dry) |
| `poly-film` | `poly-deposition` | `temperatureC`: 580~650 °C (620)<br>`minutes`: 0.1~120 분 (20)<br>`zoneSpreadC`: 0~15 °C (1) |
| `gate-photo-etch` | `gate-hmds` | `treatment`: apply / skip (apply) |
| `gate-photo-etch` | `gate-spin` | `rpm`: 1000~6000 rpm (3000) |
| `gate-photo-etch` | `gate-exposure` | `dose`: 10~300 mJ/cm² (100)<br>`offsetXUm`: -8~8 µm (0)<br>`offsetYUm`: -8~8 µm (0)<br>`rotationDeg`: -5~5 ° (0) |
| `gate-photo-etch` | `gate-develop` | `seconds`: 5~180 초 (60) |
| `gate-photo-etch` | `gate-poly-etch` | `minutes`: 0.01~20 분 (2.25) |
| `source-drain` | `sd-implant` | `energyKeV`: 10~100 keV (50)<br>`doseCm2`: 1e13~5e15 cm⁻² (1e15) |
| `source-drain` | `sd-anneal` | `temperatureC`: 900~1100 °C (1000)<br>`seconds`: 5~120 초 (30) |
| `contact` | `ild-deposition` | `temperatureC`: 350~450 °C (400)<br>`minutes`: 0.1~120 분 (10)<br>`zoneSpreadC`: 0~15 °C (1) |
| `contact` | `contact-hmds` | `treatment`: apply / skip (apply) |
| `contact` | `contact-spin` | `rpm`: 1000~6000 rpm (3000) |
| `contact` | `contact-exposure` | `dose`: 10~300 mJ/cm² (100)<br>`offsetXUm`: -8~8 µm (0)<br>`offsetYUm`: -8~8 µm (0)<br>`rotationDeg`: -5~5 ° (0) |
| `contact` | `contact-develop` | `seconds`: 5~180 초 (60) |
| `contact` | `contact-etch` | `minutes`: 0.01~20 분 (5.9) |
| `metal-film` | `al-deposition` | `powerW`: 50~500 W (200)<br>`minutes`: 0.1~120 분 (5)<br>`rotation`: on / off (on) |
| `metal-photo-etch` | `metal-hmds` | `treatment`: apply / skip (apply) |
| `metal-photo-etch` | `metal-spin` | `rpm`: 1000~6000 rpm (3000) |
| `metal-photo-etch` | `metal-exposure` | `dose`: 10~300 mJ/cm² (100)<br>`offsetXUm`: -8~8 µm (0)<br>`offsetYUm`: -8~8 µm (0)<br>`rotationDeg`: -5~5 ° (0) |
| `metal-photo-etch` | `metal-develop` | `seconds`: 5~180 초 (60) |
| `metal-photo-etch` | `metal-etch` | `minutes`: 0.01~20 분 (1.91) |

`clean`, `electrical-test`와 세정·스트립 공정은 바꿀 파라미터가 없다.

## 2. personas.json — 부서 캐릭터

부서마다 한 명. 하드 모드 책임 공방 회의에서 AI가 이 캐릭터를 연기한다.

```json
{
  "version": 1,
  "personas": [
    {"role": "PE", "name": "박서준 책임", "tone": "말투 한 줄", "bias": "평소 치우친 관점 한 줄"}
  ]
}
```

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `role` | ✓ | `PE`/`EE`/`MET`/`QA`/`PC` | 공정 / 설비 / 계측 / 품질보증 / 생산관리. 부서당 1명 |
| `name` | ✓ | 문자열 | 화면에 보이는 이름·직급 (실존 인물 이름 금지) |
| `tone` | ✓ | 문자열 | 말투 한 줄 (AI 지시문) |
| `bias` | ✓ | 문자열 | 평소 치우친 관점 한 줄 (AI 지시문). 사례별 주장은 사례 파일의 `claim`에 쓴다 |

다섯 부서가 모두 없으면 경고가 뜬다.

## 3. cases/case-XXX.json — 하드 사례

파일 이름은 `case-` + 세 자리 숫자(`case-001.json`)이고 `id`도 파일 이름과 같아야 한다. 이상이 생긴 Lot에서 시작해 **조사 → 판정 → 조치 → 재측정 → 재발 방지** 순으로 진행한다.

```json
{
  "version": 1,
  "id": "case-001",
  "title": "사례 제목",
  "symptom": "플레이어가 처음 보는 이상 현상",
  "baseIncident": "INCIDENT-001",
  "trueCause":  {"id": "bias",    "label": "짧은 이름", "detail": "설명"},
  "decoyCause": {"id": "overrun", "label": "짧은 이름", "detail": "설명"},
  "investigations": [
    {"id": "reference-check", "label": "기준 시료 측정", "minutes": 20, "cost": 50, "engineCheck": "reference",
     "evidence": {"id": "ref-reads-thick", "text": "조사로 알게 되는 사실", "pointsTo": "bias"}}
  ],
  "departments": [
    {"role": "MET", "claim": "처음 주장",
     "hidden": {"fact": "숨긴 사정", "unlockBy": ["reference-check"]},
     "refutedBy": ["ref-reads-thick"],
     "concedeLine": "설득됐을 때 대사 방향"}
  ],
  "actions": [
    {"id": "recalibrate-remeasure", "label": "조치 이름", "fixes": "bias", "engineDisposition": "remeasure"}
  ],
  "prevention": [
    {"id": "ref-check-after-cal", "label": "방지책", "good": true, "why": "이유"}
  ]
}
```

### 최상위

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `id` | ✓ | `case-001` 형식 | 파일 이름과 같게 |
| `title` | ✓ | 문자열 | 사례 제목 |
| `symptom` | ✓ | 문자열 | 시작 화면에 보이는 증상. **원인을 암시하지 않게** 쓴다 |
| `baseIncident` | ✓ | `"INCIDENT-001"` / `"INCIDENT-002"` / `null` | 기존 퀘스트 엔진을 재사용할지. `null`이면 데이터만으로 진행하는 새 사례 |
| `trueCause` | ✓ | 원인 객체 | 참 원인. 엔진만 안다 |
| `decoyCause` | ✓ | 원인 객체 | 그럴듯한 가짜 원인. `trueCause`와 id가 달라야 함 |
| `investigations` | ✓ | 2개 이상 | 조사 목록 |
| `departments` | ✓ | 2~5개 | 회의에 나오는 부서 |
| `actions` | ✓ | 2개 이상 | 조치 선택지. 참 원인을 고치는 조치가 하나 이상 있어야 함 |
| `prevention` | ✓ | 2개 이상 | 재발 방지 선택지. `good: true`가 하나 이상 있어야 함 |

**원인 객체**: `id`(id), `label`(짧은 이름), `detail`(설명). `baseIncident`가 있으면 `id`는 그 엔진이 아는 원인 중 하나여야 한다:

| baseIncident | 원인 id | 조사 `engineCheck` | 조치 `engineDisposition` |
|---|---|---|---|
| `INCIDENT-001` | `bias`, `overrun`, `local` | `reference`, `log`, `map` | `remeasure`, `use-as-is`, `scrap` |
| `INCIDENT-002` | `contact-residue`, `metal-open`, `probe-contact` | `history`, `contact-chain`, `metal-continuity`, `probe-reseat` | `reseat-retest`, `scrap-contact`, `scrap-metal`, `ship-as-is` |

### investigations[] — 조사

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `id` | ✓ | id | 조사 id (`hidden.unlockBy`가 가리킴) |
| `label` | ✓ | 문자열 | 버튼 이름 |
| `minutes` | ✓ | 0 이상 숫자 | 차감되는 가상 시간(분) |
| `cost` | ✓ | 0 이상 숫자 | 차감되는 비용 (기존 운영 캠페인 예산 단위) |
| `engineCheck` | | 위 표의 검사 id | `baseIncident` 사례에서 기존 엔진 검사를 실제로 실행할 때. 화면의 측정 수치는 엔진이 만들고, `evidence.text`는 그 해석 문장으로 보인다. **엔진 결과와 모순되지 않게** 쓴다 |
| `evidence.id` | ✓ | id | 증거 id. 사례 전체에서 중복 금지 (`refutedBy`가 가리킴) |
| `evidence.text` | ✓ | 문자열 | 조사로 알게 되는 사실. 결론("그러므로 계측기 문제다")이 아니라 관찰 사실만 쓴다 |
| `evidence.pointsTo` | ✓ | 원인 id 또는 `null` | 이 증거가 어느 원인 쪽을 가리키는지(가짜 원인을 배제하는 증거는 참 원인 쪽). 판단에 도움이 안 되는 증거는 `null`. 엔진이 근거 강도·조사 효율 채점에 쓰고, 플레이어와 AI에게는 보이지 않는다. 참 원인을 가리키는 증거가 하나 이상 있어야 한다 |

조사 하나는 증거 하나를 준다. 아무것도 알려주지 않는 조사도 "특이 사항 없음" 같은 증거 문장을 갖는다.

### departments[] — 부서 입장

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `role` | ✓ | `PE`/`EE`/`MET`/`QA`/`PC` | 사례 안에서 부서당 1번. 성격은 personas.json에서 가져옴 |
| `claim` | ✓ | 문자열 | 회의 시작 시 주장 (AI 지시문) |
| `hidden` | ✓ | 객체 또는 `null` | 숨긴 사정. 없으면 `null` |
| `hidden.fact` | ✓* | 문자열 | 숨긴 사실. 공개 전에는 AI에게도 전달되지 않는다 |
| `hidden.unlockBy` | ✓* | 조사 id 1개 이상 | **이 중 하나라도** 마치면 공개 |
| `refutedBy` | ✓ | 증거 id 배열 | 플레이어가 이 중 하나를 그 부서에 제시하면 엔진이 "반박 성공"으로 판정. 빈 배열이면 어떤 증거로도 설득되지 않음(주장이 맞는 부서라면 정상, 경고만 뜸) |
| `concedeLine` | ✓ | 문자열 | 반박당했을 때 대사 방향 (AI 지시문) |

\* `hidden`이 객체일 때만.

### actions[] — 조치

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `id` | ✓ | id | |
| `label` | ✓ | 문자열 | 버튼 이름 |
| `fixes` | ✓ | 원인 id 또는 `null` | 이 조치가 해결하는 원인(`trueCause.id` 또는 `decoyCause.id`). 아무것도 못 고치면 `null` |
| `engineDisposition` | | 위 표의 처분 id | `baseIncident` 사례에서 기존 엔진의 처분·재측정 흐름을 그대로 쓸 때 |

### prevention[] — 재발 방지

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `id` | ✓ | id | |
| `label` | ✓ | 문자열 | 선택지 문장 |
| `good` | ✓ | `true`/`false` | 적절한 방지책인지 (엔진이 채점) |
| `why` | ✓ | 문자열 | 왜 적절한지/아닌지. 디브리핑에 보여줌 |

## 4. debrief_rules.json — 디브리핑 피드백 규칙

엔진이 플레이 로그에서 아래 지표를 계산하고, 조건(`metric op value`)이 참인 규칙을 고른다. AI는 고른 규칙의 `message`를 자연스러운 문장으로 다듬기만 한다(내용을 바꾸거나 새 지적을 추가하지 않는다).

```json
{
  "version": 1,
  "rules": [
    {"id": "judged-without-evidence", "kind": "improve", "metric": "unsupportedJudgments",
     "op": "gt", "value": 0, "modes": ["hard"], "priority": 1, "message": "피드백 문장"}
  ]
}
```

| 필드 | 필수 | 형식 | 설명 |
|---|---|---|---|
| `id` | ✓ | id | |
| `kind` | ✓ | `"good"` / `"improve"` | 칭찬 / 개선점 |
| `metric` | ✓ | 아래 지표 이름 | 대소문자까지 정확히 |
| `op` | ✓ | `lt` `lte` `gt` `gte` `eq` `neq` | 미만 / 이하 / 초과 / 이상 / 같음 / 다름. 숫자가 아닌 지표는 `eq`, `neq`만 |
| `value` | ✓ | 지표와 같은 자료형 | 비교할 값 |
| `modes` | | 모드 배열 | 이 규칙을 적용할 모드. 생략하면 그 지표가 계산되는 모든 모드. 지표가 계산되지 않는 모드를 넣으면 오류 |
| `priority` | | 1~9 | 작을수록 먼저 보여줌. 생략 시 5. 엔진은 종류별로 우선순위 높은 규칙 몇 개만 보여준다 |
| `message` | ✓ | 문자열 | 피드백 본문. "무엇을 했는지 → 다음엔 어떻게" 구조 권장 |

여러 조건을 묶는 규칙(AND/OR)은 계약 1판에 없다. 필요하면 A에게 요청한다.

### 사용할 수 있는 지표

모드 값: `easy`(이지), `normal`(노멀), `hard`(하드), `lab`(자유 실험실). 이 표는 엔진 코드(`src/systems/contentContract.js`의 `METRICS`)와 자동으로 대조된다.

| 지표 | 자료형 | 계산되는 모드 | 뜻 |
|---|---|---|---|
| `mode` | 문자열 | easy, normal, hard, lab | 현재 모드 (easy/normal/hard/lab) |
| `caseId` | 문자열 | hard | 하드 사례 id (예: case-001) |
| `quizCorrect` | 숫자 | easy | 맞힌 퀴즈 수 |
| `quizTotal` | 숫자 | easy | 푼 퀴즈 수 |
| `quizScore` | 숫자 | easy | 퀴즈 정답률 0~1 |
| `tryChangeCount` | 숫자 | easy | 조건 바꿔보기를 실행한 횟수 |
| `outOfSpecSteps` | 숫자 | normal, hard | 스펙을 벗어난 채 진행한 공정 수 |
| `reworkCount` | 숫자 | normal, hard | 포토 재작업 횟수 |
| `rollbackUsed` | true/false | normal | 다른 공정 되돌리기(1회)를 썼는지 |
| `measurementsSkipped` | 숫자 | normal, hard | 계측을 건너뛰고 서명하려 한 횟수 |
| `evidenceCount` | 숫자 | hard | 확보한 증거 수 |
| `investigationCount` | 숫자 | hard | 실행한 조사 수 |
| `investigationMinutes` | 숫자 | hard | 조사에 쓴 가상 시간(분) |
| `investigationCost` | 숫자 | hard | 조사에 쓴 비용 |
| `unsupportedJudgments` | 숫자 | hard | 근거 증거 없이 원인을 판정한 횟수 |
| `wrongJudgments` | 숫자 | hard | 틀린 원인으로 판정한 횟수 |
| `minutesToJudgment` | 숫자 | hard | 사례 시작부터 최종 판정까지 가상 시간(분) |
| `judgedCorrectly` | true/false | hard | 최종 판정이 참 원인과 일치했는지 |
| `pickedDecoy` | true/false | hard | 한 번이라도 가짜 원인(decoyCause)으로 판정했는지 |
| `actionFixedCause` | true/false | hard | 선택한 조치가 참 원인을 해결했는지 |
| `goodPreventionCount` | 숫자 | hard | 고른 재발 방지책 중 good=true 수 |
| `badPreventionCount` | 숫자 | hard | 고른 재발 방지책 중 good=false 수 |
| `hiddenUnlocked` | 숫자 | hard | 공개시킨 부서 숨긴 사정 수 |
| `departmentsPersuaded` | 숫자 | hard | 증거로 설득(반박 성공)한 부서 수 |
| `departmentsTotal` | 숫자 | hard | 사례에 등장한 부서 수 |
| `scoreConclusion` | 숫자 | hard | 평가: 결론 정확도 0~100 |
| `scoreEvidence` | 숫자 | hard | 평가: 근거 강도 0~100 |
| `scoreAction` | 숫자 | hard | 평가: 조치 결과 0~100 |
| `scoreEfficiency` | 숫자 | hard | 평가: 조사 효율 0~100 |
| `scorePersuasion` | 숫자 | hard | 평가: 설득 0~100 |

## 5. 변경 이력

| 날짜 | 버전 | 내용 |
|---|---|---|
| 2026-11-30 | 1 (보완) | 사례 증거에 `pointsTo` 필수 추가 (근거 강도·조사 효율 채점용). 사례 파일이 아직 없을 때 추가 |
| 2026-11-29 | 1 | 최초 확정. 초안 대비 변경: 모든 파일을 `{version, ...}` 객체로 감쌈, easy_steps에 `id`·`title`·`tryChange.operationId` 추가, 원인을 `{id,label,detail}` 객체로 정함, 사례에 `engineCheck`·`engineDisposition`(기존 INCIDENT 연결) 추가, `hidden`은 부서당 객체 1개 또는 `null`, 디브리핑 규칙에 `kind`·`modes`·`priority` 추가 |
