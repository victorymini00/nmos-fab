// 콘텐츠 데이터 계약 검사기 (docs/CONTRACTS.md와 짝을 이룹니다).
// 팀원 B가 src/data/content/ 아래에 작성한 JSON이 엔진이 읽을 수 있는 형식인지 확인합니다.
// 검사 결과는 "파일: 경로: 무엇이 틀렸는지" 형태의 사람이 읽을 수 있는 문장 배열입니다.
// - errors: 고치지 않으면 테스트가 실패합니다.
// - warnings: 테스트는 통과하지만 완성 전에 채워야 하는 항목입니다.
import {CAUSES as I1_CAUSES, DISPOSITIONS as I1_DISPOSITIONS, EVIDENCE_LABELS as I1_CHECKS} from './incidents.js';
import {ID as I2_ID, CAUSES as I2_CAUSES, DISPOSITIONS as I2_DISPOSITIONS, CHECKS as I2_CHECKS} from './incident002.js';

export const CONTRACT_VERSION = 1;

export const ROLES = ['PE', 'EE', 'MET', 'QA', 'PC'];

// 8대 공정 번호와 이름. easy_steps.json의 processGroup은 이 표와 정확히 일치해야 합니다.
export const PROCESS_GROUPS = {
  1: '웨이퍼 제조',
  2: '산화',
  3: '포토',
  4: '식각',
  5: '증착·이온주입',
  6: '금속배선',
  7: 'EDS',
  8: '패키징',
};

// 하드 사례가 재사용할 수 있는 기존 INCIDENT와, 그 엔진이 이미 아는 원인·검사·처분 id.
export const BASE_INCIDENTS = {
  'INCIDENT-001': {
    causes: Object.keys(I1_CAUSES),
    checks: Object.keys(I1_CHECKS),
    dispositions: Object.keys(I1_DISPOSITIONS),
  },
  [I2_ID]: {
    causes: Object.keys(I2_CAUSES),
    checks: Object.keys(I2_CHECKS),
    dispositions: Object.keys(I2_DISPOSITIONS),
  },
};

// 디브리핑 규칙에서 쓸 수 있는 지표. 엔진(플레이 로그 집계)이 이 이름으로 값을 제공합니다.
// type: 값의 자료형, modes: 그 지표가 계산되는 모드 (그 외 모드에서는 규칙이 무시됨)
export const METRICS = {
  mode: {type: 'string', modes: ['easy', 'normal', 'hard', 'lab'], desc: '현재 모드 (easy/normal/hard/lab)'},
  caseId: {type: 'string', modes: ['hard'], desc: '하드 사례 id (예: case-001)'},
  quizCorrect: {type: 'number', modes: ['easy'], desc: '맞힌 퀴즈 수'},
  quizTotal: {type: 'number', modes: ['easy'], desc: '푼 퀴즈 수'},
  quizScore: {type: 'number', modes: ['easy'], desc: '퀴즈 정답률 0~1'},
  tryChangeCount: {type: 'number', modes: ['easy'], desc: '조건 바꿔보기를 실행한 횟수'},
  outOfSpecSteps: {type: 'number', modes: ['normal', 'hard'], desc: '스펙을 벗어난 채 진행한 공정 수'},
  reworkCount: {type: 'number', modes: ['normal', 'hard'], desc: '포토 재작업 횟수'},
  rollbackUsed: {type: 'boolean', modes: ['normal'], desc: '다른 공정 되돌리기(1회)를 썼는지'},
  measurementsSkipped: {type: 'number', modes: ['normal', 'hard'], desc: '계측을 건너뛰고 서명하려 한 횟수'},
  evidenceCount: {type: 'number', modes: ['hard'], desc: '확보한 증거 수'},
  investigationCount: {type: 'number', modes: ['hard'], desc: '실행한 조사 수'},
  investigationMinutes: {type: 'number', modes: ['hard'], desc: '조사에 쓴 가상 시간(분)'},
  investigationCost: {type: 'number', modes: ['hard'], desc: '조사에 쓴 비용'},
  unsupportedJudgments: {type: 'number', modes: ['hard'], desc: '근거 증거 없이 원인을 판정한 횟수'},
  wrongJudgments: {type: 'number', modes: ['hard'], desc: '틀린 원인으로 판정한 횟수'},
  minutesToJudgment: {type: 'number', modes: ['hard'], desc: '사례 시작부터 최종 판정까지 가상 시간(분)'},
  judgedCorrectly: {type: 'boolean', modes: ['hard'], desc: '최종 판정이 참 원인과 일치했는지'},
  pickedDecoy: {type: 'boolean', modes: ['hard'], desc: '한 번이라도 가짜 원인(decoyCause)으로 판정했는지'},
  actionFixedCause: {type: 'boolean', modes: ['hard'], desc: '선택한 조치가 참 원인을 해결했는지'},
  goodPreventionCount: {type: 'number', modes: ['hard'], desc: '고른 재발 방지책 중 good=true 수'},
  badPreventionCount: {type: 'number', modes: ['hard'], desc: '고른 재발 방지책 중 good=false 수'},
  hiddenUnlocked: {type: 'number', modes: ['hard'], desc: '공개시킨 부서 숨긴 사정 수'},
  departmentsPersuaded: {type: 'number', modes: ['hard'], desc: '증거로 설득(반박 성공)한 부서 수'},
  departmentsTotal: {type: 'number', modes: ['hard'], desc: '사례에 등장한 부서 수'},
  scoreConclusion: {type: 'number', modes: ['hard'], desc: '평가: 결론 정확도 0~100'},
  scoreEvidence: {type: 'number', modes: ['hard'], desc: '평가: 근거 강도 0~100'},
  scoreAction: {type: 'number', modes: ['hard'], desc: '평가: 조치 결과 0~100'},
  scoreEfficiency: {type: 'number', modes: ['hard'], desc: '평가: 조사 효율 0~100'},
  scorePersuasion: {type: 'number', modes: ['hard'], desc: '평가: 설득 0~100'},
};

