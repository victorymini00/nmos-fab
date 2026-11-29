import * as THREE from 'three';

// Same fixed angle in both views. Fit all room corners, including elevated labels.
export function overviewFrustum(room,aspect){
  const camera=new THREE.OrthographicCamera();
  camera.position.set(14,18,14);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  let x=0,y=0;
  for(const a of [-room.width/2,room.width/2])for(const b of [-room.depth/2,room.depth/2])for(const h of [0,5]){
    const p=new THREE.Vector3(a,h,b).applyMatrix4(camera.matrixWorldInverse);
    x=Math.max(x,Math.abs(p.x));y=Math.max(y,Math.abs(p.y));
  }
  return Math.max(y*2,x*2/aspect)*1.28;
}
