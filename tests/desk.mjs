import assert from 'node:assert/strict';
export async function run(env){
  const {api,keys,config,shot,down,up,wait,until,tap,hud}=env;
  const {fleet,departure:d}=api._internals;
  const desk=d.bay.dispatch;console.log('Dispatch bay',JSON.stringify(desk));
  d.eye.x=desk.x;d.eye.z=desk.z-1.65;d.yaw=0;d.pitch=0;
  assert.ok(d.atDispatch());
  tap(70);await until(()=>fleet.isOpen,'dispatch',4000);await wait(2100);await shot('dispatch');
  tap(39);await wait(1550);await shot('dispatch-capital');
  tap(50);await wait(1100);await shot('dispatch-side');
  tap(27);await until(()=>!fleet.isOpen,'leave dispatch',5000);await wait(450);
  tap(27);await until(()=>hud.screen()==='pause','pause',4000);await wait(900);await shot('paused');
  tap(27);await wait(950);assert.ok(!api.paused);
  if(config.after)await(await import('./'+config.after+'.mjs')).run(env);
}
