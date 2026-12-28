// End-to-end controls test: use the real Window input decoder, original title,
// HALCYON ramp/cabin, launch controller and cockpit/chase camera.
import {Input} from '../runtime/input.mjs';
export async function run({api,win,doc,ctx,display,secs,config}){
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  const keys=new Input(ctx,display,{},{hidden:true,exit(){throw Error('Unexpected exit')}});
  const down=k=>keys.key(k,true),up=k=>keys.key(k,false),tap=k=>{down(k);up(k)};
  const until=async(pred,name,limit=45000)=>{
    const start=performance.now();
    while(!pred()){
      if(performance.now()-start>limit){
        const {departure,shipView}=api._internals;
        console.log('Timeout',name,api.state,departure?.eye,shipView.walkPos,shipView.seatT,shipView.rampTarget,shipView.viewMode);
        await shot('timeout');
        throw Error('Timeout at '+name);
      }
      await wait(24);
    }
    console.log('[trip '+secs()+']',name,api.state,doc.body.className);
  };
  const shot=async name=>{
    await display.capture('artifacts/trip-'+name+'.png');
    console.log('[render '+secs()+']',name,display.state.frame,display.state.evaluations,Math.round(display.state.fps));
  };
  if(config.visible)await wait(4900);
  doc.getElementById('hero-splash').click();
  await wait(650);
  doc.getElementById('hero-start-btn').click();
  await until(()=>api._internals.arrival?.started,'arrival');
  if(!config.cinema)down(32);
  await until(()=>api.state==='hangar'&&!api._internals.arrival,'hangar');up(32);
  await wait(400);
  const {departure:d,shipView:view,nav}=api._internals;
  if(!doc.pointerLockElement)throw Error('Pointer lock not held');
  down(160);down(87);
  await until(()=>d.nearRamp(),'ramp');
  if(view.rampTarget<.5)tap(70);
  await shot('ramp');
  await until(()=>api.state==='shipwalk','cabin');
  await until(()=>view.walkPos.z<3,'corridor');
  up(160);
  await shot('cabin');
  await until(()=>view.walkPos.z< -5.5 && Math.hypot(view.walkPos.x,view.walkPos.z-(view.def.dims?.seatZ??-7.35))<1.9,'pilot seat');up(87);tap(70);
  await until(()=>api.state==='landed'&&view.seatT>=1,'seated');
  await wait(800);await shot('seated');down(87);
  await until(()=>api.state==='takeoff','takeoff');
  await wait(5200);await shot('launch');
  await until(()=>api.state==='space'&&!api._internals.departure,'clear');
  up(87);await wait(1050);await shot('outside');
  if(view.isCockpit())tap(86);
  await wait(1400);
  await shot('chase');
  const z=new api._THREE.Vector3(0,0,-1).applyQuaternion(nav.quat);
  console.log('Outbound',JSON.stringify({pos:nav.pos,velocity:nav.vel,view:view.viewMode,offset:nav.pos.clone().sub(d.port.posUniv),z,port:d.port.group.quaternion}));
  if(config.extend)await (await import('./'+config.extend+'.mjs')).run({api,win,doc,ctx,display,secs,config,keys,until,wait,shot,tap,down,up});
  if(config.rest)await wait(1000*config.rest);
  keys.close();
}
