import { OXIDATION as C, STORAGE,PHOTO as P,ETCH as E,PATTERN_ETCH as PE } from '../constants.js';
import { growOxide } from './physics.js';
import {coatResist,alignmentResult,developResist,etchOxide} from './lithography.js';
import {depositFilm,implantPhosphorus,annealImplant,etchPattern} from './fabrication.js';
import {buildReferenceLot,testElectrical} from './electrical.js';
import {createMetrologyState,isThicknessOperation,measureSites,checkReference,calibrate} from './metrology.js';
import {DEPOSITION as D,ADVISOR,INCIDENT2} from '../constants.js';
import {validateMeetingAction} from './advisor.js';
import * as Q2 from './incident002.js';
import {startCampaign,performMaintenance,campaignSignGate,closeCampaign,evaluateCampaign} from './campaign.js';
import {MODES,rulesFor,withinLimit} from './difficulty.js';
import {applyTourAction} from './easyTour.js';
import {applyCaseAction} from './hardCase.js';
import {applyDebriefAction} from './debrief.js';
import {startIncident,applyOxidationFault,afterMeasurement,holdLot,onReferenceCheck,inspectLog,diagnose,changeDisposition,signGate} from './incidents.js';
export function createLot(){return {version:STORAGE.version,lotId:'NMOS-001',cursor:0,oxideNm:C.initialOxideNm,activeOxideNm:C.initialOxideNm,fieldOxideNm:C.initialOxideNm,gateOxideNm:null,screenOxideNm:null,films:{},geometry:{},patterns:{},implant:null,anneal:null,contacts:null,electrical:null,prNm:0,photo:null,etch:null,penaltyPoints:0,reworkCount:0,cleaned:false,records:[],nextRecord:1,metrology:createMetrologyState(),incident:null,campaign:null};}
export function operations(flow){return flow.stages.flatMap(stage=>stage.operations.map(operation=>({stage,operation})));}
export function currentTask(state,flow){return operations(flow)[state.cursor]??null;}
export function latestRecord(state,flow){const task=currentTask(state,flow);return task?[...state.records].reverse().find(r=>r.operationId===task.operation.id&&!r.superseded)??null:null;}
export function targetThickness(operation){const values=Object.fromEntries(operation.parameters.map(p=>[p.key,p.target]));return growOxide({...values,initialOxideNm:operation.modelId==='gate-oxide'?0:C.initialOxideNm}).thicknessNm;}
export function nextEquipment(state,flow){const task=currentTask(state,flow);if(!task)return null;const r=latestRecord(state,flow);if(r?.measurement&&!r.measurement.pass&&!task.operation.acceptDefects)return task.operation.equipmentId;return r&&task.operation.measurementRequired?task.operation.measurementEquipmentId:task.operation.equipmentId;}
export function recommendedEtchMinutes(state){return (state.photo?.referenceOxideNm??state.fieldOxideNm)/E.oxideRateNmPerMinute*(1+E.overetchFraction);}
export function recommendedPatternEtchMinutes(state,op){return Math.max(.01,(state.photo?.referenceFilmMaxNm??0)/PE[op.material].rate*(1+PE.overetchFraction)-(state.etch?.totalMinutes??0));}
export const photoRestarts=state=>state.records.filter(r=>r.operationId==='photo-rework').length;
export function canRestartPhoto(state,flow){const t=currentTask(state,flow);return withinLimit(rulesFor(state).rework.photoRestartLimit,photoRestarts(state))&&!!(t&&state.photo&&!state.etch&&t.stage.number>=2&&(!t.operation.photoGroup||t.operation.photoGroup===state.photo.group));}
export function evaluateMeasurement(value,operation,input){const target=targetThickness(operation),deviation=(value-target)/target;return {targetNm:target,deviation,pass:Math.abs(deviation)<=operation.thicknessToleranceFraction&&input.ambient===operation.parameters.find(p=>p.key==='ambient').target};}
// 모든 동작 뒤에 모드 규칙에 따른 후처리(자동 HOLD)를 붙입니다. 저장 재생 때도 같은 결과가 나옵니다.
export function applyAction(previous,flow,action,now=new Date().toISOString()){
  const state=applyActionCore(previous,flow,action,now);
  if(rulesFor(state).hold.autoOnFail&&state.incident?.phase==='alarm'){
    holdLot(state);
    const task=currentTask(state,flow);
    state.records.push({id:state.nextRecord++,stageNumber:task?.stage.number??12,stageTitle:'Lot 자동 HOLD',operationId:'incident-hold',equipmentId:'metrology',input:{},result:{kind:'incident-hold',auto:true},executedAt:now,measurement:null,signature:null,autoCompleted:true,superseded:false});
  }
  return state;
}
function applyActionCore(previous,flow,action,now) {
  const state=structuredClone(previous),task=currentTask(state,flow);
  // 모드 선택: 새 Lot의 첫 이벤트로만 기록합니다. 모드가 없는 Lot(기존 저장 데이터)은 기존 동작(difficulty.json defaults).
  if(action.type==='set-mode'){
    if(!MODES.includes(action.mode))throw new Error(`알 수 없는 모드입니다: ${action.mode}`);
    if(state.mode||state.records.length||state.incident||state.campaign)throw new Error('모드는 새 Lot을 시작할 때만 고를 수 있습니다.');
    state.mode=action.mode;return state;
  }
  if(action.type==='rollback'){rollbackTo(state,flow,action.stageId,now);return state;}
  if(typeof action.type==='string'&&action.type.startsWith('tour-'))return applyTourAction(previous,flow,action,tourContext(flow,now));
  if(typeof action.type==='string'&&action.type.startsWith('case-'))return applyCaseAction(previous,flow,action,tourContext(flow,now),now);
  if(action.type==='debrief')return applyDebriefAction(previous,flow,action,now);
  // 운영 캠페인: 종료된 Lot은 더 진행하지 않음. 시작·종료 기록은 서명 완료 후에도 가능해야 해서 먼저 처리.
  if(state.campaign?.phase==='closed')throw new Error('캠페인이 끝난 Lot이에요. Runsheet에서 새 Lot을 시작하세요.');
  const campaignRecord=(title,operationId,result)=>state.records.push({id:state.nextRecord++,stageNumber:task?.stage.number??12,stageTitle:title,operationId,equipmentId:'ops',input:{},result,executedAt:now,measurement:null,signature:null,autoCompleted:true,superseded:false});
  if(action.type==='start-campaign'){const result=startCampaign(state,action,now,startIncident);campaignRecord('고객 주문 접수','campaign-start',result);return state;}
  if(action.type==='campaign-close'){const result=closeCampaign(state,flow,action);campaignRecord('주문 종료 판단','campaign-close',result);state.campaign.phase='closed';state.campaign.closedAt=now;state.campaign.evaluation=evaluateCampaign(state,flow);return state;}
  if(!task)throw new Error('전기적 테스트와 최종 확인 서명을 완료했습니다.');
  const {stage,operation:op}=task;
  const record=latestRecord(state,flow);
  const log=(title,operationId,equipmentId,result,input={})=>state.records.push({id:state.nextRecord++,stageNumber:stage.number,stageTitle:title,operationId,equipmentId,input,result,executedAt:now,measurement:null,signature:null,autoCompleted:true,superseded:false});
  if(action.type==='campaign-maintenance'){log('설비 정비','campaign-maintenance',action.equipmentId,performMaintenance(state,action));return state;}
  if(action.type==='start-incident'){if(state.campaign)throw new Error('캠페인 Lot에서는 퀘스트를 따로 시작하지 않아요.');startIncident(state,action,now);log('돌발 상황 퀘스트 시작','incident-start','hud',{kind:'incident-start',title:`${state.incident.id} ${state.incident.title}`});return state;}
  if(action.type==='incident-hold'){holdLot(state);log('Lot HOLD','incident-hold','metrology',{kind:'incident-hold'});return state;}
  if(action.type==='inspect-log'){
    if(action.equipmentId!=='furnace')throw new Error('산화로에서 공정 로그를 조회하세요.');
    const field=[...state.records].reverse().find(r=>r.operationId==='field-oxidation'&&!r.superseded);
    log('산화로 공정 로그 조회','incident-log','furnace',inspectLog(state,field));return state;}
  if(action.type==='incident-meeting'){
    if(state.incident?.phase!=='hold')throw new Error('HOLD 중에만 긴급 회의를 열 수 있습니다.');
    if(state.incident.mode==='no-ai')throw new Error('이번 실험에서는 긴급 회의를 쓰지 않습니다.');
    const meeting={...validateMeetingAction(action),at:now};state.incident.meetings=[...(state.incident.meetings??[]),meeting];state.incident.minutes+=ADVISOR.meetingMinutes;
    log('긴급 부서 회의','incident-meeting','metrology',{kind:'incident-meeting',...meeting});return state;}
  if(action.type==='incident-diagnose'){diagnose(state,action,now);log('원인 판정','incident-diagnosis',Q2.is002(state)?'tester':'metrology',{kind:'incident-diagnosis',cause:action.cause,disposition:action.disposition,...(state.incident.evaluation??{basis:state.incident.diagnosisBasis?.status})});return state;}
  if(action.type==='incident2-check'){if(!Q2.is002(state))throw new Error('INCIDENT 002에서만 쓰는 검사입니다.');if(action.equipmentId!=='tester')throw new Error('전기적 테스트 장비에서 검사하세요.');log('추가 검사','incident2-check','tester',Q2.check(state,action.check,now),{check:action.check});return state;}
  if(action.type==='incident2-act'){if(!Q2.is002(state))throw new Error('INCIDENT 002에서만 쓰는 조치입니다.');if(action.equipmentId!=='tester')throw new Error('전기적 테스트 장비에서 조치하세요.');log('조치 실행','incident2-action','tester',Q2.act(state,now));return state;}
  if(action.type==='incident2-verify'){if(!Q2.is002(state))throw new Error('INCIDENT 002에서만 쓰는 검증입니다.');if(action.equipmentId!=='tester')throw new Error('전기적 테스트 장비에서 검증하세요.');log('조치 검증','incident2-verify','tester',Q2.verifyScrap(state,now));return state;}
  if(action.type==='incident-disposition'){changeDisposition(state,action.disposition);log('조치 변경','incident-disposition','metrology',{kind:'incident-disposition',disposition:action.disposition});return state;}
  if(action.type==='check-reference'||action.type==='calibrate'){
    if(action.equipmentId!=='metrology')throw new Error('두께 측정 장비에서만 실행할 수 있습니다.');
    const result=action.type==='calibrate'?calibrate(state):checkReference(state);
    if(action.type==='check-reference')onReferenceCheck(state,result);
    state.records.push({id:state.nextRecord++,stageNumber:stage.number,stageTitle:action.type==='calibrate'?'계측 장비 교정':'기준 시료 측정',operationId:action.type==='calibrate'?'metrology-calibration':'metrology-reference',equipmentId:'metrology',input:{},result,executedAt:now,measurement:null,signature:null,autoCompleted:true,superseded:false});
    return state;
  }
  if(action.type==='restart-photo'){
    if(action.equipmentId!=='coater'||!canRestartPhoto(state,flow))throw new Error('현재 마스크의 식각 전 코터에서만 포토를 재작업할 수 있습니다.');
    const group=state.photo.group;
    for(const r of state.records)if(r.photoGroup===group)r.superseded=true;
    state.photo=null;state.prNm=0;state.reworkCount++;state.penaltyPoints+=P.reworkPenalty;
    state.cursor=operations(flow).findIndex(t=>t.operation.modelId==='hmds'&&t.operation.photoGroup===group);
    state.records.push({id:state.nextRecord++,stageNumber:stage.number,stageTitle:'포토 재작업',operationId:'photo-rework',equipmentId:'coater',input:{action:`${group} PR 제거 후 재작업`},result:{penaltyPoints:P.reworkPenalty},executedAt:now,measurement:null,signature:null,rework:true,superseded:false});
  }else if(action.type==='execute'){
    if(action.equipmentId!==op.equipmentId)throw new Error('현재 공정에 지정된 장비를 사용하세요.');
    const retest=op.modelId==='electrical'&&!!record&&Q2.canRetest(state);
    if(record&&!retest&&!rulesFor(state).rework.sameOperation)throw new Error('이 모드에서는 같은 공정을 다시 실행할 수 없습니다.');
    saveCheckpoint(state,stage,op);
    if(record&&!op.measurementRequired&&!retest)throw new Error('이미 실행했습니다. 확인 서명을 완료하세요.');
    if(record&&!record.measurement)throw new Error('이전 공정 결과를 먼저 측정한 뒤 재작업하세요.');
    if(record&&!retest&&!['deal-grove','boe','gate-oxide','deposit','pattern-etch'].includes(op.modelId))throw new Error('중복 실행할 수 없습니다. 포토 공정은 코터에서 재작업을 시작하세요.');
    for(const p of op.parameters){const value=action.input?.[p.key];if(p.options?!p.options.includes(value):(!Number.isFinite(value)||value<p.min||value>p.max))throw new Error(`${p.label} 입력 범위를 확인하세요.`);}
    let input={},result={cleaned:true};
    if(op.modelId==='deal-grove'){
      if(!state.cleaned)throw new Error('RCA 세정과 확인 서명을 먼저 완료하세요.');
      input={temperatureC:action.input?.temperatureC,timeMinutes:action.input?.timeMinutes,ambient:action.input?.ambient};
      const initialOxideNm=state.oxideNm;result=applyOxidationFault(state,op,input,minutes=>growOxide({...input,timeMinutes:minutes,initialOxideNm}));state.oxideNm=result.thicknessNm;state.activeOxideNm=state.fieldOxideNm=state.oxideNm;
    }else if(op.modelId==='rca-check'){state.cleaned=true;}
    else if(op.modelId==='strip'){
      state.prNm=0;state.photo=null;state.etch=null;result={kind:'strip',prNm:0,pass:true};
    }else if(op.modelId==='gate-oxide'){
      if(state.prNm>0)throw new Error('게이트 산화 전에 PR을 제거하세요.');
      input=Object.fromEntries(op.parameters.map(p=>[p.key,action.input[p.key]]));
      result={...growOxide({...input,initialOxideNm:state.activeOxideNm}),kind:'gate-oxide'};
      state.gateOxideNm=state.activeOxideNm=result.thicknessNm;state.screenOxideNm=result.thicknessNm;
      state.fieldOxideNm=growOxide({...input,initialOxideNm:state.fieldOxideNm}).thicknessNm;state.oxideNm=state.fieldOxideNm;
      result.targetNm=targetThickness(op);result.pass=Math.abs(result.thicknessNm-result.targetNm)/result.targetNm<=op.thicknessToleranceFraction&&input.ambient==='dry';
    }else if(op.modelId==='electrical'){
      input=structuredClone(op.testConditions);
      const reference=buildReferenceLot(flow,createLot(),applyAction);
      result=Q2.applyTestLayer(state,testElectrical(state,reference,input,op.specification),now);state.electrical=result;
      if(retest){state.incident.minutes+=INCIDENT2.minutes.retest;Q2.verifyRetest(state,result,now);}
    }else if(op.modelId==='deposit'){
      if(state.prNm>0)throw new Error('증착 전에 PR을 제거하세요.');
      input=Object.fromEntries(op.parameters.map(p=>[p.key,action.input[p.key]]));
      result=depositFilm(op.material,input,state.films[op.material]?.values,op.targetThicknessNm);
      if(op.material==='metal'){
        result.contactReady=state.contacts?.pass===true;result.pass&&=result.contactReady;
      }
      state.films[op.material]=structuredClone(result);
      state.geometry[op.material]={openValues:[...result.values],protectedValues:[...result.values],defectValues:[...result.values]};
    }else if(op.modelId==='implant'){
      if(!state.patterns.gate||!state.films.poly)throw new Error('Gate 패터닝을 먼저 완료하세요.');
      input=Object.fromEntries(op.parameters.map(p=>[p.key,action.input[p.key]]));
      result=implantPhosphorus(input,state.screenOxideNm??state.activeOxideNm,Math.min(...state.geometry.poly.protectedValues));
      result.gateMaskPass&&=state.patterns.gate.pass;result.pass&&=result.gateMaskPass;state.implant=result;
    }else if(op.modelId==='anneal'){
      input=Object.fromEntries(op.parameters.map(p=>[p.key,action.input[p.key]]));result=annealImplant(state.implant,input);state.anneal=result;
    }else if(op.modelId==='pattern-etch'){
      if(!state.photo?.developed||state.photo.group!==op.photoGroup)throw new Error('해당 마스크 현상·검사를 먼저 완료하세요.');
      input={minutes:action.input.minutes};let geometry=state.geometry[op.material];
      if(!geometry)throw new Error('식각할 막을 먼저 증착하세요.');
      if(!state.etch&&op.material==='ild')geometry={...geometry,openValues:geometry.openValues.map(v=>v+(state.screenOxideNm??0))};
      result=etchPattern(op.material,input,geometry,state.photo,state.etch);
      state.geometry[op.material]={openValues:result.openValues,protectedValues:result.protectedValues,defectValues:result.defectValues};
      state.etch=result;state.prNm=result.protectedPrNm;state.patterns[op.photoGroup]=structuredClone(result);
      if(op.material==='poly')state.screenOxideNm=Math.max(0,(state.gateOxideNm??0)-result.maxUnderlyingLossNm);
      if(op.material==='ild'){
        state.contacts={...result,pass:result.pass&&state.anneal?.pass===true};
        // Contact targets ILD plus the S/D screen oxide. Keep the channel gate oxide intact.
        state.screenOxideNm=Math.min(state.screenOxideNm??0,result.maxResidualNm);
      }
    }
    else if(op.modelId==='hmds'){
      input={treatment:action.input.treatment};const group=op.photoGroup??'active',material=op.material??'oxide';
      const film=state.films[material],extra=material==='ild'?(state.screenOxideNm??0):0;
      if(material!=='oxide'&&!film)throw new Error('포토 전에 대상 막을 증착하세요.');
      state.etch=null;state.photo={group,material,hmds:input.treatment==='apply',referenceOxideNm:state.fieldOxideNm,referenceFilmMaxNm:(film?.maxNm??state.fieldOxideNm)+extra,referenceFilmMinNm:film?.minNm??state.fieldOxideNm};result={hmds:state.photo.hmds,adhesion:state.photo.hmds?P.hmdsAdhesion:P.skippedAdhesion};
    }else if(op.modelId==='spin'){
      if(!state.photo)throw new Error('HMDS 처리 또는 생략을 기록하세요.');
      input={rpm:action.input.rpm};state.prNm=coatResist(input.rpm);state.photo.prNm=state.prNm;result={prNm:state.prNm,softBakeC:P.softBakeC,softBakeSeconds:P.softBakeSeconds};
    }else if(op.modelId==='exposure'){
      if(!state.photo?.prNm)throw new Error('PR을 먼저 코팅하세요.');
      input=Object.fromEntries(op.parameters.map(p=>[p.key,action.input[p.key]]));const alignment=alignmentResult(input);state.photo.alignment=alignment;state.photo.dose=input.dose;result={...alignment,dose:input.dose};
    }else if(op.modelId==='develop'){
      if(!state.photo?.alignment)throw new Error('정렬과 노광을 먼저 실행하세요.');
      input={seconds:action.input.seconds};result=developResist({prNm:state.photo.prNm,dose:state.photo.dose,seconds:input.seconds,hmds:state.photo.hmds,alignment:state.photo.alignment});state.photo.developed=result;state.prNm=result.protectedPrNm;
    }else if(op.modelId==='boe'){
      if(!state.photo?.developed)throw new Error('현상과 패턴 검사를 먼저 완료하세요.');
      input={minutes:action.input.minutes};const previousEtch=state.etch,dev=state.photo.developed;
      result=etchOxide({activeOxideNm:state.activeOxideNm,fieldOxideNm:state.fieldOxideNm,defectOxideNm:previousEtch?.defectOxideNm??state.fieldOxideNm,openingPrNm:previousEtch?.openingPrNm??dev.openingPrNm,protectedPrNm:previousEtch?.protectedPrNm??dev.protectedPrNm,defectFraction:dev.defectFraction,minutes:input.minutes,totalMinutes:previousEtch?.totalMinutes??0,referenceOxideNm:state.photo.referenceOxideNm});
      result.pass&&=state.photo.alignment.alignmentPass;
      result.overlayUm=state.photo.alignment.overlayUm;
      state.etch=result;state.activeOxideNm=result.activeOxideNm;state.fieldOxideNm=result.fieldOxideNm;state.oxideNm=state.fieldOxideNm;state.prNm=result.protectedPrNm;
      state.patterns.active=structuredClone(result);
    }else throw new Error('지원하지 않는 공정 모델입니다.');
    if(record)record.superseded=true;
    state.records.push({id:state.nextRecord++,stageNumber:stage.number,stageTitle:stage.title,operationId:op.id,photoGroup:op.photoGroup,equipmentId:op.equipmentId,input,result,executedAt:now,measurement:null,signature:null,rework:!!record,autoCompleted:!!op.autoAdvance,superseded:false});
    if(op.modelId==='electrical')state.records.at(-1).measurement={...structuredClone(result),equipmentId:op.equipmentId,measuredAt:now,pass:result.grade!=='F'};
    if(record&&!retest){state.reworkCount++;state.penaltyPoints+=P.reworkPenalty;}
    if(op.autoAdvance)state.cursor++;
  }else if(action.type==='measure'){
    if(!op.measurementRequired||action.equipmentId!==op.measurementEquipmentId)throw new Error('지정된 두께 측정 장비를 사용하세요.');
    if(!record)throw new Error('산화 공정을 먼저 실행하세요.');
    if(isThicknessOperation(op)){
      // 정밀 계측: 참값 대신 선택 지점의 관측값으로 판정합니다. 재측정 가능.
      const obs=measureSites(state,record.result,action.sites),res=record.result;let extra,pass;
      if(op.modelId==='deal-grove'){const ev=evaluateMeasurement(obs.meanNm,op,record.input);extra={targetNm:ev.targetNm,deviation:ev.deviation};pass=ev.pass;}
      else if(op.modelId==='gate-oxide'){const t=res.targetNm;extra={targetNm:t,deviation:(obs.meanNm-t)/t};pass=Math.abs(extra.deviation)<=op.thicknessToleranceFraction&&record.input.ambient==='dry';}
      else{const t=res.targetNm;extra={targetNm:t,deviation:(obs.meanNm-t)/t,uniformityLimit:res.uniformityLimit,material:res.material};pass=Math.abs(extra.deviation)<=D.thicknessTolerance&&(obs.nonuniformity??0)<=res.uniformityLimit&&(res.material!=='metal'||res.contactReady===true);}
      const measurement={equipmentId:action.equipmentId,measuredAt:now,metrology:true,thicknessNm:Number(obs.meanNm.toFixed(C.measurementDecimals)),...obs,...extra,pass};
      afterMeasurement(state,op,measurement);
      record.measurements=[...(record.measurements??[]),measurement];record.measurement=measurement;
      return state;
    }
    if(record.measurement)throw new Error('이미 이 공정 결과를 측정했습니다.');
    if(op.measurementType){record.measurement={equipmentId:action.equipmentId,measuredAt:now,kind:op.measurementType,...structuredClone(record.result)};}
    else{const value=Number(record.result.thicknessNm.toFixed(C.measurementDecimals));record.measurement={equipmentId:action.equipmentId,thicknessNm:value,measuredAt:now,...evaluateMeasurement(value,op,record.input)};}
  }else if(action.type==='sign'){
    if(!record)throw new Error('공정을 먼저 실행하세요.');
    const station=op.measurementRequired?op.measurementEquipmentId:op.equipmentId;
    if(action.equipmentId!==station)throw new Error('현재 확인 장비에서 서명하세요.');
    if(record.measurement)campaignSignGate(state,op,record);
    const gate=signGate(state,op,record,action);
    if(op.measurementRequired&&gate!=='override'&&(!record.measurement||(!record.measurement.pass&&!op.acceptDefects)))throw new Error('측정값과 분위기가 목표를 만족해야 확인 서명할 수 있습니다. 산화로에서 재작업하거나 새 Lot을 시작하세요.');
    if(gate!=='override'&&record.measurement&&!record.measurement.pass&&op.acceptDefects&&action.acknowledgeDefects!==true)throw new Error('검사에서 확인된 결함을 인지했다는 체크가 필요합니다.');
    if(op.modelId==='electrical'&&record.result.grade==='F'&&action.acknowledgeDefects!==true)throw new Error('F 등급 결과를 확인했다는 체크가 필요합니다.');
    const name=typeof action.name==='string'?action.name.trim():'';
    if(!name||name.length>32)throw new Error('확인 서명은 1~32자로 입력하세요.');
    record.signature={name,signedAt:now,acknowledgedDefects:!!action.acknowledgeDefects};state.cursor++;
  }else throw new Error('지원하지 않는 동작입니다.');
  return state;
}

