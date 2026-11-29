import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import layout from '../src/data/map_layout.json' with {type:'json'};
import flow from '../src/data/process_flow.json' with {type:'json'};
import {overviewFrustum} from '../src/world/overviewCamera.js';
import {createEquipment} from '../src/world/equipment.js';
import {overviewPanel,overviewState} from '../src/ui/worldOverview.js';
import {createLot} from '../src/systems/runsheet.js';

test('overview fits equipment labels below the banner and above controls on PC displays',()=>{
  for(const [w,h] of [[1280,720],[1920,1080],[1024,768]]){
    const span=overviewFrustum(layout.room,w/h),offset=span*60/h;
    const camera=new THREE.OrthographicCamera(-span*w/h/2,span*w/h/2,span/2+offset,-span/2+offset,.1,120);
    camera.position.set(28,36,28);camera.lookAt(0,0,0);camera.updateMatrixWorld();
    for(const e of layout.equipment){
      const p=new THREE.Vector3(e.position[0],e.size[1]+.6,e.position[1]).project(camera);
      const y=(1-p.y)*h/2;
      assert.ok(Math.abs(p.x)<.92,`${w}: ${e.id} horizontal`);
      assert.ok(y-50>185&&y<h-90,`${w}: ${e.id} label ${y}`);
    }
  }
});
test('replacement equipment silhouettes retain JSON collision footprints',()=>{
  for(const e of layout.equipment){
    const root=createEquipment(e),b=new THREE.Box3().setFromObject(root);
    assert.ok(b.min.x>=e.position[0]-e.size[0]/2-.12&&b.max.x<=e.position[0]+e.size[0]/2+.12,e.id);
    assert.ok(b.min.z>=e.position[1]-e.size[2]/2-.12&&b.max.z<=e.position[1]+e.size[2]/2+.12,e.id);
  }
});
test('overview is read-only and separates lot hold from equipment failure',()=>{
  const state=createLot();state.incident={phase:'hold'};const before=structuredClone(state);
  const view=overviewState(state,flow,layout);
  assert.equal(view.hold,true);assert.equal(view.statuses.etcher,'next');
  const html=overviewPanel(layout.equipment[3],state,flow,layout);
  assert.match(html,/Lot 품질 보류/);assert.match(html,/조회 전용/);
  assert.doesNotMatch(html,/<form|id="clean"|id="process-form"/);
  assert.deepEqual(state,before);
});
