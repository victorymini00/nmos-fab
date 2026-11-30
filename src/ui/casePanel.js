// 하드 사례 화면. 보여줄 정보는 엔진의 caseView()(정답 없음)에서만 가져오고,
// 사례가 끝난 뒤에만 실제 원인·숨긴 사정·방지책 해설을 공개합니다.
import personas from '../data/content/personas.json' with {type: 'json'};
import {caseView, caseData} from '../systems/hardCase.js';
import {listCases} from '../systems/caseRegistry.js';
import {ROLE_LABELS} from '../systems/advisor.js';
import {buildMeetingPacket, buildReactionPacket, MEETING_PROMPT, REACTION_PROMPT, sanitizeCaseMeeting, sanitizeReaction, ruleBasedMeeting, ruleBasedReaction, MEETING_MINUTES} from '../systems/caseMeeting.js';
import {hasKey, requestAi} from './advisorPanel.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const nm = v => `${Number(v).toFixed(1)} nm`;
const personaOf = role => personas.personas.find(p => p.role === role);
const PHASES = [['investigate', '조사'], ['action', '판정·조치'], ['prevention', '재발 방지'], ['closed', '평가']];

// 기존 엔진 검사 결과를 한 줄로 (플레이어가 원래 장비 화면에서 보던 관측값)
function engineLine(done) {
  const r = done?.result;
  if (!r) return '';
  if (r.kind === 'metrology-reference') return `기준 시료(공칭 ${nm(r.certifiedNm)}) 측정 ${r.readings.map(v => v.toFixed(1)).join(' / ')} nm`;
  if (r.kind === 'incident-log') return `로그: 레시피 ${r.recipeMinutes}분, 실제 가동 ${Number(r.actualMinutes).toFixed(0)}분, ${r.temperatureC}°C, ${r.ambient === 'wet' ? '습식' : '건식'}`;
  if (r.observed) return `5점 측정 ${r.observed.map(o => `${o.name} ${o.valueNm.toFixed(1)}`).join(' · ')} nm (평균 ${nm(r.meanNm)})`;
  if (r.kind === 'incident2-check') return `${esc(r.label)}: ${esc(r.reading ?? r.note ?? '')}`;
  return '';
}

function pickerView() {
  const cases = listCases();
  if (!cases.length) return '<p>등록된 사례가 없습니다. src/data/content/cases/에 사례 파일을 추가하세요.</p>';
  return `<section class="case-picker"><h3>사례 고르기</h3><p class="muted">이상이 생긴 Lot에서 시작합니다. 조사에는 시간과 비용이 들고, 판정은 확보한 증거로만 할 수 있습니다.</p>
    <ul>${cases.map(c => `<li><div><strong>${esc(c.title)}</strong><p>${esc(c.symptom)}</p></div><button class="primary" data-case-start="${esc(c.id)}">이 사례 시작</button></li>`).join('')}</ul></section>`;
}

function phaseStrip(phase) {
  const index = PHASES.findIndex(([id]) => id === phase);
  return `<ol class="case-phases">${PHASES.map(([id, label], i) => `<li class="${i < index ? 'done' : i === index ? 'now' : ''}"><span>${i + 1}</span>${label}</li>`).join('')}</ol>`;
}

function investigationList(v, open) {
  return `<section class="case-block"><h4>조사</h4><ul class="case-investigations">${v.investigations.map(inv => {
    return `<li class="${inv.done ? 'done' : ''}"><div><strong>${esc(inv.label)}</strong><span class="cost">${inv.minutes}분 · 비용 ${inv.cost}</span>
      ${inv.done ? `<p class="evidence">${esc(inv.evidence)}</p>${engineLine(inv.done) ? `<p class="engine">${engineLine(inv.done)}</p>` : ''}` : ''}</div>
      ${inv.done ? '<span class="tag">완료</span>' : open ? `<button class="secondary" data-investigate="${esc(inv.id)}">조사하기</button>` : ''}</li>`;
  }).join('')}</ul></section>`;
}

