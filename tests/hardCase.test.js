import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import flow from '../src/data/process_flow.json' with {type: 'json'};
import {applyAction, createLot} from '../src/systems/runsheet.js';
import {createPersistence} from '../src/systems/storage.js';
import {registerCases, getCase} from '../src/systems/caseRegistry.js';
import {caseMetrics, caseView, evaluateCase} from '../src/systems/hardCase.js';
import {validateCase, METRICS} from '../src/systems/contentContract.js';

const case001 = JSON.parse(readFileSync(new URL('../src/data/content/cases/case-001.json', import.meta.url), 'utf8'));

// INCIDENT-002 재사용 사례와, 기존 엔진 없이 데이터만으로 진행하는 사례 (테스트용)
const case900 = {
  version: 1, id: 'case-900', title: '완성된 칩이 안 켜진다', symptom: '전기적 테스트에서 OPEN.', baseIncident: 'INCIDENT-002',
  trueCause: {id: 'probe-contact', label: '프로브 접촉 불량', detail: 'd'},
  decoyCause: {id: 'contact-residue', label: 'Contact 잔사', detail: 'd'},
  investigations: [
    {id: 'reseat', label: '프로브 재접촉', minutes: 5, cost: 10, engineCheck: 'probe-reseat', evidence: {id: 'reseat-ok', text: '다시 대니 정상', pointsTo: 'probe-contact'}},
    {id: 'chain', label: '체인 저항', minutes: 30, cost: 80, engineCheck: 'contact-chain', evidence: {id: 'chain-normal', text: '체인 저항 정상', pointsTo: 'probe-contact'}},
    {id: 'history', label: '이력', minutes: 10, cost: 0, engineCheck: 'history', evidence: {id: 'history-clean', text: '이력 특이 없음', pointsTo: null}},
  ],
  departments: [
    {role: 'PE', claim: 'Contact 식각이 덜 됐다', hidden: null, refutedBy: ['chain-normal'], concedeLine: '인정'},
    {role: 'EE', claim: '테스터는 정상이다', hidden: {fact: '프로브 카드 교체 주기를 넘겼다', unlockBy: ['reseat']}, refutedBy: ['reseat-ok'], concedeLine: '인정'},
  ],
  actions: [
    {id: 'reseat-retest', label: '재접촉 후 재측정', fixes: 'probe-contact', engineDisposition: 'reseat-retest'},
    {id: 'scrap', label: '폐기', fixes: 'contact-residue', engineDisposition: 'scrap-contact'},
  ],
  prevention: [
    {id: 'pm-card', label: '프로브 카드 교체 주기 관리', good: true, why: 'w'},
    {id: 'etch-more', label: 'Contact 식각 시간 증가', good: false, why: 'w'},
  ],
};
const case901 = {...structuredClone(case900), id: 'case-901', baseIncident: null,
  investigations: case900.investigations.map(({engineCheck, ...rest}) => rest),
  actions: case900.actions.map(({engineDisposition, ...rest}) => rest)};

registerCases([case001, case900, case901]);
const at = '2026-11-30T07:00:00Z';
const go = (s, a) => applyAction(s, flow, a, at);
const hardLot = () => go(createLot(), {type: 'set-mode', mode: 'hard'});
const start = id => go(hardLot(), {type: 'case-start', caseId: id});

test('테스트용 사례도 콘텐츠 계약을 지킨다', () => {
  assert.deepEqual(validateCase(case900, 'cases/case-900.json').errors, []);
  assert.deepEqual(validateCase(case901, 'cases/case-901.json').errors, []);
});

test('case-001: 시뮬레이터가 실제로 이상 Lot을 만들고 HOLD한 상태에서 시작한다', () => {
  const s = start('case-001');
  assert.equal(s.incident.id, 'INCIDENT-001');
  assert.equal(s.incident.cause, 'bias', '숨은 원인은 사례의 참 원인');
  assert.equal(s.incident.phase, 'hold');
  const oxidation = s.records.find(r => r.operationId === 'field-oxidation');
  assert.equal(oxidation.measurement.pass, false, '계측 결과가 규격 밖');
  assert.equal(s.case.phase, 'investigate');
  assert.equal(s.case.minutes, 0);
});

test('조사: 시간·비용 차감, 증거 확보, 숨긴 사정 공개, 기존 엔진 검사 실행', () => {
  let s = start('case-001');
  s = go(s, {type: 'case-investigate', investigationId: 'reference-check'});
  assert.deepEqual(s.case.evidence, ['ref-reads-thick']);
  assert.equal(s.case.minutes, 20);
  assert.equal(s.case.cost, 50);
  assert.deepEqual(s.case.unlocked, ['MET'], 'MET의 숨긴 사정 공개');
  assert.equal(s.records.at(-1).operationId, 'metrology-reference', '기존 기준 시료 측정 실행');
  assert.ok(s.case.done[0].result, '엔진 관측값 저장');
  assert.throws(() => go(s, {type: 'case-investigate', investigationId: 'reference-check'}), /이미/);
  s = go(s, {type: 'case-investigate', investigationId: 'furnace-log'});
  assert.equal(s.records.at(-1).operationId, 'incident-log');
});

