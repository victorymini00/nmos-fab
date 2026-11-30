import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import flow from '../src/data/process_flow.json' with {type: 'json'};
import {applyAction, createLot} from '../src/systems/runsheet.js';
import {registerCases} from '../src/systems/caseRegistry.js';
import {requestClaude} from '../src/systems/advisor.js';
import {
  buildMeetingPacket, buildReactionPacket, sanitizeCaseMeeting, sanitizeReaction, ruleBasedMeeting, ruleBasedReaction, MEETING_PROMPT, REACTION_PROMPT, MEETING_MINUTES,
} from '../src/systems/caseMeeting.js';

const case001 = JSON.parse(readFileSync(new URL('../src/data/content/cases/case-001.json', import.meta.url), 'utf8'));
registerCases([case001]);
const at = '2026-11-30T08:00:00Z';
const go = (s, a) => applyAction(s, flow, a, at);
const start = () => go(go(createLot(), {type: 'set-mode', mode: 'hard'}), {type: 'case-start', caseId: 'case-001'});

// AI에게 절대 가면 안 되는 정보
const SECRETS = ['bias', 'overrun', '계측기 편향', '산화로 과성장', 'pointsTo', 'refutedBy', 'trueCause', 'decoy', 'fixes', 'recalibrate', 'ref-reads-thick', 'log-normal', '"good"'];
const hidden = case001.departments.find(d => d.role === 'MET').hidden.fact;

test('회의 패킷: 확보한 증거와 공개된 사정만, 정답 정보는 없다', () => {
  let s = start();
  let text = JSON.stringify(buildMeetingPacket(s));
  for (const secret of SECRETS) assert.ok(!text.includes(secret), `${secret} 노출`);
  assert.ok(!text.includes(hidden), '공개 전 숨긴 사정 노출');
  assert.deepEqual(buildMeetingPacket(s).evidence, []);

  s = go(s, {type: 'case-investigate', investigationId: 'reference-check'});
  const packet = buildMeetingPacket(s, '누구 책임인가요?');
  text = JSON.stringify(packet);
  for (const secret of SECRETS) assert.ok(!text.includes(secret), `${secret} 노출`);
  assert.equal(packet.departments.find(d => d.role === 'MET').revealedFact, hidden, '조사 후에는 공개');
  assert.equal(packet.departments.find(d => d.role === 'PE').revealedFact, null);
  assert.deepEqual(packet.evidence.map(e => e.id), ['E1'], '증거 id는 짧은 번호로 바꿔 넘긴다');
  assert.equal(packet.departments.find(d => d.role === 'PE').name, '박서준 책임', '부서 성격 포함');
});

test('반응 패킷: 엔진 판정과, 설득됐을 때만 대사 방향을 넘긴다', () => {
  let s = start();
  s = go(s, {type: 'case-investigate', investigationId: 'furnace-log'});
  s = go(s, {type: 'case-present', role: 'MET', evidenceId: 'log-normal'});
  let p = buildReactionPacket(s, 0);
  assert.equal(p.engineVerdict, 'not-refuted');
  assert.equal(p.concedeDirection, null);
  s = go(s, {type: 'case-present', role: 'PE', evidenceId: 'log-normal'});
  p = buildReactionPacket(s, 1);
  assert.equal(p.engineVerdict, 'refuted');
  assert.equal(p.concedeDirection, case001.departments.find(d => d.role === 'PE').concedeLine);
  for (const secret of ['pointsTo', 'refutedBy', 'trueCause', 'log-normal']) assert.ok(!JSON.stringify(p).includes(secret), secret);
});

