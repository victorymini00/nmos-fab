// Runsheet의 "다른 공정 되돌리기" 영역. 가능 여부와 대상 단계는 엔진(rollbackOptions)이 정합니다.
import {rollbackOptions} from '../systems/runsheet.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export function rollbackSection(state, flow) {
  const o = rollbackOptions(state, flow);
  if (o.limit === 0) return '';
  const left = o.remaining === null ? '제한 없음' : `남은 횟수 ${o.remaining}회`;
  const body = o.reason
    ? `<p class="muted">${esc(o.reason)}</p>`
    : `<p class="muted">이미 끝낸 단계의 시작 시점으로 웨이퍼를 되돌립니다. 장비 상태와 기록은 그대로 남고 재작업 감점이 붙습니다. 두 번 눌러야 실행됩니다.</p>
       <div class="tool-actions">${o.stages.map(st => `<button type="button" class="secondary" data-rollback="${esc(st.id)}">${st.number}단계 ${esc(st.title)}부터 다시</button>`).join('')}</div>`;
  return `<details class="rollback"><summary>다른 공정 되돌리기 · ${left}</summary>${body}<p id="rollback-status" class="muted" role="status"></p></details>`;
}

export function bindRollback(content, global) {
  let armed = null;
  for (const button of content.querySelectorAll('[data-rollback]')) {
    button.addEventListener('click', () => {
      const id = button.dataset.rollback;
      if (armed !== id) {
        armed = id;
        const status = content.querySelector('#rollback-status');
        if (status) status.textContent = `"${button.textContent}"를 한 번 더 누르면 되돌립니다.`;
        return;
      }
      global({type: 'rollback', stageId: id});
    });
  }
}
