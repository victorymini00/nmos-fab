import {createEquipmentPlayback} from './equipmentPlayback.js';
import {currentTask,latestRecord} from '../systems/runsheet.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={'rca-check':'RCA 세정',hmds:'HMDS 표면 처리',spin:'PR 스핀코팅',exposure:'마스크 정렬·노광',develop:'PR 현상',boe:'BOE 식각','deal-grove':'Field 산화','gate-oxide':'게이트 산화',deposit:'박막 증착','pattern-etch':'패턴 식각',implant:'이온주입',anneal:'활성화 어닐링',strip:'PR 제거',electrical:'전기적 테스트'};
// Whitelist visible command inputs only. Never pass film truth or hidden faults to the illustration.
const fields={temperatureC:['설정 온도','°C'],timeMinutes:['설정 시간','분'],minutes:['설정 시간','분'],seconds:['설정 시간','초'],ambient:['분위기',''],rpm:['회전 속도','rpm'],dose:['노광량','mJ/cm²'],treatment:['HMDS',''],energyKeV:['주입 에너지','keV'],doseCm2:['주입 도즈','cm⁻²'],powerW:['설정 파워','W'],rotation:['기판 회전',''],zoneSpreadC:['온도 편차','°C']};
const options={wet:'습식',dry:'건식',apply:'처리',skip:'생략',on:'켜짐',off:'꺼짐'};