export const OPS = ['lt', 'lte', 'gt', 'gte', 'eq', 'neq'];
const NUMBER_ONLY_OPS = ['lt', 'lte', 'gt', 'gte'];

// id 규칙: 소문자 영문·숫자·하이픈 (예: oven-log, e-ref-01)
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ---------- 작은 검사 도우미 ----------

function createReporter(file) {
  const errors = [];
  const warnings = [];
  return {
    errors,
    warnings,
    error: (path, message) => errors.push(`[${file}] ${path}: ${message}`),
    warn: (path, message) => warnings.push(`[${file}] ${path}: ${message}`),
  };
}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = v => typeof v === 'string' && v.trim().length > 0;
const show = v => (v === undefined ? '없음' : JSON.stringify(v));

function checkKeys(r, path, obj, required, optional = []) {
  if (!isObject(obj)) {
    r.error(path, `객체({ ... })여야 합니다 (현재: ${show(obj)})`);
    return false;
  }
  for (const key of required) {
    if (!(key in obj)) r.error(path, `필수 필드 "${key}"가 없습니다`);
  }
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) r.error(`${path}.${key}`, `알 수 없는 필드입니다 (오타인지 확인하세요). 허용: ${[...allowed].join(', ')}`);
  }
  return true;
}

function checkText(r, path, value) {
  if (!isText(value)) r.error(path, `비어 있지 않은 문자열이어야 합니다 (현재: ${show(value)})`);
}

function checkId(r, path, value) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    r.error(path, `id는 소문자 영문·숫자·하이픈만 씁니다 (예: oven-log) (현재: ${show(value)})`);
  }
}

function checkArray(r, path, value, {min = 0, max = Infinity} = {}) {
  if (!Array.isArray(value)) {
    r.error(path, `배열([ ... ])이어야 합니다 (현재: ${show(value)})`);
    return false;
  }
  if (value.length < min || value.length > max) {
    const range = max === Infinity ? `${min}개 이상` : min === max ? `정확히 ${min}개` : `${min}~${max}개`;
    r.error(path, `항목이 ${range}여야 합니다 (현재: ${value.length}개)`);
  }
  return true;
}

