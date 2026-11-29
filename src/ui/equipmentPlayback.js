// Presentation time only: never records actions or changes Lot/virtual factory time.
export const WORK_SCENES=Object.freeze([
  {key:'load',label:'웨이퍼 로딩',ms:1200},
  {key:'process',label:'장비 작동',ms:3600},
  {key:'unload',label:'웨이퍼 배출',ms:1600}
]);
export function createEquipmentPlayback({onStep,onEnd,now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}){
  let timer=null,kind=null,index=0,remaining=0,started=0,paused=false;
  const clear=()=>{if(timer!==null)clearTimer(timer);timer=null;};
  const schedule=()=>{
    if(paused||!kind)return;
    started=now();timer=setTimer(()=>{
      timer=null;
      if(++index>=WORK_SCENES.length){kind=null;onEnd();return;}
      remaining=WORK_SCENES[index].ms;onStep({kind,...WORK_SCENES[index]});schedule();
    },remaining);
  };
  return {
    play(value='preview'){clear();kind=value;index=0;remaining=WORK_SCENES[0].ms;onStep({kind,...WORK_SCENES[0]});schedule();},
    setPaused(value){if(value===paused)return;paused=value;if(paused&&timer!==null){remaining=Math.max(0,remaining-(now()-started));clear();}else if(!paused)schedule();},
    dispose(){clear();kind=null;}
  };
}
