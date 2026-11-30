// 책임 공방 회의: 하드 사례의 부서들이 성격(personas.json)대로 말하게 합니다.
// AI에게 넘기는 것: 플레이어가 확보한 증거, 부서의 주장·성격, 조건을 채워 공개된 숨긴 사정, 엔진이 내린 반박 판정.
// AI에게 넘기지 않는 것: 참 원인, 증거가 가리키는 원인(pointsTo), 반박 증거 목록(refutedBy), 공개 전 숨긴 사정, 조치·방지책 정답.
// 설득 성공 여부는 엔진(hardCase.js case-present)이 이미 정했고, AI는 그 결과에 맞춰 반응을 연기만 합니다.
import personas from '../data/content/personas.json' with {type: 'json'};
import {caseData} from './caseRegistry.js';
import {ADVISOR as A} from '../constants.js';

export const MAX_LINE = 300;
const clip = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINE);
const personaOf = role => personas.personas.find(p => p.role === role) ?? null;

// 확보한 증거에 짧은 id(E1, E2…)를 붙입니다. 사례 파일의 id 이름이 힌트가 되지 않게 하려는 것.
function evidenceTable(state) {
  const data = caseData(state);
  const byId = new Map(data.investigations.map(i => [i.evidence.id, i.evidence.text]));
  return state.case.evidence.map((id, i) => ({short: `E${i + 1}`, id, text: byId.get(id)}));
}

function departmentBrief(state, dep) {
  const p = personaOf(dep.role);
  return {
    role: dep.role,
    name: p?.name ?? null,
    tone: p?.tone ?? null,
    viewpoint: p?.bias ?? null,
    claim: dep.claim,
    revealedFact: state.case.unlocked.includes(dep.role) ? dep.hidden.fact : null,
    persuaded: state.case.persuaded.includes(dep.role),
  };
}

export function buildMeetingPacket(state, question = '') {
  const data = caseData(state);
  const table = evidenceTable(state);
  return {
    kind: 'case-meeting',
    title: data.title,
    symptom: data.symptom,
    evidence: table.map(e => ({id: e.short, text: e.text})),
    departments: data.departments.map(d => departmentBrief(state, d)),
    question: clip(question),
  };
}

export function buildReactionPacket(state, index) {
  const data = caseData(state);
  const presented = state.case.presented[index];
  if (!presented) throw new Error('제시 기록이 없습니다.');
  const dep = data.departments.find(d => d.role === presented.role);
  const table = evidenceTable(state);
  const shown = table.find(e => e.id === presented.evidenceId);
  return {
    kind: 'case-reaction',
    department: departmentBrief(state, dep),
    presentedEvidence: {id: shown.short, text: shown.text},
    engineVerdict: presented.refuted ? 'refuted' : 'not-refuted',
    concedeDirection: presented.refuted ? dep.concedeLine : null,
    otherEvidence: table.filter(e => e.id !== presented.evidenceId).map(e => ({id: e.short, text: e.text})),
  };
}

export const MEETING_PROMPT = `너는 교육용 반도체 팹 시뮬레이터의 "책임 공방 회의"에서 여러 부서 담당자를 연기한다.
상황: 이상이 생긴 Lot을 두고, 각 부서가 자기 쪽 책임이 아니라고 주장하는 회의다. 원인 판정은 플레이어(신입 공정 엔지니어)가 한다.
규칙:
1. 사용자 메시지의 JSON 패킷에 있는 정보만 쓴다. 패킷에 없는 측정값·로그·사실·원인을 만들어내지 않는다.
2. 각 부서는 tone(말투)과 viewpoint(평소 관점)대로, 자기 claim을 중심으로 말한다.
3. persuaded가 true인 부서는 이미 증거에 설득되어 입장을 바꾼 상태로 말한다. false인 부서는 입장을 유지한다.
4. revealedFact가 있는 부서는 그 사실이 드러났다는 것을 인정하거나 해명한다. revealedFact가 null이면 숨긴 사정이 있다고 암시하지 않는다.
5. 원인을 확정하거나 정답을 알려주지 않는다. 다른 부서를 탓하는 것은 괜찮다.
6. 말에서 언급한 증거의 id(E1 등)를 cites에 적는다. 언급하지 않았으면 빈 배열.
7. 플레이어 질문(question)이 있으면 각 부서가 자기 입장에서 짧게 답한다.
8. 한국어, 부서마다 1~3문장. 아래 JSON만 출력한다(설명·코드블록 없이). departments 순서대로 모두 출력한다.
{"statements":[{"role":"MET","line":"...","cites":["E1"]}]}`;