function checkUniqueIds(r, path, items) {
  const seen = new Set();
  items.forEach((item, i) => {
    const id = item?.id;
    if (typeof id !== 'string') return;
    if (seen.has(id)) r.error(`${path}[${i}].id`, `id "${id}"가 중복됩니다`);
    seen.add(id);
  });
  return seen;
}

function checkVersion(r, data) {
  if (data.version !== CONTRACT_VERSION) r.error('version', `${CONTRACT_VERSION}이어야 합니다 (현재: ${show(data.version)})`);
}

// ---------- easy_steps.json ----------

// process_flow.json에서 스테이지 → 공정(operation) → 레시피 파라미터 표를 만듭니다.
// 같은 스테이지 안에서도 공정마다 같은 키(minutes 등)를 쓸 수 있어 operationId까지 지정해야 합니다.
function stageOperations(flow) {
  const map = new Map();
  for (const stage of flow?.stages ?? []) {
    const ops = new Map();
    for (const op of stage.operations ?? []) {
      ops.set(op.id, new Map((op.parameters ?? []).map(p => [p.key, p])));
    }
    map.set(stage.id, ops);
  }
  return map;
}

export function validateEasySteps(data, flow, file = 'easy_steps.json') {
  const r = createReporter(file);
  if (!checkKeys(r, '(파일 전체)', data, ['version', 'steps'], ['$comment'])) return r;
  checkVersion(r, data);
  if (!checkArray(r, 'steps', data.steps, {min: 1})) return r;
  const stages = stageOperations(flow);

  data.steps.forEach((step, i) => {
    const p = `steps[${i}]`;
    if (!checkKeys(r, p, step, ['id', 'processGroup', 'stageId', 'title', 'explain', 'quiz'], ['tryChange'])) return;
    checkId(r, `${p}.id`, step.id);
    checkText(r, `${p}.title`, step.title);

    if (checkKeys(r, `${p}.processGroup`, step.processGroup, ['number', 'name'])) {
      const {number, name} = step.processGroup;
      if (!(number in PROCESS_GROUPS)) r.error(`${p}.processGroup.number`, `1~8 사이 정수여야 합니다 (현재: ${show(number)})`);
      else if (name !== PROCESS_GROUPS[number]) r.error(`${p}.processGroup.name`, `${number}번 공정 이름은 "${PROCESS_GROUPS[number]}"입니다 (현재: ${show(name)})`);
    }

    // stageId: 기존 공정 스테이지 id. 실행할 공정이 없는 설명 단계(패키징)만 null 허용.
    if (step.stageId === null) {
      if (step.processGroup?.number !== 8) r.error(`${p}.stageId`, 'null은 패키징(8번) 설명 단계에서만 쓸 수 있습니다');
    } else if (!stages.has(step.stageId)) {
      r.error(`${p}.stageId`, `process_flow.json에 없는 스테이지입니다 (현재: ${show(step.stageId)}). 가능: ${[...stages.keys()].join(', ')}`);
    }

    if (checkArray(r, `${p}.explain`, step.explain, {min: 2, max: 3})) {
      step.explain.forEach((line, j) => checkText(r, `${p}.explain[${j}]`, line));
    }

    const q = step.quiz;
    if (checkKeys(r, `${p}.quiz`, q, ['question', 'options', 'answer', 'why'])) {
      checkText(r, `${p}.quiz.question`, q.question);
      checkText(r, `${p}.quiz.why`, q.why);
      if (checkArray(r, `${p}.quiz.options`, q.options, {min: 4, max: 4})) {
        q.options.forEach((o, j) => checkText(r, `${p}.quiz.options[${j}]`, o));
        if (new Set(q.options).size !== q.options.length) r.error(`${p}.quiz.options`, '같은 보기가 두 번 있습니다');
      }
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) {
        r.error(`${p}.quiz.answer`, `정답 보기의 번호(0~3, 첫 보기가 0)여야 합니다 (현재: ${show(q.answer)})`);
      }
    }

    if (step.tryChange !== undefined) checkTryChange(r, `${p}.tryChange`, step.tryChange, stages.get(step.stageId));
  });
  checkUniqueIds(r, 'steps', data.steps);

  const covered = new Set(data.steps.map(s => s?.processGroup?.number));
  const missing = Object.keys(PROCESS_GROUPS).map(Number).filter(n => !covered.has(n));
  if (missing.length) r.warn('steps', `아직 없는 8대 공정: ${missing.map(n => `${n}.${PROCESS_GROUPS[n]}`).join(', ')}`);
  return r;
}

