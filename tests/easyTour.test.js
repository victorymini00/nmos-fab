import {test} from 'node:test';
import assert from 'node:assert/strict';
import flow from '../src/data/process_flow.json' with {type: 'json'};
import {applyAction, createLot, currentTask, tourContext} from '../src/systems/runsheet.js';
import {createPersistence} from '../src/systems/storage.js';
import {applyTourAction, tourState, currentStep, previewTryChange, tourScore, TOUR_STEPS} from '../src/systems/easyTour.js';
import {validateEasySteps} from '../src/systems/contentContract.js';

const at = '2026-11-30T06:00:00Z';
const ctx = tourContext(flow, at);
const easyLot = () => applyAction(createLot(), flow, {type: 'set-mode', mode: 'easy'}, at);
const quiz = {question: 'q', options: ['a', 'b', 'c', 'd'], answer: 2, why: 'w'};

// 테스트용 단계: 8대 공정 전부 + 같은 스테이지 두 번 + 설명만 있는 패키징
const STEPS = [
  {id: 'clean', processGroup: {number: 1, name: '웨이퍼 제조'}, stageId: 'clean', title: 't', explain: ['a', 'b'], quiz},
  {id: 'field-oxide', processGroup: {number: 2, name: '산화'}, stageId: 'field-oxide', title: 't', explain: ['a', 'b'], quiz,
    tryChange: {operationId: 'field-oxidation', param: 'ambient', value: 'dry', note: 'n'}},
  {id: 'active-photo', processGroup: {number: 3, name: '포토'}, stageId: 'active-photo', title: 't', explain: ['a', 'b'], quiz},
  {id: 'gate-etch', processGroup: {number: 4, name: '식각'}, stageId: 'gate-photo-etch', title: 't', explain: ['a', 'b'], quiz},
  {id: 'gate-etch-again', processGroup: {number: 4, name: '식각'}, stageId: 'gate-photo-etch', title: 't', explain: ['a', 'b'], quiz},
  {id: 'eds', processGroup: {number: 7, name: 'EDS'}, stageId: 'electrical-test', title: 't', explain: ['a', 'b'], quiz},
  {id: 'package', processGroup: {number: 8, name: '패키징'}, stageId: null, title: 't', explain: ['a', 'b'], quiz},
];
const go = (s, type, extra = {}) => applyTourAction(s, flow, {type, stepId: currentStep(s, STEPS).id, ...extra}, ctx, STEPS);

test('테스트용 단계 데이터도 콘텐츠 계약을 지킨다', () => {
  assert.deepEqual(validateEasySteps({version: 1, steps: STEPS}, flow).errors, []);
});

test('설명 → 실행 → 비교 → 퀴즈 → 다음 순서로만 진행된다', () => {
  let s = easyLot();
  assert.equal(tourState(s).phase, 'explain');
  assert.throws(() => go(s, 'tour-quiz'), /할 수 없는/);
  assert.throws(() => go(s, 'tour-next'), /할 수 없는/);
  s = go(s, 'tour-run');
  assert.equal(tourState(s).phase, 'compare');
  assert.throws(() => go(s, 'tour-run'), /할 수 없는/);
  s = go(s, 'tour-quiz');
  assert.throws(() => go(s, 'tour-answer', {choice: 4}), /보기/);
  s = go(s, 'tour-answer', {choice: 2});
  assert.deepEqual(tourState(s).answers.clean, {choice: 2, correct: true});
  assert.throws(() => go(s, 'tour-answer', {choice: 1}), /할 수 없는/, '답은 한 번만 낸다');
  s = go(s, 'tour-next');
  assert.equal(currentStep(s, STEPS).id, 'field-oxide');
  assert.equal(tourState(s).phase, 'explain');
});

test('실행은 정답 레시피로 해당 스테이지 끝까지 자동 실행·계측·서명하고, 실행 전 단면을 저장한다', () => {
  let s = easyLot();
  s = go(go(go(go(s, 'tour-run'), 'tour-quiz'), 'tour-answer', {choice: 0}), 'tour-next');
  s = go(s, 'tour-run');
  assert.equal(currentTask(s, flow).stage.id, 'active-photo', 'Field 산화 스테이지가 끝났다');
  const oxidation = s.records.find(r => r.operationId === 'field-oxidation');
  assert.deepEqual(oxidation.input, {temperatureC: 1000, timeMinutes: 60, ambient: 'wet'});
  assert.ok(oxidation.measurement?.pass, '자동 계측 합격');
  assert.equal(oxidation.signature.name, '이지 투어');
  const before = tourState(s).before['field-oxide'];
  assert.ok(before.fieldOxideNm < s.fieldOxideNm, '실행 전 단면이 더 얇다');
  assert.equal(before.tour, undefined);
});