export const REACTION_PROMPT = `너는 교육용 반도체 팹 시뮬레이터에서 한 부서 담당자를 연기한다. 플레이어가 방금 너에게 증거 하나를 내밀었다.
규칙:
1. 사용자 메시지의 JSON 패킷에 있는 정보만 쓴다. 새 사실·수치·원인을 만들어내지 않는다.
2. tone(말투)과 viewpoint(평소 관점)를 지킨다.
3. engineVerdict가 "refuted"면 그 증거에 설득되어 자기 주장을 접는다. concedeDirection이 말하는 방향으로 반응한다.
4. engineVerdict가 "not-refuted"면 그 증거가 왜 자기 주장을 뒤집지 못하는지 말하며 입장을 유지한다. 판정을 바꾸지 않는다.
5. revealedFact가 있으면 필요할 때 인정하거나 해명한다. null이면 숨긴 사정이 있다고 암시하지 않는다.
6. 원인을 확정하거나 정답을 알려주지 않는다.
7. 한국어 1~3문장. 아래 JSON만 출력한다(설명·코드블록 없이).
{"line":"..."}`;

function parseJson(text) {
  const raw = typeof text === 'string' ? text : JSON.stringify(text);
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI 응답에서 JSON을 찾지 못했습니다.');
  return JSON.parse(raw.slice(start, end + 1));
}

// AI 회의 응답 검증: 모든 부서가 있어야 하고, 인용 id는 확보한 증거로만 (없는 id는 제거하고 기록)
export function sanitizeCaseMeeting(text, packet) {
  const data = parseJson(text);
  if (!Array.isArray(data.statements)) throw new Error('AI 응답 형식이 올바르지 않습니다.');
  const ids = new Set(packet.evidence.map(e => e.id));
  const statements = packet.departments.map(d => {
    const s = data.statements.find(x => x?.role === d.role);
    if (!s || !clip(s.line)) throw new Error(`${d.role} 발언이 없습니다.`);
    const cites = (Array.isArray(s.cites) ? s.cites : []).map(String);
    return {role: d.role, line: clip(s.line), cites: cites.filter(c => ids.has(c)), inventedCites: cites.filter(c => !ids.has(c))};
  });
  return {statements};
}

export function sanitizeReaction(text) {
  const line = clip(parseJson(text).line);
  if (!line) throw new Error('AI 반응이 비어 있습니다.');
  return {line};
}

// AI 키가 없거나 호출이 실패했을 때 쓰는 규칙 기반 발언
export function ruleBasedMeeting(packet) {
  return {statements: packet.departments.map(d => ({
    role: d.role,
    line: d.persuaded ? '제시된 증거를 보고 제 주장은 접었습니다. 다른 쪽을 확인해 보시죠.'
      : d.revealedFact ? `${d.claim} 다만 조사에서 드러난 부분은 인정합니다.` : d.claim,
    cites: [], inventedCites: [],
  }))};
}

export function ruleBasedReaction(packet) {
  return {line: packet.engineVerdict === 'refuted'
    ? '그 증거라면 반박하기 어렵네요. 제 주장은 접겠습니다.'
    : `그 증거로는 제 판단이 바뀌지 않습니다. ${packet.department.claim}`};
}

// 상태에 기록할 값 검증 (저장 재생 때도 같은 규칙). 인용 id(E1…)는 실제 증거 id로 바꿔 저장합니다.
export function validateCaseMeetingAction(state, action) {
  const data = caseData(state);
  if (!['ai', 'rules'].includes(action.source)) throw new Error('회의 출처가 올바르지 않습니다.');
  const table = evidenceTable(state);
  const toId = short => table.find(e => e.short === short)?.id;
  const roles = data.departments.map(d => d.role);
  if (!Array.isArray(action.statements) || action.statements.length !== roles.length) throw new Error('부서 발언 수가 올바르지 않습니다.');
  const statements = roles.map(role => {
    const s = action.statements.find(x => x?.role === role);
    if (!s) throw new Error(`${role} 발언이 없습니다.`);
    return {role, line: clip(s.line), cites: (s.cites ?? []).map(toId).filter(Boolean), inventedCites: (s.inventedCites ?? []).slice(0, 8).map(clip)};
  });
  return {source: action.source, model: action.source === 'ai' ? clip(action.model) : null, question: clip(action.question),
    fallbackReason: action.fallbackReason ? clip(action.fallbackReason) : null, statements};
}

export function validateReactionAction(state, action) {
  const presented = state.case.presented[action.index];
  if (!Number.isInteger(action.index) || !presented) throw new Error('반응할 제시 기록이 없습니다.');
  if (presented.reaction) throw new Error('이미 반응이 기록되었습니다.');
  if (!['ai', 'rules'].includes(action.source)) throw new Error('반응 출처가 올바르지 않습니다.');
  const line = clip(action.line);
  if (!line) throw new Error('반응이 비어 있습니다.');
  return {source: action.source, model: action.source === 'ai' ? clip(action.model) : null, line, fallbackReason: action.fallbackReason ? clip(action.fallbackReason) : null};
}

export const MEETING_MINUTES = A.meetingMinutes;