function checkTryChange(r, path, tc, operations) {
  if (!checkKeys(r, path, tc, ['operationId', 'param', 'value', 'note'])) return;
  checkText(r, `${path}.note`, tc.note);
  if (!operations) {
    r.error(path, '조건 바꿔보기는 실행할 공정이 있는 단계(stageId가 있는 단계)에서만 쓸 수 있습니다');
    return;
  }
  const tunable = [...operations].filter(([, params]) => params.size > 0).map(([id]) => id);
  const params = operations.get(tc.operationId);
  if (!params || params.size === 0) {
    r.error(`${path}.operationId`, `이 스테이지에서 조건을 바꿀 수 있는 공정이 아닙니다 (현재: ${show(tc.operationId)}). 가능: ${tunable.length ? tunable.join(', ') : '없음'}`);
    return;
  }
  const spec = params.get(tc.param);
  if (!spec) {
    r.error(`${path}.param`, `${tc.operationId}에서 바꿀 수 없는 파라미터입니다 (현재: ${show(tc.param)}). 가능: ${[...params.keys()].join(', ')}`);
    return;
  }
  if (Array.isArray(spec.options)) {
    if (!spec.options.includes(tc.value)) r.error(`${path}.value`, `${tc.param}는 ${spec.options.map(show).join(' / ')} 중 하나여야 합니다 (현재: ${show(tc.value)})`);
  } else if (typeof tc.value !== 'number' || !Number.isFinite(tc.value)) {
    r.error(`${path}.value`, `숫자여야 합니다 (현재: ${show(tc.value)})`);
  } else if ((spec.min !== undefined && tc.value < spec.min) || (spec.max !== undefined && tc.value > spec.max)) {
    r.error(`${path}.value`, `${tc.param} 허용 범위는 ${spec.min}~${spec.max} ${spec.unit ?? ''}입니다 (현재: ${tc.value})`);
  } else if (tc.value === spec.target) {
    r.warn(`${path}.value`, `정답 레시피 값(${spec.target})과 같아서 바뀌는 것이 없습니다`);
  }
}

// ---------- personas.json ----------

export function validatePersonas(data, file = 'personas.json') {
  const r = createReporter(file);
  if (!checkKeys(r, '(파일 전체)', data, ['version', 'personas'], ['$comment'])) return r;
  checkVersion(r, data);
  if (!checkArray(r, 'personas', data.personas, {min: 1, max: ROLES.length})) return r;
  const seen = new Set();
  data.personas.forEach((persona, i) => {
    const p = `personas[${i}]`;
    if (!checkKeys(r, p, persona, ['role', 'name', 'tone', 'bias'])) return;
    if (!ROLES.includes(persona.role)) r.error(`${p}.role`, `${ROLES.join('/')} 중 하나여야 합니다 (현재: ${show(persona.role)})`);
    else if (seen.has(persona.role)) r.error(`${p}.role`, `${persona.role} 캐릭터가 두 번 있습니다`);
    seen.add(persona.role);
    checkText(r, `${p}.name`, persona.name);
    checkText(r, `${p}.tone`, persona.tone);
    checkText(r, `${p}.bias`, persona.bias);
  });
  const missing = ROLES.filter(role => !seen.has(role));
  if (missing.length) r.warn('personas', `아직 없는 부서: ${missing.join(', ')}`);
  return r;
}

// ---------- cases/case-XXX.json ----------