export function illustrationContext(e,state,flow,{operationId}={}){
  const task=currentTask(state,flow),active=task?.operation,r=task?latestRecord(state,flow):null;
  const all=flow.stages.flatMap(stage=>stage.operations);
  const recent=[...state.records].reverse().find(record=>!record.superseded&&record.equipmentId===e.id&&all.some(op=>op.id===record.operationId)&&(!operationId||record.operationId===operationId));
  const process=active?.equipmentId===e.id,measurement=active?.measurementEquipmentId===e.id;
  const op=operationId&&recent?all.find(op=>op.id===recent.operationId):process?active:all.find(op=>op.id===recent?.operationId);
  const record=op?.id===active?.id?r:recent;
  const model=e.id==='metrology'?'metrology':op?.modelId??(e.id==='tester'?'electrical':'idle');
  const input=op?Object.fromEntries((op.parameters??[]).map(p=>[p.key,record?.input?.[p.key]??p.target])):{};
  const complete=e.id==='metrology'?measurement&&!!r?.measurement:e.id==='tester'?!!state.electrical:!!record;
  return {model,title:op?names[model]??'장비 작업':e.id==='metrology'?'웨이퍼 계측':e.id==='tester'?'전기적 테스트':'장비 대기',input,complete,process,measurement};
}
export const equipmentArtwork={
  furnace:new URL('../assets/equipment/furnace.png',import.meta.url).href,
  coater:new URL('../assets/equipment/coater.png',import.meta.url).href,
  aligner:new URL('../assets/equipment/aligner.png',import.meta.url).href,
  etcher:new URL('../assets/equipment/etcher.png',import.meta.url).href,
  implanter:new URL('../assets/equipment/implanter.png',import.meta.url).href,
  deposition:new URL('../assets/equipment/deposition.png',import.meta.url).href,
  metrology:new URL('../assets/equipment/metrology.png',import.meta.url).href,
  tester:new URL('../assets/equipment/tester.png',import.meta.url).href
};
// Pixel anchors in the generated 1536×1024 artwork; presentation coordinates, not physical dimensions.
const anchor={coater:[1154,447,96,17],aligner:[1145,486,100,20],etcher:[1158,466,85,18],implanter:[1165,456,96,18],deposition:[1154,449,100,18],metrology:[1136,462,95,18],tester:[1124,486,103,19],furnace:[1145,465,95,18]};
function realisticDrawing(e){
  const url=equipmentArtwork[e.kind]??equipmentArtwork.coater,[x,y,rx,ry]=anchor[e.kind]??anchor.coater;
  return `<svg class="realistic-art" viewBox="0 0 1536 1024" preserveAspectRatio="xMidYMid slice" role="img" aria-label="방진복 엔지니어가 ${esc(e.name)}의 터치스크린을 조작하는 사실적인 클린룸 일러스트">
    <defs><radialGradient id="real-wafer"><stop stop-color="#bfc3d2"/><stop offset=".5" stop-color="#737a93"/><stop offset=".85" stop-color="#5d627c"/><stop offset="1" stop-color="#c1cbd5"/></radialGradient><linearGradient id="real-reflection"><stop stop-color="#cfdcf4" stop-opacity="0"/><stop offset=".45" stop-color="#c4a7df" stop-opacity=".7"/><stop offset=".6" stop-color="#e7ecff" stop-opacity=".85"/><stop offset="1" stop-color="#c3c4dc" stop-opacity="0"/></linearGradient><clipPath id="real-wafer-clip"><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/></clipPath><clipPath id="real-window"><rect x="825" y="328" width="502" height="205" rx="14"/></clipPath></defs>
    <image class="equipment-art-image" href="${esc(url)}" width="1536" height="1024"/>
    <g class="real-process" clip-path="url(#real-window)">
      <ellipse class="real-active-wafer" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#real-wafer)" stroke="#d5dbe7" stroke-width="2"/>
      <g clip-path="url(#real-wafer-clip)"><g class="real-rotor" style="transform-origin:${x}px ${y}px"><rect x="${x-180}" y="${y-180}" width="360" height="360" fill="url(#real-reflection)"/><path d="M${x-110} ${y}h220M${x} ${y-110}v220" stroke="#a0a9bd" stroke-width="2" opacity=".35"/></g></g>
      <ellipse class="real-heat" cx="${x}" cy="${y-40}" rx="200" ry="115" fill="#e6a35a"/>
      <path class="real-liquid" d="M${x} ${y-85}v70" stroke="#d8c8f2" stroke-width="5" stroke-dasharray="5 8"/>
      <g class="real-mask"><rect x="${x-103}" y="${y-57}" width="206" height="35" rx="3" fill="#a6b8c9" fill-opacity=".18" stroke="#cfd1d7" stroke-width="3"/><path d="M${x-80} ${y-38}h160" stroke="#c4aef0" stroke-width="2"/></g>
      <path class="real-optic" d="M${x-50} ${y-90}L${x} ${y}l50-90" stroke="#f0a19e" stroke-width="2" fill="none"/>
      <g class="real-probe"><path d="M${x-62} ${y-64}l24 54m100-54l-24 54" stroke="#d0b670" stroke-width="5"/><circle cx="${x-38}" cy="${y-10}" r="3" fill="#f9df9f"/><circle cx="${x+38}" cy="${y-10}" r="3" fill="#f9df9f"/></g>
      <path class="real-stage-slide" d="M840 ${y+45}h145" stroke="#b5b8bf" stroke-width="11"/>
      <ellipse class="real-glow" cx="${x}" cy="${y-35}" rx="150" ry="85" fill="#bca6dc"/>
    </g>
    <g class="real-transfer"><path d="M967 757h225" stroke="#abadb3" stroke-width="8"/><ellipse cx="1125" cy="747" rx="96" ry="16" fill="url(#real-wafer)" stroke="#dae2eb" stroke-width="2"/><path d="M1055 746h135" stroke="#b4a9c5" stroke-width="3"/></g>
    <circle class="real-touch" cx="609" cy="503" r="22" fill="none" stroke="#bbbee5" stroke-width="4"/>
    <ellipse class="real-lamp" cx="1370" cy="133" rx="20" ry="27" fill="#999dd8"/>
  </svg>`;
}
export function machineIllustration(e,state,flow,options={}){
  const c=illustrationContext(e,state,flow,options);
  return `<section class="machine-scene realistic-scene" data-model="${esc(c.model)}" data-motion="idle" data-sequence="idle" data-equipment="${esc(e.id)}">
    <div class="machine-caption"><div><span>EQUIPMENT WORKSTATION / 장비 작업</span><h3>${esc(e.name)} <small>· ${esc(c.title)}</small></h3></div><strong class="machine-phase" role="status">${c.complete?'작업 기록 있음':'장비 준비'}</strong></div>
    <div class="machine-viewport"><div class="realistic-stage">${realisticDrawing(e)}</div><div class="machine-readouts"></div></div>
    <div class="machine-footer"><p class="machine-note">AI 제작 클린룸 일러스트 + 부품 애니메이션 · 실제 장비 구조·축척·처리속도는 교육용 연출입니다. 미측정 두께는 숨깁니다.</p><div><button type="button" class="machine-preview secondary">장비 동작 미리보기</button><button type="button" class="machine-pause secondary" aria-pressed="false">동작 일시정지</button></div></div>
  </section>`;
}

