import assert from 'node:assert/strict';
export async function run({api,ctx,shot,tap,until,wait,display,hud,native}){
  tap(113);tap(27);await until(()=>hud.screen()==='pause','pause');
  await wait(420);
  const current=hud.items.findIndex(f=>f[0]==='系统设置');
  assert.ok(current>=0);
  for(let i=0;i<current;++i)tap(40);
  tap(13);await until(()=>hud.screen()==='settings','settings open',3500);
  await wait(740);tap(39);await until(()=>display.state.quality===2,'balanced',5000);await wait(1300);await shot('balanced');
  tap(37);await until(()=>display.state.quality===1,'quality',5000);
  tap(27);tap(27);await wait(1400);await shot('restored');
  assert.ok(!api.paused);
  if(display.state.fgSupported)assert.ok(display.state.fg===1);
  tap(122);await until(()=>ctx.doc.fullscreenElement,'fullscreen',8000);
  await wait(2450);const s=native.screen(4);console.log('Full size',JSON.stringify(s));await shot('full');
  tap(122);await until(()=>!ctx.doc.fullscreenElement,'windowed',5000);
  await wait(1700);await shot('window');
  assert.ok(display.state.width===1600&&display.state.height===900);
  console.log('Display OK',JSON.stringify(native.screen(4)));
}