// ---- 다른 공정 되돌리기 (모드 규칙 rework.rollbackLimit) ----
// 단계의 첫 공정을 처음 실행하기 직전 상태를 저장해 두고, 되돌리기 때 웨이퍼 상태만 복원합니다.
// 장비 상태(계측 드리프트·교정), 감점, 재작업 수, 기록 이력은 되돌리지 않습니다(기록은 superseded 표시).
const ROLLBACK_KEEP=['records','nextRecord','penaltyPoints','reworkCount','metrology','mode','checkpoints','rollbacks'];
const rollbackEnabled=state=>rulesFor(state).rework.rollbackLimit!==0;
function saveCheckpoint(state,stage,op){
  if(!rollbackEnabled(state)||state.incident||state.campaign||stage.operations[0].id!==op.id)return;
  state.checkpoints??={};
  if(state.checkpoints[stage.id])return;
  const {checkpoints,...snapshot}=state;
  state.checkpoints[stage.id]=structuredClone(snapshot);
}
export function rollbackOptions(state,flow){
  const limit=rulesFor(state).rework.rollbackLimit,used=state.rollbacks??0;
  const base={limit,used,remaining:limit===null?null:Math.max(0,limit-used),stages:[]};
  if(limit===0)return {...base,reason:'이 모드에서는 되돌리기를 쓸 수 없습니다.'};
  if(state.incident||state.campaign)return {...base,reason:'돌발 상황 퀘스트·운영 캠페인 Lot에서는 되돌리기를 쓸 수 없습니다.'};
  if(!withinLimit(limit,used))return {...base,reason:'되돌리기 횟수를 모두 썼습니다.'};
  const task=currentTask(state,flow),current=task?task.stage.number:Infinity;
  const stages=flow.stages.filter(st=>state.checkpoints?.[st.id]&&st.number<current).map(st=>({id:st.id,number:st.number,title:st.title}));
  return {...base,stages,reason:stages.length?null:'되돌아갈 수 있는 완료된 단계가 아직 없습니다.'};
}
function rollbackTo(state,flow,stageId,now){
  const options=rollbackOptions(state,flow);
  if(options.reason)throw new Error(options.reason);
  const stage=options.stages.find(st=>st.id===stageId);
  if(!stage)throw new Error('되돌아갈 수 없는 단계입니다.');
  const snapshot=state.checkpoints[stageId],kept=Object.fromEntries(ROLLBACK_KEEP.map(k=>[k,state[k]]));
  for(const k of Object.keys(state))delete state[k];
  Object.assign(state,structuredClone(snapshot),kept);
  for(const r of state.records)if(r.id>=snapshot.nextRecord)r.superseded=true;
  for(const st of flow.stages)if(st.number>stage.number)delete state.checkpoints[st.id];
  state.rollbacks=(state.rollbacks??0)+1;state.reworkCount++;state.penaltyPoints+=P.reworkPenalty;
  state.records.push({id:state.nextRecord++,stageNumber:stage.number,stageTitle:`되돌리기: ${stage.number}단계 ${stage.title}부터 다시`,operationId:'rollback',equipmentId:'hud',input:{stageId},result:{kind:'rollback',penaltyPoints:P.reworkPenalty},executedAt:now,measurement:null,signature:null,autoCompleted:true,superseded:false});
}

// ---- 이지 투어 지원 ----
// 정답 레시피 입력값 (식각 시간은 현재 막 두께에서 계산한 권장값)
export function fixedInput(state,op){
  const input=Object.fromEntries(op.parameters.map(p=>[p.key,p.target]));
  if(op.modelId==='boe')input.minutes=recommendedEtchMinutes(state);
  if(op.modelId==='pattern-etch')input.minutes=recommendedPatternEtchMinutes(state,op);
  return input;
}
// 투어 엔진이 공정을 대신 진행할 때 쓰는 도구 묶음
export const tourContext=(flow,now=new Date().toISOString())=>({apply:(s,a)=>applyActionCore(s,flow,a,now),currentTask,latestRecord,fixedInput});
