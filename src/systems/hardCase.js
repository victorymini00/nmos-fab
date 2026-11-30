// 하드 사례 엔진: 이상이 생긴 Lot에서 시작해 조사 → 판정 → 조치·재측정 → 재발 방지 → 평가.
// 사례 내용은 src/data/content/cases/*.json (docs/CONTRACTS.md 3장).
// 원칙: 정답(trueCause, pointsTo, fixes, good, refutedBy)과 채점은 이 엔진만 안다.
//       AI·화면에는 플레이어가 확보한 증거와, 조건을 채워 공개된 숨긴 사정만 넘긴다.
import {getCase, caseData} from './caseRegistry.js';
import {validateCaseMeetingAction, validateReactionAction, MEETING_MINUTES} from './caseMeeting.js';
export {caseData};
import {rulesFor} from './difficulty.js';

const MAX_SUB_ACTIONS = 400;

// 기존 INCIDENT 엔진 검사를 실제로 실행하는 동작 (engineCheck → runsheet 동작)
const ENGINE_CHECKS = {
  'INCIDENT-001': {
    reference: {type: 'check-reference', equipmentId: 'metrology'},
    log: {type: 'inspect-log', equipmentId: 'furnace'},
    map: {type: 'measure', equipmentId: 'metrology'},
  },
  'INCIDENT-002': Object.fromEntries(['history', 'contact-chain', 'metal-continuity', 'probe-reseat']
    .map(check => [check, {type: 'incident2-check', equipmentId: 'tester', check}])),
};


function requireCase(state) {
  const data = caseData(state);
  if (!state.case || !data) throw new Error('진행 중인 사례가 없습니다.');
  return data;
}

function expectPhase(caseState, ...phases) {
  if (!phases.includes(caseState.phase)) throw new Error('지금 단계에서는 할 수 없는 동작입니다.');
}

const evidenceOf = data => new Map(data.investigations.map(inv => [inv.evidence.id, inv.evidence]));

// 기존 INCIDENT를 쓰는 사례: 정답 레시피로 Lot을 돌려 이상 경고가 뜨는 지점까지 진행한 뒤 HOLD
function playToAlarm(state, flow, ctx) {
  const {apply, currentTask, latestRecord, fixedInput} = ctx;
  let s = state;
  for (let i = 0; i < MAX_SUB_ACTIONS; i++) {
    if (s.incident?.phase === 'alarm') return apply(s, {type: 'incident-hold'});
    const task = currentTask(s, flow);
    if (!task) break;
    const op = task.operation;
    const record = latestRecord(s, flow);
    let action;
    if (!record) action = {type: 'execute', equipmentId: op.equipmentId, input: fixedInput(s, op)};
    else if (op.measurementRequired && !record.measurement) action = {type: 'measure', equipmentId: op.measurementEquipmentId};
    else action = {type: 'sign', equipmentId: op.measurementRequired ? op.measurementEquipmentId : op.equipmentId, name: '야간 근무자', acknowledgeDefects: true};
    s = apply(s, action);
  }
  throw new Error('사례의 이상 현상을 재현하지 못했습니다. 사례 데이터를 확인하세요.');
}

function logRecord(state, title, operationId, result, now) {
  state.records.push({id: state.nextRecord++, stageNumber: 12, stageTitle: title, operationId, equipmentId: 'hud', input: {}, result,
    executedAt: now, measurement: null, signature: null, autoCompleted: true, superseded: false});
}

function startCase(previous, flow, action, ctx, now) {
  if (!rulesFor(previous).cases.enabled) throw new Error('하드 모드에서만 사례를 시작할 수 있습니다.');
  if (previous.case || previous.incident || previous.campaign || previous.records.length) throw new Error('사례는 새 Lot에서만 시작할 수 있습니다.');
  const data = getCase(action.caseId);
  if (!data) throw new Error(`사례를 찾을 수 없습니다: ${action.caseId}`);
  let s = previous;
  if (data.baseIncident) {
    const quest = data.baseIncident === 'INCIDENT-002' ? '002' : '001';
    s = ctx.apply(s, {type: 'start-incident', quest, cause: data.trueCause.id, mode: 'ai'});
    s = playToAlarm(s, flow, ctx);
  }
  s = structuredClone(s);
  s.case = {id: data.id, phase: 'investigate', minutes: 0, cost: 0, done: [], evidence: [], unlocked: [], presented: [], persuaded: [],
    judgments: [], actions: [], prevention: null, evaluation: null, startedAt: now};
  logRecord(s, `하드 사례 시작: ${data.title}`, 'case-start', {kind: 'case-start', caseId: data.id}, now);
  return s;
}

