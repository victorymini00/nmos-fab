import layout from './data/map_layout.json';
import flow from './data/process_flow.json';
import {createWorld} from './world/world.js';
import {createUI} from './ui/panels.js';
import {equipmentPanel,runsheetPanel,crossSection} from './ui/processPanels.js';
import {applyAction,createLot,currentTask,latestRecord,nextEquipment} from './systems/runsheet.js';
import {createPersistence} from './systems/storage.js';
import {bindAlignment} from './ui/alignment.js';
import {bindDeposition} from './ui/fabricationPanels.js';
import {bindMetrology,bindToolActions} from './ui/metrologyPanel.js';
import {bindIncident,questStartForm,experimentPanel,bindExperiment,readQuestStart,appendExperimentLog} from './ui/incidentPanel.js';
import {experimentRow} from './systems/experiment.js';
import {bindAdvisor} from './ui/advisorPanel.js';
import {bindIncident002} from './ui/incident002Panel.js';
import {labView,bindLab,loadLab,saveLab} from './ui/labPanel.js';
import {createLab} from './systems/processLab.js';
import {electricalPanel,exportToolbar,reportTable} from './ui/electricalPanel.js';
import {bindReportExport} from './ui/reportExport.js';
import {signedElectrical} from './systems/report.js';
import {equipmentStatuses} from './systems/equipmentStatus.js';
import {overviewPanel,overviewState,STATUS_TEXT} from './ui/worldOverview.js';
import {machineIllustration,bindMachineIllustration} from './ui/machineIllustration.js';
import {opsView,opsHud,bindOps,maintenanceSection,campaignStartSection} from './ui/opsPanel.js';
import {mountStartScreen,mountModeBadge} from './ui/startScreen.js';
import {rulesFor} from './systems/difficulty.js';
import {rollbackSection,bindRollback} from './ui/rollbackPanel.js';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './ui/styles.css';
import './ui/startScreen.css';
import './ui/tourPanel.css';
import './ui/casePanel.css';
import './ui/caseLoader.js';
import {casePanelHtml,bindCase} from './ui/casePanel.js';
import './ui/debriefPanel.css';
import {debriefView,bindDebrief,debriefButton} from './ui/debriefPanel.js';
import {tourView,bindTour} from './ui/tourPanel.js';