test('조건 바꿔보기는 Lot을 바꾸지 않고 미리보기만 만든다', () => {
  let s = easyLot();
  s = go(go(go(go(s, 'tour-run'), 'tour-quiz'), 'tour-answer', {choice: 0}), 'tour-next');
  s = go(s, 'tour-run');
  const frozen = JSON.stringify(s);
  const preview = previewTryChange(s, flow, currentStep(s, STEPS), ctx);
  assert.equal(JSON.stringify(s), frozen, '원래 Lot은 그대로');
  assert.equal(preview.record.input.ambient, 'dry');
  assert.ok(preview.record.result.thicknessNm < preview.actualRecord.result.thicknessNm, '건식은 더 얇게 자란다');
  s = go(s, 'tour-try');
  assert.equal(tourScore(s).tryChangeCount, 1);
  // 조건 바꿔보기가 없는 단계에서는 거부
  const noTry = go(easyLot(), 'tour-run');
  assert.throws(() => go(noTry, 'tour-try'), /없습니다/);
});

test('같은 스테이지를 두 번째로 다루는 단계는 다시 실행하지 않고, 설명만 있는 단계는 바로 퀴즈', () => {
  let s = easyLot();
  const finish = st => go(go(go(st, 'tour-quiz'), 'tour-answer', {choice: 2}), 'tour-next');
  for (let i = 0; i < 4; i++) s = finish(go(s, 'tour-run'));
  assert.equal(currentStep(s, STEPS).id, 'gate-etch-again');
  const recordsBefore = s.records.length;
  s = go(s, 'tour-run');
  assert.equal(s.records.length, recordsBefore, '이미 끝난 스테이지는 다시 실행하지 않는다');
  assert.equal(tourState(s).before['gate-etch-again'], undefined);
  s = finish(s);
  s = finish(go(s, 'tour-run')); // EDS: 전기적 테스트까지 완료
  assert.equal(currentTask(s, flow), null, 'Lot 완료');
  assert.ok(s.electrical?.grade);
  assert.throws(() => go(s, 'tour-run'), /설명만/);
  s = go(s, 'tour-quiz');
  s = go(go(s, 'tour-answer', {choice: 1}), 'tour-next');
  assert.equal(tourState(s).phase, 'done');
  assert.deepEqual(tourScore(s), {quizCorrect: 6, quizTotal: 7, quizScore: 6 / 7, tryChangeCount: 0});
});

test('이지 모드가 아니면 투어 동작을 거부한다', () => {
  const normal = applyAction(createLot(), flow, {type: 'set-mode', mode: 'normal'}, at);
  assert.throws(() => applyTourAction(normal, flow, {type: 'tour-run', stepId: 'clean'}, ctx, STEPS), /이지 모드/);
  assert.throws(() => applyAction(createLot(), flow, {type: 'tour-run', stepId: TOUR_STEPS[0].id}, at), /이지 모드/);
  assert.throws(() => go(easyLot(), 'tour-run', {stepId: 'field-oxide'}), /진행 중인 투어 단계/);
});

test('투어 진행은 실제 콘텐츠 파일로 저장 후 불러오기에서도 재생된다', () => {
  const data = {};
  const storage = {getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: k => { delete data[k]; }};
  const p = createPersistence(() => storage, flow);
  p.load();
  const step = TOUR_STEPS[0];
  const actions = [{type: 'set-mode', mode: 'easy'}, {type: 'tour-run', stepId: step.id}, {type: 'tour-quiz', stepId: step.id}, {type: 'tour-answer', stepId: step.id, choice: step.quiz.answer}];
  let live = createLot();
  for (const a of actions) { p.record(a, at); live = applyAction(live, flow, a, at); }
  const {state, notice} = createPersistence(() => storage, flow).load();
  assert.equal(notice, null);
  assert.deepEqual(tourState(state).answers, tourState(live).answers);
  assert.equal(state.cursor, live.cursor);
  assert.equal(tourScore(state).quizCorrect, 1);
});

test('투어 화면은 두께 참값을 보여 주지 않고 계측값만 보여 준다', async () => {
  const {tourView} = await import('../src/ui/tourPanel.js');
  let s = go(go(go(go(easyLot(), 'tour-run'), 'tour-quiz'), 'tour-answer', {choice: 0}), 'tour-next');
  s = go(s, 'tour-run');
  const truth = s.records.find(r => r.operationId === 'field-oxidation').result.thicknessNm.toFixed(1);
  const html = tourView(s, flow, {preview: true, steps: STEPS});
  assert.match(html, /계측 평균/);
  assert.doesNotMatch(html, new RegExp(`산화막 ${truth} nm`));
  assert.match(html, /바꾼 조건/);
});
