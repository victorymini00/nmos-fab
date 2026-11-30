// 하드 사례 화면. 보여줄 정보는 엔진의 caseView()(정답 없음)에서만 가져오고,
// 사례가 끝난 뒤에만 실제 원인·숨긴 사정·방지책 해설을 공개합니다.
import personas from '../data/content/personas.json' with {type: 'json'};
import {caseView, caseData} from '../systems/hardCase.js';
import {listCases} from '../systems/caseRegistry.js';
import {ROLE_LABELS} from '../systems/advisor.js';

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
    return `<article class="${d.persuaded ? 'persuaded' : ''}"><header><strong>${esc(ROLE_LABELS[d.role] ?? d.role)}</strong>${p ? `<span>${esc(p.name)}</span>` : ''}</header>
      <p class="claim">${esc(d.claim)}</p>
      ${d.hidden ? `<p class="hidden-fact"><strong>조사로 드러난 사정</strong> ${esc(d.hidden)}</p>` : ''}
      ${result}
      ${open && !d.persuaded && v.evidence.length ? `<form class="present-form" data-role="${esc(d.role)}"><select name="evidence" aria-label="제시할 증거">${options}</select><button class="secondary">이 증거 제시</button></form>` : ''}
    </article>`;
  }).join('')}</div></section>`;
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
    body = `${investigationList(v, open)}${departmentCards(v, open)}`;
    if (open) body += judgeForm(v);
    if (v.phase === 'action' || v.phase === 'prevention' || v.actionLog.length) body += actionBlock(v);
    if (v.phase === 'prevention') body += preventionForm(v);
  }
  return `<div class="case">${phaseStrip(v.phase)}
    <header class="case-head"><h3>${esc(v.title)}</h3><p>${esc(v.symptom)}</p><p class="ledger">조사에 쓴 시간 <strong>${v.minutes}분</strong> · 비용 <strong>${v.cost}</strong> · 확보한 증거 <strong>${v.evidence.length}개</strong></p></header>
    <p id="action-error" class="error" role="alert"></p>
    ${body}</div>`;
}

export function bindCase(content, {global}) {
  for (const b of content.querySelectorAll('[data-case-start]')) b.addEventListener('click', () => global({type: 'case-start', caseId: b.dataset.caseStart}));
  for (const b of content.querySelectorAll('[data-investigate]')) b.addEventListener('click', () => global({type: 'case-investigate', investigationId: b.dataset.investigate}));
  for (const f of content.querySelectorAll('.present-form')) {
    f.addEventListener('submit', e => { e.preventDefault(); global({type: 'case-present', role: f.dataset.role, evidenceId: new FormData(f).get('evidence')}); });
  }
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
