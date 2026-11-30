// 이지 투어 화면. 진행 판정은 엔진(src/systems/easyTour.js)이 하고, 이 파일은 보여주기와 버튼 연결만 합니다.
import {TOUR_STEPS, tourState, currentStep, previewTryChange, tourScore} from '../systems/easyTour.js';
import {PROCESS_GROUPS} from '../systems/contentContract.js';
import {rulesFor} from '../systems/difficulty.js';
import {tourContext} from '../systems/runsheet.js';
import {crossSection, resultSummary} from './processPanels.js';
import {isThicknessOperation} from '../systems/metrology.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const display = v => ({wet: '습식', dry: '건식', apply: '처리', skip: '생략', on: '켬', off: '끔'}[v] ?? v);
const stageOf = (flow, id) => flow.stages.find(s => s.id === id);
const LEGEND = '<p class="tour-legend">보라: 양성 PR · 청록: SiO₂ · 남색: Si · 개념 단면이며 수직/수평 비례가 아닙니다.</p>';

// 8대 공정 진행 표시
function groupStrip(state, steps) {
  const tour = tourState(state);
  const doneGroups = new Set(steps.slice(0, tour.index).map(s => s.processGroup.number));
  const now = steps[tour.index]?.processGroup.number;
  return `<ol class="tour-groups">${Object.entries(PROCESS_GROUPS).map(([n, name]) => {
    const cls = Number(n) === now ? 'now' : doneGroups.has(Number(n)) ? 'done' : '';
    return `<li class="${cls}"><span>${n}</span>${esc(name)}</li>`;
  }).join('')}</ol>`;
}

// 정답 레시피 목록 (이지 모드에서는 고정)
function recipeBox(flow, stageId) {
  const stage = stageOf(flow, stageId);
  const rows = stage.operations.filter(op => op.parameters.length).map(op =>
    `<li>${esc(op.id)}: ${op.parameters.map(p => `${esc(p.label)} ${esc(display(p.target))}${esc(p.unit ? ` ${p.unit}` : '')}`).join(' · ')}</li>`).join('');
  return `<div class="target-box"><strong>${stage.number}단계 ${esc(stage.title)} · 정답 레시피(고정)</strong>${rows ? `<ul>${rows}</ul>` : '<p>바꿀 조건이 없는 공정입니다.</p>'}<p class="muted">실행하면 이 단계의 공정을 정답 레시피로 진행하고, 계측과 확인 서명까지 자동으로 마칩니다.</p></div>`;
}

// 공정 결과 한 줄. 두께 공정은 참값을 숨기고 계측값만 보여 줍니다(기존 화면과 같은 원칙).
function recordLine(record, op) {
  if (isThicknessOperation(op)) {
    const m = record?.measurement;
    const nm = m?.meanNm ?? m?.thicknessNm;
    return nm === undefined ? '계측 전' : `계측 평균 ${Number(nm).toFixed(1)} nm${m.pass === false ? ' · 규격 밖' : ''}`;
  }
  return record ? resultSummary(record.result) : '';
}

function stageResults(state, flow, stageId) {
  const stage = stageOf(flow, stageId);
  const rows = stage.operations.map(op => {
    const r = [...state.records].reverse().find(x => x.operationId === op.id && !x.superseded);
    return r ? `<li><strong>${esc(op.id)}</strong> ${recordLine(r, op)}</li>` : '';
  }).join('');
  return rows ? `<ul class="tour-results">${rows}</ul>` : '';
}

function compareBox(state, flow, step, showPreview) {
  const before = tourState(state).before[step.id];
  const sections = before
    ? `<div class="tour-compare"><figure><figcaption>실행 전</figcaption>${crossSection(before, flow)}</figure><figure><figcaption>실행 후</figcaption>${crossSection(state, flow)}</figure></div>`
    : `<div class="tour-compare"><figure><figcaption>현재 단면 (앞 단계에서 이미 실행됨)</figcaption>${crossSection(state, flow)}</figure></div>`;
  let tryBox = '';
  if (step.tryChange && rulesFor(state).tryChange.enabled && before) {
    const tc = step.tryChange;
    const op = stageOf(flow, step.stageId).operations.find(o => o.id === tc.operationId);
    const param = op.parameters.find(p => p.key === tc.param);
    const line = record => (record ? recordLine(record, op) : '');
    const label = `${param.label}: ${display(param.target)} → ${display(tc.value)}${param.unit ? ` ${param.unit}` : ''}`;
    if (!showPreview) {
      tryBox = `<div class="tour-try"><strong>조건 바꿔보기</strong><p>${esc(label)}로 바꾸면 어떻게 될까요? 실제 Lot은 바뀌지 않습니다.</p><button type="button" class="secondary" id="tour-try">바꿔서 실행해 보기</button></div>`;
    } else {
      const preview = previewTryChange(state, flow, step, tourContext(flow));
      tryBox = `<div class="tour-try open"><strong>조건 바꿔보기 · ${esc(label)}</strong>
        <div class="tour-compare"><figure><figcaption>정답 레시피</figcaption>${crossSection(state, flow)}<p>${line(preview.actualRecord)}</p></figure>
        <figure><figcaption>바꾼 조건</figcaption>${crossSection(preview.state, flow)}<p>${line(preview.record)}</p></figure></div>
        ${preview.blocked ? '<p class="warn">바꾼 조건의 결과는 Runsheet 규격을 벗어나서, 실제 공정이었다면 확인 서명을 받지 못하고 재작업 대상이 됩니다.</p>' : ''}
        <p>${esc(tc.note)}</p></div>`;
    }
  }
  return `${sections}${LEGEND}${stageResults(state, flow, step.stageId)}${tryBox}`;
}

