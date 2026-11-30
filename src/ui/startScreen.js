// 시작 화면: 모드 선택(이지·노멀·하드·자유 실험실), 이어하기, 설정(AI 키, 그래픽 품질).
// startScreenHtml()은 DOM 없이 문자열만 만들어 테스트할 수 있고,
// mountStartScreen()이 화면에 붙이고 버튼을 연결합니다.
import {modeList, MODES} from '../systems/difficulty.js';
import {currentTask} from '../systems/runsheet.js';
import {aiSettings, bindAiSettings, hasKey} from './advisorPanel.js';
import {readQuality, writeQuality} from '../world/quality.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// 아직 엔진이 없는 모드. 버튼은 보이지만 누를 수 없습니다.
export const UNAVAILABLE = {hard: '12/13 공개 예정'};

// 저장된 Lot이 있는지, 있으면 무엇을 보여줄지
export function savedLotSummary(state, flow) {
  const started = !!state.mode || state.records.length > 0;
  if (!started) return null;
  const mode = modeList().find(m => m.id === state.mode);
  const task = currentTask(state, flow);
  return {
    modeLabel: mode ? mode.label : '기존 진행(모드 선택 전)',
    where: task ? `${task.stage.number}단계 · ${task.stage.title}` : '전기적 테스트까지 완료',
    records: state.records.length,
  };
}

// 산화막이 두꺼워질수록 웨이퍼 색이 바뀌는 모습(개념 그림, 색은 대략값)
const OXIDE_COLORS = ['#c9ab7c', '#94603f', '#5d3270', '#3049a6', '#6c9bd6', '#c6cad1', '#d6be6c', '#c4952f', '#97406b', '#3d58b4', '#3f9396', '#5c9c5e'];
function oxideBand() {
  return `<div class="oxide-band" aria-hidden="true"><div class="strip">${OXIDE_COLORS.map(c => `<i style="background:${c}"></i>`).join('')}</div><p><span>얇은 산화막</span><span>두꺼운 산화막</span></p></div>`;
}

export function startScreenHtml(state, flow, {confirmMode = null, settingsOpen = false} = {}) {
  const saved = savedLotSummary(state, flow);
  const modes = modeList().map(m => {
    const blocked = UNAVAILABLE[m.id];
    const confirming = confirmMode === m.id;
    return `<button class="mode-card${confirming ? ' confirming' : ''}" data-mode="${esc(m.id)}" ${blocked ? 'disabled' : ''}>
      <span class="mode-goal">${esc(m.goal)}</span>
      <strong>${esc(m.label)}</strong>
      <span class="mode-summary">${esc(m.summary)}</span>
      ${blocked ? `<span class="mode-note">${esc(blocked)}</span>` : ''}
      ${confirming ? '<span class="mode-note warn">저장된 진행을 지우고 새로 시작합니다. 한 번 더 누르세요.</span>' : ''}
    </button>`;
  }).join('');

  const resume = saved
    ? `<button class="primary resume" data-action="resume"><strong>이어하기</strong><span>${esc(saved.modeLabel)} · ${esc(saved.where)} · 기록 ${saved.records}개</span></button>`
    : '<p class="muted">저장된 진행이 없습니다. 모드를 골라 시작하세요.</p>';

  const quality = readQuality();
  const settings = `<details class="start-settings" ${settingsOpen ? 'open' : ''}>
    <summary>설정 · AI 키 ${hasKey() ? '저장됨' : '없음'} · 그래픽 ${quality === 'low' ? '낮음' : '자동'}</summary>
    <fieldset class="quality"><legend>그래픽 품질</legend>
      <label><input type="radio" name="quality" value="auto" ${quality === 'auto' ? 'checked' : ''}> 자동 (느려지면 스스로 단순화)</label>
      <label><input type="radio" name="quality" value="low" ${quality === 'low' ? 'checked' : ''}> 낮음 (처음부터 단순화)</label>
      <p class="muted">이미 3D 화면이 열린 뒤 바꾸면 새로고침 후 적용됩니다.</p>
    </fieldset>
    ${aiSettings(true)}
  </details>`;

  return `<div class="start-panel" role="dialog" aria-modal="true" aria-labelledby="start-title">
    <header><p class="eyebrow">가상 반도체 팹에서 NMOS 전공정 12단계를 직접 돌려 보는 공정실습</p>
      <h1 id="start-title">신입 공정 엔지니어의 첫 30일</h1>
      ${oxideBand()}</header>
    <section class="start-resume">${resume}</section>
    <section class="mode-grid" aria-label="모드 선택">${modes}</section>
    ${settings}
    <p class="muted start-foot">시뮬레이터 기반 교육용 프로그램입니다. 공정 수치는 학습용 모델이며 실제 장비 값과 다를 수 있습니다.</p>
  </div>`;
}

// handlers: { onResume(), onStartMode(mode), onLab() }
export function mountStartScreen(root, {getState, flow, handlers}) {
  const overlay = document.createElement('div');
  overlay.className = 'start-screen';
  overlay.hidden = true;
  root.append(overlay);
  let confirmMode = null;

  const render = (settingsOpen = false) => {
    overlay.innerHTML = startScreenHtml(getState(), flow, {confirmMode, settingsOpen});
    overlay.querySelector('[data-action=resume]')?.addEventListener('click', () => { hide(); handlers.onResume(); });
    for (const card of overlay.querySelectorAll('[data-mode]')) {
      card.addEventListener('click', () => {
        const mode = card.dataset.mode;
        if (mode === 'lab') { hide(); handlers.onLab(); return; }
        // 저장된 진행이 있으면 두 번 눌러야 새로 시작 (브라우저 확인 창 대신 화면 안에서 확인)
        if (savedLotSummary(getState(), flow) && confirmMode !== mode) { confirmMode = mode; render(); return; }
        hide(); handlers.onStartMode(mode);
      });
    }
    for (const radio of overlay.querySelectorAll('input[name=quality]')) {
      radio.addEventListener('change', () => { writeQuality(radio.value); render(true); });
    }
    bindAiSettings(overlay, () => render(true));
  };

  const show = () => { confirmMode = null; render(); overlay.hidden = false; overlay.querySelector('button:not([disabled])')?.focus(); };
  const hide = () => { overlay.hidden = true; confirmMode = null; };
  return {show, hide, get isOpen() { return !overlay.hidden; }};
}

// 게임 중 화면 구석의 모드 표시 + 메뉴 버튼
export function mountModeBadge(root, {getState, onMenu}) {
  const badge = document.createElement('div');
  badge.className = 'mode-badge';
  root.append(badge);
  const refresh = () => {
    const mode = modeList().find(m => m.id === getState().mode);
    badge.innerHTML = `<span>${esc(mode ? `${mode.label} 모드` : '기존 진행')}</span><button type="button" class="secondary">메뉴</button>`;
    badge.querySelector('button').addEventListener('click', onMenu);
  };
  refresh();
  return {refresh};
}

export {MODES};