function departmentCards(v, open) {
  const options = v.evidence.map(e => `<option value="${esc(e.id)}">${esc(e.text)}</option>`).join('');
  return `<section class="case-block"><h4>부서 입장</h4><div class="case-departments">${v.departments.map(d => {
    const p = personaOf(d.role);
    const last = d.presented.at(-1);
    const result = d.persuaded ? '<p class="verdict ok">증거로 주장을 꺾었습니다. 이 부서는 입장을 바꿨습니다.</p>'
      : last ? '<p class="verdict no">제시한 증거로는 이 부서의 주장을 꺾지 못했습니다.</p>' : '';
    const said = last?.reaction ? `<blockquote class="reaction"><p>${esc(last.reaction.line)}</p><cite>${last.reaction.source === 'ai' ? '생성형 AI가 연기한 반응' : '규칙 기반 반응'}</cite></blockquote>` : '';
    return `<article class="${d.persuaded ? 'persuaded' : ''}"><header><strong>${esc(ROLE_LABELS[d.role] ?? d.role)}</strong>${p ? `<span>${esc(p.name)}</span>` : ''}</header>
      <p class="claim">${esc(d.claim)}</p>
      ${d.hidden ? `<p class="hidden-fact"><strong>조사로 드러난 사정</strong> ${esc(d.hidden)}</p>` : ''}
      ${result}${said}
      <p class="muted reaction-status" data-status-role="${esc(d.role)}" role="status"></p>
      ${open && !d.persuaded && v.evidence.length ? `<form class="present-form" data-role="${esc(d.role)}"><select name="evidence" aria-label="제시할 증거">${options}</select><button class="secondary">이 증거 제시</button></form>` : ''}
    </article>`;
  }).join('')}</div></section>`;
}

function meetingBlock(state, open) {
  const data = caseData(state);
  const meetings = state.case.meetings ?? [];
  const evText = id => data.investigations.find(i => i.evidence.id === id)?.evidence.text ?? id;
  const card = m => `<div class="meeting-round"><p class="muted">${m.source === 'ai' ? `생성형 AI가 연기한 회의 · ${esc(m.model)}` : '규칙 기반 회의 (AI 미사용)'}${m.fallbackReason ? ` · AI 실패로 대체: ${esc(m.fallbackReason)}` : ''}${m.question ? ` · 질문: ${esc(m.question)}` : ''}</p>
    ${m.statements.map(st => `<p class="statement"><strong>${esc(ROLE_LABELS[st.role] ?? st.role)}</strong> ${esc(st.line)}${st.cites.length ? `<span class="cites">인용: ${st.cites.map(id => esc(evText(id))).join(' / ')}</span>` : ''}${st.inventedCites.length ? '<span class="warn">확보하지 않은 증거 인용을 지웠습니다.</span>' : ''}</p>`).join('')}</div>`;
  return `<section class="case-block"><h4>책임 공방 회의</h4>
    <p class="muted">부서들이 지금까지 확보한 증거와 드러난 사정만 보고 각자 입장을 말합니다. 회의 한 번에 ${MEETING_MINUTES}분이 듭니다. 원인 판정은 여러분이 합니다.</p>
    ${open ? `<form id="case-meeting-form"><input name="question" maxlength="200" placeholder="부서들에게 물어볼 것 (선택)"><div class="tool-actions">${hasKey() ? '<button class="secondary" name="source" value="ai">AI로 회의 열기</button>' : ''}<button class="secondary" name="source" value="rules">규칙 기반으로 회의 열기</button></div><p class="muted" id="meeting-status" role="status"></p></form>` : ''}
    ${meetings.slice().reverse().map(card).join('')}</section>`;
}

function judgeForm(v) {
  return `<section class="case-block"><h4>원인 판정</h4>
    <form id="judge-form"><fieldset><legend>원인</legend>${v.causes.map(c => `<label class="check"><input type="radio" name="cause" value="${esc(c.id)}" required> <span><strong>${esc(c.label)}</strong> ${esc(c.detail)}</span></label>`).join('')}</fieldset>
    <fieldset><legend>근거로 쓸 증거</legend>${v.evidence.length ? v.evidence.map(e => `<label class="check"><input type="checkbox" name="basis" value="${esc(e.id)}"> <span>${esc(e.text)}</span></label>`).join('') : '<p class="muted">아직 확보한 증거가 없습니다. 조사부터 하는 것을 권합니다.</p>'}</fieldset>
    <button class="primary">이 원인으로 판정</button></form></section>`;
}