function quizBox(step, answer) {
  const q = step.quiz;
  const options = q.options.map((o, i) => {
    let cls = '';
    if (answer) cls = i === q.answer ? 'correct' : i === answer.choice ? 'wrong' : '';
    return `<li><button type="button" class="tour-option ${cls}" data-choice="${i}" ${answer ? 'disabled' : ''}>${esc(o)}</button></li>`;
  }).join('');
  const verdict = answer ? `<div class="tour-why ${answer.correct ? 'correct' : 'wrong'}"><strong>${answer.correct ? '정답입니다.' : '아쉬워요. 정답은 표시된 보기입니다.'}</strong><p>${esc(q.why)}</p></div>` : '';
  return `<div class="tour-quiz"><strong>퀴즈</strong><p>${esc(q.question)}</p><ol>${options}</ol>${verdict}</div>`;
}

function doneView(state, steps) {
  const score = tourScore(state);
  const tour = tourState(state);
  const rows = steps.map(s => {
    const a = tour.answers[s.id];
    return `<li>${a?.correct ? '○' : '×'} ${s.processGroup.number}. ${esc(s.title)}</li>`;
  }).join('');
  return `<section class="tour"><h3>투어 완료</h3><p>퀴즈 ${score.quizCorrect} / ${score.quizTotal} · 조건 바꿔보기 ${score.tryChangeCount}회</p>
    ${state.electrical ? `<p>완성된 NMOS 전기적 테스트: ${esc(state.electrical.grade)} 등급</p>` : ''}
    <ul class="tour-summary">${rows}</ul>
    <p class="muted">다음은 노멀 모드에서 레시피를 직접 입력해 Lot을 완성해 보세요. 메뉴에서 모드를 바꿀 수 있습니다.</p></section>`;
}

// options.preview: 조건 바꿔보기 결과를 펼쳐 보일지 (화면 상태, 저장하지 않음)
export function tourView(state, flow, {preview = false, steps = TOUR_STEPS} = {}) {
  const tour = tourState(state);
  if (tour.phase === 'done') return `${groupStrip(state, steps)}${doneView(state, steps)}`;
  const step = currentStep(state, steps);
  if (!step) return '<p>투어 단계가 없습니다.</p>';
  const answer = tour.answers[step.id];
  let body = '';
  let action = '';
  if (tour.phase === 'explain') {
    body = step.stageId ? recipeBox(flow, step.stageId) : '<p class="muted">이 단계는 시뮬레이터에서 실행하지 않고 설명만 봅니다.</p>';
    action = step.stageId ? '<button class="primary" data-tour="tour-run">정답 레시피로 실행</button>' : '<button class="primary" data-tour="tour-quiz">퀴즈 풀기</button>';
  } else if (tour.phase === 'compare') {
    body = compareBox(state, flow, step, preview);
    action = '<button class="primary" data-tour="tour-quiz">퀴즈 풀기</button>';
  } else if (tour.phase === 'quiz') {
    body = quizBox(step);
  } else if (tour.phase === 'answered') {
    body = quizBox(step, answer);
    action = `<button class="primary" data-tour="tour-next">${tour.index + 1 >= steps.length ? '투어 마치기' : '다음 공정으로'}</button>`;
  }
  return `${groupStrip(state, steps)}
    <section class="tour" data-step="${esc(step.id)}">
      <p class="tour-progress">공정 투어 ${tour.index + 1} / ${steps.length} · ${step.processGroup.number}. ${esc(step.processGroup.name)}</p>
      <h3>${esc(step.title)}</h3>
      <ul class="tour-explain">${step.explain.map(line => `<li>${esc(line)}</li>`).join('')}</ul>
      ${body}
      <p id="action-error" class="error" role="alert"></p>
      ${action}
    </section>`;
}

// handlers: global(action) — 엔진 동작 기록, onPreview() — 조건 바꿔보기 펼치기
export function bindTour(content, {global, getState, onPreview}) {
  const stepId = () => currentStep(getState())?.id;
  for (const button of content.querySelectorAll('[data-tour]')) {
    button.addEventListener('click', () => global({type: button.dataset.tour, stepId: stepId()}));
  }
  for (const button of content.querySelectorAll('[data-choice]')) {
    button.addEventListener('click', () => global({type: 'tour-answer', stepId: stepId(), choice: Number(button.dataset.choice)}));
  }
  content.querySelector('#tour-try')?.addEventListener('click', () => { onPreview(); global({type: 'tour-try', stepId: stepId()}); });
}