// runsheet.applyAction에서 'case-*' 동작을 넘겨받아 처리합니다. 새 상태를 돌려줍니다.
export function applyCaseAction(previous, flow, action, ctx, now) {
  if (action.type === 'case-start') return startCase(previous, flow, action, ctx, now);
  const data = requireCase(previous);
  const evidence = evidenceOf(data);

  if (action.type === 'case-investigate') {
    expectPhase(previous.case, 'investigate', 'action');
    const inv = data.investigations.find(i => i.id === action.investigationId);
    if (!inv) throw new Error('알 수 없는 조사입니다.');
    if (previous.case.done.some(d => d.id === inv.id)) throw new Error('이미 한 조사입니다.');
    let s = previous;
    let result = null;
    if (inv.engineCheck) {
      s = ctx.apply(s, ENGINE_CHECKS[data.baseIncident][inv.engineCheck]);
      // 기존 엔진이 만든 관측값(플레이어가 원래 화면에서 보던 값)만 남깁니다.
      result = inv.engineCheck === 'map'
        ? structuredClone([...s.records].reverse().find(r => r.operationId === 'field-oxidation' && !r.superseded)?.measurement ?? null)
        : structuredClone(s.records.at(-1).result);
    }
    s = structuredClone(s);
    const c = s.case;
    c.done.push({id: inv.id, engineCheck: inv.engineCheck ?? null, result, at: now});
    c.evidence.push(inv.evidence.id);
    c.minutes += inv.minutes;
    c.cost += inv.cost;
    for (const dep of data.departments) {
      if (dep.hidden && dep.hidden.unlockBy.includes(inv.id) && !c.unlocked.includes(dep.role)) c.unlocked.push(dep.role);
    }
    return s;
  }

  const s = structuredClone(previous);
  const c = s.case;
  if (action.type === 'case-present') {
    expectPhase(c, 'investigate', 'action');
    const dep = data.departments.find(d => d.role === action.role);
    if (!dep) throw new Error('이 사례에 없는 부서입니다.');
    if (!c.evidence.includes(action.evidenceId)) throw new Error('아직 확보하지 않은 증거입니다.');
    if (c.persuaded.includes(dep.role)) throw new Error('이미 설득한 부서입니다.');
    const refuted = dep.refutedBy.includes(action.evidenceId);
    c.presented.push({role: dep.role, evidenceId: action.evidenceId, refuted, at: now});
    if (refuted) c.persuaded.push(dep.role);
  } else if (action.type === 'case-meeting') {
    expectPhase(c, 'investigate', 'action');
    c.meetings = [...(c.meetings ?? []), {...validateCaseMeetingAction(previous, action), at: now}];
    c.minutes += MEETING_MINUTES;
  } else if (action.type === 'case-reaction') {
    c.presented[action.index].reaction = validateReactionAction(previous, action);
  } else if (action.type === 'case-judge') {
    expectPhase(c, 'investigate', 'action');
    if (![data.trueCause.id, data.decoyCause.id].includes(action.causeId)) throw new Error('원인을 골라 주세요.');
    const basis = Array.isArray(action.basis) ? [...new Set(action.basis)] : [];
    for (const id of basis) if (!c.evidence.includes(id)) throw new Error('확보하지 않은 증거를 근거로 쓸 수 없습니다.');
    const supported = basis.some(id => evidence.get(id)?.pointsTo === action.causeId);
    c.judgments.push({causeId: action.causeId, basis, supported, correct: action.causeId === data.trueCause.id, minutes: c.minutes, at: now});
    c.phase = 'action';
  } else if (action.type === 'case-act') {
    expectPhase(c, 'action');
    const act = data.actions.find(a => a.id === action.actionId);
    if (!act) throw new Error('알 수 없는 조치입니다.');
    const fixed = act.fixes === data.trueCause.id;
    let verification = fixed ? '재측정 결과 이상이 사라졌습니다.' : '조치 후에도 같은 이상이 남아 있습니다. 원인을 다시 확인하세요.';
    let recordId = null;
    // 계측 편향 사례의 "교정 후 재측정"은 기존 엔진으로 실제 교정·재측정을 수행해 수치를 남깁니다.
    if (fixed && act.engineDisposition === 'remeasure' && data.baseIncident === 'INCIDENT-001') {
      const after = ctx.apply(ctx.apply(previous, {type: 'calibrate', equipmentId: 'metrology'}), {type: 'measure', equipmentId: 'metrology'});
      const {case: keep, ...rest} = structuredClone(after);
      Object.assign(s, rest);
      s.case = c;
      const m = after.records.find(r => r.operationId === 'field-oxidation' && !r.superseded)?.measurement;
      recordId = after.records.at(-1).id;
      if (m) verification = `교정 후 재측정 평균 ${Number(m.meanNm ?? m.thicknessNm).toFixed(1)} nm · ${m.pass ? '규격 안' : '규격 밖'}`;
    }
    c.actions.push({actionId: act.id, fixed, verification, recordId, minutes: c.minutes, at: now});
    c.phase = fixed ? 'prevention' : 'investigate';
  } else if (action.type === 'case-prevent') {
    expectPhase(c, 'prevention');
    const ids = Array.isArray(action.ids) ? [...new Set(action.ids)] : [];
    if (!ids.length) throw new Error('재발 방지책을 하나 이상 고르세요.');
    for (const id of ids) if (!data.prevention.some(p => p.id === id)) throw new Error('알 수 없는 재발 방지책입니다.');
    c.prevention = ids;
    c.phase = 'closed';
    c.evaluation = evaluateCase(c, data);
    logRecord(s, `하드 사례 종료: ${data.title}`, 'case-close', {kind: 'case-close', total: c.evaluation.total}, now);
  } else {
    throw new Error('지원하지 않는 사례 동작입니다.');
  }
  return s;
}