export function validateCase(data, file = 'case.json') {
  const r = createReporter(file);
  const required = ['version', 'id', 'title', 'symptom', 'baseIncident', 'trueCause', 'decoyCause', 'investigations', 'departments', 'actions', 'prevention'];
  if (!checkKeys(r, '(파일 전체)', data, required, ['$comment'])) return r;
  checkVersion(r, data);

  checkId(r, 'id', data.id);
  const expectedId = file.split('/').pop().replace(/\.json$/, '');
  if (data.id !== expectedId) r.error('id', `파일 이름과 같아야 합니다: "${expectedId}" (현재: ${show(data.id)})`);
  checkText(r, 'title', data.title);
  checkText(r, 'symptom', data.symptom);

  let base = null;
  if (data.baseIncident !== null) {
    base = BASE_INCIDENTS[data.baseIncident];
    if (!base) r.error('baseIncident', `${Object.keys(BASE_INCIDENTS).join(' / ')} 또는 null이어야 합니다 (현재: ${show(data.baseIncident)})`);
  }

  // 원인 (참 원인 1개 + 가짜 원인 1개)
  const causeIds = new Set();
  for (const key of ['trueCause', 'decoyCause']) {
    const cause = data[key];
    if (!checkKeys(r, key, cause, ['id', 'label', 'detail'])) continue;
    checkId(r, `${key}.id`, cause.id);
    checkText(r, `${key}.label`, cause.label);
    checkText(r, `${key}.detail`, cause.detail);
    if (base && !base.causes.includes(cause.id)) {
      r.error(`${key}.id`, `${data.baseIncident} 엔진이 아는 원인 id여야 합니다: ${base.causes.join(', ')} (현재: ${show(cause.id)})`);
    }
    causeIds.add(cause.id);
  }
  if (isObject(data.trueCause) && isObject(data.decoyCause) && data.trueCause.id === data.decoyCause.id) {
    r.error('decoyCause.id', '참 원인과 가짜 원인의 id가 같습니다');
  }

  // 조사와 증거
  const investigationIds = new Set();
  const evidenceIds = new Set();
  if (checkArray(r, 'investigations', data.investigations, {min: 2})) {
    data.investigations.forEach((inv, i) => {
      const p = `investigations[${i}]`;
      if (!checkKeys(r, p, inv, ['id', 'label', 'minutes', 'cost', 'evidence'], ['engineCheck'])) return;
      checkId(r, `${p}.id`, inv.id);
      checkText(r, `${p}.label`, inv.label);
      for (const k of ['minutes', 'cost']) {
        if (typeof inv[k] !== 'number' || !Number.isFinite(inv[k]) || inv[k] < 0) r.error(`${p}.${k}`, `0 이상의 숫자여야 합니다 (현재: ${show(inv[k])})`);
      }
      if (inv.engineCheck !== undefined) {
        if (!base) r.error(`${p}.engineCheck`, 'baseIncident가 있는 사례에서만 쓸 수 있습니다');
        else if (!base.checks.includes(inv.engineCheck)) r.error(`${p}.engineCheck`, `${data.baseIncident} 엔진 검사 id여야 합니다: ${base.checks.join(', ')} (현재: ${show(inv.engineCheck)})`);
      }
      if (checkKeys(r, `${p}.evidence`, inv.evidence, ['id', 'text', 'pointsTo'])) {
        checkId(r, `${p}.evidence.id`, inv.evidence.id);
        checkText(r, `${p}.evidence.text`, inv.evidence.text);
        if (inv.evidence.pointsTo !== null && !causeIds.has(inv.evidence.pointsTo)) {
          r.error(`${p}.evidence.pointsTo`, `trueCause/decoyCause의 id 또는 null이어야 합니다 (현재: ${show(inv.evidence.pointsTo)})`);
        }
        if (evidenceIds.has(inv.evidence.id)) r.error(`${p}.evidence.id`, `증거 id "${inv.evidence.id}"가 중복됩니다`);
        evidenceIds.add(inv.evidence.id);
      }
    });
    for (const id of checkUniqueIds(r, 'investigations', data.investigations)) investigationIds.add(id);
    if (isObject(data.trueCause) && !data.investigations.some(inv => inv?.evidence?.pointsTo === data.trueCause.id)) {
      r.error('investigations', '참 원인을 가리키는 증거(evidence.pointsTo = trueCause.id)가 하나도 없습니다');
    }
  }

  // 부서
  if (checkArray(r, 'departments', data.departments, {min: 2, max: ROLES.length})) {
    const seenRoles = new Set();
    data.departments.forEach((dep, i) => {
      const p = `departments[${i}]`;
      if (!checkKeys(r, p, dep, ['role', 'claim', 'hidden', 'refutedBy', 'concedeLine'])) return;
      if (!ROLES.includes(dep.role)) r.error(`${p}.role`, `${ROLES.join('/')} 중 하나여야 합니다 (현재: ${show(dep.role)})`);
      else if (seenRoles.has(dep.role)) r.error(`${p}.role`, `${dep.role} 부서가 두 번 있습니다`);
      seenRoles.add(dep.role);
      checkText(r, `${p}.claim`, dep.claim);
      checkText(r, `${p}.concedeLine`, dep.concedeLine);
      if (dep.hidden !== null && checkKeys(r, `${p}.hidden`, dep.hidden, ['fact', 'unlockBy'])) {
        checkText(r, `${p}.hidden.fact`, dep.hidden.fact);
        if (checkArray(r, `${p}.hidden.unlockBy`, dep.hidden.unlockBy, {min: 1})) {
          dep.hidden.unlockBy.forEach((id, j) => {
            if (!investigationIds.has(id)) r.error(`${p}.hidden.unlockBy[${j}]`, `investigations에 없는 조사 id입니다 (현재: ${show(id)})`);
          });
        }
      }
      if (checkArray(r, `${p}.refutedBy`, dep.refutedBy)) {
        dep.refutedBy.forEach((id, j) => {
          if (!evidenceIds.has(id)) r.error(`${p}.refutedBy[${j}]`, `investigations[].evidence에 없는 증거 id입니다 (현재: ${show(id)})`);
        });
        if (dep.refutedBy.length === 0) r.warn(`${p}.refutedBy`, '비어 있으면 이 부서는 어떤 증거로도 설득되지 않습니다');
      }
    });
  }

  // 조치
  if (checkArray(r, 'actions', data.actions, {min: 2})) {
    data.actions.forEach((act, i) => {
      const p = `actions[${i}]`;
      if (!checkKeys(r, p, act, ['id', 'label', 'fixes'], ['engineDisposition'])) return;
      checkId(r, `${p}.id`, act.id);
      checkText(r, `${p}.label`, act.label);
      if (act.fixes !== null && !causeIds.has(act.fixes)) r.error(`${p}.fixes`, `trueCause/decoyCause의 id 또는 null이어야 합니다 (현재: ${show(act.fixes)})`);
      if (act.engineDisposition !== undefined) {
        if (!base) r.error(`${p}.engineDisposition`, 'baseIncident가 있는 사례에서만 쓸 수 있습니다');
        else if (!base.dispositions.includes(act.engineDisposition)) r.error(`${p}.engineDisposition`, `${data.baseIncident} 엔진 처분 id여야 합니다: ${base.dispositions.join(', ')} (현재: ${show(act.engineDisposition)})`);
      }
    });
    checkUniqueIds(r, 'actions', data.actions);
    if (isObject(data.trueCause) && !data.actions.some(a => a?.fixes === data.trueCause.id)) {
      r.error('actions', '참 원인을 해결하는 조치(fixes = trueCause.id)가 하나도 없습니다');
    }
  }

  // 재발 방지
  if (checkArray(r, 'prevention', data.prevention, {min: 2})) {
    data.prevention.forEach((pv, i) => {
      const p = `prevention[${i}]`;
      if (!checkKeys(r, p, pv, ['id', 'label', 'good', 'why'])) return;
      checkId(r, `${p}.id`, pv.id);
      checkText(r, `${p}.label`, pv.label);
      checkText(r, `${p}.why`, pv.why);
      if (typeof pv.good !== 'boolean') r.error(`${p}.good`, `true 또는 false여야 합니다 (현재: ${show(pv.good)})`);
    });
    checkUniqueIds(r, 'prevention', data.prevention);
    if (!data.prevention.some(pv => pv?.good === true)) r.error('prevention', 'good: true인 방지책이 하나 이상 있어야 합니다');
  }
  return r;
}

