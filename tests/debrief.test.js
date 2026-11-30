import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import flow from '../src/data/process_flow.json' with {type: 'json'};
import {applyAction, createLot} from '../src/systems/runsheet.js';
import {createPersistence} from '../src/systems/storage.js';
import {registerCases} from '../src/systems/caseRegistry.js';
import {TOUR_STEPS} from '../src/systems/easyTour.js';
import {validateDebriefRules} from '../src/systems/contentContract.js';
import {
  computeMetrics, selectFeedback, buildDebriefPacket, sanitizeDebrief, ruleBasedDebrief, debriefReady, logRow, logCsv,
  reflectionReport, SIMULATOR_NOTICE, LOG_HEADERS, DEBRIEF_PROMPT, playKey,
} from '../src/systems/debrief.js';
import {playThrough} from './flowHelpers.js';

const case001 = JSON.parse(readFileSync(new URL('../src/data/content/cases/case-001.json', import.meta.url), 'utf8'));
registerCases([case001]);
const at = '2026-11-30T09:00:00Z';
const go = (s, a) => applyAction(s, flow, a, at);

function easyDone(choice) {
  let s = go(createLot(), {type: 'set-mode', mode: 'easy'});
  for (const step of TOUR_STEPS) {
    if (step.stageId) s = go(s, {type: 'tour-run', stepId: step.id});
    s = go(s, {type: 'tour-quiz', stepId: step.id});
    s = go(s, {type: 'tour-answer', stepId: step.id, choice: choice ?? step.quiz.answer});
    s = go(s, {type: 'tour-next', stepId: step.id});
  }
  return s;
}
function hardRushed() {
  let s = go(go(createLot(), {type: 'set-mode', mode: 'hard'}), {type: 'case-start', caseId: 'case-001'});
  s = go(s, {type: 'case-judge', causeId: 'overrun', basis: []});
  s = go(s, {type: 'case-act', actionId: 'furnace-pm'});
  s = go(s, {type: 'case-investigate', investigationId: 'reference-check'});
  s = go(s, {type: 'case-judge', causeId: 'bias', basis: ['ref-reads-thick']});
  s = go(s, {type: 'case-act', actionId: 'recalibrate-remeasure'});
  return go(s, {type: 'case-prevent', ids: ['ref-check-after-cal']});
}

// 테스트용 규칙 (계약을 지키는지도 확인)
const RULES = [
  {id: 'quiz-great', kind: 'good', metric: 'quizScore', op: 'gte', value: 0.8, message: '퀴즈를 잘 풀었다.'},
  {id: 'quiz-low', kind: 'improve', metric: 'quizScore', op: 'lt', value: 0.5, message: '퀴즈 해설을 다시 읽자.'},
  {id: 'no-basis', kind: 'improve', metric: 'unsupportedJudgments', op: 'gt', value: 0, priority: 1, message: '근거 없이 판정했다. 증거부터 모으자.'},
  {id: 'decoy', kind: 'improve', metric: 'pickedDecoy', op: 'eq', value: true, priority: 2, message: '그럴듯한 가짜 원인에 먼저 끌렸다.'},
  {id: 'slow', kind: 'improve', metric: 'minutesToJudgment', op: 'gt', value: 60, message: '판정까지 오래 걸렸다.'},
  {id: 'fixed', kind: 'good', metric: 'actionFixedCause', op: 'eq', value: true, message: '결국 원인을 고쳤다.'},
  {id: 'extra-1', kind: 'improve', metric: 'wrongJudgments', op: 'gte', value: 1, priority: 3, message: '틀린 판정이 1회 있었다.'},
  {id: 'extra-2', kind: 'improve', metric: 'evidenceCount', op: 'lt', value: 2, priority: 4, message: '증거가 부족했다.'},
];

test('테스트용 규칙도 계약을 지킨다', () => {
  assert.deepEqual(validateDebriefRules({version: 1, rules: RULES}).errors, []);
});

test('지표: 모드별로 계산되는 것만, 계약서 지표 이름으로', () => {
  const easy = computeMetrics(easyDone());
  assert.equal(easy.mode, 'easy');
  assert.equal(easy.quizScore, 1);
  assert.equal(easy.evidenceCount, undefined, '하드 지표는 이지에 없다');
  const hard = computeMetrics(hardRushed());
  assert.equal(hard.unsupportedJudgments, 1);
  assert.equal(hard.pickedDecoy, true);
  assert.equal(hard.minutesToJudgment, 20);
  assert.equal(hard.quizScore, undefined);
  const normal = computeMetrics(playThrough({initial: go(createLot(), {type: 'set-mode', mode: 'normal'}), acknowledge: true}).state);
  assert.equal(normal.rollbackUsed, false);
  assert.equal(typeof normal.outOfSpecSteps, 'number');
});