test('AI 회의 응답 검증: 없는 부서는 오류, 확보하지 않은 증거 인용은 지우고 기록', () => {
  let s = go(start(), {type: 'case-investigate', investigationId: 'reference-check'});
  const packet = buildMeetingPacket(s);
  const ok = sanitizeCaseMeeting('```json\n{"statements":[{"role":"MET","line":"교정은 받았습니다.","cites":["E1","E9"]},{"role":"PE","line":"산화로를 봐야죠.","cites":[]}]}\n```', packet);
  assert.deepEqual(ok.statements[0].cites, ['E1']);
  assert.deepEqual(ok.statements[0].inventedCites, ['E9']);
  assert.throws(() => sanitizeCaseMeeting('{"statements":[{"role":"MET","line":"x"}]}', packet), /PE 발언이 없습니다/);
  assert.throws(() => sanitizeCaseMeeting('설명만 있음', packet), /JSON/);
  assert.equal(sanitizeReaction('{"line":"  알겠습니다.  "}').line, '알겠습니다.');
  assert.throws(() => sanitizeReaction('{"line":""}'), /비어/);
});

test('회의·반응 기록은 엔진이 검증해 저장하고, 인용은 실제 증거 id로 바꾼다', () => {
  let s = go(start(), {type: 'case-investigate', investigationId: 'reference-check'});
  const packet = buildMeetingPacket(s);
  s = go(s, {type: 'case-meeting', source: 'ai', model: 'test', question: 'q',
    statements: [{role: 'MET', line: '교정은 받았습니다.', cites: ['E1'], inventedCites: ['E9']}, {role: 'PE', line: '산화로 문제입니다.', cites: [], inventedCites: []}]});
  assert.deepEqual(s.case.meetings[0].statements[0].cites, ['ref-reads-thick']);
  assert.equal(s.case.minutes, 20 + MEETING_MINUTES, '회의 시간 포함');
  s = go(s, {type: 'case-meeting', source: 'rules', ...ruleBasedMeeting(packet)});
  assert.equal(s.case.meetings.length, 2);
  assert.throws(() => go(s, {type: 'case-meeting', source: 'ai', statements: [{role: 'MET', line: 'x'}]}), /발언 수/);

  s = go(s, {type: 'case-present', role: 'MET', evidenceId: 'ref-reads-thick'});
  const reaction = ruleBasedReaction(buildReactionPacket(s, 0));
  assert.match(reaction.line, /접겠습니다/);
  s = go(s, {type: 'case-reaction', index: 0, source: 'rules', ...reaction});
  assert.equal(s.case.presented[0].reaction.line, reaction.line);
  assert.throws(() => go(s, {type: 'case-reaction', index: 0, source: 'rules', line: '다시'}), /이미/);
  assert.throws(() => go(s, {type: 'case-reaction', index: 5, source: 'rules', line: 'x'}), /제시 기록/);
});

test('AI 호출: 시스템 프롬프트와 패킷만 보내고, 응답을 검증해 쓴다 (가짜 fetch)', async () => {
  let s = go(start(), {type: 'case-investigate', investigationId: 'reference-check'});
  s = go(s, {type: 'case-present', role: 'MET', evidenceId: 'ref-reads-thick'});
  const packet = buildReactionPacket(s, 0);
  let sent;
  const fetchFn = async (url, init) => {
    sent = JSON.parse(init.body);
    return {ok: true, json: async () => ({content: [{type: 'text', text: '{"line":"기준 시료까지 그렇다면 장비를 다시 보겠습니다."}'}]})};
  };
  const text = await requestClaude({system: REACTION_PROMPT, user: `패킷:\n${JSON.stringify(packet)}`, apiKey: 'test-key', fetchFn});
  assert.equal(sent.system, REACTION_PROMPT);
  for (const secret of SECRETS) assert.ok(!sent.messages[0].content.includes(secret), `${secret}가 AI 요청에 포함됨`);
  assert.match(sanitizeReaction(text).line, /장비를 다시/);
});

test('프롬프트는 정답을 알려주지 말고 엔진 판정을 바꾸지 말라고 지시한다', () => {
  assert.match(MEETING_PROMPT, /정답을 알려주지 않는다/);
  assert.match(REACTION_PROMPT, /판정을 바꾸지 않는다/);
  assert.match(REACTION_PROMPT, /null이면 숨긴 사정이 있다고 암시하지 않는다/);
});
