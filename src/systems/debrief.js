// AI 디브리핑: 플레이 기록에서 지표를 계산하고(엔진), debrief_rules.json 규칙으로 피드백 항목을 고른 뒤(엔진),
// AI는 고른 항목을 자연스러운 문장으로 다듬기만 합니다. AI가 새 지적·칭찬·숫자를 넣으면 그 항목은 원문으로 되돌립니다.
// 학습 성찰 리포트에는 "시뮬레이터 기반"임을 항상 명시합니다.
import rulesFile from '../data/content/debrief_rules.json' with {type: 'json'};
import {METRICS} from './contentContract.js';
import {modeList} from './difficulty.js';
import {tourScore, tourState} from './easyTour.js';
import {caseMetrics, caseData} from './hardCase.js';

export const SIMULATOR_NOTICE = '이 리포트는 시뮬레이터 기반 학습 기록입니다. 공정 수치와 결과는 교육용 모델이 만든 값이며 실제 장비·공정 결과가 아닙니다.';
export const LIMITS = {good: 2, improve: 3};
const MAX_TEXT = 400;
const clip = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

// 디브리핑을 열 수 있는 시점: 이지 투어 완료, 하드 사례 종료, 그 외 모드는 전기적 테스트 서명 완료
export function debriefReady(state, flow) {
  if (state.mode === 'easy') return tourState(state).phase === 'done';
  if (state.mode === 'hard') return state.case?.phase === 'closed';
  if (state.mode === 'normal') return state.cursor >= flow.stages.flatMap(s => s.operations).length;
  return false;
}

// 지표 계산 (docs/CONTRACTS.md 4장 이름). 해당 모드에서 계산되지 않는 지표는 넣지 않습니다.
export function computeMetrics(state) {
  const metrics = {mode: state.mode ?? null};
  if (state.mode === 'easy') Object.assign(metrics, tourScore(state));
  if (state.mode === 'normal' || state.mode === 'hard') {
    metrics.outOfSpecSteps = state.records.filter(r => r.signature && r.measurement && r.measurement.pass === false && !r.superseded).length;
    metrics.reworkCount = state.reworkCount ?? 0;
  }
  if (state.mode === 'normal') metrics.rollbackUsed = (state.rollbacks ?? 0) > 0;
  if (state.mode === 'hard') {
    const m = caseMetrics(state);
    if (m) for (const [k, v] of Object.entries(m)) if (k !== 'mode' && v !== null) metrics[k] = v;
  }
  for (const key of Object.keys(metrics)) if (!(key in METRICS)) delete metrics[key];
  return metrics;
}

const compare = {lt: (a, b) => a < b, lte: (a, b) => a <= b, gt: (a, b) => a > b, gte: (a, b) => a >= b, eq: (a, b) => a === b, neq: (a, b) => a !== b};

// 규칙 선택: 모드가 맞고, 지표 값이 있고, 조건이 참인 규칙을 우선순위(작을수록 먼저)·파일 순서로 종류별 상한까지
export function selectFeedback(metrics, rules = rulesFile.rules) {
  const picked = rules
    .map((rule, order) => ({rule, order}))
    .filter(({rule}) => {
      const modes = rule.modes ?? METRICS[rule.metric]?.modes ?? [];
      const value = metrics[rule.metric];
      return modes.includes(metrics.mode) && value !== undefined && value !== null && compare[rule.op]?.(value, rule.value);
    })
    .sort((a, b) => (a.rule.priority ?? 5) - (b.rule.priority ?? 5) || a.order - b.order);
  const out = [];
  for (const kind of ['good', 'improve']) {
    out.push(...picked.filter(p => p.rule.kind === kind).slice(0, LIMITS[kind]).map(({rule}) => ({id: rule.id, kind, metric: rule.metric, message: rule.message})));
  }
  return out;
}

// AI에게 넘길 패킷: 고른 항목과, 그 항목이 쓰는 지표 값만 (정답·숨긴 정보 없음)
export function buildDebriefPacket(state, items) {
  const metrics = computeMetrics(state);
  const used = {};
  for (const item of items) used[item.metric] = metrics[item.metric];
  return {
    mode: modeList().find(m => m.id === state.mode)?.label ?? '기존 진행',
    items: items.map(({id, kind, message}) => ({id, kind, message})),
    metrics: used,
  };
}

export const DEBRIEF_PROMPT = `너는 교육용 반도체 팹 시뮬레이터의 디브리핑 문장을 다듬는 조교다.
규칙:
1. items의 각 message를 학습자에게 건네는 자연스러운 한국어 1~3문장으로 다듬는다. 존댓말을 쓴다.
2. message의 뜻을 바꾸지 않는다. 새로운 지적·칭찬·조언·사실을 추가하지 않는다.
3. 숫자는 message나 metrics에 있는 값만 쓴다. 새 숫자를 만들지 않는다.
4. 시뮬레이터 밖의 실제 회사·장비·사람 이야기를 하지 않는다.
5. 각 항목의 id를 그대로 유지하고, 모든 항목을 같은 순서로 출력한다.
6. 아래 JSON만 출력한다(설명·코드블록 없이).
{"items":[{"id":"...","text":"..."}]}`;

// 문장에 들어 있는 숫자들 (1,000 / 3.5 / 40% 등)
const numbersIn = text => (String(text).match(/\d+(?:[.,]\d+)*/g) ?? []).map(n => n.replace(/,/g, ''));