// ---- 평가 5항목 (0~100, 결정론적) ----
const clamp = v => Math.max(0, Math.min(100, Math.round(v)));

export function evaluateCase(c, data) {
  const ev = evidenceOf(data);
  const trueEvidence = data.investigations.filter(i => i.evidence.pointsTo === data.trueCause.id).length;
  const final = c.judgments.at(-1) ?? null;
  const wrong = c.judgments.filter(j => !j.correct).length;
  const unsupported = c.judgments.filter(j => !j.supported).length;

  // 1. 결론 정확도: 최종 판정이 맞으면 100, 틀린 판정 한 번마다 -30 (최소 40). 최종이 틀리면 0.
  const conclusion = final?.correct ? Math.max(40, 100 - 30 * wrong) : 0;

  // 2. 근거 강도: 최종 판정 근거 중 그 원인을 가리키는 증거 수 / 필요 수(최대 2). 근거 없는 판정 한 번마다 -20.
  const needed = Math.min(2, trueEvidence);
  const strong = final?.correct ? final.basis.filter(id => ev.get(id)?.pointsTo === final.causeId).length : 0;
  const evidence = needed ? clamp(100 * Math.min(strong, needed) / needed - 20 * unsupported) : 0;

  // 3. 조치 결과: 첫 조치로 해결 100, 늦을수록 -35 (최소 30) × 0.7 + 재발 방지(좋은 방지책 비율, 나쁜 방지책 -25) × 0.3
  const firstFix = c.actions.findIndex(a => a.fixed);
  const actionScore = firstFix < 0 ? 0 : Math.max(30, 100 - 35 * firstFix);
  const goodTotal = data.prevention.filter(p => p.good).length;
  const chosen = data.prevention.filter(p => c.prevention?.includes(p.id));
  const preventionScore = clamp(100 * chosen.filter(p => p.good).length / goodTotal - 25 * chosen.filter(p => !p.good).length);
  const action = clamp(0.7 * actionScore + 0.3 * preventionScore);

  // 4. 조사 효율: 참 원인을 가리키는 조사 수까지는 감점 없음, 그보다 많이 한 조사 하나마다 -15 (최소 20). 쓸모 있는 조사가 없으면 0.
  const useful = c.done.filter(d => data.investigations.find(i => i.id === d.id)?.evidence.pointsTo === data.trueCause.id).length;
  const efficiency = useful ? Math.max(20, 100 - 15 * Math.max(0, c.done.length - trueEvidence)) : 0;

  // 5. 설득: 주장이 틀린 부서(refutedBy가 있는 부서) 중 설득한 비율, 맞지 않는 증거 제시 한 번마다 -10
  const contestable = data.departments.filter(d => d.refutedBy.length);
  const failed = c.presented.filter(p => !p.refuted).length;
  const persuasion = contestable.length ? clamp(100 * c.persuaded.length / contestable.length - 10 * failed) : 100;

  const items = {conclusion, evidence, action, efficiency, persuasion};
  const total = clamp(Object.values(items).reduce((a, b) => a + b, 0) / 5);
  return {...items, total, detail: {wrong, unsupported, strong, needed, firstFix, preventionScore, useful, investigations: c.done.length, failed, persuaded: c.persuaded.length, contestable: contestable.length}};
}