export function bindMachineIllustration(content,e,state,flow,{action}={}){
  const scene=content.querySelector('.machine-scene');if(!scene)return ()=>{};
  let c=illustrationContext(e,state,flow,{operationId:action?.visualOperationId});
  const current=illustrationContext(e,state,flow),status=scene.querySelector('.machine-phase'),readouts=scene.querySelector('.machine-readouts');
  let paused=false,alignmentFrame=null;
  const update=()=>{
    const input={...c.input};
    for(const key of Object.keys(fields)){const field=content.querySelector(`#process-form [name="${key}"]`);if(field&&c.model===current.model)input[key]=field.value;}
    readouts.innerHTML=Object.entries(fields).filter(([key])=>input[key]!==undefined).slice(0,5).map(([key,[name,unit]])=>`<span>${name}<strong>${esc(options[input[key]]??input[key])} ${unit}</strong></span>`).join('')||'<span>장비 제어<strong>작업 버튼으로 실행</strong></span>';
    const rpm=Number(input.rpm??1000),rotation=c.model==='spin'||c.model==='deposit'&&input.powerW!==undefined&&input.rotation!=='off';
    scene.style.setProperty('--spin-duration',`${Math.max(.18,Math.min(2.4,1.1*3000/(rpm||3000)))}s`);
    scene.dataset.rotate=String(rotation);scene.dataset.wet=String(input.ambient==='wet');scene.dataset.skipped=String(input.treatment==='skip');
    const heat=Math.max(.2,Math.min(1,(Number(input.temperatureC)||650)/1100));scene.style.setProperty('--heat',heat);
    const dose=Math.max(.2,Math.min(1,(Number(input.dose)||100)/150));scene.style.setProperty('--beam',dose);scene.style.setProperty('--power',Math.max(.15,Math.min(.65,(Number(input.powerW)||200)/800)));scene.style.setProperty('--stage-duration',`${Math.max(.5,2.5-(Number(input.energyKeV)||50)/100)}s`);
    const mask=scene.querySelector('.real-mask');if(mask){const val=k=>Math.max(-8,Math.min(8,Number(content.querySelector(`[name="${k}"]`)?.value)||0));mask.style.transform=`translate(${val('offsetXUm')*3}px,${val('offsetYUm')*2}px) rotate(${val('rotationDeg')}deg)`;}
    const selected=[...content.querySelectorAll('[name="site"]:checked')].map(el=>el.value);
    if(e.id==='metrology'&&selected.length)readouts.innerHTML=`<span>선택 지점<strong>${selected.map(esc).join(' · ')}</strong></span><span>측정 데이터<strong>아래 계측 기록에서 확인</strong></span>`;
  };
  const playback=createEquipmentPlayback({
    onStep:({kind,key,label})=>{scene.dataset.motion=kind;scene.dataset.sequence=key;status.textContent=(kind==='executing'?'결과 기록 완료 · 축약 재생: ':'미리보기(미실행): ')+label;},
    onEnd:()=>{scene.dataset.motion='idle';scene.dataset.sequence='idle';status.textContent=c.complete?'작업 완료 · 기록 확인':'장비 준비';}
  });
  const play=(kind='preview')=>playback.play(kind);
  const changed=event=>{if(event&&!event.target.closest('#process-form,#measure-form,#alignment-board'))return;
    if(c.model!==current.model){const template=document.createElement('template');template.innerHTML=machineIllustration(e,state,flow);scene.querySelector('svg').replaceWith(template.content.querySelector('svg'));c=current;scene.dataset.model=c.model;scene.querySelector('.machine-caption small').textContent='· '+c.title;}
    update();play();};
  const alignment=e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyQ','KeyE'].includes(e.code)){cancelAnimationFrame(alignmentFrame);alignmentFrame=requestAnimationFrame(()=>changed());}};
  content.addEventListener('input',changed);content.addEventListener('change',changed);content.addEventListener('keydown',alignment,true);
  const preview=scene.querySelector('.machine-preview'),pause=scene.querySelector('.machine-pause');
  preview.addEventListener('click',()=>play());
  pause.addEventListener('click',()=>{paused=!paused;scene.classList.toggle('motion-paused',paused);pause.setAttribute('aria-pressed',String(paused));pause.textContent=paused?'동작 다시 재생':'동작 일시정지';playback.setPaused(paused);});
  update();
  if(action&&['execute','measure','check-reference','calibrate','incident2-action','incident2-verify'].includes(action.type))play('executing');
  return ()=>{playback.dispose();cancelAnimationFrame(alignmentFrame);content.removeEventListener('input',changed);content.removeEventListener('change',changed);content.removeEventListener('keydown',alignment,true);};
}
