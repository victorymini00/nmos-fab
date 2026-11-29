import {currentTask,nextEquipment} from '../systems/runsheet.js';
import {equipmentStatuses} from '../systems/equipmentStatus.js';
import {esc} from './processPanels.js';

export const STATUS_TEXT={idle:'○ 대기',next:'◆ 다음 목적지',running:'◷ 계측·서명 대기',fault:'! 검사 부적합'};
export function overviewState(state,flow,layout){
  const statuses=equipmentStatuses(state,flow,layout.equipment.map(e=>e.id));
  return {statuses,hold:['alarm','hold','action'].includes(state.incident?.phase),next:nextEquipment(state,flow),task:currentTask(state,flow)};
}
export function overviewPanel(e,state,flow,layout){
  const s=overviewState(state,flow,layout),ops=flow.stages.flatMap(stage=>stage.operations.map(op=>({stage,op}))).filter(x=>x.op.equipmentId===e.id);
  const titles=[...new Set(ops.map(x=>x.stage.title))];
  return `<div class="overview-device"><span class="overview-status ${s.statuses[e.id]}">${STATUS_TEXT[s.statuses[e.id]]}</span><p>${esc(layout.zones.find(z=>z.id===e.zoneId)?.name??'')}</p></div>
    ${s.hold?'<p class="result failure">Lot 품질 보류 · 장비 고장을 의미하지 않습니다. 기존 퀘스트 패널에서 증거와 조치를 확인하세요.</p>':''}
    <section class="process-card"><h3>이 장비의 공정</h3><p>${esc(titles.join(' · ')||'계측 및 검사')}</p></section>
    <section class="target-box"><h3>현재 Lot</h3><p>${s.task?esc(`${s.task.stage.number}. ${s.task.stage.title} / ${s.task.operation.title??"공정 지시서 확인"}`):'전체 공정 완료'}</p><p>${s.next===e.id?'현재 안내 목적지입니다.':'현재 안내 목적지가 아닙니다. 장비 방문은 자유롭게 할 수 있습니다.'}</p></section>
    <p class="muted">운영 시점은 조회 전용입니다. 공정 실행·계측·서명은 장비 근처에서 진행하세요. ‘계측·서명 대기’는 장비가 계속 가동 중이라는 뜻이 아닙니다.</p>
    <button id="overview-go" class="primary">목적지로 선택하고 이동</button>`;
}
