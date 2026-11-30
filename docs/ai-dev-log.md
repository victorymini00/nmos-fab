# 생성형 AI 활용 개발 기록

공모전 보고서 "생성형 AI 활용" 파트의 근거 자료. 작업마다 날짜, 요청, AI가 한 일, 검증 방법, AI가 틀렸다가 바로잡은 점을 남긴다.

## 2026-11-29 · 콘텐츠 데이터 계약서와 형식 검사기

- **요청**: 팀원 B가 바로 콘텐츠를 쓸 수 있도록 데이터 계약서(docs/CONTRACTS.md), 예시가 든 템플릿 4종, 계약 형식 검사 테스트를 만든다.
- **AI가 한 일**: 저장소 구조와 process_flow.json, INCIDENT 001·002 엔진의 원인·검사·처분 id를 읽고 계약 초안을 확정. 의존성 없는 검사기(src/systems/contentContract.js), 검사 CLI(`npm run check:content`), 템플릿(easy_steps / personas / cases/case-001 / debrief_rules), 테스트 13개 추가. 계약서의 파라미터 표·엔진 id 표·지표 표는 코드에서 생성.
- **검증**: `npm test` 123개 통과(기존 110 + 신규 13), `npm run build` 성공. 일부러 틀린 데이터(보기 3개, answer 4, 없는 stageId, 오타 필드, 끊긴 증거 id 등)를 넣어 오류 메시지가 필드 경로를 정확히 가리키는지 테스트로 확인. case-001 예시 문장이 INCIDENT-001 엔진의 로그·기준 시료 결과와 모순되지 않는지 코드로 대조.
- **바로잡은 점**: 처음에는 조건 바꿔보기를 `stageId + param`으로만 지정했는데, 한 스테이지 안에서 여러 공정이 같은 키를 쓴다(contact 스테이지의 `minutes`가 ILD 증착 10분과 Contact 식각 5.9분 두 가지)는 것을 계약서 표를 생성하다 발견해 `operationId`를 필수로 추가. 지표 표 대조 테스트가 다른 표의 행까지 읽던 정규식도 해당 절로 범위를 좁혀 수정.