test('공개 전에는 숨긴 사정·정답 정보가 화면용 데이터에 없다', () => {
  const s = start('case-001');
  const view = caseView(s);
  const text = JSON.stringify(view);
  assert.equal(view.departments.find(d => d.role === 'MET').hidden, null);
  for (const secret of ['pointsTo', 'refutedBy', 'fixes', '"good"', 'unlockBy', 'trueCause', 'concedeLine', '기준 시료 점검을 한 번도']) {
    assert.ok(!text.includes(secret), `${secret}가 노출됨`);
  }
});

test('증거 제시: 그 부서 주장을 반박하는 증거일 때만 설득된다', () => {
  let s = start('case-001');
  s = go(s, {type: 'case-investigate', investigationId: 'furnace-log'});
  assert.throws(() => go(s, {type: 'case-present', role: 'MET', evidenceId: 'ref-reads-thick'}), /확보하지 않은/);
  s = go(s, {type: 'case-present', role: 'MET', evidenceId: 'log-normal'});
  assert.deepEqual(s.case.persuaded, []);
  s = go(s, {type: 'case-present', role: 'PE', evidenceId: 'log-normal'});
  assert.deepEqual(s.case.persuaded, ['PE']);
  assert.throws(() => go(s, {type: 'case-present', role: 'PE', evidenceId: 'log-normal'}), /이미 설득/);
});

// 모범 풀이: 필요한 조사 2개 → 두 부서 설득 → 근거 2개로 판정 → 교정 후 재측정 → 좋은 방지책
function bestPlay() {
  let s = start('case-001');
  s = go(s, {type: 'case-investigate', investigationId: 'reference-check'});
  s = go(s, {type: 'case-investigate', investigationId: 'furnace-log'});
  s = go(s, {type: 'case-present', role: 'MET', evidenceId: 'ref-reads-thick'});
  s = go(s, {type: 'case-present', role: 'PE', evidenceId: 'log-normal'});
  s = go(s, {type: 'case-judge', causeId: 'bias', basis: ['ref-reads-thick', 'log-normal']});
  s = go(s, {type: 'case-act', actionId: 'recalibrate-remeasure'});
  return go(s, {type: 'case-prevent', ids: ['ref-check-after-cal']});
}

test('모범 풀이는 5항목 모두 100점, 교정 후 재측정은 실제 엔진 수치로 규격 안', () => {
  const s = bestPlay();
  assert.equal(s.case.phase, 'closed');
  assert.deepEqual(
    {conclusion: s.case.evaluation.conclusion, evidence: s.case.evaluation.evidence, action: s.case.evaluation.action, efficiency: s.case.evaluation.efficiency, persuasion: s.case.evaluation.persuasion, total: s.case.evaluation.total},
    {conclusion: 100, evidence: 100, action: 100, efficiency: 100, persuasion: 100, total: 100});
  assert.match(s.case.actions[0].verification, /교정 후 재측정 평균 [\d.]+ nm · 규격 안/);
  assert.equal(s.records.find(r => r.operationId === 'field-oxidation' && !r.superseded).measurement.pass, true);
});

test('서두른 풀이: 증거 없이 가짜 원인 판정 → 조치 실패 → 다시 판정하면 감점이 쌓인다', () => {
  let s = start('case-001');
  s = go(s, {type: 'case-judge', causeId: 'overrun', basis: []});
  s = go(s, {type: 'case-act', actionId: 'furnace-pm'});
  assert.equal(s.case.phase, 'investigate', '해결 안 되면 조사로 돌아감 (게임 오버 없음)');
  assert.match(s.case.actions[0].verification, /남아 있습니다/);
  s = go(s, {type: 'case-investigate', investigationId: 'five-point-map'});
  s = go(s, {type: 'case-investigate', investigationId: 'reference-check'});
  s = go(s, {type: 'case-investigate', investigationId: 'furnace-log'});
  s = go(s, {type: 'case-present', role: 'PE', evidenceId: 'map-uniform'});
  s = go(s, {type: 'case-judge', causeId: 'bias', basis: ['ref-reads-thick']});
  s = go(s, {type: 'case-act', actionId: 'recalibrate-remeasure'});
  s = go(s, {type: 'case-prevent', ids: ['ref-check-after-cal', 'shorten-oxidation']});
  const e = s.case.evaluation;
  assert.equal(e.conclusion, 70, '틀린 판정 1회 -30');
  assert.equal(e.evidence, 30, '근거 1/2 = 50, 근거 없는 판정 1회 -20');
  assert.equal(e.action, Math.round(0.7 * 65 + 0.3 * 75), '두 번째 조치로 해결 65, 방지책 100-25');
  assert.equal(e.efficiency, 85, '필요 2개보다 1개 더 조사');
  assert.equal(e.persuasion, 0, '설득 0/2, 실패 제시 1회');
  const m = caseMetrics(s);
  assert.equal(m.wrongJudgments, 1);
  assert.equal(m.unsupportedJudgments, 1);
  assert.equal(m.pickedDecoy, true);
  assert.equal(m.badPreventionCount, 1);
  assert.equal(m.minutesToJudgment, 45, '조사 15 + 20 + 10분');
  for (const key of Object.keys(m)) assert.ok(key in METRICS, `디브리핑 지표 목록에 없는 이름: ${key}`);
});

