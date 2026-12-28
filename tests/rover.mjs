import assert from 'node:assert/strict';
export async function run(env){
  const {api,wait,until,shot,down,up,tap,config,keys,win}=env;
  const {motorPool:r,walkCtl:w,surfaceWeapons:g,walkHud}=api._internals;
  if(api.state!=='walk')assert.ok(api.land(0,157,'meadow'));
  await until(()=>r.ready&&walkHud.readings?.place,'ground ready');
  await wait(3900);await shot('survey');
  const pitch=w.pitch;
  keys.pointer('move',0,win.innerWidth/2,win.innerHeight/2,0,-58);
  await wait(450);
  console.log('[Y walk]',pitch,w.pitch);
  assert.ok(w.pitch>pitch);
  if(!config.nogun){
    tap(71);await until(()=>g.armed&&walkHud.readings?.gun,'weapon',7000);
    await wait(1200);await shot('loadout');
    tap(71);await until(()=>!g.armed,'weapon put away',7000);
  }
  w.pitch=-.16;
  tap(89);await until(()=>r.picking,'select drop site');
  for(let i=0;i<23;i++){
    await wait(470);
    if(r.site.good)break;
    console.log('[site]',r.site.why);w.yaw+=Math.PI/12;
  }
  await shot('drop-site');
  assert.ok(r.site.good);
  tap(70);await until(()=>!!r.flight,'airlift');
  await wait(3400);await shot('airlift');
  await until(()=>r.where==='ground','wheels on ground',50000);
  await wait(1450);await shot('delivered');
  console.log('[rover]',r.ride.stage,r.where,r.calling,r.settled(),r.chassis.speed);
  await until(()=>r.settled(),'settled');
  const pos=new api._THREE.Vector3(2.2,1.7,-.5).applyQuaternion(r.stand.quat).add(r.stand.local);
  w.posLocal.copy(pos);w.pitch=-.09;
  await until(()=>r.door(),'rover door',3200);
  await wait(630);await shot('rover-door');tap(70);
  await until(()=>r.ride.stage==='drive','rover drive',17000);
  await wait(1200);await shot('wheel');
  const before=r.stand.local.clone();
  down(87);await wait(3500);up(87);
  const metres=r.stand.local.distanceTo(before);
  console.log('[rover motion]',metres,r.chassis.speed,r.ride.view);
  assert.ok(metres>1);
  await shot('driving');tap(86);await wait(1200);await shot('rover-camera');
  down(32);await until(()=>Math.abs(r.chassis.speed)<1,'stop rover',17000);up(32);
  await wait(800);tap(70);await until(()=>!r.aboard,'leave rover',18000);
  await wait(1100);await shot('rover-exit');
}