// ---------- debrief_rules.json ----------

export function validateDebriefRules(data, file = 'debrief_rules.json') {
  const r = createReporter(file);
  if (!checkKeys(r, '(파일 전체)', data, ['version', 'rules'], ['$comment'])) return r;
  checkVersion(r, data);
  if (!checkArray(r, 'rules', data.rules, {min: 1})) return r;
  data.rules.forEach((rule, i) => {
    const p = `rules[${i}]`;
    if (!checkKeys(r, p, rule, ['id', 'kind', 'metric', 'op', 'value', 'message'], ['modes', 'priority'])) return;
    checkId(r, `${p}.id`, rule.id);
    checkText(r, `${p}.message`, rule.message);
    if (!['good', 'improve'].includes(rule.kind)) r.error(`${p}.kind`, `"good"(칭찬) 또는 "improve"(개선점)여야 합니다 (현재: ${show(rule.kind)})`);

    const metric = METRICS[rule.metric];
    if (!metric) {
      r.error(`${p}.metric`, `알 수 없는 지표입니다 (현재: ${show(rule.metric)}). CONTRACTS.md의 지표 목록을 확인하세요`);
    } else {
      if (typeof rule.value !== metric.type) r.error(`${p}.value`, `${rule.metric}는 ${metric.type} 값과 비교합니다 (현재: ${show(rule.value)})`);
      if (NUMBER_ONLY_OPS.includes(rule.op) && metric.type !== 'number') r.error(`${p}.op`, `${rule.op}는 숫자 지표에만 쓸 수 있습니다. eq/neq를 쓰세요`);
    }
    if (!OPS.includes(rule.op)) r.error(`${p}.op`, `${OPS.join(', ')} 중 하나여야 합니다 (현재: ${show(rule.op)})`);

    if (rule.modes !== undefined && checkArray(r, `${p}.modes`, rule.modes, {min: 1})) {
      rule.modes.forEach((m, j) => {
        if (!METRICS.mode.modes.includes(m)) r.error(`${p}.modes[${j}]`, `${METRICS.mode.modes.join('/')} 중 하나여야 합니다 (현재: ${show(m)})`);
        else if (metric && !metric.modes.includes(m)) r.error(`${p}.modes[${j}]`, `${rule.metric} 지표는 ${m} 모드에서 계산되지 않습니다 (계산 모드: ${metric.modes.join(', ')})`);
      });
    }
    if (rule.priority !== undefined && (!Number.isInteger(rule.priority) || rule.priority < 1 || rule.priority > 9)) {
      r.error(`${p}.priority`, `1~9 정수여야 합니다(작을수록 먼저 보여줌) (현재: ${show(rule.priority)})`);
    }
  });
  checkUniqueIds(r, 'rules', data.rules);
  return r;
}