test('INCIDENT-002 재사용 사례: 전기적 테스트 OPEN에서 시작하고 기존 검사가 실제로 실행된다', () => {
  let s = start('case-900');
  assert.equal(s.incident.id, 'INCIDENT-002');
  assert.equal(s.incident.phase, 'hold');
  s = go(s, {type: 'case-investigate', investigationId: 'reseat'});
  assert.equal(s.records.at(-1).operationId, 'incident2-check');
  assert.deepEqual(s.case.unlocked, ['EE']);
});

test('기존 엔진 없이 데이터만으로 진행하는 사례도 끝까지 간다', () => {
  let s = start('case-901');
  assert.equal(s.incident, null);
  s = go(s, {type: 'case-investigate', investigationId: 'reseat'});
  s = go(s, {type: 'case-judge', causeId: 'probe-contact', basis: ['reseat-ok']});
  s = go(s, {type: 'case-act', actionId: 'reseat-retest'});
  s = go(s, {type: 'case-prevent', ids: ['pm-card']});
  assert.equal(s.case.phase, 'closed');
  assert.equal(s.case.evaluation.evidence, 50, '참 원인 증거 2개 중 1개만 근거');
});

test('하드 모드가 아니거나 새 Lot이 아니면 사례를 시작할 수 없다', () => {
  const normal = go(createLot(), {type: 'set-mode', mode: 'normal'});
  assert.throws(() => go(normal, {type: 'case-start', caseId: 'case-001'}), /하드 모드/);
  assert.throws(() => go(start('case-001'), {type: 'case-start', caseId: 'case-001'}), /새 Lot/);
  assert.throws(() => go(hardLot(), {type: 'case-start', caseId: 'case-404'}), /찾을 수 없습니다/);
  assert.throws(() => go(hardLot(), {type: 'case-judge', causeId: 'bias', basis: []}), /진행 중인 사례/);
});

test('사례 진행은 저장 후 불러오기에서 같은 점수로 재생된다', () => {
  const data = {};
  const storage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: k => { delete data[k]; }};
  const p = createPersistence(() => storage, flow);
  p.load();
  const actions = [{type: 'set-mode', mode: 'hard'}, {type: 'case-start', caseId: 'case-001'},
    {type: 'case-investigate', investigationId: 'reference-check'}, {type: 'case-judge', causeId: 'bias', basis: ['ref-reads-thick']},
    {type: 'case-act', actionId: 'recalibrate-remeasure'}, {type: 'case-prevent', ids: ['ref-check-after-cal']}];
  let live = createLot();
  for (const a of actions) { p.record(a, at); live = applyAction(live, flow, a, at); }
  const {state, notice} = createPersistence(() => storage, flow).load();
  assert.equal(notice, null);
  assert.deepEqual(state.case.evaluation, live.case.evaluation);
  assert.ok(getCase('case-001'));
});

test('평가는 같은 기록에 대해 항상 같은 점수 (결정론)', () => {
  const s = bestPlay();
  assert.deepEqual(evaluateCase(s.case, case001), s.case.evaluation);
});

test('사례 화면 HTML은 종료 전에는 정답·숨긴 사정을 담지 않고, 종료 후에 공개한다', async () => {
  const {casePanelHtml} = await import('../src/ui/casePanel.js');
  let s = start('case-001');
  s = go(s, {type: 'case-investigate', investigationId: 'furnace-log'});
  const during = casePanelHtml(s);
  for (const secret of ['기준 시료 점검을 한 번도', '실제 원인', '부적절', case001.prevention[0].why]) assert.ok(!during.includes(secret), `${secret} 노출`);
  const closed = casePanelHtml(bestPlay());
  assert.match(closed, /실제 원인/);
  assert.match(closed, /기준 시료 점검을 한 번도/);
});
