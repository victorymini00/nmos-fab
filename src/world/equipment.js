import * as THREE from 'three';
import { addSignalTower } from './visuals.js';
// Replace this factory with a loaded model later; footprints still come from JSON.
export function createEquipment(spec) {
  const group = new THREE.Group();
  const [w,h,d] = spec.size;
  const box = (size, color, position) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size),new THREE.MeshLambertMaterial({color}));
    mesh.position.set(...position); group.add(mesh); return mesh;
  };
  box([w,h*.7,d],spec.color,[0,h*.35,0]);
  box([w*1.01,.16,d*1.01],0x25434b,[0,.16,0]);
  box([w*.52,h*.42,.035],0x173e48,[-w*.13,h*.65,d/2+.025]);
  box([w*.29,.055,.045],0x61daca,[-w*.17,h*.7,d/2+.052]);
  box([w*.2,.04,.045],0x93b8be,[-w*.21,h*.57,d/2+.052]);
  box([.15,.15,.07],0x69d6b3,[w*.32,h*.69,d/2+.04]);
  // Each silhouette stays inside its JSON collision footprint.
  const cylinder=(radius,length,color,x,y,z,axis='y')=>{
    const m=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,length,16),new THREE.MeshLambertMaterial({color}));
    if(axis==='x')m.rotation.z=Math.PI/2;
    if(axis==='z')m.rotation.x=Math.PI/2;
    m.position.set(x,y,z);group.add(m);return m;
  };
  const top=h*.7;
  if(spec.kind==='furnace'){
    for(const z of [-d*.23,d*.23]){cylinder(h*.19,w*.86,0xbed1d6,0,h*.78,z,'x');cylinder(h*.14,w*.89,0x526e79,0,h*.78,z,'x');}
  }else if(spec.kind==='coater'){
    for(const x of [-w*.24,w*.24]){cylinder(w*.19,.13,0x315d65,x,top+.08,0);cylinder(w*.13,.14,0x84b5c0,x,top+.14,0);}
    box([w*.94,h*.18,d*.16],0xe1b548,[0,h*.94,-d*.36]);
  }else if(spec.kind==='aligner'){
    box([w*.72,h*.25,d*.76],0xe3b646,[0,h*.84,0]);
    box([w*.5,h*.15,.04],0x7f6e31,[0,h*.82,d*.39]);
    box([w*.88,.09,d*.86],0xffdc69,[0,h*.99,0]);
  }else if(spec.kind==='etcher'){
    for(const x of [-w*.28,0,w*.28]){box([w*.23,.15,d*.7],0x487985,[x,top+.08,0]);box([w*.17,.025,d*.55],0x9cdae0,[x,top+.17,0]);}
    box([w,.1,d*.13],0xc2d8df,[0,h*.98,-d*.4]);
    for(const x of [-w*.43,w*.43])box([.08,h*.27,.08],0x8ba8b0,[x,h*.84,-d*.4]);
  }else if(spec.kind==='implanter'){
    box([w*.45,h*.27,d*.65],0x738eaa,[-w*.22,h*.83,-d*.05]);
    cylinder(h*.18,w*.5,0xacc4d2,w*.2,h*.82,0,'x');
    box([w*.2,h*.13,d*.42],0x2c5365,[w*.34,h*.7,d*.24]);
  }else if(spec.kind==='deposition'){
    cylinder(w*.29,h*.28,0x9fbdb5,0,h*.82,0);
    cylinder(w*.31,.09,0x456b65,0,h*.98,0);
    box([w*.18,h*.25,d*.7],0x789e95,[-w*.38,h*.83,0]);
  }else{
    box([w*.88,.12,d*.88],0xb6cbd3,[0,top+.06,0]);
    cylinder(w*.22,.09,0x54788c,0,top+.17,d*.09);
    box([w*.12,h*.24,d*.13],0x3c657a,[0,h*.86,-d*.25]);
    box([w*.45,h*.12,d*.14],0xb6d0da,[0,h*.95,-d*.1]);
    if(spec.kind==='tester')for(const x of [-w*.16,w*.16])box([.035,h*.18,.035],0xdcb955,[x,h*.81,d*.09]);
  }
  // Front loading cassette: visual only; no invented wafer or process state.
  box([w*.24,.12,.18],0x2d5967,[w*.3,h*.25,d/2-.1]);
  group.userData.lamps = addSignalTower(group, spec);
  group.userData.id = spec.id;
  group.position.set(spec.position[0],0,spec.position[1]);
  return group;
}
