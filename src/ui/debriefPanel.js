// 디브리핑 화면과 보고서용 CSV 로그(이 브라우저 localStorage에만 저장).
import {
  debriefReady, computeMetrics, selectFeedback, buildDebriefPacket, sanitizeDebrief, ruleBasedDebrief, DEBRIEF_PROMPT,
  reflectionReport, logRow, logCsv, playKey,
} from '../systems/debrief.js';
import {hasKey, requestAi} from './advisorPanel.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const LOG_KEY = 'nmos-fab-play-log';

export function readPlayLog() {
  try {
    const rows = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]');
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
function appendPlayLog(state) {
  try {
    const rows = readPlayLog();
    const key = playKey(state);
    if (rows.some(r => r.key === key)) return;
    rows.push({key, ...logRow(state, new Date().toISOString())});
    localStorage.setItem(LOG_KEY, JSON.stringify(rows));
  } catch { /* 저장 공간이 없어도 게임은 계속 */ }
}

export const debriefButton = (state, flow) => (debriefReady(state, flow) ? '<button type="button" class="primary" id="open-debrief">디브리핑 보기</button>' : '');

export function debriefView(state, flow) {
  if (!debriefReady(state, flow)) return '<p>이지 투어를 마치거나, 하드 사례를 끝내거나, 노멀 모드에서 Lot을 완성하면 디브리핑을 볼 수 있습니다.</p>';
  const r = reflectionReport(state);
  const pending = selectFeedback(computeMetrics(state));
  const items = r.items.length ? r.items : null;
  const list = kind => (items ?? []).filter(i => i.kind === kind).map(i => `<li>${esc(i.text)}${i.reverted ? ' <span class="muted">(AI 문장이 규칙을 벗어나 원문으로 표시)</span>' : ''}</li>`).join('');
  const body = items
    ? `${list('good') ? `<h4>잘한 점</h4><ul>${list('good')}</ul>` : ''}${list('improve') ? `<h4>다음에 해 볼 것</h4><ul>${list('improve')}</ul>` : ''}${!items.length ? '<p>이번 플레이에서 따로 짚을 점이 없습니다.</p>' : ''}
       <p class="muted">${r.source === 'ai' ? `피드백 항목은 엔진이 규칙으로 골랐고, 문장은 생성형 AI(${esc(state.debrief.model)})가 다듬었습니다.` : '피드백 항목과 문장 모두 규칙 기반입니다(AI 미사용).'}${state.debrief.fallbackReason ? ` AI 실패로 대체: ${esc(state.debrief.fallbackReason)}` : ''}</p>`
    : `<p>규칙에 따라 피드백 ${pending.length}개를 골랐습니다. 문장을 만들어 리포트를 완성하세요.</p>
       <div class="tool-actions">${hasKey() ? '<button class="secondary" data-debrief="ai">AI로 문장 다듬기</button>' : ''}<button class="secondary" data-debrief="rules">규칙 문장 그대로 쓰기</button></div>
       <p class="muted" id="debrief-status" role="status"></p>`;
  const log = readPlayLog();
  return `<article class="debrief">
    <header><h3>${esc(r.title)}</h3><p class="notice">${esc(r.notice)}</p><p>모드: ${esc(r.mode)}</p></header>
    ${r.facts.length ? `<dl class="debrief-facts">${r.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    ${body}
    <section class="debrief-log"><h4>보고서용 플레이 기록</h4><p class="muted">디브리핑을 만들 때마다 이 브라우저에 한 줄씩 쌓입니다(모드, 사례, 퀴즈, 증거 수, 근거 없는 판정 횟수, 판정까지 시간).</p>
      <div class="tool-actions"><button type="button" class="secondary" id="play-log-csv" ${log.length ? '' : 'disabled'}>CSV 내려받기 (${log.length}건)</button></div></section>
    <p id="action-error" class="error" role="alert"></p>
  </article>`;
}

async function generate({global, getState, rerender}, source, status) {
  const state = getState();
  const packet = buildDebriefPacket(state, selectFeedback(computeMetrics(state)));
  let result;
  if (source === 'ai' && packet.items.length) {
    status.textContent = 'AI가 피드백 문장을 다듬고 있습니다…';
    try {
      const {text, model} = await requestAi(DEBRIEF_PROMPT, `패킷:\n${JSON.stringify(packet)}`);
      result = {source: 'ai', model, ...sanitizeDebrief(text, packet)};
    } catch (error) {
      result = {source: 'rules', fallbackReason: error.message, ...ruleBasedDebrief(packet)};
    }
  } else result = {source: 'rules', ...ruleBasedDebrief(packet)};
  global({type: 'debrief', ...result});
  if (getState().debrief) {
    appendPlayLog(getState());
    rerender();
  }
}

export function bindDebrief(content, handlers) {
  for (const b of content.querySelectorAll('[data-debrief]')) {
    b.addEventListener('click', () => {
      for (const x of content.querySelectorAll('[data-debrief]')) x.disabled = true;
      generate(handlers, b.dataset.debrief, content.querySelector('#debrief-status'));
    });
  }
  content.querySelector('#play-log-csv')?.addEventListener('click', () => {
    const blob = new Blob([`﻿${logCsv(readPlayLog())}`], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nmos-fab-play-log.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
}