const root=document.querySelector('#app');
const persistence=createPersistence(()=>window.localStorage,flow);
const loaded=persistence.load();let state=loaded.state,world,view=null,lab=loadLab(createLab),disposeMachine=()=>{};
const ui=createUI(root,layout,{
  onInteract:interact,onClose:()=>{disposeMachine();view=null;world?.setPaused(false);},onMode:toggleMode,onSelect:selectEquipment,
  onReset:()=>{world?.reset();ui.message('방진복 착용실 입구로 이동했습니다.');},
  onRunsheet:()=>open('runsheet'),onSection:()=>open('section'),onOps:()=>open('ops'),
  onGuide:()=>{const id=nextEquipment(state,flow);if(id){setMode('engineer');world?.walkTo(id);}}
});
function setMode(mode){world?.setMode(mode);ui.mode(mode);ui.nearby(world?.getNearby());}
function toggleMode(){if(ui.isOpen||world?.transitioning)return;setMode(world?.mode==='overview'?'engineer':'overview');}
function selectEquipment(e){if(e&&world?.mode==='overview'&&!world.transitioning&&!ui.isOpen)open('overview',e);}
function refresh(){
  const task=currentTask(state,flow),r=latestRecord(state,flow),next=nextEquipment(state,flow);
  const name=layout.equipment.find(e=>e.id===next)?.name;
  const text=!task?`${state.electrical.grade} 등급 · Runsheet에서 전체 보고서를 저장할 수 있습니다.`:task.operation.modelId==='electrical'?(r?'전기적 결과를 확인하고 최종 서명하세요.':'전기적 테스트 장비에서 Vt와 Id–Vg를 측정하세요.'):r?(task.operation.measurementRequired?(r.measurement?(r.measurement.pass?'검사 합격 · 계측 장비에서 확인 서명하세요.':task.operation.acceptDefects?'결함 확인 · 인지 서명으로 계속하거나 재작업하세요.':'조건 이탈 · 재작업 또는 새 Lot이 필요합니다.'):`${name}에서 측정·검사하세요.`):'공정 완료 · 확인 서명하세요.'):`${name}에서 ${task.operation.modelId==='exposure'?'마스크 정렬과 노광':'현재 작업'}을 시작하세요.`;
  const inc=state.incident,two=inc?.id==='INCIDENT-002',questText=inc?.phase==='alarm'?(two?'⚠ OPEN 감지! 전기적 테스트 장비에서 Lot을 HOLD하고 원인을 조사하세요.':'⚠ OOS 경고! 계측 장비에서 Lot을 HOLD하고 원인을 조사하세요.'):inc?.phase==='hold'?`HOLD 중 · 진단 미완료 · 증거를 모아 원인을 판정하세요 (조사 ${inc.minutes}분)`:two&&inc?.phase==='action'?'판정 완료 · 조치를 실행하고 검증하세요.':null;
  const c=state.campaign,opsText=c?.phase==='closed'?`캠페인 종료 · 운영 패널(O)에서 평가를 확인하세요. 새 주문은 Runsheet에서 시작해요.`:c&&!task?'최종 서명 완료 · 운영 패널(O)에서 출하·보류를 결정하세요.':null;
  ui.ops(c?opsHud(state,flow):null);
  ui.mission(task?`${task.stage.number}. ${task.stage.title}`:'NMOS 제작 · 테스트 완료',questText??opsText??text,['alarm','hold'].includes(inc?.phase)||(two&&inc?.phase==='action')?(two?'tester':'metrology'):next);
  ui.mini(crossSection(state,flow,true));world?.setGuidance(next);
  world?.setEquipmentStatus(equipmentStatuses(state,flow,layout.equipment.map(e=>e.id)));
  const overview=overviewState(state,flow,layout);
  ui.overview(`${overview.hold?'Lot HOLD · ':''}${task?`${task.stage.number}. ${task.stage.title}`:'전체 공정 완료'} · ${name?`다음 목적지: ${name}`:'최종 결과 확인'} · 장비 ${layout.equipment.length}대`,overview.statuses,STATUS_TEXT);
}
function open(type,equipment=null){
  world?.setPaused(true);view={type,equipment};renderView();
}
function renderView(effect=null){
  disposeMachine();disposeMachine=()=>{};
  if(!view)return;
  ui.content.classList.toggle('machine-layout',view.type==='equipment');
  if(view.type==='overview'){
    ui.show(view.equipment.name,'FAB OVERVIEW / 장비 상태 조회');
    ui.content.innerHTML=overviewPanel(view.equipment,state,flow,layout);
    const id=view.equipment.id;
    ui.content.querySelector('#overview-go').addEventListener('click',()=>{ui.close();setMode('engineer');world.walkTo(id);ui.message('목적지로 이동합니다. 도착 후 E키로 장비를 여세요.');});
  }else if(view.type==='equipment'){
    const isElectrical=view.equipment.id==='tester'&&(currentTask(state,flow)?.operation.modelId==='electrical'||!!state.electrical);
    ui.show(view.equipment.name,isElectrical?'ELECTRICAL TEST / NMOS-001':'EQUIPMENT INTERFACE',true);
    ui.content.innerHTML=machineIllustration(view.equipment,state,flow,{operationId:effect?.visualOperationId})+'<div class="machine-controls">'+(isElectrical?electricalPanel(state,flow,layout):equipmentPanel(view.equipment,state,flow))+maintenanceSection(state,view.equipment.id)+'</div>';
    const act=action=>perform({...action,equipmentId:view.equipment.id});
    ui.content.querySelector('#run-electrical')?.addEventListener('click',()=>act({type:'execute'}));
    ui.content.querySelector('#clean')?.addEventListener('click',()=>act({type:'execute'}));
    if(ui.content.querySelector('#measure-form'))bindMetrology(ui.content,act);
    else ui.content.querySelector('#measure')?.addEventListener('click',()=>act({type:'measure'}));
    bindToolActions(ui.content,act);
    bindIncident(ui.content,{global,act,newIncidentLot});
    bindIncident002(ui.content,{global,act});
    bindAdvisor(ui.content,{global,getState:()=>state,rerender:renderView,flow});
    bindOps(ui.content,{global,act,newCampaignLot});
    bindAlignment(ui.content,rulesFor(state).alignment);
    const operation=currentTask(state,flow)?.operation;
    if(operation?.modelId==='deposit')bindDeposition(ui.content,state,operation);
    ui.content.querySelector('#process-form')?.addEventListener('submit',event=>{event.preventDefault();const data=new FormData(event.currentTarget),op=currentTask(state,flow).operation;const input=Object.fromEntries(op.parameters.map(p=>[p.key,p.options?data.get(p.key):Number(data.get(p.key))]));act({type:'execute',input});});
    ui.content.querySelector('#restart-photo')?.addEventListener('click',()=>act({type:'restart-photo'}));
    ui.content.querySelector('#sign-form')?.addEventListener('submit',event=>{event.preventDefault();const data=new FormData(event.currentTarget);act({type:'sign',name:data.get('signature'),acknowledgeDefects:data.get('acknowledge')==='on'});});
    bindReportExport(ui.content,state,flow,layout);
    disposeMachine=bindMachineIllustration(ui.content,view.equipment,state,flow,{action:effect});
  }else if(view.type==='ops'){
    ui.show('운영 패널',`OPERATIONS / ${state.campaign?state.campaign.orderId:'자유 실습'}`,true);
    ui.content.innerHTML=opsView(state,flow,Date.now());
    bindOps(ui.content,{global,act:()=>{},newCampaignLot});
  }else if(view.type==='case'){
    ui.show('하드 사례','HARD CASE / 트러블슈팅',true);
    ui.content.innerHTML=casePanelHtml(state);
    bindCase(ui.content,{global,getState:()=>state});
  }else if(view.type==='tour'){
    ui.show('공정 투어','EASY TOUR / 8대 공정',true);
    const key=`${state.tour?.index??0}:${state.tour?.phase??'explain'}`;if(key!==tourKey){tourKey=key;tourPreview=false;}
    ui.content.innerHTML=tourView(state,flow,{preview:tourPreview});
    bindTour(ui.content,{global,getState:()=>state,onPreview:()=>{tourPreview=true;}});
  }else if(view.type==='lab'){
    ui.show('공정 개선 실험실','PROCESS LAB · POLY LPCVD',true);
    ui.content.innerHTML=labView(lab,state,flow,!currentTask(state,flow));
    bindLab(ui.content,{getLab:()=>lab,setLab:l=>{lab=l;saveLab(lab);renderView();},getState:()=>state,flow});
  }else if(view.type==='runsheet'){
    ui.show('Lot 공정 지시서','RUNSHEET / NMOS-001',true);
    ui.content.innerHTML=signedElectrical(state)?`${exportToolbar(state)}<p>최종 ${state.electrical.grade} 등급 / ${state.electrical.score}점 · 전체 ${state.records.length}개 기록</p>${reportTable(state,flow,layout)}<details><summary>새 Lot 시작</summary><p>현재 Lot을 초기화하고 세정부터 시작합니다.</p><button id="new-lot" class="secondary">새 Lot 시작</button></details>${campaignStartSection(state)}<section class="incident armed"><div class="incident-head"><span>FAB INCIDENT</span><strong>돌발 상황 퀘스트</strong></div>${questStartForm()}</section>${experimentPanel()}<p><button id="open-lab" class="primary">공정 개선 실험실 열기 <kbd>L</kbd></button> <button id="open-ops" class="secondary">운영 패널 <kbd>O</kbd></button></p>`:runsheetPanel(state,flow,layout);
    if(!signedElectrical(state))ui.content.insertAdjacentHTML('beforeend',rollbackSection(state,flow));
    bindRollback(ui.content,global);
    bindReportExport(ui.content,state,flow,layout);
    ui.content.querySelector('#quest-start')?.addEventListener('submit',e=>{e.preventDefault();newIncidentLot(readQuestStart(e.currentTarget));});
    bindExperiment(ui.content,renderView);
    ui.content.querySelector('#open-lab')?.addEventListener('click',()=>open('lab'));
    ui.content.querySelector('#open-ops')?.addEventListener('click',()=>open('ops'));
    bindOps(ui.content,{global,act:()=>{},newCampaignLot});
    ui.content.querySelector('#new-lot')?.addEventListener('click',()=>{
      freshLot(state.mode);world?.reset();refresh();renderView();ui.message('새 Lot을 시작합니다. 이전 Lot 기록을 초기화했습니다.');
    });
  }else if(view.type==='debrief'){
    ui.show('디브리핑','DEBRIEF / 학습 성찰 리포트',true);
    ui.content.innerHTML=debriefView(state,flow);
    bindDebrief(ui.content,{global,getState:()=>state,rerender:renderView});
  }else{
    ui.show('현재 웨이퍼 단면','WAFER CROSS SECTION');ui.content.innerHTML=crossSection(state,flow);
  }
  // 투어 완료·사례 종료·Lot 완성 화면에 디브리핑 버튼
  if(['tour','case','runsheet'].includes(view.type)){
    ui.content.insertAdjacentHTML('beforeend',debriefButton(state,flow));
    ui.content.querySelector('#open-debrief')?.addEventListener('click',()=>open('debrief'));
  }
}
function perform(action){
  try{
    // UI cannot apply a process remotely, including after the current task changes.
    if(world?.mode!=='engineer'||world?.getNearby()?.id!==action.equipmentId)throw new Error('엔지니어 시점에서 해당 장비 근처에 있어야 실행할 수 있습니다.');
    const visualOperationId=currentTask(state,flow)?.operation.id;
    const at=new Date().toISOString();state=applyAction(state,flow,action,at);
    ui.saved(persistence.record(action,at));if(action.type==='execute')world?.pulse(action.equipmentId);logExperiment();refresh();renderView({...action,visualOperationId});
  }catch(error){const el=ui.content.querySelector('#action-error');if(el)el.textContent=error.message;else ui.message(error.message);}
}
// 장비 근처가 아니어도 되는 동작(퀘스트 시작·HOLD·판정)
function global(action){
  try{const at=new Date().toISOString();state=applyAction(state,flow,action,at);ui.saved(persistence.record(action,at));logExperiment();refresh();renderView();}
  catch(error){const el=ui.content.querySelector('#action-error');if(el)el.textContent=error.message;else ui.message(error.message);}
}
// 새 Lot. 모드가 있으면 첫 이벤트로 기록해 저장·재생 때도 같은 모드가 됩니다.
function freshLot(mode){
  state=createLot();ui.saved(persistence.reset());
  if(mode){const at=new Date().toISOString(),action={type:'set-mode',mode};state=applyAction(state,flow,action,at);ui.saved(persistence.record(action,at));}
  badge?.refresh();
}
function newIncidentLot(options={}){
  freshLot(state.mode);world?.reset();global({type:'start-incident',...options});
  ui.message('돌발 상황 퀘스트를 시작했어요. 평소처럼 공정을 진행하세요.');
}
// 퀘스트 평가가 확정되면 실험 기록에 한 번만 추가(001은 판정 시, 002는 검증 완료 시)
// 캠페인 Lot: 첫 작업 전에 주문을 접수(새 Lot). 주문의 돌발 상황은 숨은 원인으로 함께 시작됨.
function newCampaignLot(orderId){
  freshLot(state.mode);world?.reset();global({type:'start-campaign',orderId});
  ui.message(`주문 ${orderId}를 접수했어요. 기한·예산은 운영 패널(O)에서 확인하세요.`);
}
function logExperiment(){if(state.campaign)return;const row=experimentRow(state);if(row&&(state.incident.id!=='INCIDENT-002'||state.incident.phase==='closed'))appendExperimentLog(row);}
function interact(){if(ui.isOpen||world?.mode!=='engineer'||world.transitioning)return;const e=world?.getNearby();if(e)open('equipment',e);}
// 3D 화면은 시작 화면에서 고른 뒤에 만듭니다(그래픽 품질 설정을 바로 반영).
let badge=null,tourPreview=false,tourKey='';
function startWorld(){
  if(world)return true;
  try{
    world=createWorld(ui.container,layout,{onNearby:e=>ui.nearby(e),onFrame:s=>ui.update(s),onMessage:t=>ui.message(t),onSelect:selectEquipment});
    refresh();ui.saved(persistence.save());if(loaded.notice)ui.message(loaded.notice);
    window.addEventListener('keydown',e=>{
      if(e.repeat||e.target.matches('input,select,textarea')||ui.isOpen||startScreen.isOpen)return;
      if(e.code==='KeyV')toggleMode();if(e.code==='KeyE')interact();if(e.code==='KeyR')open('runsheet');if(e.code==='KeyC')open('section');if(e.code==='KeyL')open('lab');if(e.code==='KeyO')open('ops');if(e.code==='KeyT'&&rulesFor(state).tour.enabled)open('tour');if(e.code==='KeyH'&&rulesFor(state).cases.enabled)open('case');
    });
    return true;
  }catch(error){console.error(error);const el=document.createElement('div');el.className='fatal';el.textContent='3D 화면을 시작하지 못했습니다. WebGL 2 지원과 브라우저 하드웨어 가속을 확인해 주세요.';root.append(el);return false;}
}
function enterGame(){
  if(!startWorld())return;
  world.setPaused(false);
  if(!badge)badge=mountModeBadge(root,{getState:()=>state,onMenu:()=>{if(ui.isOpen)return;world?.setPaused(true);startScreen.show();}});
  badge.refresh();
  if(rulesFor(state).tour.enabled)open('tour');
  if(rulesFor(state).cases.enabled)open('case');
}
const startScreen=mountStartScreen(root,{getState:()=>state,flow,handlers:{
  onResume:()=>enterGame(),
  onStartMode:mode=>{freshLot(mode);world?.reset();enterGame();refresh();ui.message('새 Lot을 시작합니다. Runsheet(R)에서 할 일을 확인하세요.');},
  onLab:()=>{enterGame();open('lab');}
}});
startScreen.show();
