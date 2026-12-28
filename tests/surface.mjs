import assert from 'node:assert/strict';
export async function run(env){
  const {api,shot,wait,until,tap,keys,down,up,win,doc,config}=env;
  const {nav,universe,shipView,spaceCtl,nodePipeline}=api._internals;
  const planets=api.planets(),p=universe.system.planets[0];
  console.log('[system]',JSON.stringify(planets.map(({name,type,cloudAlt,cloudCoverage})=>[name,type,cloudAlt,cloudCoverage])));
  const T=api._THREE;
  const forward=()=>new T.Vector3(0,0,-1).applyQuaternion(nav.quat);
  const upVector=()=>new T.Vector3(0,1,0).applyQuaternion(nav.quat);
  const aim=dy=>keys.pointer('move',0,win.innerWidth/2,win.innerHeight/2,0,dy);
  const up0=upVector();aim(-44);await wait(650);
  console.log('[control]',doc.pointerLockElement?.tagName,forward().dot(up0),spaceCtl.lookInput.pitch);
  aim(44);
  if(!config.short){
    api.teleport(0,Math.max(10000,planets[0].cloudAlt*1.3)/p.R,{horizon:true,pitch:-.29});
    await wait(6300);
    console.log('[clouds]',!!nodePipeline.cloudPass,api._internals.nearestAlt);
    await shot('cloudbank');
    api.coast(0,820);await wait(5800);
    await shot('coast');
  }
  api.land(0,0,'meadow');
  const point=p.worldPositionToLocal(nav.pos,new T.Vector3()).normalize();
  const direction=forward().applyQuaternion(p.frameOrientation.clone().invert()).projectOnPlane(point).normalize();
  const pose={dir:point.toArray(),forward:direction.toArray(),clearance:64,horizon:true,pitch:-.21};
  api.teleport(0,.001,pose);
  p.localPositionToWorld(point.clone().multiplyScalar(p.surfaceRadius(point)+64),nav.pos);
  shipView.forceChase();
  const trace=config.profile?await import('./profile.mjs'):null;
  const stop=await trace?.sample();
  await wait(6200);await shot('lowflight');
  console.log('[AGL]',api._internals.nearest?.name,api._internals.nearestAlt,nav.vel.length());
  tap(76);await wait(690);await shot('landing');
  await until(()=>api.state==='landed','touchdown',28000);
  await stop?.('surface');
  await wait(1600);await shot('touchdown');
  tap(32);await until(()=>api.state==='space','lift off',28000);
  await wait(1300);await shot('climb');
  assert.ok(api.land(0,0,'meadow'));
  const walk=await trace?.sample();
  await wait(4600);await shot('meadow');
  const before=p.worldPositionToLocal(nav.pos,new T.Vector3());
  down(87);await wait(1800);up(87);
  const travelled=before.distanceTo(p.worldPositionToLocal(nav.pos,new T.Vector3()));
  console.log('[ground]',travelled);assert.ok(travelled>1);
  await shot('walk');
  api.faceShip();await wait(1250);await shot('pad');await walk?.('walk');
  if(config.more)await(await import('./'+config.more+'.mjs')).run(env);
}