// ---------- 전체 검사 ----------

// files: { 'easy_steps.json': data, 'personas.json': data, 'debrief_rules.json': data, 'cases/case-001.json': data, ... }
export function validateContent(files, flow) {
  const results = [];
  const need = ['easy_steps.json', 'personas.json', 'debrief_rules.json'];
  const missing = need.filter(name => !(name in files));
  if (missing.length) results.push({errors: missing.map(name => `[${name}] 파일이 없습니다`), warnings: []});

  for (const [name, data] of Object.entries(files)) {
    if (data instanceof Error) {
      results.push({errors: [`[${name}] JSON 문법 오류: ${data.message}`], warnings: []});
    } else if (name === 'easy_steps.json') results.push(validateEasySteps(data, flow, name));
    else if (name === 'personas.json') results.push(validatePersonas(data, name));
    else if (name === 'debrief_rules.json') results.push(validateDebriefRules(data, name));
    else if (/^cases\/case-\d{3}\.json$/.test(name)) results.push(validateCase(data, name));
    else results.push({errors: [], warnings: [`[${name}] 계약에 없는 파일이라 엔진이 읽지 않습니다 (사례는 cases/case-001.json 형식)`]});
  }

  const caseIds = Object.keys(files).filter(n => n.startsWith('cases/'));
  if (caseIds.length === 0) results.push({errors: ['[cases/] 사례 파일이 하나도 없습니다'], warnings: []});

  return {
    errors: results.flatMap(x => x.errors),
    warnings: results.flatMap(x => x.warnings),
  };
}
