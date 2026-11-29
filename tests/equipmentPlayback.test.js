import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createEquipmentPlayback} from '../src/ui/equipmentPlayback.js';
import {equipmentArtwork} from '../src/ui/machineIllustration.js';
function setup(){
  let time=0,id=0;const tasks=new Map(),events=[];
  const playback=createEquipmentPlayback({onStep:s=>events.push([s.kind,s.key]),onEnd:()=>events.push('end'),now:()=>time,setTimer:(fn,ms)=>{const token=++id;tasks.set(token,{at:time+ms,fn});return token;},clearTimer:token=>tasks.delete(token)});
  return {playback,events,advance(ms){const end=time+ms;while(true){const due=[...tasks].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;time=due[1].at;tasks.delete(due[0]);due[1].fn();}time=end;}};
}
test('load, process and unload run once in order; replay is separate from execution',()=>{
  const s=setup();s.playback.play('executing');s.advance(1199);assert.deepEqual(s.events,[['executing','load']]);s.advance(1);assert.deepEqual(s.events.at(-1),['executing','process']);s.advance(3600);assert.deepEqual(s.events.at(-1),['executing','unload']);s.advance(1600);assert.equal(s.events.at(-1),'end');
  s.playback.play();assert.deepEqual(s.events.at(-1),['preview','load']);
});
test('pause preserves remaining scene time and resume does not skip to completion',()=>{
  const s=setup();s.playback.play();s.advance(800);s.playback.setPaused(true);s.advance(20000);assert.equal(s.events.length,1);s.playback.setPaused(false);s.advance(399);assert.equal(s.events.length,1);s.advance(1);assert.deepEqual(s.events.at(-1),['preview','process']);
});
test('editing during playback replaces the timeline; close cancels all later callbacks',()=>{
  const s=setup();s.playback.play();s.advance(700);s.playback.play();s.advance(600);assert.equal(s.events.length,2);s.playback.dispose();s.advance(30000);assert.equal(s.events.length,2);
});
test('all eight generated equipment artworks are shipped locally',()=>{
  assert.equal(Object.keys(equipmentArtwork).length,8);for(const [name,url] of Object.entries(equipmentArtwork))assert.ok(existsSync(new URL(url)),name);
});
