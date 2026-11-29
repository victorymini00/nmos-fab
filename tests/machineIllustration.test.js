import {test} from 'node:test';
import assert from 'node:assert/strict';
import layout from '../src/data/map_layout.json' with {type:'json'};
import flow from '../src/data/process_flow.json' with {type:'json'};
import {createLot,applyAction,currentTask} from '../src/systems/runsheet.js';
import {illustrationContext,machineIllustration} from '../src/ui/machineIllustration.js';
import {playThrough,defaultInput} from './flowHelpers.js';

test('equipment illustration cannot expose hidden physical values or incident causes',()=>{
  const state=createLot();state.oxideNm=937.12891;state.films={poly:{meanNm:832.76543}};state.incident={cause:'SECRET_TIMER_FAILURE'};
  for(const e of layout.equipment){
    const html=machineIllustration(e,state,flow);
    assert.doesNotMatch(html,/937\.12891|832\.76543|SECRET_TIMER_FAILURE/);
    assert.match(html,/<svg/);assert.match(html,/축척/);
  }
});
test('preview never creates a record; executed illustration uses recorded inputs',()=>{
  const state=createLot(),before=structuredClone(state),e=layout.equipment.find(e=>e.id==='etcher');
  assert.equal(illustrationContext(e,state,flow).complete,false);
  machineIllustration(e,state,flow);assert.deepEqual(state,before);
  let clean=applyAction(state,flow,{type:'execute',equipmentId:e.id},'2026-11-26T00:00:00Z');
  clean=applyAction(clean,flow,{type:'sign',equipmentId:e.id,name:'QA'},'2026-11-26T00:00:00Z');
  assert.equal(currentTask(clean,flow).operation.modelId,'deal-grove');
  const input={temperatureC:990,timeMinutes:55,ambient:'dry'};
  const done=applyAction(clean,flow,{type:'execute',equipmentId:'furnace',input},'2026-11-26T00:00:00Z');
  const view=illustrationContext(layout.equipment[0],done,flow);
  assert.equal(view.complete,true);assert.deepEqual(view.input,input);
});
test('unrelated equipment does not show another tool recipe as its current process',()=>{
  const state=createLot(),furnace=illustrationContext(layout.equipment[0],state,flow);
  assert.equal(furnace.model,'idle');assert.deepEqual(furnace.input,{});assert.equal(furnace.complete,false);
});
test('auto-advanced process replays the operation actually executed, not the next recipe',()=>{
  let s=playThrough({untilStage:2}).state;
  const op=currentTask(s,flow).operation,e=layout.equipment.find(e=>e.id===op.equipmentId);
  assert.equal(op.modelId,'hmds');
  s=applyAction(s,flow,{type:'execute',equipmentId:e.id,input:defaultInput(s,op)},'2026-11-26T00:00:00Z');
  assert.equal(currentTask(s,flow).operation.modelId,'spin');
  assert.equal(illustrationContext(e,s,flow,{operationId:op.id}).model,'hmds');
  assert.equal(illustrationContext(e,s,flow).model,'spin');
});