function actionBlock(v) {
  const log = v.actionLog.map(a => `<li><strong>${esc(v.actions.find(x => x.id === a.actionId)?.label)}</strong> → ${esc(a.verification)}</li>`).join('');
  const judged = v.judgments.at(-1);
  const cause = judged ? v.causes.find(c => c.id === judged.causeId) : null;
  return `<section class="case-block"><h4>조치</h4>${cause ? `<p>판정한 원인: <strong>${esc(cause.label)}</strong>. 이 판단에 맞는 조치를 고르세요. 조치 후 재측정으로 결과를 확인합니다.</p>` : ''}
    ${log ? `<ul class="case-log">${log}</ul>` : ''}
    ${v.phase === 'action' ? `<div class="tool-actions">${v.actions.map(a => `<button class="secondary" data-act="${esc(a.id)}">${esc(a.label)}</button>`).join('')}</div>` : ''}</section>`;
}

function preventionForm(v) {
  return `<section class="case-block"><h4>재발 방지</h4><form id="prevent-form">${v.prevention.map(p => `<label class="check"><input type="checkbox" name="prevention" value="${esc(p.id)}"> <span>${esc(p.label)}</span></label>`).join('')}
    <button class="primary">재발 방지책 확정</button></form></section>`;
}

const ITEMS = [['conclusion', '결론 정확도'], ['evidence', '근거 강도'], ['action', '조치 결과'], ['efficiency', '조사 효율'], ['persuasion', '설득']];

function evaluationView(state, v) {
  const data = caseData(state);
  const e = state.case.evaluation;
  const d = e.detail;
  const notes = {
    conclusion: d.wrong ? `틀린 판정 ${d.wrong}회` : '첫 판정부터 정확',
    evidence: `결정적 근거 ${d.strong}/${d.needed}개${d.unsupported ? `, 근거 없는 판정 ${d.unsupported}회` : ''}`,
    action: `${d.firstFix === 0 ? '첫 조치로 해결' : `${d.firstFix + 1}번째 조치로 해결`}, 재발 방지 ${d.preventionScore}점`,
    efficiency: `조사 ${d.investigations}회 (그중 결정적 ${d.useful}회)`,
    persuasion: d.contestable ? `설득한 부서 ${d.persuaded}/${d.contestable}${d.failed ? `, 맞지 않는 증거 제시 ${d.failed}회` : ''}` : '설득할 부서 없음',
  };
  return `<section class="case-block case-result"><h4>평가</h4><p class="total"><strong>${e.total}</strong> / 100</p>
    <table><tbody>${ITEMS.map(([k, label]) => `<tr><th>${label}</th><td class="bar"><span style="width:${e[k]}%"></span></td><td class="num">${e[k]}</td><td class="note">${esc(notes[k])}</td></tr>`).join('')}</tbody></table>
    <h4>실제 원인</h4><p><strong>${esc(data.trueCause.label)}</strong>: ${esc(data.trueCause.detail)}</p>
    <h4>부서들이 숨겼던 사정</h4><ul>${data.departments.filter(x => x.hidden).map(x => `<li><strong>${esc(ROLE_LABELS[x.role])}</strong> ${esc(x.hidden.fact)}${state.case.unlocked.includes(x.role) ? '' : ' <span class="muted">(조사로 밝히지 못함)</span>'}</li>`).join('') || '<li>없음</li>'}</ul>
    <h4>재발 방지책 해설</h4><ul>${data.prevention.map(p => `<li>${p.good ? '적절' : '부적절'} · ${esc(p.label)}${state.case.prevention.includes(p.id) ? ' <strong>(선택함)</strong>' : ''}<br><span class="muted">${esc(p.why)}</span></li>`).join('')}</ul>
    <p class="muted">시뮬레이터 기반 평가입니다. 디브리핑에서 이번 풀이를 돌아볼 수 있습니다.</p></section>`;
}

