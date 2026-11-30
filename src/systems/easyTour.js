// 이지 투어 엔진: 공정마다 설명 → 실행(정답 레시피 고정, 자동 계측·서명) → 단면 전후 비교 → 퀴즈.
// 내용은 src/data/content/easy_steps.json에서 읽습니다(docs/CONTRACTS.md 1장).
// 진행 상태는 Lot의 state.tour에 있고, 모든 진행은 runsheet 동작('tour-*')으로 기록되어 저장·재생됩니다.
// 정답·채점은 이 엔진만 계산합니다.
import content from '../data/content/easy_steps.json' with {type: 'json'};
import {rulesFor} from './difficulty.js';

export const TOUR_STEPS = content.steps;
export const TOUR_SIGNATURE = '이지 투어';
const MAX_SUB_ACTIONS = 400;

// 투어 진행 상태 (아직 시작 전이면 기본값)
export function tourState(state) {
  return state.tour ?? {index: 0, phase: 'explain', answers: {}, before: {}, tries: 0};
}

export function currentStep(state, steps = TOUR_STEPS) {
  return steps[tourState(state).index] ?? null;
}

const stageNumberOf = (flow, stageId) => flow.stages.find(s => s.id === stageId)?.number;

// 이 단계까지 공정이 이미 끝났는지 (같은 스테이지를 다루는 두 번째 단계 등)
export function stageDone(state, flow, stageId, {currentTask}) {
  const task = currentTask(state, flow);
  return !task || task.stage.number > stageNumberOf(flow, stageId);
}

// 지정 스테이지가 끝날 때까지 정답 레시피로 실행·계측·서명합니다.
// stopOnBlock: 서명할 수 없는 결과(조건 바꿔보기 미리보기)에서 멈추고 그때까지의 상태를 돌려줍니다.
export function runThroughStage(state, flow, stageId, ctx, {override = null, stopOnBlock = false, onExecute = null} = {}) {
  const {apply, currentTask, latestRecord, fixedInput} = ctx;
  const target = stageNumberOf(flow, stageId);
  let s = state;
  for (let i = 0; i < MAX_SUB_ACTIONS; i++) {
    const task = currentTask(s, flow);
    if (!task || task.stage.number > target) return {state: s, blocked: null};
    const op = task.operation;
    const record = latestRecord(s, flow);
    let action;
    if (!record) {
      const input = {...fixedInput(s, op), ...(override?.operationId === op.id ? {[override.param]: override.value} : {})};
      action = {type: 'execute', equipmentId: op.equipmentId, input};
      onExecute?.(op);
    } else if (op.measurementRequired && !record.measurement) {
      action = {type: 'measure', equipmentId: op.measurementEquipmentId};
    } else {
      action = {type: 'sign', equipmentId: op.measurementRequired ? op.measurementEquipmentId : op.equipmentId, name: TOUR_SIGNATURE, acknowledgeDefects: true};
    }
    try {
      s = apply(s, action);
    } catch (error) {
      if (stopOnBlock) return {state: s, blocked: {operationId: op.id, message: error.message}};
      throw new Error(`투어 자동 진행 중 ${op.id}에서 멈췄습니다: ${error.message}`);
    }
  }
  throw new Error('투어 자동 진행이 끝나지 않았습니다.');
}

function requireTour(state) {
  if (!rulesFor(state).tour.enabled) throw new Error('이지 모드에서만 투어를 진행할 수 있습니다.');
  if (state.incident || state.campaign) throw new Error('돌발 상황·캠페인 Lot에서는 투어를 진행할 수 없습니다.');
}

// runsheet.applyAction에서 'tour-*' 동작을 넘겨받아 처리합니다. 새 상태를 돌려줍니다.
export function applyTourAction(previous, flow, action, ctx, steps = TOUR_STEPS) {
  requireTour(previous);
  const tour = tourState(previous);
  const step = steps[tour.index];
  if (!step) throw new Error('투어를 모두 마쳤습니다.');
  if (action.stepId !== step.id) throw new Error('지금 진행 중인 투어 단계가 아닙니다. 화면을 새로 열어 주세요.');
  const phase = tour.phase;
  const expect = (...allowed) => {
    if (!allowed.includes(phase)) throw new Error('지금 단계에서는 할 수 없는 동작입니다.');
  };

  if (action.type === 'tour-run') {
    expect('explain');
    if (!step.stageId) throw new Error('이 단계는 설명만 있습니다.');
    let s = previous;
    const before = stageDone(s, flow, step.stageId, ctx) ? null : withoutTour(s);
    if (before) s = runThroughStage(s, flow, step.stageId, ctx).state;
    s = structuredClone(s);
    s.tour = {...structuredClone(tour), phase: 'compare'};
    if (before) s.tour.before[step.id] = before;
    return s;
  }

  const s = structuredClone(previous);
  s.tour = structuredClone(tour);
  if (action.type === 'tour-try') {
    expect('compare');
    if (!rulesFor(s).tryChange.enabled || !step.tryChange) throw new Error('이 단계에는 조건 바꿔보기가 없습니다.');
    s.tour.tries += 1;
  } else if (action.type === 'tour-quiz') {
    if (step.stageId) expect('compare');
    else expect('explain', 'compare');
    s.tour.phase = 'quiz';
  } else if (action.type === 'tour-answer') {
    expect('quiz');
    if (!Number.isInteger(action.choice) || action.choice < 0 || action.choice >= step.quiz.options.length) throw new Error('보기를 골라 주세요.');
    s.tour.answers[step.id] = {choice: action.choice, correct: action.choice === step.quiz.answer};
    s.tour.phase = 'answered';
  } else if (action.type === 'tour-next') {
    expect('answered');
    s.tour.index += 1;
    s.tour.phase = s.tour.index >= steps.length ? 'done' : 'explain';
  } else {
    throw new Error('지원하지 않는 투어 동작입니다.');
  }
  return s;
}

// 단면 비교용 스냅샷 (투어 정보와 되돌리기 스냅샷은 빼고 저장)
function withoutTour(state) {
  const {tour, checkpoints, ...rest} = state;
  return structuredClone(rest);
}

// 조건 바꿔보기 미리보기: 실행 직전 상태를 복제해 바꾼 조건으로 돌려 본 결과. Lot 상태는 바뀌지 않습니다.
export function previewTryChange(state, flow, step, ctx) {
  const before = tourState(state).before[step.id];
  if (!before || !step.tryChange) return null;
  const run = runThroughStage(structuredClone(before), flow, step.stageId, ctx, {override: step.tryChange, stopOnBlock: true});
  const find = s => [...s.records].reverse().find(r => r.operationId === step.tryChange.operationId && !r.superseded) ?? null;
  return {state: run.state, record: find(run.state), actualRecord: find(state), blocked: run.blocked};
}

// 퀴즈 점수 (디브리핑 지표 quizCorrect/quizTotal/quizScore/tryChangeCount의 원천)
export function tourScore(state) {
  const tour = tourState(state);
  const answers = Object.values(tour.answers);
  const correct = answers.filter(a => a.correct).length;
  return {quizCorrect: correct, quizTotal: answers.length, quizScore: answers.length ? correct / answers.length : 0, tryChangeCount: tour.tries};
}
