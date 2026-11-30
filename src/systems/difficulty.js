// 모드별 규칙 읽기 (src/data/difficulty.json).
// 화면·로직 코드는 `if (mode === 'normal')`처럼 모드 이름으로 분기하지 않고,
// rulesFor(state).recipe.prefill 처럼 규칙 값을 읽어 동작을 정합니다.
// 모드가 없는 상태(기존 저장 데이터, 모드 선택 전)는 defaults = 기존 게임 동작을 씁니다.
import config from '../data/difficulty.json' with {type: 'json'};

// 각 규칙의 허용 값. 새 스위치를 추가하면 여기와 difficulty.json defaults에 함께 넣습니다.
export const RULE_SCHEMA = {
  recipe: {
    prefill: ['target', 'blank'], // 입력칸을 정답값으로 채울지, 비워 둘지
    locked: 'boolean', // 레시피 수정 불가(정답 고정)
  },
  alignment: {
    showNumbers: ['live', 'after-exposure', 'never'], // 정렬 오차 숫자 표시 시점
  },
  metrology: {
    autoMeasure: 'boolean', // 실행 직후 계측을 자동으로 수행
  },
  tryChange: {
    enabled: 'boolean', // 조건 바꿔보기(상태 복제 후 실행, 원래대로 복원)
  },
  tour: {
    enabled: 'boolean', // 이지 투어(설명 → 정답 레시피 실행 → 단면 비교 → 퀴즈) 진행
  },
  cases: {
    enabled: 'boolean', // 하드 사례(이상 Lot에서 시작하는 트러블슈팅) 진행
  },
  rework: {
    sameOperation: 'boolean', // 측정 불합격 시 같은 공정을 다시 실행
    photoRestartLimit: 'limit', // 포토 재작업 횟수 (null = 제한 없음)
    rollbackLimit: 'limit', // 이미 서명한 다른 공정으로 되돌리기 횟수 (null = 제한 없음)
  },
  hold: {
    autoOnFail: 'boolean', // 측정 불합격 시 Lot 자동 HOLD
  },
  guidance: {
    nextStepHint: 'boolean', // 다음에 갈 장비·할 일 안내
    showSpecVerdict: 'boolean', // 측정값 옆에 합격/불합격 판정 표시
  },
};

export const MODES = Object.keys(config.modes);

const show = v => (v === undefined ? '없음' : JSON.stringify(v));
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function checkValue(spec, value) {
  if (Array.isArray(spec)) return spec.includes(value) ? null : `${spec.map(show).join(' / ')} 중 하나여야 합니다`;
  if (spec === 'boolean') return typeof value === 'boolean' ? null : 'true 또는 false여야 합니다';
  if (spec === 'limit') return value === null || (Number.isInteger(value) && value >= 0) ? null : '0 이상 정수 또는 null(제한 없음)이어야 합니다';
  return '알 수 없는 규칙 형식';
}

// rules 객체를 RULE_SCHEMA와 대조합니다. complete=true면 모든 스위치가 있어야 합니다(defaults용).
function checkRules(errors, path, rules, complete) {
  if (!isObject(rules)) {
    errors.push(`${path}: 객체여야 합니다 (현재: ${show(rules)})`);
    return;
  }
  for (const [group, value] of Object.entries(rules)) {
    if (!(group in RULE_SCHEMA)) errors.push(`${path}.${group}: 알 수 없는 규칙 묶음입니다. 허용: ${Object.keys(RULE_SCHEMA).join(', ')}`);
    else if (!isObject(value)) errors.push(`${path}.${group}: 객체여야 합니다`);
  }
  for (const [group, switches] of Object.entries(RULE_SCHEMA)) {
    const values = rules[group];
    if (!isObject(values)) {
      if (complete) errors.push(`${path}.${group}: 규칙 묶음이 없습니다`);
      continue;
    }
    for (const key of Object.keys(values)) {
      if (!(key in switches)) errors.push(`${path}.${group}.${key}: 알 수 없는 스위치입니다. 허용: ${Object.keys(switches).join(', ')}`);
    }
    for (const [key, spec] of Object.entries(switches)) {
      if (!(key in values)) {
        if (complete) errors.push(`${path}.${group}.${key}: 값이 없습니다`);
        continue;
      }
      const problem = checkValue(spec, values[key]);
      if (problem) errors.push(`${path}.${group}.${key}: ${problem} (현재: ${show(values[key])})`);
    }
  }
}

export function validateDifficulty(data) {
  const errors = [];
  if (!isObject(data)) return ['(파일 전체): 객체여야 합니다'];
  if (data.version !== 1) errors.push(`version: 1이어야 합니다 (현재: ${show(data.version)})`);
  checkRules(errors, 'defaults', data.defaults, true);
  if (!isObject(data.modes)) return [...errors, 'modes: 객체여야 합니다'];
  for (const [mode, entry] of Object.entries(data.modes)) {
    const p = `modes.${mode}`;
    if (!/^[a-z]+$/.test(mode)) errors.push(`${p}: 모드 이름은 소문자 영문만 씁니다`);
    if (!isObject(entry)) {
      errors.push(`${p}: 객체여야 합니다`);
      continue;
    }
    for (const key of ['label', 'goal', 'summary']) {
      if (typeof entry[key] !== 'string' || !entry[key].trim()) errors.push(`${p}.${key}: 비어 있지 않은 문자열이어야 합니다`);
    }
    for (const key of Object.keys(entry)) {
      if (!['label', 'goal', 'summary', 'rules'].includes(key)) errors.push(`${p}.${key}: 알 수 없는 필드입니다`);
    }
    checkRules(errors, `${p}.rules`, entry.rules, false);
  }
  return errors;
}

function deepFreeze(obj) {
  for (const v of Object.values(obj)) if (isObject(v)) deepFreeze(v);
  return Object.freeze(obj);
}

// defaults 위에 모드별 덮어쓰기를 얹은 완성된 규칙을 만듭니다.
function buildRules(data, mode) {
  const rules = structuredClone(data.defaults);
  const overrides = mode ? data.modes[mode]?.rules ?? {} : {};
  for (const [group, values] of Object.entries(overrides)) Object.assign(rules[group], values);
  return deepFreeze(rules);
}

const configErrors = validateDifficulty(config);
if (configErrors.length) throw new Error(`difficulty.json 형식 오류:\n${configErrors.join('\n')}`);

const DEFAULT_RULES = buildRules(config, null);
const RULES_BY_MODE = Object.fromEntries(MODES.map(mode => [mode, buildRules(config, mode)]));

// mode: 'easy' | 'normal' | 'hard' | 'lab' | null/undefined(기존 동작)
export function rulesForMode(mode) {
  if (mode === null || mode === undefined) return DEFAULT_RULES;
  const rules = RULES_BY_MODE[mode];
  if (!rules) throw new Error(`알 수 없는 모드입니다: ${show(mode)}. 가능: ${MODES.join(', ')}`);
  return rules;
}

// Lot 상태에서 규칙을 읽습니다. state.mode가 없으면 기존 동작.
export const rulesFor = state => rulesForMode(state?.mode);

// 시작 화면용 모드 목록 (difficulty.json 순서)
export const modeList = () => MODES.map(id => ({id, label: config.modes[id].label, goal: config.modes[id].goal, summary: config.modes[id].summary}));

// 횟수 제한 확인: limit이 null이면 제한 없음
export const withinLimit = (limit, used) => limit === null || used < limit;