// AI 응답 검증: 항목 id·순서 일치, 패킷에 없는 숫자가 들어간 항목은 원문으로 되돌림
export function sanitizeDebrief(text, packet) {
  const raw = typeof text === 'string' ? text : JSON.stringify(text);
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI 응답에서 JSON을 찾지 못했습니다.');
  const data = JSON.parse(raw.slice(start, end + 1));
  if (!Array.isArray(data.items)) throw new Error('AI 응답 형식이 올바르지 않습니다.');
  const allowed = new Set([...numbersIn(JSON.stringify(packet.metrics)), ...packet.items.flatMap(i => numbersIn(i.message))]);
  return {items: packet.items.map(item => {
    const got = data.items.find(x => x?.id === item.id);
    const textOut = clip(got?.text);
    if (!textOut) return {id: item.id, text: item.message, reverted: 'missing'};
    const invented = numbersIn(textOut).filter(n => !allowed.has(n));
    if (invented.length) return {id: item.id, text: item.message, reverted: `패킷에 없는 숫자 ${invented.join(', ')}`};
    return {id: item.id, text: textOut};
  })};
}

export const ruleBasedDebrief = packet => ({items: packet.items.map(({id, message}) => ({id, text: message}))});

// 'debrief' 동작 검증: 항목은 엔진이 지금 지표로 고른 것과 정확히 같아야 합니다(AI가 항목을 더하거나 뺄 수 없음).
export function applyDebriefAction(previous, flow, action, now) {
  if (!debriefReady(previous, flow)) throw new Error('아직 디브리핑할 수 없습니다. 투어·사례·Lot을 먼저 마치세요.');
  if (!['ai', 'rules'].includes(action.source)) throw new Error('디브리핑 출처가 올바르지 않습니다.');
  const expected = selectFeedback(computeMetrics(previous));
  const items = Array.isArray(action.items) ? action.items : [];
  if (items.length !== expected.length || expected.some((e, i) => items[i]?.id !== e.id)) throw new Error('디브리핑 항목이 엔진이 고른 항목과 다릅니다.');
  const s = structuredClone(previous);
  s.debrief = {
    at: now, source: action.source, model: action.source === 'ai' ? clip(action.model) : null,
    fallbackReason: action.fallbackReason ? clip(action.fallbackReason) : null,
    items: expected.map((e, i) => ({id: e.id, kind: e.kind, text: clip(items[i].text) || e.message, reverted: items[i].reverted ? clip(items[i].reverted) : null})),
  };
  return s;
}

// ---- 보고서용 CSV 로그 ----
export const LOG_COLUMNS = ['recordedAt', 'mode', 'caseId', 'quizCorrect', 'quizTotal', 'evidenceCount', 'unsupportedJudgments', 'minutesToJudgment', 'totalScore'];
export const LOG_HEADERS = ['기록 시각', '모드', '사례', '퀴즈 정답', '퀴즈 문항', '증거 수', '근거 없는 판정 횟수', '판정까지 시간(분)', '사례 총점'];

export function logRow(state, now) {
  const m = computeMetrics(state);
  return {
    recordedAt: now,
    mode: state.mode ?? '',
    caseId: m.caseId ?? '',
    quizCorrect: m.quizCorrect ?? '',
    quizTotal: m.quizTotal ?? '',
    evidenceCount: m.evidenceCount ?? '',
    unsupportedJudgments: m.unsupportedJudgments ?? '',
    minutesToJudgment: m.minutesToJudgment ?? '',
    totalScore: state.case?.evaluation?.total ?? '',
  };
}

const cell = v => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const logCsv = rows => [LOG_HEADERS.join(','), ...rows.map(r => LOG_COLUMNS.map(c => cell(r[c])).join(','))].join('\n');

// 같은 플레이를 두 번 기록하지 않도록 쓰는 키 (Lot 시작 시각 + 모드 + 사례)
export const playKey = state => `${state.records[0]?.executedAt ?? state.case?.startedAt ?? ''}|${state.mode ?? ''}|${state.case?.id ?? ''}`;

// ---- 학습 성찰 리포트 (화면·인쇄용 데이터) ----
export function reflectionReport(state) {
  const m = computeMetrics(state);
  const mode = modeList().find(x => x.id === state.mode);
  const facts = [];
  if (state.mode === 'easy') facts.push(['퀴즈', `${m.quizCorrect} / ${m.quizTotal}`], ['조건 바꿔보기', `${m.tryChangeCount}회`]);
  if (state.mode === 'normal') facts.push(['스펙 밖으로 진행한 공정', `${m.outOfSpecSteps}개`], ['재작업', `${m.reworkCount}회`], ['되돌리기', m.rollbackUsed ? '사용' : '사용 안 함']);
  if (state.mode === 'hard') {
    facts.push(['사례', caseData(state)?.title ?? ''], ['사례 총점', `${state.case.evaluation.total} / 100`], ['확보한 증거', `${m.evidenceCount}개`],
      ['근거 없는 판정', `${m.unsupportedJudgments}회`], ['판정까지 걸린 가상 시간', `${m.minutesToJudgment}분`]);
  }
  return {
    title: '시뮬레이터 기반 학습 성찰 리포트',
    notice: SIMULATOR_NOTICE,
    mode: mode ? `${mode.label} (${mode.goal})` : '기존 진행',
    facts,
    items: state.debrief?.items ?? [],
    source: state.debrief?.source ?? null,
  };
}
