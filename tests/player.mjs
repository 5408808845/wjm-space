import assert from 'node:assert/strict';
// Restore a copied play-through through the normal Continue action. Never
// point this runner at the live save directory.
export async function run(env){
  const {api,config,tap,wait,until,shot,hud,win}=env;
  assert.ok(config.slot&&config.verify);
  const save=JSON.parse(win.localStorage.getItem('deepspace.save.v1'));
  assert.ok(save?.systemId);
  tap(13);await until(()=>hud.screen()==='home','saved title');await wait(950);
  assert.ok(!hud.id('hero-continue-btn').disabled,'continue button');
  tap(13);await until(()=>hud.screen()==='play'&&!api._internals.arrival,'continue flight');
  const {nav,universe,shipView,spaceCtl,celestialClock,nodePipeline,graphics,sceneRadiance}=api._internals;
  const planet=universe.system.bodyById.get(save.bodyId),V=api._THREE.Vector3;
  const up=()=>planet.worldPositionToLocal(nav.pos,new V()).normalize();
  const log=()=>console.log('[player]',JSON.stringify({state:api.state,tier:graphics.tier,graphics:graphics.settings,clock:celestialClock.hours,up:up().toArray(),alt:api._internals.nearestAlt,sun:Math.asin(up().dot(planet.sunDirLocal))*180/Math.PI,exposure:sceneRadiance.exposure,clouds:[nodePipeline.cloudPass?.target?.width,nodePipeline.cloudPass?.target?.height],shadow:api._internals.sunCascades?.active??false}));
  log();await wait(1650);await shot(config.tag+'-resume');
  await wait(6800);log();await shot(config.tag+'-resume2');
  if(!config.ignoreSite){
    const pos=new V(...save.dir).normalize();
    const forward=save.flagship?.shuttle?new V(0,0,-1).applyQuaternion(new api._THREE.Quaternion(...save.flagship.shuttle.orientation)):planet.sunDirLocal;
    const agl=save.clearanceMeters,h=planet.height(pos);
    console.log('[player site]',h,agl,planet.biomeAt(pos,h),planet.weatherAt(pos)?.name);
    api.teleport(0,(h+agl)/planet.R,{dir:pos.toArray(),horizon:true,forward:forward.toArray(),pitch:-.32});
    shipView.forceChase();shipView.closeRamp();
    await wait(3800);await shot(config.tag+'-streaming');await wait(16100);log();await shot(config.tag+'-location');
  }
  if(config.extend)await(await import('./'+config.extend+'.mjs')).run(env);
}
