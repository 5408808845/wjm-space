import assert from 'node:assert/strict';
export async function run(args){
  const {api,keys,hud,until,wait,tap,shot,config}=args;
  const {carrier:c,starMap:map,universe}=api._internals;
  const u=hud.chart;
  tap(77);await until(()=>map.isOpen,'map',5000);await wait(1300);await shot('galaxy');
  assert.ok(u.stars.length>500&&u.rec.here);
  tap(13);await wait(880);await shot('system');
  assert.ok(u.preview.bodies.length>2);
  tap(40);await wait(760);await shot('other-planet');tap(27);
  await wait(360);tap(40);await wait(800);await shot('nearby');
  assert.ok(u.rec.id!==universe.system.star.id);
  tap(13);await wait(680);await shot('target-system');
  const target=u.rec.id,body=u.body?.bodyId;
  tap(88);
  await until(()=>!map.isOpen,'course',5000);
  if(c.active){
    assert.ok(c.target.id===target&&c.targetBody===body);
    console.log('Selected',c.target.id,c.targetBody);
    if(config.jump){
      tap(74);await until(()=>api.state==='warp','jump begins');
      await until(()=>api.state==='space'&&universe.system.star.id===target,'system arrived',90000);
      await wait(2000);await shot('new-system');
    }
  }else{
    await wait(4200);await shot('course');console.log('Course',map.getCourse?.()?.label);
  }
  if(config.after)await(await import('./'+config.after+'.mjs')).run(args);
}