// 디브리핑 지표 (docs/CONTRACTS.md 4장 지표 이름과 일치)
export function caseMetrics(state) {
  const c = state.case;
  const data = caseData(state);
  if (!c || !data) return null;
  const final = c.judgments.at(-1);
  const e = c.evaluation;
  const chosen = data.prevention.filter(p => c.prevention?.includes(p.id));
  return {
    mode: state.mode ?? null,
    caseId: c.id,
    evidenceCount: c.evidence.length,
    investigationCount: c.done.length,
    investigationMinutes: c.minutes,
    investigationCost: c.cost,
    unsupportedJudgments: c.judgments.filter(j => !j.supported).length,
    wrongJudgments: c.judgments.filter(j => !j.correct).length,
    minutesToJudgment: final ? final.minutes : null,
    judgedCorrectly: !!final?.correct,
    pickedDecoy: c.judgments.some(j => j.causeId === data.decoyCause.id),
    actionFixedCause: c.actions.some(a => a.fixed),
    goodPreventionCount: chosen.filter(p => p.good).length,
    badPreventionCount: chosen.filter(p => !p.good).length,
    hiddenUnlocked: c.unlocked.length,
    departmentsPersuaded: c.persuaded.length,
    departmentsTotal: data.departments.length,
    scoreConclusion: e?.conclusion ?? null,
    scoreEvidence: e?.evidence ?? null,
    scoreAction: e?.action ?? null,
    scoreEfficiency: e?.efficiency ?? null,
    scorePersuasion: e?.persuasion ?? null,
  };
}

// 화면·AI에 넘겨도 되는 정보만 (정답·채점 정보 없음)
export function caseView(state) {
  const c = state.case;
  const data = caseData(state);
  if (!c || !data) return null;
  const ev = evidenceOf(data);
  return {
    id: data.id, title: data.title, symptom: data.symptom, phase: c.phase, minutes: c.minutes, cost: c.cost,
    investigations: data.investigations.map(i => {
      const done = c.done.find(d => d.id === i.id) ?? null;
      return {id: i.id, label: i.label, minutes: i.minutes, cost: i.cost, done, evidence: done ? i.evidence.text : null};
    }),
    evidence: c.evidence.map(id => ({id, text: ev.get(id).text})),
    causes: [data.trueCause, data.decoyCause].map(({id, label, detail}) => ({id, label, detail})).sort((a, b) => a.id.localeCompare(b.id)),
    departments: data.departments.map(d => ({
      role: d.role, claim: d.claim,
      hidden: c.unlocked.includes(d.role) ? d.hidden.fact : null,
      persuaded: c.persuaded.includes(d.role),
      presented: c.presented.filter(p => p.role === d.role),
    })),
    judgments: c.judgments.map(({causeId, basis, at}) => ({causeId, basis, at})),
    actions: data.actions.map(({id, label}) => ({id, label})),
    actionLog: c.actions.map(({actionId, verification}) => ({actionId, verification})),
    prevention: data.prevention.map(({id, label}) => ({id, label})),
  };
}