test('규칙 선택: 모드·조건·우선순위, 종류별 상한(칭찬 2, 개선 3)', () => {
  const hard = selectFeedback(computeMetrics(hardRushed()), RULES);
  assert.deepEqual(hard.map(i => i.id), ['fixed', 'no-basis', 'decoy', 'extra-1'], '개선은 우선순위 순으로 3개까지');
  const easy = selectFeedback(computeMetrics(easyDone()), RULES);
  assert.deepEqual(easy.map(i => i.id), ['quiz-great']);
  assert.deepEqual(selectFeedback({mode: 'lab'}, RULES), []);
});

test('AI 문장 검증: 패킷에 없는 숫자를 넣으면 그 항목은 원문으로, 빠진 항목도 원문으로', () => {
  const s = hardRushed();
  const items = selectFeedback(computeMetrics(s), RULES);
  const packet = buildDebriefPacket(s, items);
  assert.ok(!JSON.stringify(packet).includes('bias'), '패킷에 정답 원인 없음');
  const ai = JSON.stringify({items: [
    {id: 'fixed', text: '마지막에는 원인을 제대로 고치셨어요.'},
    {id: 'no-basis', text: '근거 없이 판정한 적이 1번 있었어요. 다음엔 증거부터 모아 보세요.'},
    {id: 'decoy', text: '가짜 원인에 끌린 확률이 73%였습니다.'},
  ]});
  const out = sanitizeDebrief(ai, packet);
  assert.equal(out.items[0].text, '마지막에는 원인을 제대로 고치셨어요.');
  assert.match(out.items[1].text, /1번/, '지표에 있는 숫자 1은 허용');
  assert.equal(out.items[2].text, items[2].message, '지어낸 73% → 원문');
  assert.match(out.items[2].reverted, /73/);
  assert.equal(out.items[3].text, items[3].message, '빠진 항목 → 원문');
});

test('디브리핑 기록: 엔진이 고른 항목과 정확히 같아야 하고, 마치기 전에는 불가', () => {
  const s = hardRushed();
  const items = selectFeedback(computeMetrics(s));
  const done = go(s, {type: 'debrief', source: 'rules', ...ruleBasedDebrief(buildDebriefPacket(s, items))});
  assert.equal(done.debrief.items.length, items.length);
  assert.throws(() => go(s, {type: 'debrief', source: 'ai', items: [...items, {id: 'made-up', text: '칭찬'}].map(i => ({id: i.id, text: 'x'}))}), /엔진이 고른/);
  const unfinished = go(go(createLot(), {type: 'set-mode', mode: 'hard'}), {type: 'case-start', caseId: 'case-001'});
  assert.equal(debriefReady(unfinished, flow), false);
  assert.throws(() => go(unfinished, {type: 'debrief', source: 'rules', items: []}), /아직/);
});

test('학습 성찰 리포트에는 항상 "시뮬레이터 기반"이 들어간다', () => {
  for (const s of [easyDone(), hardRushed()]) {
    const r = reflectionReport(s);
    assert.match(r.title, /시뮬레이터 기반/);
    assert.equal(r.notice, SIMULATOR_NOTICE);
    assert.match(r.notice, /시뮬레이터 기반/);
  }
  assert.match(DEBRIEF_PROMPT, /새로운 지적·칭찬·조언·사실을 추가하지 않는다/);
});

test('보고서용 CSV: 요청된 열(모드·사례·퀴즈·증거 수·근거 없는 판정·판정까지 시간)', () => {
  const rows = [logRow(easyDone(0), at), logRow(hardRushed(), at)];
  const csv = logCsv(rows);
  const [header, easyLine, hardLine] = csv.split('\n');
  assert.equal(header, LOG_HEADERS.join(','));
  for (const h of ['모드', '사례', '퀴즈 정답', '증거 수', '근거 없는 판정 횟수', '판정까지 시간(분)']) assert.ok(header.includes(h), h);
  assert.equal(easyLine, `${at},easy,,${TOUR_STEPS[0].quiz.answer === 0 ? 1 : 0},${TOUR_STEPS.length},,,,`);
  assert.match(hardLine, /,hard,case-001,,,1,1,20,\d+$/);
  assert.notEqual(playKey(easyDone()), playKey(hardRushed()));
});

test('디브리핑은 저장 후 불러오기에서도 그대로', () => {
  const data = {};
  const storage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: k => { delete data[k]; }};
  const p = createPersistence(() => storage, flow);
  p.load();
  let live = createLot();
  const record = a => { p.record(a, at); live = applyAction(live, flow, a, at); };
  record({type: 'set-mode', mode: 'easy'});
  for (const step of TOUR_STEPS) {
    if (step.stageId) record({type: 'tour-run', stepId: step.id});
    record({type: 'tour-quiz', stepId: step.id});
    record({type: 'tour-answer', stepId: step.id, choice: step.quiz.answer});
    record({type: 'tour-next', stepId: step.id});
  }
  const items = selectFeedback(computeMetrics(live));
  record({type: 'debrief', source: 'rules', ...ruleBasedDebrief(buildDebriefPacket(live, items))});
  const {state, notice} = createPersistence(() => storage, flow).load();
  assert.equal(notice, null);
  assert.deepEqual(state.debrief, live.debrief);
});