export function casePanelHtml(state) {
  if (!state.case) return pickerView();
  const v = caseView(state);
  const open = v.phase === 'investigate' || v.phase === 'action';
  let body = '';
  if (v.phase === 'closed') body = evaluationView(state, v);
  else {
    body = `${investigationList(v, open)}${departmentCards(v, open)}${meetingBlock(state, open)}`;
    if (open) body += judgeForm(v);
    if (v.phase === 'action' || v.phase === 'prevention' || v.actionLog.length) body += actionBlock(v);
    if (v.phase === 'prevention') body += preventionForm(v);
  }
  return `<div class="case">${phaseStrip(v.phase)}
    <header class="case-head"><h3>${esc(v.title)}</h3><p>${esc(v.symptom)}</p><p class="ledger">조사에 쓴 시간 <strong>${v.minutes}분</strong> · 비용 <strong>${v.cost}</strong> · 확보한 증거 <strong>${v.evidence.length}개</strong></p></header>
    <p id="action-error" class="error" role="alert"></p>
    ${body}</div>`;
}

const packetText = packet => `패킷:\n${JSON.stringify(packet)}`;

// 증거 제시 → 엔진 판정 기록 → 부서 반응(AI 연기, 실패 시 규칙 기반) 기록
async function react(global, getState, role) {
  const state = getState();
  const index = state.case.presented.length - 1;
  if (index < 0 || state.case.presented[index].role !== role || state.case.presented[index].reaction) return;
  const packet = buildReactionPacket(state, index);
  let result;
  if (hasKey()) {
    try {
      const {text, model} = await requestAi(REACTION_PROMPT, packetText(packet));
      result = {source: 'ai', model, ...sanitizeReaction(text)};
    } catch (error) {
      result = {source: 'rules', fallbackReason: error.message, ...ruleBasedReaction(packet)};
    }
  } else result = {source: 'rules', ...ruleBasedReaction(packet)};
  global({type: 'case-reaction', index, ...result});
}

async function meeting(global, getState, source, question, status) {
  const packet = buildMeetingPacket(getState(), question);
  let result;
  if (source === 'ai') {
    status.textContent = '부서 담당자들이 입장을 정리하고 있습니다…';
    try {
      const {text, model} = await requestAi(MEETING_PROMPT, packetText(packet));
      result = {source: 'ai', model, ...sanitizeCaseMeeting(text, packet)};
    } catch (error) {
      result = {source: 'rules', fallbackReason: error.message, ...ruleBasedMeeting(packet)};
    }
  } else result = {source: 'rules', ...ruleBasedMeeting(packet)};
  global({type: 'case-meeting', question, ...result});
}

export function bindCase(content, {global, getState}) {
  for (const b of content.querySelectorAll('[data-case-start]')) b.addEventListener('click', () => global({type: 'case-start', caseId: b.dataset.caseStart}));
  for (const b of content.querySelectorAll('[data-investigate]')) b.addEventListener('click', () => global({type: 'case-investigate', investigationId: b.dataset.investigate}));
  for (const f of content.querySelectorAll('.present-form')) {
    f.addEventListener('submit', e => {
      e.preventDefault();
      const role = f.dataset.role;
      const before = getState().case.presented.length;
      const evidenceId = new FormData(f).get('evidence');
      for (const el of f.elements) el.disabled = true;
      const status = content.querySelector(`[data-status-role="${role}"]`);
      if (status) status.textContent = hasKey() ? '부서가 반응하는 중…' : '';
      global({type: 'case-present', role, evidenceId});
      if (getState().case.presented.length > before) react(global, getState, role);
    });
  }
  const mf = content.querySelector('#case-meeting-form');
  mf?.addEventListener('submit', e => {
    e.preventDefault();
    for (const el of mf.querySelectorAll('button')) el.disabled = true;
    meeting(global, getState, e.submitter?.value ?? 'rules', String(new FormData(mf).get('question') ?? ''), content.querySelector('#meeting-status'));
  });
  content.querySelector('#judge-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    global({type: 'case-judge', causeId: d.get('cause'), basis: d.getAll('basis')});
  });
  for (const b of content.querySelectorAll('[data-act]')) b.addEventListener('click', () => global({type: 'case-act', actionId: b.dataset.act}));
  content.querySelector('#prevent-form')?.addEventListener('submit', e => {
    e.preventDefault();
    global({type: 'case-prevent', ids: new FormData(e.currentTarget).getAll('prevention')});
  });
}
